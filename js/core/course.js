/**
 * Pure course helpers: normalisation of uploaded data, code parsing and
 * validation checks. No DOM access here.
 */
import {
  COURSE_FIELDS, CRITICAL_FIELDS, KEY_ALIASES, TYPE_CODES,
} from './config.js';

const NUMERIC_KEYS = new Set(COURSE_FIELDS.filter(f => f.numeric).map(f => f.key));

export const isBlank = v => v === undefined || v === null || String(v).trim() === '';

/** Map any key spelling ("Year Taken", "courseCode", "is_gpa_included") to the schema key. */
export function normalizeKey(key) {
  const compact = key.toLowerCase().replace(/[-_\s]/g, '');
  return KEY_ALIASES[compact] ?? key.trim().toLowerCase().replace(/[_\s]+/g, '-');
}

/** Store numeric fields as numbers (so the exported JSON stays consistent). */
export function coerceFieldValue(key, value) {
  if (isBlank(value)) return '';
  if (!NUMERIC_KEYS.has(key)) return value;
  const n = Number(String(value).trim());
  return Number.isFinite(n) ? n : value;
}

/** "A⁺" → "A+", "B–" → "B-", "-" → "" */
function normalizeGrade(grade) {
  const g = String(grade).trim().replace('⁺', '+').replace(/[⁻–—]/, '-').toUpperCase();
  return g === '-' ? '' : g;
}

const isTypeCode = v => typeof v === 'string' && v.trim().length === 1 && v.trim().toUpperCase() in TYPE_CODES;

/**
 * "type" holds the one-letter code (I, X, M…) and "category" the full name
 * (Industrial, Engineering…). Some files have them the other way round,
 * so swap them when that is detected, then fill a missing category.
 */
function reconcileTypeAndCategory(course) {
  if (!isTypeCode(course.type) && isTypeCode(course.category)) {
    [course.type, course.category] = [course.category, course.type];
  }
  if (isTypeCode(course.type)) {
    course.type = course.type.trim().toUpperCase();
    if (isBlank(course.category)) course.category = TYPE_CODES[course.type];
  }
}

/** Turn one raw object (uploaded JSON or predefined DB entry) into a clean course. */
export function normalizeCourse(raw) {
  const course = {};
  for (const [rawKey, rawValue] of Object.entries(raw ?? {})) {
    const key = normalizeKey(rawKey);
    // When two spellings map to the same key, the first non-empty value wins.
    if (isBlank(course[key])) course[key] = coerceFieldValue(key, rawValue);
  }
  if (!isBlank(course['course-code'])) course['course-code'] = String(course['course-code']).trim().toUpperCase();
  if (!isBlank(course.grade)) course.grade = normalizeGrade(course.grade);
  reconcileTypeAndCategory(course);
  return course;
}

/**
 * Derive attributes from a course code, e.g. EEX3345:
 *   index 2 → type (X), index 3 → level (3), index 4 → credit (3).
 * Level 5 and 6 courses are included in the GPA.
 */
export function deriveFromCode(code) {
  const c = String(code ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}\d{4}$/.test(c)) return {};

  const derived = {};
  const [type, level, credit] = [c[2], Number(c[3]), Number(c[4])];
  if (type in TYPE_CODES) {
    derived.type = type;
    derived.category = TYPE_CODES[type];
  }
  if (level >= 3 && level <= 6) {
    derived.level = level;
    derived['is-gpa-included'] = level >= 5 ? 'Yes' : 'No';
  }
  if (credit >= 1 && credit <= 6) derived.credit = credit;
  return derived;
}

export const missingFields = (course, keys) => keys.filter(k => isBlank(course[k]));
export const isMissingCritical = course => missingFields(course, CRITICAL_FIELDS).length > 0;
export const hasConversion = course =>
  !isBlank(course['converted-level']) || !isBlank(course['converted-credit']);

export const courseLabel = course =>
  `${course['course-code'] ?? ''} ${course.name ?? ''}`.trim() || 'Unknown course';

export const sameCode = (a, b) =>
  !isBlank(a) && !isBlank(b) && String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
