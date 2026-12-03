/**
 * Product list page (/products): search, filter, sort and browse the
 * catalogue page by page. The state lives in the query string
 * (`?q=&sort=&page=&cat=`), so a reload, a shared link or the back button
 * restores it.
 */
import { h } from '../framework/vdom.ts';
import { render } from '../framework/renderer.ts';
import { replace } from '../router/stackRouter.ts';
import { binarySearch, linearSearch } from '../algorithms/search.ts';
import { insertionSort, mergeSort, quickSort } from '../algorithms/sorting.ts';
import { products } from '../data/products.ts';
import { formatPrice, formatStars, formatStock } from './format.ts';
import { CATEGORIES, PAGE_SIZE, paginate, parseListState, serializeListState, type ListState, type SortField } from './listState.ts';
import type { Category, Comparator, Product, RouteParams, SearchAlgorithm, SortAlgorithm, VNode } from '../types';

const sorters: Record<SortAlgorithm, <T>(items: readonly T[], compare: Comparator<T>) => T[]> = {
  insertion: insertionSort,
  quick: quickSort,
  merge: mergeSort,
};

const fields: { value: SortField; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'category', label: 'Category' },
  { value: 'price', label: 'Price' },
  { value: 'stock', label: 'Stock' },
  { value: 'rating', label: 'Rating' },
];

function compareBy(field: SortField): Comparator<Product> {
  return (a, b) => {
    const left = a[field];
    const right = b[field];
    if (typeof left === 'number' && typeof right === 'number') return left - right;
    return String(left).localeCompare(String(right));
  };
}

function selectOption(value: string, label: string, selected: boolean): VNode {
  return h('option', { value, selected }, label);
}

/**
 * One row of the products table. Catalogue values end up in text nodes
 * (`createTextNode`), so they are never parsed as HTML.
 */
function productRow(product: Product): VNode {
  return h('tr', { key: product.id },
    h('td', null, h('a', { href: `/product/${product.id}` }, product.name)),
    h('td', null, product.category),
    h('td', null, formatPrice(product.price)),
    h('td', { class: product.stock === 0 ? 'out-of-stock' : null }, formatStock(product.stock)),
    h('td', null,
      h('span', { class: 'stars', 'aria-label': `${product.rating} out of 5` }, formatStars(product.rating)),
      ` ${product.rating}/5`,
    ),
  );
}

/** Text of the result count, e.g. `23 products found · showing 11–20`. */
function countText(total: number, page: number, shown: number): string {
  const found = `${total} product${total === 1 ? '' : 's'} found`;
  if (shown === total) return found;
  const first = (page - 1) * PAGE_SIZE + 1;
  return `${found} · showing ${first}–${first + shown - 1}`;
}

