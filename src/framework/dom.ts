/**
 * DOM creation and property helpers shared by the renderer and the diff/patch
 * algorithm. Keeping these primitives separate avoids a renderer <-> diff
 * circular dependency.
 */
import type { EventHandler, Props, PropValue, VNode } from '../types';

/** Props that must be set as DOM properties rather than attributes. */
const DOM_PROPERTIES = new Set(['value', 'checked', 'selected']);

/** Event listeners currently attached by the renderer, per element and event name. */
const listeners = new WeakMap<Element, Map<string, EventHandler>>();

/** Converts an event prop such as `onClick` to its DOM event name. */
function eventName(prop: string): string {
  return prop.slice(2).toLowerCase();
}

/** Returns whether a prop contains an event handler. */
function isEventProp(name: string, value: PropValue): value is EventHandler {
  return name.startsWith('on') && typeof value === 'function';
}

/**
 * Removes one prop (attribute, DOM property or event listener) from an element.
 *
 * @param el Element to update.
 * @param name Prop name to remove.
 */
export function removeProp(el: Element, name: string): void {
  if (name.startsWith('on')) {
    const event = eventName(name);
    const handler = listeners.get(el)?.get(event);
    if (handler) {
      el.removeEventListener(event, handler);
      listeners.get(el)?.delete(event);
    }
    return;
  }
  if (DOM_PROPERTIES.has(name)) {
    (el as unknown as Record<string, unknown>)[name] = name === 'value' ? '' : false;
  }
  el.removeAttribute(name);
}

/**
 * Sets one prop on an element, handling event listeners and DOM properties.
 *
 * @param el Element to update.
 * @param name Prop name.
 * @param value New prop value.
 */
export function setProp(el: Element, name: string, value: PropValue): void {
  if (isEventProp(name, value)) {
    removeProp(el, name);
    const event = eventName(name);
    el.addEventListener(event, value);
    if (!listeners.has(el)) listeners.set(el, new Map());
    listeners.get(el)?.set(event, value);
    return;
  }

  if (value === null || value === undefined || value === false || typeof value === 'function') {
    removeProp(el, name);
    return;
  }

  if (DOM_PROPERTIES.has(name)) {
    (el as unknown as Record<string, unknown>)[name] = name === 'value' ? String(value) : Boolean(value);
  }
  el.setAttribute(name, value === true ? '' : String(value));
}

/**
 * Sets all props on an element.
 *
 * @param el Element to update.
 * @param props Props to apply.
 */
export function setProps(el: Element, props: Props): void {
  for (const [name, value] of Object.entries(props)) setProp(el, name, value);
}

/**
 * Recursively creates the real DOM node represented by a virtual node.
 *
 * @param vnode Virtual node to render.
 * @returns The newly created DOM node.
 */
export function render(vnode: VNode): Node {
  if (vnode.kind === 'text') return document.createTextNode(vnode.text);

  const el = document.createElement(vnode.tag);
  setProps(el, vnode.props);
  for (const child of vnode.children) el.appendChild(render(child));
  return el;
}
