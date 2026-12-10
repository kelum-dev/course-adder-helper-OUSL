/**
 * "What-if GPA" card on the Statistics tab: pick an expected grade for each
 * course not yet passed and see the projected Real and Overall GPA. Expected grades
 * are kept only in memory for the projection; the courses are never changed.
 */
import { GRADES } from '../core/config.js';
import { countsForRealGpa, formatGPA, isWhatIfCourse, projectGPA, whatIfKey } from '../core/gpa.js';
import { courseLabel } from '../core/course.js';
import { $, cell, escHtml } from '../utils/dom.js';

/** whatIfKey → expected grade. Survives re-renders, so edits elsewhere keep the user's choices. */
const expected = new Map();
let open = [];         // effective courses not yet passed, shown in the table
let allCourses = [];   // effective registered courses

function gradeSelect(course) {
  const key = whatIfKey(course);
  const chosen = expected.get(key) ?? '';
  const options = GRADES.map(g => `<option value="${g}"${g === chosen ? ' selected' : ''}>${g}</option>`).join('');
  return `<select data-whatif="${escHtml(key)}" aria-label="Expected grade for ${escHtml(courseLabel(course))}">
    <option value="">–</option>${options}</select>`;
}

function inRealGpa(course) {
  if (countsForRealGpa(course)) return '✅ Real + Overall';
  return `<span class="text-muted">Overall only</span>`;
}

const delta = (now, then) => {
  if (now === null || then === null) return '';
  const diff = Number(then.toFixed(2)) - Number(now.toFixed(2));
  if (Math.abs(diff) < 0.005) return '<span class="whatif-delta">±0.00</span>';
  return `<span class="whatif-delta">${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(2)}</span>`;
};

function renderResults() {
  const { current, projected } = projectGPA(allCourses, expected);
  const chosen = open.filter(c => expected.has(whatIfKey(c))).length;
  const box = (label, now, then, cls = '') => `
    <div class="gpa-box ${cls}" data-whatif-result="${label}">
      <div class="gpa-val">${formatGPA(then)}</div>
      <div class="gpa-lbl">Projected ${label} GPA</div>
      <div class="whatif-now">now ${formatGPA(now)} ${delta(now, then)}</div>
    </div>`;
  $('whatIfResults').innerHTML = `
    ${box('Real', current.real, projected.real)}
    ${box('Overall', current.overall, projected.overall, 'accent')}
    <p class="whatif-note text-muted">${chosen} of ${open.length} course(s) not yet passed have an expected grade.
      Expected grades are only used here: they are not saved and are not in the download.</p>`;
  $('btnWhatIfClear').disabled = chosen === 0;
}

/** Re-render the card from the effective registered courses. */
export function renderWhatIf(courses) {
  allCourses = courses;
  open = courses.filter(isWhatIfCourse);
  $('whatIfEmpty').hidden = open.length > 0;
  $('whatIfBody').hidden = open.length === 0;
  $('whatIfActions').hidden = open.length === 0;
  if (open.length === 0) return;

  $('whatIfTable').innerHTML = `
    <thead><tr><th>Course</th><th>Status</th><th>Credits</th><th>Counts in</th><th>Expected grade</th></tr></thead>
    <tbody>${open.map(c => `<tr>
      <td>${escHtml(courseLabel(c))}</td><td>${cell(c.status)}</td><td>${cell(c.credit)}</td><td>${inRealGpa(c)}</td><td>${gradeSelect(c)}</td>
    </tr>`).join('')}</tbody>`;
  renderResults();
}

export function initWhatIf() {
  // Only the results change on a grade choice, so the select keeps focus.
  $('whatIfTable').addEventListener('change', e => {
    const key = e.target.dataset?.whatif;
    if (key === undefined) return;
    if (e.target.value) expected.set(key, e.target.value);
    else expected.delete(key);
    renderResults();
  });
  $('whatIfFillAll').addEventListener('change', e => {
    if (!e.target.value) return;
    for (const c of open) expected.set(whatIfKey(c), e.target.value);
    e.target.value = '';
    renderWhatIf(allCourses);
  });
  $('btnWhatIfClear').addEventListener('click', () => {
    expected.clear();
    renderWhatIf(allCourses);
  });
}
