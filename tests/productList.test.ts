/**
 * Tests for the product catalogue page.
 *
 * Most tests call the page directly with a query string, which renders it
 * once. The last group renders it inside a hooks instance, with the fake
 * browser (for the URL) and the fake DOM (for mount / patch), to check the
 * whole loop: event → setState → re-render → diff → patch → URL.
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_SIZE, pathFromState, productListPage, stateFromQuery } from '../src/pages/productList.ts';
import { products } from '../src/data/products.ts';
import { formatPrice } from '../src/pages/format.ts';
import { createInstance, type Instance } from '../src/framework/hooks.ts';
import { mount } from '../src/framework/renderer.ts';
import { diff } from '../src/algorithms/diff.ts';
import { startRouter } from '../src/router/stackRouter.ts';
import { FakeElement, FakeText, installFakeDom } from './fakeDom.ts';
import { type FakeBrowser, flush, installFakeBrowser } from './fakeBrowser.ts';
import type { VElement, VNode } from '../src/types/index.ts';

/** Returns every element in a virtual tree, depth first. */
function elements(node: VNode): VElement[] {
  return node.kind === 'text' ? [] : [node, ...node.children.flatMap(elements)];
}

/** Joins all text nodes in a virtual tree. */
function textOf(node: VNode): string {
  return node.kind === 'text' ? node.text : node.children.map(textOf).join('');
}

/** Renders the page once for a query string such as `category=Books&page=2`. */
const pageFor = (search = '') => productListPage({}, new URLSearchParams(search));

/** Product ids of the rows in the table body, in order. */
function rowIds(page: VNode): number[] {
  const body = elements(page).find((node) => node.tag === 'tbody');
  assert.ok(body);
  return body.children.map((row) => (row.kind === 'element' ? Number(row.key) : NaN));
}

const byId = (id: number) => products.find((p) => p.id === id)!;

describe('productListPage', () => {
  it('shows the first page of products, each linking to its detail page', () => {
    const page = pageFor();
    const nodes = elements(page);
    const rows = nodes.filter((node) => node.tag === 'tr');
    const links = nodes.filter((node) => node.tag === 'a');

    assert.equal(rows.length, PAGE_SIZE + 1, 'one header row plus one page of products');
    assert.equal(links.length, PAGE_SIZE);
    for (const id of rowIds(page)) {
      assert.ok(links.some((link) => link.props.href === `/product/${id}`));
    }
  });

  it('lists every product exactly once across the pages', () => {
    const pageCount = Math.ceil(products.length / PAGE_SIZE);
    const seen = Array.from({ length: pageCount }, (_, i) => rowIds(pageFor(`page=${i + 1}`))).flat();
    assert.equal(seen.length, products.length);
    assert.deepEqual([...seen].sort((a, b) => a - b), products.map((p) => p.id));
  });

  it('exposes working search and sorting controls', () => {
    const nodes = elements(pageFor());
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

    const text = textOf(pageFor());
    assert.match(text, /Linear search/);
    assert.match(text, /Binary search \(exact name\)/);
    assert.match(text, /Insertion sort/);
    assert.match(text, /Quick sort/);
    assert.match(text, /Merge sort/);
    assert.match(text, /No products match this search/);
  });

  it('documents the result count and benchmark outputs', () => {
    const nodes = elements(pageFor());
    assert.ok(
      nodes.some((node) =>
        String(node.props.class ?? '').split(/\s+/).includes('results-count'),
      ),
      'the result count should have the results-count class',
    );
    assert.ok(nodes.some((node) => node.props.id === 'search-time'));
    assert.ok(nodes.some((node) => node.props.id === 'sort-time'));
  });

  it('makes every column header a sort button with aria-sort', () => {
    const headers = elements(pageFor('by=price&dir=desc')).filter((node) => node.tag === 'th');
    assert.equal(headers.length, 5);
    for (const th of headers) {
      const button = th.children[0];
      assert.ok(button.kind === 'element' && button.tag === 'button');
      assert.equal(typeof button.props.onClick, 'function');
    }
    assert.deepEqual(headers.map((th) => th.props['aria-sort']), ['none', 'none', 'descending', 'none', 'none']);
  });
});

