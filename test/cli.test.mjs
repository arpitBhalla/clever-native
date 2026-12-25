// Makes real projects with the CLI, builds them in the sandbox and runs their own tests. Needs Docker.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

const root = new URL('..', import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), 'clever-native-'));
after(() => rmSync(tmp, { recursive: true }));
// without the outer test runner's variables, or the inner one reports to it and hides failures
const { NODE_TEST_CONTEXT, ...env } = process.env;
const node = (cwd, ...args) => new Promise((done, fail) => {
  const p = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  for (const stream of [p.stdout, p.stderr]) stream.setEncoding('utf8').on('data', (d) => { out += d; });
  p.on('error', fail).on('close', (status) => done({ status, out }));
});
const cli = (cwd, ...args) => node(cwd, join(root, 'cli/clever-native.mjs'), ...args);
const create = async (name, ...args) => {
  const r = await cli(tmp, 'new', name, '--no-install', ...args);
  assert.equal(r.status, 0, r.out);
  return join(tmp, name);
};
const json = (dir, file) => JSON.parse(readFileSync(join(dir, file), 'utf8'));

describe('the command', { concurrency: 4 }, () => {
test('new names the project everywhere and leaves nothing built or missing', async () => {
  const dir = await create('my-app');
  assert.equal(json(dir, 'package.json').name, 'my-app');
  assert.match(json(dir, 'package.json').devDependencies['clever-native'], /^file:/);
  assert.equal(json(dir, 'app.json').expo.ios.bundleIdentifier, 'com.example.myapp');
  for (const f of ['.gitignore', 'AGENTS.md', 'CLAUDE.md', 'clever/ui.clvr', 'modules/clever-core/ios/CleverCore.podspec']) assert(existsSync(join(dir, f)), f);
  for (const f of ['gitignore', 'clever/generated', 'modules/clever-core/ios/app.c', 'node_modules']) assert(!existsSync(join(dir, f)), f);
});

test('new refuses a bad name, an unknown example and an existing folder', async () => {
  await create('taken');
  for (const args of [['Bad Name'], ['x', '--example', 'nope'], ['taken'], [], ['x', '--wat']]) {
    const r = await cli(tmp, 'new', ...args);
    assert.equal(r.status, 1, args.join(' '));
    assert(!r.out.includes('    at '), r.out);
  }
  assert(!existsSync(join(tmp, 'x')));
});

for (const example of [undefined, ...readdirSync(join(root, 'examples'))]) {
  test(`${example ?? 'the template'} builds and passes its tests`, async () => {
    const dir = await create(`app-${example ?? 'template'}`, ...(example ? ['--example', example] : []));
    const built = await cli(dir, 'build');
    assert.equal(built.status, 0, built.out);
    const tests = await node(dir, '--test', 'app.test.mjs');
    assert.equal(tests.status, 0, tests.out);
  });
}

test('a mistake stops the build and keeps the last proven app', async () => {
  const dir = await create('broken');
  assert.equal((await cli(dir, 'build')).status, 0);
  const good = readFileSync(join(dir, 'app.clvr'), 'utf8');
  const c = (d) => readFileSync(join(d, 'modules/clever-core/ios/app.c'), 'utf8');
  await Promise.all([
    ['if (count > 0) { count -% 1 } else { count }', 'count -% 1', /count = 0/],
    ['  proof by bv\n', '', /NOT PROVEN  count_stays_in_range/],
    ['// `text` is', 'law  extra_space(n: U32): more(n) >= n\n\n// `text` is', /NOT PROVEN  extra_space/],
    ['// `text` is', '/* x */ law after_a_comment(n: U32): more(n) >= n\n\n// `text` is', /NOT PROVEN  after_a_comment/],
    ['// `text` is', 'law\n  on_two_lines(n: U32): more(n) >= n\n\n// `text` is', /NOT PROVEN  on_two_lines|app\.clvr:\d+/],
    ['onPress = Msg.More', 'onPress = Msg.Mroe', /app\.clvr:\d+:\d+: .*Mroe/],
    [' alt = "Logo",', '', /missing argument.*`alt`/],
  ].map(async ([from, to, message], i) => {
    assert(good.includes(from), from);
    const copy = `${dir}-${i}`;
    cpSync(dir, copy, { recursive: true });
    writeFileSync(join(copy, 'app.clvr'), good.replace(from, to));
    const r = await cli(copy, 'build');
    assert.equal(r.status, 1, from);
    assert.match(r.out, message);
    assert.equal(c(copy), c(dir));
  }));
});

test('a law in a comment is not a law', async () => {
  const dir = await create('fine');
  const good = readFileSync(join(dir, 'app.clvr'), 'utf8');
  writeFileSync(join(dir, 'app.clvr'), `${good}\n/*\nlaw not_real(n: U32): more(n) >= n\n*/\n`);
  const r = await cli(dir, 'build');
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /proven  count_stays_in_range/);
});

test('dev compiles every save, keeps going after a mistake and says what is not proven', async () => {
  const dir = await create('live');
  assert.equal((await cli(dir, 'build')).status, 0);
  // stand in for Expo, which would open the simulator, and for the check that its port is free
  const fake = (path, script) => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, `#!/bin/sh\n${script}\n`);
    chmodSync(path, 0o755);
  };
  const bin = join(tmp, 'bin');
  fake(join(bin, 'lsof'), 'exit 1');
  fake(join(dir, 'node_modules/.bin/expo'), 'if [ "$1" = start ]; then exec sleep 100; fi');
  const p = spawn(process.execPath, [join(root, 'cli/clever-native.mjs'), 'dev'], { cwd: dir, detached: true, env: { ...env, PATH: `${bin}:${env.PATH}` } });
  let out = '';
  for (const stream of [p.stdout, p.stderr]) stream.setEncoding('utf8').on('data', (d) => { out += d; });
  const closed = new Promise((done) => { p.on('close', done); });
  const says = async (text) => {
    for (let i = 0; i < 600 && !out.includes(text); i++) await new Promise((r) => { setTimeout(r, 100); });
    assert(out.includes(text), `no "${text}" in:\n${out}`);
    out = '';
  };
  const good = readFileSync(join(dir, 'app.clvr'), 'utf8');
  const save = (text) => writeFileSync(join(dir, 'app.clvr'), text);
  const read = (file) => readFileSync(join(dir, 'clever/generated', file), 'utf8');
  const proven = read('app.mjs');
  try {
    await says('All rules hold.');
    const first = read('dev.mjs');
    assert(!/import\.meta|await import/.test(first));
    save(good.replace('Nothing here yet', 'All done'));
    await says('Updated in');
    const second = read('dev.mjs');
    assert.notEqual(second, first);
    save(good.replace('Msg.More', 'Msg.Mroe'));
    await says('keeps the last version');
    assert.equal(read('dev.mjs'), second);
    save(good.replace('if (count > 0) { count -% 1 } else { count }', 'count -% 1'));
    await says('NOT PROVEN');
    assert.equal(read('app.mjs'), proven, 'dev must not touch what build made');
  } finally {
    p.kill('SIGTERM'); // only the command itself: it has to stop its server
  }
  await closed;
  assert.throws(() => process.kill(-p.pid, 0), 'something was left running');
});

test('build outside a project says so', async () => {
  const r = await cli(tmp, 'build');
  assert.equal(r.status, 1);
  assert.match(r.out, /no app\.clvr here/);
});
});
