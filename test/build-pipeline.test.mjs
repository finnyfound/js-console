import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import * as Babel from '@babel/standalone';

globalThis.window = {};
await import('../src/js/build-pipeline.js');

const pipeline = window.buildPipeline;
const { BuildPipeline } = window;
const { languageForPath } = BuildPipeline;

// Stands in for the preview's import map, which Node does not support.
let importMap = {};
let runCount = 0;
const packages = {
  pkg: 'export default "default"; export const a = "a"; export const b = "b";',
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in packages) {
      return {
        url: `data:text/javascript,${encodeURIComponent(packages[specifier])}`,
        shortCircuit: true,
      };
    }
    if (specifier.startsWith('vfs:')) {
      const url = importMap[specifier];
      if (!url) throw new Error(`Not in import map: ${specifier}`);
      return { url: `${url}#${runCount}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const toFiles = (sources) =>
  Object.entries(sources).map(([path, content]) => ({
    path,
    language: languageForPath(path),
    content,
  }));

// Runs the built modules for real, so syntax errors and missing bindings fail.
async function runModule(sources, options) {
  const payload = pipeline.process(toFiles(sources), options);
  assert.deepEqual(payload.errors, []);
  delete globalThis.result;
  runCount += 1;
  importMap = payload.importMap?.imports || {};
  await import(
    `data:text/javascript,${encodeURIComponent(`${payload.js}\n// run ${runCount}`)}`
  );
  return globalThis.result;
}

const defaultExportCases = [
  ['object', 'export default { a: 1 };', { a: 1 }],
  ['object without a space', 'export default{ a: 1 };', { a: 1 }],
  ['multi-line object', 'export default {\n  a: 1,\n  b: { c: 2 },\n};', { a: 1, b: { c: 2 } }],
  ['array', 'export default [1, 2];', [1, 2]],
  ['string', "export default 'x';", 'x'],
  ['template literal', 'export default `x${1 + 1}`;', 'x2'],
  ['number', 'export default 42;', 42],
  ['negative number', 'export default -1;', -1],
  ['null', 'export default null;', null],
  ['call', 'const make = () => 7;\nexport default make();', 7],
  ['new expression', 'export default new Map([[1, 2]]).get(1);', 2],
  ['multi-line method chain', 'const list = [1, 2];\nexport default list\n  .map((n) => n * 2);', [2, 4]],
  ['identifier', 'const q = 3;\nexport default q;', 3],
  ['identifier without a semicolon', 'const q = 3;\nexport default q\nconst after = 1;', 3],
  ['identifier with a dollar sign', 'const $q = 3;\nexport default $q;', 3],
  ['export list', 'const q = 3;\nexport { q as default };', 3],
];

for (const [name, source, expected] of defaultExportCases) {
  test(`imports a default export: ${name}`, async () => {
    for (const loopProtection of [false, true]) {
      const result = await runModule(
        {
          'main.js': "import value from './dep.js';\nglobalThis.result = value;",
          'dep.js': source,
        },
        { loopProtection },
      );
      assert.deepEqual(result, expected);
    }
  });
}

const callableCases = [
  ['anonymous function', 'export default function () { return 5; }', 'value()'],
  ['named function', 'export default function five() { return 5; }', 'value()'],
  ['async function', 'export default async function () { return 5; }', 'await value()'],
  ['generator', 'export default function* () { yield 5; }', 'value().next().value'],
  ['named generator', 'export default function* gen() { yield 5; }', 'value().next().value'],
  ['arrow function', 'export default (a = 5) => a;', 'value()'],
  ['async arrow function', 'export default async () => 5;', 'await value()'],
  ['anonymous class', 'export default class { n = 5; }', 'new value().n'],
  ['named class', 'export default class Five { n = 5; }', 'new value().n'],
  ['anonymous subclass', 'class Base { n = 5; }\nexport default class extends Base {}', 'new value().n'],
];

for (const [name, source, usage] of callableCases) {
  test(`imports a default export: ${name}`, async () => {
    const result = await runModule({
      'main.js': `import value from './dep.js';\nglobalThis.result = ${usage};`,
      'dep.js': source,
    });
    assert.equal(result, 5);
  });
}

test('imports a default export under its original name', async () => {
  for (const source of [
    'const config = { a: 1 };\nexport default config;',
    'const config = { a: 1 };\nexport { config as default };',
  ]) {
    const result = await runModule({
      'main.js': "import config from './dep.js';\nglobalThis.result = config.a;",
      'dep.js': source,
    });
    assert.equal(result, 1);
  }
});

test('imports a default export through named, mixed and namespace clauses', async () => {
  const result = await runModule({
    'main.js': [
      "import { default as renamed } from './dep.js';",
      "import value, { extra } from './dep.js';",
      "import * as all from './dep.js';",
      'globalThis.result = [renamed.a, value.a, extra, all.default.a];',
    ].join('\n'),
    'dep.js': 'export const extra = 2;\nexport default { a: 1 };',
  });
  assert.deepEqual(result, [1, 1, 2, 1]);
});

test('lets several files import the same default export', async () => {
  const result = await runModule({
    'main.js':
      "import config from './config.js';\nimport { b } from './b.js';\nglobalThis.result = config.a + b;",
    'b.js': "import config from './config.js';\nexport const b = config.a;",
    'config.js': 'export default { a: 1 };',
  });
  assert.equal(result, 2);
});

test('runs a single file that has an expression default export', async () => {
  const result = await runModule({
    'main.js': 'globalThis.result = 1;\nconst f = () => 1;\nexport default f();',
  });
  assert.equal(result, 1);
});

test('pins framework runtimes to a known major', () => {
  const { importMap: map } = pipeline.process(
    toFiles({
      'main.js': [
        'import { createSignal } from "solid-js";',
        'import { render } from "solid-js/web";',
        'import { onMount } from "svelte";',
        'import { noop } from "svelte/internal";',
        'import { ref } from "vue";',
        'import React from "react";',
        'import { jsx } from "react/jsx-runtime";',
        'import { createRoot } from "react-dom/client";',
        'import { h } from "preact";',
        'import { useState } from "preact/hooks";',
        'import { html } from "lit";',
        'import { property } from "lit/decorators.js";',
        'import old from "react@18";',
        'import _ from "lodash";',
        'import get from "lodash/get";',
        'import x from "@scope/pkg/sub";',
      ].join('\n'),
    }),
  );

  assert.deepEqual(map.imports, {
    'solid-js': 'https://esm.sh/solid-js@1',
    'solid-js/web': 'https://esm.sh/solid-js@1/web',
    svelte: 'https://esm.sh/svelte@4',
    'svelte/internal': 'https://esm.sh/svelte@4/internal',
    vue: 'https://esm.sh/vue@3',
    react: 'https://esm.sh/react@19',
    'react/jsx-runtime': 'https://esm.sh/react@19/jsx-runtime',
    'react-dom/client': 'https://esm.sh/react-dom@19/client',
    preact: 'https://esm.sh/preact@11',
    'preact/hooks': 'https://esm.sh/preact@11/hooks',
    lit: 'https://esm.sh/lit@3',
    'lit/decorators.js': 'https://esm.sh/lit@3/decorators.js',
    'react@18': 'https://esm.sh/react@18',
    lodash: 'https://esm.sh/lodash',
    'lodash/get': 'https://esm.sh/lodash/get',
    '@scope/pkg/sub': 'https://esm.sh/@scope/pkg/sub',
  });
});

test('keeps the same top-level names in different files apart', async () => {
  const result = await runModule({
    'main.js':
      "import a from './a.js';\nimport b from './b.js';\nconst name = 'main';\nglobalThis.result = [name, a(), b()];",
    'a.js': "const name = 'a';\nexport default () => name;",
    'b.js': "const name = 'b';\nexport default () => name;",
  });
  assert.deepEqual(result, ['main', 'a', 'b']);
});

test('mounts the components a page loads, but not the ones they import', async (t) => {
  // Real compilers also reuse the same helper names in every file.
  const compiler = {
    compile: (code, { name }) => ({
      js: {
        code: `${code}
function create_fragment() { return '${name}'; }
export default class ${name} {
  constructor() { (globalThis.result ??= []).push(create_fragment()); }
}`,
      },
    }),
  };
  const loadSvelte = BuildPipeline.COMPILER_LOADERS.svelte;
  globalThis.document = { getElementById: () => null };
  t.after(() => {
    BuildPipeline.COMPILER_LOADERS.svelte = loadSvelte;
    delete globalThis.document;
  });
  const sources = {
    'index.html': page('A.svelte', 'B.svelte'),
    'A.svelte': "import Child from './Child.svelte';",
    'B.svelte': '',
    'Child.svelte': '',
  };

  const { errors } = pipeline.process(toFiles(sources));
  assert.deepEqual(errors.map(({ path }) => path), ['A.svelte', 'B.svelte', 'Child.svelte']);

  BuildPipeline.COMPILER_LOADERS.svelte = async () => {
    throw new Error('offline');
  };
  await assert.rejects(pipeline.ensureCompilers(toFiles(sources)));

  BuildPipeline.COMPILER_LOADERS.svelte = async () => compiler;
  await pipeline.ensureCompilers(toFiles(sources));
  assert.deepEqual(await runModule(sources), ['A', 'B']);
});

for (const [name, sources] of Object.entries({
  'without an extension': {
    'main.js': "import { x } from './lib/x';\nglobalThis.result = x;",
    'lib/x.js': 'export const x = 5;',
  },
  'from a parent folder': {
    'main.js': "import { y } from './src/y.js';\nglobalThis.result = y;",
    'src/y.js': "import { x } from '../lib/x.js';\nexport const y = x;",
    'lib/x.js': 'export const x = 5;',
  },
  'through a named re-export': {
    'main.js': "import { x } from './lib/index.js';\nglobalThis.result = x;",
    'lib/index.js': "export { x } from './x.js';",
    'lib/x.js': 'export const x = 5;',
  },
  'through a renamed default re-export': {
    'main.js': "import { x } from './lib';\nglobalThis.result = x;",
    'lib/index.js': "export { default as x } from './x.js';",
    'lib/x.js': 'export default 5;',
  },
  'through export *': {
    'main.js': "import { x } from './lib';\nglobalThis.result = x;",
    'lib/index.js': "export * from './x.js';",
    'lib/x.js': 'export const x = 5;',
  },
  'dynamically': {
    'main.js': "const { x } = await import('./x.js');\nglobalThis.result = x;",
    'x.js': 'export const x = 5;',
  },
  'with a multi-line, commented clause': {
    'main.js':
      "import {\n  x, // the value\n  /* spare */ z,\n} from './x.js';\nglobalThis.result = x + z;",
    'x.js': 'export const x = 5;\nexport const z = 0;',
  },
  'in a circle': {
    'main.js': "import { a } from './a.js';\nglobalThis.result = a();",
    'a.js': "import { b } from './b.js';\nexport const a = () => b();\nexport const five = 5;",
    'b.js': "import { five } from './a.js';\nexport const b = () => five;",
  },
  'from a path with a space': {
    'main.js': "import { x } from './my files/x1.js';\nglobalThis.result = x;",
    'my files/x1.js': 'export const x = 5;',
  },
})) {
  test(`imports a file ${name}`, async () => {
    for (const loopProtection of [false, true]) {
      assert.equal(await runModule(sources, { loopProtection }), 5);
    }
  });
}

test('drops stylesheet imports and includes the stylesheet', async () => {
  const sources = {
    'index.html':
      '<link rel="stylesheet" href="a.css"><script src="main.js"></script>',
    'a.css': 'a {}',
    'b.css': 'b {}',
    'main.js': "import './b.css';\nglobalThis.result = 1;",
  };
  assert.equal(await runModule(sources), 1);
  const { css } = pipeline.process(toFiles(sources));
  assert.match(css, /a \{\}/);
  assert.match(css, /b \{\}/);
});

const page = (...scripts) =>
  scripts.map((src) => `<script src="${src}"></script>`).join('\n');

test('plain scripts on one page share a scope and run in order', async () => {
  const result = await runModule({
    'index.html': page('a.js', 'b.js'),
    'b.js': 'globalThis.result = add(value, 1);',
    'a.js': 'const value = 4;\nfunction add(a, b) { return a + b; }',
  });
  assert.equal(result, 5);
});

test('keeps every package binding when page scripts share a package', async () => {
  const result = await runModule({
    'index.html': page('one.js', 'two.js', 'three.js'),
    'one.js': "import first, { a } from 'pkg';\nconst one = [first, a];",
    'two.js': "import second, { a, b as renamed } from 'pkg';\nconst two = [second, a, renamed];",
    'three.js': "import * as all from 'pkg';\nglobalThis.result = [one, two, all.b];",
  });
  assert.deepEqual(result, [['default', 'a'], ['default', 'a', 'b'], 'b']);
});

test('separates page scripts that import different things under one name', async () => {
  const result = await runModule({
    'index.html': page('one.js', 'two.js'),
    'one.js': "import { a as x } from 'pkg';\nglobalThis.result = [x];",
    'two.js': "import { b as x } from 'pkg';\nglobalThis.result.push(x);",
  });
  assert.deepEqual(result, ['a', 'b']);
});

test('runs a page script once when another script also imports it', async () => {
  const result = await runModule({
    'index.html': page('utils.js', 'main.js', 'main.js'),
    'utils.js': 'globalThis.result = [];\nexport const add = (n) => globalThis.result.push(n);',
    'main.js': "import { add } from './utils.js';\nadd(1);",
  });
  assert.deepEqual(result, [1]);
});

test('chooses a language for new and renamed files', () => {
  const solid = [
    { path: 'index.html', language: 'html' },
    { path: 'App.jsx', language: 'solid-jsx' },
  ];
  assert.equal(languageForPath('Kid.jsx', solid), 'solid-jsx');
  assert.equal(languageForPath('Main.jsx', solid, solid[1]), 'solid-jsx');
  assert.equal(languageForPath('App.preact.jsx', solid, solid[1]), 'preact-jsx');
  assert.equal(languageForPath('Kid.solid.jsx', []), 'solid-jsx');
  assert.equal(languageForPath('Kid.jsx', []), 'jsx');
  assert.equal(languageForPath('App.tsx', solid, solid[1]), 'tsx');
  assert.equal(languageForPath('a/b.svelte'), 'svelte');
  assert.equal(languageForPath('my.folder/README'), 'plaintext');
  const lit = { path: 'my-counter.js', language: 'lit' };
  assert.equal(languageForPath('counter.js', [lit], lit), 'lit');
});

test('updates references when a file is renamed', () => {
  const files = toFiles({
    'index.html':
      '<link href="style.css" rel="stylesheet"><script src="./App.jsx"></script><script src="https://x.test/App.jsx"></script>',
    'style.css': '',
    'App.jsx':
      "import Kid from './Kid.jsx';\nimport { x } from './Kid';\nexport * from './lib/a.js';\nconst s = './Kid.jsx';",
    'Kid.jsx': "import { a } from './lib/a.js';\nimport React from 'react';",
    'lib/a.js': "import '../Kid.jsx';",
  });

  assert.deepEqual(Object.fromEntries(pipeline.renameReferences(files, 'Kid.jsx', 'parts/Child.jsx')), {
    'App.jsx':
      "import Kid from './parts/Child.jsx';\nimport { x } from './parts/Child';\nexport * from './lib/a.js';\nconst s = './Kid.jsx';",
    'Kid.jsx': "import { a } from '../lib/a.js';\nimport React from 'react';",
    'lib/a.js': "import '../parts/Child.jsx';",
  });
  assert.deepEqual(Object.fromEntries(pipeline.renameReferences(files, 'App.jsx', 'Main.jsx')), {
    'index.html':
      '<link href="style.css" rel="stylesheet"><script src="./Main.jsx"></script><script src="https://x.test/App.jsx"></script>',
  });
  assert.match(
    pipeline.renameReferences(files, 'style.css', 'theme.css').get('index.html'),
    /href="theme\.css"/,
  );
});

test('lists the modules the preview loads over the network', () => {
  const { remoteModules } = pipeline.process(
    toFiles({
      'index.html': '<script type="module" src="app.js"></script>',
      'app.js': [
        "import _ from 'lodash';",
        "import confetti from 'https://cdn.example/confetti.js';",
        "import { a } from './util.js';",
      ].join('\n'),
      'util.js': 'export const a = 1;',
    }),
  );
  assert.deepEqual(remoteModules, [
    { name: 'lodash', url: 'https://esm.sh/lodash' },
    {
      name: 'https://cdn.example/confetti.js',
      url: 'https://cdn.example/confetti.js',
    },
  ]);
});

// Runs a test with the regex loop checks and with the ones Babel adds.
function testLoops(name, run) {
  for (const [variant, babel] of [['without Babel', undefined], ['with Babel', Babel]]) {
    test(`${name} (${variant})`, async (t) => {
      globalThis.Babel = babel;
      t.after(() => {
        delete globalThis.Babel;
      });
      await run(t, (main) => runModule({ 'main.js': main }, { loopProtection: true }));
    });
  }
}

/** Replace the clock with one that moves on by `step` ms every time it is read. */
function fakeClock(t, step) {
  const clock = { now: 1e12 };
  t.mock.method(Date, 'now', () => (clock.now += step));
  return clock;
}

testLoops('stops an endless loop within a few seconds', async (t, run) => {
  const start = performance.now();
  await assert.rejects(run('while(true){}'), {
    name: 'RangeError',
    message: /Potential infinite loop.*3 seconds/,
  });
  assert.ok(performance.now() - start < 6000);
});

testLoops('stops every kind of endless loop', async (t, run) => {
  fakeClock(t, 5);
  for (const loop of [
    'while (true) { n++; }',
    'for (;;) { n++; }',
    'do { n++; } while (true)',
    'for (const x of endless()) { n = x; }',
    'while (true) { for (let i = 0; i < 3; i++) { n++; } }',
    'while (true) { await null; }',
    'while (true) { try { for (let i = 0; i < 15; i++) { n++; } } catch {} }',
  ]) {
    await assert.rejects(
      run(`let n = 0;\nfunction* endless() { let i = 0; while (true) { yield i++; } }\n${loop}`),
      RangeError,
      loop,
    );
  }
});

testLoops('lets long and nested loops finish', async (t, run) => {
  assert.equal(
    await run('let s=0; for (let i=0;i<2000;i++) { s+=i; } globalThis.result = s;'),
    1999000,
  );
  assert.equal(
    await run(`let n = 0;
for (let i = 0; i < 300; i++) {
  for (let j = 0; j < 300; j++) {
    let k = 0;
    while (k < 10) { k++; n++; }
  }
}
globalThis.result = n;`),
    900000,
  );
});

testLoops('lets loops in event handlers run long after the preview started', async (t, run) => {
  const clock = fakeClock(t, 0);
  const handler = await run(`let n = 0;
for (let i = 0; i < 3; i++) { n++; }
globalThis.result = () => {
  for (let i = 0; i < 100; i++) { n++; }
  return n;
};`);
  for (let event = 1; event <= 40; event++) {
    clock.now += 3_600_000;
    await delay(5);
    assert.equal(handler(), 3 + event * 100);
  }
});

testLoops('lets a loop that awaits run for as long as it needs', async (t, run) => {
  const clock = fakeClock(t, 0);
  globalThis.wait = () => {
    clock.now += 1000;
    return delay(5);
  };
  t.after(() => {
    delete globalThis.wait;
  });
  assert.equal(
    await run('let n = 0;\nfor (let i = 0; i < 40; i++) { await wait(); n++; }\nglobalThis.result = n;'),
    40,
  );
});

testLoops('does not count the time a dialog is open', async (t, run) => {
  const clock = fakeClock(t, 0);
  globalThis.alert = () => {
    clock.now += 60_000;
  };
  t.after(() => {
    delete globalThis.alert;
  });
  assert.equal(
    await run('let n = 0;\nfor (let i = 0; i < 10; i++) { alert(i); n++; }\nglobalThis.result = n;'),
    10,
  );
});

test('adds no loop checks while loop protection is off', () => {
  const { js } = pipeline.process(toFiles({ 'main.js': 'while (true) {}' }));
  assert.equal(js, 'while (true) {}');
});

test('guards loops without braces when Babel is loaded', async (t) => {
  globalThis.Babel = Babel;
  t.after(() => {
    delete globalThis.Babel;
  });
  const run = (main) => runModule({ 'main.js': main }, { loopProtection: true });
  assert.equal(
    await run('let s=0; for (let i=0;i<2000;i++) s+=i; globalThis.result = s;'),
    1999000,
  );
  fakeClock(t, 5);
  await assert.rejects(run('while (true);'), RangeError);
});
