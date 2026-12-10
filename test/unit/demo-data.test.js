/** Checks for data/demo-courses.json, the sample dataset behind the "Load Demo Data" button. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { FIELD_BY_KEY, IN_PROGRESS_STATUSES, STATUS } from '../../js/core/config.js';
import { effectiveCourse } from '../../js/core/conversion.js';
import { hasConversion, isMissingCritical, normalizeCourse, suggestGpaIncluded } from '../../js/core/course.js';
import { calculateGPA, countsForRealGpa, isLevel3MarkedForGpa } from '../../js/core/gpa.js';
import { toCourseList } from '../../js/services/file-io.js';
import { sumCredits, sumTotalCredits, sumVirtualCredits } from '../../js/utils/collections.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const raw = read('../../data/demo-courses.json');
const stored = toCourseList(raw).map(normalizeCourse);
const courses = stored.map(effectiveCourse);
const predefined = new Map(read('../../data/courses-db.json').map(normalizeCourse).map(c => [c['course-code'], c]));
const allowed = key => FIELD_BY_KEY[key].options.map(o => (typeof o === 'object' ? o.value : o));
const byStatus = status => courses.filter(c => c.status === status);
const STATUS_VALUES = Object.values(STATUS);

describe('demo-courses.json', () => {
  test('is a list of 27 course objects with unique codes', () => {
    assert.ok(Array.isArray(raw));
    assert.equal(stored.length, 27);
    const codes = stored.map(c => c['course-code']);
    assert.equal(new Set(codes).size, codes.length);
  });

  test('is already clean: loading it changes no value', () => {
    for (const [i, course] of raw.entries()) assert.deepEqual(stored[i], course, course['course-code']);
  });

  test('every value is one the form can show', () => {
    const problems = [];
    for (const c of stored) {
      for (const key of ['level', 'type', 'category', 'credit', 'semester', 'status', 'duration', 'grade', 'is-gpa-included', 'course-type']) {
        if (c[key] !== '' && !allowed(key).includes(c[key])) problems.push(`${c['course-code']} ${key}=${c[key]}`);
      }
    }
    assert.deepEqual(problems, []);
  });

  test('uses real courses from the predefined list, with the same name and level', () => {
    for (const c of stored) {
      const p = predefined.get(c['course-code']);
      assert.ok(p, `${c['course-code']} is in courses-db.json`);
      assert.equal(c.name, p.name, c['course-code']);
      assert.equal(c.level, p.level, c['course-code']);
    }
  });

  test('follows the GPA Included rules: no level-3 course marked Yes, only known exceptions', () => {
    assert.equal(stored.filter(isLevel3MarkedForGpa).length, 0);
    const exceptions = stored
      .filter(c => c['is-gpa-included'] !== suggestGpaIncluded(c.level, c['course-type']))
      .map(c => c['course-code']);
    assert.deepEqual(exceptions, ['EEX4373', 'EEW5611']);
  });

  test('shows off the main features', () => {
    assert.deepEqual(STATUS_VALUES.filter(s => byStatus(s).length === 0), [], 'every status');
    assert.deepEqual(stored.filter(hasConversion).map(c => c['course-code']), ['EEX3373', 'EEY4189'], 'converted courses');
    assert.deepEqual(stored.filter(isMissingCritical).map(c => c['course-code']), ['EEI5364'], 'one row with a problem');
    assert.ok(stored.some(c => c['course-type'] === 'Elective'), 'an elective');
    assert.equal(new Set(stored.map(c => c['year-taken'])).size, 5, 'five years');
    assert.equal(new Set(stored.map(c => c.level)).size, 4, 'levels 3–6');
  });

  test('gives the expected statistics', () => {
    assert.equal(sumTotalCredits(byStatus('Passed')), 62);
    assert.equal(sumTotalCredits(courses.filter(c => IN_PROGRESS_STATUSES.includes(c.status))), 18);
    assert.equal(sumVirtualCredits(courses), 1, 'EEX3373 converted from 4 to 3 credits');
    assert.equal(sumCredits(courses.filter(countsForRealGpa)), 40);
    assert.equal(calculateGPA(courses.filter(countsForRealGpa)).toFixed(2), '3.32');
    assert.equal(calculateGPA(courses).toFixed(2), '3.38');
  });
});
