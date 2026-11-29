/**
 * Recursive Virtual DOM diffing and DOM patching.
 *
 * Child reconciliation uses a longest-common-subsequence pass over node
 * identities (text nodes match text nodes; elements match by tag and key).
 * This keeps stable nodes in place while allowing insertions and removals in
 * the middle of a child list.
 */
import type { PropValue, VNode } from '../types';
import { render, setProp, removeProp } from '../framework/dom.ts';

/** A single operation that transforms an old DOM tree into a new one. */
export type Patch =
  | { type: 'REPLACE'; path: number[]; vnode: VNode }
  | { type: 'TEXT'; path: number[]; text: string }
  | { type: 'PROPS'; path: number[]; updates: Record<string, PropValue>; removals: string[] }
  | { type: 'INSERT'; path: number[]; index: number; vnode: VNode }
  | { type: 'REMOVE'; path: number[]; index: number };

/** Tests whether two sibling nodes can represent the same logical node. */
function hasSameIdentity(oldNode: VNode, newNode: VNode): boolean {
  if (oldNode.kind !== newNode.kind) return false;
  if (oldNode.kind === 'text' && newNode.kind === 'text') return true;
  if (oldNode.kind === 'element' && newNode.kind === 'element') {
    return oldNode.tag === newNode.tag && oldNode.key === newNode.key;
  }
  return false;
}

/**
 * Computes the longest common subsequence of compatible child identities.
 * Returned pairs contain [oldIndex, newIndex] in ascending order.
 */
function findStableChildren(oldChildren: VNode[], newChildren: VNode[]): Array<[number, number]> {
  const rows = oldChildren.length + 1;
  const columns = newChildren.length + 1;
  const lengths = Array.from({ length: rows }, () => new Array<number>(columns).fill(0));

  for (let oldIndex = oldChildren.length - 1; oldIndex >= 0; oldIndex--) {
    for (let newIndex = newChildren.length - 1; newIndex >= 0; newIndex--) {
      lengths[oldIndex][newIndex] = hasSameIdentity(oldChildren[oldIndex], newChildren[newIndex])
        ? 1 + lengths[oldIndex + 1][newIndex + 1]
        : Math.max(lengths[oldIndex + 1][newIndex], lengths[oldIndex][newIndex + 1]);
    }
  }

  const pairs: Array<[number, number]> = [];
  let oldIndex = 0;
  let newIndex = 0;
  while (oldIndex < oldChildren.length && newIndex < newChildren.length) {
    if (hasSameIdentity(oldChildren[oldIndex], newChildren[newIndex])) {
      pairs.push([oldIndex++, newIndex++]);
    } else if (lengths[oldIndex + 1][newIndex] >= lengths[oldIndex][newIndex + 1]) {
      oldIndex++;
    } else {
      newIndex++;
    }
  }
  return pairs;
}

/**
 * Compares two virtual trees and returns the operations needed to update the
 * old tree. The input trees are never mutated.
 *
 * @param oldVNode Previous virtual tree.
 * @param newVNode Next virtual tree.
 * @returns Ordered patch operations addressed by child-index paths in the old tree.
 */
