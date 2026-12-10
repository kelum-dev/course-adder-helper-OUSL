import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  coerceFieldValue, courseLabel, deriveFromCode, hasConversion, isBlank,
  isMissingCritical, missingFields, normalizeCourse, normalizeKey, sameCode, suggestGpaIncluded,
} from '../../js/core/course.js';
import { DEFAULT_STATUS, FIELD_BY_KEY, IN_PROGRESS_STATUSES } from '../../js/core/config.js';

describe('status values', () => {
  test('are the six statuses; Completed, Ongoing and Drop are gone', () => {
    assert.deepEqual(FIELD_BY_KEY.status.options,
      ['Not Started', 'In Progress', 'Pending', 'Eligible', 'Repeat', 'Passed']);
  });
  test('a new course starts as Not Started', () => {
    assert.equal(DEFAULT_STATUS, 'Not Started');
  });
  test('every status except Passed counts as In Progress', () => {
    assert.deepEqual([...IN_PROGRESS_STATUSES], ['Not Started', 'In Progress', 'Pending', 'Eligible', 'Repeat']);
  });
});

describe('isBlank', () => {
  test('treats undefined, null, empty and whitespace as blank', () => {
    for (const v of [undefined, null, '', '   ']) assert.equal(isBlank(v), true, JSON.stringify(v));
  });
  test('treats 0, false and text as filled', () => {
    for (const v of [0, false, 'x', 3]) assert.equal(isBlank(v), false, JSON.stringify(v));
  });
});

describe('normalizeKey', () => {
  const cases = {
    'course-code': 'course-code', 'Course Code': 'course-code', courseCode: 'course-code',
    course_code: 'course-code', code: 'course-code', CODE: 'course-code',
    'Course Name': 'name', title: 'name', Name: 'name',
    'Year Taken': 'year-taken', yearTaken: 'year-taken', year: 'year-taken',
    'is-gpa-included': 'is-gpa-included', isGpaIncluded: 'is-gpa-included', 'GPA Included': 'is-gpa-included',
    courseType: 'course-type', 'Course Type': 'course-type',
    convertedLevel: 'converted-level', 'Converted Credit': 'converted-credit',
    Level: 'level', ' Grade ': 'grade', 'Some Other Key': 'some-other-key',
  };
  for (const [input, expected] of Object.entries(cases)) {
    test(`${JSON.stringify(input)} → ${expected}`, () => assert.equal(normalizeKey(input), expected));
  }
});

describe('coerceFieldValue', () => {
  test('converts numeric fields to numbers', () => {
    assert.equal(coerceFieldValue('level', '3'), 3);
    assert.equal(coerceFieldValue('credit', ' 4 '), 4);
    assert.equal(coerceFieldValue('year-taken', '2024'), 2024);
  });
  test('keeps non-numeric text in numeric fields instead of losing it', () => {
    assert.equal(coerceFieldValue('level', 'three'), 'three');
  });
  test('blank becomes empty string', () => {
    assert.equal(coerceFieldValue('level', null), '');
    assert.equal(coerceFieldValue('name', '  '), '');
  });
  test('leaves text fields as text', () => {
    assert.equal(coerceFieldValue('course-code', '123'), '123');
  });
});

