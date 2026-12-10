/**
 * GPA calculation:  GPA = Σ(GPVᵢ × CRᵢ) / Σ(CRᵢ)
 */
import { GRADE_POINTS, STATUS } from './config.js';
import { effectiveCourse } from './conversion.js';

/** Courses at this level never count towards the Real GPA, whatever their flag says. */
export const NO_REAL_GPA_LEVEL = 3;

/**
 * Whether an (effective) course belongs in the Real GPA: flagged
 * "GPA Included" and not a level-3 course.
 */
export const countsForRealGpa = course =>
  course['is-gpa-included'] === 'Yes' && Number(course.level) !== NO_REAL_GPA_LEVEL;

/**
 * A stored course flagged "GPA Included" whose level (the converted level when
 * set) is 3: the flag has no effect, so the user is warned.
 */
export function isLevel3MarkedForGpa(course) {
  const effective = effectiveCourse(course);
  return effective['is-gpa-included'] === 'Yes' && Number(effective.level) === NO_REAL_GPA_LEVEL;
}

export const LEVEL3_GPA_WARNING = 'Level 3 courses are never included in the Real GPA';

const hasGrade = c => Object.hasOwn(GRADE_POINTS, c.grade ?? '');
const hasCredit = c => Number(c.credit) > 0;

/** Why a course cannot count towards the GPA, or null if it can. */
export function gpaExclusionReason(course) {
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

/* ── What-if projection ────────────────────────────── */

/** Key used to remember an expected grade for a course: its code, upper-cased. */
export const whatIfKey = course => String(course['course-code'] ?? '').trim().toUpperCase();

/** Whether a course can get an expected grade in the what-if GPA: any course with a code that isn't Passed. */
export const isWhatIfCourse = course => course.status !== STATUS.PASSED && whatIfKey(course) !== '';

/**
 * Courses as they would be if every course not yet passed (see
 * isWhatIfCourse) with an expected grade finished with that grade. Other courses, and unknown grades, are left as
 * they are; the given courses are not changed.
 * @param courses        effective courses
 * @param expectedGrades Map or object: whatIfKey → grade
 */
export function projectCourses(courses, expectedGrades) {
  const get = key => (expectedGrades instanceof Map ? expectedGrades.get(key) : expectedGrades?.[key]);
  return courses.map(course => {
    const grade = isWhatIfCourse(course) ? get(whatIfKey(course)) : undefined;
    return grade && Object.hasOwn(GRADE_POINTS, grade) ? { ...course, grade } : course;
  });
}

/** Real and Overall GPA, now and with the expected grades applied. */
export function projectGPA(courses, expectedGrades) {
  const projected = projectCourses(courses, expectedGrades);
  return {
    current: { real: calculateGPA(courses.filter(countsForRealGpa)), overall: calculateGPA(courses) },
    projected: { real: calculateGPA(projected.filter(countsForRealGpa)), overall: calculateGPA(projected) },
  };
}
