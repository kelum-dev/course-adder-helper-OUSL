/**
 * Search, filter and sort for the course tables. Pure logic: it works on
 * stored courses and returns their indices in display order, so rows keep
 * their store index and inline edits still write to the right course.
 */
import { FIELD_BY_KEY, GRADES } from './config.js';
import { isBlank, isMissingCritical } from './course.js';
import { naturalCompare, uniqueSorted } from '../utils/collections.js';

/** Columns offered as filter dropdowns (course code and name are covered by the search box). */
export const FILTER_KEYS = [
  'level', 'type', 'category', 'credit', 'semester', 'status',
  'year-taken', 'duration', 'grade', 'is-gpa-included', 'course-type',
];

/** Filter value that matches courses where the field is empty. */
export const BLANK = '__blank__';

/** Fields matched by the search box. */
export const SEARCH_KEYS = ['course-code', 'name', 'converted-course-code', 'converted-name'];

export const emptyViewState = () => ({ search: '', filters: {}, problemsOnly: false, sort: null });

/** A row "has problems" when it is highlighted as missing critical fields. */
export const hasProblems = isMissingCritical;

export function matchesSearch(course, text) {
  const needle = String(text ?? '').trim().toLowerCase();
  if (!needle) return true;
  return SEARCH_KEYS.some(k => String(course[k] ?? '').toLowerCase().includes(needle));
}

export function matchesFilters(course, filters = {}) {
  return Object.entries(filters).every(([key, wanted]) => {
    if (wanted === '' || wanted === undefined || wanted === null) return true;
    if (wanted === BLANK) return isBlank(course[key]);
    return !isBlank(course[key]) && String(course[key]).trim().toLowerCase() === String(wanted).toLowerCase();
  });
}

/** Distinct values of a field (as text, naturally sorted) and whether any course leaves it empty. */
export function filterOptions(courses, key) {
  const values = uniqueSorted(courses.filter(c => !isBlank(c[key])).map(c => String(c[key]).trim()));
  if (key === 'grade') values.sort((a, b) => rank(GRADES, a) - rank(GRADES, b));
  return { values, hasBlank: courses.some(c => isBlank(c[key])) };
}

const rank = (list, value) => {
  const i = list.indexOf(value);
  return i === -1 ? list.length : i;
};

/** Compare two values of a field. Grades sort best first; numbers numerically; the rest as text. */
export function compareValues(key, a, b) {
  if (key === 'grade') {
    const diff = rank(GRADES, String(a)) - rank(GRADES, String(b));
    if (diff !== 0) return diff;
  }
  const field = FIELD_BY_KEY[key];
  if (field?.numeric) return naturalCompare(String(a).trim(), String(b).trim());
  return String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true });
}

/**
 * Indices of the courses to show, in display order.
 * Empty values always sort last, in both directions; ties keep the stored order.
 * @param state { search, filters, problemsOnly, sort: { key, dir: 'asc'|'desc' } | null }
 */
export function viewIndices(courses, state = emptyViewState()) {
  const indices = courses
    .map((course, index) => ({ course, index }))
    .filter(({ course }) =>
      matchesSearch(course, state.search)
      && matchesFilters(course, state.filters)
      && (!state.problemsOnly || hasProblems(course)));

  const sort = state.sort;
  if (sort?.key) {
    const sign = sort.dir === 'desc' ? -1 : 1;
    indices.sort((x, y) => {
      const a = x.course[sort.key];
      const b = y.course[sort.key];
      const blankA = isBlank(a);
      const blankB = isBlank(b);
      if (blankA || blankB) return blankA === blankB ? 0 : blankA ? 1 : -1;
      return sign * compareValues(sort.key, a, b);
    });
  }
  return indices.map(({ index }) => index);
}

/** True when any search text, filter or the problems-only switch is active. */
export const isFiltered = state =>
  Boolean(String(state.search ?? '').trim())
  || state.problemsOnly
  || Object.values(state.filters ?? {}).some(v => v !== '' && v !== undefined && v !== null);
