// The same work in JavaScript, timed the same way as bench.c.
const SAMPLES = 31;
let sink = 0;
const now = () => Number(process.hrtime.bigint());

const concat = (rows, tick) => {
  let o = '[';
  for (let i = 0; i < rows; i++) o += `${i ? ',' : ''}{"type":"text","text":"Item ${i}, tick ${tick}"}`;
  return Buffer.from(o + ']');
};
const stringify = (rows, tick) =>
  Buffer.from(JSON.stringify(Array.from({ length: rows }, (_, i) => ({ type: 'text', text: `Item ${i}, tick ${tick}` }))));

const draw = (make, rows) => (n) => { for (let i = 0; i < n; i++) { const b = make(rows, i); sink += b[b.length - 1]; } };

function run(name, f) {
  let n = 1;
  for (;;) { const t = now(); f(n); if (now() - t > 2e7) break; n *= 2; }
  const s = Array.from({ length: SAMPLES }, () => { const t = now(); f(n); return (now() - t) / n; }).sort((a, b) => a - b);
  console.log(`${name}\t${s[SAMPLES >> 1].toFixed(1)}\t${s[Math.floor(SAMPLES * 0.9)].toFixed(1)}`);
}

if (process.argv[2]) process.stdout.write((process.argv[3] === 'stringify' ? stringify : concat)(+process.argv[2], 7));
else {
  for (const rows of [100, 1000, 10000]) {
    run(`screen ${rows}`, draw(concat, rows));
    run(`screen ${rows} (JSON.stringify)`, draw(stringify, rows));
  }
}
