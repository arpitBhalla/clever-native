# Writing a CleverNative app

The app is one file: `app.clvr`, in CleverLang. Read it first; it is a complete example. Change only that file to change the app, and `app.test.mjs` to test it. `clever/` and `modules/` are the framework: leave them alone.

After every edit:

```sh
npm run build     # types, proofs, then C; fix the first error it prints and run it again
npm test          # behaviour, without a phone; uses the last build
```

`npm run dev` opens the app on the iOS simulator and updates it on every save. It keeps running, and shows changes before they are proven: only `npm run build` tells you the rules hold. `npm run ios` opens the finished app. Both need a Mac with Xcode.

Never weaken or delete a `law` to make the build pass. If a law is wrong, say so and ask.

## The four parts

1. `data State(...)`: everything the app remembers.
2. `enum Msg { ... }`: everything that can happen. A message can carry values: `Remove(val id: U32)`.
3. `fun update(s: State, m: Msg, text: String): State`: the only place state changes. `text` is what was typed, for an input's messages, and empty for a tap.
4. `fun Ui.view(&mut this, s: &State)`: the whole screen for a state, top to bottom. It only reads. Split a long one into more functions like it: `fun Ui.header(&mut this, s: &State) { ... }`, called as `header(s)`.

`State`, `Msg` and every `data` inside them need `@derive(Codec<Scale>)` on the line above.

## Components

Always name the arguments after the first, and keep them in the order shown here. Sizes are points (`16`), colors are `0xRRGGBB`; name one you use often with `const Grey: U32 = 0x666666`.

| | |
| --- | --- |
| `column(key, gap, pad, grow, align, bg, round) { ... }` | Top to bottom. All arguments are optional |
| `row(key, gap, pad, grow, align, bg, round) { ... }` | Left to right. All arguments are optional |
| `scroll(gap, pad) { ... }` | Fills the space left and scrolls. Fixed parts can go above and below it |
| `text(value, size, color, bold, grow)` | Only `value` is required |
| `button(title, onPress, label, color, bg)` | `onPress` is a `Msg`. Give a `label` if the title is a symbol, or if several buttons share it. `label`, `color` and `bg` are optional |
| `input(value, label, onChange, onSubmit, grow)` | One line. `value` comes from the state, and `onChange` must store `text` there |
| `number(value, label, onChange, grow)` | A whole number (`U32`) on the number keyboard. `onChange` must store `toNumber(text)`, within your limits. Prefer it to buttons for amounts |
| `image(url, alt, width, height, round)` | `alt` is required |

`align` is `Align.Start`, `Center`, `End` or `Stretch`. `grow = true` takes the free space. In a loop, give each row `key = item.id`, a number above 0 that never changes for that item.

There is nothing else. Don't invent components or arguments; if the design needs one, say so.

## Rules get a law

Put arithmetic that matters in a small function over unsigned numbers, with a law under it:

```
fun less(count: U32): U32 = if (count > 0) { count -% 1 } else { count }

law less_never_grows(count: U32):
  less(count) <= count
  proof by bv
```

`proof by bv` decides laws about `U8` to `U128` and `Bool`. It did not decide one about signed numbers. Write a condition as `!condition || claim`. Count money in the smallest unit.

Derive only `Codec<Scale>`. `@derive(Eq)` and `@derive(Ord)` add laws that need Lean, which the sandbox doesn't have, so the build fails.

Say both sides. `share * people >= total` alone also accepts a share a million times too big; add how far above it may be. Ask of each law: which wrong function would still pass?

If the solver times out, it is usually multiplying or dividing by a variable. Use `U32` instead of `U64` and put small limits in the condition (`people > 100 || ...`). Then make `update` keep to those limits, and tell the user about any limit they didn't ask for.

## CleverLang, where it surprises

- Write plain numbers. Only a variable that starts from one needs its type: `var total = 0u32`. Lengths and indexes are `U64`. Convert up with `.toU64()`, and down with `.checkedU32()`, which stops the app if the value doesn't fit; there is no `as`.
- `+ - *` stop the app on overflow. `+% -% *%` wrap around, so guard them.
- One statement per line.
- Text with values: `"Count ${n}"`. Is it empty: `s.name.utf8.len == 0`.
- Reading an item or text out of something needs a share: `val item = s.items[i].share()`.
- Changing state: `var next = s`, then `next.count = ...`, and `next` as the last line.
- Compute a value before pushing it: `val item = Item(next.nextId, ...)`, then `next.items.push(item)`.
- `when (m)` must cover every message: `Msg.Add -> { ... }`, or `is Msg.Remove -> { ... m.id ... }` if it carries values.
- Loop over a list by naming it first: `val items = s.items.share()`, then `for (item in items) { ... }`. With positions: `for (i in 0 until s.items.len) { ... }`.
- To drop items, build a new `Buf<Item>()` with the ones to keep.
- Borrows are written in types (`&State`), never at a call.
