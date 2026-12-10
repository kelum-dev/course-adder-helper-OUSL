/**
 * "Add New Course" form. Generated from COURSE_FIELDS, with autocomplete
 * from the predefined course list and auto-fill from the course code.
 */
import { COURSE_FIELDS, DEFAULT_STATUS } from '../core/config.js';
import { deriveFromCode, isBlank, normalizeCourse, suggestGpaIncluded } from '../core/course.js';
import { LEVEL3_GPA_WARNING, isLevel3MarkedForGpa } from '../core/gpa.js';
import * as store from '../core/store.js';
import { yearlyCreditIssues, yearlyCreditWarning } from '../core/yearly-credits.js';
import { $, escHtml } from '../utils/dom.js';
import { attachAutocomplete } from './autocomplete.js';
import { linkTypeToCategory, readFormValues, renderFormGroup } from './field-controls.js';
import { showToast } from './toast.js';

const ID_PREFIX = 'add-';
const AUTOCOMPLETE_KEYS = new Set(['course-code', 'name']);

/** Fields filled automatically (from the code). They may be overwritten again until the user edits them. */
const autoFilled = new Set();

/** True while the form holds a level-3 course marked "GPA Included" (warned once per occurrence). */
let level3Warned = false;

const control = key => $(`${ID_PREFIX}${key}`);

function setField(key, value, { onlyIfAuto = false } = {}) {
  const el = control(key);
  if (!el) return;
  if (onlyIfAuto && el.value !== '' && !autoFilled.has(key)) return; // respect user input
  el.value = value ?? '';
  autoFilled.add(key);
}

/** Copy a predefined course into the form, keeping user-entered status, grade and year. */
function fillFromPredefined(course) {
  for (const field of COURSE_FIELDS) {
    if (!isBlank(course[field.key])) setField(field.key, course[field.key]);
  }
}

/** Suggest "GPA Included" from the level and course type, unless the user chose it. */
function suggestGpaFlag() {
  setField('is-gpa-included', suggestGpaIncluded(control('level').value, control('course-type').value), { onlyIfAuto: true });
}

function fillFromCode(code) {
  for (const [key, value] of Object.entries(deriveFromCode(code))) {
    setField(key, value, { onlyIfAuto: true });
  }
  suggestGpaFlag();
}

/** Warn when the form's course becomes a level-3 course marked "GPA Included". */
function checkLevel3Gpa() {
  const conflict = isLevel3MarkedForGpa(normalizeCourse(readFormValues(ID_PREFIX)));
  if (conflict && !level3Warned) showToast(`${LEVEL3_GPA_WARNING}: this course will not count towards it`, 'warn');
  level3Warned = conflict;
}

/** Converted fields filled from the converted course code: original field → converted field. */
const CONVERTED_TARGETS = { name: 'converted-name', type: 'converted-type', level: 'converted-level', credit: 'converted-credit' };

/** Fill converted name/type/level/credit from the predefined list, or else from the code itself. */
function fillConvertedFromCode(code) {
  const known = store.findPredefined(code) ?? {};
  const derived = deriveFromCode(code);
  for (const [key, target] of Object.entries(CONVERTED_TARGETS)) {
    const value = isBlank(known[key]) ? derived[key] : known[key];
    // A value auto-filled from an earlier code is cleared when the new code doesn't give one.
    if (!isBlank(value) || autoFilled.has(target)) setField(target, value, { onlyIfAuto: true });
  }
}

function setHiddenFieldsVisible(visible) {
  document.querySelectorAll('#addFields [data-hidden-field]').forEach(g => { g.hidden = !visible; });
  $('btnToggleHidden').textContent = visible ? '🔼 Hide Hidden Fields' : '🔽 Show Hidden Fields';
  $('btnToggleHidden').setAttribute('aria-expanded', String(visible));
}

function clearForm() {
  $('addCourseForm').reset();
  autoFilled.clear();
  level3Warned = false;
}

