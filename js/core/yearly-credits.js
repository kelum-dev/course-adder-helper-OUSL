/**
 * Yearly credit load: OUSL expects 8–38 credits per academic year.
 * This is advice, not a rule: the app warns and the user may continue.
 *
 * A course counts towards the year in its `year-taken`. Courses without a
 * year and dropped courses are not counted. Credits are effective credits
 * plus virtual credits (`sumTotalCredits`), as in the other credit totals.
 */
import { YEARLY_CREDIT_LIMITS } from './config.js';
import { effectiveCourse } from './conversion.js';
import { isBlank } from './course.js';
import { sumTotalCredits } from '../utils/collections.js';

const countsForYear = course => !isBlank(course['year-taken']) && course.status !== 'Drop';
const yearOf = course => String(course['year-taken']).trim();

/** Credits per year (year as text → credits) of the courses that count. */
export function creditsByYear(courses) {
  const totals = new Map();
  for (const course of courses.filter(countsForYear)) {
    const year = yearOf(course);
    totals.set(year, (totals.get(year) ?? 0) + sumTotalCredits([effectiveCourse(course)]));
  }
  return totals;
}

/**
 * Years that would fall outside the limits once `adding` joins `existing`.
 * Only the years of the courses being added are checked.
 * @param {object[]} existing  courses already registered or queued
 * @param {object[]} adding    courses being added
 * @param {{ checkMin?: boolean }} options  checkMin false checks the maximum only
 * @returns {{ year: string, credits: number, problem: 'below' | 'above' }[]}
 */
export function yearlyCreditIssues(existing, adding, { checkMin = true } = {}) {
  const { min, max } = YEARLY_CREDIT_LIMITS;
  const years = new Set(adding.filter(countsForYear).map(yearOf));
  const totals = creditsByYear([...existing, ...adding]);
  const issues = [];
  for (const year of [...years].sort()) {
    const credits = totals.get(year) ?? 0;
    if (credits > max) issues.push({ year, credits, problem: 'above' });
    else if (checkMin && credits < min) issues.push({ year, credits, problem: 'below' });
  }
  return issues;
}

/** Text for the warning pop-up; the user can continue or cancel. */
export function yearlyCreditWarning(issues, action) {
  const { min, max } = YEARLY_CREDIT_LIMITS;
  const lines = issues.map(({ year, credits, problem }) => (problem === 'above'
    ? `• ${year}: ${credits} credits, above the maximum of ${max}`
    : `• ${year}: ${credits} credits, below the minimum of ${min}`));
  return `The recommended credit load is ${min}–${max} credits per year.\n${lines.join('\n')}\n\n${action} anyway?`;
}