describe('productListPage: state from the URL', () => {
  it('filters by category', () => {
    const page = pageFor('category=Books');
    const books = products.filter((p) => p.category === 'Books');
    assert.ok(rowIds(page).every((id) => byId(id).category === 'Books'));
    assert.match(textOf(page), new RegExp(`of ${books.length} products`));
  });

  it('sorts by the column and direction given', () => {
    const prices = rowIds(pageFor('by=price&dir=desc')).map((id) => byId(id).price);
    assert.deepEqual(prices, [...prices].sort((a, b) => b - a));
    assert.equal(prices[0], Math.max(...products.map((p) => p.price)));
  });

  it('gives the same order with the three sort algorithms (all three are stable)', () => {
    for (const by of ['name', 'category', 'price', 'rating']) {
      const merge = rowIds(pageFor(`by=${by}&sort=merge`));
      assert.deepEqual(rowIds(pageFor(`by=${by}&sort=insertion`)), merge, `insertion, by ${by}`);
      assert.deepEqual(rowIds(pageFor(`by=${by}&sort=quick`)), merge, `quick, by ${by}`);
    }
  });

  it('binary search finds an exact name and respects the category', () => {
    const name = 'clean code';
    assert.equal(rowIds(pageFor(`q=${name}&search=binary`)).length, 1);
    assert.equal(rowIds(pageFor(`q=${name}&search=binary&category=Books`)).length, 1);
    const elsewhere = pageFor(`q=${name}&search=binary&category=Electronics`);
    assert.equal(rowIds(elsewhere).length, 0);
    const empty = elements(elsewhere).find((node) => node.props.class === 'empty-results');
    assert.equal(empty?.props.hidden, false, 'the empty message is shown');
  });

  it('linear search matches part of a name, case-insensitively', () => {
    const ids = rowIds(pageFor('q=WIRELESS'));
    assert.ok(ids.length >= 2);
    assert.ok(ids.every((id) => byId(id).name.toLowerCase().includes('wireless')));
  });

  it('clamps a page number past the end to the last page', () => {
    const last = rowIds(pageFor('page=99'));
    const pageCount = Math.ceil(products.length / PAGE_SIZE);
    assert.deepEqual(last, rowIds(pageFor(`page=${pageCount}`)));
  });

  it('ignores invalid values', () => {
    const state = stateFromQuery(new URLSearchParams('sort=bogo&by=color&dir=up&category=Food&page=-2&search=x'));
    assert.deepEqual(state, stateFromQuery(new URLSearchParams()));
  });

  it('writes only the values that differ from the defaults', () => {
    const defaults = stateFromQuery(new URLSearchParams());
    assert.equal(pathFromState(defaults), '/products');
    const path = pathFromState({ ...defaults, category: 'Books', page: 2, query: 'clean code' });
    assert.equal(path, '/products?q=clean+code&category=Books&page=2');
    assert.deepEqual(stateFromQuery(new URLSearchParams(path.split('?')[1])), {
      ...defaults, category: 'Books', page: 2, query: 'clean code',
    });
  });

  it('keeps the search input in place between renders, so typing does not lose focus', () => {
    const before = pageFor();
    const after = pageFor('q=mouse');
    const sectionChildren = (before as VElement).children;
    const controls = sectionChildren.findIndex((c) => c.kind === 'element' && c.props.class === 'product-controls');
    const inputPath = [controls, 0, 1];
    const patches = diff(before, after);
    const isPrefix = (prefix: number[]) => prefix.every((v, i) => v === inputPath[i]);
    const touchesInput = patches.filter((p) => {
      if (p.type === 'REPLACE') return isPrefix(p.path); // the input or one of its parents is rebuilt
      if (p.type === 'INSERT' || p.type === 'REMOVE') {
        // A sibling of the input or of a parent, before it, would move it.
        return p.path.length < inputPath.length && isPrefix(p.path) && p.index <= inputPath[p.path.length];
      }
      return false;
    });
    assert.deepEqual(touchesInput, []);
    assert.ok(patches.some((p) => p.type === 'PROPS' && p.path.join() === inputPath.join() && p.updates.value === 'mouse'));
  });
});

