import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  groupBy, naturalCompare, percent, sumCredits, sumTotalCredits, sumVirtualCredits, uniqueSorted,
} from '../../js/utils/collections.js';
import { cell, escHtml } from '../../js/utils/dom.js';

describe('groupBy', () => {
  test('groups by key and keeps first-seen order', () => {
    const groups = groupBy([{ s: 'b' }, { s: 'a' }, { s: 'b' }], x => x.s);
    assert.deepEqual([...groups.keys()], ['b', 'a']);
    assert.equal(groups.get('b').length, 2);
  });
  test('empty input gives an empty map', () => assert.equal(groupBy([], x => x).size, 0));
});

describe('sumCredits', () => {
  test('sums numeric and string credits, ignoring blanks and junk', () => {
    assert.equal(sumCredits([{ credit: 3 }, { credit: '2' }, { credit: '' }, { credit: 'x' }, {}]), 5);
  });
});

describe('sumVirtualCredits / sumTotalCredits', () => {
  const courses = [{ credit: 2, 'virtual-credit': 1 }, { credit: 3 }, { credit: 4, 'virtual-credit': 0 }];
  test('virtual credits are summed separately', () => assert.equal(sumVirtualCredits(courses), 1));
  test('total = credits + virtual credits', () => assert.equal(sumTotalCredits(courses), 10));
});

describe('percent', () => {
  test('clamps to 0–100 and handles a zero/negative total', () => {
    assert.equal(percent(25, 100), 25);
    assert.equal(percent(200, 100), 100);
    assert.equal(percent(-5, 100), 0);
    assert.equal(percent(5, 0), 0);
    assert.equal(percent(5, -10), 0);
  });
});

describe('naturalCompare', () => {
  test('numbers sort numerically, text alphabetically', () => {
    assert.deepEqual([10, 9, 2].sort(naturalCompare), [2, 9, 10]);
    assert.deepEqual(['10', '9', '2'].sort(naturalCompare), ['2', '9', '10']);
    assert.deepEqual(['b', 'a', 'Unknown'].sort(naturalCompare), ['a', 'b', 'Unknown']);
  });
  test('handles mixed values without throwing', () => {
    assert.doesNotThrow(() => [3, 'Unknown', '', 1].sort(naturalCompare));
  });
});

describe('uniqueSorted', () => {
  test('dedupes, drops blanks and sorts naturally', () => {
    assert.deepEqual(uniqueSorted([2025, 2023, 2025, '', null, undefined, 2024]), [2023, 2024, 2025]);
  });
});

describe('escHtml', () => {
  test('escapes HTML special characters', () => {
    assert.equal(escHtml(`<a href="x" onclick='y'>&</a>`),
      '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  });
  test('stringifies non-strings and blanks', () => {
    assert.equal(escHtml(3), '3');
    assert.equal(escHtml(null), '');
    assert.equal(escHtml(undefined), '');
  });
});

describe('cell', () => {
  test('dash for empty, escaped text otherwise, keeps 0', () => {
    assert.equal(cell(''), '–');
    assert.equal(cell(null), '–');
    assert.equal(cell(0), '0');
    assert.equal(cell('<b>'), '&lt;b&gt;');
  });
});
