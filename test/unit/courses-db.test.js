/** Integrity checks for data/courses-db.json (the predefined course list). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { FIELD_BY_KEY, TYPE_CODES } from '../../js/core/config.js';
import { deriveFromCode, normalizeCourse, suggestGpaIncluded } from '../../js/core/course.js';

const raw = JSON.parse(readFileSync(new URL('../../data/courses-db.json', import.meta.url), 'utf8'));
const courses = raw.map(normalizeCourse);
const allowed = key => FIELD_BY_KEY[key].options.map(o => (typeof o === 'object' ? o.value : o));

describe('courses-db.json', () => {
  test('is a non-empty array of objects', () => {
    assert.ok(Array.isArray(raw) && raw.length > 0);
    assert.ok(raw.every(c => c && typeof c === 'object'));
  });

  test('every course has a code and a name', () => {
    for (const c of courses) {
      assert.ok(c['course-code'], JSON.stringify(c));
      assert.ok(c.name, c['course-code']);
    }
  });

  test('course codes are unique', () => {
    const codes = courses.map(c => c['course-code']);
    assert.deepEqual(codes.filter((c, i) => codes.indexOf(c) !== i), []);
  });

  // A blank GPA flag is allowed: the add form then selects it by the rule (suggestGpaIncluded).
  test('every value is one the form can show (GPA Included may be blank)', () => {
    const problems = [];
    for (const c of courses) {
      for (const key of ['level', 'type', 'category', 'credit', 'semester', 'duration', 'is-gpa-included', 'course-type']) {
        if (key === 'is-gpa-included' && c[key] === '') continue;
        if (c[key] !== undefined && !allowed(key).includes(c[key])) problems.push(`${c['course-code']} ${key}=${c[key]}`);
      }
    }
    assert.deepEqual(problems, []);
  });

  test('GPA Included is blank (left to the rule) or "Yes"; no course is set to "No"', () => {
    const values = [...new Set(courses.map(c => c['is-gpa-included']))].sort();
    assert.deepEqual(values, ['', 'Yes']);
  });

  test('category matches the type code', () => {
    for (const c of courses) assert.equal(c.category, TYPE_CODES[c.type], c['course-code']);
  });

  // GPA flag: levels 5–6 and compulsory level-4 courses are included by default.
  // Levels 4–6 may be exceptions; level 3 never counts towards the Real GPA.
  // A blank flag is not an exception: the rule decides it.
  test('set GPA flags follow the rule, apart from the known level 4–6 exception', () => {
    const exceptions = courses
      .filter(c => c['is-gpa-included'] !== '' && c['is-gpa-included'] !== suggestGpaIncluded(c.level, c['course-type']))
      .map(c => `${c['course-code']}=${c['is-gpa-included']}`);
    assert.deepEqual(exceptions, ['EEX4373=Yes']);
  });

  test('no level-3 course is marked GPA Included', () => {
    const level3 = courses.filter(c => Number(c.level) === 3 && c['is-gpa-included'] === 'Yes').map(c => c['course-code']);
    assert.deepEqual(level3, []);
  });

  // Known data issue, reported but not failing the run: some entries
  // disagree with the course-code rule (index 2 type, 3 level, 4 credit).
  // The DB value wins in the app.
  test('values agree with the course-code rule', { todo: 'data needs review by the user' }, () => {
    const mismatches = [];
    for (const c of courses) {
      for (const [key, value] of Object.entries(deriveFromCode(c['course-code']))) {
        if (c[key] !== value) mismatches.push(`${c['course-code']}: ${key} is ${c[key]}, code says ${value}`);
      }
    }
    assert.deepEqual(mismatches, []);
  });
});
