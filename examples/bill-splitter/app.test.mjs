// The bill splitter itself: app.clvr compiled to JavaScript, drawn by the real renderer.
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
  const field = () => f.label('Name');
  const type = (text) => f.type(field(), text, ++edits);
  const tap = (label, times = 1) => { for (let i = 0; i < times; i++) f.tap(f.label(label)); };
  const bill = (text) => f.type(f.label('Bill in rupees'), text, ++edits);
  const has = (text) => f.texts().includes(text);
  return { f, api, field, type, tap, bill, has, add: (text) => { type(text); tap('Add person'); }, state: () => state };
}

test('with no people there is a hint instead of a share', () => {
  const { f, has } = open();
  assert(has('Add a person to split the bill'));
  assert(has('Tip 0%') && has('Total with tip ₹0'));
  assert(!f.texts().some((t) => t.startsWith('Each pays')));
});

test('adding clears the field; an empty name adds nothing; return adds too', () => {
  const { f, field, type, tap, add, has } = open();
  add('Asha');
  assert(has('Asha'));
  assert.equal(field().props.text, '');
  tap('Add person');
  assert.equal(f.texts().filter((t) => t === 'Remove').length, 1);
  type('Ben');
  f.emit(field(), 'topSubmitEditing', { text: 'Ben' });
  assert(has('Ben'));
});

test('remove takes out that person only, and the hint returns', () => {
  const { tap, add, has } = open();
  add('Asha'); add('Ben');
  tap('Remove Asha');
  assert(!has('Asha') && has('Ben'));
  tap('Remove Ben');
  assert(has('Add a person to split the bill'));
});

test('the bill is the whole rupees typed or pasted, up to 100000', () => {
  const { f, bill, has } = open();
  assert.equal(f.label('Bill in rupees').props.keyboardType, 'number-pad');
  for (const [typed, shown] of [
    ['2450', '2450'], ['100000', '100000'], ['100001', '100000'], ['99999999999999999999999', '100000'], ['4294967296', '100000'],
    ['₹2,450.75', '2450'], ['24.50', '24'], ['12 000', '12000'], ['007', '7'], ['12abc34', '12'], ['abc', ''], ['0', ''], ['', ''],
  ]) {
    bill(typed);
    assert.equal(f.label('Bill in rupees').props.text, shown, typed);
    assert(has(`Total with tip ₹${shown || 0}`), typed);
  }
});

test('the tip moves in fives between 0 and 30', () => {
  const { tap, has } = open();
  tap('Less tip');
  assert(has('Tip 0%'));
  tap('More tip');
  assert(has('Tip 5%'));
  tap('More tip', 10);
  assert(has('Tip 30%'));
  tap('Less tip');
  assert(has('Tip 25%'));
});

test('tip and shares round up', () => {
  const { tap, bill, add, has } = open();
  add('Asha'); add('Ben'); add('Chen');
  bill('100');
  assert(has('Each pays ₹34'));
  bill('101'); tap('More tip'); // 5% of 101 is 5.05
  assert(has('Tip amount ₹6') && has('Total with tip ₹107') && has('Each pays ₹36'));
  tap('Remove Chen'); bill('100'); // 100 + 5
  assert(has('Each pays ₹53'));
});

test('the list stops at 100 people', () => {
  const { f, add, has } = open();
  for (let i = 0; i <= 100; i++) add(`P${i}`);
  assert(has('P99') && !has('P100'));
  assert.equal(f.texts().filter((t) => t === 'Remove').length, 100);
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
  add('Asha');
  const none = new Uint8Array();
  const before = Buffer.from(state());
  for (const m of [none, Uint8Array.of(200), Uint8Array.of(2), Uint8Array.of(2, 1)]) assert.deepEqual(Buffer.from(api.cleverDispatch(state(), m, none)), before);
  assert.deepEqual(Buffer.from(api.cleverDispatch(state(), Uint8Array.of(0), Uint8Array.of(0xff))), before);
  assert.deepEqual(Buffer.from(api.cleverRender(Uint8Array.of(1, 2, 3))), Buffer.from(api.cleverRender(api.cleverStart())));
});
