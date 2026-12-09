import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { GRADE_POINTS } from '../../js/core/config.js';
import {
  calculateGPA, countsForRealGpa, formatGPA, gpaExclusionReason, isGradable, isLevel3MarkedForGpa,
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

  test('skips ungraded, zero-credit, unknown-grade and dropped courses', () => {
    const gpa = calculateGPA([
      { grade: 'A', credit: 3 },
      { grade: '', credit: 3 },
      { grade: 'A', credit: 0 },
      { grade: 'Pass', credit: 3 },
      { grade: 'E', credit: 3, status: 'Drop' },
    ]);
    assert.equal(gpa, 4);
  });

  test('returns null when nothing is gradable', () => {
    assert.equal(calculateGPA([]), null);
    assert.equal(calculateGPA([{ status: 'Ongoing', credit: 3 }]), null);
  });

  test('grade names are not looked up on the prototype', () => {
    assert.equal(calculateGPA([{ grade: 'toString', credit: 3 }]), null);
  });
});

describe('gpaExclusionReason', () => {
  test('explains why a course is excluded', () => {
    assert.equal(gpaExclusionReason({ grade: 'A', credit: 3, status: 'Drop' }), 'dropped');
    assert.equal(gpaExclusionReason({ credit: 3 }), 'no grade');
    assert.equal(gpaExclusionReason({ grade: 'A' }), 'no credit');
    assert.equal(gpaExclusionReason({}), 'no grade, no credit');
    assert.equal(gpaExclusionReason({ grade: 'P', credit: 1 }), 'unknown grade "P"');
  });
  test('returns null for gradable courses', () => {
    assert.equal(gpaExclusionReason({ grade: 'C', credit: 2, status: 'Completed' }), null);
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
