import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { YEARLY_CREDIT_LIMITS } from '../../js/core/config.js';
import { creditsByYear, yearlyCreditIssues, yearlyCreditWarning } from '../../js/core/yearly-credits.js';

const FIXTURE = JSON.parse(readFileSync(new URL('../fixtures/registered-courses.json', import.meta.url), 'utf8'));

const course = (code, year, credit, extra = {}) =>
  ({ 'course-code': code, name: code, 'year-taken': year, credit, status: 'In Progress', ...extra });

/** n six-credit courses in `year`. */
const sixes = (n, year = 2026) => Array.from({ length: n }, (_, i) => course(`EEX60${i}6`, year, 6));

describe('YEARLY_CREDIT_LIMITS', () => {
  test('is 8–38 credits', () => {
    assert.deepEqual({ ...YEARLY_CREDIT_LIMITS }, { min: 8, max: 38 });
  });
});

describe('creditsByYear', () => {
  test('sums the fixture per year, whatever the status', () => {
    assert.deepEqual(Object.fromEntries(creditsByYear(FIXTURE)),
      { 2022: 4, 2023: 5, 2024: 6, 2025: 7, 2026: 9 });
  });

  test('skips courses without a year; text and number years are the same year', () => {
    const totals = creditsByYear([course('A', '2026', 3), course('B', 2026, 2), course('C', '', 4), course('D', undefined, 4)]);
    assert.deepEqual(Object.fromEntries(totals), { 2026: 5 });
  });

  test('uses the actual credit, ignoring converted and virtual credits', () => {
    const lower = course('A', 2026, 3, { 'converted-credit': 2 });  // counts 3
    const higher = course('B', 2026, 2, { 'converted-credit': 4 }); // counts 2
    assert.equal(creditsByYear([lower, higher]).get('2026'), 5);
  });
});

describe('yearlyCreditIssues', () => {
  test('no issue inside the limits, including exactly 8 and exactly 38', () => {
    assert.deepEqual(yearlyCreditIssues([], [course('A', 2026, 4), course('B', 2026, 4)]), []);
    assert.deepEqual(yearlyCreditIssues(sixes(6), [course('A', 2026, 2)]), []); // 36 + 2 = 38
  });

  test('above the maximum, counting existing courses of the same year', () => {
    assert.deepEqual(yearlyCreditIssues(sixes(6), [course('A', 2026, 3)]),
      [{ year: '2026', credits: 39, problem: 'above' }]);
  });

  test('below the minimum, unless only the maximum is checked', () => {
    const adding = [course('A', 2026, 3)];
    assert.deepEqual(yearlyCreditIssues([course('B', 2026, 4)], adding),
      [{ year: '2026', credits: 7, problem: 'below' }]);
    assert.deepEqual(yearlyCreditIssues([course('B', 2026, 4)], adding, { checkMin: false }), []);
  });

  test('only the years of the added courses are checked', () => {
    const existing = [...sixes(7, 2024), course('B', 2025, 2)]; // 2024 is 42, 2025 is 2
    assert.deepEqual(yearlyCreditIssues(existing, [course('A', 2026, 8)]), []);
  });

  test('every status counts; courses without a year are ignored', () => {
    for (const status of ['Passed', 'Pending', 'Eligible', 'Repeat', 'Not Started']) {
      const other = course('D', 2026, 1, { status });
      assert.deepEqual(yearlyCreditIssues([...sixes(6), other], [course('A', 2026, 2)]),
        [{ year: '2026', credits: 39, problem: 'above' }], status);
    }
    assert.deepEqual(yearlyCreditIssues(sixes(7), [course('A', '', 6)]), []);
  });

  test('several years are reported in order', () => {
    const issues = yearlyCreditIssues(sixes(7, 2027), [course('A', 2027, 1), course('B', 2026, 3)]);
    assert.deepEqual(issues, [
      { year: '2026', credits: 3, problem: 'below' },
      { year: '2027', credits: 43, problem: 'above' },
    ]);
  });
});

describe('yearlyCreditWarning', () => {
  test('names each year, its credits and the limit, and asks to continue', () => {
    const text = yearlyCreditWarning([
      { year: '2026', credits: 3, problem: 'below' },
      { year: '2027', credits: 43, problem: 'above' },
    ], 'Register');
    assert.match(text, /8–38 credits per year/);
    assert.match(text, /2026: 3 credits, below the minimum of 8/);
    assert.match(text, /2027: 43 credits, above the maximum of 38/);
    assert.match(text, /Register anyway\?$/);
  });
});