describe('normalizeCourse', () => {
  test('maps key variants and coerces values', () => {
    const c = normalizeCourse({ 'Course Code': ' eex3345 ', Level: '3', Credit: '3', 'Year Taken': '2024' });
    assert.deepEqual(c, { 'course-code': 'EEX3345', level: 3, credit: 3, 'year-taken': 2024 });
  });

  test('first non-empty value wins when two spellings collide', () => {
    const c = normalizeCourse({ 'year-taken': '', 'Year Taken': 2022 });
    assert.equal(c['year-taken'], 2022);
    const d = normalizeCourse({ 'year-taken': 2023, 'Year Taken': 2022 });
    assert.equal(d['year-taken'], 2023);
  });

  test('swaps type/category when the file has them reversed', () => {
    const c = normalizeCourse({ Type: 'Management', Category: 'M' });
    assert.equal(c.type, 'M');
    assert.equal(c.category, 'Management');
  });

  test('upper-cases a lower-case type code and fills the category', () => {
    const c = normalizeCourse({ type: 'x' });
    assert.equal(c.type, 'X');
    assert.equal(c.category, 'Engineering');
  });

  test('a one-letter code in category becomes the full name', () => {
    const c = normalizeCourse({ type: 'I', category: 'I' });
    assert.deepEqual([c.type, c.category], ['I', 'Industrial']);
    assert.equal(normalizeCourse({ Type: 'm', Category: 'm' }).category, 'Management');
  });

  test('when type and category letters disagree, the type wins', () => {
    const c = normalizeCourse({ type: 'i', category: 'x' });
    assert.deepEqual([c.type, c.category], ['I', 'Industrial']);
  });

  test('converts a category name given as the type into code + name', () => {
    const c = normalizeCourse({ type: 'Industrial' });
    assert.equal(c.type, 'I');
    assert.equal(c.category, 'Industrial');
  });

  test('normalises grade symbols', () => {
    assert.equal(normalizeCourse({ grade: 'A⁺' }).grade, 'A+');
    assert.equal(normalizeCourse({ grade: 'A⁻' }).grade, 'A-');
    assert.equal(normalizeCourse({ grade: 'B–' }).grade, 'B-');
    assert.equal(normalizeCourse({ grade: 'B−' }).grade, 'B-'); // U+2212 minus sign
    assert.equal(normalizeCourse({ grade: 'a' }).grade, 'A');
    assert.equal(normalizeCourse({ grade: '-' }).grade, '');
  });

  test('normalises the case of fixed-choice values', () => {
    const c = normalizeCourse({
      status: 'in progress', 'course-type': 'ELECTIVE', 'is-gpa-included': 'yes', duration: '1 semester',
    });
    assert.equal(c.status, 'In Progress');
    assert.equal(normalizeCourse({ status: 'NOT STARTED' }).status, 'Not Started');
    assert.equal(c['course-type'], 'Elective');
    assert.equal(c['is-gpa-included'], 'Yes');
    assert.equal(c.duration, '1 Semester');
  });

  test('accepts booleans for is-gpa-included', () => {
    assert.equal(normalizeCourse({ 'is-gpa-included': true })['is-gpa-included'], 'Yes');
    assert.equal(normalizeCourse({ 'is-gpa-included': false })['is-gpa-included'], 'No');
  });

  test('normalises converted fields: code upper-cased, type as code, level/credit as numbers', () => {
    const c = normalizeCourse({
      'Converted Code': ' eex5373 ', convertedName: 'Data Science', 'converted_type': 'industrial',
      'Converted Level': '5', convertedCredit: '2',
    });
    assert.deepEqual(
      [c['converted-course-code'], c['converted-name'], c['converted-type'], c['converted-level'], c['converted-credit']],
      ['EEX5373', 'Data Science', 'I', 5, 2],
    );
    assert.equal(normalizeCourse({ 'converted-type': 'x' })['converted-type'], 'X');
    assert.equal(normalizeCourse({ 'converted-type': 'Q' })['converted-type'], 'Q', 'unknown values are kept');
  });

  test('keeps unknown properties', () => {
    assert.equal(normalizeCourse({ 'Lecturer Name': 'X' })['lecturer-name'], 'X');
  });

  test('handles null/undefined input', () => {
    assert.deepEqual(normalizeCourse(null), {});
    assert.deepEqual(normalizeCourse(undefined), {});
  });

  test('a "__proto__" key cannot change the object prototype', () => {
    const c = normalizeCourse(JSON.parse('{"__proto__": {"polluted": true}, "name": "x"}'));
    assert.equal(c.polluted, undefined);
    assert.equal(Object.getPrototypeOf(c), Object.prototype);
  });
});

