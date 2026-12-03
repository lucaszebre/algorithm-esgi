/**
 * State of the product list page and its round trip through the URL query
 * string (`/products?q=desk&sort=price&page=2&cat=Home`), plus pagination.
 *
 * Kept free of DOM access so it can be tested on its own.
 */
import type { Category } from '../types';

export type SortField = 'name' | 'category' | 'price' | 'stock' | 'rating';

export const SORT_FIELDS: readonly SortField[] = ['name', 'category', 'price', 'stock', 'rating'];

export const CATEGORIES: readonly Category[] = ['Electronics', 'Books', 'Clothing', 'Home', 'Sports'];

/** Number of products shown on one page of the table. */
export const PAGE_SIZE = 10;

export interface ListState {
  /** Search text, as typed. */
  query: string;
  sortField: SortField;
  /** `null` shows every category. */
  category: Category | null;
  /** 1-based page number. */
  page: number;
}

export const DEFAULT_STATE: Readonly<ListState> = { query: '', sortField: 'name', category: null, page: 1 };

/**
 * Reads the list state from a query string. Missing or invalid values fall
 * back to the defaults, so a hand-edited URL never breaks the page.
 *
 * @example parseListState('?q=desk&page=2') // → { query: 'desk', sortField: 'name', category: null, page: 2 }
 */
export function parseListState(search: string): ListState {
  const params = new URLSearchParams(search);

  const sort = params.get('sort');
  const cat = params.get('cat');
  const page = Number(params.get('page'));

  return {
    query: params.get('q') ?? DEFAULT_STATE.query,
    sortField: SORT_FIELDS.find((field) => field === sort) ?? DEFAULT_STATE.sortField,
    category: CATEGORIES.find((category) => category === cat) ?? null,
    page: Number.isInteger(page) && page >= 1 ? page : DEFAULT_STATE.page,
  };
}

/**
 * Writes the list state as a query string, leaving out default values so the
 * plain `/products` URL stays clean.
 *
 * @returns `''` for the default state, otherwise a string starting with `?`.
 */
export function serializeListState(state: ListState): string {
  const params = new URLSearchParams();
  if (state.query !== DEFAULT_STATE.query) params.set('q', state.query);
  if (state.sortField !== DEFAULT_STATE.sortField) params.set('sort', state.sortField);
  if (state.page !== DEFAULT_STATE.page) params.set('page', String(state.page));
  if (state.category !== null) params.set('cat', state.category);
  const search = params.toString();
  return search ? `?${search}` : '';
}

export interface PageSlice<T> {
  items: T[];
  /** Page actually shown, clamped between 1 and `pageCount`. */
  page: number;
  /** Always at least 1, even when there is nothing to show. */
  pageCount: number;
}

/**
 * Returns the items of one page. A page number past the end (e.g. after a
 * search narrowed the results) shows the last page instead of an empty one.
 */
export function paginate<T>(items: readonly T[], page: number, pageSize = PAGE_SIZE): PageSlice<T> {
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(Math.max(1, Math.floor(page)), pageCount);
  const start = (current - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), page: current, pageCount };
}
