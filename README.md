<p align="center">
  <img src="docs/banner.svg" width="100%" alt="CleverNative: phone apps where the rules that matter are proven.">
</p>

<p align="center">
  <img alt="Status: experimental" src="https://img.shields.io/badge/status-experimental-f59e0b?style=flat-square">
  <img alt="Platform: iOS simulator" src="https://img.shields.io/badge/platform-iOS%20simulator-111827?style=flat-square&logo=apple">
  <img alt="CleverLang 0.4.2" src="https://img.shields.io/badge/CleverLang-0.4.2-2f6f5e?style=flat-square">
  <img alt="React Native 0.88" src="https://img.shields.io/badge/React%20Native-0.88-0a7ea4?style=flat-square&logo=react&logoColor=white">
  <a href="LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-3ddc97?style=flat-square"></a>
</p>

<p align="center">
  <a href="#-quick-start">Quick start</a> ·
  <a href="#-writing-an-app">Writing an app</a> ·
  <a href="#-what-proven-means">What "proven" means</a> ·
  <a href="#-how-it-works">How it works</a> ·
  <a href="examples/bill-splitter">Example</a>
</p>

You, or your AI, write one file in [CleverLang](https://cleverlang.org). The compiler proves your rules **for every possible input**, and the app draws real native views through React Native.

> [!WARNING]
> Early and experimental. iOS simulator only so far, and CleverLang itself is a beta. Don't ship this yet.

## 🧮 It catches the mistake you'd miss

The obvious way to split a bill:

```kotlin
fun share_of(total: U32, people: U32): U32 = total / people
```

And the rule it has to follow:

```kotlin
law shares_cover_the_total(total: U32, people: U32):
  people == 0 || total > 130000 || people > 100 || share_of(total, people) *% people >= total
  proof by bv
```

The build refuses it, and says why:

```
FAIL law shares_cover_the_total: claim is false
  total = 1
  people = 2

Not built. The app keeps its last proven version.
```

**Split ₹1 between two people and each pays ₹0.** Round up instead, and the rule is proven for every bill up to the limit, not for a few examples. A second rule makes sure nobody is overcharged. The whole app is in [examples/bill-splitter](examples/bill-splitter).

## ⚡ Save, and the phone follows

<p align="center">
  <img src="docs/hot-reload.gif" width="280" alt="The bill splitter on an iPhone simulator. With each save its title, colours, buttons and total change, while the bill and the names stay.">
</p>

<p align="center"><em>Five saves, recorded on the simulator. The bill and the names stay where they were.</em></p>

## 🚀 Quick start

You need a Mac with Xcode and CocoaPods, Node 22.18 or newer, and Docker. CleverNative isn't on npm yet, so clone this repository first:

```sh
git clone https://github.com/arpitBhalla/clever-native.git
node clever-native/cli/clever-native.mjs new my-app
cd my-app
npx clever-native dev
```

Open `my-app` in your AI tool and say what you want, rules included: *"a bill splitter where nobody overpays"*. [AGENTS.md](template/AGENTS.md) teaches it the rest. Or edit `app.clvr` yourself; the phone updates when you save.

| Command | |
| --- | --- |
| `clever-native new NAME` | Makes a project. Add `--example bill-splitter` to start from that app |
| `clever-native dev` | Opens the app on the simulator and updates it on every save, keeping its state |
| `clever-native build` | Checks, proves and compiles the app. If a rule fails, the last proven version stays |
| `clever-native run` | Builds, then opens the finished app on the simulator |
| `npm test` | Taps and types through the app, without a phone |

> [!NOTE]
> `dev` shows a change right away and proves it in the background, so what you see there may not be proven yet. `build` and `run` never let an unproven rule through.

Proofs usually take seconds; a hard or broken rule can take a minute or two.

The first build installs CleverLang 0.4.2 in a Docker container that shares no folders with your Mac and goes offline after the install. The generated C, Expo and the npm packages run on your Mac.

## 📝 Writing an app

An app is what it remembers (`State`), what can happen (`Msg`), how one changes the other (`update`), and how it looks (`view`):

```kotlin
fun Ui.view(&mut this, s: &State) {
  row(gap = 8, pad = 16) {
    input(s.draft, label = "Add an item", onChange = Msg.Type, onSubmit = Msg.Add, grow = true)
    button("Add", onPress = Msg.Add)
  }
  scroll(gap = 8, pad = 16) {
    val items = s.items.share()
    for (item in items) {
      row(key = item.id, gap = 12) {
        text(item.name, size = 18, grow = true)
        button("+", onPress = Msg.More(item.id), label = "More ${item.name}")
      }
    }
  }
}
```

The components are `column`, `row`, `scroll`, `text`, `button`, `input`, `number` and `image`. A misspelled message, an unknown argument or an image without `alt` doesn't compile.

There is one way to do each thing, which suits an AI. In our one trial so far, a model that had only the guide wrote the first version of the bill splitter in 7 builds.

## 🔒 What "proven" means

| | |
| --- | --- |
| ✅ **Proven** | The laws in your `app.clvr`, by CleverLang's own checker |
| 🧪 **Tested, not proven** | Reading typed numbers, and turning state and messages into bytes and back |
| ⚠️ **Neither** | The C compiler, the Swift bridge, the renderer and React Native |

> [!IMPORTANT]
> Only the rules you wrote are proven. A law that says "never too little" accepts far too much. Read the rules, above all if an AI wrote them.

The prover handles unsigned numbers and `Bool`. It didn't decide the one law about signed numbers we tried.

## 🔧 How it works

```mermaid
flowchart LR
  tap([👆 Tap]) --> fabric[Fabric] --> renderer[Renderer]
  renderer -- message --> clever["CleverLang, as C<br/>update, then view"]
  clever -- "screen as JSON" --> renderer
  renderer -- "only what changed" --> views([📱 Native views])
```

1. You tap. React Native's Fabric reports it to a small renderer, which finds the button's message.
2. CleverLang, compiled to C, runs `update` and then `view`, and returns the new screen as JSON.
3. The renderer compares it with the last screen and gives Fabric only what changed.

React never renders. In `dev`, CleverLang runs as JavaScript instead of C, which is what makes updates quick. Fabric's interface is internal to React Native, so an update there can break the renderer.

## 🚧 What's missing

- [ ] Android
- [ ] Real devices (not tried yet)
- [ ] Navigation and animation
- [ ] Long lists that draw only what is visible
- [ ] Updating the framework inside an existing project

## 📊 Benchmarks

<details>
<summary>Building a 1,000-row screen takes 8.2 µs. What that does and doesn't mean</summary>

Building a screen as JSON text, which is **one step of drawing it**. This does not show that apps are faster than React Native; that hasn't been measured.

| | CleverLang | JavaScript, string building | JavaScript, `JSON.stringify` |
| --- | --- | --- | --- |
| Build a 100-row screen | **0.80 µs** | 3.8 µs | 13.5 µs |
| Build a 1,000-row screen | **8.2 µs** | 39 µs | 128 µs |
| Build a 10,000-row screen | **76 µs** | 459 µs | 1,271 µs |

Median of 31 samples on an Apple M4 Pro, with clang 21 `-O2` and Node 22.23.2. That is a Mac, not a phone, and Node, not React Native's Hermes engine. `./bench/run.sh` repeats it, after checking that all versions produce the same bytes.

</details>

## 🧰 Working on CleverNative

<details>
<summary>Tests and layout</summary>

`npm test` checks the renderer, then makes, builds and tests a project from the template and from every example. It needs Docker. It doesn't cover the Swift bridge or how the native views look.

| | |
| --- | --- |
| `cli/` | The command, and the script that sets up the container |
| `template/` | What `new` copies: the app, the components and renderer (`clever/`), the bridge to iOS (`modules/`) |
| `examples/` | More apps, each with its tests |
| `test/`, `bench/` | Tests and benchmarks |

</details>

## Licence

[MIT](LICENSE). The template's app settings and icons come from Expo's, also [MIT](cli/TEMPLATE-LICENSE). CleverNative is independent, and not affiliated with CleverLang, Expo or Meta.
