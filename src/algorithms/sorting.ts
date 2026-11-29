/**
 * Sorting algorithms (Session 5).
 *
 * Every function returns a new array and leaves its input unchanged.
 * The comparator must return a negative value when the first item belongs
 * before the second, a positive value when it belongs after, and zero when
 * both items have the same sort key.
 */
import type { Comparator } from '../types';

/**
 * Sorts items with insertion sort.
 *
 * Stable: items with equal sort keys keep their original relative order.
 * Time complexity: O(n) in the best case and O(n²) in the average/worst case.
 * Space complexity: O(n) for the returned copy.
 */
export function insertionSort<T>(items: readonly T[], compare: Comparator<T>): T[] {
  const sorted = [...items];

  for (let index = 1; index < sorted.length; index += 1) {
    const current = sorted[index];
    let position = index;

    // Shift larger items right rather than swapping; this preserves stability.
    while (position > 0 && compare(sorted[position - 1], current) > 0) {
      sorted[position] = sorted[position - 1];
      position -= 1;
    }

    sorted[position] = current;
  }

  return sorted;
}

/**
 * Sorts items with quick sort using the middle item as pivot and three-way
 * partitioning (smaller, equal, greater).
 *
 * Average time complexity: O(n log n); worst case: O(n²).
 * Space complexity: O(n log n) on average due to the recursive partitions.
 */
export function quickSort<T>(items: readonly T[], compare: Comparator<T>): T[] {
  if (items.length <= 1) return [...items];

  const pivot = items[Math.floor(items.length / 2)];
  const smaller: T[] = [];
  const equal: T[] = [];
  const greater: T[] = [];

  for (const item of items) {
    const order = compare(item, pivot);
    if (order < 0) smaller.push(item);
    else if (order > 0) greater.push(item);
    else equal.push(item);
  }

  return [
    ...quickSort(smaller, compare),
    ...equal,
    ...quickSort(greater, compare),
  ];
}

/**
 * Sorts items with merge sort.
 *
 * Stable: when two items compare equally, the item from the left half is
 * copied first, preserving original relative order.
 * Time complexity: O(n log n) in all cases.
 * Space complexity: O(n) for the temporary merge arrays and returned array.
 */
export function mergeSort<T>(items: readonly T[], compare: Comparator<T>): T[] {
  if (items.length <= 1) return [...items];

  const middle = Math.floor(items.length / 2);
  const left = mergeSort(items.slice(0, middle), compare);
  const right = mergeSort(items.slice(middle), compare);

  return merge(left, right, compare);
}

/** Merges two already-sorted arrays without mutating either input. */
function merge<T>(
  left: readonly T[],
  right: readonly T[],
  compare: Comparator<T>,
): T[] {
  const result: T[] = [];
  let leftIndex = 0;
  let rightIndex = 0;

  while (leftIndex < left.length && rightIndex < right.length) {
    if (compare(left[leftIndex], right[rightIndex]) <= 0) {
      result.push(left[leftIndex]);
      leftIndex += 1;
    } else {
      result.push(right[rightIndex]);
      rightIndex += 1;
    }
  }

  return [
    ...result,
    ...left.slice(leftIndex),
    ...right.slice(rightIndex),
  ];
}
