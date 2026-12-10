/**
 * "Statistics" tab. Everything here is derived from the registered
 * courses and re-rendered whenever they change.
 *
 * Calculations use effective courses (converted type/level/credit applied,
 * see core/conversion.js). The data-quality reports (missing properties,
 * property inventory) look at the stored values.
 */
import {
  DEFAULT_TARGET_CREDITS, FIELD_BY_KEY, GRADES, GRADE_POINTS, IN_PROGRESS_STATUSES, REPORTED_FIELDS, STATUS,
  TABLE_FIELDS, TYPE_CODES,
} from '../core/config.js';
import { effectiveCourse, virtualCredit } from '../core/conversion.js';
import { courseLabel, hasConversion, isBlank, missingFields } from '../core/course.js';
import {
  LEVEL3_GPA_WARNING, calculateGPA, countsForRealGpa, formatGPA, gpaExclusionReason,
} from '../core/gpa.js';
import * as store from '../core/store.js';
import { initWhatIf, renderWhatIf } from './what-if-view.js';
import {
  groupBy, naturalCompare, percent, sumCredits, sumTotalCredits, sumVirtualCredits, uniqueSorted,
} from '../utils/collections.js';
import { $, cell, escHtml } from '../utils/dom.js';

const registered = () => store.getCourses(store.SOURCES.REGISTERED);
const effectiveRegistered = () => registered().map(effectiveCourse);
const passedCourses = courses => courses.filter(c => c.status === STATUS.PASSED);
/** In Progress, Repeat, Pending, Not Started and Eligible courses: everything not yet passed. */
const inProgressCourses = courses => courses.filter(c => IN_PROGRESS_STATUSES.includes(c.status));
const IN_PROGRESS_HINT = `Counts ${IN_PROGRESS_STATUSES.join(', ')}`;

/* ── Small rendering helpers ───────────────────────── */

const thead = headings => `<thead><tr>${headings.map(h => `<th>${h}</th>`).join('')}</tr></thead>`;

function setTable(id, headings, rows, emptyText = 'No data') {
  $(id).innerHTML = rows.length
    ? `${thead(headings)}<tbody>${rows.join('')}</tbody>`
    : `<tbody><tr><td class="empty-cell">${emptyText}</td></tr></tbody>`;
}

/** "EEX4373 Data Science → EEX5373 Data Science" for converted courses. */
function fullLabel(course) {
  if (!hasConversion(course)) return courseLabel(course);
  const target = `${course['converted-course-code'] ?? ''} ${course['converted-name'] ?? ''}`.trim();
  return `${courseLabel(course)} 🔄 ${target || 'converted'}`;
}

/** Credits cell: "2 (+1 virtual)" when the course has virtual credits. */
const creditCell = c => (c['virtual-credit'] > 0
  ? `${cell(c.credit)} <small class="text-muted">(+${c['virtual-credit']} virtual)</small>`
  : cell(c.credit));

/** Course codes (🔄 marks converted ones), with the full name on hover. */
const courseList = list => `<small>${list.map(c =>
  `<span title="${escHtml(fullLabel(c))}">${escHtml(c['course-code'] || c.name || '?')}${hasConversion(c) ? '🔄' : ''}</span>`).join(', ')}</small>`;

/**
 * Generic "group | total | [credits] | courses" table used by the
 * category, level, grade, course-type and GPA-inclusion breakdowns.
 */
function renderGroupTable(id, courses, { heading, keyFn, sort, formatKey = cell, withCredits = true }) {
  let groups = [...groupBy(courses, keyFn)];
  if (sort) groups = groups.sort(([a], [b]) => sort(a, b));
  const rows = groups.map(([key, list]) => `<tr>
      <td>${formatKey(key)}</td>
      <td>${list.length}</td>
      ${withCredits ? `<td>${sumCredits(list)}</td>` : ''}
      <td>${courseList(list)}</td>
    </tr>`);
  setTable(id, [heading, 'Total', ...(withCredits ? ['Credits'] : []), 'Courses'], rows);
}

