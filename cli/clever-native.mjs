#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, watch, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { version, private: unpublished } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const examples = readdirSync(join(root, 'examples'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);

const HELP = `clever-native ${version}

  clever-native new NAME [--example ${examples.join('|')}] [--no-install]
  clever-native build          check, prove and compile app.clvr
  clever-native dev [...]      open the app on the iOS simulator and update it on every save;
                               rules are proven in the background
  clever-native run [...]      build, then open the finished app on the iOS simulator
                               (for both, extra arguments go to \`expo run:ios\`, such as --device "iPhone 17 Pro")
`;

class Stop extends Error {}

function sh(command, args, options = {}) {
  const r = spawnSync(command, args, { maxBuffer: 1 << 28, ...options });
  if (r.error?.code === 'ENOENT') throw new Stop(`${command} is not installed, or not on your PATH.`);
  if (r.error) throw r.error;
  return r;
}

function create(args) {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true, options: { example: { type: 'string' }, 'no-install': { type: 'boolean' } },
  });
  const [path] = positionals;
  if (!path || positionals.length > 1) throw new Stop(HELP);
  const dir = resolve(path);
  const name = basename(dir);
  if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Stop(`"${name}" won't work as a name: use lowercase letters, digits and dashes, starting with a letter.`);
  if (existsSync(dir)) throw new Stop(`${dir} already exists.`);
  if (values.example && !examples.includes(values.example)) throw new Stop(`There is no example "${values.example}". Examples: ${examples.join(', ')}`);

  // shortcut: the framework is copied into the project, so a new version doesn't update old projects.
  const skip = /^(node_modules|ios|\.expo|clever\/generated|modules\/clever-core\/ios\/app\.[ch])(\/|$)/;
  const template = join(root, 'template');
  cpSync(template, dir, { recursive: true, filter: (from) => !skip.test(from.slice(template.length + 1)) });
  renameSync(join(dir, 'gitignore'), join(dir, '.gitignore')); // npm leaves .gitignore out of packages
  if (values.example) for (const f of ['app.clvr', 'app.test.mjs']) cpSync(join(root, 'examples', values.example, f), join(dir, f));

  const edit = (file, change) => {
    const json = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    change(json);
    writeFileSync(join(dir, file), JSON.stringify(json, null, 2) + '\n');
  };
  edit('package.json', (p) => {
    p.name = name;
    // Until this package is on npm its name there could be anyone's, so point at this copy.
    p.devDependencies['clever-native'] = unpublished || !root.includes('node_modules') ? `file:${root}` : version;
  });
  edit('app.json', ({ expo }) => {
    Object.assign(expo, { name, slug: name });
    expo.ios.bundleIdentifier = `com.example.${name.replaceAll('-', '')}`;
  });

  if (!values['no-install'] && sh('npm', ['install', '--no-fund', '--no-audit'], { cwd: dir, stdio: 'inherit' }).status !== 0)
    throw new Stop(`The project is in ${dir}, but \`npm install\` failed. Run it again there.`);
  console.log(`\nCreated ${name}. Next:\n\n  cd ${path}\n  npx clever-native dev\n\nThe app is app.clvr. AGENTS.md teaches an AI to write it.`);
}

function sandbox() {
  if (sh('docker', ['info'], { stdio: 'ignore' }).status !== 0) throw new Stop('Docker is not running. Start it and try again.');
  if (sh('docker', ['container', 'inspect', 'clever-sandbox'], { stdio: 'ignore' }).status !== 0) {
    console.log('Installing CleverLang in a container. This happens once.');
    if (sh('sh', [join(root, 'cli/setup-sandbox.sh')], { stdio: 'inherit' }).status !== 0) throw new Stop('The sandbox could not be set up.');
  }
  sh('docker', ['start', 'clever-sandbox'], { stdio: 'ignore' });
}

const PROVE = `
PATH=$HOME/.clever/bin:$PATH
clever check src/main.clvr
quiet() { grep -vE 'Codec<|law (Eq|Ord)\\.|(Eq|Ord)\\.[a-z]+<' || true; }
clever prove src/app.clvr -o proofs.json > prove.txt 2>&1 || { { cat prove.txt; clever laws src/app.clvr --cex 2>&1; } | quiet; exit 1; }
clever test src/app.clvr --n 200 > test.txt 2>&1 || { quiet < test.txt; exit 1; }
`;
const COMPILE = `
PATH=$HOME/.clever/bin:$PATH
clever c src/main.clvr -o app.c
clever header src/main.clvr -o app.h
clever js src/main.clvr -o app.mjs
`;

