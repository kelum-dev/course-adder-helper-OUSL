import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { GRADE_POINTS } from '../../js/core/config.js';
import {
  calculateGPA, countsForRealGpa, formatGPA, gpaExclusionReason, isGradable, isLevel3MarkedForGpa, isWhatIfCourse,
  projectCourses, projectGPA, whatIfKey,
} from '../../js/core/gpa.js';

describe('GRADE_POINTS', () => {
  test('matches the OUSL grade table', () => {
    assert.deepEqual(GRADE_POINTS, {
      'A+': 4.0, 'A': 4.0, 'A-': 3.7, 'B+': 3.3, 'B': 3.0, 'B-': 2.7,
      'C+': 2.3, 'C': 2.0, 'C-': 1.7, 'D+': 1.3, 'D': 1.0, 'E': 0.0,
    });
  });
});

describe('calculateGPA', () => {
  test('is the credit-weighted mean of grade points', () => {
    const gpa = calculateGPA([{ grade: 'A', credit: 3 }, { grade: 'B', credit: 2 }]);
    assert.equal(gpa, (4 * 3 + 3 * 2) / 5);
  });

  test('accepts credits given as strings', () => {
    assert.equal(calculateGPA([{ grade: 'B+', credit: '4' }]), 3.3);
  });

  test('an E grade counts with 0 points', () => {
    assert.equal(calculateGPA([{ grade: 'A', credit: 2 }, { grade: 'E', credit: 2 }]), 2);
  });

  test('skips ungraded, zero-credit and unknown-grade courses', () => {
    const gpa = calculateGPA([
      { grade: 'A', credit: 3 },
      { grade: '', credit: 3 },
      { grade: 'A', credit: 0 },
      { grade: 'Pass', credit: 3 },
    ]);
    assert.equal(gpa, 4);
  });

  test('any status counts when the grade and credit are valid', () => {
    for (const status of ['Passed', 'In Progress', 'Pending', 'Eligible', 'Repeat', 'Not Started', '']) {
      assert.equal(calculateGPA([{ grade: 'A', credit: 3, status }, { grade: 'C', credit: 3, status: 'Passed' }]), 3, status);
    }
  });

  test('returns null when nothing is gradable', () => {
    assert.equal(calculateGPA([]), null);
    assert.equal(calculateGPA([{ status: 'In Progress', credit: 3 }]), null);
  });

  test('grade names are not looked up on the prototype', () => {
    assert.equal(calculateGPA([{ grade: 'toString', credit: 3 }]), null);
  });
});

describe('gpaExclusionReason', () => {
  test('explains why a course is excluded', () => {
    assert.equal(gpaExclusionReason({ credit: 3 }), 'no grade');
    assert.equal(gpaExclusionReason({ grade: 'A' }), 'no credit');
    assert.equal(gpaExclusionReason({}), 'no grade, no credit');
    assert.equal(gpaExclusionReason({ grade: 'P', credit: 1 }), 'unknown grade "P"');
  });
  test('returns null for gradable courses', () => {
    assert.equal(gpaExclusionReason({ grade: 'C', credit: 2, status: 'Passed' }), null);
    assert.equal(gpaExclusionReason({ grade: 'E', credit: 3, status: 'Repeat' }), null);
    assert.equal(isGradable({ grade: 'C', credit: 2 }), true);
  });
});

describe('formatGPA', () => {
  test('two decimals, dash for null', () => {
    assert.equal(formatGPA(3.456), '3.46');
    assert.equal(formatGPA(4), '4.00');
    assert.equal(formatGPA(null), '–');
  });
});

describe('countsForRealGpa (level 3 never counts)', () => {
  test('a GPA-included course at levels 4–6 counts', () => {
    for (const level of [4, 5, 6, '5']) assert.equal(countsForRealGpa({ level, 'is-gpa-included': 'Yes' }), true, String(level));
  });
  test('a level-3 course never counts, even when marked GPA Included', () => {
    assert.equal(countsForRealGpa({ level: 3, 'is-gpa-included': 'Yes' }), false);
    assert.equal(countsForRealGpa({ level: '3', 'is-gpa-included': 'Yes' }), false);
  });
  test('a course not marked GPA Included never counts', () => {
    assert.equal(countsForRealGpa({ level: 6, 'is-gpa-included': 'No' }), false);
    assert.equal(countsForRealGpa({ level: 6 }), false);
  });
  test('a GPA-included course with no level still counts (the flag decides)', () => {
    assert.equal(countsForRealGpa({ level: '', 'is-gpa-included': 'Yes' }), true);
  });
  test('Real GPA of a mixed list leaves out level 3', () => {
    const courses = [
      { level: 3, 'is-gpa-included': 'Yes', grade: 'E', credit: 3 },
      { level: 5, 'is-gpa-included': 'Yes', grade: 'A', credit: 3 },
    ];
    assert.equal(calculateGPA(courses.filter(countsForRealGpa)), 4);
  });
});