/* ── Sections ──────────────────────────────────────── */

function renderProgress(courses) {
  const entered = Number($('totalCreditsTarget').value);
  const target = entered > 0 ? entered : DEFAULT_TARGET_CREDITS;
  const passed = sumTotalCredits(passedCourses(courses));
  const inProgress = sumTotalCredits(inProgressCourses(courses));
  const remaining = Math.max(0, target - passed - inProgress);
  const virtual = sumVirtualCredits([...passedCourses(courses), ...inProgressCourses(courses)]);

  $('progressText').textContent =
    `${passed} passed + ${inProgress} in progress = ${passed + inProgress} / ${target} (${remaining} remaining)`
    + (virtual > 0 ? `, incl. ${virtual} virtual` : '');

  const setSegment = (id, credits, width) => {
    $(id).style.width = `${width}%`;
    $(id).textContent = credits > 0 ? credits : '';
  };
  setSegment('progPassed', passed, percent(passed, target));
  setSegment('progInProgress', inProgress, percent(Math.min(inProgress, Math.max(0, target - passed)), target));
  $('progressBar').setAttribute('aria-valuenow', String(passed + inProgress));
  $('progressBar').setAttribute('aria-valuemax', String(target));
}

function renderSummary(courses) {
  const passed = passedCourses(courses);
  const inProgress = inProgressCourses(courses);
  const cards = [
    ['Total Courses', courses.length, ''],
    ['Passed', passed.length, 'success'],
    ['In Progress', inProgress.length, 'warn', IN_PROGRESS_HINT],
    ['Passed Credits', sumTotalCredits(passed), 'success'],
    ['In Progress Credits', sumTotalCredits(inProgress), 'warn', IN_PROGRESS_HINT],
    ['GPA-Included Credits', sumCredits(courses.filter(countsForRealGpa)), '',
      'Credits of courses counted in the Real GPA (GPA Included, not level 3)'],
    ['Virtual Credits', sumVirtualCredits([...passed, ...inProgress]), 'virtual',
      'Original credits not covered by a converted course: counted in the total credits, not in the GPA'],
  ];
  $('summaryStats').innerHTML = cards.map(([label, value, cls, title]) => `
    <div class="stat-card ${cls}"${title ? ` title="${escHtml(title)}"` : ''} data-stat="${escHtml(label)}">
      <div class="stat-val">${value}</div>
      <div class="stat-lbl">${label}</div>
    </div>`).join('');
}

function renderGPA(courses) {
  const realGPA = calculateGPA(courses.filter(countsForRealGpa));
  const overallGPA = calculateGPA(courses);
  const gradePoints = Object.entries(GRADE_POINTS).map(([g, p]) => `${g}=${p.toFixed(1)}`).join(', ');

  $('gpaRow').innerHTML = `
    <div class="gpa-box">
      <div class="gpa-val">${formatGPA(realGPA)}</div>
      <div class="gpa-lbl">Real GPA (GPA-included only)</div>
    </div>
    <div class="gpa-box accent">
      <div class="gpa-val">${formatGPA(overallGPA)}</div>
      <div class="gpa-lbl">Overall GPA (all graded)</div>
    </div>
    <div class="gpa-formula">
      <strong>GPA</strong> = Σ(GPV × Credit) / Σ(Credit)<br>${gradePoints}
    </div>`;

  const excluded = courses
    .map(c => ({ course: c, reason: gpaExclusionReason(c) }))
    .filter(x => x.reason);
  // Flagged "GPA Included" but level 3: left out of the Real GPA (and its credits).
  const level3 = courses.filter(c => c['is-gpa-included'] === 'Yes' && !countsForRealGpa(c));

  $('gpaExcluded').innerHTML = (excluded.length === 0 ? '' : `
    <h3>⚠️ Excluded from GPA (${excluded.length})</h3>
    <ul>${excluded.map(x => `<li>${escHtml(fullLabel(x.course))} – ${escHtml(x.reason)}</li>`).join('')}</ul>`)
    + (level3.length === 0 ? '' : `
    <h3 id="gpaLevel3">⚠️ Not counted in the Real GPA (${level3.length})</h3>
    <p class="text-muted">${escHtml(LEVEL3_GPA_WARNING)}, even when marked GPA Included.</p>
    <ul>${level3.map(c => `<li>${escHtml(fullLabel(c))} – level 3, marked GPA Included</li>`).join('')}</ul>`);
}

