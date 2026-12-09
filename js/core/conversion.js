/**
 * Converted courses. After a syllabus change an old course can be mapped to
 * a new one, which may have a different type, level or credit value.
 *
 * Every calculation, query and grouping uses the *effective* course:
 *   - converted type / level / credit replace the originals when set;
 *   - when the converted credit is lower than the original credit, the
 *     difference is kept as "virtual credit": it counts towards the total
 *     credits but never towards the GPA.
 * The stored course is never changed; the original values stay in the file.
 */
import { TYPE_CODES } from './config.js';
import { isBlank } from './course.js';

/** A number, or null when the value is blank or not numeric. */
function numberOrNull(value) {
  if (isBlank(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Credits kept from the original course that the converted course doesn't cover. */
export function virtualCredit(course) {
  const converted = numberOrNull(course['converted-credit']);
  if (converted === null) return 0;
  return Math.max(0, (Number(course.credit) || 0) - converted);
}

/**
 * A copy of the course with converted values applied, plus 'virtual-credit'.
 * `credit` in the copy is the GPA-weighted credit (converted when set).
 */
export function effectiveCourse(course) {
  const effective = { ...course, 'virtual-credit': virtualCredit(course) };

  const level = numberOrNull(course['converted-level']);
  if (level !== null) effective.level = level;

  const credit = numberOrNull(course['converted-credit']);
  if (credit !== null) effective.credit = credit;

  if (!isBlank(course['converted-type'])) {
    const type = String(course['converted-type']).trim();
    effective.type = type;
    effective.category = TYPE_CODES[type] ?? course.category;
  }
  return effective;
}
