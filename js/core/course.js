/**
 * Pure course helpers: normalisation of uploaded data, code parsing and
 * validation checks. No DOM access here.
 */
import {
  COURSE_FIELDS, CONVERTED_FIELDS, CRITICAL_FIELDS, FIELD_BY_KEY, GRADE_POINTS, KEY_ALIASES, TYPE_CODES,
} from './config.js';

const NUMERIC_KEYS = new Set(COURSE_FIELDS.filter(f => f.numeric).map(f => f.key));
const optionValues = field => field.options.map(o => (typeof o === 'object' ? o.value : o));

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

/**
 * Match a fixed-choice value to its option regardless of case/spacing,
 * e.g. "completed" → "Completed", "1 semester" → "1 Semester".
 * Values that match no option are returned unchanged.
 */
function canonicalOption(key, value) {
  const field = FIELD_BY_KEY[key];
  if (field?.control !== 'select' || typeof value !== 'string') return value;
  const wanted = value.trim().toLowerCase();
  return optionValues(field).find(o => String(o).toLowerCase() === wanted) ?? value;
}

/** "A⁺" → "A+", "B–"/"B−" → "B-", "a" → "A", "-" → "". Unknown grades are kept as written. */
function normalizeGrade(grade) {
  const g = String(grade).trim().replace('⁺', '+').replace(/[⁻–—−]/, '-');
  if (g === '-') return '';
  return Object.hasOwn(GRADE_POINTS, g.toUpperCase()) ? g.toUpperCase() : g;
}

const isTypeCode = v => typeof v === 'string' && v.trim().length === 1 && v.trim().toUpperCase() in TYPE_CODES;

/** "Industrial" → "I" */
const typeCodeForName = name =>
  Object.keys(TYPE_CODES).find(code => TYPE_CODES[code].toLowerCase() === String(name).trim().toLowerCase());

/**
 * "type" holds the one-letter code (I, X, M…) and "category" the full name
 * (Industrial, Engineering…). Some files have them the other way round, give
 * a code in both, or only give the name, so fix those cases and fill a
 * missing category.
 */
/** A converted type may be given as a name ("Industrial") or in lower case; store the code. */
function normalizeConvertedType(course) {
  const t = course['converted-type'];
  if (isBlank(t)) return;
  if (isTypeCode(t)) course['converted-type'] = t.trim().toUpperCase();
  else if (typeCodeForName(t)) course['converted-type'] = typeCodeForName(t);
}

function reconcileTypeAndCategory(course) {
  if (!isTypeCode(course.type) && isTypeCode(course.category)) {
    [course.type, course.category] = [course.category, course.type];
  }
  if (!isBlank(course.type) && !isTypeCode(course.type) && typeCodeForName(course.type)) {
    if (isBlank(course.category)) course.category = TYPE_CODES[typeCodeForName(course.type)];
    course.type = typeCodeForName(course.type);
  }
  if (isTypeCode(course.type)) {
    course.type = course.type.trim().toUpperCase();
    if (isBlank(course.category)) course.category = TYPE_CODES[course.type];
  }
  // A one-letter code in "category" (e.g. type "I", category "I") becomes the
  // full name. The type wins when the two letters disagree.
  if (isTypeCode(course.category)) course.category = TYPE_CODES[course.type];
}

/** Clean one value according to its field. */
function normalizeValue(key, value) {
  if (key === 'is-gpa-included' && typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (key === 'grade') return isBlank(value) ? '' : normalizeGrade(value);
  return canonicalOption(key, coerceFieldValue(key, value));
}

/** Turn one raw object (uploaded JSON or predefined DB entry) into a clean course. */
export function normalizeCourse(raw) {
  const course = {};
  for (const [rawKey, rawValue] of Object.entries(raw ?? {})) {
    const key = normalizeKey(rawKey);
    // When two spellings map to the same key, the first non-empty value wins.
    if (isBlank(course[key])) course[key] = normalizeValue(key, rawValue);
  }
  for (const key of ['course-code', 'converted-course-code']) {
    if (!isBlank(course[key])) course[key] = String(course[key]).trim().toUpperCase();
  }
  reconcileTypeAndCategory(course);
  normalizeConvertedType(course);
  return course;
}

/**
 * Derive attributes from a course code, e.g. EEX3345:
 *   index 2 → type (X), index 3 → level (3), index 4 → credit (3).
 * The GPA flag also depends on the course type, see suggestGpaIncluded().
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
  }
  if (credit >= 1 && credit <= 6) derived.credit = credit;
  return derived;
}

/**
 * Suggested "GPA Included" value for a new course. Only a default for the
 * add form: the stored flag can override it for levels 4–6 (exceptions).
 *   level 5 or 6           → Yes
 *   level 4, Compulsory    → Yes; other level-4 courses → No
 *   level 3                → No (never counted in the Real GPA)
 * @returns {'Yes'|'No'|''} '' when the level is unknown
 */
export function suggestGpaIncluded(level, courseType) {
  const n = Number(level);
  if (isBlank(level) || !Number.isInteger(n) || n < 3 || n > 6) return '';
  if (n >= 5) return 'Yes';
  if (n === 4) return String(courseType ?? '').trim().toLowerCase() === 'compulsory' ? 'Yes' : 'No';
  return 'No';
}

export const missingFields = (course, keys) => keys.filter(k => isBlank(course[k]));
export const isMissingCritical = course => missingFields(course, CRITICAL_FIELDS).length > 0;
export const hasConversion = course => CONVERTED_FIELDS.some(k => !isBlank(course[k]));

export const courseLabel = course =>
  `${course['course-code'] ?? ''} ${course.name ?? ''}`.trim() || 'Unknown course';

export const sameCode = (a, b) =>
  !isBlank(a) && !isBlank(b) && String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