/** "4 → 6" when a converted value is set, otherwise "–". */
function changeCell(original, converted, title = '') {
  if (isBlank(converted)) return '<span class="text-muted">–</span>';
  const tip = title ? ` title="${escHtml(title)}"` : '';
  return `<span${tip}><span class="text-muted">${cell(original)} →</span> <strong>${escHtml(converted)}</strong></span>`;
}

/** Every course with at least one converted value, with all its converted values (stored data). */
function renderConvertedTable(stored) {
  const converted = stored.filter(hasConversion);
  $('convertedCard').hidden = converted.length === 0;
  $('convertedTotal').textContent = converted.length;
  if (converted.length === 0) return;

  const rows = converted.map(c => {
    const virtual = virtualCredit(c);
    return `<tr>
      <td>${escHtml(courseLabel(c))}</td>
      <td>${cell(c.status)}</td>
      <td>${cell(c['converted-course-code'])}</td>
      <td>${cell(c['converted-name'])}</td>
      <td>${changeCell(c.type, c['converted-type'], TYPE_CODES[c['converted-type']] ?? '')}</td>
      <td>${changeCell(c.level, c['converted-level'])}</td>
      <td>${changeCell(c.credit, c['converted-credit'])}</td>
      <td>${virtual > 0 ? `<strong>${virtual}</strong>` : '<span class="text-muted">0</span>'}</td>
    </tr>`;
  });
  setTable('convertedTable', [
    'Course', 'Status', 'Converted Code', 'Converted Name', 'Type', 'Level', 'Credit', 'Virtual Credits',
  ], rows);
}

function renderStatusTable(courses) {
  const rows = [...groupBy(courses, c => c.status || 'Unknown')].map(([status, list]) =>
    `<tr><td>${escHtml(status)}</td><td>${list.length}</td><td>${sumTotalCredits(list)}</td></tr>`);
  setTable('statusTable', ['Status', 'Courses', 'Credits'], rows);
}

function renderInProgressTable(courses) {
  const rows = inProgressCourses(courses).map(c => `<tr>
      <td>${escHtml(fullLabel(c))}</td><td>${cell(c.status)}</td><td>${cell(c.level)}</td><td>${cell(c.semester)}</td>
      <td>${creditCell(c)}</td><td>${cell(c.type)}</td><td>${cell(c.category)}</td>
    </tr>`);
  setTable('inProgressTable', ['Course', 'Status', 'Level', 'Sem', 'Credits', 'Type', 'Category'], rows,
    'No courses in progress');
}

function renderMissingTable(courses) {
  const rows = courses
    .map(c => ({ course: c, missing: missingFields(c, REPORTED_FIELDS) }))
    .filter(x => x.missing.length > 0)
    .map(({ course: c, missing }) => `<tr class="hl-missing">
        <td>${escHtml(courseLabel(c))}</td>
        ${REPORTED_FIELDS.map(k => `<td>${cell(c[k])}</td>`).join('')}
        <td>${missing.map(k => escHtml(FIELD_BY_KEY[k].label)).join(' · ')}</td>
      </tr>`);
  const headings = ['Course', ...REPORTED_FIELDS.map(k => escHtml(FIELD_BY_KEY[k].label)), 'Missing'];
  $('missingTable').innerHTML = rows.length
    ? `${thead(headings)}<tbody>${rows.join('')}</tbody>`
    : '<tbody><tr><td class="empty-cell ok">✅ No missing properties!</td></tr></tbody>';
}

