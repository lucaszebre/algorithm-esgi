/**
 * Tests for the product list state: URL query string round trip and pagination.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_STATE,
  PAGE_SIZE,
  paginate,
  parseListState,
  serializeListState,
  type ListState,
} from '../src/pages/listState.ts';

describe('parseListState', () => {
  it('returns the defaults for an empty query string', () => {
    assert.deepEqual(parseListState(''), DEFAULT_STATE);
  });

  it('reads q, sort, page and cat', () => {
    assert.deepEqual(parseListState('?q=wool%20socks&sort=price&page=3&cat=Clothing'), {
      query: 'wool socks',
      sortField: 'price',
      category: 'Clothing',
      page: 3,
    });
  });

  it('ignores invalid values instead of failing', () => {
    for (const search of ['?sort=colour', '?cat=Toys', '?page=0', '?page=-2', '?page=1.5', '?page=abc']) {
      assert.deepEqual(parseListState(search), DEFAULT_STATE, search);
    }
  });
});

describe('serializeListState', () => {
  it('gives an empty string for the default state', () => {
    assert.equal(serializeListState(DEFAULT_STATE), '');
  });

  it('only writes values that differ from the defaults', () => {
    assert.equal(serializeListState({ ...DEFAULT_STATE, page: 2 }), '?page=2');
    assert.equal(serializeListState({ ...DEFAULT_STATE, category: 'Home' }), '?cat=Home');
  });

  it('round-trips through parseListState, special characters included', () => {
    const state: ListState = { query: 'You Don\'t Know JS & co?', sortField: 'rating', category: 'Books', page: 4 };
    assert.deepEqual(parseListState(serializeListState(state)), state);
  });
});

describe('paginate', () => {
  const items = Array.from({ length: 23 }, (_, i) => i + 1);

  it('cuts pages of PAGE_SIZE items', () => {
    assert.equal(PAGE_SIZE, 10);
    assert.deepEqual(paginate(items, 1), { items: items.slice(0, 10), page: 1, pageCount: 3 });
    assert.deepEqual(paginate(items, 3), { items: [21, 22, 23], page: 3, pageCount: 3 });
  });

  it('clamps the page number to the existing pages', () => {
    assert.equal(paginate(items, 9).page, 3);
    assert.equal(paginate(items, 0).page, 1);
  });

  it('has one empty page when there is nothing to show', () => {
    assert.deepEqual(paginate([], 2), { items: [], page: 1, pageCount: 1 });
  });

  it('accepts a custom page size', () => {
    assert.deepEqual(paginate(items, 2, 5).items, [6, 7, 8, 9, 10]);
  });
});
