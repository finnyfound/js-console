import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

globalThis.window = {};
globalThis.document = { getElementById: () => ({}) };
globalThis.requestAnimationFrame = () => {};
await import('../src/js/html-renderer.js');

const { errorReporter } = window.htmlRenderer.constructor;
const packages = [
  { name: 'good', url: 'https://esm.sh/good' },
  { name: 'bad/sub', url: 'https://esm.sh/bad/sub' },
];

// Runs the preview's reporter against a minimal page, fires one error event
// and returns what reached the console and the page.
async function reportFor(event, { remoteModules = packages, responses = {} } = {}) {
  const logged = [];
  const shown = [];
  let listener;
  const page = {
    AbortController,
    setTimeout,
    clearTimeout,
    console: { error: (message) => logged.push(message) },
    fetch: async (url) => {
      const response = responses[url];
      if (response === 'offline') throw new TypeError('Failed to fetch');
      return new Response(response?.body || '', { status: response?.status || 200 });
    },
    document: {
      createElement: () => ({
        style: {},
        textContent: '',
        setAttribute() {},
        appendChild(child) {
          this.textContent += child.textContent;
        },
      }),
      createTextNode: (textContent) => ({ textContent }),
      body: { appendChild: (box) => shown.push(box.textContent) },
    },
    addEventListener: (type, callback, capture) => {
      assert.equal(type, 'error');
      assert.equal(capture, true, 'load errors do not bubble');
      listener = callback;
    },
  };
  page.window = page;
  vm.runInNewContext(errorReporter(remoteModules), page);
  listener({ target: page, ...event });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(shown, logged);
  return shown;
}

const scriptElement = (src = null) => ({
  tagName: 'SCRIPT',
  getAttribute: () => src,
});

test('names the package that failed to load and why', async () => {
  const responses = {
    'https://esm.sh/bad/sub': { status: 404, body: 'could not resolve build entry' },
  };
  const expected = [
    'Could not load package: bad/sub from https://esm.sh/bad/sub (HTTP 404, could not resolve build entry)',
  ];
  assert.deepEqual(await reportFor({ target: scriptElement() }, { responses }), expected);
  assert.deepEqual(
    await reportFor(
      { message: 'Uncaught TypeError: Failed to fetch dynamically imported module: data:text/javascript;base64,AAAA' },
      { responses },
    ),
    expected,
  );
});

test('reports packages that cannot be reached', async () => {
  const shown = await reportFor(
    { target: scriptElement() },
    { responses: { 'https://esm.sh/bad/sub': 'offline' } },
  );
  assert.deepEqual(shown, [
    'Could not load package: bad/sub from https://esm.sh/bad/sub (no response from the server)',
  ]);
});

test('reports a failure even when every package responds', async () => {
  assert.deepEqual(await reportFor({ target: scriptElement() }), [
    'Could not load a module: one of these packages, or something it imports, failed to load: good, bad/sub',
  ]);
  assert.deepEqual(await reportFor({ target: scriptElement() }, { remoteModules: [] }), [
    'Could not load a module: an imported file failed to load.',
  ]);
});

test('reports failed script tags and runtime errors, but not failed images', async () => {
  assert.deepEqual(
    await reportFor({ target: scriptElement('https://cdn.example/x.js') }),
    ['Could not load script: https://cdn.example/x.js'],
  );
  assert.deepEqual(await reportFor({ error: new Error('boom') }), ['JavaScript Error: boom']);
  assert.deepEqual(await reportFor({ target: { tagName: 'IMG' } }), []);
});

test('a module name cannot close the reporter script', () => {
  const source = errorReporter([{ name: '</script><b>', url: 'https://x.test/' }]);
  assert.doesNotMatch(source, /<\/script>/);
});
