/**
 * Tests for the product catalogue page.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { productListPage } from '../src/pages/productList.ts';
import { products } from '../src/data/products.ts';
import type { VElement, VNode } from '../src/types/index.ts';

/** Returns every element in a virtual tree, depth first. */
function elements(node: VNode): VElement[] {
  return node.kind === 'text' ? [] : [node, ...node.children.flatMap(elements)];
}

/** Joins all text nodes in a virtual tree. */
function textOf(node: VNode): string {
  return node.kind === 'text' ? node.text : node.children.map(textOf).join('');
}

describe('productListPage', () => {
  it('renders every catalogue product and links to its detail page', () => {
    const page = productListPage();
    const nodes = elements(page);
    const rows = nodes.filter((node) => node.tag === 'tr');
    const links = nodes.filter((node) => node.tag === 'a');

    assert.equal(rows.length, products.length + 1, 'one header row plus every product');
    assert.equal(links.length, products.length);
    for (const product of products) {
      assert.ok(links.some((link) => link.props.href === `/product/${product.id}`));
    }
  });

  it('exposes working search and sorting controls', () => {
    const nodes = elements(productListPage());
    const input = nodes.find((node) => node.props.id === 'product-search');
    assert.ok(input);
    assert.equal(input.tag, 'input');
    assert.equal(typeof input.props.onInput, 'function');

    for (const id of ['search-algorithm', 'sort-algorithm', 'sort-field']) {
      const control = nodes.find((node) => node.props.id === id);
      assert.ok(control, `missing control: ${id}`);
      assert.equal(control.tag, 'select');
      assert.equal(typeof control.props.onChange, 'function');
    }

    const text = textOf(productListPage());
    assert.match(text, /Linear search/);
    assert.match(text, /Binary search \(exact name\)/);
    assert.match(text, /Insertion sort/);
    assert.match(text, /Quick sort/);
    assert.match(text, /Merge sort/);
    assert.match(text, /No products match this search/);
  });

  it('documents the result count and benchmark outputs', () => {
    const nodes = elements(productListPage());
    assert.ok(
      nodes.some((node) =>
        String(node.props.class ?? '').split(/\s+/).includes('results-count'),
      ),
      'the result count should have the results-count class',
    );
    assert.ok(nodes.some((node) => node.props.id === 'search-time'));
    assert.ok(nodes.some((node) => node.props.id === 'sort-time'));
  });
});
