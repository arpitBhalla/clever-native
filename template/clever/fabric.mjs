// A stand-in for React Native's Fabric that keeps the committed tree and rejects misuse.
import assert from 'node:assert/strict';

export function fakeFabric() {
  let handler;
  const tags = new Set();
  const clone = (n, props, children) => ({ ...n, props: { ...n.props, ...props }, children: children ?? [...n.children], sealed: false });
  const seal = (n, seen = new Set()) => {
    assert(!seen.has(n.tag), `view ${n.tag} is in the screen twice`);
    seen.add(n.tag);
    n.sealed = true;
    n.children.forEach((c) => seal(c, seen));
  };
  const f = {
    commits: 0, commands: [], root: undefined, box: [0, 0, 100, 50],
    registerEventHandler: (h) => { handler = h; },
    createNode(tag, name, root, props, handle) {
      assert(!tags.has(tag), 'tag used twice');
      tags.add(tag);
      return { tag, name, props, handle, children: [], sealed: false };
    },
    cloneNodeWithNewProps: (n, p) => clone(n, p),
    cloneNodeWithNewChildren: (n) => clone(n, {}, []),
    cloneNodeWithNewChildrenAndProps: (n, p) => clone(n, p, []),
    appendChild(parent, child) { assert(!parent.sealed, 'changed a committed node'); parent.children.push(child); },
    createChildSet: () => [],
    appendChildToSet: (set, n) => set.push(n),
    completeRoot(root, set) { assert.equal(set.length, 1); seal(set[0]); f.root = set[0]; f.commits++; },
    dispatchCommand: (n, name, args) => f.commands.push([name, args]),
    getBoundingClientRect: () => f.box,
    // helpers for tests
    emit: (node, type, event) => handler(node?.handle ?? null, type, event),
    all(test, n = f.root) { return [...(test(n) ? [n] : []), ...n.children.flatMap((c) => f.all(test, c))]; },
    label: (label) => f.all((n) => n.props.accessibilityLabel === label)[0],
    texts: () => f.all((n) => n.name === 'RCTRawText').map((n) => n.props.text),
    touch: (node, type, x = 10, y = 10, identifier = 0) => f.emit(node, type, { changedTouches: [{ identifier, pageX: x, pageY: y }] }),
    tap(node) { f.touch(node, 'topTouchStart'); f.touch(node, 'topTouchEnd'); },
    type(node, text, eventCount) { f.emit(node, 'topChange', { text, eventCount }); },
  };
  return f;
}
