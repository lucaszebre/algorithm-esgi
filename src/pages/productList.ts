/**
 * Product list page (/products): filter, sort, search and page through the catalogue.
 *
 * The page is declarative: its state lives in hooks (`useState`), each render
 * builds the whole virtual tree from that state, and the framework diffs it
 * against the tree on screen to patch only what changed (the rows of the
 * table, the timings, the pressed buttons).
 *
 * Every render runs the same pipeline:
 *
 *   products ─▶ category filter ─▶ sort (timed) ─▶ search (timed) ─▶ page slice ─▶ table
 *              linearSearch       insertion /      linear: name contains query
 *              on the category   quick / merge    binary: exact name, on a
 *                                                 name-sorted index
 *
 * The state is also written in the URL query string (`?category=Books&by=price
 * &dir=desc&page=2`), so a reload, a shared link or the back button restores it.
 */
import { h } from '../framework/vdom.ts';
import { useEffect, useState } from '../framework/hooks.ts';
import { binarySearch, linearSearch } from '../algorithms/search.ts';
import { insertionSort, mergeSort, quickSort } from '../algorithms/sorting.ts';
import { replace } from '../router/stackRouter.ts';
import { categories, products } from '../data/products.ts';
import { formatPrice, formatStars, formatStock } from './format.ts';
import type { Category, Comparator, Product, RouteParams, SearchAlgorithm, SortAlgorithm, VNode } from '../types';

type SortField = 'name' | 'category' | 'price' | 'stock' | 'rating';
type SortDirection = 'asc' | 'desc';
type CategoryFilter = Category | 'all';

/** Number of products per page. */
export const PAGE_SIZE = 10;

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

/** Table columns, each sortable by clicking its header. */
const columns: { field: SortField; label: string }[] = [
  { field: 'name', label: 'Product' },
  { field: 'category', label: 'Category' },
  { field: 'price', label: 'Price' },
  { field: 'stock', label: 'Stock' },
  { field: 'rating', label: 'Rating' },
];

const searchAlgorithms: readonly SearchAlgorithm[] = ['linear', 'binary'];
const sortAlgorithms: readonly SortAlgorithm[] = ['insertion', 'quick', 'merge'];
const directions: readonly SortDirection[] = ['asc', 'desc'];
const categoryFilters: readonly CategoryFilter[] = ['all', ...categories];

/** State of the page; `defaults` are left out of the URL. */
interface ListState {
  query: string;
  searchAlgorithm: SearchAlgorithm;
  sortAlgorithm: SortAlgorithm;
  sortField: SortField;
  sortDirection: SortDirection;
  category: CategoryFilter;
  page: number;
}

const defaults: ListState = {
  query: '',
  searchAlgorithm: 'linear',
  sortAlgorithm: 'merge',
  sortField: 'name',
  sortDirection: 'asc',
  category: 'all',
  page: 1,
};

/** Returns `value` if it is one of `allowed`, otherwise `fallback` (URLs can contain anything). */
function oneOf<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Reads the page state from the query string, ignoring invalid values. */
export function stateFromQuery(query: URLSearchParams): ListState {
  const page = Number(query.get('page'));
  return {
    query: query.get('q') ?? defaults.query,
    searchAlgorithm: oneOf(query.get('search'), searchAlgorithms, defaults.searchAlgorithm),
    sortAlgorithm: oneOf(query.get('sort'), sortAlgorithms, defaults.sortAlgorithm),
    sortField: oneOf(query.get('by'), fields.map((f) => f.value), defaults.sortField),
    sortDirection: oneOf(query.get('dir'), directions, defaults.sortDirection),
    category: oneOf(query.get('category'), categoryFilters, defaults.category),
    page: Number.isInteger(page) && page >= 1 ? page : defaults.page,
  };
}

/** Writes the state as a `/products?…` path, keeping only the values that differ from the defaults. */
export function pathFromState(state: ListState): string {
  const keys: [keyof ListState, string][] = [
    ['query', 'q'], ['searchAlgorithm', 'search'], ['sortAlgorithm', 'sort'],
    ['sortField', 'by'], ['sortDirection', 'dir'], ['category', 'category'], ['page', 'page'],
  ];
  const query = new URLSearchParams();
  for (const [key, name] of keys) {
    if (state[key] !== defaults[key]) query.set(name, String(state[key]));
  }
  const search = query.toString();
  return search ? `/products?${search}` : '/products';
}

