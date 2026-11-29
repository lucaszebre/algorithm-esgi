/**
 * Product list page (/products): search, sort and browse the catalogue.
 */
import { h } from '../framework/vdom.ts';
import { binarySearch, linearSearch } from '../algorithms/search.ts';
import { insertionSort, mergeSort, quickSort } from '../algorithms/sorting.ts';
import { products } from '../data/products.ts';
import { formatPrice, formatStars, formatStock } from './format.ts';
import type { Comparator, Product, SearchAlgorithm, SortAlgorithm, VNode } from '../types';

type SortField = 'name' | 'category' | 'price' | 'stock' | 'rating';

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

/** Renders product data with DOM APIs so catalogue values are never parsed as HTML. */
function renderProducts(body: HTMLTableSectionElement, visible: readonly Product[]): void {
  const rows = visible.map((product) => {
    const row = document.createElement('tr');
    const nameCell = document.createElement('td');
    const link = document.createElement('a');
    link.href = `/product/${product.id}`;
    link.textContent = product.name;
    nameCell.append(link);

    const categoryCell = document.createElement('td');
    categoryCell.textContent = product.category;

    const priceCell = document.createElement('td');
    priceCell.textContent = formatPrice(product.price);

    const stockCell = document.createElement('td');
    stockCell.textContent = formatStock(product.stock);
    if (product.stock === 0) stockCell.classList.add('out-of-stock');

    const ratingCell = document.createElement('td');
    const stars = document.createElement('span');
    stars.className = 'stars';
    stars.setAttribute('aria-label', `${product.rating} out of 5`);
    stars.textContent = formatStars(product.rating);
    ratingCell.append(stars, document.createTextNode(` ${product.rating}/5`));

    row.append(nameCell, categoryCell, priceCell, stockCell, ratingCell);
    return row;
  });

  body.replaceChildren(...rows);
}

/** Finds the page root associated with the control that triggered an update. */
function pageRoot(event: Event): HTMLElement | null {
  return (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('.product-list') ?? null;
}

/**
 * Builds the product catalogue page with interactive search and sorting controls.
 *
 * Linear search supports partial, case-insensitive matches. Binary search
 * deliberately supports exact, case-insensitive product-name matches.
 * Search and sort timings measure their respective operations only.
 */
export function productListPage(): VNode {
  let query = '';
  let searchAlgorithm: SearchAlgorithm = 'linear';
  let sortAlgorithm: SortAlgorithm = 'merge';
  let sortField: SortField = 'name';

  // Binary search always operates on a name-sorted index, independently of the
  // currently selected display sort. Prepare it outside the timed search.
  const byName = mergeSort(products, (a, b) =>
    a.name.toLocaleLowerCase().localeCompare(b.name.toLocaleLowerCase()),
  );
  const namesByName = byName.map((product) => product.name.toLocaleLowerCase());

  const initialSortStart = performance.now();
  const initialVisible = mergeSort(products, compareBy('name'));
  const initialSortDuration = performance.now() - initialSortStart;

  const updateResults = (root: HTMLElement | null): void => {
    if (!root) return;

    const sortStart = performance.now();
    const sorted = sorters[sortAlgorithm](products, compareBy(sortField));
    const sortDuration = performance.now() - sortStart;

    const normalized = query.trim().toLocaleLowerCase();
    const searchStart = performance.now();
    let visible: Product[];

    if (!normalized) {
      visible = [...sorted];
    } else if (searchAlgorithm === 'linear') {
      visible = linearSearch(sorted, (product) =>
        product.name.toLocaleLowerCase().includes(normalized),
      );
    } else {
      const index = binarySearch(
        namesByName,
        normalized,
        (a, b) => a.localeCompare(b),
      );
      visible = index < 0 ? [] : [byName[index]];
    }
    const searchDuration = performance.now() - searchStart;

    const body = root.querySelector<HTMLTableSectionElement>('tbody');
    if (body) renderProducts(body, visible);

    const count = root.querySelector<HTMLElement>('.results-count');
    if (count) count.textContent = `${visible.length} product${visible.length === 1 ? '' : 's'} found`;

    const empty = root.querySelector<HTMLElement>('.empty-results');
    if (empty) empty.hidden = visible.length > 0;

    const searchTime = root.querySelector<HTMLElement>('#search-time');
    if (searchTime) {
      searchTime.textContent = `Search time: ${searchDuration.toFixed(4)} ms (${searchAlgorithm})`;
    }
    const sortTime = root.querySelector<HTMLElement>('#sort-time');
    if (sortTime) {
      sortTime.textContent = `Sort time: ${sortDuration.toFixed(4)} ms (${sortAlgorithm})`;
    }
  };

  const onSearchInput = (event: Event): void => {
    query = (event.currentTarget as HTMLInputElement).value;
    updateResults(pageRoot(event));
  };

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
          value: query,
          onInput: onSearchInput,
        }),
      ),
      h('div', { class: 'control' },
        h('label', { for: 'search-algorithm' }, 'Search algorithm'),
        h('select', {
          id: 'search-algorithm',
          onChange: (event: Event) => {
            searchAlgorithm = (event.currentTarget as HTMLSelectElement).value as SearchAlgorithm;
            updateResults(pageRoot(event));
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
            updateResults(pageRoot(event));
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
            sortField = (event.currentTarget as HTMLSelectElement).value as SortField;
            updateResults(pageRoot(event));
          },
        }, fields.map((field) => selectOption(field.value, field.label, field.value === 'name'))),
      ),
    ),

    h('div', { class: 'algorithm-times', 'aria-live': 'polite' },
      h('p', { id: 'search-time' }, 'Search time: 0.0000 ms (linear)'),
      h('p', { id: 'sort-time' }, `Sort time: ${initialSortDuration.toFixed(4)} ms (merge)`),
    ),
    h('p', { class: 'muted results-count' }, `${initialVisible.length} products found`),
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
        h('tbody', null,
          initialVisible.map((product) => h('tr', { key: product.id },
            h('td', null, h('a', { href: `/product/${product.id}` }, product.name)),
            h('td', null, product.category),
            h('td', null, formatPrice(product.price)),
            h('td', { class: product.stock === 0 ? 'out-of-stock' : null }, formatStock(product.stock)),
            h('td', null,
              h('span', { class: 'stars', 'aria-label': `${product.rating} out of 5` }, formatStars(product.rating)),
              ` ${product.rating}/5`,
            ),
          )),
        ),
      ),
    ),
    h('p', { class: 'empty-results', hidden: true }, 'No products match this search.'),
  );
}
