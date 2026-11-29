import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { h } from '../src/framework/vdom.ts';
import { diff, patch } from '../src/algorithms/diff.ts';
import { render } from '../src/framework/renderer.ts';
import { installFakeDom, toHTML } from './fakeDom.ts';

describe('diff', () => {
  it('detects text and element replacements', () => {
    assert.equal(diff(h('p', null, 'old'), h('p', null, 'new'))[0].type, 'TEXT');
    assert.equal(diff(h('p', null), h('div', null))[0].type, 'REPLACE');
  });

  it('detects property updates and removals', () => {
    const patches = diff(h('button', { title: 'old', disabled: true }), h('button', { title: 'new' }));
    assert.equal(patches[0].type, 'PROPS');
    if (patches[0].type === 'PROPS') {
      assert.deepEqual(patches[0].updates, { title: 'new' });
      assert.deepEqual(patches[0].removals, ['disabled']);
    }
  });

  it('detects a keyed insertion in the middle without replacing stable siblings', () => {
    const oldTree = h('ul', null, h('li', { key: 'a' }, 'A'), h('li', { key: 'c' }, 'C'));
    const newTree = h('ul', null, h('li', { key: 'a' }, 'A'), h('li', { key: 'b' }, 'B'), h('li', { key: 'c' }, 'C'));
    const patches = diff(oldTree, newTree);
    assert.deepEqual(patches.filter((item) => item.type === 'INSERT').map((item) => item.index), [1]);
    assert.equal(patches.some((item) => item.type === 'REPLACE'), false);
  });

  it('detects a keyed removal in the middle', () => {
    const oldTree = h('ul', null, h('li', { key: 'a' }, 'A'), h('li', { key: 'b' }, 'B'), h('li', { key: 'c' }, 'C'));
    const newTree = h('ul', null, h('li', { key: 'a' }, 'A'), h('li', { key: 'c' }, 'C'));
    const patches = diff(oldTree, newTree);
    assert.deepEqual(patches.filter((item) => item.type === 'REMOVE').map((item) => item.index), [1]);
  });

  it('uses keys to detect a reorder as remove plus insert', () => {
    const oldTree = h('ul', null, h('li', { key: 'a' }, 'A'), h('li', { key: 'b' }, 'B'));
    const newTree = h('ul', null, h('li', { key: 'b' }, 'B'), h('li', { key: 'a' }, 'A'));
    const patches = diff(oldTree, newTree);
    assert.ok(patches.some((item) => item.type === 'REMOVE'));
    assert.ok(patches.some((item) => item.type === 'INSERT'));
  });

  it('recurses into matched children', () => {
    const patches = diff(h('div', null, h('p', null, 'A')), h('div', null, h('p', null, 'B')));
    assert.ok(patches.some((item) => item.type === 'TEXT' && item.path.join('.') === '0.0'));
  });
});

describe('patch', () => {
  it('updates text and preserves its parent DOM node', () => {
    const uninstall = installFakeDom();
    try {
      const oldTree = h('p', null, 'Bonjour');
      const dom = render(oldTree);
      patch(dom, diff(oldTree, h('p', null, 'Bonsoir')));
      assert.equal(toHTML(dom), '<p>Bonsoir</p>');
    } finally { uninstall(); }
  });

  it('applies a middle insertion and removal and preserves keyed DOM nodes', () => {
    const uninstall = installFakeDom();
    try {
      const oldTree = h('ul', null, h('li', { key: 'a' }, 'A'), h('li', { key: 'c' }, 'C'));
      const dom = render(oldTree);
      const stableA = dom.childNodes[0];
      const stableC = dom.childNodes[1];

      const withMiddle = h('ul', null, h('li', { key: 'a' }, 'A'), h('li', { key: 'b' }, 'B'), h('li', { key: 'c' }, 'C'));
      patch(dom, diff(oldTree, withMiddle));
      assert.equal(toHTML(dom), '<ul><li>A</li><li>B</li><li>C</li></ul>');
      assert.equal(dom.childNodes[0], stableA);
      assert.equal(dom.childNodes[2], stableC);

      const withoutMiddle = h('ul', null, h('li', { key: 'a' }, 'A'), h('li', { key: 'c' }, 'C'));
      patch(dom, diff(withMiddle, withoutMiddle));
      assert.equal(toHTML(dom), '<ul><li>A</li><li>C</li></ul>');
      assert.equal(dom.childNodes[0], stableA);
      assert.equal(dom.childNodes[1], stableC);
    } finally { uninstall(); }
  });

  it('updates and removes attributes and event handlers', () => {
    const uninstall = installFakeDom();
    try {
      const oldTree = h('button', { title: 'old', onClick: () => undefined });
      const dom = render(oldTree) as Element & { listenerCount: Map<string, number> };
      const nextTree = h('button', { title: 'new' });
      patch(dom, diff(oldTree, nextTree));
      assert.equal(dom.getAttribute('title'), 'new');
      assert.equal(dom.hasAttribute('onClick'), false);
      assert.equal(dom.listenerCount.get('click'), 0);
    } finally { uninstall(); }
  });

  it('mount patches the existing root for a nested update', () => {
    const uninstall = installFakeDom();
    try {
      const { mount } = awaitlessRenderer();
      const container = new (globalThis as unknown as { FakeElement: new (tag: string) => Element }).FakeElement('main');
      mount(h('div', null, h('p', null, 'A')), container);
      const root = container.childNodes[0];
      mount(h('div', null, h('p', null, 'B')), container);
      assert.equal(container.childNodes[0], root);
      assert.equal(toHTML(container), '<main><div><p>B</p></div></main>');
    } finally { uninstall(); }
  });
});

// Kept as a small indirection so the mount test shares the installed fake DOM.
function awaitlessRenderer(): { mount: typeof import('../src/framework/renderer.ts').mount } {
  return rendererModule;
}
import * as rendererModule from '../src/framework/renderer.ts';
