
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { binarySearch, linearSearch } from '../src/algorithms/search.ts';

describe('linearSearch', () => {
  it('returns every matching value', () => {
    assert.deepEqual(
      linearSearch([1, 2, 3, 4, 5, 6], (n) => n % 2 === 0),
      [2, 4, 6],
    );
  });

  it('returns an empty array when nothing matches', () => {
    assert.deepEqual(linearSearch([1, 2, 3], (n) => n > 10), []);
  });

  it('works with an empty array', () => {
    assert.deepEqual(linearSearch<number>([], () => true), []);
  });

  it('works with objects and a property predicate', () => {
    const products = [
      { id: 1, category: 'Books' },
      { id: 2, category: 'Sports' },
      { id: 3, category: 'Books' },
    ];

    assert.deepEqual(
      linearSearch(products, (product) => product.category === 'Books'),
      [products[0], products[2]],
    );
  });

  it('does not modify the input array', () => {
    const input = [3, 1, 2];
    const before = [...input];

    linearSearch(input, (value) => value > 1);

    assert.deepEqual(input, before);
  });
});

describe('binarySearch', () => {
  const compareNumbers = (a: number, b: number) => a - b;

  it('finds an item in the middle', () => {
    assert.equal(binarySearch([1, 2, 3, 4, 5], 3, compareNumbers), 2);
  });

  it('finds the first item', () => {
    assert.equal(binarySearch([1, 2, 3, 4, 5], 1, compareNumbers), 0);
  });

  it('finds the last item', () => {
    assert.equal(binarySearch([1, 2, 3, 4, 5], 5, compareNumbers), 4);
  });

  it('returns -1 when the item is missing', () => {
    assert.equal(binarySearch([1, 2, 3, 4, 5], 42, compareNumbers), -1);
  });

  it('works with an empty array', () => {
    assert.equal(binarySearch([], 42, compareNumbers), -1);
  });

  it('works with a single-item array', () => {
    assert.equal(binarySearch([42], 42, compareNumbers), 0);
    assert.equal(binarySearch([42], 7, compareNumbers), -1);
  });

  it('works with a descending comparator', () => {
    assert.equal(binarySearch([9, 7, 5, 3, 1], 3, (a, b) => b - a), 3);
  });

  it('works with objects and a key comparator', () => {
    const products = [{ id: 1 }, { id: 3 }, { id: 5 }, { id: 7 }];
    const index = binarySearch(products, { id: 5 }, (a, b) => a.id - b.id);

    assert.equal(index, 2);
    assert.equal(products[index], products[2]);
  });

  it('returns an index containing the target when duplicates exist', () => {
    const values = [1, 2, 2, 2, 3];
    const index = binarySearch(values, 2, compareNumbers);

    assert.notEqual(index, -1);
    assert.equal(values[index], 2);
  });
});