/** Compares two products on one field, in the given direction. */
function compareBy(field: SortField, direction: SortDirection = 'asc'): Comparator<Product> {
  const sign = direction === 'asc' ? 1 : -1;
  return (a, b) => {
    const left = a[field];
    const right = b[field];
    const order = typeof left === 'number' && typeof right === 'number'
      ? left - right
      : String(left).localeCompare(String(right));
    return sign * order;
  };
}

const lowerName = (product: Product) => product.name.toLocaleLowerCase();

// Binary search needs a sorted array: a name index built once, outside the
// timed search, whatever sort the table shows.
const byName = mergeSort(products, (a, b) => lowerName(a).localeCompare(lowerName(b)));
const namesByName = byName.map(lowerName);

/** Number of products in each category, for the filter buttons. */
const categoryCounts = new Map<CategoryFilter, number>([
  ['all', products.length],
  ...categories.map((c): [CategoryFilter, number] => [c, products.filter((p) => p.category === c).length]),
]);

/** Result of the pipeline for one render. */
interface Results {
  visible: Product[];
  sortMs: number;
  searchMs: number;
}

/** Category filter → sort → search, as described at the top of the file. */
function runPipeline(state: ListState): Results {
  const { category, sortAlgorithm, sortField, sortDirection, searchAlgorithm } = state;
  const inCategory = (product: Product) => category === 'all' || product.category === category;
  const filtered = category === 'all' ? products : linearSearch(products, inCategory);

  const sortStart = performance.now();
  const sorted = sorters[sortAlgorithm](filtered, compareBy(sortField, sortDirection));
  const sortMs = performance.now() - sortStart;

  const needle = state.query.trim().toLocaleLowerCase();
  const searchStart = performance.now();
  let visible: Product[];
  if (!needle) {
    visible = sorted;
  } else if (searchAlgorithm === 'linear') {
    visible = linearSearch(sorted, (product) => lowerName(product).includes(needle));
  } else {
    const index = binarySearch(namesByName, needle, (a, b) => a.localeCompare(b));
    const found = index < 0 ? undefined : byName[index];
    visible = found && inCategory(found) ? [found] : [];
  }
  const searchMs = performance.now() - searchStart;

  return { visible, sortMs, searchMs };
}

function selectOption(value: string, label: string, selected: boolean): VNode {
  return h('option', { value, selected }, label);
}

const valueOf = (event: Event) => (event.currentTarget as HTMLInputElement | HTMLSelectElement).value;

function productRow(product: Product): VNode {
  return h('tr', { key: product.id },
    h('td', null, h('a', { href: `/product/${product.id}` }, product.name)),
    h('td', null, product.category),
    h('td', { class: 'num' }, formatPrice(product.price)),
    h('td', { class: product.stock === 0 ? 'out-of-stock' : null }, formatStock(product.stock)),
    h('td', null,
      h('span', { class: 'stars', 'aria-label': `${product.rating} out of 5` }, formatStars(product.rating)),
      ` ${product.rating}/5`,
    ),
  );
}

/**
 * Builds the product catalogue page.
 *
 * Linear search supports partial, case-insensitive matches. Binary search
 * deliberately supports exact, case-insensitive product-name matches.
 * Search and sort timings measure their respective operations only.
 *
 * @param _params Route params (none for this route).
 * @param query   URL query string the initial state is read from.
 */
