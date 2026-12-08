import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { readCoursesFile } from '../../js/services/file-io.js';

const file = (text, name = 'courses.json') => new File([text], name, { type: 'application/json' });

describe('readCoursesFile', () => {
  test('reads an array of courses', async () => {
    const courses = await readCoursesFile(file('[{"code":"A"},{"code":"B"}]'));
    assert.equal(courses.length, 2);
  });

  test('wraps a single course object', async () => {
    assert.deepEqual(await readCoursesFile(file('{"code":"A"}')), [{ code: 'A' }]);
  });

  test('unwraps { "courses": [...] }', async () => {
    assert.deepEqual(await readCoursesFile(file('{"courses":[{"code":"A"}]}')), [{ code: 'A' }]);
  });

  test('skips non-object entries', async () => {
    assert.deepEqual(await readCoursesFile(file('[1, "x", null, [], {"code":"A"}]')), [{ code: 'A' }]);
  });

  test('accepts a UTF-8 byte-order mark (files saved by Windows editors)', async () => {
    assert.deepEqual(await readCoursesFile(file('﻿[{"code":"A"}]')), [{ code: 'A' }]);
  });

  test('rejects invalid JSON', async () => {
    await assert.rejects(readCoursesFile(file('{not json')), SyntaxError);
    await assert.rejects(readCoursesFile(file('')), SyntaxError);
  });

  test('rejects files without any course objects', async () => {
    for (const text of ['[]', 'null', '42', '"text"', '{"courses":[]}', '[1,2]']) {
      await assert.rejects(readCoursesFile(file(text)), /no course objects/, text);
    }
  });
});
