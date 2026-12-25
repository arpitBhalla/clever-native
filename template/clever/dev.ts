import type { Core } from './renderer';

/** What app.clvr exports, compiled to JavaScript. The state is bytes (see main.clvr). */
export type Api = {
  cleverStart(): Uint8Array;
  cleverDispatch(state: Uint8Array, message: Uint8Array, text: Uint8Array): Uint8Array;
  cleverRender(state: Uint8Array): Uint8Array;
};

const none = new Uint8Array();
const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);

/** The app as JavaScript, for `clever-native dev`. `swap` takes a new version and keeps the state. */
export function devCore(api: Api): Core & { swap(next: Api): void } {
  let state = api.cleverStart();
  const screen = () => new TextDecoder().decode(api.cleverRender(state));
  return {
    start: screen,
    dispatch(message, text) {
      state = api.cleverDispatch(state, Uint8Array.from(message), new TextEncoder().encode(text));
      return screen();
    },
    swap(next) {
      api = next;
      // An empty message changes nothing, so a state the new version understands comes back as it was.
      // shortcut: two fields of the same type that trade places look the same; press r in the terminal to start over.
      try {
        if (!equal(api.cleverDispatch(state, none, none), state)) state = api.cleverStart();
        screen();
      } catch {
        state = api.cleverStart();
      }
    },
  };
}
