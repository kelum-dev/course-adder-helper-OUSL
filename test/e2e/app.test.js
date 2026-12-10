/**
 * End-to-end scenarios: the real app in headless Chromium.
 * Each test starts from a freshly loaded page.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { findBrowser, launch } from './harness.js';

const FIXTURE = JSON.parse(readFileSync(new URL('../fixtures/registered-courses.json', import.meta.url), 'utf8'));
const skip = findBrowser() ? false : 'no Chromium/Chrome available (set CHROME_PATH)';

describe('Course Adder Helper (browser)', { skip }, () => {
  let app;
  let page;

  before(async () => { app = await launch(); page = app.page; });
  after(async () => app?.close());
  beforeEach(async () => page.open(app.baseUrl));
  afterEach(async () => {
    const pageErrors = await page.run(() => __t.errors);
    assert.deepEqual([...page.exceptions, ...pageErrors], [], 'no uncaught errors in the page');
  });

  /* ─────────────────────────── Initial state ─────────────────────────── */

  describe('initial state', () => {
    test('shows empty states and disables actions', async () => {
      const s = await page.run(t => ({
        regEmpty: t.rows('registeredTable')[0].textContent.includes('No registered courses'),
        queueEmpty: t.rows('queueTable')[0].textContent.includes('No courses in the queue'),
        download: t.$('btnDownload').disabled,
        register: t.$('btnRegisterAll').disabled,
        clear: t.$('btnClearQueue').disabled,
        statsEmpty: !t.$('statsEmpty').hidden && t.$('statsContent').hidden,
        counts: [t.$('regCount').textContent, t.$('queueCount').textContent],
        fileBanner: t.$('fileProtocolBanner').hidden,
      }));
      assert.deepEqual(s, {
        regEmpty: true, queueEmpty: true, download: true, register: true, clear: true,
        statsEmpty: true, counts: ['0', '0'], fileBanner: true,
      });
    });

    test('add form is generated from the schema with hidden fields collapsed', async () => {
      const s = await page.run(t => ({
        fields: [...t.$('addFields').querySelectorAll('[data-group]')].map(g => g.dataset.group),
        hiddenShown: [...t.$('addFields').querySelectorAll('[data-hidden-field]')].map(g => !g.hidden),
      }));
      assert.deepEqual(s.fields, [
        'course-code', 'name', 'level', 'type', 'category', 'credit', 'semester', 'status', 'duration',
        'grade', 'year-taken', 'is-gpa-included', 'course-type',
        'converted-course-code', 'converted-name', 'converted-type', 'converted-level', 'converted-credit',
      ]);
      assert.deepEqual(s.hiddenShown, [false, false, false, false, false]);
    });

    test('tabs switch panels', async () => {
      const s = await page.run(t => {
        t.tab('stats');
        const a = [...document.querySelectorAll('.tab-panel.active')].map(p => p.id);
        t.tab('add');
        const b = [...document.querySelectorAll('.tab-panel.active')].map(p => p.id);
        return { a, b, selected: document.querySelector('[aria-selected=true]').dataset.tab };
      });
      assert.deepEqual(s, { a: ['tab-stats'], b: ['tab-add'], selected: 'tab-add' });
    });
  });

  /* ─────────────────────────── Upload ─────────────────────────── */

  describe('uploading registered courses', () => {
    test('loads a file into the table with counts and highlights', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        const rows = t.dataRows('registeredTable');
        return {
          rows: rows.length,
          count: t.$('regCount').textContent,
          missing: t.$('missingCount').textContent,
          converted: t.$('convertedCount').textContent,
          egapMissing: rows[8].classList.contains('hl-missing'),
          dataSciConverted: rows[7].classList.contains('hl-converted'),
          download: t.$('btnDownload').disabled,
          toast: t.lastToast(),
        };
      }, FIXTURE);
      assert.equal(s.rows, 9);
      assert.equal(s.count, '9');
      assert.match(s.missing, /\b1 missing/);
      assert.match(s.converted, /\b1 converted/);
      assert.equal(s.egapMissing, true);
      assert.equal(s.dataSciConverted, true);
      assert.equal(s.download, false);
      assert.equal(s.toast.type, 'success');
    });

    test('accepts other key spellings and reversed type/category', async () => {
      const s = await page.run(async t => {
        await t.upload([{ 'Course Code': 'agm3263', 'Course Name': 'Comm', Level: 3, Type: 'Management', Category: 'M', 'Year Taken': 2022, Status: 'Passed' }]);
        const row = t.dataRows('registeredTable')[0];
        return ['course-code', 'name', 'level', 'type', 'category', 'year-taken', 'status'].map(k => t.cellValue(row, k));
      });
      assert.deepEqual(s, ['AGM3263', 'Comm', '3', 'M', 'Management', '2022', 'Passed']);
    });

    test('a one-letter category is shown and saved as the full name', async () => {
      const s = await page.run(async t => {
        await t.upload([{ 'course-code': 'EEI3262', name: 'OOP', type: 'I', category: 'I' }]);
        const row = t.dataRows('registeredTable')[0];
        const view = [t.cellValue(row, 'type'), t.cellValue(row, 'category')];
        t.$('btnDownload').click();
        const saved = (await t.lastDownload()).data[0];
        return { view, saved: [saved.type, saved.category] };
      });
      assert.deepEqual(s.view, ['I', 'Industrial']);
      assert.deepEqual(s.saved, ['I', 'Industrial']);
    });

    test('lower-case status values are recognised', async () => {
      const s = await page.run(async t => {
        await t.upload([{ code: 'A1', name: 'x', level: 3, credit: 3, status: 'passed', grade: 'A' }]);
        t.tab('stats');
        return { cell: t.cellValue(t.dataRows('registeredTable')[0], 'status'), progress: t.$('progressText').textContent };
      });
      assert.equal(s.cell, 'Passed');
      assert.match(s.progress, /^3 passed/);
    });

    test('accepts a single object and a { courses: [...] } wrapper', async () => {
      const s = await page.run(async t => {
        await t.upload({ code: 'A1', name: 'One' });
        const one = t.dataRows('registeredTable').length;
        await t.upload({ courses: [{ code: 'A1' }, { code: 'B1' }] });
        return [one, t.dataRows('registeredTable').length];
      });
      assert.deepEqual(s, [1, 2]);
    });

    test('rejects invalid JSON and keeps the current data', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        await t.upload('{oops', 'broken.json');
        await t.upload('[]', 'empty.json');
        return { rows: t.dataRows('registeredTable').length, toasts: t.toasts().slice(-2) };
      }, FIXTURE);
      assert.equal(s.rows, 9);
      assert.deepEqual(s.toasts.map(x => x.type), ['error', 'error']);
      assert.match(s.toasts[0].text, /broken\.json/);
      assert.match(s.toasts[1].text, /no course objects/);
    });

    test('asks before replacing loaded courses, and respects "Cancel"', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        __t.confirmAnswer = false;
        await t.upload([{ code: 'Z1' }]);
        const kept = t.dataRows('registeredTable').length;
        __t.confirmAnswer = true;
        await t.upload([{ code: 'Z1' }]);
        return { kept, replaced: t.dataRows('registeredTable').length, confirms: __t.confirms.length };
      }, FIXTURE);
      assert.deepEqual(s, { kept: 9, replaced: 1, confirms: 2 });
    });

    test('the file input is reset so the same file can be uploaded again', async () => {
      const value = await page.run(async t => { await t.upload([{ code: 'A1' }]); return t.$('fileInput').value; });
      assert.equal(value, '');
    });

    test('drag and drop works', async () => {
      const rows = await page.run(async (t, data) => { await t.drop(data); return t.dataRows('registeredTable').length; }, FIXTURE);
      assert.equal(rows, 9);
    });

    test('upload zone opens the file picker from the keyboard', async () => {
      const opened = await page.run(t => {
        let clicked = false;
        t.$('fileInput').click = () => { clicked = true; };
        t.key('uploadZone', 'Enter');
        return clicked;
      });
      assert.equal(opened, true);
    });
  });

  /* ─────────────────────────── Registered table ─────────────────────────── */

  describe('registered table editing', () => {
    test('fields are locked by default; "Allow editing" unlocks and locks them', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        const fields = () => [...t.$('registeredTable').querySelectorAll('tbody [data-key]')];
        const state = () => ({
          box: t.$('regAllowEdit').checked,
          disabled: fields().filter(f => f.disabled).length,
          total: fields().length,
        });
        const locked = state();
        // A locked field ignores edits.
        t.select(t.dataRows('registeredTable')[0].querySelector('[data-key=status]'), 'In Progress');
        const lockedProgress = t.$('progressText').textContent;
        const buttons = t.dataRows('registeredTable')[0].querySelectorAll('[data-action]');
        const buttonsWork = [...buttons].every(b => !b.disabled);

        t.$('regAllowEdit').click();
        const unlocked = state();
        document.querySelector('#registeredTable [data-sort="level"]').click(); // re-render keeps the state
        const afterSort = state();
        t.select(t.dataRows('registeredTable')[0].querySelector('[data-key=status]'), 'In Progress');
        const editedProgress = t.$('progressText').textContent;

        t.$('regAllowEdit').click();
        return { locked, lockedProgress, buttonsWork, unlocked, afterSort, editedProgress, relocked: state() };
      }, FIXTURE);
      assert.equal(s.locked.box, false, 'editing is off by default');
      assert.ok(s.locked.total > 0);
      assert.equal(s.locked.disabled, s.locked.total, 'every field is locked');
      assert.match(s.lockedProgress, /^18 passed \+ 13 in progress/, 'a locked field does not change the data');
      assert.equal(s.buttonsWork, true, 'Edit and Delete still work while locked');
      assert.deepEqual(s.unlocked, { box: true, disabled: 0, total: s.locked.total });
      assert.deepEqual(s.afterSort, s.unlocked);
      assert.doesNotMatch(s.editedProgress, /^18 passed \+ 13 in progress/, 'an unlocked field edits the data');
      assert.deepEqual(s.relocked, s.locked);
    });

    test('the queue table stays editable', async () => {
      const s = await page.run(async t => {
        t.tab('add');
        await t.submitAdd({ 'course-code': 'EEI4361', name: 'User Experience Engineering' });
        return [...t.$('queueTable').querySelectorAll('tbody [data-key]')].filter(f => f.disabled).length;
      });
      assert.equal(s, 0);
    });

    test('inline edits update highlights, badges and statistics live', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        t.allowEditing();
        const egap = t.dataRows('registeredTable')[8];
        t.select(egap.querySelector('[data-key=level]'), '3');
        const fixed = { missing: egap.classList.contains('hl-missing'), badge: t.$('missingCount').textContent };
        const first = t.dataRows('registeredTable')[0];
        t.select(first.querySelector('[data-key=status]'), 'In Progress');
        return { fixed, progress: t.$('progressText').textContent, sameRow: t.dataRows('registeredTable')[0] === first };
      }, FIXTURE);
      assert.equal(s.fixed.missing, false);
      assert.match(s.fixed.badge, /\b0 missing/);
      assert.match(s.progress, /^16 passed \+ 15 in progress/);
      assert.equal(s.sameRow, true, 'inline edits must not re-render (and lose focus of) the table');
    });

    test('changing the type in the table also updates the category', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        t.allowEditing();
        const row = t.dataRows('registeredTable')[0];
        t.select(row.querySelector('[data-key=type]'), 'X');
        return t.cellValue(row, 'category');
      }, FIXTURE);
      assert.equal(s, 'Engineering');
    });

    test('values outside the option lists are preserved, not erased', async () => {
      const s = await page.run(async t => {
        await t.upload([{ code: 'A1', name: 'x', grade: 'Pass', status: 'Exempted' }]);
        const row = t.dataRows('registeredTable')[0];
        const shown = [t.cellValue(row, 'grade'), t.cellValue(row, 'status')];
        row.querySelector('[data-action=edit]').click();
        t.$('editForm').requestSubmit();
        t.$('btnDownload').click();
        return { shown, saved: (await t.lastDownload()).data[0] };
      });
      assert.deepEqual(s.shown, ['Pass', 'Exempted']);
      assert.equal(s.saved.grade, 'Pass');
      assert.equal(s.saved.status, 'Exempted');
    });

    test('delete asks for confirmation', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        __t.confirmAnswer = false;
        t.dataRows('registeredTable')[0].querySelector('[data-action=delete]').click();
        const afterCancel = t.dataRows('registeredTable').length;
        __t.confirmAnswer = true;
        t.dataRows('registeredTable')[0].querySelector('[data-action=delete]').click();
        return { afterCancel, afterConfirm: t.dataRows('registeredTable').length, first: t.cellValue(t.dataRows('registeredTable')[0], 'course-code') };
      }, FIXTURE);
      assert.deepEqual(s, { afterCancel: 9, afterConfirm: 8, first: 'EEI3262' });
    });

    test('deleting everything returns to empty states', async () => {
      const s = await page.run(async t => {
        await t.upload([{ code: 'A1' }]);
        t.dataRows('registeredTable')[0].querySelector('[data-action=delete]').click();
        return {
          empty: t.rows('registeredTable')[0].textContent.includes('No registered courses'),
          download: t.$('btnDownload').disabled,
          stats: !t.$('statsEmpty').hidden,
        };
      });
      assert.deepEqual(s, { empty: true, download: true, stats: true });
    });
  });

  /* ─────────────────────────── Demo dataset ─────────────────────────── */

  describe('demo dataset', () => {
    const DEMO = JSON.parse(readFileSync(new URL('../../data/demo-courses.json', import.meta.url), 'utf8'));

    // The button fetches the file, so wait until the toast reports the result.
    const loadDemo = async t => {
      const before = t.toasts().length;
      t.$('btnLoadDemo').click();
      for (let i = 0; i < 100 && t.toasts().length === before && !__t.confirms.length; i++) await t.sleep(20);
      await t.sleep(20);
    };

    test('the button loads the demo courses and fills the statistics', async () => {
      const s = await page.run(async (t, loadSrc) => {
        const enabled = !t.$('btnLoadDemo').disabled;
        await eval(loadSrc)(t);
        t.tab('stats');
        const cards = Object.fromEntries([...t.$('summaryStats').children]
          .map(c => [c.querySelector('.stat-lbl').textContent, c.querySelector('.stat-val').textContent]));
        return {
          enabled,
          rows: t.dataRows('registeredTable').length,
          toasts: t.toasts().map(x => `${x.type}:${x.text}`),
          badges: [t.$('regCount').textContent, t.$('missingCount').textContent, t.$('convertedCount').textContent],
          download: !t.$('btnDownload').disabled,
          progress: t.$('progressText').textContent,
          gpa: [...t.$('gpaRow').querySelectorAll('.gpa-val')].map(e => e.textContent),
          virtual: cards['Virtual Credits'],
          gpaCredits: cards['GPA-Included Credits'],
          converted: t.dataRows('convertedTable').length,
        };
      }, loadDemo.toString());
      assert.equal(s.enabled, true);
      assert.equal(s.rows, 27);
      assert.deepEqual(s.toasts, ['success:Loaded 27 courses from the demo dataset'], 'no warnings for the demo data');
      assert.deepEqual(s.badges, ['27', '⚠️ 1 missing fields', '🔄 2 converted']);
      assert.equal(s.download, true);
      assert.equal(s.progress, '62 passed + 18 in progress = 80 / 125 (45 remaining), incl. 1 virtual');
      assert.deepEqual(s.gpa, ['3.32', '3.38']);
      assert.equal(s.virtual, '1');
      assert.equal(s.gpaCredits, '40');
      assert.equal(s.converted, 2);
    });

    test('downloading right after loading gives back the demo file', async () => {
      const s = await page.run(async (t, loadSrc) => {
        await eval(loadSrc)(t);
        t.$('btnDownload').click();
        return (await t.lastDownload()).data;
      }, loadDemo.toString());
      assert.deepEqual(s, DEMO);
    });

    test('asks before replacing loaded courses; cancelling keeps them, accepting resets the filters', async () => {
      const s = await page.run(async (t, data, loadSrc) => {
        await t.upload(data);
        t.type('regSearch', 'eei');
        __t.confirmAnswer = false;
        await eval(loadSrc)(t);
        const cancelled = { asked: __t.confirms.at(-1), rows: t.dataRows('registeredTable').length };
        __t.confirmAnswer = true;
        __t.confirms.length = 0;
        await eval(loadSrc)(t);
        return {
          cancelled,
          rows: t.dataRows('registeredTable').length,
          search: t.$('regSearch').value,
          toast: t.lastToast().text,
        };
      }, FIXTURE, loadDemo.toString());
      assert.deepEqual(s.cancelled, { asked: 'Replace the 9 registered courses currently loaded?', rows: 4 });
      assert.deepEqual(s, { cancelled: s.cancelled, rows: 27, search: '', toast: 'Loaded 27 courses from the demo dataset' });
    });

    test('a failed download of the demo file shows an error and changes nothing', async () => {
      const s = await page.run(async (t, data, loadSrc) => {
        await t.upload(data);
        __t.confirmAnswer = true;
        const realFetch = window.fetch;
        window.fetch = url => (String(url).includes('demo-courses') ? Promise.resolve(new Response('', { status: 404, statusText: 'Not Found' })) : realFetch(url));
        await eval(loadSrc)(t);
        window.fetch = realFetch;
        return { toast: t.lastToast(), rows: t.dataRows('registeredTable').length };
      }, FIXTURE, loadDemo.toString());
      assert.deepEqual(s, { toast: { text: 'Could not load the demo data (404 Not Found)', type: 'error' }, rows: 9 });
    });
  });

  /* ─────────────────────────── Search, filter and sort ─────────────────────────── */

  describe('registered table search, filter and sort', () => {
    test('the toolbar appears with data and lists the values in the file', async () => {
      const s = await page.run(async (t, data) => {
        const hiddenBefore = t.$('regToolbar').hidden;
        await t.upload(data);
        const options = key => [...document.querySelector(`#regToolbar [data-filter="${key}"]`).options].map(o => o.textContent);
        return {
          hiddenBefore,
          hiddenAfter: t.$('regToolbar').hidden,
          count: t.$('regShowing').textContent,
          clearDisabled: t.$('regClearFilters').disabled,
          level: options('level'),
          type: options('type').slice(0, 2),
          filters: [...document.querySelectorAll('#regToolbar [data-filter]')].map(el => el.dataset.filter),
        };
      }, FIXTURE);
      assert.equal(s.hiddenBefore, true);
      assert.equal(s.hiddenAfter, false);
      assert.equal(s.count, 'Showing 9 of 9');
      assert.equal(s.clearDisabled, true);
      assert.deepEqual(s.level, ['Level: All', '3', '4', '5', '6', 'Level: (empty)']);
      assert.deepEqual(s.type, ['Type: All', 'E – English']);
      assert.deepEqual(s.filters, ['level', 'type', 'category', 'credit', 'semester', 'status',
        'year-taken', 'duration', 'grade', 'is-gpa-included', 'course-type']);
    });

    test('search, filters and "problems only" narrow the rows; Clear shows them all again', async () => {
      const s = await page.run(async (t, data) => {
        const f = key => `#regToolbar [data-filter="${key}"]`;
        await t.upload(data);
        const codes = () => t.dataRows('registeredTable').map(r => t.cellValue(r, 'course-code'));
        const out = {};
        t.type('regSearch', 'eei');
        out.search = codes();
        t.select(document.querySelector(f('status')), 'In Progress');
        out.searchAndStatus = codes();
        out.count = t.$('regShowing').textContent;
        out.clearEnabled = !t.$('regClearFilters').disabled;
        t.$('regClearFilters').click();
        out.cleared = { rows: codes().length, search: t.$('regSearch').value, status: document.querySelector(f('status')).value };
        t.select(document.querySelector(f('grade')), '__blank__');
        t.select(document.querySelector(f('credit')), '4');
        out.blankGrade4Credit = codes();
        t.$('regClearFilters').click();
        t.$('regProblemsOnly').click();
        out.problems = codes();
        t.$('regProblemsOnly').click();
        t.type('regSearch', 'no such course');
        out.none = { text: t.rows('registeredTable')[0].textContent.trim(), count: t.$('regShowing').textContent };
        return out;
      }, FIXTURE);
      assert.deepEqual(s.search, ['EEI3262', 'EEI4346', 'EEI5466', 'EEI6366']);
      assert.deepEqual(s.searchAndStatus, ['EEI6366']);
      assert.equal(s.count, 'Showing 1 of 9');
      assert.equal(s.clearEnabled, true);
      assert.deepEqual(s.cleared, { rows: 9, search: '', status: '' });
      assert.deepEqual(s.blankGrade4Credit, ['MHZ5375', 'EGAP']);
      assert.deepEqual(s.problems, ['EGAP']);
      assert.deepEqual(s.none, { text: 'No courses match the current search and filters.', count: 'Showing 0 of 9' });
    });

    test('header clicks sort ascending, descending, then back to the stored order', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        const codes = () => t.dataRows('registeredTable').map(r => t.cellValue(r, 'course-code'));
        const header = key => document.querySelector(`#registeredTable [data-sort="${key}"]`);
        const out = {};
        header('credit').click();
        out.asc = { first: codes()[0], aria: header('credit').closest('th').getAttribute('aria-sort') };
        header('credit').click();
        out.desc = { first: codes()[0], aria: header('credit').closest('th').getAttribute('aria-sort') };
        header('credit').click();
        out.none = { codes: codes(), aria: header('credit').closest('th').getAttribute('aria-sort') };
        header('grade').click();
        out.grade = codes();
        out.focus = document.activeElement === header('grade');
        return out;
      }, FIXTURE);
      assert.deepEqual(s.asc, { first: 'AGM3263', aria: 'ascending' });
      assert.deepEqual(s.desc, { first: 'EEW5611', aria: 'descending' });
      assert.deepEqual(s.none, { codes: FIXTURE.map(c => c['course-code']), aria: null });
      assert.deepEqual(s.grade, ['EEX4373', 'EEI3262', 'EEI4346', 'EEI5466', 'AGM3263', 'MHZ5375', 'EEW5611', 'EEI6366', 'EGAP']);
      assert.equal(s.focus, true, 'focus stays on the header button after re-rendering');
    });

    test('edits and deletes in a sorted, filtered view change the right course', async () => {
      const s = await page.run(async (t, data) => {
        const f = key => `#regToolbar [data-filter="${key}"]`;
        await t.upload(data);
        document.querySelector('#registeredTable [data-sort="level"]').click();
        document.querySelector('#registeredTable [data-sort="level"]').click(); // descending
        t.select(document.querySelector(f('type')), 'I');
        t.allowEditing();
        const first = t.dataRows('registeredTable')[0]; // EEI6366
        t.select(first.querySelector('[data-key=grade]'), 'B');
        __t.confirmAnswer = true;
        t.dataRows('registeredTable')[1].querySelector('[data-action=delete]').click(); // EEI5466
        t.$('btnDownload').click();
        const saved = (await t.lastDownload()).data;
        return {
          grade: saved.find(c => c['course-code'] === 'EEI6366').grade,
          deleted: !saved.some(c => c['course-code'] === 'EEI5466'),
          count: saved.length,
          rows: t.dataRows('registeredTable').map(r => t.cellValue(r, 'course-code')),
          gradeOptions: [...document.querySelector(f('grade')).options].map(o => o.value).includes('B'),
        };
      }, FIXTURE);
      assert.deepEqual(s, { grade: 'B', deleted: true, count: 8, rows: ['EEI6366', 'EEI4346', 'EEI3262'], gradeOptions: true });
    });

    test('loading a new file clears the search, filters and sort', async () => {
      const s = await page.run(async (t, data) => {
        const f = key => `#regToolbar [data-filter="${key}"]`;
        await t.upload(data);
        t.type('regSearch', 'eei');
        t.select(document.querySelector(f('status')), 'Passed');
        document.querySelector('#registeredTable [data-sort="name"]').click();
        __t.confirmAnswer = true;
        await t.upload(data);
        return {
          rows: t.dataRows('registeredTable').length,
          search: t.$('regSearch').value,
          status: document.querySelector(f('status')).value,
          sorted: document.querySelectorAll('#registeredTable th[aria-sort]').length,
        };
      }, FIXTURE);
      assert.deepEqual(s, { rows: 9, search: '', status: '', sorted: 0 });
    });

    test('sorting alone does not enable Clear, and Clear keeps the sort', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        const header = () => document.querySelector('#registeredTable [data-sort="credit"]');
        header().click();
        const sortOnly = t.$('regClearFilters').disabled;
        t.type('regSearch', 'ee');
        const withSearch = t.$('regClearFilters').disabled;
        t.$('regClearFilters').click();
        return {
          sortOnly, withSearch,
          afterClear: t.$('regClearFilters').disabled,
          sort: header().closest('th').getAttribute('aria-sort'),
          first: t.cellValue(t.dataRows('registeredTable')[0], 'course-code'),
          rows: t.dataRows('registeredTable').length,
          focus: document.activeElement === t.$('regSearch'),
        };
      }, FIXTURE);
      assert.deepEqual(s, { sortOnly: true, withSearch: false, afterClear: true, sort: 'ascending', first: 'AGM3263', rows: 9, focus: true });
    });

    test('a chosen value stays selected after no course has it any more', async () => {
      const s = await page.run(async t => {
        await t.upload([
          { code: 'A1', name: 'One', level: 3, credit: 3, status: 'Eligible' },
          { code: 'A2', name: 'Two', level: 3, credit: 3, status: 'Passed' },
        ]);
        const status = document.querySelector('#regToolbar [data-filter="status"]');
        t.select(status, 'Eligible');
        t.dataRows('registeredTable')[0].querySelector('[data-action=edit]').click();
        t.select('edit-status', 'Passed');
        t.$('editForm').requestSubmit();
        return {
          value: status.value,
          active: status.classList.contains('active'),
          options: [...status.options].map(o => o.value),
          empty: t.rows('registeredTable')[0].textContent.trim(),
          count: t.$('regShowing').textContent,
        };
      });
      assert.deepEqual(s, {
        value: 'Eligible', active: true, options: ['', 'Passed', 'Eligible'],
        empty: 'No courses match the current search and filters.', count: 'Showing 0 of 2',
      });
    });

    test('values outside the option lists can be filtered and searched', async () => {
      const s = await page.run(async t => {
        await t.upload([
          { code: 'A1', name: 'One', grade: 'Pass' },
          { code: 'A2', name: 'Two', grade: 'A' },
          { code: 'A3', name: 'Three', grade: '' },
        ]);
        const grade = document.querySelector('#regToolbar [data-filter="grade"]');
        const options = [...grade.options].map(o => o.value);
        t.select(grade, 'Pass');
        const pass = t.dataRows('registeredTable').map(r => t.cellValue(r, 'course-code'));
        t.select(grade, '__blank__');
        const blank = t.dataRows('registeredTable').map(r => t.cellValue(r, 'course-code'));
        return { options, pass, blank };
      });
      assert.deepEqual(s, { options: ['', 'A', 'Pass', '__blank__'], pass: ['A1'], blank: ['A3'] });
    });

    test('the toolbar follows list changes: registering from the queue and deleting all', async () => {
      const s = await page.run(async t => {
        await t.upload([{ code: 'EEI4346', name: 'Web', type: 'I', level: 4, credit: 3, status: 'Passed' }]);
        t.type('regSearch', 'eex');
        const before = t.$('regShowing').textContent;
        t.tab('add');
        await t.submitAdd({ 'course-code': 'EEX4373', name: 'Data Science' });
        t.$('btnRegisterAll').click();
        t.tab('upload');
        const registered = {
          count: t.$('regShowing').textContent,
          rows: t.dataRows('registeredTable').map(r => t.cellValue(r, 'course-code')),
          typeOptions: [...document.querySelector('#regToolbar [data-filter="type"]').options].map(o => o.value),
        };
        __t.confirmAnswer = true;
        t.$('regClearFilters').click();
        t.dataRows('registeredTable')[0].querySelector('[data-action=delete]').click();
        t.dataRows('registeredTable')[0].querySelector('[data-action=delete]').click();
        return { before, registered, hiddenWhenEmpty: t.$('regToolbar').hidden };
      });
      assert.equal(s.before, 'Showing 0 of 1');
      assert.deepEqual(s.registered, { count: 'Showing 1 of 2', rows: ['EEX4373'], typeOptions: ['', 'I', 'X'] });
      assert.equal(s.hiddenWhenEmpty, true);
    });

    test('the queue table keeps plain headers and no toolbar', async () => {
      const s = await page.run(() => ({
        sortButtons: document.querySelectorAll('#queueTable [data-sort]').length,
        headers: document.querySelectorAll('#queueTable th').length,
      }));
      assert.deepEqual(s, { sortButtons: 0, headers: 14 });
    });
  });

  /* ─────────────────────────── GPA Included rules ─────────────────────────── */

  describe('GPA Included rules (level 3 never in the Real GPA)', () => {
    const WARN = /Level 3 courses are never included in the Real GPA/;
    const warnings = t => t.toasts().filter(x => x.type === 'warn').map(x => x.text);

    test('the add form suggests GPA Included from the level and course type', async () => {
      const s = await page.run(t => {
        t.tab('add');
        const gpa = () => t.$('add-is-gpa-included').value;
        const out = {};
        t.type('add-course-code', 'EEX4399'); // not in the course list: level 4, no course type yet
        out.level4 = gpa();
        t.select('add-course-type', 'Compulsory');
        out.compulsory = gpa();
        t.select('add-course-type', 'Elective');
        out.elective = gpa();
        t.type('add-course-code', 'EEX5399');
        out.level5Elective = gpa();
        t.type('add-course-code', 'EEX3399');
        t.select('add-course-type', 'Compulsory');
        out.level3Compulsory = gpa();
        t.select('add-level', '4');
        out.levelChangedTo4 = gpa();
        return out;
      });
      assert.deepEqual(s, {
        level4: 'No', compulsory: 'Yes', elective: 'No', level5Elective: 'Yes', level3Compulsory: 'No', levelChangedTo4: 'Yes',
      });
    });

    test("the user's own GPA choice is an exception the rule does not overwrite", async () => {
      const s = await page.run(t => {
        t.tab('add');
        t.type('add-course-code', 'EEX4399');
        t.select('add-course-type', 'Compulsory');
        t.select('add-is-gpa-included', 'No'); // exception
        t.select('add-course-type', 'Elective');
        t.select('add-course-type', 'Compulsory');
        return t.$('add-is-gpa-included').value;
      });
      assert.equal(s, 'No');
    });

    test('picking a suggestion selects GPA Included by the rule (code or name search)', async () => {
      const s = await page.run(t => {
        t.tab('add');
        const pick = (input, text) => {
          t.$('addCourseForm').reset();
          t.type(input, text);
          t.$(input === 'add-name' ? 'dropName' : 'dropCode').children[0]
            .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
          return [t.$('add-level').value, t.$('add-course-type').value, t.$('add-is-gpa-included').value];
        };
        return {
          eei4346: pick('add-course-code', 'EEI4346'),          // level 4 compulsory
          eei4346ByName: pick('add-name', 'Web Technology'),
          eex4373: pick('add-course-code', 'EEX4373'),          // level 4 elective
          eex4373ByName: pick('add-name', 'Data Science'),
          eew5611ByName: pick('add-name', 'Industrial Training'), // level 5
          eei6366: pick('add-course-code', 'EEI6366'),          // level 6 elective
          agm3263ByName: pick('add-name', 'Communication Skills'), // level 3
        };
      });
      assert.deepEqual(s, {
        eei4346: ['4', 'Compulsory', 'Yes'],
        eei4346ByName: ['4', 'Compulsory', 'Yes'],
        eex4373: ['4', 'Elective', 'No'],
        eex4373ByName: ['4', 'Elective', 'No'],
        eew5611ByName: ['5', 'Compulsory', 'Yes'],
        eei6366: ['6', 'Elective', 'Yes'],
        agm3263ByName: ['3', 'Compulsory', 'No'],
      });
    });

    test("a GPA Included value chosen before picking a suggestion is kept (the user's exception)", async () => {
      const s = await page.run(t => {
        t.tab('add');
        t.select('add-is-gpa-included', 'Yes');
        t.type('add-name', 'Data Science');
        t.$('dropName').children[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        return t.$('add-is-gpa-included').value;
      });
      assert.equal(s, 'Yes');
    });

    test('choosing Yes for a level-3 course in the add form warns once, and the course can still be added', async () => {
      const s = await page.run(async t => {
        t.tab('add');
        t.type('add-course-code', 'EEX3399');
        t.type('add-name', 'Level three');
        const before = t.toasts().length;
        t.select('add-is-gpa-included', 'Yes');
        t.select('add-semester', '1'); // still conflicting: no second warning
        const afterChoice = t.toasts().slice(before).map(x => x.type + ':' + x.text);
        __t.confirmAnswer = true;
        t.$('addCourseForm').requestSubmit();
        await t.sleep(30);
        return { afterChoice, queued: t.dataRows('queueTable').length };
      });
      assert.equal(s.afterChoice.length, 1);
      assert.match(s.afterChoice[0], /^warn:Level 3 courses are never included in the Real GPA/);
      assert.equal(s.queued, 1);
    });

    test('picking a predefined level-3 course gives No and no warning; switching it to Yes warns', async () => {
      const s = await page.run(t => {
        t.tab('add');
        t.type('add-course-code', 'LLJ3265');
        t.$('dropCode').children[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        const picked = { flag: t.$('add-is-gpa-included').value, warns: t.toasts().filter(x => x.type === 'warn').length };
        t.select('add-is-gpa-included', 'Yes');
        return { picked, warns: t.toasts().filter(x => x.type === 'warn').map(x => x.text) };
      });
      assert.deepEqual(s.picked, { flag: 'No', warns: 0 });
      assert.equal(s.warns.length, 1);
      assert.match(s.warns[0], WARN);
    });

    test('marking a level-3 course GPA Included in the table warns, and the Real GPA ignores it', async () => {
      const s = await page.run(async (t, data, warningsSrc) => {
        await t.upload(data);
        const warns = eval(warningsSrc);
        t.allowEditing();
        const agm = t.dataRows('registeredTable')[0]; // AGM3263: level 3, B-, 2 credits
        t.select(agm.querySelector('[data-key="is-gpa-included"]'), 'Yes');
        const tableWarn = warns(t);
        t.tab('stats');
        const cards = Object.fromEntries([...t.$('summaryStats').children]
          .map(c => [c.querySelector('.stat-lbl').textContent, c.querySelector('.stat-val').textContent]));
        return {
          tableWarn,
          gpa: [...t.$('gpaRow').querySelectorAll('.gpa-val')].map(e => e.textContent),
          gpaCredits: cards['GPA-Included Credits'],
          note: t.$('gpaExcluded').textContent.replace(/\s+/g, ' '),
          gpaIncRows: t.tableText('gpaIncTable').map(r => r.slice(0, 2)),
        };
      }, FIXTURE, warnings.toString());
      assert.equal(s.tableWarn.length, 1);
      assert.match(s.tableWarn[0], /AGM3263 Communication Skills will not count/);
      assert.deepEqual(s.gpa, ['3.67', '3.60'], 'Real GPA unchanged; Overall GPA already counts every graded course');
      assert.equal(s.gpaCredits, '22', 'level-3 credits are not GPA-included credits');
      assert.match(s.note, /Not counted in the Real GPA \(1\)/);
      assert.match(s.note, /AGM3263 Communication Skills – level 3, marked GPA Included/);
      assert.deepEqual(s.gpaIncRows.find(r => r[0].endsWith('Yes')), ['✅ Yes', '7'], 'the GPA Included table shows the stored flags');
    });

    test('setting level 3 on a GPA-included course in the table also warns', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        t.allowEditing();
        const row = t.dataRows('registeredTable')[2]; // EEI4346: level 4, Yes
        t.select(row.querySelector('[data-key=level]'), '3');
        return t.toasts().filter(x => x.type === 'warn').map(x => x.text);
      }, FIXTURE);
      assert.equal(s.length, 1);
      assert.match(s[0], /EEI4346/);
    });

    test('saving a level-3 GPA-included course in the edit modal warns', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        t.dataRows('registeredTable')[1].querySelector('[data-action=edit]').click(); // EEI3262: level 3
        t.select('edit-is-gpa-included', 'Yes');
        t.$('editForm').requestSubmit();
        return t.toasts().map(x => x.type + ':' + x.text);
      }, FIXTURE);
      assert.ok(s.includes('success:Changes saved'));
      assert.ok(s.some(x => /^warn:.*EEI3262/.test(x)), s.join(' | '));
    });

    test('uploading level-3 courses marked GPA Included warns with a count', async () => {
      const s = await page.run(async (t, data) => {
        const marked = data.map(c => (c.level === 3 ? { ...c, 'is-gpa-included': 'Yes' } : c));
        await t.upload(marked);
        t.tab('stats');
        return {
          warns: t.toasts().filter(x => x.type === 'warn').map(x => x.text),
          gpa: [...t.$('gpaRow').querySelectorAll('.gpa-val')].map(e => e.textContent),
        };
      }, FIXTURE);
      assert.equal(s.warns.length, 1);
      assert.match(s.warns[0], /^2 level 3 course\(s\) are marked GPA Included/);
      assert.deepEqual(s.gpa, ['3.67', '3.60']);
    });

    test('the fixture alone gives no level-3 warning or note', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        t.tab('stats');
        return { warns: t.toasts().filter(x => x.type === 'warn').length, note: !!t.$('gpaLevel3') };
      }, FIXTURE);
      assert.deepEqual(s, { warns: 0, note: false });
    });
  });

  /* ─────────────────────────── Download ─────────────────────────── */

  describe('download', () => {
    test('exports the edited registered courses with numeric fields as numbers', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        t.allowEditing();
        t.select(t.dataRows('registeredTable')[0].querySelector('[data-key=credit]'), '4');
        t.$('btnDownload').click();
        return t.lastDownload();
      }, FIXTURE);
      assert.match(s.name, /^registered-courses-\d{4}-\d{2}-\d{2}\.json$/);
      assert.equal(s.data.length, 9);
      assert.equal(s.data[0].credit, 4);
      assert.equal(typeof s.data[0]['year-taken'], 'number');
      assert.equal(s.data[7]['converted-level'], 5);
    });

    test('warns that queued courses are not included', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        await t.submitAdd({ 'course-code': 'EEI4361', name: 'User Experience Engineering' });
        t.$('btnDownload').click();
        return { toasts: t.toasts().map(x => x.text).join(' | '), count: (await t.lastDownload()).data.length };
      }, FIXTURE);
      assert.match(s.toasts, /1 queued course/);
      assert.equal(s.count, 9);
    });
  });

  /* ─────────────────────────── Add form ─────────────────────────── */

  describe('add course form', () => {
    // A user is on this tab when using the form; hidden elements can't take focus.
    beforeEach(async () => page.run(t => t.tab('add')));

    test('typing a course code fills type, category, level, credit and GPA flag', async () => {
      const s = await page.run(t => {
        t.type('add-course-code', 'EEX5345');
        return ['type', 'category', 'level', 'credit', 'is-gpa-included'].map(k => t.$('add-' + k).value);
      });
      assert.deepEqual(s, ['X', 'Engineering', '5', '3', 'Yes']);
    });

    test('correcting a code updates auto-filled values but not ones the user chose', async () => {
      const s = await page.run(t => {
        t.type('add-course-code', 'EEX5345');
        t.select('add-credit', '6'); // user override
        t.type('add-course-code', 'EEI3245');
        return ['type', 'level', 'credit', 'is-gpa-included'].map(k => t.$('add-' + k).value);
      });
      assert.deepEqual(s, ['I', '3', '6', 'No']);
    });

    test('code autocomplete fills the form from the predefined list (DB wins over code rule)', async () => {
      const s = await page.run(t => {
        t.type('add-course-code', 'EEI3262'); // code rule says credit 2, DB says 3
        const dropdown = t.$('dropCode');
        const shown = !dropdown.hidden && dropdown.children.length;
        dropdown.children[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        return {
          shown, closed: dropdown.hidden,
          values: ['course-code', 'name', 'credit', 'type', 'category', 'semester', 'course-type'].map(k => t.$('add-' + k).value),
        };
      });
      assert.equal(s.shown, 1);
      assert.equal(s.closed, true);
      assert.deepEqual(s.values, ['EEI3262', 'Introduction to Object Oriented Programming', '3', 'I', 'Industrial', '1', 'Compulsory']);
    });

    test('name autocomplete: needs 2 characters, works with the keyboard', async () => {
      const s = await page.run(t => {
        t.type('add-name', 'd');
        const oneChar = t.$('dropName').hidden;
        t.type('add-name', 'data');
        const matches = [...t.$('dropName').children].map(e => e.textContent);
        t.key('add-name', 'ArrowDown');
        t.key('add-name', 'ArrowDown');
        const active = t.$('dropName').querySelector('.active').textContent;
        t.key('add-name', 'Enter');
        return { oneChar, matches, active, code: t.$('add-course-code').value, name: t.$('add-name').value };
      });
      assert.equal(s.oneChar, true);
      assert.ok(s.matches.length >= 2, s.matches.join());
      assert.equal(s.active, s.matches[1]);
      assert.ok(s.active.includes(s.code) && s.active.includes(s.name));
    });

    test('Escape and blur close the suggestions', async () => {
      const s = await page.run(t => {
        t.type('add-course-code', 'EEI');
        const open = !t.$('dropCode').hidden;
        t.key('add-course-code', 'Escape');
        const afterEsc = t.$('dropCode').hidden;
        t.type('add-course-code', 'EEI');
        t.$('add-course-code').blur();
        return { open, afterEsc, afterBlur: t.$('dropCode').hidden };
      });
      assert.deepEqual(s, { open: true, afterEsc: true, afterBlur: true });
    });

    test('suggestions are HTML-escaped', async () => {
      const s = await page.run(t => {
        t.type('add-name', 'systems &');
        return t.$('dropName').innerHTML;
      });
      assert.match(s, /&amp;/);
    });

    test('choosing a type fills the category', async () => {
      const v = await page.run(t => { t.select('add-type', 'W'); return t.$('add-category').value; });
      assert.equal(v, 'Industrial Placement');
    });

    test('code and name are required', async () => {
      const s = await page.run(async t => {
        await t.submitAdd({ 'course-code': 'EEI4361' });
        const noName = { queue: t.dataRows('queueTable').length, toast: t.lastToast() };
        t.$('addCourseForm').reset();
        await t.submitAdd({ name: 'Something' });
        return { noName, noCode: t.dataRows('queueTable').length };
      });
      assert.equal(s.noName.queue, 0);
      assert.equal(s.noName.toast.type, 'warn');
      assert.equal(s.noCode, 0);
    });

    test('a whitespace-only name is rejected', async () => {
      const n = await page.run(async t => { await t.submitAdd({ 'course-code': 'EEI4361', name: '   ' }); return t.dataRows('queueTable').length; });
      assert.equal(n, 0);
    });

    test('adds a valid course to the queue and clears the form', async () => {
      const s = await page.run(async t => {
        await t.submitAdd({ 'course-code': 'eei4361', name: 'User Experience Engineering', status: 'In Progress', 'year-taken': '2026' });
        const row = t.dataRows('queueTable')[0];
        return {
          rows: t.dataRows('queueTable').length,
          code: t.cellValue(row, 'course-code'),
          year: t.cellValue(row, 'year-taken'),
          cleared: t.$('add-course-code').value === '' && t.$('add-name').value === '' && t.$('add-level').value === '',
          focus: document.activeElement.id,
          count: t.$('queueCount').textContent,
          buttons: [t.$('btnRegisterAll').disabled, t.$('btnClearQueue').disabled],
        };
      });
      assert.deepEqual(s, {
        rows: 1, code: 'EEI4361', year: '2026', cleared: true, focus: 'add-course-code', count: '1', buttons: [false, false],
      });
    });

    test('pressing Enter in the form submits it', async () => {
      await page.run(t => { t.type('add-course-code', 'EEI4361'); t.type('add-name', 'UX'); t.$('add-name').blur(); t.$('add-year-taken').focus(); });
      await page.press('Enter'); // a real key press, so the browser's implicit submission runs
      const n = await page.run(async t => { await t.sleep(30); return t.dataRows('queueTable').length; });
      assert.equal(n, 1);
    });

    test('Enter picks a highlighted suggestion instead of submitting', async () => {
      await page.run(t => t.type('add-course-code', 'AGM3263'));
      await page.press('ArrowDown');
      await page.press('Enter');
      const s = await page.run(async t => { await t.sleep(30); return { name: t.$('add-name').value, queue: t.dataRows('queueTable').length }; });
      assert.deepEqual(s, { name: 'Communication Skills', queue: 0 });
    });

    test('rejects a code already in the queue or already registered', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        await t.submitAdd({ 'course-code': 'EEI4361', name: 'UX' });
        await t.submitAdd({ 'course-code': 'eei4361', name: 'UX again' });
        const dupQueue = t.lastToast().text;
        t.$('addCourseForm').reset();
        await t.submitAdd({ 'course-code': 'AGM3263', name: 'Comm' });
        return { rows: t.dataRows('queueTable').length, dupQueue, dupReg: t.lastToast().text };
      }, FIXTURE);
      assert.equal(s.rows, 1);
      assert.match(s.dupQueue, /already in the queue/);
      assert.match(s.dupReg, /already in the registered/);
    });

    test('a code not in the predefined list needs confirmation', async () => {
      const s = await page.run(async t => {
        __t.confirmAnswer = false;
        await t.submitAdd({ 'course-code': 'ZZZ9999', name: 'Made up' });
        const cancelled = t.dataRows('queueTable').length;
        const formKept = t.$('add-course-code').value;
        __t.confirmAnswer = true;
        t.$('addCourseForm').requestSubmit();
        await t.sleep(30);
        return { cancelled, formKept, accepted: t.dataRows('queueTable').length, asked: __t.confirms.length };
      });
      assert.deepEqual(s, { cancelled: 0, formKept: 'ZZZ9999', accepted: 1, asked: 2 });
    });

    test('a converted course code fills the converted fields from the predefined list', async () => {
      const s = await page.run(t => {
        t.type('add-course-code', 'EEX4373');
        t.type('add-converted-course-code', 'eei3262'); // DB: credit 3, though the code says 2
        const read = () => ['converted-name', 'converted-type', 'converted-level', 'converted-credit']
          .map(k => t.$('add-' + k).value);
        const fromDb = read();
        t.select('add-converted-credit', '1'); // user override is kept
        t.type('add-converted-course-code', 'EEM5999'); // not in the DB: code rule only
        return { fromDb, fromCode: read(), original: t.$('add-type').value };
      });
      assert.deepEqual(s.fromDb, ['Introduction to Object Oriented Programming', 'I', '3', '3']);
      assert.deepEqual(s.fromCode, ['', 'M', '5', '1'], 'the stale name is cleared, the user\'s credit kept');
      assert.equal(s.original, 'X', 'the original fields are not touched');
    });

    test('hidden fields can be shown and are saved', async () => {
      const s = await page.run(async t => {
        t.$('btnToggleHidden').click();
        const visible = !document.querySelector('[data-group=converted-credit]').hidden;
        await t.submitAdd({ 'course-code': 'EEI4361', name: 'UX', 'converted-credit': '4' });
        return { visible, label: t.$('btnToggleHidden').textContent, highlighted: t.dataRows('queueTable')[0].classList.contains('hl-converted') };
      });
      assert.equal(s.visible, true);
      assert.match(s.label, /Hide/);
      assert.equal(s.highlighted, true);
    });

    test('Year Taken defaults to the current year, also after adding and after Clear', async () => {
      const s = await page.run(async t => {
        const initial = t.$('add-year-taken').value;
        await t.submitAdd({ 'course-code': 'EEI4361', name: 'UX' });
        const queued = t.cellValue(t.dataRows('queueTable')[0], 'year-taken');
        const afterAdd = t.$('add-year-taken').value;
        t.type('add-year-taken', '2020');
        document.querySelector('#addCourseForm [type=reset]').click();
        return { initial, queued, afterAdd, afterClear: t.$('add-year-taken').value };
      });
      const year = String(new Date().getFullYear());
      assert.deepEqual(s, { initial: year, queued: year, afterAdd: year, afterClear: year });
    });

    test('Status defaults to Not Started, also after adding and after Clear; the options are the new statuses', async () => {
      const s = await page.run(async t => {
        const initial = t.$('add-status').value;
        const options = [...t.$('add-status').options].map(o => o.value);
        await t.submitAdd({ 'course-code': 'EEI4361', name: 'UX' });
        const queued = t.cellValue(t.dataRows('queueTable')[0], 'status');
        const afterAdd = t.$('add-status').value;
        t.select('add-status', 'Passed');
        document.querySelector('#addCourseForm [type=reset]').click();
        return { initial, options, queued, afterAdd, afterClear: t.$('add-status').value };
      });
      assert.deepEqual(s, {
        initial: 'Not Started',
        options: ['', 'Not Started', 'In Progress', 'Pending', 'Eligible', 'Repeat', 'Passed'],
        queued: 'Not Started', afterAdd: 'Not Started', afterClear: 'Not Started',
      });
    });

    test('Register All warns for courses added without changing Year Taken (current year below 8)', async () => {
      const s = await page.run(async t => {
        await t.submitAdd({ 'course-code': 'EEI4361', name: 'UX' }); // 3 credits, year left as default
        t.$('btnRegisterAll').click();
        return __t.confirms;
      });
      assert.equal(s.length, 1);
      assert.match(s[0], new RegExp(`${new Date().getFullYear()}: 3 credits, below the minimum of 8`));
    });

    test('Clear resets the form', async () => {
      const s = await page.run(t => {
        t.type('add-course-code', 'EEX5345');
        t.type('add-name', 'x');
        document.querySelector('#addCourseForm [type=reset]').click();
        return ['course-code', 'name', 'type', 'level'].map(k => t.$('add-' + k).value);
      });
      assert.deepEqual(s, ['', '', '', '']);
    });
  });

  /* ─────────────────────────── Queue ─────────────────────────── */

  describe('queue', () => {
    // A user is on this tab when using the form; hidden elements can't take focus.
    beforeEach(async () => page.run(t => t.tab('add')));

    const addTwo = async t => {
      await t.submitAdd({ 'course-code': 'EEI4361', name: 'UX', 'course-type': 'Compulsory' });
      await t.submitAdd({ 'course-code': 'EEX4373', name: 'Data Science', 'course-type': 'Elective' });
    };

    test('live statistics follow additions and inline edits', async () => {
      const s = await page.run(async (t, addTwoSrc) => {
        await eval(addTwoSrc)(t);
        const chips = () => [...t.$('queueStatsBody').querySelectorAll('.q-val')].map(e => e.textContent);
        const before = chips();
        t.select(t.dataRows('queueTable')[0].querySelector('[data-key=credit]'), '6');
        return { before, after: chips() };
      }, addTwo.toString());
      assert.deepEqual(s.before, ['2', '6', '1', '1']);
      assert.deepEqual(s.after, ['2', '9', '1', '1']);
    });

    test('Clear Queue asks first', async () => {
      const s = await page.run(async (t, addTwoSrc) => {
        await eval(addTwoSrc)(t);
        __t.confirmAnswer = false;
        t.$('btnClearQueue').click();
        const kept = t.dataRows('queueTable').length;
        __t.confirmAnswer = true;
        t.$('btnClearQueue').click();
        return { kept, cleared: t.dataRows('queueTable').length, stats: t.$('queueStatsBody').textContent.trim() };
      }, addTwo.toString());
      assert.equal(s.kept, 2);
      assert.equal(s.cleared, 0);
      assert.match(s.stats, /Add courses to the queue/);
    });

    test('Register All moves courses into the registered table', async () => {
      const s = await page.run(async (t, data, addTwoSrc) => {
        await t.upload(data.slice(0, 2));
        await eval(addTwoSrc)(t);
        t.$('btnRegisterAll').click();
        return {
          reg: t.dataRows('registeredTable').map(r => t.cellValue(r, 'course-code')),
          queue: t.dataRows('queueTable').length,
          toast: t.lastToast().text,
        };
      }, FIXTURE, addTwo.toString());
      assert.deepEqual(s.reg, ['AGM3263', 'EEI3262', 'EEI4361', 'EEX4373']);
      assert.equal(s.queue, 0);
      assert.match(s.toast, /2 course/);
    });

    test('Register All skips a course whose code was edited to a registered one', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data.slice(0, 1));
        await t.submitAdd({ 'course-code': 'EEI4361', name: 'UX' });
        t.type(t.dataRows('queueTable')[0].querySelector('[data-key=course-code]'), 'AGM3263');
        t.$('btnRegisterAll').click();
        return {
          reg: t.dataRows('registeredTable').map(r => t.cellValue(r, 'course-code')),
          queue: t.dataRows('queueTable').length,
          toast: t.lastToast(),
        };
      }, FIXTURE);
      assert.deepEqual(s.reg, ['AGM3263']);
      assert.equal(s.queue, 1);
      assert.equal(s.toast.type, 'warn');
      assert.match(s.toast.text, /AGM3263/);
    });

    test('adding a course that takes a year above 38 credits warns, and the user may continue', async () => {
      const s = await page.run(async t => {
        // 7 × 6 = 42 credits would be needed; 6 × 6 = 36 is still fine.
        for (const code of ['AGM4367', 'CVM4402', 'EEI3266', 'EEI3269', 'EEI3346', 'EEI3372']) {
          await t.submitAdd({ 'course-code': code, name: code, credit: '6', 'year-taken': '2026' });
        }
        const quietUpTo36 = __t.confirms.length;
        __t.confirmAnswer = false;
        await t.submitAdd({ 'course-code': 'EEI4267', name: 'C7', credit: '6', 'year-taken': '2026' });
        const cancelled = { rows: t.dataRows('queueTable').length, formKept: t.$('add-course-code').value };
        __t.confirmAnswer = true;
        t.$('addCourseForm').requestSubmit();
        await t.sleep(30);
        return { quietUpTo36, cancelled, rows: t.dataRows('queueTable').length, asked: __t.confirms };
      });
      assert.equal(s.quietUpTo36, 0, 'no warning while the year stays within 38, nor for the minimum');
      assert.deepEqual(s.cancelled, { rows: 6, formKept: 'EEI4267' });
      assert.equal(s.rows, 7);
      assert.equal(s.asked.length, 2);
      assert.match(s.asked[0], /2026: 42 credits, above the maximum of 38/);
    });

    test('Register All warns about a year below 8 credits, and the user may continue', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data); // 2026 already has 9 credits; 2027 has none
        await t.submitAdd({ 'course-code': 'EEI4361', name: 'UX', credit: '3', 'year-taken': '2027' });
        await t.submitAdd({ 'course-code': 'EEI4360', name: 'DS', credit: '3', 'year-taken': '2026' });
        __t.confirmAnswer = false;
        t.$('btnRegisterAll').click();
        const cancelled = { reg: t.dataRows('registeredTable').length, queue: t.dataRows('queueTable').length };
        __t.confirmAnswer = true;
        t.$('btnRegisterAll').click();
        return { cancelled, reg: t.dataRows('registeredTable').length, asked: __t.confirms };
      }, FIXTURE);
      assert.deepEqual(s.cancelled, { reg: 9, queue: 2 });
      assert.equal(s.reg, 11);
      assert.equal(s.asked.length, 2);
      assert.match(s.asked[0], /2027: 3 credits, below the minimum of 8/);
      assert.doesNotMatch(s.asked[0], /2026/, '2026 has 12 credits, within the limits');
    });

    test('Register All works without an uploaded file', async () => {
      const s = await page.run(async t => {
        await t.submitAdd({ 'course-code': 'EEI4361', name: 'UX' });
        t.$('btnRegisterAll').click();
        return { reg: t.dataRows('registeredTable').length, download: t.$('btnDownload').disabled };
      });
      assert.deepEqual(s, { reg: 1, download: false });
    });
  });

  /* ─────────────────────────── Edit modal ─────────────────────────── */

  describe('edit modal', () => {
    test('shows every field including hidden ones, pre-filled', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        t.dataRows('registeredTable')[7].querySelector('[data-action=edit]').click();
        return {
          open: t.$('editModal').classList.contains('open'),
          title: t.$('editModalTitle').textContent,
          fields: t.$('editFields').querySelectorAll('[data-group]').length,
          convertedLevel: t.$('edit-converted-level').value,
          focused: document.activeElement.id,
        };
      }, FIXTURE);
      assert.deepEqual(s, { open: true, title: 'Edit: EEX4373 Data Science', fields: 18, convertedLevel: '5', focused: 'edit-course-code' });
    });

    test('Save applies changes; Cancel, ✕, Escape and backdrop discard them', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        const open = () => t.dataRows('registeredTable')[0].querySelector('[data-action=edit]').click();
        const results = {};
        for (const [name, closeFn] of Object.entries({
          cancel: () => t.$('cancelEditBtn').click(),
          x: () => t.$('closeEditModal').click(),
          esc: () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
          backdrop: () => t.$('editModal').click(),
        })) {
          open();
          t.$('edit-name').value = 'CHANGED';
          closeFn();
          results[name] = { closed: !t.$('editModal').classList.contains('open'), name: t.cellValue(t.dataRows('registeredTable')[0], 'name') };
        }
        open();
        t.$('edit-name').value = 'Saved name';
        t.$('edit-converted-credit').value = '3';
        t.$('editForm').requestSubmit();
        const row = t.dataRows('registeredTable')[0];
        results.save = { closed: !t.$('editModal').classList.contains('open'), name: t.cellValue(row, 'name'), converted: row.classList.contains('hl-converted') };
        return results;
      }, FIXTURE);
      for (const k of ['cancel', 'x', 'esc', 'backdrop']) assert.deepEqual(s[k], { closed: true, name: 'Communication Skills' }, k);
      assert.deepEqual(s.save, { closed: true, name: 'Saved name', converted: true });
    });

    test('changing the type in the modal updates the category', async () => {
      const v = await page.run(async t => {
        await t.upload([{ code: 'A1', type: 'M' }]);
        t.dataRows('registeredTable')[0].querySelector('[data-action=edit]').click();
        t.select('edit-type', 'Z');
        return t.$('edit-category').value;
      });
      assert.equal(v, 'Mathematics');
    });

    test('editing a queued course works too', async () => {
      const v = await page.run(async t => {
        await t.submitAdd({ 'course-code': 'EEI4361', name: 'UX' });
        t.dataRows('queueTable')[0].querySelector('[data-action=edit]').click();
        t.$('edit-name').value = 'User Experience';
        t.$('editForm').requestSubmit();
        return t.cellValue(t.dataRows('queueTable')[0], 'name');
      });
      assert.equal(v, 'User Experience');
    });
  });

  /* ─────────────────────────── Statistics ─────────────────────────── */

  describe('statistics', () => {
    test('credit progress and summary cards', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data); t.tab('stats');
        return {
          text: t.$('progressText').textContent,
          passedWidth: t.$('progPassed').style.width,
          inProgressWidth: t.$('progInProgress').style.width,
          cards: [...t.$('summaryStats').children].map(c => [c.querySelector('.stat-lbl').textContent, c.querySelector('.stat-val').textContent]),
        };
      }, FIXTURE);
      // Passed: 2+3+3+3+3+4 = 18 · In Progress: 6+3 (In Progress) + 4 (Eligible) = 13
      assert.equal(s.text, '18 passed + 13 in progress = 31 / 125 (94 remaining)');
      assert.equal(parseFloat(s.passedWidth), 14.4);     // 18 / 125
      assert.equal(parseFloat(s.inProgressWidth), 10.4); // 13 / 125
      assert.deepEqual(Object.fromEntries(s.cards), {
        'Total Courses': '9', Passed: '6', 'In Progress': '3',
        'Passed Credits': '18', 'In Progress Credits': '13', 'GPA-Included Credits': '22', 'Virtual Credits': '0',
      });
    });

    test('converted type, level and credit are used, with virtual credits shown', async () => {
      // EEX4373 Data Science: 3 credits, level 4, type X, A+, GPA Yes → converted to 2 credits, level 6, type I.
      const data = FIXTURE.map(c => (c['course-code'] !== 'EEX4373' ? c : {
        ...c, 'converted-course-code': 'EEI6273', 'converted-name': 'Applied Data Science',
        'converted-type': 'I', 'converted-level': 6, 'converted-credit': 2,
      }));
      const s = await page.run(async (t, data) => {
        await t.upload(data); t.tab('stats');
        const col = (id, i = 0) => t.rows(id).map(r => r.cells[i].textContent.trim());
        const cards = Object.fromEntries([...t.$('summaryStats').children]
          .map(c => [c.querySelector('.stat-lbl').textContent, c.querySelector('.stat-val').textContent]));
        const yearRow = t.rows('yearTable').find(r => r.cells[0].textContent.startsWith('EEX4373'));
        return {
          text: t.$('progressText').textContent,
          cards,
          virtualTitle: t.$('summaryStats').querySelector('.stat-card.virtual').title,
          gpa: [...t.$('gpaRow').querySelectorAll('.gpa-val')].map(e => e.textContent),
          status: t.tableText('statusTable'),
          category: col('categoryTable'),
          categoryCredits: col('categoryTable', 2),
          level6: t.tableText('levelTable').find(r => r[0] === '6'),
          year: [yearRow.cells[0].textContent, yearRow.cells[3].textContent],
        };
      }, data);
      // Passed credits stay 18 (2 converted + 1 virtual), but only 2 count in the GPA.
      assert.equal(s.text, '18 passed + 13 in progress = 31 / 125 (94 remaining), incl. 1 virtual');
      assert.equal(s.cards['Passed Credits'], '18');
      assert.equal(s.cards['GPA-Included Credits'], '21');
      assert.equal(s.cards['Virtual Credits'], '1');
      assert.match(s.virtualTitle, /not in the GPA/);
      // Real: (3.7×3 + 3.3×3 + 4×2) / 8 = 29 / 8 = 3.625 · Overall: (50.4 − 12 + 8) / 13 = 3.569
      assert.deepEqual(s.gpa, ['3.63', '3.57']);
      assert.deepEqual(s.status[0], ['Passed', '6', '18']);
      // Category uses the converted type: X disappears, I gains 2 credits (not the virtual one).
      assert.deepEqual(s.category, ['E English', 'I Industrial', 'M Management', 'W Industrial Placement', 'Z Mathematics']);
      assert.deepEqual(s.categoryCredits, ['4', '14', '2', '6', '4']);
      assert.equal(s.level6[0], '6');
      assert.match(s.level6.at(-1), /EEX4373/);
      assert.deepEqual(s.year, ['EEX4373 Data Science 🔄 EEI6273 Applied Data Science', '2 (+1 virtual)']);
    });

    test('credit target can be changed; invalid targets fall back to the default', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data); t.tab('stats');
        const read = v => { t.type('totalCreditsTarget', v); return t.$('progressText').textContent.split(' = ')[1]; };
        return { t30: read('30'), t20: read('20'), zero: read('0'), negative: read('-10'), empty: read(''),
          overWidth: (read('20'), [t.$('progPassed').style.width, t.$('progInProgress').style.width]) };
      }, FIXTURE);
      assert.equal(s.t30, '31 / 30 (0 remaining)');
      assert.equal(s.t20, '31 / 20 (0 remaining)');
      assert.equal(s.zero, '31 / 125 (94 remaining)');
      assert.equal(s.negative, '31 / 125 (94 remaining)');
      assert.equal(s.empty, '31 / 125 (94 remaining)');
      assert.deepEqual(s.overWidth, ['90%', '10%'], 'bar never exceeds 100%');
    });

    test('real and overall GPA, with excluded courses listed', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data); t.tab('stats');
        return {
          gpa: [...t.$('gpaRow').querySelectorAll('.gpa-val')].map(e => e.textContent),
          excluded: [...t.$('gpaExcluded').querySelectorAll('li')].map(e => e.textContent),
        };
      }, FIXTURE);
      // Real (GPA-included, graded): A- 3.7×3 + B+ 3.3×3 + A+ 4×3 = 33 / 9 = 3.67
      // Overall adds B- 2.7×2 + A 4×3 = 50.4 / 14 = 3.60
      assert.deepEqual(s.gpa, ['3.67', '3.60']);
      assert.deepEqual(s.excluded, [
        'MHZ5375 Discrete Mathematics – no grade',
        'EEW5611 Industrial Training – Software – no grade',
        'EEI6366 Big data Technologies & Distributed Systems – no grade',
        'EGAP English for General Academic Purposes – no grade',
      ]);
    });

    test('status, in progress, category, level, grade, course-type and GPA tables', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data); t.tab('stats');
        const col = (id, i = 0) => t.rows(id).map(r => r.cells[i].textContent.trim());
        return {
          status: t.tableText('statusTable'),
          inProgress: t.tableText('inProgressTable').map(r => r.slice(0, 2)),
          category: col('categoryTable'),
          categoryCredits: col('categoryTable', 2),
          level: col('levelTable'),
          levelCourses: Object.fromEntries(t.tableText('levelTable').map(r => [r[0], r.at(-1)])),
          grade: col('gradeTable'),
          courseType: t.tableText('courseTypeTable').map(r => r.slice(0, 2)),
          gpaInc: t.tableText('gpaIncTable').map(r => r.slice(0, 2)),
        };
      }, FIXTURE);
      assert.deepEqual(s.status, [['Passed', '6', '18'], ['Eligible', '1', '4'], ['In Progress', '2', '9']]);
      assert.deepEqual(s.inProgress, [
        ['MHZ5375 Discrete Mathematics', 'Eligible'],
        ['EEW5611 Industrial Training – Software', 'In Progress'],
        ['EEI6366 Big data Technologies & Distributed Systems', 'In Progress'],
      ]);
      assert.deepEqual(s.category, ['E English', 'I Industrial', 'M Management', 'W Industrial Placement', 'X Engineering', 'Z Mathematics']);
      assert.deepEqual(s.categoryCredits, ['4', '12', '2', '6', '3', '4']);
      assert.deepEqual(s.level, ['3', '4', '5', '6', 'Unknown']);
      // EEX4373 is level 4 with converted level 5, so it counts under level 5 (BR-11).
      assert.equal(s.levelCourses['4'], 'EEI4346');
      assert.match(s.levelCourses['5'], /EEX4373🔄/);
      assert.deepEqual(s.grade, ['A+', 'A', 'A-', 'B+', 'B-', '–']);
      assert.deepEqual(s.courseType, [['Compulsory', '7'], ['Elective', '2']]);
      assert.deepEqual(s.gpaInc, [['❌ No', '3'], ['✅ Yes', '6']]);
    });

    test('missing-properties report and property inventory', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data); t.tab('stats');
        return {
          missing: t.rows('missingTable').map(r => [r.cells[0].textContent, r.cells[r.cells.length - 1].textContent]),
          inventory: Object.fromEntries(t.tableText('inventoryTable').map(r => [r[0], r[1]])),
        };
      }, FIXTURE);
      assert.deepEqual(s.missing, [
        ['MHZ5375 Discrete Mathematics', 'Grade'],
        ['EEW5611 Industrial Training – Software', 'Grade'],
        ['EEI6366 Big data Technologies & Distributed Systems', 'Grade'],
        ['EGAP English for General Academic Purposes', 'Level · Grade'],
      ]);
      assert.equal(s.inventory.Level, '8 / 9');
      assert.equal(s.inventory.Grade, '5 / 9');
      assert.equal(s.inventory.Status, '9 / 9');
    });

    test('year filter lists years and filters the table', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data); t.tab('stats');
        const options = [...t.$('yearSelect').options].map(o => o.value);
        const all = t.rows('yearTable').length;
        t.select('yearSelect', '2026');
        const y2026 = t.rows('yearTable').map(r => r.cells[0].textContent);
        // the chosen year survives a re-render
        t.select(t.dataRows('registeredTable')[0].querySelector('[data-key=grade]'), 'A');
        return { options, all, y2026, kept: t.$('yearSelect').value, keptRows: t.rows('yearTable').length };
      }, FIXTURE);
      assert.deepEqual(s.options, ['', '2022', '2023', '2024', '2025', '2026']);
      assert.equal(s.all, 9);
      assert.deepEqual(s.y2026, ['EEW5611 Industrial Training – Software', 'EEI6366 Big data Technologies & Distributed Systems']);
      assert.equal(s.kept, '2026');
      assert.equal(s.keptRows, 2);
    });

    test('a non-text type value does not break the statistics', async () => {
      await page.run(async t => {
        await t.upload([
          { code: 'A1', name: 'x', type: 7, 'course-type': 1, level: 3, credit: 3, status: 'Passed' },
          { code: 'B1', type: 'I' }, { code: 'C1', type: 9 }, { code: 'D1', type: 'M' }, { code: 'E1', type: true },
        ]);
        t.tab('stats');
      });
      const s = await page.run(t => ({ toast: t.lastToast(), categories: t.rows('categoryTable').length }));
      assert.equal(s.toast.type, 'success', `upload reported: ${s.toast.text}`);
      assert.equal(s.categories, 5);
    });
  });

  /* ─────────────────────────── Security ─────────────────────────── */

  /* ─────────────────────────── Converted courses ─────────────────────────── */

  describe('what-if GPA', () => {
    const read = t => ({
      results: [...t.$('whatIfResults').querySelectorAll('.gpa-box')].map(b => [
        b.querySelector('.gpa-val').textContent, b.querySelector('.whatif-now').textContent.replace(/\s+/g, ' ').trim(),
      ]),
      note: t.$('whatIfResults').querySelector('.whatif-note').textContent.replace(/\s+/g, ' ').trim(),
      clear: !t.$('btnWhatIfClear').disabled,
    });
    // EEW5611 marked not GPA-included, so it can only move the Overall GPA.
    const DATA = FIXTURE.map(c => (c['course-code'] === 'EEW5611' ? { ...c, 'is-gpa-included': 'No' } : c));

    test('lists every course not yet passed and starts at the current GPA', async () => {
      const s = await page.run(async (t, data, readSrc) => {
        await t.upload(data);
        t.tab('stats');
        return {
          rows: t.tableText('whatIfTable').map(r => r.slice(0, 4)),
          empty: !t.$('whatIfEmpty').hidden,
          ...eval(readSrc)(t),
        };
      }, DATA, read.toString());
      assert.deepEqual(s.rows, [
        ['MHZ5375 Discrete Mathematics', 'Eligible', '4', '✅ Real + Overall'],
        ['EEW5611 Industrial Training – Software', 'In Progress', '6', 'Overall only'],
        ['EEI6366 Big data Technologies & Distributed Systems', 'In Progress', '3', '✅ Real + Overall'],
      ]);
      assert.equal(s.empty, false);
      assert.deepEqual(s.results, [['3.67', 'now 3.67 ±0.00'], ['3.60', 'now 3.60 ±0.00']]);
      assert.match(s.note, /^0 of 3 course\(s\) not yet passed have an expected grade/);
      assert.equal(s.clear, false);
    });

    test('expected grades project the Real and Overall GPA without changing any data', async () => {
      const s = await page.run(async (t, data, readSrc) => {
        await t.upload(data);
        t.tab('stats');
        const select = code => t.$('whatIfTable').querySelector(`[data-whatif="${code}"]`);
        t.select(select('EEI6366'), 'A');
        const one = eval(readSrc)(t);
        t.select(select('EEW5611'), 'B');
        const both = { ...eval(readSrc)(t), focusKept: document.body.contains(select('EEW5611')) };
        t.$('btnDownload').click();
        const saved = (await t.lastDownload()).data;
        return {
          one, both,
          savedGrades: saved.filter(c => c.status === 'In Progress').map(c => c.grade),
          gpa: [...t.$('gpaRow').querySelectorAll('.gpa-val')].map(e => e.textContent),
        };
      }, DATA, read.toString());
      // Real: (33 + 4×3) / 12 = 3.75 · Overall: (50.4 + 12) / 17 = 3.67
      assert.deepEqual(s.one.results, [['3.75', 'now 3.67 +0.08'], ['3.67', 'now 3.60 +0.07']]);
      // EEW5611 (not GPA-included) only moves the Overall GPA: (62.4 + 3×6) / 23 = 3.50
      assert.deepEqual(s.both.results, [['3.75', 'now 3.67 +0.08'], ['3.50', 'now 3.60 −0.10']]);
      assert.match(s.both.note, /^2 of 3/);
      assert.equal(s.both.focusKept, true, 'choosing a grade does not rebuild the table');
      assert.deepEqual(s.savedGrades, ['', ''], 'expected grades are not saved');
      assert.deepEqual(s.gpa, ['3.67', '3.60'], 'the GPA overview is unchanged');
    });

    test('"Set all to" and Clear', async () => {
      const s = await page.run(async (t, data, readSrc) => {
        await t.upload(data);
        t.tab('stats');
        t.select('whatIfFillAll', 'A+');
        const all = { ...eval(readSrc)(t), values: [...t.$('whatIfTable').querySelectorAll('select')].map(e => e.value), fill: t.$('whatIfFillAll').value };
        t.$('btnWhatIfClear').click();
        const cleared = { ...eval(readSrc)(t), values: [...t.$('whatIfTable').querySelectorAll('select')].map(e => e.value) };
        return { all, cleared };
      }, FIXTURE, read.toString());
      assert.deepEqual(s.all.values, ['A+', 'A+', 'A+']);
      assert.equal(s.all.fill, '');
      // All three GPA-included in the fixture: Real (33 + 4×4 + 4×6 + 4×3) / 22 = 3.86 · Overall (50.4 + 52) / 27 = 3.79
      assert.deepEqual(s.all.results.map(r => r[0]), ['3.86', '3.79']);
      assert.deepEqual(s.cleared.values, ['', '', '']);
      assert.deepEqual(s.cleared.results.map(r => r[0]), ['3.67', '3.60']);
      assert.equal(s.cleared.clear, false);
    });

    test('choices survive other edits, and follow courses that become Passed or not', async () => {
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        t.tab('stats');
        t.select(t.$('whatIfTable').querySelector('[data-whatif="EEI6366"]'), 'C');
        // Edit another course in the registered table: the choice stays.
        t.allowEditing();
        t.select(t.dataRows('registeredTable')[0].querySelector('[data-key=grade]'), 'A');
        const kept = t.$('whatIfTable').querySelector('[data-whatif="EEI6366"]').value;
        // EEI6366 is passed: it leaves the what-if table.
        t.select(t.dataRows('registeredTable')[6].querySelector('[data-key=status]'), 'Passed');
        const codes = [...t.$('whatIfTable').querySelectorAll('[data-whatif]')].map(e => e.dataset.whatif);
        // Every course passed: the card says so.
        t.select(t.dataRows('registeredTable')[5].querySelector('[data-key=status]'), 'Passed');
        t.select(t.dataRows('registeredTable')[4].querySelector('[data-key=status]'), 'Passed');
        return {
          kept, codes,
          empty: !t.$('whatIfEmpty').hidden, body: t.$('whatIfBody').hidden, actions: t.$('whatIfActions').hidden,
        };
      }, FIXTURE);
      assert.deepEqual(s, { kept: 'C', codes: ['MHZ5375', 'EEW5611'], empty: true, body: true, actions: true });
    });

    test('values from the file are escaped in the what-if table', async () => {
      const s = await page.run(async t => {
        const evil = '<img src=x onerror="window.__pwned=1">';
        await t.upload([{ code: 'EEA5001"><img src=x>', name: evil, level: 5, credit: 3, status: 'In Progress', 'is-gpa-included': 'Yes' }]);
        t.tab('stats');
        t.select(t.$('whatIfTable').querySelector('select'), 'A');
        return { pwned: !!window.__pwned, imgs: t.$('whatIfCard').querySelectorAll('img').length, real: t.$('whatIfResults').querySelector('.gpa-val').textContent };
      });
      assert.deepEqual(s, { pwned: false, imgs: 0, real: '4.00' });
    });
  });

  describe('converted courses (BR-11, BR-12)', () => {
    /** The fixture with extra fields set on the course with the given code. */
    const convert = changes => FIXTURE.map(c => ({ ...c, ...(changes[c['course-code']] ?? {}) }));
    const readStats = async t => {
      t.tab('stats');
      const col = (id, i) => t.rows(id).map(r => r.cells[i].textContent.trim());
      return {
        text: t.$('progressText').textContent,
        cards: Object.fromEntries([...t.$('summaryStats').children]
          .map(c => [c.querySelector('.stat-lbl').textContent, c.querySelector('.stat-val').textContent])),
        gpa: [...t.$('gpaRow').querySelectorAll('.gpa-val')].map(e => e.textContent),
        status: t.tableText('statusTable'),
        inProgress: t.tableText('inProgressTable').map(r => [r[0], r[4]]),
        categoryCredits: Object.fromEntries(t.tableText('categoryTable').map(r => [r[0], r[2]])),
        levelCourses: Object.fromEntries(t.tableText('levelTable').map(r => [r[0], r.at(-1)])),
        gpaInc: t.tableText('gpaIncTable').map(r => r.slice(0, 2)),
        excluded: [...t.$('gpaExcluded').querySelectorAll('li')].map(e => e.textContent),
        col,
      };
    };

    test('virtual credits of courses not yet passed count, Eligible included', async () => {
      // EEI6366 (In Progress, 3 cr) → 1 cr: 2 virtual. MHZ5375 (Eligible, 4 cr) → 2 cr: 2 virtual.
      const data = convert({ EEI6366: { 'converted-credit': 1 }, MHZ5375: { 'converted-credit': 2 } });
      const s = await page.run(async (t, data, readSrc) => { await t.upload(data); return eval(readSrc)(t); },
        data, readStats.toString());
      assert.equal(s.text, '18 passed + 13 in progress = 31 / 125 (94 remaining), incl. 4 virtual');
      assert.equal(s.cards['In Progress Credits'], '13');
      assert.equal(s.cards['Virtual Credits'], '4');
      assert.equal(s.cards['GPA-Included Credits'], '18', '22 − 2 − 2: virtual credits are not GPA credits');
      assert.deepEqual(s.status, [['Passed', '6', '18'], ['Eligible', '1', '4'], ['In Progress', '2', '9']]);
      assert.deepEqual(s.inProgress.find(r => r[0].startsWith('EEI6366')), [
        'EEI6366 Big data Technologies & Distributed Systems 🔄 converted', '1 (+2 virtual)']);
      assert.equal(s.categoryCredits['I Industrial'], '10', 'breakdowns use converted credits only');
      assert.equal(s.categoryCredits['Z Mathematics'], '2');
    });

    test('a converted credit equal to or higher than the original gives no virtual credit', async () => {
      // AGM3263: 2 → 2. EEI3262 (A, GPA No): 3 → 4.
      const data = convert({ AGM3263: { 'converted-credit': 2 }, EEI3262: { 'converted-credit': 4 } });
      const s = await page.run(async (t, data, readSrc) => { await t.upload(data); return eval(readSrc)(t); },
        data, readStats.toString());
      assert.equal(s.text, '19 passed + 13 in progress = 32 / 125 (93 remaining)');
      assert.equal(s.cards['Virtual Credits'], '0');
      // Overall: (50.4 − 4×3 + 4×4) / 15 = 54.4 / 15 = 3.63; Real unchanged (EEI3262 is not GPA-included).
      assert.deepEqual(s.gpa, ['3.67', '3.63']);
    });

    test('a converted level does not change the GPA flag (BR-02)', async () => {
      const data = convert({ EEI3262: { 'converted-level': 6 } }); // level 3, GPA No, grade A
      const s = await page.run(async (t, data, readSrc) => { await t.upload(data); return eval(readSrc)(t); },
        data, readStats.toString());
      assert.match(s.levelCourses['6'], /EEI3262🔄/);
      assert.deepEqual(s.gpaInc, [['❌ No', '3'], ['✅ Yes', '6']]);
      assert.deepEqual(s.gpa, ['3.67', '3.60']);
    });

    test('converted courses are marked 🔄 and labelled with the converted course', async () => {
      const data = convert({
        EEX4373: { 'converted-course-code': 'EEI6273', 'converted-name': 'Applied Data Science', 'converted-type': 'I' },
        EGAP: { 'converted-course-code': 'EEE1234' },
      });
      const s = await page.run(async (t, data) => {
        await t.upload(data); t.tab('stats');
        const span = [...t.$('categoryTable').querySelectorAll('span[title]')].find(e => e.textContent.startsWith('EEX4373'));
        return {
          text: span.textContent, title: span.title,
          excluded: [...t.$('gpaExcluded').querySelectorAll('li')].map(e => e.textContent).at(-1),
        };
      }, data);
      assert.equal(s.text, 'EEX4373🔄');
      assert.equal(s.title, 'EEX4373 Data Science 🔄 EEI6273 Applied Data Science');
      assert.equal(s.excluded, 'EGAP English for General Academic Purposes 🔄 EEE1234 – no grade');
    });

    test('any converted field marks a row as converted, and edits update rows and statistics live', async () => {
      const data = convert({ AGM3263: { 'converted-name': 'Professional Communication' } });
      const s = await page.run(async (t, data) => {
        await t.upload(data);
        const rows = () => t.dataRows('registeredTable');
        const before = { agm: rows()[0].classList.contains('hl-converted'), badge: t.$('convertedCount').textContent };

        // EEI3262 (3 cr): set converted credit 2 in the edit modal.
        rows()[1].querySelector('[data-action=edit]').click();
        t.select('edit-converted-credit', '2');
        t.$('editForm').requestSubmit();
        t.tab('stats');
        const card = label => [...t.$('summaryStats').children]
          .find(c => c.querySelector('.stat-lbl').textContent === label).querySelector('.stat-val').textContent;
        const edited = {
          row: rows()[1].classList.contains('hl-converted'), badge: t.$('convertedCount').textContent,
          virtual: card('Virtual Credits'), passed: card('Passed Credits'),
        };

        // Clear it again.
        rows()[1].querySelector('[data-action=edit]').click();
        t.select('edit-converted-credit', '');
        t.$('editForm').requestSubmit();
        const cleared = { row: rows()[1].classList.contains('hl-converted'), virtual: card('Virtual Credits') };
        return { before, edited, cleared };
      }, data);
      assert.deepEqual(s.before, { agm: true, badge: '🔄 2 converted' });
      assert.deepEqual(s.edited, { row: true, badge: '🔄 3 converted', virtual: '1', passed: '18' });
      assert.deepEqual(s.cleared, { row: false, virtual: '0' });
    });

    test('the converted courses table lists every course with a converted value', async () => {
      const data = convert({
        EEX4373: { // already has converted level 5 in the fixture
          'converted-course-code': 'EEI6273', 'converted-name': 'Applied Data Science',
          'converted-type': 'I', 'converted-credit': 2,
        },
        AGM3263: { 'converted-name': 'Professional Communication' },
      });
      const s = await page.run(async (t, data) => {
        await t.upload(data); t.tab('stats');
        const typeCell = t.rows('convertedTable').find(r => r.cells[0].textContent.startsWith('EEX4373')).cells[4];
        return {
          visible: !t.$('convertedCard').hidden,
          count: t.$('convertedTotal').textContent,
          head: [...t.$('convertedTable').tHead.rows[0].cells].map(c => c.textContent),
          rows: t.tableText('convertedTable'),
          typeTitle: typeCell.querySelector('[title]').title,
        };
      }, data);
      assert.equal(s.visible, true);
      assert.equal(s.count, '2');
      assert.deepEqual(s.head, ['Course', 'Status', 'Converted Code', 'Converted Name', 'Type', 'Level', 'Credit', 'Virtual Credits']);
      assert.deepEqual(s.rows, [
        ['AGM3263 Communication Skills', 'Passed', '–', 'Professional Communication', '–', '–', '–', '0'],
        ['EEX4373 Data Science', 'Passed', 'EEI6273', 'Applied Data Science', 'X → I', '4 → 5', '3 → 2', '1'],
      ]);
      assert.equal(s.typeTitle, 'Industrial');
    });

    test('the converted courses table is hidden when no course is converted, and follows edits', async () => {
      const plain = FIXTURE.map(({ 'converted-level': _l, 'converted-credit': _c, ...c }) => c);
      const s = await page.run(async (t, data) => {
        await t.upload(data); t.tab('stats');
        const hidden = t.$('convertedCard').hidden;
        t.tab('upload');
        t.dataRows('registeredTable')[0].querySelector('[data-action=edit]').click();
        t.select('edit-converted-level', '4');
        t.$('editForm').requestSubmit();
        return { hidden, shown: !t.$('convertedCard').hidden, rows: t.tableText('convertedTable').map(r => [r[0], r[5]]) };
      }, plain);
      assert.equal(s.hidden, true);
      assert.equal(s.shown, true);
      assert.deepEqual(s.rows, [['AGM3263 Communication Skills', '3 → 4']]);
    });

    test('the missing-properties report and inventory check stored values, not converted ones', async () => {
      const data = convert({ EGAP: { 'converted-level': 3 } }); // level is blank
      const s = await page.run(async (t, data) => {
        await t.upload(data); t.tab('stats');
        const egap = t.rows('missingTable').find(r => r.cells[0].textContent.startsWith('EGAP'));
        const inventory = Object.fromEntries(t.tableText('inventoryTable').map(r => [r[0], r[1]]));
        return { missing: egap.cells[egap.cells.length - 1].textContent, level: inventory.Level };
      }, data);
      assert.match(s.missing, /Level/);
      assert.equal(s.level, '8 / 9');
    });

    test('downloads keep the original and the converted values', async () => {
      const data = convert({ EEX4373: {
        'converted-course-code': 'EEI6273', 'converted-name': 'Applied Data Science',
        'converted-type': 'I', 'converted-level': 6, 'converted-credit': 2,
      } });
      const c = await page.run(async (t, data) => {
        await t.upload(data);
        t.$('btnDownload').click();
        return (await t.lastDownload()).data[7];
      }, data);
      assert.deepEqual(
        [c.type, c.category, c.level, c.credit],
        ['X', 'Engineering', 4, 3],
      );
      assert.deepEqual(
        [c['converted-course-code'], c['converted-name'], c['converted-type'], c['converted-level'], c['converted-credit']],
        ['EEI6273', 'Applied Data Science', 'I', 6, 2],
      );
      assert.equal('virtual-credit' in c, false, 'derived values are never stored');
    });

    test('converted fields in other spellings are normalised on upload (BR-03)', async () => {
      const s = await page.run(async t => {
        await t.upload([{
          courseCode: 'EEX4373', name: 'Data Science', credit: 3, status: 'Passed',
          convertedType: 'industrial', 'Converted Code': 'eei6273', 'Converted Course Name': 'Applied Data Science',
          convertedLevel: '6', convertedCredit: '2',
        }]);
        t.dataRows('registeredTable')[0].querySelector('[data-action=edit]').click();
        const modalType = t.$('edit-converted-type').value;
        t.$('cancelEditBtn').click();
        t.$('btnDownload').click();
        return { modalType, data: (await t.lastDownload()).data[0] };
      });
      assert.equal(s.modalType, 'I');
      assert.deepEqual(
        [s.data['converted-type'], s.data['converted-course-code'], s.data['converted-name'], s.data['converted-level'], s.data['converted-credit']],
        ['I', 'EEI6273', 'Applied Data Science', 6, 2],
      );
    });

    test('queue statistics use converted values; total credits include virtual credits (FR-QUE-02)', async () => {
      const s = await page.run(async t => {
        t.tab('add');
        t.$('btnToggleHidden').click();
        await t.submitAdd({
          'course-code': 'EEX4373', name: 'Data Science', 'course-type': 'Elective',
          'converted-type': 'I', 'converted-level': '6', 'converted-credit': '2',
        });
        const body = t.$('queueStatsBody');
        const tables = [...body.querySelectorAll('.q-breakdown table')]
          .map(tb => [...tb.tBodies[0].rows].map(r => [...r.cells].map(c => c.textContent.trim())));
        return { chips: [...body.querySelectorAll('.q-val')].map(e => e.textContent), category: tables[0], level: tables[1] };
      });
      assert.deepEqual(s.chips, ['1', '3', '0', '1'], 'total credits = 2 converted + 1 virtual');
      // Breakdowns use the converted credit only (BR-12).
      assert.deepEqual(s.category, [['I', '1', '2']]);
      assert.deepEqual(s.level, [['Level 6', '1', '2']]);
    });
  });

  describe('untrusted file content', () => {
    test('HTML in uploaded values is shown as text, never executed', async () => {
      const s = await page.run(async t => {
        const evil = '<img src=x onerror="window.__pwned=1">';
        await t.upload([{ code: evil, name: evil, grade: evil, status: evil, type: evil, 'course-type': evil, 'year-taken': evil, 'is-gpa-included': evil }]);
        t.tab('stats');
        t.dataRows('registeredTable')[0].querySelector('[data-action=edit]').click();
        t.$('cancelEditBtn').click();
        await t.submitAdd({ 'course-code': 'EEI4361', name: evil });
        await t.sleep(100);
        return { pwned: !!window.__pwned, imgs: document.querySelectorAll('main img, .modal img').length };
      });
      assert.deepEqual(s, { pwned: false, imgs: 0 });
    });

    test('HTML in values is escaped in the filter dropdowns and search', async () => {
      const s = await page.run(async t => {
        const evil = '<img src=x onerror="window.__pwned=1">';
        await t.upload([{ code: 'A1', name: evil, status: evil, grade: evil, 'course-type': evil }]);
        const status = document.querySelector('#regToolbar [data-filter="status"]');
        t.select(status, evil);
        t.type('regSearch', '<img');
        return {
          pwned: !!window.__pwned,
          imgs: document.querySelectorAll('#regToolbar img, main img').length,
          optionText: [...status.options].map(o => o.textContent).includes(evil),
          rows: t.dataRows('registeredTable').length,
        };
      });
      assert.deepEqual(s, { pwned: false, imgs: 0, optionText: true, rows: 1 });
    });
  });
});