describe('deriveFromCode', () => {
  test('EEX3345 → type X, level 3, credit 3', () => {
    assert.deepEqual(deriveFromCode('EEX3345'), { type: 'X', category: 'Engineering', level: 3, credit: 3 });
  });
  test('does not set the GPA flag (it also needs the course type, see suggestGpaIncluded)', () => {
    assert.equal('is-gpa-included' in deriveFromCode('EEI5466'), false);
  });
  test('is case-insensitive and trims', () => {
    assert.equal(deriveFromCode('  eew5611 ').type, 'W');
  });
  test('ignores out-of-range digits and unknown type letters', () => {
    // Q is not a type code, level 1 and credit 0 are out of range
    assert.deepEqual(deriveFromCode('ABQ1094'), {});
    // level 7 and credit 7 are out of range; the type is still usable
    assert.deepEqual(deriveFromCode('EEX7745'), { type: 'X', category: 'Engineering' });
  });
  test('returns {} for malformed codes', () => {
    for (const code of ['', 'EGAP', 'EEX33', 'EEX33456', '123ABCD', null, undefined]) {
      assert.deepEqual(deriveFromCode(code), {}, String(code));
    }
  });
});

describe('validation helpers', () => {
  const full = { 'course-code': 'A', name: 'n', level: 3, credit: 3, status: 'Passed' };

  test('isMissingCritical', () => {
    assert.equal(isMissingCritical(full), false);
    for (const key of Object.keys(full)) {
      assert.equal(isMissingCritical({ ...full, [key]: '' }), true, key);
    }
  });
  test('missingFields lists blank keys in order', () => {
    assert.deepEqual(missingFields({ a: 1, c: '' }, ['a', 'b', 'c']), ['b', 'c']);
  });
  test('hasConversion', () => {
    assert.equal(hasConversion({}), false);
    assert.equal(hasConversion({ 'converted-level': 4 }), true);
    assert.equal(hasConversion({ 'converted-credit': '3' }), true);
    assert.equal(hasConversion({ 'converted-credit': ' ' }), false);
    assert.equal(hasConversion({ 'converted-type': 'I' }), true);
    assert.equal(hasConversion({ 'converted-course-code': 'EEX5373' }), true);
    assert.equal(hasConversion({ 'converted-name': 'Data Science' }), true);
  });
  test('courseLabel', () => {
    assert.equal(courseLabel({ 'course-code': 'X1', name: 'Name' }), 'X1 Name');
    assert.equal(courseLabel({ name: 'Name' }), 'Name');
    assert.equal(courseLabel({}), 'Unknown course');
  });
  test('sameCode is case/space-insensitive and never matches blanks', () => {
    assert.equal(sameCode('eex3345 ', 'EEX3345'), true);
    assert.equal(sameCode('', ''), false);
    assert.equal(sameCode(undefined, undefined), false);
  });
});

describe('suggestGpaIncluded (automatic GPA Included selection)', () => {
  test('levels 5 and 6 are included, whatever the course type', () => {
    for (const level of [5, 6, '5', ' 6 ']) {
      for (const type of ['Compulsory', 'Elective', '']) assert.equal(suggestGpaIncluded(level, type), 'Yes', `${level} ${type}`);
    }
  });
  test('level 4 is included only when compulsory', () => {
    assert.equal(suggestGpaIncluded(4, 'Compulsory'), 'Yes');
    assert.equal(suggestGpaIncluded('4', 'compulsory '), 'Yes');
    assert.equal(suggestGpaIncluded(4, 'Elective'), 'No');
    assert.equal(suggestGpaIncluded(4, ''), 'No');
    assert.equal(suggestGpaIncluded(4, undefined), 'No');
  });
  test('level 3 is never included', () => {
    assert.equal(suggestGpaIncluded(3, 'Compulsory'), 'No');
    assert.equal(suggestGpaIncluded(3, 'Elective'), 'No');
  });
  test('an unknown or out-of-range level gives no suggestion', () => {
    for (const level of ['', null, undefined, 'x', 2, 7, 4.5]) assert.equal(suggestGpaIncluded(level, 'Compulsory'), '', String(level));
  });
});
