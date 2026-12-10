import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { installMixins } from '../js/ui/app/install-mixins.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const swSource = read('sw.js');
const coreAssets = new Set(
  [...swSource.match(/const CORE_ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
);

test('jede CSS-Datei ist in index.html eingebunden und im Service-Worker-Cache', () => {
  const cssFiles = readdirSync(new URL('css/', root)).filter((f) => f.endsWith('.css')).sort();
  const html = read('index.html');
  const linked = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(linked, cssFiles.map((f) => `css/${f}`), 'index.html bindet alle CSS-Dateien in Dateinamen-Reihenfolge ein');
  for (const f of cssFiles) assert.ok(coreAssets.has(`/css/${f}`), `/css/${f} fehlt in CORE_ASSETS`);
});

test('jedes App-Modul unter js/ liegt im Service-Worker-Cache', () => {
  const walk = (dir) => readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${dir}${e.name}/`) : e.name.endsWith('.js') ? [`/${dir}${e.name}`] : []
  );
  for (const file of walk('js/')) assert.ok(coreAssets.has(file), `${file} fehlt in CORE_ASSETS`);
  for (const asset of coreAssets) {
    if (asset === '/') continue;
    assert.doesNotThrow(() => read(asset.slice(1)), `${asset} steht in CORE_ASSETS, existiert aber nicht`);
  }
});

test('installMixins kopiert Methoden und verhindert doppelte Namen', () => {
  class Target { own() { return 'own'; } }
  class A { hello() { return `hi ${this.own()}`; } }
  class B { own() { return 'dup'; } }
  installMixins(Target, [A]);
  assert.equal(new Target().hello(), 'hi own');
  assert.equal(Object.getOwnPropertyDescriptor(Target.prototype, 'hello').enumerable, false);
  assert.throws(() => installMixins(Target, [B]), /doppelt/);
});