export function productListPage(_params: RouteParams = {}, query: URLSearchParams = new URLSearchParams()): VNode {
  const initial = stateFromQuery(query);
  const [search, setSearch] = useState(initial.query);
  const [searchAlgorithm, setSearchAlgorithm] = useState(initial.searchAlgorithm);
  const [sortAlgorithm, setSortAlgorithm] = useState(initial.sortAlgorithm);
  const [sortField, setSortField] = useState(initial.sortField);
  const [sortDirection, setSortDirection] = useState(initial.sortDirection);
  const [category, setCategory] = useState(initial.category);
  const [page, setPage] = useState(initial.page);

  const state: ListState = { query: search, searchAlgorithm, sortAlgorithm, sortField, sortDirection, category, page };
  const { visible, sortMs, searchMs } = runPipeline(state);

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const first = (currentPage - 1) * PAGE_SIZE;
  const pageItems = visible.slice(first, first + PAGE_SIZE);

  // Keep the URL in step with the state (replace: no new stack entry per keystroke).
  const path = pathFromState({ ...state, page: currentPage });
  useEffect(() => replace(path), [path]);

  /** Any change of what is listed goes back to the first page. */
  const update = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };

  /** Clicking the sorted column flips the direction; another column sorts it ascending. */
  const sortBy = (field: SortField) => {
    if (field === sortField) setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    else {
      setSortField(field);
      setSortDirection('asc');
    }
    setPage(1);
  };

  const shown = visible.length === 0
    ? 'No products found'
    : `Showing ${first + 1}–${first + pageItems.length} of ${visible.length} product${visible.length === 1 ? '' : 's'}`;

  return h('section', { class: 'product-list' },
    h('h1', null, 'Products'),
    h('p', { class: 'muted' }, `Browse and compare the ${products.length} products in the catalogue.`),

    h('div', { class: 'category-filter', id: 'category-filter', role: 'group', 'aria-label': 'Filter by category' },
      categoryFilters.map((value) =>
        h('button', {
          key: value,
          type: 'button',
          class: 'chip',
          'aria-pressed': value === category ? 'true' : 'false',
          onClick: () => update(setCategory)(value),
        }, value === 'all' ? 'All' : value, h('span', { class: 'chip-count' }, String(categoryCounts.get(value) ?? 0))),
      ),
    ),

    h('div', { class: 'product-controls' },
      h('div', { class: 'control' },
        h('label', { for: 'product-search' }, 'Search by product name'),
        h('input', {
          id: 'product-search',
          type: 'search',
          placeholder: 'Enter a product name…',
          autocomplete: 'off',
          value: search,
          onInput: (event: Event) => update(setSearch)(valueOf(event)),
        }),
      ),
      h('div', { class: 'control' },
        h('label', { for: 'search-algorithm' }, 'Search algorithm'),
        h('select', {
          id: 'search-algorithm',
          onChange: (event: Event) => update(setSearchAlgorithm)(valueOf(event) as SearchAlgorithm),
        },
          selectOption('linear', 'Linear search', searchAlgorithm === 'linear'),
          selectOption('binary', 'Binary search (exact name)', searchAlgorithm === 'binary'),
        ),
      ),
      h('div', { class: 'control' },
        h('label', { for: 'sort-algorithm' }, 'Sort algorithm'),
        h('select', {
          id: 'sort-algorithm',
          onChange: (event: Event) => setSortAlgorithm(valueOf(event) as SortAlgorithm),
        },
          selectOption('insertion', 'Insertion sort', sortAlgorithm === 'insertion'),
          selectOption('quick', 'Quick sort', sortAlgorithm === 'quick'),
          selectOption('merge', 'Merge sort', sortAlgorithm === 'merge'),
        ),
      ),
      h('div', { class: 'control' },
        h('label', { for: 'sort-field' }, 'Sort field'),
        h('select', {
          id: 'sort-field',
          onChange: (event: Event) => update(setSortField)(valueOf(event) as SortField),
        }, fields.map((field) => selectOption(field.value, field.label, field.value === sortField))),
      ),
    ),

    h('div', { class: 'algorithm-times', 'aria-live': 'polite' },
      h('p', { id: 'search-time' }, `Search time: ${searchMs.toFixed(4)} ms (${searchAlgorithm})`),
      h('p', { id: 'sort-time' }, `Sort time: ${sortMs.toFixed(4)} ms (${sortAlgorithm})`),
    ),
    h('p', { class: 'muted results-count' }, shown),

    h('div', { class: 'table-wrap' },
      h('table', { class: 'products-table' },
        h('thead', null,
          h('tr', null,
            columns.map(({ field, label }) => {
              const active = field === sortField;
              return h('th', {
                key: field,
                'aria-sort': active ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none',
              },
                h('button', { type: 'button', class: 'sort-header', onClick: () => sortBy(field) },
                  label,
                  h('span', { class: 'sort-arrow', 'aria-hidden': 'true' }, active ? (sortDirection === 'asc' ? '▲' : '▼') : '↕'),
                ),
              );
            }),
          ),
        ),
        h('tbody', null, pageItems.map(productRow)),
      ),
    ),
    h('p', { class: 'empty-results', hidden: visible.length > 0 }, 'No products match this search.'),

    h('nav', { class: 'pagination', 'aria-label': 'Pages' },
      h('button', {
        type: 'button',
        class: 'page-button',
        disabled: currentPage === 1,
        onClick: () => setPage(currentPage - 1),
      }, '← Previous'),
      Array.from({ length: pageCount }, (_, i) => i + 1).map((n) =>
        h('button', {
          key: n,
          type: 'button',
          class: 'page-button',
          'aria-current': n === currentPage ? 'page' : null,
          'aria-label': `Page ${n}`,
          onClick: () => setPage(n),
        }, String(n)),
      ),
      h('button', {
        type: 'button',
        class: 'page-button',
        disabled: currentPage === pageCount,
        onClick: () => setPage(currentPage + 1),
      }, 'Next →'),
    ),
  );
}