// `clever prove` succeeds even when a law is unproven, so read the status of each one from its
// report. The laws @derive(Codec<Scale>) generates can't be proven without Lean; they are tested.
function checkProofs(report) {
  const { laws } = JSON.parse(report);
  if (!Array.isArray(laws)) throw new Stop('The proof report has no list of laws.');
  const own = laws.filter(({ name }) => !/^Codec<Scale>\.(roundtrip|canonical)</.test(name));
  const proven = ({ status }) => /^proven\b/.test(status); // "proven (clever kernel)"
  for (const law of own) console.log(`${proven(law) ? 'proven' : 'NOT PROVEN'}  ${law.name}`);
  if (!own.length) console.log('No laws in app.clvr, so nothing about it is proven.');
  return own.every(proven);
}
const NOT_BUILT = '\nNot built. The app keeps its last proven version.';

const inSandbox = (script) => ['exec', '-i', '-u', 'dev', 'clever-sandbox', 'sh', '-ec', script];
const inside = (script, options) => sh('docker', inSandbox(script), options);
const readable = (r) => `${r.stdout}${r.stderr}`.replaceAll('src/app.clvr', 'app.clvr');

function workspace() {
  const work = inside('mktemp -d /home/dev/w/build.XXXXXX').stdout.toString().trim();
  if (!work) throw new Stop('The sandbox did not answer. Try `docker rm -f clever-sandbox` and build again.');
  return work;
}

function upload(work) {
  const files = { 'app.clvr': 'src/app.clvr', 'clever/ui.clvr': 'src/ui.clvr', 'clever/main.clvr': 'src/main.clvr', 'clever/clever.toml': 'clever.toml' };
  for (const [from, to] of Object.entries(files))
    if (inside(`mkdir -p ${work}/src; cat > ${work}/${to}`, { input: readFileSync(from) }).status !== 0) throw new Stop(`Could not copy ${from} into the sandbox.`);
}

function download(work, files) {
  const made = Object.entries(files).map(([to, from]) => [to, inside(`cat ${work}/${from}`)]);
  if (made.some(([, out]) => out.status !== 0 || !out.stdout.length)) throw new Stop('The compiler left a file out. Nothing was changed.');
  for (const [to, out] of made) {
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, out.stdout);
  }
}

function needProject() {
  if (!existsSync('app.clvr')) throw new Stop('There is no app.clvr here. Run this in a CleverNative project.');
}

function build() {
  needProject();
  sandbox();
  const work = workspace();
  try {
    upload(work);
    const step = (script) => {
      const r = inside(`cd ${work}; ${script}`);
      process.stdout.write(readable(r));
      if (r.status !== 0) throw new Stop(NOT_BUILT);
    };
    step(PROVE);
    if (!checkProofs(inside(`cat ${work}/proofs.json`).stdout.toString())) throw new Stop(NOT_BUILT);
    step(COMPILE);
    download(work, { 'modules/clever-core/ios/app.c': 'app.c', 'modules/clever-core/ios/app.h': 'app.h', 'clever/generated/app.mjs': 'app.mjs' });
  } finally {
    inside(`rm -rf ${work}`);
  }
  console.log('Built.');
}

function needPhone() {
  needProject();
  if (process.platform !== 'darwin') throw new Stop('This needs a Mac with Xcode. Android is not supported yet.');
  if (!existsSync('node_modules')) throw new Stop('Run `npm install` first.');
  return { ...process.env, LANG: /utf-?8/i.test(process.env.LANG ?? '') ? process.env.LANG : 'en_US.UTF-8' }; // CocoaPods needs UTF-8
}

