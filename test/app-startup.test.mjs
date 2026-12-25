import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

// Accepts whatever the app does to a page element or the editor, and remembers
// the properties that are set on it.
function anything() {
  const properties = { querySelectorAll: () => [] };
  return new Proxy(() => {}, {
    get(_, key) {
      if (key === Symbol.toPrimitive) return () => 0;
      if (typeof key === 'symbol' || key === 'then') return undefined;
      return (properties[key] ??= anything());
    },
    set(_, key, value) {
      properties[key] = value;
      return true;
    },
    apply: () => anything(),
  });
}

const storage = new Map();
const elements = new Map();
const byId = (id) => {
  if (!elements.has(id)) elements.set(id, anything());
  return elements.get(id);
};

let finishLoadingEditor;
Object.assign(globalThis, {
  window: globalThis,
  document: Object.assign(anything(), { readyState: 'loading', getElementById: byId }),
  location: { search: '', hash: '' },
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
  },
  addEventListener() {},
  matchMedia: () => ({ matches: true, addEventListener() {} }),
  requestAnimationFrame: (callback) => callback(),
  monaco: anything(),
  require: (_, callback) => {
    finishLoadingEditor = callback;
  },
});
mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
await import('../src/js/main.js');

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

async function visit({ savedFiles, editorDelay = 0 } = {}) {
  storage.clear();
  if (savedFiles) {
    const state = { ...structuredClone(window.StateManager.DEFAULT_STATE), files: savedFiles };
    storage.set(window.StateManager.STORAGE_KEYS.appState, JSON.stringify(state));
  }
  byId('welcome-picker').hidden = true;
  window.document.readyState = 'complete';
  delete window.jsConsoleApp;
  await import(`../src/js/app.js?visit=${Math.random()}`);
  mock.timers.tick(editorDelay);
  finishLoadingEditor();
  await nextTurn();
}

const isPickerShown = () => !byId('welcome-picker').hidden;
const previewPage = () =>
  decodeURIComponent(byId('render-frame').src.replace('data:text/html;charset=utf-8,', ''));

const page = { path: 'index.html', language: 'html', content: '<h1>Earlier project</h1>' };

test('a first visit starts with the template picker, however slowly the editor loads', async () => {
  await visit();
  assert.equal(isPickerShown(), true);

  await visit({ editorDelay: 60_000 });
  assert.equal(isPickerShown(), true);
});

test('a returning visitor goes straight to their project', async () => {
  await visit({ savedFiles: [page] });
  assert.equal(isPickerShown(), false);
  assert.match(previewPage(), /<h1>Earlier project<\/h1>/);
});

test('the preview says so when a compiler cannot be downloaded', async (t) => {
  await visit({ savedFiles: [page] });

  t.mock.method(window.BuildPipeline.COMPILER_LOADERS, 'svelte', async () => {
    throw new Error('offline <b>');
  });
  await visit({
    savedFiles: [page, { path: 'App.svelte', language: 'svelte', content: '<p>Hi</p>' }],
  });
  assert.match(
    previewPage(),
    /Build error in App\.svelte:<\/strong><br>Failed to load compiler: offline &lt;b&gt;/,
  );
  assert.doesNotMatch(previewPage(), /Earlier project/);
});
