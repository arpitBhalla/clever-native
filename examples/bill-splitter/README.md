# Bill splitter

<img src="screenshot.png" width="280" alt="Split the bill: a ₹2450 bill with a 10% tip, shared by Asha, Ravi and Meera. Each pays ₹899.">

The first version was written by an AI that had only [AGENTS.md](../../template/AGENTS.md) to learn from, in 7 builds. Its rules said nobody pays too little, but not that nobody pays too much. We tightened those afterwards, and replaced its +1 and +10 buttons with a number field. The screenshot starts with sample data; the app starts empty.

Proven for bills up to ₹100,000, tips up to 30% and up to 100 people:

- the tip is exact, rounded up to the rupee;
- the shares always cover the total;
- together they are less than one rupee per person above it.

```sh
clever-native new my-splitter --example bill-splitter
cd my-splitter && npx clever-native dev
```
