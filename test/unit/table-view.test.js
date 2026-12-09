import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { normalizeCourse } from '../../js/core/course.js';
import {
  BLANK, FILTER_KEYS, compareValues, emptyViewState, filterOptions, isFiltered, matchesFilters, matchesSearch, viewIndices,
} from '../../js/core/table-view.js';

const FIXTURE = JSON.parse(readFileSync(new URL('../fixtures/registered-courses.json', import.meta.url), 'utf8'))
  .map(normalizeCourse);
const codes = indices => indices.map(i => FIXTURE[i]['course-code']);
const view = state => codes(viewIndices(FIXTURE, { ...emptyViewState(), ...state }));

describe('FILTER_KEYS', () => {
  test('covers every requested column except code and name (those are searched)', () => {
    assert.deepEqual([...FILTER_KEYS].sort(), [
      'category', 'course-type', 'credit', 'duration', 'grade', 'is-gpa-included',
      'level', 'semester', 'status', 'type', 'year-taken',
    ]);
  });
});

describe('matchesSearch', () => {
  const course = { 'course-code': 'EEX4373', name: 'Data Science', 'converted-course-code': 'EEX5373', 'converted-name': 'Applied Data' };
  test('matches code or name, ignoring case and surrounding spaces', () => {
    assert.equal(matchesSearch(course, 'eex43'), true);
    assert.equal(matchesSearch(course, '  science '), true);
    assert.equal(matchesSearch(course, 'web'), false);
  });
  test('also matches the converted code and name', () => {
    assert.equal(matchesSearch(course, '5373'), true);
    assert.equal(matchesSearch(course, 'applied'), true);
  });
  test('numeric codes are searched as text', () => {
    assert.equal(matchesSearch({ 'course-code': 4373 }, '43'), true);
  });
  test('empty or blank search matches everything', () => {
    assert.equal(matchesSearch(course, ''), true);
    assert.equal(matchesSearch(course, '   '), true);
    assert.equal(matchesSearch({}, undefined), true);
  });
});

describe('matchesFilters', () => {
  test('numbers and text compare as text, ignoring case', () => {
    assert.equal(matchesFilters({ level: 5, status: 'Completed' }, { level: '5', status: 'completed' }), true);
    assert.equal(matchesFilters({ level: 5 }, { level: '6' }), false);
  });
  test('every active filter must match (AND)', () => {
    assert.equal(matchesFilters({ level: 5, type: 'I' }, { level: '5', type: 'X' }), false);
  });
  test('BLANK matches only empty values', () => {
    assert.equal(matchesFilters({ grade: '' }, { grade: BLANK }), true);
    assert.equal(matchesFilters({}, { grade: BLANK }), true);
    assert.equal(matchesFilters({ grade: 'A' }, { grade: BLANK }), false);
  });
  test('stored values with extra spaces still match', () => {
    assert.equal(matchesFilters({ status: ' Completed ' }, { status: 'Completed' }), true);
  });
  test('a non-empty filter never matches an empty value', () => {
    assert.equal(matchesFilters({ level: '' }, { level: '3' }), false);
  });
  test('an empty filter value is ignored', () => {
    assert.equal(matchesFilters({ level: 3 }, { level: '' }), true);
  });
});

describe('filterOptions', () => {
  test('lists distinct values in natural order and reports empty values', () => {
    assert.deepEqual(filterOptions(FIXTURE, 'level'), { values: ['3', '4', '5', '6'], hasBlank: true });
    assert.deepEqual(filterOptions(FIXTURE, 'status'), { values: ['Completed', 'Drop', 'Ongoing'], hasBlank: false });
  });
  test('grades are listed best first', () => {
    assert.deepEqual(filterOptions(FIXTURE, 'grade').values, ['A+', 'A', 'A-', 'B+', 'B-']);
  });
  test('an empty list gives no values and no empty option', () => {
    assert.deepEqual(filterOptions([], 'level'), { values: [], hasBlank: false });
  });
  test('trims values and lists each once', () => {
    assert.deepEqual(filterOptions([{ status: ' Completed ' }, { status: 'Completed' }], 'status').values, ['Completed']);
  });
  test('keeps values outside the schema options', () => {
    assert.deepEqual(filterOptions([{ grade: 'Pass' }, { grade: 'A' }], 'grade').values, ['A', 'Pass']);
  });
});

describe('compareValues', () => {
  test('numeric fields compare as numbers', () => {
    assert.ok(compareValues('credit', 10, 9) > 0);
    assert.ok(compareValues('year-taken', '2023', 2024) < 0);
  });
  test('grades compare best first', () => {
    assert.ok(compareValues('grade', 'A+', 'A') < 0);
    assert.ok(compareValues('grade', 'B-', 'C+') < 0);
    assert.ok(compareValues('grade', 'E', 'Pass') < 0, 'unknown grades come after known ones');
  });
  test('text ignores case', () => assert.equal(compareValues('name', 'data', 'Data'), 0));
});

