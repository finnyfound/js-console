import js from '@eslint/js';
import globals from 'globals';

// Libraries index.html loads from a CDN, and classes the app's own modules
// attach to window.
const pageGlobals = {
  AutocompleteManager: 'readonly',
  Babel: 'readonly',
  BuildPipeline: 'readonly',
  JSZip: 'readonly',
  StateManager: 'readonly',
  lucide: 'readonly',
  monaco: 'readonly',
  prettier: 'readonly',
  prettierPlugins: 'readonly',
  require: 'readonly',
};

export default [
  { ignores: ['dist/', 'vite.config.js.timestamp-*.mjs'] },
  js.configs.recommended,
  {
    files: ['src/js/**/*.js'],
    languageOptions: { globals: { ...globals.browser, ...pageGlobals } },
  },
  {
    files: ['*.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // The tests stub window to load browser modules in Node.
    files: ['test/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, window: 'readonly' } },
  },
];
