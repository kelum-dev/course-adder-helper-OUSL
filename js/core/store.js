/**
 * Application state: the registered courses, the queue of new courses and
 * the predefined course list. All mutations go through this module, which
 * notifies subscribers so views can re-render.
 *
 * Subscribers receive (source, reason):
 *   source – 'registered' | 'queue'
 *   reason – 'field' for a single inline cell edit (views that own the
 *            edited input should not re-render), otherwise 'list'.
 */
import { coerceFieldValue, normalizeCourse, sameCode } from './course.js';

export const SOURCES = Object.freeze({ REGISTERED: 'registered', QUEUE: 'queue' });

const lists = { [SOURCES.REGISTERED]: [], [SOURCES.QUEUE]: [] };
let predefined = [];
const listeners = new Set();

function emit(source, reason = 'list') {
  listeners.forEach(fn => fn(source, reason));
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ── Reading ───────────────────────────────────────── */
export const getCourses = source => lists[source];
export const getCourse = (source, index) => lists[source][index];

/** Find a course with this code in the registered list or queue. */
export function findExisting(code) {
  for (const source of Object.values(SOURCES)) {
    const course = lists[source].find(c => sameCode(c['course-code'], code));
    if (course) return { source, course };
  }
  return null;
}

/* ── Writing ───────────────────────────────────────── */
export function setRegistered(rawCourses) {
  lists.registered = rawCourses.map(normalizeCourse);
  emit(SOURCES.REGISTERED);
}

export function addToQueue(course) {
  lists.queue.push(course);
  emit(SOURCES.QUEUE);
}

export function updateField(source, index, key, value) {
  lists[source][index][key] = coerceFieldValue(key, value);
  emit(source, 'field');
}

export function updateCourse(source, index, changes) {
  const course = lists[source][index];
  for (const [key, value] of Object.entries(changes)) course[key] = coerceFieldValue(key, value);
  emit(source);
}

export function removeCourse(source, index) {
  lists[source].splice(index, 1);
  emit(source);
}

export function clearQueue() {
  lists.queue = [];
  emit(SOURCES.QUEUE);
}

/**
 * Move queued courses into the registered list. A course whose code is
 * already registered (e.g. its code was edited in the queue, or a new file
 * was uploaded after it was queued) is skipped and stays in the queue.
 * @returns {{ added: number, skipped: object[] }}
 */
export function registerQueue() {
  const isRegistered = course => lists.registered.some(r => sameCode(r['course-code'], course['course-code']));
  const skipped = [];
  let added = 0;
  for (const course of lists.queue) {
    if (isRegistered(course)) {
      skipped.push(course);
    } else {
      lists.registered.push(course);
      added++;
    }
  }
  lists.queue = skipped;
  emit(SOURCES.QUEUE);
  if (added > 0) emit(SOURCES.REGISTERED);
  return { added, skipped };
}

/* ── Predefined course list ────────────────────────── */
export function setPredefined(rawCourses) {
  predefined = rawCourses.map(normalizeCourse);
}

export const getPredefined = () => predefined;
export const findPredefined = code => predefined.find(c => sameCode(c['course-code'], code));
