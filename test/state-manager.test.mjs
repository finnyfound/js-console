import assert from 'node:assert/strict';
import test from 'node:test';

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
};
globalThis.window = { addEventListener() {} };
// The periodic save would keep the test process alive.
globalThis.setInterval = () => 0;
await import('../src/js/state-manager.js');

const { StateManager } = window;
const { appState, rejectedState } = StateManager.STORAGE_KEYS;

function load(saved) {
  store.clear();
  if (saved !== undefined) {
    store.set(appState, typeof saved === 'string' ? saved : JSON.stringify(saved));
  }
  return new StateManager().state;
}

function stateWith(files, version = StateManager.STATE_VERSION) {
  return { ...structuredClone(StateManager.DEFAULT_STATE), version, files };
}

const defaults = StateManager.DEFAULT_STATE.files;

test('loads a project that has outgrown the import limits', () => {
  const big = [{ path: 'big.js', language: 'javascript', content: 'x'.repeat(1_200_000) }];
  assert.deepEqual(load(stateWith(big)).files, big);

  const many = Array.from({ length: 150 }, (_, i) => ({
    path: `f${i}.js`,
    language: 'javascript',
    content: '',
  }));
  assert.equal(load(stateWith(many)).files.length, 150);
  assert.equal(store.has(rejectedState), false);
});

test('migrates projects saved in the old codeContent format', () => {
  const state = load({
    version: '1.0.0',
    preferences: { theme: 'light', language: 'css', fontSize: 18 },
    codeContent: { javascript: 'my js', html: 'my html', css: 'my css' },
    session: { currentLanguage: 'css' },
  });
  assert.deepEqual(
    Object.fromEntries(state.files.map((file) => [file.path, file.content])),
    { 'script.js': 'my js', 'index.html': 'my html', 'style.css': 'my css' },
  );
  assert.equal(state.version, StateManager.STATE_VERSION);
  assert.equal(state.session.openFile, 'style.css');
  assert.equal(state.preferences.fontSize, 18);
});

test('migrates files saved by an earlier files-based version', () => {
  const files = [{ path: 'a.js', language: 'javascript', content: 'mine' }];
  assert.deepEqual(load(stateWith(files, '2.0.0')).files, files);
});

test('keeps a copy of saved state it cannot load', () => {
  for (const saved of [
    '{ not json',
    'null',
    JSON.stringify(stateWith([{ path: '../x.js', language: 'javascript', content: 'mine' }])),
    JSON.stringify(stateWith([{ path: 'x.js', language: 'nope', content: 'mine' }], '2.0.0')),
  ]) {
    assert.deepEqual(load(saved).files, defaults);
    assert.equal(store.get(rejectedState), saved);
  }
});

test('starts with the default project when nothing is saved', () => {
  assert.deepEqual(load().files, defaults);
  assert.equal(store.has(rejectedState), false);
});

test('leaves the template unknown for migrated projects only', () => {
  const files = [{ path: 'a.js', language: 'javascript', content: 'mine' }];
  assert.equal(load().session.template, 'blank');
  assert.equal(load(stateWith(files, '2.0.0')).session.template, null);
});

test('fills in preferences that were never saved', () => {
  const saved = stateWith(defaults);
  delete saved.preferences.wordWrap;
  saved.preferences.fontSize = 18;
  const { preferences } = load(saved);
  assert.equal(preferences.wordWrap, 'on');
  assert.equal(preferences.fontSize, 18);
});
