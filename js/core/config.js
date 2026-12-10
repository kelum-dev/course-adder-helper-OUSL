/**
 * Static configuration: course schema, lookup tables and app constants.
 * Everything that describes *what* a course is lives here, so the UI
 * (forms, tables, modal) can be generated from it instead of hand-written.
 */

export const PREDEFINED_DB_URL = 'data/courses-db.json';
/** Sample registered courses for visitors and manual testing ("Load Demo Data" button). */
export const DEMO_DATA_URL = 'data/demo-courses.json';
export const DEFAULT_TARGET_CREDITS = 125;
/** Recommended credits per academic year (`year-taken`). Outside it the app warns; it doesn't block. */
export const YEARLY_CREDIT_LIMITS = Object.freeze({ min: 8, max: 38 });

/** Course status values. */
export const STATUS = Object.freeze({
  NOT_STARTED: 'Not Started',
  IN_PROGRESS: 'In Progress',
  PENDING: 'Pending',
  ELIGIBLE: 'Eligible',
  REPEAT: 'Repeat',
  PASSED: 'Passed',
});

/** Status of a new course in the add form. */
export const DEFAULT_STATUS = STATUS.NOT_STARTED;

/**
 * Statuses counted as "In Progress" in the credit progress and statistics:
 * every status except Passed.
 */
export const IN_PROGRESS_STATUSES = Object.freeze(Object.values(STATUS).filter(s => s !== STATUS.PASSED));

/** Course type code (3rd character of the course code) → category name. */
export const TYPE_CODES = Object.freeze({
  X: 'Engineering',
  Y: 'Engineering Projects',
  Z: 'Mathematics',
  I: 'Industrial',
  M: 'Management',
  J: 'General',
  W: 'Industrial Placement',
  E: 'English',
  R: 'Research',
});

/** OUSL grade → Grade Point Value (GPV). Order matters: best first. */
export const GRADE_POINTS = Object.freeze({
  'A+': 4.0, 'A': 4.0, 'A-': 3.7,
  'B+': 3.3, 'B': 3.0, 'B-': 2.7,
  'C+': 2.3, 'C': 2.0, 'C-': 1.7,
  'D+': 1.3, 'D': 1.0, 'E': 0.0,
});

export const GRADES = Object.keys(GRADE_POINTS);

const TYPE_OPTIONS = Object.entries(TYPE_CODES).map(([value, name]) => ({ value, label: `${value} – ${name}` }));

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Course schema. Each field drives the add form, the edit modal and the
 * inline-editable tables.
 *   key      – property name used in the JSON file
 *   control  – 'text' | 'number' | 'select'
 *   options  – for selects: plain values or { value, label }
 *   numeric  – stored as a number in the exported JSON
 *   hidden   – not shown in the tables; editable via the "Edit" modal
 */
export const COURSE_FIELDS = [
  { key: 'course-code',      label: 'Course Code',      control: 'text', placeholder: 'e.g. EEX3345', required: true },
  { key: 'name',             label: 'Course Name',      control: 'text', placeholder: 'e.g. Data Science', required: true },
  { key: 'level',            label: 'Level',            control: 'select', options: range(3, 6), numeric: true },
  { key: 'type',             label: 'Type',             control: 'select', options: TYPE_OPTIONS },
  { key: 'category',         label: 'Category',         control: 'select', options: Object.values(TYPE_CODES) },
  { key: 'credit',           label: 'Credit',           control: 'select', options: range(1, 6), numeric: true },
  { key: 'semester',         label: 'Semester',         control: 'select', options: range(1, 8), numeric: true },
  { key: 'status',           label: 'Status',           control: 'select', options: Object.values(STATUS) },
  { key: 'duration',         label: 'Duration',         control: 'select', options: ['1 Semester', '2 Semester'] },
  { key: 'grade',            label: 'Grade',            control: 'select', options: GRADES },
  { key: 'year-taken',       label: 'Year Taken',       control: 'number', placeholder: 'e.g. 2024', numeric: true },
  { key: 'is-gpa-included',  label: 'GPA Included',     control: 'select', options: ['Yes', 'No'] },
  { key: 'course-type',      label: 'Course Type',      control: 'select', options: ['Compulsory', 'Elective'] },
  // Syllabus conversion: the new course this one maps to. Converted type, level
  // and credit replace the originals in every calculation (see conversion.js).
  { key: 'converted-course-code', label: 'Converted Course Code', control: 'text', placeholder: 'Optional, e.g. EEX5373', hidden: true },
  { key: 'converted-name',        label: 'Converted Course Name', control: 'text', placeholder: 'Optional', hidden: true },
  { key: 'converted-type',        label: 'Converted Type',        control: 'select', options: TYPE_OPTIONS, hidden: true },
  { key: 'converted-level',       label: 'Converted Level',       control: 'select', options: range(3, 6), numeric: true, hidden: true },
  { key: 'converted-credit',      label: 'Converted Credit',      control: 'select', options: range(1, 6), numeric: true, hidden: true },
];

/** Fields that describe a conversion; any of them set marks the course as converted. */
export const CONVERTED_FIELDS = COURSE_FIELDS.map(f => f.key).filter(k => k.startsWith('converted-'));

export const FIELD_BY_KEY = Object.fromEntries(COURSE_FIELDS.map(f => [f.key, f]));

/** Columns shown in the registered / queue tables. */
export const TABLE_FIELDS = COURSE_FIELDS.filter(f => !f.hidden);

/** A row is highlighted as "missing" if any of these are empty. */
export const CRITICAL_FIELDS = ['course-code', 'name', 'level', 'credit', 'status'];

/** Fields checked by the "Empty / Missing Properties" report. */
export const REPORTED_FIELDS = [
  'level', 'type', 'credit', 'semester', 'duration', 'category',
  'year-taken', 'course-code', 'grade', 'status',
];

/**
 * Alternative key spellings accepted in uploaded JSON, keyed by the
 * key lower-cased with '-', '_' and spaces removed.
 */
export const KEY_ALIASES = Object.freeze({
  code: 'course-code',
  coursecode: 'course-code',
  coursename: 'name',
  title: 'name',
  year: 'year-taken',
  yeartaken: 'year-taken',
  gpaincluded: 'is-gpa-included',
  isgpaincluded: 'is-gpa-included',
  coursetype: 'course-type',
  convertedlevel: 'converted-level',
  convertedcredit: 'converted-credit',
  convertedtype: 'converted-type',
  convertedcode: 'converted-course-code',
  convertedcoursecode: 'converted-course-code',
  convertedname: 'converted-name',
  convertedcoursename: 'converted-name',
});
