/**
 * Entry point: registers the routes and starts the stack router, which
 * renders the matching page into #app on every navigation.
 *
 * Each navigation creates a new component instance (see framework/hooks.ts)
 * so the page can use `useState` / `useEffect`. A state change re-renders
 * only that instance: its new tree is diffed against the one on screen and
 * the DOM is patched, without going through the router.
 */
import { h } from './framework/vdom.ts';
import { mount } from './framework/renderer.ts';
import { createInstance, type Instance } from './framework/hooks.ts';
import { startRouter } from './router/stackRouter.ts';
import { homePage } from './pages/home.ts';
import { productListPage } from './pages/productList.ts';
import { productDetailPage } from './pages/productDetail.ts';
import { notFoundPage } from './pages/notFound.ts';
import type { Route, RouteMatch, VNode } from './types';

const container = document.querySelector<HTMLDivElement>('#app');
if (!container) throw new Error('#app container not found');
const app: HTMLDivElement = container;

const routes: Route[] = [
  { path: '/', page: homePage },
  { path: '/products', page: productListPage },
  { path: '/product/:id', page: productDetailPage },
];

/** Navigation bar shown above every page. */
function layout(content: VNode): VNode {
  return h('div', { class: 'layout' },
    h('nav', { class: 'nav' },
      h('a', { href: '/', class: 'brand' }, 'Algo Framework'),
      h('a', { href: '/products' }, 'Products'),
    ),
    h('main', null, content),
  );
}

/** Shown instead of the page when it throws, so one broken page does not blank the app. */
function errorPage(error: unknown): VNode {
  return h('section', { class: 'error' },
    h('h1', null, 'Something went wrong'),
    h('pre', null, error instanceof Error ? error.message : String(error)),
    h('p', null, h('a', { href: '/' }, 'Back to the home page')),
  );
}

/** Query string of a router path: `/products?page=2#top` → `page=2`. */
function queryOf(path: string): URLSearchParams {
  const search = path.split('#')[0].split('?')[1] ?? '';
  return new URLSearchParams(search);
}

/** The page on screen; unmounted (effect cleanups run) when the route changes. */
let current: Instance | null = null;

function renderPage(match: RouteMatch | null, path: string): void {
  current?.unmount();
  const query = queryOf(path);

  const view = (): VNode => {
    let content: VNode;
    try {
      content = match ? match.route.page(match.params, query) : notFoundPage(path);
    } catch (error) {
      console.error(error);
      content = errorPage(error);
    }
    return layout(content);
  };

  current = createInstance(view, (vnode) => mount(vnode, app));
  current.update();
  window.scrollTo(0, 0);
}

startRouter({ routes, render: renderPage });