/** Validate and add the form's course to the queue. */
function submit() {
  const course = normalizeCourse(readFormValues(ID_PREFIX));
  const code = course['course-code'];

  if (isBlank(code) || isBlank(course.name)) {
    showToast('Course Code and Course Name are required', 'warn');
    return;
  }

  const existing = store.findExisting(code);
  if (existing) {
    const where = existing.source === store.SOURCES.QUEUE ? 'queue' : 'registered courses';
    showToast(`${code} is already in the ${where}`, 'error');
    return;
  }

  if (!store.findPredefined(code)
      && !confirm(`${code} is not in the predefined course list.\nAdd it anyway?`)) {
    return;
  }

  // Only the maximum here: a year's first courses are always below the minimum.
  // The minimum is checked when the queue is registered.
  const registeredAndQueued = Object.values(store.SOURCES).flatMap(store.getCourses);
  const issues = yearlyCreditIssues(registeredAndQueued, [course], { checkMin: false });
  if (issues.length > 0 && !confirm(yearlyCreditWarning(issues, 'Add it to the queue'))) return;

  store.addToQueue(course);
  clearForm();
  control('course-code').focus();
  showToast(`"${course.name}" added to queue`, 'success');
}

/**
 * Fill the form from a picked suggestion. When the course list leaves
 * "GPA Included" blank, it is selected by the rule from the course's level
 * and course type (a value the user already chose is kept). A flag set in
 * the course list is copied as an exception.
 */
function selectPredefined(course) {
  fillFromPredefined(course);
  if (isBlank(course['is-gpa-included'])) suggestGpaFlag();
  checkLevel3Gpa();
}

function initAutocomplete() {
  const predefined = store.getPredefined;

  attachAutocomplete({
    input: control('course-code'),
    dropdown: $('dropCode'),
    search: q => (q ? predefined().filter(c => c['course-code'].includes(q.toUpperCase())) : []),
    renderItem: c => `<strong>${escHtml(c['course-code'])}</strong><span class="sub"> – ${escHtml(c.name)}</span>`,
    onSelect: selectPredefined,
  });

  attachAutocomplete({
    input: control('name'),
    dropdown: $('dropName'),
    search: q => (q.length >= 2 ? predefined().filter(c => String(c.name ?? '').toLowerCase().includes(q.toLowerCase())) : []),
    renderItem: c => `<strong>${escHtml(c.name)}</strong><span class="sub"> – ${escHtml(c['course-code'])}</span>`,
    onSelect: selectPredefined,
  });
}

/**
 * Default values of the add form. The value becomes the input's default, so
 * the form's reset (Clear, and after each add) restores it. Year Taken starts
 * at the current year, so new courses count in the yearly credit warning, and
 * Status at "Not Started".
 */
const FORM_DEFAULTS = { 'year-taken': () => new Date().getFullYear(), status: () => DEFAULT_STATUS };
const defaultValue = key => FORM_DEFAULTS[key]?.() ?? '';

export function initAddForm() {
  $('addFields').innerHTML = COURSE_FIELDS.map(field => {
    if (!AUTOCOMPLETE_KEYS.has(field.key)) return renderFormGroup(field, defaultValue(field.key), ID_PREFIX);
    const dropId = field.key === 'name' ? 'dropName' : 'dropCode';
    return renderFormGroup(field, '', ID_PREFIX, {
      groupClass: 'autocomplete-wrap',
      extraHtml: `<div class="autocomplete-dropdown" id="${dropId}" hidden></div>`,
    });
  }).join('');

  setHiddenFieldsVisible(false);
  linkTypeToCategory(ID_PREFIX);
  initAutocomplete();

  control('course-code').addEventListener('input', e => fillFromCode(e.target.value));
  control('converted-course-code').addEventListener('input', e => fillConvertedFromCode(e.target.value));

  // Once the user touches an auto-filled field it's theirs.
  $('addFields').addEventListener('input', e => {
    const key = e.target.id?.slice(ID_PREFIX.length);
    if (key !== 'course-code' && key !== 'converted-course-code') autoFilled.delete(key);
    if (key === 'level' || key === 'course-type') suggestGpaFlag();
    checkLevel3Gpa();
  });

  $('addCourseForm').addEventListener('submit', e => {
    e.preventDefault();
    submit();
  });
  $('addCourseForm').addEventListener('reset', () => {
    autoFilled.clear();
    level3Warned = false;
  });

  $('btnToggleHidden').addEventListener('click', () => {
    const hiddenNow = document.querySelector('#addFields [data-hidden-field]').hidden;
    setHiddenFieldsVisible(hiddenNow);
  });
}
