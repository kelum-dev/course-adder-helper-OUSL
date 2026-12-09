import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { effectiveCourse, virtualCredit } from '../../js/core/conversion.js';
import { calculateGPA } from '../../js/core/gpa.js';
import { sumCredits, sumTotalCredits } from '../../js/utils/collections.js';

const base = {
  'course-code': 'EEX4373', name: 'Data Science', level: 4, type: 'X', category: 'Engineering',
  credit: 3, status: 'Completed', grade: 'A', 'is-gpa-included': 'Yes',
};

describe('virtualCredit', () => {
  test('is the original credit not covered by a lower converted credit', () => {
    assert.equal(virtualCredit({ credit: 3, 'converted-credit': 2 }), 1);
    assert.equal(virtualCredit({ credit: '4', 'converted-credit': '1' }), 3);
  });
  test('is 0 when the converted credit is equal, higher, blank or not a number', () => {
    assert.equal(virtualCredit({ credit: 3, 'converted-credit': 3 }), 0);
    assert.equal(virtualCredit({ credit: 3, 'converted-credit': 4 }), 0);
    assert.equal(virtualCredit({ credit: 3, 'converted-credit': '' }), 0);
    assert.equal(virtualCredit({ credit: 3, 'converted-credit': 'x' }), 0);
    assert.equal(virtualCredit({ credit: 3 }), 0);
  });
});

describe('effectiveCourse', () => {
  test('a course without conversion is unchanged, with 0 virtual credit', () => {
    assert.deepEqual(effectiveCourse(base), { ...base, 'virtual-credit': 0 });
  });

  test('converted type, level and credit replace the originals', () => {
    const e = effectiveCourse({ ...base, 'converted-type': 'I', 'converted-level': 5, 'converted-credit': 2 });
    assert.deepEqual(
      [e.type, e.category, e.level, e.credit, e['virtual-credit']],
      ['I', 'Industrial', 5, 2, 1],
    );
  });

  test('each converted value applies on its own', () => {
    const e = effectiveCourse({ ...base, 'converted-level': '6' });
    assert.deepEqual([e.type, e.level, e.credit], ['X', 6, 3]);
  });

  test('a higher converted credit is used as is, with no virtual credit', () => {
    const e = effectiveCourse({ ...base, 'converted-credit': 4 });
    assert.deepEqual([e.credit, e['virtual-credit']], [4, 0]);
  });

  test('an unknown converted type is used, keeping the original category', () => {
    const e = effectiveCourse({ ...base, 'converted-type': 'Q' });
    assert.deepEqual([e.type, e.category], ['Q', 'Engineering']);
  });

  test('numeric strings are accepted and a blank converted type is ignored', () => {
    const e = effectiveCourse({ ...base, 'converted-level': ' 6 ', 'converted-credit': '2', 'converted-type': '  ' });
    assert.deepEqual([e.level, e.credit, e.type, e.category, e['virtual-credit']], [6, 2, 'X', 'Engineering', 1]);
  });

  test('non-numeric converted level or credit is ignored', () => {
    const e = effectiveCourse({ ...base, 'converted-level': 'six', 'converted-credit': 'two' });
    assert.deepEqual([e.level, e.credit, e['virtual-credit']], [4, 3, 0]);
  });

  test('a converted level does not change the GPA flag (BR-02)', () => {
    const e = effectiveCourse({ ...base, 'is-gpa-included': 'No', 'converted-level': 6 });
    assert.equal(e['is-gpa-included'], 'No');
  });

  test('code, name, status and grade are kept from the original course', () => {
    const e = effectiveCourse({ ...base, 'converted-course-code': 'EEI6273', 'converted-name': 'New' });
    assert.deepEqual([e['course-code'], e.name, e.status, e.grade], ['EEX4373', 'Data Science', 'Completed', 'A']);
  });

  test('does not modify the stored course', () => {
    const stored = { ...base, 'converted-credit': 2 };
    effectiveCourse(stored);
    assert.equal(stored.credit, 3);
    assert.equal('virtual-credit' in stored, false);
  });
});

describe('converted credits in totals and GPA', () => {
  // EEX4373: 3 credits converted to 2 (1 virtual), grade A (4.0).
  // EEX5345: 3 credits, grade C (2.0), not converted.
  const courses = [
    { ...base, 'converted-credit': 2 },
    { ...base, 'course-code': 'EEX5345', grade: 'C' },
  ].map(effectiveCourse);

  test('virtual credits count towards the total credits', () => {
    assert.equal(sumCredits(courses), 5);
    assert.equal(sumTotalCredits(courses), 6);
  });

  test('the GPA is weighted by the converted credit, not the virtual credit', () => {
    // (4.0 × 2 + 2.0 × 3) / 5 = 2.8
    assert.equal(calculateGPA(courses), 2.8);
  });

  test('a converted credit of 0 leaves the course out of the GPA but keeps its credits as virtual', () => {
    const [e] = [{ ...base, 'converted-credit': 0 }].map(effectiveCourse);
    assert.equal(calculateGPA([e]), null);
    assert.equal(sumTotalCredits([e]), 3);
  });
});
