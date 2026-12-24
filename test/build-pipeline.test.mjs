import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.window = {};
await import('../src/js/build-pipeline.js');

const pipeline = window.buildPipeline;

test('preserves default arrow exports when VFS files are merged', () => {
  const payload = pipeline.process([
    {
      path: 'index.html',
      language: 'html',
      content: '<script src="main.js"></script>',
    },
    {
      path: 'main.js',
      language: 'javascript',
      content: "import Widget from './Widget.js'; console.log(Widget());",
    },
    {
      path: 'Widget.js',
      language: 'javascript',
      content: 'export default () => 1;',
    },
  ]);

  assert.match(payload.js, /const __vfs_default_\w+ = \(\) => 1;/);
  assert.match(payload.js, /const Widget = __vfs_default_\w+;/);
  assert.doesNotMatch(payload.js, /export default/);
});

test('retains named default declarations without redeclaring their original name', () => {
  const payload = pipeline.process([
    {
      path: 'index.html',
      language: 'html',
      content: '<script src="main.js"></script>',
    },
    {
      path: 'main.js',
      language: 'javascript',
      content: "import Card from './Card.js'; console.log(Card);",
    },
    {
      path: 'Card.js',
      language: 'javascript',
      content: 'export default async function Card() { return 1; }',
    },
  ]);

  assert.match(payload.js, /async function Card\(\) \{ return 1; \}/);
  assert.doesNotMatch(payload.js, /const Card = __vfs_default/);
});

test('maps Vue and Svelte component imports to their generated VFS defaults', () => {
  const vueChild = {
    path: 'components/Child.vue',
    language: 'vue',
    content: '<template><p>Child</p></template>',
  };
  const svelteChild = {
    path: 'components/Child.svelte',
    language: 'svelte',
    content: '<p>Child</p>',
  };

  assert.match(
    pipeline._createVfsImportAliases('Child', vueChild),
    /const Child = __vfs_default_\w+;/,
  );
  assert.equal(
    pipeline._createVfsImportAliases('Child', svelteChild),
    '/* relative VFS import resolved in merged module scope */',
  );
  assert.match(
    pipeline._createVfsImportAliases('RenamedChild', svelteChild),
    /const RenamedChild = __vfs_default_\w+;/,
  );
});

test('resolves a relative component import after a framework import', () => {
  const child = {
    path: 'Child.vue',
    language: 'vue',
    content: '<template><p>Child</p></template>',
  };
  const transformed = pipeline._transformRelativeImports(
    "import { openBlock } from 'vue';\nimport Child from './Child.vue';",
    'App.vue',
    [child],
  );

  assert.match(transformed, /import \{ openBlock \} from 'vue';/);
  assert.match(transformed, /const Child = __vfs_default_\w+;/);
  assert.doesNotMatch(transformed, /['"]\.\/Child\.vue['"]/);
});

// Runs the merged module for real, so syntax errors and missing bindings fail.
let runCount = 0;
async function runModule(sources, options) {
  const files = Object.entries(sources).map(([path, content]) => ({
    path,
    language: 'javascript',
    content,
  }));
  const { js, errors } = pipeline.process(files, options);
  assert.deepEqual(errors, []);
  delete globalThis.result;
  runCount += 1;
  await import(
    `data:text/javascript,${encodeURIComponent(`${js}\n// run ${runCount}`)}`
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
