import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import * as store from '../../js/core/store.js';

const REG = store.SOURCES.REGISTERED;
const QUEUE = store.SOURCES.QUEUE;

/** Reset the singleton store and record emitted events. */
let events;
let unsubscribe = () => {};
beforeEach(() => {
  unsubscribe();
  store.setRegistered([]);
  store.clearQueue();
  store.setPredefined([]);
  events = [];
  unsubscribe = store.subscribe((source, reason) => events.push(`${source}:${reason}`));
});

describe('setRegistered', () => {
  test('normalises uploaded courses and notifies', () => {
    store.setRegistered([{ code: 'eei3262', Credit: '3' }]);
    assert.deepEqual(store.getCourses(REG), [{ 'course-code': 'EEI3262', credit: 3 }]);
    assert.deepEqual(events, ['registered:list']);
  });

  test('replaces the previous list', () => {
    store.setRegistered([{ code: 'A' }, { code: 'B' }]);
    store.setRegistered([{ code: 'C' }]);
    assert.equal(store.getCourses(REG).length, 1);
  });
});

describe('queue operations', () => {
  test('addToQueue / removeCourse / clearQueue', () => {
    store.addToQueue({ 'course-code': 'A1' });
    store.addToQueue({ 'course-code': 'B1' });
    store.removeCourse(QUEUE, 0);
    assert.deepEqual(store.getCourses(QUEUE).map(c => c['course-code']), ['B1']);
    store.clearQueue();
    assert.equal(store.getCourses(QUEUE).length, 0);
    assert.deepEqual(events, ['queue:list', 'queue:list', 'queue:list', 'queue:list']);
  });

  test('updateField coerces and emits a "field" event', () => {
    store.addToQueue({ 'course-code': 'A1' });
    store.updateField(QUEUE, 0, 'credit', '4');
    assert.equal(store.getCourse(QUEUE, 0).credit, 4);
    assert.equal(events.at(-1), 'queue:field');
  });

  test('updateCourse applies several changes and emits a "list" event', () => {
    store.addToQueue({ 'course-code': 'A1' });
    store.updateCourse(QUEUE, 0, { level: '5', 'converted-level': '6' });
    assert.equal(store.getCourse(QUEUE, 0).level, 5);
    assert.equal(store.getCourse(QUEUE, 0)['converted-level'], '6');
    assert.equal(events.at(-1), 'queue:list');
  });
});

describe('registerQueue', () => {
  test('moves queued courses to the registered list', () => {
    store.setRegistered([{ code: 'A1' }]);
    store.addToQueue({ 'course-code': 'B1' });
    store.addToQueue({ 'course-code': 'C1' });
    const result = store.registerQueue();
    assert.deepEqual(result, { added: 2, skipped: [] });
    assert.deepEqual(store.getCourses(REG).map(c => c['course-code']), ['A1', 'B1', 'C1']);
    assert.equal(store.getCourses(QUEUE).length, 0);
  });

  test('does not register a code that is already registered', () => {
    // e.g. the code was edited inline in the queue, or a new file was
    // uploaded after the course was queued
    store.setRegistered([{ code: 'A1' }]);
    store.addToQueue({ 'course-code': 'a1' });
    store.addToQueue({ 'course-code': 'B1' });
    const result = store.registerQueue();
    assert.equal(result.added, 1);
    assert.deepEqual(result.skipped.map(c => c['course-code']), ['a1']);
    assert.deepEqual(store.getCourses(REG).map(c => c['course-code']), ['A1', 'B1']);
    assert.deepEqual(store.getCourses(QUEUE).map(c => c['course-code']), ['a1'], 'skipped courses stay queued');
  });

  test('does not register the same code twice from the queue', () => {
    store.addToQueue({ 'course-code': 'B1' });
    store.addToQueue({ 'course-code': 'B1' });
    const result = store.registerQueue();
    assert.equal(result.added, 1);
    assert.equal(store.getCourses(REG).length, 1);
  });
});

describe('lookups', () => {
  test('findExisting searches registered first, then queue', () => {
    store.setRegistered([{ code: 'A1' }]);
    store.addToQueue({ 'course-code': 'B1' });
    assert.equal(store.findExisting('a1').source, REG);
    assert.equal(store.findExisting(' b1 ').source, QUEUE);
    assert.equal(store.findExisting('Z9'), null);
    assert.equal(store.findExisting(''), null);
  });

  test('predefined list is normalised and searchable', () => {
    store.setPredefined([{ code: 'AGM3263', name: 'Communication Skills', type: 'M', category: 'Management' }]);
    assert.equal(store.getPredefined().length, 1);
    assert.equal(store.findPredefined('agm3263').name, 'Communication Skills');
    assert.equal(store.findPredefined('XXX'), undefined);
  });
});

describe('subscribe', () => {
  test('returns an unsubscribe function', () => {
    let calls = 0;
    const off = store.subscribe(() => calls++);
    store.clearQueue();
    off();
    store.clearQueue();
    assert.equal(calls, 1);
  });
});
