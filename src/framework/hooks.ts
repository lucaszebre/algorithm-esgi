/**
 * React-like hooks for the mini framework (bonus): `useState` and `useEffect`.
 *
 * A component instance keeps its hook values in an array of slots. A hook is
 * identified by its call order: during a render the first hook called reads
 * slot 0, the second slot 1, and so on. Hooks must therefore be called
 * unconditionally and in the same order on every render (the rule React has).
 *
 *   render 1: useState('')  → slot 0 created ('')   useEffect(f, [q]) → slot 1, f queued
 *   setQuery('ab')          → slot 0 = 'ab', re-render scheduled (microtask)
 *   render 2: useState('')  → slot 0 read ('ab')    useEffect(f, [q]) → deps changed, f queued
 *
 * `setState` does not render at once: updates made in the same task are
 * batched into a single render. Effects run after the new tree is committed
 * (mounted / patched into the DOM), each one after the cleanup of its
 * previous run.
 *
 * This module does not know about the router or the DOM: whoever creates an
 * instance decides what "commit" means (main.ts mounts the tree into #app).
 */
import type { VNode } from '../types';

/** Sets a state slot to a value, or to the result of a function of the previous value. */
export type SetState<T> = (next: T | ((previous: T) => T)) => void;

/** Function returned by an effect to undo it (remove a listener, stop a timer…). */
export type EffectCleanup = () => void;

export type Effect = () => void | EffectCleanup;

/** Values an effect depends on; it runs again only when one of them changes. */
export type Dependencies = readonly unknown[];

interface StateSlot {
  kind: 'state';
  value: unknown;
  /** Created once, so the setter keeps the same identity across renders. */
  set: SetState<unknown>;
}

interface EffectSlot {
  kind: 'effect';
  deps: Dependencies | undefined;
  cleanup: EffectCleanup | undefined;
}

type Slot = StateSlot | EffectSlot;

interface InstanceState {
  slots: Slot[];
  /** Effects whose dependencies changed during the render, run after the commit. */
  pendingEffects: { slot: EffectSlot; effect: Effect; deps: Dependencies | undefined }[];
  scheduled: boolean;
  mounted: boolean;
  /** Re-renders the instance (set by createInstance). */
  schedule: () => void;
}

/** A mounted component: call `update()` to render it, `unmount()` to dispose it. */
export interface Instance {
  /** Renders now and runs the effects that became due. */
  update(): void;
  /** Runs every effect cleanup; later state changes are ignored. */
  unmount(): void;
}

/** The instance being rendered, and the index of the next hook to read. */
let current: InstanceState | null = null;
let cursor = 0;

/** True when the effect must run again: no deps given, or one of them changed (Object.is). */
function depsChanged(previous: Dependencies | undefined, next: Dependencies | undefined): boolean {
  if (previous === undefined || next === undefined) return true;
  return previous.length !== next.length || next.some((dep, i) => !Object.is(dep, previous[i]));
}

/** Returns the slot at the cursor, creating it on the first render, and moves the cursor. */
function nextSlot<K extends Slot['kind']>(
  instance: InstanceState,
  kind: K,
  create: () => Extract<Slot, { kind: K }>,
): Extract<Slot, { kind: K }> {
  const index = cursor++;
  const existing = instance.slots[index];
  if (!existing) {
    const slot = create();
    instance.slots[index] = slot;
    return slot;
  }
  if (existing.kind !== kind) {
    throw new Error(
      `Hook #${index} was a ${existing.kind} hook and is now a ${kind} hook: ` +
      'hooks must be called in the same order on every render (not inside conditions or loops).',
    );
  }
  return existing as Extract<Slot, { kind: K }>;
}

/**
 * Creates a component instance around a `view` function that may call hooks.
 *
 * @param view   Builds the virtual tree; called on every render.
 * @param commit Puts the tree on screen, e.g. `(vnode) => mount(vnode, app)`.
 */
export function createInstance(view: () => VNode, commit: (vnode: VNode) => void): Instance {
  const instance: InstanceState = {
    slots: [],
    pendingEffects: [],
    scheduled: false,
    mounted: true,
    schedule: () => {
      if (instance.scheduled || !instance.mounted) return;
      instance.scheduled = true;
      queueMicrotask(update);
    },
  };

  function update(): void {
    instance.scheduled = false;
    if (!instance.mounted) return;

    // Save the outer context so an instance can be rendered from inside another one.
    const outer = current;
    const outerCursor = cursor;
    current = instance;
    cursor = 0;
    let vnode: VNode;
    try {
      vnode = view();
    } catch (error) {
      instance.pendingEffects = [];
      throw error;
    } finally {
      current = outer;
      cursor = outerCursor;
    }

    commit(vnode);

    const effects = instance.pendingEffects;
    instance.pendingEffects = [];
    for (const { slot, effect, deps } of effects) {
      slot.cleanup?.();
      // Recorded only once the effect has run, so a render that throws does not skip it.
      slot.deps = deps;
      const cleanup = effect();
      slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
    }
  }

  function unmount(): void {
    instance.mounted = false;
    instance.pendingEffects = [];
    for (const slot of instance.slots) {
      if (slot.kind === 'effect') {
        slot.cleanup?.();
        slot.cleanup = undefined;
      }
    }
  }

  return { update, unmount };
}

/**
 * Declares a piece of state kept between renders.
 *
 * Outside an instance (a page called directly, as in unit tests) it returns
 * the initial value and a setter that does nothing: the tree is rendered once.
 *
 * @param initial Initial value, or a function computing it (called on the first render only).
 * @returns The current value and a setter that schedules a re-render when the value changes.
 */
export function useState<T>(initial: T | (() => T)): [T, SetState<T>] {
  const resolve = () => (typeof initial === 'function' ? (initial as () => T)() : initial);
  const instance = current;
  if (!instance) return [resolve(), () => {}];

  const slot = nextSlot(instance, 'state', () => {
    const created: StateSlot = {
      kind: 'state',
      value: resolve(),
      set: (next) => {
        const value = typeof next === 'function' ? (next as (previous: unknown) => unknown)(created.value) : next;
        if (Object.is(value, created.value)) return; // nothing changed: no render
        created.value = value;
        instance.schedule();
      },
    };
    return created;
  });

  return [slot.value as T, slot.set as SetState<T>];
}

/**
 * Runs `effect` after the render is on screen, when `deps` changed since the
 * previous render (always when `deps` is omitted, once when it is `[]`).
 * The cleanup it returns runs before its next run and when the instance is unmounted.
 *
 * Outside an instance it does nothing.
 */
export function useEffect(effect: Effect, deps?: Dependencies): void {
  const instance = current;
  if (!instance) return;

  const slot = nextSlot(instance, 'effect', () => ({ kind: 'effect', deps: undefined, cleanup: undefined }));
  // A new slot has no deps yet, so depsChanged() makes its first run happen.
  if (depsChanged(slot.deps, deps)) instance.pendingEffects.push({ slot, effect, deps });
}
