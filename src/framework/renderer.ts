/**
 * Turns virtual trees into real DOM nodes and updates mounted containers.
 * DOM creation and property operations live in dom.ts so diff.ts can reuse
 * them without creating a circular module dependency.
 */
import type { VNode } from '../types';
import { diff, patch } from '../algorithms/diff.ts';
import { render } from './dom.ts';

export { render, setProp, removeProp, setProps } from './dom.ts';

/** Stores the previous virtual tree for each mounted container. */
const mountedTrees = new WeakMap<Element, VNode>();

/**
 * Renders a virtual tree into a container, or patches the existing DOM tree
 * when the same container is mounted again.
 *
 * @param vnode New virtual tree to display.
 * @param container DOM element that owns the rendered tree.
 */
export function mount(vnode: VNode, container: Element): void {
  const previousVNode = mountedTrees.get(container);
  if (!previousVNode) {
    container.replaceChildren(render(vnode));
  } else {
    const patches = diff(previousVNode, vnode);
    if (patches.some((item) => item.type === 'REPLACE' && item.path.length === 0)) {
      container.replaceChildren(render(vnode));
    } else if (patches.length > 0) {
      const root = container.childNodes[0];
      if (root) patch(root, patches);
      else container.appendChild(render(vnode));
    }
  }
  mountedTrees.set(container, vnode);
}
