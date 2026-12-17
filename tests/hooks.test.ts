/**
 * Tests for the React-like hooks (src/framework/hooks.ts).
 *
 * `commit` just records each rendered tree, so no DOM is needed. State
 * updates are batched in a microtask: tests `await tick()` after a setter.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createInstance, useEffect, useState, type SetState } from '../src/framework/hooks.ts';
import { h } from '../src/framework/vdom.ts';
import type { VNode } from '../src/types/index.ts';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Text of a tree made of one element holding one text node. */
const textOf = (node: VNode | undefined) =>
  node?.kind === 'element' && node.children[0]?.kind === 'text' ? node.children[0].text : undefined;

/** Mounts a view and records every committed tree. */
function setup(view: () => VNode) {
  const commits: VNode[] = [];
  const instance = createInstance(view, (vnode) => commits.push(vnode));
  instance.update();
  return { instance, commits, last: () => textOf(commits.at(-1)) };
}

describe('useState', () => {
  it('returns the initial value on the first render', () => {
    const { last } = setup(() => {
      const [count] = useState(5);
      return h('p', null, String(count));
    });
    assert.equal(last(), '5');
  });

  it('calls a lazy initializer once only', async () => {
    let calls = 0;
    let set!: SetState<number>;
    const { last } = setup(() => {
      const [value, setValue] = useState(() => { calls++; return 1; });
      set = setValue;
      return h('p', null, String(value));
    });
    set(2);
    await tick();
    assert.equal(last(), '2');
    assert.equal(calls, 1);
  });

  it('re-renders after a change, keeping each slot in call order', async () => {
    let setB!: SetState<string>;
    const { last } = setup(() => {
      const [a] = useState('a');
      const [b, set] = useState('b');
      setB = set;
      return h('p', null, a + b);
    });
    setB('B');
    await tick();
    assert.equal(last(), 'aB');
  });

  it('batches several updates into one render', async () => {
    let set!: SetState<number>;
    const { commits, last } = setup(() => {
      const [n, setN] = useState(0);
      set = setN;
      return h('p', null, String(n));
    });
    set(1);
    set((n) => n + 1);
    set((n) => n + 1);
    assert.equal(commits.length, 1, 'not rendered synchronously');
    await tick();
    assert.equal(commits.length, 2);
    assert.equal(last(), '3');
  });

  it('does not render when the value is unchanged (Object.is)', async () => {
    let set!: SetState<number>;
    const { commits } = setup(() => {
      const [n, setN] = useState(0);
      set = setN;
      return h('p', null, String(n));
    });
    set(0);
    await tick();
    assert.equal(commits.length, 1);
  });

  it('keeps the same setter between renders', async () => {
    const setters: SetState<number>[] = [];
    setup(() => {
      const [n, setN] = useState(0);
      setters.push(setN);
      if (n === 0) setN(1);
      return h('p', null, String(n));
    });
    await tick();
    assert.equal(setters.length, 2);
    assert.equal(setters[0], setters[1]);
  });

  it('returns the initial value and a no-op setter outside an instance', () => {
    const [value, set] = useState('static');
    assert.equal(value, 'static');
    assert.doesNotThrow(() => set('ignored'));
  });

  it('ignores updates after unmount', async () => {
    let set!: SetState<number>;
    const { instance, commits } = setup(() => {
      const [n, setN] = useState(0);
      set = setN;
      return h('p', null, String(n));
    });
    instance.unmount();
    set(1);
    await tick();
    assert.equal(commits.length, 1);
  });

  it('throws a clear error when hooks are called in a different order', async () => {
    let set!: SetState<boolean>;
    let error: unknown;
    const commits: VNode[] = [];
    const instance = createInstance(() => {
      const [flag, setFlag] = useState(false);
      set = setFlag;
      if (flag) useEffect(() => {});
      else useState(0);
      return h('p', null, '');
    }, (vnode) => commits.push(vnode));
    instance.update();
    set(true);
    // The re-render runs in a microtask: call update() directly to catch its error.
    try { instance.update(); } catch (e) { error = e; }
    assert.match(String(error), /same order/);
    instance.unmount(); // the queued re-render would throw again
    await tick();
  });
});

describe('useEffect', () => {
  it('runs after the tree is committed', () => {
    const log: string[] = [];
    const instance = createInstance(() => {
      useEffect(() => { log.push('effect'); });
      log.push('render');
      return h('p', null, '');
    }, () => log.push('commit'));
    instance.update();
    assert.deepEqual(log, ['render', 'commit', 'effect']);
  });

  it('runs once with [] and on every render without deps', async () => {
    let once = 0;
    let always = 0;
    let set!: SetState<number>;
    setup(() => {
      const [n, setN] = useState(0);
      set = setN;
      useEffect(() => { once++; }, []);
      useEffect(() => { always++; });
      return h('p', null, String(n));
    });
    set(1);
    await tick();
    set(2);
    await tick();
    assert.equal(once, 1);
    assert.equal(always, 3);
  });

  it('runs again only when a dependency changes, after the previous cleanup', async () => {
    const log: string[] = [];
    let setA!: SetState<number>;
    let setB!: SetState<number>;
    setup(() => {
      const [a, sa] = useState(0);
      const [b, sb] = useState(0);
      setA = sa;
      setB = sb;
      useEffect(() => {
        log.push(`run ${a}`);
        return () => log.push(`cleanup ${a}`);
      }, [a]);
      return h('p', null, `${a}${b}`);
    });
    setB(1); // not a dependency
    await tick();
    setA(1);
    await tick();
    assert.deepEqual(log, ['run 0', 'cleanup 0', 'run 1']);
  });

  it('runs the cleanups on unmount', () => {
    const log: string[] = [];
    const { instance } = setup(() => {
      useEffect(() => () => log.push('first'), []);
      useEffect(() => () => log.push('second'));
      return h('p', null, '');
    });
    instance.unmount();
    assert.deepEqual(log, ['first', 'second']);
  });

  it('can update state, which schedules one more render', async () => {
    const { commits, last } = setup(() => {
      const [loaded, setLoaded] = useState(false);
      useEffect(() => setLoaded(true), []);
      return h('p', null, loaded ? 'loaded' : 'loading');
    });
    assert.equal(textOf(commits[0]), 'loading');
    await tick();
    assert.equal(last(), 'loaded');
    assert.equal(commits.length, 2);
  });

  it('does nothing outside an instance', () => {
    let ran = false;
    useEffect(() => { ran = true; });
    assert.equal(ran, false);
  });
});