/** Finds the page root associated with the control that triggered an update. */
function pageRoot(event: Event): HTMLElement | null {
  return (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('.product-list') ?? null;
}

/** Query string of the current URL, or `''` outside a browser (tests). */
function currentSearch(): string {
  return typeof location === 'undefined' ? '' : location.search;
}

/**
 * Builds the product catalogue page with interactive search, category filter,
 * sorting and pagination controls.
 *
 * Pipeline: sort the catalogue → keep the products that match the search and
 * the category → cut the page to show.
 *
 * Linear search supports partial, case-insensitive matches. Binary search
 * deliberately supports exact, case-insensitive product-name matches.
 * Search and sort timings measure their respective operations only.
 *
 * @param search Query string to restore the state from; defaults to the current URL.
 */
export function productListPage(_params: RouteParams = {}, search: string = currentSearch()): VNode {
  const state: ListState = parseListState(search);
  let searchAlgorithm: SearchAlgorithm = 'linear';
  let sortAlgorithm: SortAlgorithm = 'merge';

  // Binary search always operates on a name-sorted index, independently of the
  // currently selected display sort. Prepare it outside the timed search.
  const byName = mergeSort(products, (a, b) =>
    a.name.toLocaleLowerCase().localeCompare(b.name.toLocaleLowerCase()),
  );
  const namesByName = byName.map((product) => product.name.toLocaleLowerCase());

  /** Runs the pipeline for the current state and clamps `state.page` to the results. */
  const computeView = () => {
    const sortStart = performance.now();
    const sorted = sorters[sortAlgorithm](products, compareBy(state.sortField));
    const sortDuration = performance.now() - sortStart;

    const normalized = state.query.trim().toLocaleLowerCase();
    const inCategory = (product: Product) => state.category === null || product.category === state.category;
    const searchStart = performance.now();
    let results: Product[];

    if (!normalized) {
      results = state.category === null ? [...sorted] : linearSearch(sorted, inCategory);
    } else if (searchAlgorithm === 'linear') {
      results = linearSearch(sorted, (product) =>
        inCategory(product) && product.name.toLocaleLowerCase().includes(normalized),
      );
    } else {
      const index = binarySearch(namesByName, normalized, (a, b) => a.localeCompare(b));
      results = index >= 0 && inCategory(byName[index]) ? [byName[index]] : [];
    }
    const searchDuration = performance.now() - searchStart;

    const slice = paginate(results, state.page);
    state.page = slice.page;
    return { total: results.length, slice, sortDuration, searchDuration };
  };

  /** Previous / numbered / next buttons. Each button carries its target page in `data-page`. */
  const pagination = (page: number, pageCount: number): VNode => {
    const button = (target: number, label: string, extra: Record<string, string | boolean> = {}) =>
      h('button', {
        type: 'button',
        class: target === page && label === String(target) ? 'button page-button current' : 'button page-button',
        'data-page': target,
        disabled: target < 1 || target > pageCount || target === page,
        onClick: onPageClick,
        ...extra,
      }, label);

    const numbers = Array.from({ length: pageCount }, (_, i) => i + 1);
    return h('nav', { class: 'pagination', 'aria-label': 'Pagination', hidden: pageCount <= 1 },
      button(page - 1, 'Previous', { 'aria-label': 'Previous page' }),
      numbers.map((n) => button(n, String(n), n === page ? { 'aria-current': 'page' } : {})),
      button(page + 1, 'Next', { 'aria-label': 'Next page' }),
      h('span', { class: 'muted page-info' }, `Page ${page} of ${pageCount}`),
    );
  };

  const updateResults = (root: HTMLElement | null): void => {
    if (!root) return;
    const { total, slice, sortDuration, searchDuration } = computeView();

    const body = root.querySelector<HTMLTableSectionElement>('tbody');
    if (body) body.replaceChildren(...slice.items.map((product) => render(productRow(product))));

    const count = root.querySelector<HTMLElement>('.results-count');
    if (count) count.textContent = countText(total, slice.page, slice.items.length);

    const empty = root.querySelector<HTMLElement>('.empty-results');
    if (empty) empty.hidden = total > 0;

    root.querySelector('.pagination')?.replaceWith(render(pagination(slice.page, slice.pageCount)));

    const searchTime = root.querySelector<HTMLElement>('#search-time');
    if (searchTime) {
      searchTime.textContent = `Search time: ${searchDuration.toFixed(4)} ms (${searchAlgorithm})`;
    }
    const sortTime = root.querySelector<HTMLElement>('#sort-time');
    if (sortTime) {
      sortTime.textContent = `Sort time: ${sortDuration.toFixed(4)} ms (${sortAlgorithm})`;
    }

    replace(`/products${serializeListState(state)}`);
  };

  /** Applies a change to the state; any change other than the page itself goes back to page 1. */
  const change = (event: Event, update: Partial<ListState>): void => {
    Object.assign(state, { page: 1 }, update);
    updateResults(pageRoot(event));
  };

  function onPageClick(event: Event): void {
    const page = Number((event.currentTarget as HTMLElement).dataset.page);
    change(event, { page });
    pageRoot(event)?.querySelector('.results-count')?.scrollIntoView?.({ block: 'nearest' });
  }

  const initial = computeView();

  return h('section', { class: 'product-list' },
    h('h1', null, 'Products'),
    h('p', { class: 'muted' }, `Browse and compare the ${products.length} products in the catalogue.`),

    h('div', { class: 'product-controls' },
      h('div', { class: 'control' },
        h('label', { for: 'product-search' }, 'Search by product name'),
        h('input', {
          id: 'product-search',
          type: 'search',
          placeholder: 'Enter a product name…',
          value: state.query,
          onInput: (event: Event) => change(event, { query: (event.currentTarget as HTMLInputElement).value }),
        }),
      ),
      h('div', { class: 'control' },
        h('label', { for: 'category-filter' }, 'Category'),
        h('select', {
          id: 'category-filter',
          onChange: (event: Event) => {
            const value = (event.currentTarget as HTMLSelectElement).value;
            change(event, { category: value === '' ? null : value as Category });
          },
        },
          selectOption('', 'All categories', state.category === null),
          CATEGORIES.map((category) => selectOption(category, category, category === state.category)),
        ),
      ),
      h('div', { class: 'control' },
        h('label', { for: 'search-algorithm' }, 'Search algorithm'),
        h('select', {
          id: 'search-algorithm',
          onChange: (event: Event) => {
            searchAlgorithm = (event.currentTarget as HTMLSelectElement).value as SearchAlgorithm;
            change(event, {});
          },
        },
          selectOption('linear', 'Linear search', true),
          selectOption('binary', 'Binary search (exact name)', false),
        ),
      ),
      h('div', { class: 'control' },
        h('label', { for: 'sort-algorithm' }, 'Sort algorithm'),
        h('select', {
          id: 'sort-algorithm',
          onChange: (event: Event) => {
            sortAlgorithm = (event.currentTarget as HTMLSelectElement).value as SortAlgorithm;
            change(event, {});
          },
        },
          selectOption('insertion', 'Insertion sort', false),
          selectOption('quick', 'Quick sort', false),
          selectOption('merge', 'Merge sort', true),
        ),
      ),
      h('div', { class: 'control' },
        h('label', { for: 'sort-field' }, 'Sort field'),
        h('select', {
          id: 'sort-field',
          onChange: (event: Event) => {
            change(event, { sortField: (event.currentTarget as HTMLSelectElement).value as SortField });
          },
        }, fields.map((field) => selectOption(field.value, field.label, field.value === state.sortField))),
      ),
    ),

    h('div', { class: 'algorithm-times', 'aria-live': 'polite' },
      h('p', { id: 'search-time' }, `Search time: ${initial.searchDuration.toFixed(4)} ms (linear)`),
      h('p', { id: 'sort-time' }, `Sort time: ${initial.sortDuration.toFixed(4)} ms (merge)`),
    ),
    h('p', { class: 'muted results-count' }, countText(initial.total, initial.slice.page, initial.slice.items.length)),
    h('div', { class: 'table-wrap' },
      h('table', { class: 'products-table' },
        h('thead', null,
          h('tr', null,
            h('th', null, 'Product'),
            h('th', null, 'Category'),
            h('th', null, 'Price'),
            h('th', null, 'Stock'),
            h('th', null, 'Rating'),
          ),
        ),
        h('tbody', null, initial.slice.items.map(productRow)),
      ),
    ),
    h('p', { class: 'empty-results', hidden: initial.total > 0 }, 'No products match this search.'),
    pagination(initial.slice.page, initial.slice.pageCount),
  );
}
