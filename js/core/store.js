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

/** Move every queued course into the registered list. */
export function registerQueue() {
  const count = lists.queue.length;
  lists.registered.push(...lists.queue);
  lists.queue = [];
  emit(SOURCES.QUEUE);
  emit(SOURCES.REGISTERED);
  return count;
}

/* ── Predefined course list ────────────────────────── */
export function setPredefined(rawCourses) {
  predefined = rawCourses.map(normalizeCourse);
}

export const getPredefined = () => predefined;
export const findPredefined = code => predefined.find(c => sameCode(c['course-code'], code));
