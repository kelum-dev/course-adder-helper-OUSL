/**
 * GPA calculation:  GPA = Σ(GPVᵢ × CRᵢ) / Σ(CRᵢ)
 */
import { GRADE_POINTS } from './config.js';

const hasGrade = c => Object.hasOwn(GRADE_POINTS, c.grade ?? '');
const hasCredit = c => Number(c.credit) > 0;

/** Why a course cannot count towards the GPA, or null if it can. */
export function gpaExclusionReason(course) {
  if (course.status === 'Drop') return 'dropped';
  const reasons = [];
  if (!hasGrade(course)) reasons.push(course.grade ? `unknown grade "${course.grade}"` : 'no grade');
  if (!hasCredit(course)) reasons.push('no credit');
  return reasons.length ? reasons.join(', ') : null;
}

export const isGradable = course => gpaExclusionReason(course) === null;

/** @returns {number|null} null when there is nothing to average. */
export function calculateGPA(courses) {
  let weighted = 0;
  let credits = 0;
  for (const c of courses.filter(isGradable)) {
    weighted += GRADE_POINTS[c.grade] * Number(c.credit);
    credits += Number(c.credit);
  }
  return credits === 0 ? null : weighted / credits;
}

export const formatGPA = gpa => (gpa === null ? '–' : gpa.toFixed(2));