function populateYearFilter(courses) {
  const select = $('yearSelect');
  const current = select.value;
  const years = uniqueSorted(courses.map(c => c['year-taken']));
  select.innerHTML = '<option value="">– All Years –</option>' + years
    .map(y => `<option value="${escHtml(y)}"${String(y) === current ? ' selected' : ''}>${escHtml(y)}</option>`)
    .join('');
}

function renderYearTable() {
  const year = $('yearSelect').value;
  const courses = effectiveRegistered().filter(c => !year || String(c['year-taken']) === year);
  const rows = courses.map(c => `<tr>
      <td>${escHtml(fullLabel(c))}</td><td>${cell(c['year-taken'])}</td><td>${cell(c.semester)}</td>
      <td>${creditCell(c)}</td><td>${cell(c.status)}</td>
    </tr>`);
  setTable('yearTable', ['Course', 'Year', 'Sem', 'Credits', 'Status'], rows, 'No courses for this year');
}

function renderInventory(courses) {
  const MAX_VALUES = 8;
  const rows = TABLE_FIELDS.filter(f => f.key !== 'name').map(field => {
    const used = courses.filter(c => !missingFields(c, [field.key]).length).length;
    const values = uniqueSorted(courses.map(c => c[field.key]));
    const shown = values.slice(0, MAX_VALUES).join(', ') + (values.length > MAX_VALUES ? ' …' : '');
    return `<tr><td>${escHtml(field.label)}</td><td>${used} / ${courses.length}</td><td><small>${escHtml(shown)}</small></td></tr>`;
  });
  setTable('inventoryTable', ['Property', 'Used in', 'Unique values'], rows);
}

/* ── Public ────────────────────────────────────────── */

export function renderStats() {
  const stored = registered();
  $('statsEmpty').hidden = stored.length > 0;
  $('statsContent').hidden = stored.length === 0;
  if (stored.length === 0) return;
  const courses = stored.map(effectiveCourse);

  renderProgress(courses);
  renderSummary(courses);
  renderGPA(courses);
  renderWhatIf(courses);
  renderConvertedTable(stored);
  renderStatusTable(courses);
  renderInProgressTable(courses);

  const gradeOrder = [...GRADES, '–'];
  renderGroupTable('categoryTable', courses, {
    heading: 'Category',
    keyFn: c => c.type || 'Unknown',
    sort: naturalCompare, // keys aren't always strings (e.g. a numeric type in an uploaded file)
    formatKey: t => `<span class="badge badge-blue">${escHtml(t)}</span> ${escHtml(TYPE_CODES[t] ?? '')}`,
  });
  renderGroupTable('levelTable', courses, { heading: 'Level', keyFn: c => c.level || 'Unknown', sort: naturalCompare });
  renderGroupTable('gradeTable', courses, {
    heading: 'Grade',
    keyFn: c => c.grade || '–',
    sort: (a, b) => gradeOrder.indexOf(a) - gradeOrder.indexOf(b),
    formatKey: g => `<strong>${escHtml(g)}</strong>`,
    withCredits: false,
  });
  renderGroupTable('courseTypeTable', courses, { heading: 'Course Type', keyFn: c => c['course-type'] || 'Unknown', withCredits: false });
  renderGroupTable('gpaIncTable', courses, {
    heading: 'GPA Included',
    keyFn: c => c['is-gpa-included'] || 'Unknown',
    formatKey: v => ({ Yes: '✅ Yes', No: '❌ No' })[v] ?? escHtml(v),
    withCredits: false,
  });

  renderMissingTable(stored);
  renderInventory(stored);
  populateYearFilter(stored);
  renderYearTable();
}

export function initStatsView() {
  $('totalCreditsTarget').value = DEFAULT_TARGET_CREDITS;
  $('totalCreditsDefault').textContent = `(default: ${DEFAULT_TARGET_CREDITS})`;
  $('totalCreditsTarget').addEventListener('input', () => renderProgress(effectiveRegistered()));
  $('yearSelect').addEventListener('change', renderYearTable);
  initWhatIf();

  store.subscribe(source => {
    if (source === store.SOURCES.REGISTERED) renderStats();
  });
  renderStats();
}
