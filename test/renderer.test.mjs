// How the renderer treats Fabric, with hand-written screens.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mount } from '../template/clever/renderer.ts';
import { fakeFabric } from '../template/clever/fabric.mjs';

const text = (s, k) => ({ t: 'Text', k, p: {}, s });
const view = (c, more = {}) => ({ t: 'View', p: {}, c, ...more });
const button = (label, a) => view([text(label)], { a, p: { accessibilityLabel: label } });

// `screens(sent)` returns the screen to show after the messages in `sent`
function start(screens) {
  const f = fakeFabric();
  const sent = [];
  const json = () => JSON.stringify(screens(sent));
  mount(f, 1, { start: json, dispatch: (m, t) => { sent.push([m, t]); return json(); } }, (c) => `native ${c}`);
  return { f, sent };
}

test('a tap sends the message of the button, from the text inside it too', () => {
  const { f, sent } = start(() => view([button('Go', [7, 1])]));
  f.tap(f.label('Go'));
  f.tap(f.label('Go').children[0]);
  assert.deepEqual(sent, [[[7, 1], ''], [[7, 1], '']]);
});

test('sliding off, scrolling, a cancel or a second finger is not a tap', () => {
  const { f, sent } = start(() => view([button('Go', [1])]));
  const go = f.label('Go');
  f.touch(go, 'topTouchStart'); f.touch(go, 'topTouchEnd', 300, 10);
  f.touch(go, 'topTouchStart'); f.emit(f.root, 'topScrollBeginDrag', {}); f.touch(go, 'topTouchEnd');
  f.touch(go, 'topTouchStart'); f.touch(go, 'topTouchCancel'); f.touch(go, 'topTouchEnd');
  f.touch(f.root, 'topTouchStart'); f.touch(go, 'topTouchEnd');
  f.touch(go, 'topTouchStart'); f.touch(go, 'topTouchEnd', 10, 10, 1);
  assert.deepEqual(sent, []);
  f.touch(go, 'topTouchEnd', 110, 10); // the first finger, just outside the edge
  assert.equal(sent.length, 1);
});

test('a screen reader can press a button', () => {
  const { f, sent } = start(() => view([button('Go', [1])]));
  assert.equal(f.label('Go').props.onAccessibilityTap, true);
  f.emit(f.label('Go'), 'topAccessibilityTap', {});
  assert.equal(sent.length, 1);
});

test('an unchanged screen is not committed, and unchanged views are kept', () => {
  const { f } = start((sent) => view([button('Go', [1]), text(sent.length > 1 ? 'b' : 'a'), text('still')]));
  const [go, , still] = f.root.children;
  f.tap(go);
  assert.equal(f.commits, 1);
  f.tap(go);
  assert.equal(f.commits, 2);
  assert.deepEqual(f.texts(), ['Go', 'b', 'still']);
  assert.equal(f.root.children[0], go);
  assert.equal(f.root.children[2], still);
});

test('a prop that goes away is reset', () => {
  const { f } = start((sent) => view([button('Go', [1]), { ...text('x'), p: sent.length ? {} : { color: 'red' } }]));
  assert.equal(f.root.children[1].props.color, 'native red');
  f.tap(f.label('Go'));
  assert.equal(f.root.children[1].props.color, null);
});

test('rows keep their views by key when one is removed or the order changes', () => {
  const orders = [[1, 2, 3], [1, 3], [3, 1]];
  const { f } = start((sent) => view([button('Go', [1]), ...orders[sent.length].map((k) => view([text(`row ${k}`)], { k }))]));
  const tags = () => f.root.children.slice(1).map((n) => n.tag);
  const [one, , three] = tags();
  f.tap(f.label('Go'));
  assert.deepEqual(tags(), [one, three]);
  f.tap(f.label('Go'));
  assert.deepEqual(tags(), [three, one]);
});

test('two rows with the same key are both drawn', () => {
  const { f } = start((sent) => view([button('Go', [1]), view([text(`a${sent.length}`)], { k: 5 }), view([text('b')], { k: 5 })]));
  f.tap(f.label('Go'));
  assert.deepEqual(f.texts(), ['Go', 'a1', 'b']);
});

test('an input keeps its view when something appears above it', () => {
  const input = { t: 'Input', p: {}, s: '', a: [1], e: [2] };
  const { f } = start((sent) => view(sent.length ? [text('new'), input] : [input]));
  const { tag } = f.root.children[0];
  f.type(f.root.children[0], '', 1);
  assert.equal(f.root.children[1].tag, tag);
});

test('typing: the field is only written to when the app wants something else', () => {
  let value = '';
  const { f, sent } = start(() => view([{ t: 'Input', p: {}, s: value, a: [1], e: [2] }]));
  const field = () => f.root.children[0];
  value = 'hi';
  f.type(field(), 'hi', 3);
  assert.deepEqual(sent, [[[1], 'hi']]);
  assert.equal(field().props.mostRecentEventCount, 3);
  assert.deepEqual(f.commands, []);
  f.type(field(), 'hi!', 4); // refused: the app still says "hi"
  assert.deepEqual(f.commands, [['setTextAndSelection', [4, 'hi', -1, -1]]]);
  f.emit(field(), 'topSubmitEditing', { text: 'hi' });
  assert.deepEqual(sent.at(-1), [[2], 'hi']);
});

test('a tap beside everything closes the keyboard; a button or the field itself does not', () => {
  const { f } = start(() => view([{ t: 'Input', p: {}, s: '', a: [1] }, { t: 'View', p: {}, a: [2], c: [text('Add')] }, text('Total')]));
  const [field, button, label] = f.root.children;
  const blurs = () => f.commands.filter(([name]) => name === 'blur').length;
  f.tap(label);
  assert.equal(blurs(), 0);
  f.emit(field, 'topFocus', {});
  f.tap(button); f.tap(field);
  assert.equal(blurs(), 0);
  f.tap(label);
  assert.equal(blurs(), 1);
  f.emit(field, 'topBlur', {});
  f.tap(label);
  assert.equal(blurs(), 1);
});

test('a scroll wraps its children in one content view, and an image gets its source', () => {
  const { f } = start(() => view([{ t: 'Scroll', p: { gap: 8 }, c: [text('a'), text('b')] }, { t: 'Image', p: {}, s: 'https://x/y.png' }]));
  const [scroll, image] = f.root.children;
  assert.deepEqual(scroll.children.map((n) => n.name), ['RCTScrollContentView']);
  assert.equal(scroll.children[0].props.gap, 8);
  assert.equal(scroll.children[0].children.length, 2);
  assert.deepEqual(image.props.source, [{ uri: 'https://x/y.png' }]);
});
