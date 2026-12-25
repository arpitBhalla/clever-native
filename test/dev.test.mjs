import assert from 'node:assert/strict';
import { test } from 'node:test';
import { devCore } from '../template/clever/dev.ts';

const bytes = (text) => new TextEncoder().encode(text);
// An app whose state is a line of text. `understands` stands in for decoding it.
const app = (name, understands = () => true) => ({
  cleverStart: () => bytes('new'),
  cleverDispatch: (state, message, text) => (!understands(new TextDecoder().decode(state)) ? bytes('new') : message.length ? text : state),
  cleverRender: (state) => bytes(`${name}: ${new TextDecoder().decode(state)}`),
});

test('a new version keeps the state it understands', () => {
  const core = devCore(app('one'));
  assert.equal(core.start(), 'one: new');
  core.dispatch([1], 'milk');
  core.swap(app('two'));
  assert.equal(core.start(), 'two: milk');
});

test('a new version starts over from a state it does not understand, or crashes on', () => {
  for (const next of [app('two', (s) => s === 'new'), { ...app('two'), cleverRender: (s) => { if (s.length > 3) throw new Error('trap'); return bytes('two: new'); } }]) {
    const core = devCore(app('one'));
    core.dispatch([1], 'milk');
    core.swap(next);
    assert.equal(core.start(), 'two: new');
  }
});