export function diff(oldVNode: VNode, newVNode: VNode): Patch[] {
  const patches: Patch[] = [];

  function compare(oldNode: VNode, newNode: VNode, path: number[]): void {
    if (oldNode.kind !== newNode.kind) {
      patches.push({ type: 'REPLACE', path, vnode: newNode });
      return;
    }

    if (oldNode.kind === 'text' && newNode.kind === 'text') {
      if (oldNode.text !== newNode.text) patches.push({ type: 'TEXT', path, text: newNode.text });
      return;
    }

    if (oldNode.kind !== 'element' || newNode.kind !== 'element') return;

    if (oldNode.tag !== newNode.tag || oldNode.key !== newNode.key) {
      patches.push({ type: 'REPLACE', path, vnode: newNode });
      return;
    }

    const updates: Record<string, PropValue> = {};
    const removals: string[] = [];

    for (const name of Object.keys(newNode.props)) {
      if (!Object.prototype.hasOwnProperty.call(oldNode.props, name) || oldNode.props[name] !== newNode.props[name]) {
        updates[name] = newNode.props[name];
      }
    }
    for (const name of Object.keys(oldNode.props)) {
      if (!Object.prototype.hasOwnProperty.call(newNode.props, name)) removals.push(name);
    }
    if (Object.keys(updates).length || removals.length) {
      patches.push({ type: 'PROPS', path, updates, removals });
    }

    const stablePairs = findStableChildren(oldNode.children, newNode.children);
    let previousOld = -1;
    let previousNew = -1;

    // Between stable anchors, pair remaining nodes positionally (as updates or
    // replacements), then remove/insert only the excess nodes in that segment.
    for (const [nextOld, nextNew] of [...stablePairs, [oldNode.children.length, newNode.children.length] as [number, number]]) {
      const oldGap: number[] = [];
      const newGap: number[] = [];
      for (let i = previousOld + 1; i < nextOld; i++) oldGap.push(i);
      for (let i = previousNew + 1; i < nextNew; i++) newGap.push(i);

      const paired = Math.min(oldGap.length, newGap.length);
      for (let i = 0; i < paired; i++) {
        compare(oldNode.children[oldGap[i]], newNode.children[newGap[i]], [...path, oldGap[i]]);
      }
      for (let i = paired; i < oldGap.length; i++) {
        patches.push({ type: 'REMOVE', path, index: oldGap[i] });
      }
      for (let i = paired; i < newGap.length; i++) {
        patches.push({ type: 'INSERT', path, index: newGap[i], vnode: newNode.children[newGap[i]] });
      }

      if (nextOld < oldNode.children.length && nextNew < newNode.children.length) {
        compare(oldNode.children[nextOld], newNode.children[nextNew], [...path, nextOld]);
      }
      previousOld = nextOld;
      previousNew = nextNew;
    }
  }

  compare(oldVNode, newVNode, []);
  return patches;
}

/**
 * Applies diff operations to an existing DOM subtree. Root replacement is
 * intentionally handled by mount(), which owns the parent container.
 *
 * @param dom Existing root DOM node corresponding to the old virtual tree.
 * @param patches Operations returned by diff().
 */
export function patch(dom: Node, patches: Patch[]): void {
  function getNode(path: number[]): Node {
    let current = dom;
    for (const index of path) {
      const child = current.childNodes[index];
      if (!child) throw new Error(`patch: node not found at path ${path.join('.')}`);
      current = child;
    }
    return current;
  }

  const regular = patches.filter((item) => item.type !== 'INSERT' && item.type !== 'REMOVE');
  const structural = patches.filter((item) => item.type === 'INSERT' || item.type === 'REMOVE');

  // Update existing nodes before changing sibling indexes.
  for (const item of regular) {
    const target = getNode(item.path);
    switch (item.type) {
      case 'REPLACE': {
        const parent = target.parentNode;
        if (!parent) throw new Error('patch: cannot replace the root node; use mount()');
        parent.replaceChild(render(item.vnode), target);
        break;
      }
      case 'TEXT':
        if (target.nodeType !== 3) throw new Error('patch: TEXT target is not a text node');
        (target as Text).data = item.text;
        break;
      case 'PROPS':
        if (target.nodeType !== 1) throw new Error('patch: cannot update props on a non-element');
        for (const name of item.removals) removeProp(target as Element, name);
        for (const [name, value] of Object.entries(item.updates)) setProp(target as Element, name, value);
        break;
    }
  }

  const groups = new Map<string, { path: number[]; operations: Array<Extract<Patch, { type: 'INSERT' | 'REMOVE' }>> }>();
  for (const item of structural) {
    if (item.type !== 'INSERT' && item.type !== 'REMOVE') continue;
    const key = JSON.stringify(item.path);
    const group = groups.get(key);
    if (group) group.operations.push(item);
    else groups.set(key, { path: item.path, operations: [item] });
  }

  // Deepest parents first: ancestor list edits must not invalidate descendant paths.
  const orderedGroups = [...groups.values()].sort((a, b) => b.path.length - a.path.length);
  for (const group of orderedGroups) {
    const parent = getNode(group.path);
    const removals = group.operations
      .filter((item): item is Extract<Patch, { type: 'REMOVE' }> => item.type === 'REMOVE')
      .sort((a, b) => b.index - a.index);
    for (const item of removals) {
      const child = parent.childNodes[item.index];
      if (child) parent.removeChild(child);
    }

    const insertions = group.operations
      .filter((item): item is Extract<Patch, { type: 'INSERT' }> => item.type === 'INSERT')
      .sort((a, b) => a.index - b.index);
    for (const item of insertions) {
      parent.insertBefore(render(item.vnode), parent.childNodes[item.index] ?? null);
    }
  }
}