describe('isLevel3MarkedForGpa (warning check)', () => {
  test('true for a level-3 course marked GPA Included', () => {
    assert.equal(isLevel3MarkedForGpa({ level: 3, 'is-gpa-included': 'Yes' }), true);
  });
  test('false when not marked, or at another level, or with no level', () => {
    assert.equal(isLevel3MarkedForGpa({ level: 3, 'is-gpa-included': 'No' }), false);
    assert.equal(isLevel3MarkedForGpa({ level: 4, 'is-gpa-included': 'Yes' }), false);
    assert.equal(isLevel3MarkedForGpa({ level: '', 'is-gpa-included': 'Yes' }), false);
  });
  test('uses the converted level when set', () => {
    assert.equal(isLevel3MarkedForGpa({ level: 3, 'converted-level': 4, 'is-gpa-included': 'Yes' }), false);
    assert.equal(isLevel3MarkedForGpa({ level: 4, 'converted-level': 3, 'is-gpa-included': 'Yes' }), true);
  });
});

describe('what-if projection', () => {
  const done = { 'course-code': 'EEA5001', level: 5, credit: 3, status: 'Passed', grade: 'B', 'is-gpa-included': 'Yes' };
  const real = { 'course-code': 'EEA6001', level: 6, credit: 3, status: 'In Progress', grade: '', 'is-gpa-included': 'Yes' };
  const notReal = { 'course-code': 'EEA5002', level: 5, credit: 6, status: 'Pending', grade: '', 'is-gpa-included': 'No' };
  const noCode = { 'course-code': '', level: 5, credit: 3, status: 'Repeat', grade: '', 'is-gpa-included': 'Yes' };
  const courses = [done, real, notReal, noCode];

  test('isWhatIfCourse: every status except Passed, when the course has a code', () => {
    for (const status of ['In Progress', 'Pending', 'Eligible', 'Repeat', 'Not Started', '']) {
      assert.equal(isWhatIfCourse({ 'course-code': 'EEA6001', status }), true, status);
    }
    assert.equal(isWhatIfCourse({ 'course-code': 'EEA6001', status: 'Passed' }), false);
    assert.equal(isWhatIfCourse({ 'course-code': ' ', status: 'In Progress' }), false);
  });

  test('whatIfKey is the trimmed, upper-cased course code', () => {
    assert.equal(whatIfKey({ 'course-code': ' eea6001 ' }), 'EEA6001');
    assert.equal(whatIfKey({}), '');
  });

  test('applies expected grades to courses not yet passed, without changing the input', () => {
    const before = JSON.stringify(courses);
    const out = projectCourses(courses, { EEA6001: 'A', EEA5002: 'C', EEA5001: 'E', '': 'A' });
    assert.deepEqual(out.map(c => c.grade), ['B', 'A', 'C', '']);
    assert.equal(JSON.stringify(courses), before);
  });

  test('accepts a Map and ignores unknown grades', () => {
    const out = projectCourses(courses, new Map([['EEA6001', 'Pass'], ['EEA5002', 'C']]));
    assert.deepEqual(out.map(c => c.grade), ['B', '', 'C', '']);
  });

  test('with no expected grades, projected equals current', () => {
    const r = projectGPA(courses, new Map());
    assert.deepEqual(r.projected, r.current);
    assert.deepEqual(r.current, { real: 3, overall: 3 });
  });

  test('a GPA-included course changes both; a non-included one only the Overall GPA', () => {
    const r = projectGPA(courses, { EEA6001: 'A', EEA5002: 'C' });
    assert.equal(r.projected.real, (3 * 3 + 4 * 3) / 6);                 // 3.5
    assert.equal(r.projected.overall, (3 * 3 + 4 * 3 + 2 * 6) / 12);      // 2.75
  });

  test('level-3 courses never move the Real GPA', () => {
    const l3 = { 'course-code': 'EEA3001', level: 3, credit: 3, status: 'In Progress', 'is-gpa-included': 'Yes' };
    const r = projectGPA([done, l3], { EEA3001: 'E' });
    assert.equal(r.projected.real, 3);
    assert.equal(r.projected.overall, 1.5);
  });

  test('gives a GPA where there was none yet', () => {
    const r = projectGPA([real], { EEA6001: 'B+' });
    assert.deepEqual(r.current, { real: null, overall: null });
    assert.equal(formatGPA(r.projected.real), '3.30');
  });
});
