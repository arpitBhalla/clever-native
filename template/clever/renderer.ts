// Draws the screens CleverLang describes, straight through Fabric, and sends taps and typing back.

/** The app, compiled from app.clvr. Both calls return the screen as JSON (see ui.clvr). */
export type Core = { start(): string; dispatch(message: number[], text: string): string };

type Props = Record<string, unknown>;
type Screen = { t: string; k?: number; p: Props; s?: string; a?: number[]; e?: number[]; c?: Screen[] };
type Handle = { screen: Screen; node?: object; parent?: Handle; edits: number; typed: string };
type Drawn = { node: object; props: Props; raw?: object; handle: Handle; children: Drawn[] };
type Touch = { identifier: number; pageX: number; pageY: number };

const NATIVE: Record<string, string> = {
  Screen: 'RCTSafeAreaView',
  View: 'RCTView',
  Text: 'RCTText',
  Image: 'RCTImageView',
  Input: 'RCTSinglelineTextInputView',
  Scroll: 'RCTScrollView',
  Content: 'RCTScrollContentView',
};
const SLOP = 20; // points a finger may leave a button by and still press it
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** `fabric` is React Native's internal renderer API; it can change in any release. */
export function mount(fabric: any, root: number, core: Core, color: (value: any) => unknown) {
  let nextTag = 2;
  const newTag = () => (nextTag += 2); // even numbers: a root's tag ends in 1
  let drawn: Drawn | undefined;
  let press: { handle: Handle; id: number } | undefined;
  let focused: Handle | undefined;

  // A native scroll view needs its children inside one content view.
  const expand = (s: Screen): Screen =>
    s.t !== 'Scroll' ? s : {
      t: 'Scroll', k: s.k, p: { flexGrow: 1, flexShrink: 1, flexBasis: 0, overflow: 'scroll', alwaysBounceVertical: true },
      c: [{ t: 'Content', p: { ...s.p, collapsable: false }, c: s.c }],
    };

  function nativeProps({ screen: s, edits }: Handle): Props {
    const props: Props = {};
    for (const key in s.p) props[key] = /color$/i.test(key) ? color(s.p[key]) : s.p[key];
    if (s.t === 'Image') Object.assign(props, { source: [{ uri: s.s }], resizeMode: 'cover', overflow: 'hidden' });
    if (s.t === 'Input') Object.assign(props, { text: s.s, mostRecentEventCount: edits });
    if (s.a && s.t !== 'Input') props.onAccessibilityTap = true;
    return props;
  }

  function create(source: Screen, parent?: Handle): Drawn {
    const screen = expand(source);
    // Fabric holds handles weakly; `drawn` keeps them alive, or taps would stop after a collection.
    const handle: Handle = { screen, parent, edits: 0, typed: screen.s ?? '' };
    const props = nativeProps(handle);
    const node = fabric.createNode(newTag(), NATIVE[screen.t], root, props, handle);
    const raw = screen.t === 'Text' ? fabric.createNode(newTag(), 'RCTRawText', root, { text: screen.s }, handle) : undefined;
    if (raw) fabric.appendChild(node, raw);
    const children = (screen.c ?? []).map((child) => create(child, handle));
    for (const child of children) fabric.appendChild(node, child.node);
    handle.node = node;
    return { node, props, raw, handle, children };
  }

  // Children match by key, or else by being the nth of their type, so a new row or an extra
  // line of text doesn't rebuild its neighbours (which would drop an input's keyboard).
  function names(children: Screen[]) {
    const seen: Record<string, number> = {};
    return children.map((c) => {
      const name = c.k ? `#${c.k}` : c.t;
      seen[name] = (seen[name] ?? 0) + 1;
      return `${name}:${c.t}:${seen[name]}`;
    });
  }

  function update(old: Drawn, source: Screen): Drawn {
    const { handle } = old;
    const screen = expand(source);
    const before = handle.screen;
    handle.screen = screen;

    const oldNames = names(before.c ?? []);
    const byName = new Map(old.children.map((child, i) => [oldNames[i], child]));
    const newNames = names(screen.c ?? []);
    const children = (screen.c ?? []).map((child, i) => {
      const match = byName.get(newNames[i]);
      return match ? update(match, child) : create(child, handle);
    });
    const raw = old.raw && before.s !== screen.s ? fabric.cloneNodeWithNewProps(old.raw, { text: screen.s }) : old.raw;

    const props = nativeProps(handle);
    const changed: Props = {};
    for (const key in { ...old.props, ...props }) if (!same(old.props[key], props[key])) changed[key] = props[key] ?? null;
    const propsChanged = Object.keys(changed).length > 0;
    const childrenChanged = raw !== old.raw || children.length !== old.children.length || children.some((c, i) => c.node !== old.children[i].node);

    let { node } = old;
    if (childrenChanged) {
      node = propsChanged ? fabric.cloneNodeWithNewChildrenAndProps(node, changed) : fabric.cloneNodeWithNewChildren(node);
      if (raw) fabric.appendChild(node, raw);
      for (const child of children) fabric.appendChild(node, child.node);
    } else if (propsChanged) node = fabric.cloneNodeWithNewProps(node, changed);
    handle.node = node;
    return { node, props, raw, handle, children };
  }

  // A native field owns its text, so when the app wants something else it has to be told.
  function syncInputs(d: Drawn) {
    const { screen, typed, edits } = d.handle;
    if (screen.t === 'Input' && typed !== screen.s) {
      d.handle.typed = screen.s ?? '';
      fabric.dispatchCommand(d.node, 'setTextAndSelection', [edits, screen.s, -1, -1]);
    }
    d.children.forEach(syncInputs);
  }

  function draw(json: string) {
    const screen: Screen = JSON.parse(json);
    const next = drawn ? update(drawn, screen) : create(screen);
    if (next.node !== drawn?.node) {
      const set = fabric.createChildSet(root);
      fabric.appendChildToSet(set, next.node);
      fabric.completeRoot(root, set);
    }
    drawn = next;
    syncInputs(next);
  }

  const send = (message: number[] | undefined, text = '') => { if (message) draw(core.dispatch(message, text)); };

  function pressable(target: Handle | null): Handle | undefined {
    let handle = target ?? undefined;
    while (handle && !handle.screen.a) handle = handle.parent;
    return handle?.screen.t === 'Input' ? undefined : handle;
  }
  function inside(handle: Handle, touch: Touch) {
    const box = fabric.getBoundingClientRect(handle.node, true);
    if (!box) return false;
    const [x, y, width, height] = box;
    return touch.pageX >= x - SLOP && touch.pageX <= x + width + SLOP && touch.pageY >= y - SLOP && touch.pageY <= y + height + SLOP;
  }

  fabric.registerEventHandler((target: Handle | null, type: string, event: any) => {
    const touch: Touch | undefined = event?.changedTouches?.[0];
    switch (type) {
      case 'topTouchStart': {
        const handle = pressable(target);
        if (!press && handle && touch) press = { handle, id: touch.identifier };
        break;
      }
      case 'topTouchEnd': {
        // A tap beside everything closes the keyboard; the number keyboard has no key for it.
        if (!press && focused && target?.screen.t !== 'Input') fabric.dispatchCommand(focused.node, 'blur', []);
        if (!press || touch?.identifier !== press.id) break;
        const { handle } = press;
        press = undefined;
        if (inside(handle, touch)) send(handle.screen.a);
        break;
      }
      case 'topTouchCancel':
      case 'topScrollBeginDrag':
        press = undefined;
        break;
      case 'topAccessibilityTap':
        send(pressable(target)?.screen.a);
        break;
      case 'topChange':
        if (target?.screen.t !== 'Input') break;
        target.edits = event.eventCount;
        target.typed = event.text;
        send(target.screen.a, event.text);
        break;
      case 'topFocus':
        if (target?.screen.t === 'Input') focused = target;
        break;
      case 'topBlur':
        if (target === focused) focused = undefined;
        break;
      case 'topSubmitEditing':
        if (target?.screen.t === 'Input') send(target.screen.e, event.text);
        break;
    }
  });

  const redraw = () => draw(core.start());
  redraw();
  return redraw;
}
