import assert from 'node:assert/strict';
import test from 'node:test';
import { changedFiles, detectTemplate } from '../src/js/template-detection.js';

const file = (path, language, content = path) => ({ path, language, content });
const page = [file('index.html', 'html', 'vanilla page'), file('main.js', 'javascript', 'vanilla js')];
const canvas = [file('index.html', 'html', 'canvas page'), file('main.js', 'javascript', 'canvas js')];
const blank = [file('index.html', 'html', 'blank page'), file('script.js', 'javascript', 'blank js')];
const templates = { vanilla: { files: page }, canvas: { files: canvas } };
const detect = (files) => detectTemplate(files, templates, blank);

test('recognises frameworks by the languages in the project', () => {
  for (const [path, language, expected] of [
    ['App.svelte', 'svelte', 'svelte'],
    ['App.vue', 'vue', 'vue'],
    ['App.jsx', 'solid-jsx', 'solid'],
    ['App.jsx', 'preact-jsx', 'preact'],
    ['my-counter.js', 'lit', 'lit'],
    ['App.jsx', 'jsx', 'react'],
    ['App.tsx', 'tsx', 'react'],
    ['main.ts', 'typescript', 'typescript'],
  ]) {
    assert.equal(detect([page[0], file(path, language)]), expected);
  }
  // Helper files don't hide the framework
  assert.equal(detect([file('util.ts', 'typescript'), file('App.vue', 'vue')]), 'vue');
});

test('recognises plain templates by the files left unchanged', () => {
  assert.equal(detect(blank), 'blank');
  assert.equal(detect(page), 'vanilla');
  assert.equal(detect([canvas[0], file('main.js', 'javascript', 'edited')]), 'canvas');
});

test('falls back to the plain template for anything else', () => {
  assert.equal(detect([file('x.js', 'javascript', 'mine')]), 'vanilla');
  assert.equal(detect([]), 'vanilla');
});

test('lists only files that hold work a template would replace', () => {
  assert.deepEqual(changedFiles(page, page), []);
  assert.deepEqual(changedFiles([page[0]], page), []);
  assert.deepEqual(changedFiles([file('a.js', 'javascript', 'x\r\ny')], [file('a.js', 'javascript', 'x\ny')]), []);
  assert.deepEqual(
    changedFiles([page[0], file('main.js', 'javascript', 'edited'), file('new.js', 'javascript', '')], page),
    ['main.js', 'new.js'],
  );
});
