/**
 * Tests for the product catalogue page.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { productListPage } from '../src/pages/productList.ts';
import { products } from '../src/data/products.ts';
import { PAGE_SIZE } from '../src/pages/listState.ts';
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
  /** Product ids of the table rows, in display order. */
  const rowIds = (page: VNode) =>
    elements(page)
      .filter((node) => node.tag === 'tr' && node.key !== undefined)
      .map((node) => Number(node.key));

  it('shows the first page of the catalogue, sorted by name, with links to the detail pages', () => {
    const page = productListPage();
    const links = elements(page).filter((node) => node.tag === 'a');
    const firstTen = [...products].sort((a, b) => a.name.localeCompare(b.name)).slice(0, PAGE_SIZE);

    assert.deepEqual(rowIds(page), firstTen.map((product) => product.id));
    assert.deepEqual(links.map((link) => link.props.href), firstTen.map((product) => `/product/${product.id}`));
    assert.match(textOf(page), new RegExp(`${products.length} products found · showing 1–${PAGE_SIZE}`));
  });

  it('renders pagination controls for every page', () => {
    const nodes = elements(productListPage());
    const pageCount = Math.ceil(products.length / PAGE_SIZE);
    const buttons = nodes.filter((node) => node.tag === 'button');
    const numbers = buttons.filter((node) => /^\d+$/.test(textOf(node)));

    assert.equal(numbers.length, pageCount);
    for (const button of buttons) assert.equal(typeof button.props.onClick, 'function');
    assert.equal(buttons.find((node) => textOf(node) === 'Previous')?.props.disabled, true);
    assert.equal(buttons.find((node) => textOf(node) === 'Next')?.props.disabled, false);
    assert.equal(numbers.find((node) => node.props['aria-current'] === 'page') && textOf(numbers[0]), '1');
  });

  it('restores page, sort field, category and search from the query string', () => {
    const byPrice = [...products].sort((a, b) => a.price - b.price);
    const secondPage = productListPage({}, '?sort=price&page=2');
    assert.deepEqual(rowIds(secondPage), byPrice.slice(PAGE_SIZE, 2 * PAGE_SIZE).map((product) => product.id));
    assert.match(textOf(secondPage), new RegExp(`showing ${PAGE_SIZE + 1}–${2 * PAGE_SIZE}`));

    const page = productListPage({}, '?cat=Books&sort=price');
    const books = byPrice.filter((product) => product.category === 'Books');
    assert.deepEqual(rowIds(page), books.map((product) => product.id));

    const nodes = elements(page);
    const selected = (id: string) =>
      nodes.find((node) => node.props.id === id)?.children
        .find((option) => option.kind === 'element' && option.props.selected) as VElement | undefined;
    assert.equal(selected('category-filter')?.props.value, 'Books');
    assert.equal(selected('sort-field')?.props.value, 'price');

    const searched = productListPage({}, '?q=wool');
    assert.equal(elements(searched).find((node) => node.props.id === 'product-search')?.props.value, 'wool');
    assert.deepEqual(
      rowIds(searched).sort(),
      products.filter((product) => product.name.toLowerCase().includes('wool')).map((product) => product.id).sort(),
    );
  });

  it('filters by category and shows the last page when the page number is too high', () => {
    const page = productListPage({}, '?cat=Sports&page=99');
    const sports = products.filter((product) => product.category === 'Sports');
    const lastPage = Math.ceil(sports.length / PAGE_SIZE);
    const ids = rowIds(page);

    assert.ok(ids.length > 0);
    for (const id of ids) assert.equal(products.find((product) => product.id === id)?.category, 'Sports');
    assert.match(textOf(page), new RegExp(`Page ${lastPage} of ${lastPage}`));
  });

  it('shows the empty message when nothing matches', () => {
    const page = productListPage({}, '?q=no-such-product');
    assert.deepEqual(rowIds(page), []);
    const empty = elements(page).find((node) => String(node.props.class).includes('empty-results'));
    assert.equal(empty?.props.hidden, false);
  });

  it('exposes working search and sorting controls', () => {
    const nodes = elements(productListPage());
    const input = nodes.find((node) => node.props.id === 'product-search');
    assert.ok(input);
    assert.equal(input.tag, 'input');
    assert.equal(typeof input.props.onInput, 'function');

    for (const id of ['category-filter', 'search-algorithm', 'sort-algorithm', 'sort-field']) {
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
