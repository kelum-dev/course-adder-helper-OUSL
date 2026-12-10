/**
 * Course queue on the "Add Courses" tab: the editable queue table, its
 * live statistics, and the Register / Clear actions.
 */
import { TYPE_CODES } from '../core/config.js';
import { effectiveCourse } from '../core/conversion.js';
import * as store from '../core/store.js';
import { yearlyCreditIssues, yearlyCreditWarning } from '../core/yearly-credits.js';
import { groupBy, naturalCompare, sumCredits, sumTotalCredits } from '../utils/collections.js';
import { $, escHtml } from '../utils/dom.js';
import { createCourseTable } from './course-table.js';
import { openEditModal } from './edit-modal.js';
import { showToast } from './toast.js';

const chip = (value, label, cls = '') =>
  `<div class="q-chip ${cls}"><div class="q-val">${value}</div><div class="q-lbl">${label}</div></div>`;

/** A small "key | courses | credits" table. Credits are converted credits, without virtual ones (BR-12). */
function breakdown(title, heading, groups, formatKey) {
  const rows = [...groups].map(([key, list]) =>
    `<tr><td>${formatKey(key)}</td><td>${list.length}</td><td>${sumCredits(list)}</td></tr>`).join('');
  return `
    <div class="q-breakdown">
      <div class="q-breakdown-title">${title}</div>
      <table>
        <thead><tr><th>${heading}</th><th>Courses</th><th>Credits</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function renderStats() {
  // Converted type/level/credit apply here too; credits include virtual credits.
  const queue = store.getCourses(store.SOURCES.QUEUE).map(effectiveCourse);
  const body = $('queueStatsBody');

  if (queue.length === 0) {
    body.innerHTML = '<div class="queue-stats-empty">Add courses to the queue to see live statistics.</div>';
    return;
  }

  const byType = [...groupBy(queue, c => c.type || '–')].sort((a, b) => b[1].length - a[1].length);
  const byLevel = [...groupBy(queue, c => c.level || '–')].sort((a, b) => naturalCompare(a[0], b[0]));
  const byCourseType = groupBy(queue, c => c['course-type'] || '–');

  body.innerHTML = `
    <div class="queue-top-stats">
      ${chip(queue.length, 'Total Courses')}
      ${chip(sumTotalCredits(queue), 'Total Credits', 'accent')}
      ${chip(queue.filter(c => c['course-type'] === 'Compulsory').length, 'Compulsory', 'success')}
      ${chip(queue.filter(c => c['course-type'] === 'Elective').length, 'Elective', 'warn')}
    </div>
    <div class="queue-breakdown-row">
      ${breakdown('📂 By Category', 'Category', byType,
        t => `<span class="q-pill" title="${escHtml(TYPE_CODES[t] ?? '')}">${escHtml(t)}</span>`)}
      ${breakdown('📶 By Level', 'Level', byLevel, lv => `<strong>Level ${escHtml(lv)}</strong>`)}
      ${breakdown('🏷 By Course Type', 'Type', byCourseType,
        ct => `<span class="q-pill ${escHtml(String(ct).toLowerCase())}">${escHtml(ct)}</span>`)}
    </div>`;
}

function renderHeader() {
  const count = store.getCourses(store.SOURCES.QUEUE).length;
  $('queueCount').textContent = count;
  $('btnRegisterAll').disabled = count === 0;
  $('btnClearQueue').disabled = count === 0;
}

/**
 * Warn (8–38 credits per year) before registering. Queued courses whose code
 * is already registered stay in the queue, so they are not counted.
 * @returns {boolean} true to go ahead
 */
function confirmYearlyCredits() {
  const registered = store.getCourses(store.SOURCES.REGISTERED);
  const adding = store.getCourses(store.SOURCES.QUEUE)
    .filter(c => store.findExisting(c['course-code'])?.source !== store.SOURCES.REGISTERED);
  const issues = yearlyCreditIssues(registered, adding);
  return issues.length === 0 || confirm(yearlyCreditWarning(issues, 'Register'));
}

export function initQueueView() {
  createCourseTable({
    source: store.SOURCES.QUEUE,
    table: $('queueTable'),
    emptyText: '📭 No courses in the queue yet. Use the form above to add courses.',
    onEdit: openEditModal,
  });

  $('btnRegisterAll').addEventListener('click', () => {
    if (!confirmYearlyCredits()) return;
    const { added, skipped } = store.registerQueue();
    if (added > 0) showToast(`${added} course(s) registered`, 'success');
    if (skipped.length > 0) {
      const codes = skipped.map(c => c['course-code']).join(', ');
      showToast(`Already registered, left in the queue: ${codes}`, 'warn');
    }
  });

  $('btnClearQueue').addEventListener('click', () => {
    if (confirm('Remove all courses from the queue?')) store.clearQueue();
  });

  store.subscribe(source => {
    if (source !== store.SOURCES.QUEUE) return;
    renderHeader();
    renderStats();
  });
  renderHeader();
  renderStats();
}
