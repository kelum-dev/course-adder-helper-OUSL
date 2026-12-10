/**
 * Minimal browser test harness with no npm dependencies:
 *   - serves the project over HTTP with node:http
 *   - launches headless Chromium/Chrome
 *   - drives it over the Chrome DevTools Protocol (WebSocket)
 *
 * Set CHROME_PATH to pick a specific browser binary.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml',
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function findBrowser() {
  const candidates = [process.env.CHROME_PATH, 'chromium-browser', 'chromium', 'google-chrome', 'google-chrome-stable']
    .filter(Boolean);
  return candidates.find(bin => spawnSync('which', [bin]).status === 0
    || spawnSync(bin, ['--version']).status === 0) ?? null;
}

function startServer() {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = normalize(join(ROOT, path === '/' ? 'index.html' : path));
    if (!file.startsWith(ROOT)) return res.writeHead(403).end();
    try {
      const body = readFileSync(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** Runs in the page before the app: stubs dialogs and downloads so tests can control them. */
const PAGE_PRELUDE = `
  window.__t = {
    confirmAnswer: true,
    confirms: [],
    downloads: [],
    errors: [],
  };
  window.confirm = msg => { __t.confirms.push(String(msg)); return __t.confirmAnswer; };
  window.alert = () => {};
  const createObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = blob => { const url = createObjectURL(blob); __t.lastBlob = blob; return url; };
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) __t.downloads.push({ name: this.download, blob: __t.lastBlob });
  };
  window.addEventListener('error', e => __t.errors.push(String(e.message)));
  window.addEventListener('unhandledrejection', e => __t.errors.push(String(e.reason)));
`;

/** Helpers available as `t` inside page.run(). */
const PAGE_HELPERS = `
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const t = {
    $,
    sleep,
    /** Type into an input as a user would (fires "input"). */
    type(el, value) { el = typeof el === 'string' ? $(el) : el; el.focus(); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); },
    /** Change a select (fires "input" and "change"). */
    select(el, value) { el = typeof el === 'string' ? $(el) : el; el.value = String(value); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); },
    key(el, key) { el = typeof el === 'string' ? $(el) : el; el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); },
    async upload(data, name = 'courses.json') {
      const text = typeof data === 'string' ? data : JSON.stringify(data);
      const dt = new DataTransfer();
      dt.items.add(new File([text], name, { type: 'application/json' }));
      $('fileInput').files = dt.files;
      $('fileInput').dispatchEvent(new Event('change'));
      await sleep(100);
    },
    async drop(data, name = 'courses.json') {
      const dt = new DataTransfer();
      dt.items.add(new File([JSON.stringify(data)], name, { type: 'application/json' }));
      $('uploadZone').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      await sleep(100);
    },
    rows(tableId) { return [...$(tableId).tBodies[0].rows]; },
    /** Data rows only (excludes the "empty" placeholder row). */
    dataRows(tableId) { return this.rows(tableId).filter(r => r.dataset.index !== undefined || !r.querySelector('.empty-cell')); },
    cellValue(row, key) { return row.querySelector('[data-key="' + key + '"]').value; },
    tableText(tableId) { return this.rows(tableId).map(r => [...r.cells].map(c => c.textContent.trim())); },
    toasts() { return [...$('toastContainer').children].map(e => ({ text: e.textContent, type: e.className.replace('toast', '').replace('leaving', '').trim() })); },
    lastToast() { return this.toasts().at(-1); },
    /** Tick "Allow editing" so the registered table's fields can be edited inline. */
    allowEditing() { if (!$('regAllowEdit').checked) $('regAllowEdit').click(); },
    tab(name) { document.querySelector('[data-tab="tab-' + name + '"]').click(); },
    async submitAdd(fields = {}) {
      for (const [key, value] of Object.entries(fields)) {
        const el = $('add-' + key);
        if (el.tagName === 'SELECT') this.select(el, value); else this.type(el, value);
      }
      $('addCourseForm').requestSubmit();
      await sleep(30);
    },
    async lastDownload() {
      const d = __t.downloads.at(-1);
      return d && { name: d.name, data: JSON.parse(await d.blob.text()) };
    },
  };
`;

class Page {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.exceptions = [];
    ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        this.pending.get(msg.id)(msg);
        this.pending.delete(msg.id);
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        this.exceptions.push(d.exception?.description ?? d.text);
      }
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      this.pending.set(id, msg => (msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result)));
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  /** Run `fn` (async, receives `t` helpers) in the page and return its JSON result. */
  async run(fn, ...args) {
    const expression = `(async () => { ${PAGE_HELPERS}; return (${fn})(t, ...${JSON.stringify(args)}); })()`;
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(`In page: ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}`);
    }
    return res.result.value;
  }

  /** Load the app fresh and wait until the predefined course list is loaded. */
  async open(url) {
    this.exceptions = [];
    await this.send('Page.navigate', { url });
    for (let i = 0; i < 100; i++) {
      await sleep(50);
      const ready = await this.send('Runtime.evaluate', {
        expression: `document.readyState === 'complete' && !!document.getElementById('add-course-code')
          && performance.getEntriesByType('resource').some(e => e.name.endsWith('courses-db.json') && e.responseEnd > 0)`,
        returnByValue: true,
      }).catch(() => ({ result: {} }));
      if (ready.result.value === true) return sleep(100);
    }
    throw new Error('app did not finish loading');
  }

  /** Send a real key press to the focused element. */
  async press(key) {
    const codes = { Enter: 13, ArrowDown: 40, ArrowUp: 38, Escape: 27, Tab: 9 };
    const base = { key, code: key, windowsVirtualKeyCode: codes[key], nativeVirtualKeyCode: codes[key] };
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(key === 'Enter' ? { text: '\r' } : {}) });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  }

  async screenshot() {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    return Buffer.from(data, 'base64');
  }
}

export async function launch() {
  const browser = findBrowser();
  if (!browser) throw new Error('no Chromium/Chrome found (set CHROME_PATH)');

  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;
  const profile = mkdtempSync(join(tmpdir(), 'cah-e2e-'));
  const proc = spawn(browser, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  // Chromium prints "DevTools listening on ws://…" on stderr.
  const browserWs = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('browser did not start')), 20000);
    proc.stderr.on('data', chunk => {
      buf += chunk;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
  });
  const httpBase = browserWs.replace(/^ws/, 'http').replace(/\/devtools\/.*/, '');
  const targets = await (await fetch(`${httpBase}/json`)).json();
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

  const page = new Page(ws);
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_PRELUDE });
  // Headless tabs aren't focused by default, so focus/blur/Enter wouldn't behave like a real window.
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  return {
    page,
    baseUrl,
    async close() {
      ws.close();
      proc.kill();
      server.close();
      await sleep(200);
      rmSync(profile, { recursive: true, force: true });
    },
  };
}
