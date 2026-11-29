import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { binarySearch, linearSearch } from '../src/algorithms/search.ts';

describe('linearSearch', () => {
  it('returns every item matching the predicate', () => {
    assert.deepEqual(linearSearch([1, 2, 3, 4, 5], (n) => n % 2 === 0), [2, 4]);
  });

  it('returns an empty array when there is no match', () => {
    assert.deepEqual(linearSearch([1, 2, 3], (n) => n > 10), []);
  });

  it('supports empty arrays and object values', () => {
    assert.deepEqual(linearSearch<number>([], () => true), []);
    const products = [{ id: 1, category: 'Books' }, { id: 2, category: 'Sports' }];
    assert.deepEqual(linearSearch(products, (p) => p.category === 'Books'), [products[0]]);
  });
});

describe('binarySearch', () => {
  const compare = (a: number, b: number) => a - b;

  it('returns the index of a present value', () => {
    assert.equal(binarySearch([1, 3, 5, 7, 9], 5, compare), 2);
    assert.equal(binarySearch([1, 3, 5, 7, 9], 1, compare), 0);
    assert.equal(binarySearch([1, 3, 5, 7, 9], 9, compare), 4);
  });

  it('returns -1 for a missing value and for an empty array', () => {
    assert.equal(binarySearch([1, 3, 5], 4, compare), -1);
    assert.equal(binarySearch([], 4, compare), -1);
  });

  it('works with objects and a comparator', () => {
    const values = [{ id: 1 }, { id: 4 }, { id: 8 }];
    assert.equal(binarySearch(values, { id: 4 }, (a, b) => a.id - b.id), 1);
  });
});