describe('viewIndices', () => {
  test('with no state, returns every index in stored order', () => {
    assert.deepEqual(viewIndices(FIXTURE), FIXTURE.map((_, i) => i));
  });

  test('search, filters and problems-only combine', () => {
    assert.deepEqual(view({ search: 'eei' }), ['EEI3262', 'EEI4346', 'EEI5466', 'EEI6366']);
    assert.deepEqual(view({ search: 'eei', filters: { status: 'Ongoing' } }), ['EEI6366']);
    assert.deepEqual(view({ filters: { type: 'I', level: '5' } }), ['EEI5466']);
    assert.deepEqual(view({ filters: { 'is-gpa-included': 'No', 'course-type': 'Compulsory' } }), ['AGM3263', 'EEI3262', 'EGAP']);
    assert.deepEqual(view({ filters: { semester: '7', duration: '1 Semester', category: 'Industrial' } }), ['EEI6366']);
    assert.deepEqual(view({ filters: { 'year-taken': '2024', credit: '3' } }), ['EEI4346', 'EEX4373']);
  });

  test('problems-only keeps rows missing a critical field', () => {
    assert.deepEqual(view({ problemsOnly: true }), ['EGAP']);
    assert.deepEqual(view({ filters: { grade: BLANK } }), ['MHZ5375', 'EEW5611', 'EEI6366', 'EGAP']);
  });

  test('sorts numbers numerically in both directions, empty values last', () => {
    assert.deepEqual(view({ sort: { key: 'level', dir: 'asc' } }).at(-1), 'EGAP');
    assert.deepEqual(view({ sort: { key: 'level', dir: 'desc' } }).at(-1), 'EGAP');
    assert.equal(view({ sort: { key: 'credit', dir: 'desc' } })[0], 'EEW5611');
    assert.equal(view({ sort: { key: 'level', dir: 'desc' } })[0], 'EEI6366');
  });

  test('sorts grades best first, with ungraded courses last', () => {
    assert.deepEqual(view({ sort: { key: 'grade', dir: 'asc' } }),
      ['EEX4373', 'EEI3262', 'EEI4346', 'EEI5466', 'AGM3263', 'MHZ5375', 'EEW5611', 'EEI6366', 'EGAP']);
    assert.deepEqual(view({ sort: { key: 'grade', dir: 'desc' } }).slice(0, 2), ['AGM3263', 'EEI5466']);
  });

  test('sorts text ignoring case, in both directions', () => {
    const courses = [{ name: 'beta' }, { name: 'Alpha' }, { name: '' }, { name: 'gamma' }];
    const names = dir => viewIndices(courses, { ...emptyViewState(), sort: { key: 'name', dir } }).map(i => courses[i].name);
    assert.deepEqual(names('asc'), ['Alpha', 'beta', 'gamma', '']);
    assert.deepEqual(names('desc'), ['gamma', 'beta', 'Alpha', '']);
  });

  test('numeric fields sort numerically even when stored as text', () => {
    const courses = [{ credit: '10' }, { credit: 9 }, { credit: '2' }];
    assert.deepEqual(viewIndices(courses, { ...emptyViewState(), sort: { key: 'credit', dir: 'asc' } }), [2, 1, 0]);
  });

  test('a filter combined with a sort returns only matching rows, sorted', () => {
    assert.deepEqual(view({ filters: { status: 'Completed' }, sort: { key: 'year-taken', dir: 'desc' } }),
      ['EEI5466', 'EEI4346', 'EEX4373', 'AGM3263', 'EEI3262', 'EGAP']);
  });

  test('an empty list gives no rows', () => {
    assert.deepEqual(viewIndices([], { ...emptyViewState(), search: 'x' }), []);
  });

  test('ties keep the stored order', () => {
    assert.deepEqual(view({ sort: { key: 'status', dir: 'asc' }, filters: { status: 'Ongoing' } }), ['EEW5611', 'EEI6366']);
  });

  test('does not change the courses or their order', () => {
    const before = JSON.stringify(FIXTURE);
    viewIndices(FIXTURE, { ...emptyViewState(), sort: { key: 'name', dir: 'desc' } });
    assert.equal(JSON.stringify(FIXTURE), before);
  });
});

describe('isFiltered', () => {
  test('is false for the empty state and for sort only', () => {
    assert.equal(isFiltered(emptyViewState()), false);
    assert.equal(isFiltered({ ...emptyViewState(), sort: { key: 'level', dir: 'asc' }, search: '  ' }), false);
  });
  test('is false when every filter is cleared to an empty value', () => {
    assert.equal(isFiltered({ ...emptyViewState(), filters: { level: '', grade: '' } }), false);
  });
  test('is true for search, any filter or problems-only', () => {
    assert.equal(isFiltered({ ...emptyViewState(), search: 'x' }), true);
    assert.equal(isFiltered({ ...emptyViewState(), filters: { level: '3' } }), true);
    assert.equal(isFiltered({ ...emptyViewState(), problemsOnly: true }), true);
  });
});