// The phone runs app.clvr as JavaScript here, which takes a moment to compile, and Metro swaps it
// in. It is shown before it is proven; only `build` and `run` make the app that has to be.
async function dev(args) {
  const env = needPhone();
  if (sh('lsof', ['-ti', 'tcp:8081', '-sTCP:LISTEN']).status === 0) throw new Stop('Port 8081 is taken, perhaps by another `dev`. Stop that first.');
  if (!existsSync('modules/clever-core/ios/app.c')) build(); // Xcode compiles it, even if it isn't used here
  sandbox();
  const [quick, proofs] = [workspace(), workspace()];

  const show = () => {
    upload(quick);
    // The end of the file is for running it from a terminal, in words Metro can't read.
    const r = inside(`cd ${quick}; PATH=$HOME/.clever/bin:$PATH; clever check src/main.clvr >&2; clever js src/main.clvr -o app.mjs >&2
      sed -i 's/import\\.meta/({})/g; s/await import(clvWorkerThreads)/undefined/' app.mjs`);
    if (r.status !== 0) {
      console.log(`${readable(r)}\nThe phone keeps the last version that compiled.`);
      return false;
    }
    download(quick, { 'clever/generated/dev.mjs': 'app.mjs' });
    return true;
  };

  let proving = false;
  let changed = false;
  const prove = async () => {
    changed = true;
    if (proving) return;
    proving = true;
    while (changed) {
      changed = false;
      upload(proofs);
      const r = await new Promise((done, fail) => {
        const p = spawn('docker', inSandbox(`cd ${proofs}; ${PROVE}`), { stdio: ['ignore', 'pipe', 'pipe'] });
        const out = { stdout: '', stderr: '' };
        for (const name of ['stdout', 'stderr']) p[name].setEncoding('utf8').on('data', (d) => { out[name] += d; });
        p.on('error', fail).on('close', (status) => done({ ...out, status }));
      });
      if (changed) continue; // about an older version
      if (r.status !== 0) console.log(readable(r));
      const ok = r.status === 0 && checkProofs(inside(`cat ${proofs}/proofs.json`).stdout.toString());
      console.log(ok ? 'All rules hold.' : 'NOT PROVEN: the phone shows this version, but `clever-native run` will refuse it.');
    }
    proving = false;
  };

  const attempt = (work) => { try { return work(); } catch (e) { console.error(e.message); } };
  let watcher;
  let status;
  try {
    if (!show()) throw new Stop('Fix that and start again.');
    let last = readFileSync('app.clvr', 'utf8');
    let timer;
    // the folder, because many editors save by replacing the file
    watcher = watch('.', (_, file) => {
      if (file !== 'app.clvr') return;
      clearTimeout(timer);
      timer = setTimeout(() => attempt(() => {
        const now = existsSync('app.clvr') ? readFileSync('app.clvr', 'utf8') : '';
        if (!now || now === last) return;
        last = now;
        const start = Date.now();
        if (!show()) return;
        console.log(`Updated in ${Date.now() - start} ms. Proving...`);
        prove().catch((e) => { proving = false; console.error(e.message); });
      }), 30);
    });
    prove().catch((e) => { proving = false; console.error(e.message); });
    // Two commands, because `expo run:ios` with its own server also prints everything iOS logs.
    const expo = (...a) => spawn('node_modules/.bin/expo', a, { stdio: 'inherit', env });
    const server = expo('start', '--dev-client', '--port', '8081');
    const phone = expo('run:ios', '--no-bundler', ...args);
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { phone.kill(); server.kill(); }); // then clean up below
    phone.on('close', (code) => {
      if (code) {
        console.error('The app could not be opened; see above.');
        server.kill();
      }
    });
    status = await new Promise((done, fail) => {
      phone.on('error', fail);
      server.on('error', fail).on('close', done);
    });
    phone.kill();
  } finally {
    watcher?.close();
    inside(`rm -rf ${quick} ${proofs}`);
  }
  process.exit(status ?? 0);
}

function run(args) {
  const env = needPhone();
  build();
  const r = sh('npx', ['expo', 'run:ios', '--configuration', 'Release', '--no-bundler', ...args], { stdio: 'inherit', env });
  if (r.status !== 0) throw new Stop('The iOS build failed; see above.');
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'new') create(args);
  else if (command === 'build') build();
  else if (command === 'dev') await dev(args);
  else if (command === 'run') run(args);
  else if (command === undefined || ['help', '--help', '-h'].includes(command)) console.log(HELP);
  else throw new Stop(`Unknown command "${command}".\n\n${HELP}`);
} catch (e) {
  if (!(e instanceof Stop) && !e.code?.startsWith('ERR_PARSE_ARGS')) throw e;
  console.error(e.message);
  process.exitCode = 1;
}
