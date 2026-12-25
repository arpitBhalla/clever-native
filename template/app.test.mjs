// The shopping list itself: app.clvr compiled to JavaScript, drawn by the real renderer.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mount } from './clever/renderer.ts';
import { fakeFabric } from './clever/fabric.mjs';
import { instantiate } from './clever/generated/app.mjs';

function open() {
  const { api } = instantiate();
  const f = fakeFabric();
  let state = api.cleverStart();
  const screen = () => new TextDecoder().decode(api.cleverRender(state));
  mount(f, 1, {
    start: screen,
    dispatch(message, text) {
      state = api.cleverDispatch(state, Uint8Array.from(message), new TextEncoder().encode(text));
      return screen();
    },
  }, (c) => c);
  let edits = 0;
  const field = () => f.label('Add an item');
  const type = (text) => f.type(field(), text, ++edits);
  return { f, api, field, type, add: (text) => { type(text); f.tap(f.label('Add')); }, state: () => state };
}

test('it starts empty', () => {
  const { f } = open();
  assert(f.texts().includes('Nothing here yet'));
  assert(f.label('Logo'));
});

test('adding clears the field; an empty name adds nothing; return adds too', () => {
  const { f, field, type, add } = open();
  add('Milk');
  assert(f.texts().includes('Milk'));
  assert.equal(field().props.text, '');
  assert.equal(f.commands.at(-1)[1][1], '');
  f.tap(f.label('Add'));
  assert.equal(f.texts().filter((t) => t === '1').length, 1);
  type('Eggs');
  f.emit(field(), 'topSubmitEditing', { text: 'Eggs' });
  assert(f.texts().includes('Eggs'));
});

test('a count stops at 99, and at zero its item leaves', () => {
  const { f, add } = open();
  add('Milk'); add('Eggs');
  for (let i = 0; i < 120; i++) f.tap(f.label('More Milk'));
  assert(f.texts().includes('99') && !f.texts().includes('100'));
  f.tap(f.label('Less Eggs'));
  assert(!f.texts().includes('Eggs') && f.texts().includes('Milk'));
});

test('typed text can hold anything', () => {
  for (const name of ['say "hi" \\ \n\t', '</script>', 'दूध 🥛', '\u0001', '${s.draft}']) {
    const { f, add } = open();
    add(name);
    assert(f.texts().includes(name), JSON.stringify(name));
  }
});

test('broken bytes from outside change nothing and never crash', () => {
  const { api, add, state } = open();
  add('Milk');
  const none = new Uint8Array();
  const before = Buffer.from(state());
  for (const m of [none, Uint8Array.of(200), Uint8Array.of(2), Uint8Array.of(2, 1)]) assert.deepEqual(Buffer.from(api.cleverDispatch(state(), m, none)), before);
  assert.deepEqual(Buffer.from(api.cleverDispatch(state(), Uint8Array.of(0), Uint8Array.of(0xff))), before);
  assert.deepEqual(Buffer.from(api.cleverRender(Uint8Array.of(1, 2, 3))), Buffer.from(api.cleverRender(api.cleverStart())));
});