describe('productListPage: interactive (hooks + router + DOM)', () => {
  let browser: FakeBrowser;
  let stopRouter: () => void;
  let removeDom: () => void;
  let instance: Instance;
  let container: FakeElement;

  /** Renders /products?search like main.ts does: in an instance, mounted into a container. */
  function start(search = '') {
    browser = installFakeBrowser(`/products${search ? `?${search}` : ''}`);
    stopRouter = startRouter({ routes: [], render: () => {} });
    removeDom = installFakeDom();
    container = new FakeElement('div');
    instance = createInstance(
      () => productListPage({}, new URLSearchParams(search)),
      (vnode) => mount(vnode, container as unknown as Element),
    );
    instance.update();
  }

  afterEach(() => {
    instance.unmount();
    removeDom();
    stopRouter();
    browser.uninstall();
  });

  /** Depth-first search of the fake DOM. */
  function find(test: (el: FakeElement) => boolean, root: FakeElement = container): FakeElement | undefined {
    for (const child of root.childNodes) {
      if (child instanceof FakeText) continue;
      if (test(child)) return child;
      const found = find(test, child);
      if (found) return found;
    }
    return undefined;
  }
  const byText = (tag: string, text: string) =>
    find((el) => el.tagName === tag.toUpperCase() && el.textContent.startsWith(text));
  const tbodyRows = () => find((el) => el.tagName === 'TBODY')!.childNodes.length;
  const click = (el: FakeElement | undefined) => {
    assert.ok(el, 'element to click not found');
    el.dispatchEvent(new Event('click'));
  };
  const currentUrl = () => browser.entries()[browser.cursor()];

  it('typing filters the rows, patching the same input element', async () => {
    start('page=3');
    const input = find((el) => el.getAttribute('id') === 'product-search')!;
    input.value = 'wireless';
    input.dispatchEvent(new Event('input'));
    await flush();

    assert.equal(find((el) => el.getAttribute('id') === 'product-search'), input, 'same DOM node: focus is kept');
    const expected = products.filter((p) => p.name.toLowerCase().includes('wireless')).length;
    assert.equal(tbodyRows(), expected);
    assert.equal(currentUrl(), '/products?q=wireless', 'page went back to 1 and the URL followed');
    assert.equal(browser.entries().length, 1, 'no history entry per keystroke');
  });

  it('clicking a header sorts by it, clicking again reverses', async () => {
    start();
    click(byText('button', 'Price'));
    await flush();
    assert.equal(currentUrl(), '/products?by=price');
    const firstPrice = () => find((el) => el.tagName === 'TBODY')!.childNodes[0] as FakeElement;
    const cheapest = formatPrice(Math.min(...products.map((p) => p.price)));
    assert.ok(firstPrice().textContent.includes(cheapest), `first row costs ${cheapest}`);

    click(byText('button', 'Price'));
    await flush();
    assert.equal(currentUrl(), '/products?by=price&dir=desc');
    const th = find((el) => el.tagName === 'TH' && el.getAttribute('aria-sort') === 'descending');
    assert.ok(th);
  });

  it('pages with Next and the page buttons', async () => {
    start();
    click(byText('button', 'Next'));
    await flush();
    assert.equal(currentUrl(), '/products?page=2');
    assert.equal(find((el) => el.getAttribute('aria-current') === 'page')?.textContent, '2');

    click(find((el) => el.getAttribute('aria-label') === 'Page 5'));
    await flush();
    assert.equal(currentUrl(), '/products?page=5');
    assert.equal(find((el) => el.textContent === 'Next →')?.hasAttribute('disabled'), true);
  });

  it('category buttons filter and reset the page', async () => {
    start('page=2');
    click(byText('button', 'Sports'));
    await flush();
    assert.equal(currentUrl(), '/products?category=Sports');
    assert.equal(tbodyRows(), Math.min(PAGE_SIZE, products.filter((p) => p.category === 'Sports').length));
    assert.equal(byText('button', 'Sports')?.getAttribute('aria-pressed'), 'true');
  });
});
