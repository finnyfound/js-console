import { changedFiles, detectTemplate } from './template-detection.js';

// ========== Brotli-wasm lazy loader ==========
let _brotliInstance = null;
let _brotliPromise = null;

async function getBrotli() {
  if (_brotliInstance) return _brotliInstance;
  if (!_brotliPromise) {
    _brotliPromise =
      import('https://unpkg.com/brotli-wasm@3.0.0/index.web.js?module')
        .then((mod) => mod.default)
        .then((instance) => {
          _brotliInstance = instance;
          return instance;
        });
  }
  return _brotliPromise;
}

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++)
    binary += String.fromCharCode(bytes[i]);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64Url(str) {
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '==='.slice(0, (4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// =============================================

class JSConsoleApp {
  // Chromis Design System — palette registry
  // Each palette defines CSS tokens, Monaco editor colors, and preview swatches
  static PALETTES = {
    botanical: {
      label: 'Botanical',
      type: 'light',
      swatches: ['#819A91', '#A7C1A8', '#D1D8BE', '#EEEFE0'],
      tokens: {
        '--bg-base': '#EEEFE0',
        '--bg-surface': '#f7f7f0',
        '--bg-surface-alt': '#EEEFE0',
        '--bg-elevated': '#f7f7f0',
        '--bg-hover': '#D1D8BE',
        '--bg-active': '#c5d4ac',
        '--bg-input': '#f2f3e6',
        '--bg-pill': '#D1D8BE',
        '--border': '#D1D8BE',
        '--border-subtle': '#D1D8BE',
        '--border-input': '#A7C1A8',
        '--text': '#2d3b35',
        '--text-secondary': '#4a5950',
        '--text-muted': '#5c6f65',
        '--text-faint': '#748b82',
        '--text-heading': '#1e2a24',
        '--text-on-accent': '#1e2a24',
        '--accent': '#819A91',
        '--accent-hover': '#6b8578',
        '--accent-light': '#A7C1A8',
        '--accent-text': '#5a6e67',
        '--success': '#4a7a50',
        '--success-hover': '#3d6642',
        '--danger': '#BF092F',
        '--danger-hover': '#a00828',
        '--danger-text': '#bf092f',
        '--warning': '#9a7a20',
        '--console-command': '#4a7a50',
        '--console-result': '#2d3b35',
        '--console-error': '#BF092F',
        '--console-warn': '#846d24',
        '--console-log': '#4f7769',
        '--console-prompt': '#799188',
        '--scrollbar-track': '#EEEFE0',
        '--scrollbar-thumb': '#A7C1A8',
        '--scrollbar-thumb-hover': '#819A91',
        '--gutter': '#D1D8BE',
        '--gutter-active': '#819A91',
        '--statusbar-bg': '#e6e8d8',
        '--statusbar-text': '#576b63',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '61766e', fontStyle: 'italic' },
          { token: 'keyword', foreground: '6b4fa0' },
          { token: 'string', foreground: '4a7a50' },
          { token: 'number', foreground: '577683' },
          { token: 'variable', foreground: '2d3b35' },
          { token: 'function', foreground: '8a6a30' },
          { token: 'type', foreground: '50796b' },
          { token: 'tag', foreground: 'a04040' },
          { token: 'attribute.name', foreground: '8a6a30' },
          { token: 'attribute.value', foreground: '4a7a50' },
        ],
        colors: {
          'editor.background': '#f7f7f0',
          'editor.foreground': '#2d3b35',
          'editorLineNumber.foreground': '#A7C1A8',
          'editorLineNumber.activeForeground': '#6b7f74',
          'editor.selectionBackground': '#c5d4ac',
          'editor.selectionHighlightBackground': '#D1D8BE',
          'editorCursor.foreground': '#819A91',
          'editorWhitespace.foreground': '#D1D8BE',
          'editor.lineHighlightBackground': '#EEEFE0',
          'editorIndentGuide.background': '#D1D8BE',
          'editorIndentGuide.activeBackground': '#A7C1A8',
        },
      },
    },
    'warm-sand': {
      label: 'Warm Sand',
      type: 'light',
      swatches: ['#F5F5F0', '#E8D5B7', '#B79B6F', '#6A4C3C'],
      tokens: {
        '--bg-base': '#F5F5F0',
        '--bg-surface': '#faf8f4',
        '--bg-surface-alt': '#F5F5F0',
        '--bg-elevated': '#faf8f4',
        '--bg-hover': '#E8D5B7',
        '--bg-active': '#d8c5a0',
        '--bg-input': '#f0ede5',
        '--bg-pill': '#E8D5B7',
        '--border': '#E8D5B7',
        '--border-subtle': '#E8D5B7',
        '--border-input': '#B79B6F',
        '--text': '#3e3028',
        '--text-secondary': '#5a4a3a',
        '--text-muted': '#786856',
        '--text-faint': '#9a815e',
        '--text-heading': '#2e2018',
        '--text-on-accent': '#2e2018',
        '--accent': '#B79B6F',
        '--accent-hover': '#9a7f55',
        '--accent-light': '#d4bc96',
        '--accent-text': '#7b664b',
        '--success': '#5a7a40',
        '--success-hover': '#4a6a30',
        '--danger': '#c04030',
        '--danger-hover': '#a03020',
        '--danger-text': '#bb3f30',
        '--warning': '#b8922a',
        '--console-command': '#5a7a40',
        '--console-result': '#3e3028',
        '--console-error': '#c04030',
        '--console-warn': '#8a6d29',
        '--console-log': '#856c4e',
        '--console-prompt': '#a48a64',
        '--scrollbar-track': '#F5F5F0',
        '--scrollbar-thumb': '#d4bc96',
        '--scrollbar-thumb-hover': '#B79B6F',
        '--gutter': '#E8D5B7',
        '--gutter-active': '#B79B6F',
        '--statusbar-bg': '#ede8df',
        '--statusbar-text': '#78634a',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '846e51', fontStyle: 'italic' },
          { token: 'keyword', foreground: '8B4068' },
          { token: 'string', foreground: '5a7a40' },
          { token: 'number', foreground: '6A4C3C' },
          { token: 'variable', foreground: '3e3028' },
          { token: 'function', foreground: '936b21' },
          { token: 'type', foreground: '876d4e' },
          { token: 'tag', foreground: 'c04030' },
          { token: 'attribute.name', foreground: '936b21' },
          { token: 'attribute.value', foreground: '5a7a40' },
        ],
        colors: {
          'editor.background': '#faf8f4',
          'editor.foreground': '#3e3028',
          'editorLineNumber.foreground': '#d4bc96',
          'editorLineNumber.activeForeground': '#7a6a58',
          'editor.selectionBackground': '#d8c5a0',
          'editor.selectionHighlightBackground': '#E8D5B7',
          'editorCursor.foreground': '#B79B6F',
          'editorWhitespace.foreground': '#E8D5B7',
          'editor.lineHighlightBackground': '#F5F5F0',
          'editorIndentGuide.background': '#E8D5B7',
          'editorIndentGuide.activeBackground': '#d4bc96',
        },
      },
    },
    'sky-blue': {
      label: 'Sky Blue',
      type: 'light',
      swatches: ['#EEF5FF', '#B4D4FF', '#86B6F6', '#176B87'],
      tokens: {
        '--bg-base': '#EEF5FF',
        '--bg-surface': '#f5f9ff',
        '--bg-surface-alt': '#EEF5FF',
        '--bg-elevated': '#f5f9ff',
        '--bg-hover': '#d0e4ff',
        '--bg-active': '#B4D4FF',
        '--bg-input': '#e8f0fc',
        '--bg-pill': '#d0e4ff',
        '--border': '#B4D4FF',
        '--border-subtle': '#d0e4ff',
        '--border-input': '#86B6F6',
        '--text': '#1a3a50',
        '--text-secondary': '#2e5468',
        '--text-muted': '#4a7088',
        '--text-faint': '#5f89ba',
        '--text-heading': '#0e2a3e',
        '--text-on-accent': '#ffffff',
        '--accent': '#176B87',
        '--accent-hover': '#0e5570',
        '--accent-light': '#86B6F6',
        '--accent-text': '#176b87',
        '--success': '#287f59',
        '--success-hover': '#1e7a4a',
        '--danger': '#c03040',
        '--danger-hover': '#a02030',
        '--danger-text': '#c03040',
        '--warning': '#b08820',
        '--console-command': '#287f59',
        '--console-result': '#1a3a50',
        '--console-error': '#c03040',
        '--console-warn': '#806f2f',
        '--console-log': '#176B87',
        '--console-prompt': '#6691c4',
        '--scrollbar-track': '#EEF5FF',
        '--scrollbar-thumb': '#B4D4FF',
        '--scrollbar-thumb-hover': '#86B6F6',
        '--gutter': '#d0e4ff',
        '--gutter-active': '#86B6F6',
        '--statusbar-bg': '#e0edfa',
        '--statusbar-text': '#456c92',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '4c739c', fontStyle: 'italic' },
          { token: 'keyword', foreground: '7040b0' },
          { token: 'string', foreground: '288059' },
          { token: 'number', foreground: '176B87' },
          { token: 'variable', foreground: '1a3a50' },
          { token: 'function', foreground: '83712e' },
          { token: 'type', foreground: '176B87' },
          { token: 'tag', foreground: 'c03040' },
          { token: 'attribute.name', foreground: '83712e' },
          { token: 'attribute.value', foreground: '288059' },
        ],
        colors: {
          'editor.background': '#f5f9ff',
          'editor.foreground': '#1a3a50',
          'editorLineNumber.foreground': '#B4D4FF',
          'editorLineNumber.activeForeground': '#4a7088',
          'editor.selectionBackground': '#B4D4FF',
          'editor.selectionHighlightBackground': '#d0e4ff',
          'editorCursor.foreground': '#176B87',
          'editorWhitespace.foreground': '#d0e4ff',
          'editor.lineHighlightBackground': '#EEF5FF',
          'editorIndentGuide.background': '#d0e4ff',
          'editorIndentGuide.activeBackground': '#B4D4FF',
        },
      },
    },
    'rose-quartz': {
      label: 'Rose Quartz',
      type: 'light',
      swatches: ['#FFF0F5', '#F0C8D8', '#D880A8', '#8B4068'],
      tokens: {
        '--bg-base': '#FFF0F5',
        '--bg-surface': '#fff6f9',
        '--bg-surface-alt': '#FFF0F5',
        '--bg-elevated': '#fff6f9',
        '--bg-hover': '#F0C8D8',
        '--bg-active': '#e8b0c8',
        '--bg-input': '#fcedf2',
        '--bg-pill': '#F0C8D8',
        '--border': '#F0C8D8',
        '--border-subtle': '#F0C8D8',
        '--border-input': '#D880A8',
        '--text': '#3a2030',
        '--text-secondary': '#5a3848',
        '--text-muted': '#7a5868',
        '--text-faint': '#bc6f92',
        '--text-heading': '#2a1020',
        '--text-on-accent': '#ffffff',
        '--accent': '#8B4068',
        '--accent-hover': '#723055',
        '--accent-light': '#D880A8',
        '--accent-text': '#8b4068',
        '--success': '#4a8050',
        '--success-hover': '#3a7040',
        '--danger': '#c03848',
        '--danger-hover': '#a02838',
        '--danger-text': '#c03848',
        '--warning': '#b08830',
        '--console-command': '#497c4f',
        '--console-result': '#3a2030',
        '--console-error': '#c03848',
        '--console-warn': '#8d6930',
        '--console-log': '#8B4068',
        '--console-prompt': '#c5749a',
        '--scrollbar-track': '#FFF0F5',
        '--scrollbar-thumb': '#e8b0c8',
        '--scrollbar-thumb-hover': '#D880A8',
        '--gutter': '#F0C8D8',
        '--gutter-active': '#D880A8',
        '--statusbar-bg': '#fae8ef',
        '--statusbar-text': '#925673',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '9f5d7d', fontStyle: 'italic' },
          { token: 'keyword', foreground: '8B4068' },
          { token: 'string', foreground: '4a7e4f' },
          { token: 'number', foreground: '7a5060' },
          { token: 'variable', foreground: '3a2030' },
          { token: 'function', foreground: '8f6b30' },
          { token: 'type', foreground: '8B4068' },
          { token: 'tag', foreground: 'c03848' },
          { token: 'attribute.name', foreground: '8f6b30' },
          { token: 'attribute.value', foreground: '4a7e4f' },
        ],
        colors: {
          'editor.background': '#fff6f9',
          'editor.foreground': '#3a2030',
          'editorLineNumber.foreground': '#e8b0c8',
          'editorLineNumber.activeForeground': '#7a5868',
          'editor.selectionBackground': '#e8b0c8',
          'editor.selectionHighlightBackground': '#F0C8D8',
          'editorCursor.foreground': '#8B4068',
          'editorWhitespace.foreground': '#F0C8D8',
          'editor.lineHighlightBackground': '#FFF0F5',
          'editorIndentGuide.background': '#F0C8D8',
          'editorIndentGuide.activeBackground': '#e8b0c8',
        },
      },
    },
    'lavender-haze': {
      label: 'Lavender Haze',
      type: 'light',
      swatches: ['#F5F0FF', '#DDD0F0', '#A888D0', '#6B4FA0'],
      tokens: {
        '--bg-base': '#F5F0FF',
        '--bg-surface': '#faf7ff',
        '--bg-surface-alt': '#F5F0FF',
        '--bg-elevated': '#faf7ff',
        '--bg-hover': '#e8ddf5',
        '--bg-active': '#DDD0F0',
        '--bg-input': '#f0ecfa',
        '--bg-pill': '#e8ddf5',
        '--border': '#DDD0F0',
        '--border-subtle': '#e8ddf5',
        '--border-input': '#A888D0',
        '--text': '#2a2040',
        '--text-secondary': '#443858',
        '--text-muted': '#605078',
        '--text-faint': '#9679bc',
        '--text-heading': '#1a1030',
        '--text-on-accent': '#ffffff',
        '--accent': '#6B4FA0',
        '--accent-hover': '#563e88',
        '--accent-light': '#A888D0',
        '--accent-text': '#6b4fa0',
        '--success': '#4a7a50',
        '--success-hover': '#3a6a40',
        '--danger': '#b83040',
        '--danger-hover': '#a02030',
        '--danger-text': '#b83040',
        '--warning': '#a88830',
        '--console-command': '#4a7a50',
        '--console-result': '#2a2040',
        '--console-error': '#b83040',
        '--console-warn': '#876d34',
        '--console-log': '#6B4FA0',
        '--console-prompt': '#9e80c4',
        '--scrollbar-track': '#F5F0FF',
        '--scrollbar-thumb': '#DDD0F0',
        '--scrollbar-thumb-hover': '#A888D0',
        '--gutter': '#e8ddf5',
        '--gutter-active': '#A888D0',
        '--statusbar-bg': '#ede8f8',
        '--statusbar-text': '#735c94',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '8067a2', fontStyle: 'italic' },
          { token: 'keyword', foreground: '6B4FA0' },
          { token: 'string', foreground: '4a7a50' },
          { token: 'number', foreground: '5a6090' },
          { token: 'variable', foreground: '2a2040' },
          { token: 'function', foreground: '876d34' },
          { token: 'type', foreground: '6B4FA0' },
          { token: 'tag', foreground: 'b83040' },
          { token: 'attribute.name', foreground: '876d34' },
          { token: 'attribute.value', foreground: '4a7a50' },
        ],
        colors: {
          'editor.background': '#faf7ff',
          'editor.foreground': '#2a2040',
          'editorLineNumber.foreground': '#DDD0F0',
          'editorLineNumber.activeForeground': '#605078',
          'editor.selectionBackground': '#DDD0F0',
          'editor.selectionHighlightBackground': '#e8ddf5',
          'editorCursor.foreground': '#6B4FA0',
          'editorWhitespace.foreground': '#e8ddf5',
          'editor.lineHighlightBackground': '#F5F0FF',
          'editorIndentGuide.background': '#e8ddf5',
          'editorIndentGuide.activeBackground': '#DDD0F0',
        },
      },
    },
    'slate-clean': {
      label: 'Slate',
      type: 'light',
      swatches: ['#F9F7F7', '#DBE2EF', '#3F72AF', '#112D4E'],
      tokens: {
        '--bg-base': '#F9F7F7',
        '--bg-surface': '#fcfbfb',
        '--bg-surface-alt': '#F9F7F7',
        '--bg-elevated': '#fcfbfb',
        '--bg-hover': '#e8edf5',
        '--bg-active': '#DBE2EF',
        '--bg-input': '#f0f0f2',
        '--bg-pill': '#e8edf5',
        '--border': '#DBE2EF',
        '--border-subtle': '#e8edf5',
        '--border-input': '#9ab0cc',
        '--text': '#1a2838',
        '--text-secondary': '#304050',
        '--text-muted': '#506070',
        '--text-faint': '#768aa3',
        '--text-heading': '#112D4E',
        '--text-on-accent': '#ffffff',
        '--accent': '#3F72AF',
        '--accent-hover': '#2e5a90',
        '--accent-light': '#7aa0d0',
        '--accent-text': '#3d6ea8',
        '--success': '#2c804e',
        '--success-hover': '#207040',
        '--danger': '#c03040',
        '--danger-hover': '#a02030',
        '--danger-text': '#c03040',
        '--warning': '#a89020',
        '--console-command': '#2c804e',
        '--console-result': '#1a2838',
        '--console-error': '#c03040',
        '--console-warn': '#807327',
        '--console-log': '#3F72AF',
        '--console-prompt': '#6e92be',
        '--scrollbar-track': '#F9F7F7',
        '--scrollbar-thumb': '#DBE2EF',
        '--scrollbar-thumb-hover': '#9ab0cc',
        '--gutter': '#e8edf5',
        '--gutter-active': '#9ab0cc',
        '--statusbar-bg': '#eef0f4',
        '--statusbar-text': '#5a6c82',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '62748b', fontStyle: 'italic' },
          { token: 'keyword', foreground: '3F72AF' },
          { token: 'string', foreground: '2c824e' },
          { token: 'number', foreground: '5060a0' },
          { token: 'variable', foreground: '1a2838' },
          { token: 'function', foreground: '807327' },
          { token: 'type', foreground: '3F72AF' },
          { token: 'tag', foreground: 'c03040' },
          { token: 'attribute.name', foreground: '807327' },
          { token: 'attribute.value', foreground: '2c824e' },
        ],
        colors: {
          'editor.background': '#fcfbfb',
          'editor.foreground': '#1a2838',
          'editorLineNumber.foreground': '#DBE2EF',
          'editorLineNumber.activeForeground': '#506070',
          'editor.selectionBackground': '#DBE2EF',
          'editor.selectionHighlightBackground': '#e8edf5',
          'editorCursor.foreground': '#3F72AF',
          'editorWhitespace.foreground': '#e8edf5',
          'editor.lineHighlightBackground': '#F9F7F7',
          'editorIndentGuide.background': '#e8edf5',
          'editorIndentGuide.activeBackground': '#DBE2EF',
        },
      },
    },
    'deep-navy': {
      label: 'Deep Navy',
      type: 'dark',
      swatches: ['#BF092F', '#132440', '#16476A', '#3B9797'],
      tokens: {
        '--bg-base': '#132440',
        '--bg-surface': '#132440',
        '--bg-surface-alt': '#132440',
        '--bg-elevated': '#172c4d',
        '--bg-hover': '#1c3a5e',
        '--bg-active': 'rgba(59,151,151,0.12)',
        '--bg-input': '#0f1d36',
        '--bg-pill': '#1c3a5e',
        '--border': '#16476A',
        '--border-subtle': '#16476A',
        '--border-input': '#16476A',
        '--text': '#e4e4e7',
        '--text-secondary': '#a1a1aa',
        '--text-muted': '#94949b',
        '--text-faint': '#607b97',
        '--text-heading': '#e4e4e7',
        '--text-on-accent': '#132440',
        '--accent': '#3B9797',
        '--accent-hover': '#4db8b8',
        '--accent-light': '#4db8b8',
        '--accent-text': '#53a2a2',
        '--success': '#3B9797',
        '--success-hover': '#4db8b8',
        '--danger': '#BF092F',
        '--danger-hover': '#e0204a',
        '--danger-text': '#f75f7f',
        '--warning': '#f2cc60',
        '--console-command': '#7ee787',
        '--console-result': '#e4e4e7',
        '--console-error': '#eb6c88',
        '--console-warn': '#f2cc60',
        '--console-log': '#4db8b8',
        '--console-prompt': '#3B9797',
        '--scrollbar-track': '#132440',
        '--scrollbar-thumb': '#16476A',
        '--scrollbar-thumb-hover': '#1c5580',
        '--gutter': '#16476A',
        '--gutter-active': '#3B9797',
        '--statusbar-bg': '#0f1d36',
        '--statusbar-text': '#728aa2',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '798ea5', fontStyle: 'italic' },
          { token: 'keyword', foreground: 'c084fc' },
          { token: 'string', foreground: '86efac' },
          { token: 'number', foreground: '3e9898' },
          { token: 'variable', foreground: 'e4e4e7' },
          { token: 'function', foreground: 'fbbf24' },
          { token: 'type', foreground: '3e9898' },
          { token: 'tag', foreground: 'f06080' },
          { token: 'attribute.name', foreground: 'fbbf24' },
          { token: 'attribute.value', foreground: '86efac' },
        ],
        colors: {
          'editor.background': '#132440',
          'editor.foreground': '#d4d4d8',
          'editorLineNumber.foreground': '#16476A',
          'editorLineNumber.activeForeground': '#4a6a8a',
          'editor.selectionBackground': '#16476A',
          'editor.selectionHighlightBackground': '#172c4d',
          'editorCursor.foreground': '#3B9797',
          'editorWhitespace.foreground': '#16476A',
          'editor.lineHighlightBackground': '#172c4d',
          'editorIndentGuide.background': '#16476A',
          'editorIndentGuide.activeBackground': '#1c5580',
        },
      },
    },
    'midnight-cyan': {
      label: 'Midnight Cyan',
      type: 'dark',
      swatches: ['#222831', '#393E46', '#00ADB5', '#EEEEEE'],
      tokens: {
        '--bg-base': '#222831',
        '--bg-surface': '#222831',
        '--bg-surface-alt': '#222831',
        '--bg-elevated': '#2a3040',
        '--bg-hover': '#393E46',
        '--bg-active': 'rgba(0,173,181,0.12)',
        '--bg-input': '#1a1f28',
        '--bg-pill': '#393E46',
        '--border': '#393E46',
        '--border-subtle': '#393E46',
        '--border-input': '#393E46',
        '--text': '#EEEEEE',
        '--text-secondary': '#b0b0b0',
        '--text-muted': '#9a9a9a',
        '--text-faint': '#7c7c7c',
        '--text-heading': '#EEEEEE',
        '--text-on-accent': '#222831',
        '--accent': '#00ADB5',
        '--accent-hover': '#00cdd6',
        '--accent-light': '#00cdd6',
        '--accent-text': '#00adb5',
        '--success': '#00ADB5',
        '--success-hover': '#00cdd6',
        '--danger': '#ff6b6b',
        '--danger-hover': '#ff4757',
        '--danger-text': '#ff6b6b',
        '--warning': '#ffd32a',
        '--console-command': '#7ee787',
        '--console-result': '#EEEEEE',
        '--console-error': '#ff6673',
        '--console-warn': '#ffd32a',
        '--console-log': '#00cdd6',
        '--console-prompt': '#00ADB5',
        '--scrollbar-track': '#222831',
        '--scrollbar-thumb': '#393E46',
        '--scrollbar-thumb-hover': '#4a5060',
        '--gutter': '#393E46',
        '--gutter-active': '#00ADB5',
        '--statusbar-bg': '#1a1f28',
        '--statusbar-text': '#888888',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '909090', fontStyle: 'italic' },
          { token: 'keyword', foreground: 'c792ea' },
          { token: 'string', foreground: 'addb67' },
          { token: 'number', foreground: '00ADB5' },
          { token: 'variable', foreground: 'EEEEEE' },
          { token: 'function', foreground: 'ffd32a' },
          { token: 'type', foreground: '00ADB5' },
          { token: 'tag', foreground: 'ff6b6b' },
          { token: 'attribute.name', foreground: 'ffd32a' },
          { token: 'attribute.value', foreground: 'addb67' },
        ],
        colors: {
          'editor.background': '#222831',
          'editor.foreground': '#EEEEEE',
          'editorLineNumber.foreground': '#393E46',
          'editorLineNumber.activeForeground': '#808080',
          'editor.selectionBackground': '#393E46',
          'editor.selectionHighlightBackground': '#2a3040',
          'editorCursor.foreground': '#00ADB5',
          'editorWhitespace.foreground': '#393E46',
          'editor.lineHighlightBackground': '#2a3040',
          'editorIndentGuide.background': '#393E46',
          'editorIndentGuide.activeBackground': '#4a5060',
        },
      },
    },
    'crimson-night': {
      label: 'Crimson Night',
      type: 'dark',
      swatches: ['#1A1A2E', '#16213E', '#0F3460', '#E94560'],
      tokens: {
        '--bg-base': '#1A1A2E',
        '--bg-surface': '#1A1A2E',
        '--bg-surface-alt': '#1A1A2E',
        '--bg-elevated': '#16213E',
        '--bg-hover': '#1e2d50',
        '--bg-active': 'rgba(233,69,96,0.12)',
        '--bg-input': '#141428',
        '--bg-pill': '#16213E',
        '--border': '#0F3460',
        '--border-subtle': '#16213E',
        '--border-input': '#0F3460',
        '--text': '#e8e8e8',
        '--text-secondary': '#a8a8b8',
        '--text-muted': '#8a8a9e',
        '--text-faint': '#6e6e82',
        '--text-heading': '#e8e8e8',
        '--text-on-accent': '#1A1A2E',
        '--accent': '#E94560',
        '--accent-hover': '#f06080',
        '--accent-light': '#f06080',
        '--accent-text': '#e95970',
        '--success': '#4ecca3',
        '--success-hover': '#6ee6bb',
        '--danger': '#E94560',
        '--danger-hover': '#f06080',
        '--danger-text': '#eb5770',
        '--warning': '#f0c040',
        '--console-command': '#4ecca3',
        '--console-result': '#e8e8e8',
        '--console-error': '#eb5770',
        '--console-warn': '#f0c040',
        '--console-log': '#6ec0e0',
        '--console-prompt': '#E94560',
        '--scrollbar-track': '#1A1A2E',
        '--scrollbar-thumb': '#0F3460',
        '--scrollbar-thumb-hover': '#1a4a80',
        '--gutter': '#0F3460',
        '--gutter-active': '#E94560',
        '--statusbar-bg': '#141428',
        '--statusbar-text': '#818191',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '848494', fontStyle: 'italic' },
          { token: 'keyword', foreground: 'e94863' },
          { token: 'string', foreground: '4ecca3' },
          { token: 'number', foreground: '6ec0e0' },
          { token: 'variable', foreground: 'e8e8e8' },
          { token: 'function', foreground: 'f0c040' },
          { token: 'type', foreground: '6ec0e0' },
          { token: 'tag', foreground: 'e94863' },
          { token: 'attribute.name', foreground: 'f0c040' },
          { token: 'attribute.value', foreground: '4ecca3' },
        ],
        colors: {
          'editor.background': '#1A1A2E',
          'editor.foreground': '#e8e8e8',
          'editorLineNumber.foreground': '#0F3460',
          'editorLineNumber.activeForeground': '#787890',
          'editor.selectionBackground': '#0F3460',
          'editor.selectionHighlightBackground': '#16213E',
          'editorCursor.foreground': '#E94560',
          'editorWhitespace.foreground': '#16213E',
          'editor.lineHighlightBackground': '#16213E',
          'editorIndentGuide.background': '#16213E',
          'editorIndentGuide.activeBackground': '#0F3460',
        },
      },
    },
    'ocean-mist': {
      label: 'Ocean Mist',
      type: 'dark',
      swatches: ['#2C3333', '#395B64', '#A5C9CA', '#E7F6F2'],
      tokens: {
        '--bg-base': '#2C3333',
        '--bg-surface': '#2C3333',
        '--bg-surface-alt': '#2C3333',
        '--bg-elevated': '#334040',
        '--bg-hover': '#395B64',
        '--bg-active': 'rgba(165,201,202,0.1)',
        '--bg-input': '#252c2c',
        '--bg-pill': '#395B64',
        '--border': '#395B64',
        '--border-subtle': '#395B64',
        '--border-input': '#395B64',
        '--text': '#E7F6F2',
        '--text-secondary': '#b2d2d2',
        '--text-muted': '#94b0b0',
        '--text-faint': '#739090',
        '--text-heading': '#E7F6F2',
        '--text-on-accent': '#2C3333',
        '--accent': '#A5C9CA',
        '--accent-hover': '#c0dfe0',
        '--accent-light': '#c0dfe0',
        '--accent-text': '#a5c9ca',
        '--success': '#7bc8a4',
        '--success-hover': '#95d8b8',
        '--danger': '#e06070',
        '--danger-hover': '#e88090',
        '--danger-text': '#ea939e',
        '--warning': '#e0c060',
        '--console-command': '#7bc8a4',
        '--console-result': '#E7F6F2',
        '--console-error': '#ea939e',
        '--console-warn': '#e0c060',
        '--console-log': '#A5C9CA',
        '--console-prompt': '#A5C9CA',
        '--scrollbar-track': '#2C3333',
        '--scrollbar-thumb': '#395B64',
        '--scrollbar-thumb-hover': '#4a6e78',
        '--gutter': '#395B64',
        '--gutter-active': '#A5C9CA',
        '--statusbar-bg': '#252c2c',
        '--statusbar-text': '#7f9a9a',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '849f9f', fontStyle: 'italic' },
          { token: 'keyword', foreground: 'c9a0dc' },
          { token: 'string', foreground: '7bc8a4' },
          { token: 'number', foreground: 'A5C9CA' },
          { token: 'variable', foreground: 'E7F6F2' },
          { token: 'function', foreground: 'e0c060' },
          { token: 'type', foreground: 'A5C9CA' },
          { token: 'tag', foreground: 'e17b87' },
          { token: 'attribute.name', foreground: 'e0c060' },
          { token: 'attribute.value', foreground: '7bc8a4' },
        ],
        colors: {
          'editor.background': '#2C3333',
          'editor.foreground': '#E7F6F2',
          'editorLineNumber.foreground': '#395B64',
          'editorLineNumber.activeForeground': '#7a9a9b',
          'editor.selectionBackground': '#395B64',
          'editor.selectionHighlightBackground': '#334040',
          'editorCursor.foreground': '#A5C9CA',
          'editorWhitespace.foreground': '#395B64',
          'editor.lineHighlightBackground': '#334040',
          'editorIndentGuide.background': '#395B64',
          'editorIndentGuide.activeBackground': '#4a6e78',
        },
      },
    },
    'steel-blue': {
      label: 'Steel Blue',
      type: 'dark',
      swatches: ['#27374D', '#526D82', '#9DB2BF', '#DDE6ED'],
      tokens: {
        '--bg-base': '#27374D',
        '--bg-surface': '#27374D',
        '--bg-surface-alt': '#27374D',
        '--bg-elevated': '#2e4058',
        '--bg-hover': '#3a5268',
        '--bg-active': 'rgba(157,178,191,0.1)',
        '--bg-input': '#202e42',
        '--bg-pill': '#3a5268',
        '--border': '#526D82',
        '--border-subtle': '#3a5268',
        '--border-input': '#526D82',
        '--text': '#DDE6ED',
        '--text-secondary': '#b4c5d0',
        '--text-muted': '#9eaebc',
        '--text-faint': '#798fa0',
        '--text-heading': '#DDE6ED',
        '--text-on-accent': '#27374D',
        '--accent': '#9DB2BF',
        '--accent-hover': '#b8cad5',
        '--accent-light': '#b8cad5',
        '--accent-text': '#9db2bf',
        '--success': '#6aaf8d',
        '--success-hover': '#85c4a5',
        '--danger': '#d96070',
        '--danger-hover': '#e58090',
        '--danger-text': '#e696a0',
        '--warning': '#d4b050',
        '--console-command': '#6aaf8d',
        '--console-result': '#DDE6ED',
        '--console-error': '#e696a0',
        '--console-warn': '#d4b050',
        '--console-log': '#9DB2BF',
        '--console-prompt': '#9DB2BF',
        '--scrollbar-track': '#27374D',
        '--scrollbar-thumb': '#526D82',
        '--scrollbar-thumb-hover': '#6a8498',
        '--gutter': '#526D82',
        '--gutter-active': '#9DB2BF',
        '--statusbar-bg': '#202e42',
        '--statusbar-text': '#8499a9',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '8fa2b1', fontStyle: 'italic' },
          { token: 'keyword', foreground: 'b8a0d8' },
          { token: 'string', foreground: '6aaf8d' },
          { token: 'number', foreground: '9DB2BF' },
          { token: 'variable', foreground: 'DDE6ED' },
          { token: 'function', foreground: 'd4b050' },
          { token: 'type', foreground: '9DB2BF' },
          { token: 'tag', foreground: 'da8896' },
          { token: 'attribute.name', foreground: 'd4b050' },
          { token: 'attribute.value', foreground: '6aaf8d' },
        ],
        colors: {
          'editor.background': '#27374D',
          'editor.foreground': '#DDE6ED',
          'editorLineNumber.foreground': '#526D82',
          'editorLineNumber.activeForeground': '#7a8fa0',
          'editor.selectionBackground': '#526D82',
          'editor.selectionHighlightBackground': '#2e4058',
          'editorCursor.foreground': '#9DB2BF',
          'editorWhitespace.foreground': '#3a5268',
          'editor.lineHighlightBackground': '#2e4058',
          'editorIndentGuide.background': '#3a5268',
          'editorIndentGuide.activeBackground': '#526D82',
        },
      },
    },
    'matrix-green': {
      label: 'Matrix',
      type: 'dark',
      swatches: ['#191A19', '#1E5128', '#4E9F3D', '#D8E9A8'],
      tokens: {
        '--bg-base': '#191A19',
        '--bg-surface': '#191A19',
        '--bg-surface-alt': '#191A19',
        '--bg-elevated': '#1e2420',
        '--bg-hover': '#253025',
        '--bg-active': 'rgba(78,159,61,0.12)',
        '--bg-input': '#141514',
        '--bg-pill': '#253025',
        '--border': '#1E5128',
        '--border-subtle': '#1E5128',
        '--border-input': '#1E5128',
        '--text': '#D8E9A8',
        '--text-secondary': '#a0b880',
        '--text-muted': '#7c9462',
        '--text-faint': '#5b7745',
        '--text-heading': '#D8E9A8',
        '--text-on-accent': '#191A19',
        '--accent': '#4E9F3D',
        '--accent-hover': '#68b858',
        '--accent-light': '#68b858',
        '--accent-text': '#4e9f3d',
        '--success': '#4E9F3D',
        '--success-hover': '#68b858',
        '--danger': '#d85040',
        '--danger-hover': '#e07060',
        '--danger-text': '#dd6759',
        '--warning': '#c8a830',
        '--console-command': '#4E9F3D',
        '--console-result': '#D8E9A8',
        '--console-error': '#dd6759',
        '--console-warn': '#c8a830',
        '--console-log': '#68b858',
        '--console-prompt': '#4E9F3D',
        '--scrollbar-track': '#191A19',
        '--scrollbar-thumb': '#1E5128',
        '--scrollbar-thumb-hover': '#2a6a38',
        '--gutter': '#1E5128',
        '--gutter-active': '#4E9F3D',
        '--statusbar-bg': '#141514',
        '--statusbar-text': '#6f8a55',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '6f8a55', fontStyle: 'italic' },
          { token: 'keyword', foreground: '4E9F3D' },
          { token: 'string', foreground: 'D8E9A8' },
          { token: 'number', foreground: '68b858' },
          { token: 'variable', foreground: 'D8E9A8' },
          { token: 'function', foreground: 'c8a830' },
          { token: 'type', foreground: '68b858' },
          { token: 'tag', foreground: 'd85946' },
          { token: 'attribute.name', foreground: 'c8a830' },
          { token: 'attribute.value', foreground: 'D8E9A8' },
        ],
        colors: {
          'editor.background': '#191A19',
          'editor.foreground': '#D8E9A8',
          'editorLineNumber.foreground': '#1E5128',
          'editorLineNumber.activeForeground': '#708858',
          'editor.selectionBackground': '#1E5128',
          'editor.selectionHighlightBackground': '#1e2420',
          'editorCursor.foreground': '#4E9F3D',
          'editorWhitespace.foreground': '#1E5128',
          'editor.lineHighlightBackground': '#1e2420',
          'editorIndentGuide.background': '#1E5128',
          'editorIndentGuide.activeBackground': '#2a6a38',
        },
      },
    },
    'high-contrast-dark': {
      label: 'High Contrast',
      type: 'dark',
      swatches: ['#000000', '#FFFFFF', '#FFFF00', '#00FFFF'],
      tokens: {
        '--bg-base': '#000000',
        '--bg-surface': '#000000',
        '--bg-surface-alt': '#0a0a0a',
        '--bg-elevated': '#1a1a1a',
        '--bg-hover': '#333333',
        '--bg-active': '#444444',
        '--bg-input': '#0a0a0a',
        '--bg-pill': '#333333',
        '--border': '#FFFFFF',
        '--border-subtle': '#888888',
        '--border-input': '#FFFFFF',
        '--text': '#FFFFFF',
        '--text-secondary': '#FFFFFF',
        '--text-muted': '#CCCCCC',
        '--text-faint': '#AAAAAA',
        '--text-heading': '#FFFFFF',
        '--text-on-accent': '#000000',
        '--accent': '#FFFF00',
        '--accent-hover': '#FFD700',
        '--accent-light': '#FFFF66',
        '--accent-text': '#ffff00',
        '--success': '#00FF00',
        '--success-hover': '#33FF33',
        '--danger': '#FF0000',
        '--danger-hover': '#FF3333',
        '--danger-text': '#ff2424',
        '--warning': '#FFFF00',
        '--console-command': '#00FF00',
        '--console-result': '#FFFFFF',
        '--console-error': '#ff2424',
        '--console-warn': '#FFFF00',
        '--console-log': '#00FFFF',
        '--console-prompt': '#FFFF00',
        '--scrollbar-track': '#000000',
        '--scrollbar-thumb': '#666666',
        '--scrollbar-thumb-hover': '#999999',
        '--gutter': '#666666',
        '--gutter-active': '#FFFF00',
        '--statusbar-bg': '#000000',
        '--statusbar-text': '#FFFF00',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '888888', fontStyle: 'italic' },
          { token: 'keyword', foreground: 'FFFF00' },
          { token: 'string', foreground: '00FF00' },
          { token: 'number', foreground: '00FFFF' },
          { token: 'variable', foreground: 'FFFFFF' },
          { token: 'function', foreground: 'FFD700' },
          { token: 'type', foreground: '00FFFF' },
          { token: 'tag', foreground: 'FF6600' },
          { token: 'attribute.name', foreground: 'FFD700' },
          { token: 'attribute.value', foreground: '00FF00' },
        ],
        colors: {
          'editor.background': '#000000',
          'editor.foreground': '#FFFFFF',
          'editorLineNumber.foreground': '#888888',
          'editorLineNumber.activeForeground': '#FFFF00',
          'editor.selectionBackground': '#444444',
          'editor.selectionHighlightBackground': '#333333',
          'editorCursor.foreground': '#FFFF00',
          'editorWhitespace.foreground': '#444444',
          'editor.lineHighlightBackground': '#1a1a1a',
          'editorIndentGuide.background': '#333333',
          'editorIndentGuide.activeBackground': '#666666',
        },
      },
    },
    'high-contrast-light': {
      label: 'High Contrast',
      type: 'light',
      swatches: ['#FFFFFF', '#000000', '#0000CC', '#CC0000'],
      tokens: {
        '--bg-base': '#FFFFFF',
        '--bg-surface': '#FFFFFF',
        '--bg-surface-alt': '#F5F5F5',
        '--bg-elevated': '#FFFFFF',
        '--bg-hover': '#E0E0E0',
        '--bg-active': '#CCCCCC',
        '--bg-input': '#FFFFFF',
        '--bg-pill': '#E0E0E0',
        '--border': '#000000',
        '--border-subtle': '#666666',
        '--border-input': '#000000',
        '--text': '#000000',
        '--text-secondary': '#000000',
        '--text-muted': '#333333',
        '--text-faint': '#555555',
        '--text-heading': '#000000',
        '--text-on-accent': '#FFFFFF',
        '--accent': '#0000CC',
        '--accent-hover': '#0000FF',
        '--accent-light': '#3333FF',
        '--accent-text': '#0000cc',
        '--success': '#006600',
        '--success-hover': '#008800',
        '--danger': '#CC0000',
        '--danger-hover': '#FF0000',
        '--danger-text': '#cc0000',
        '--warning': '#996600',
        '--console-command': '#006600',
        '--console-result': '#000000',
        '--console-error': '#CC0000',
        '--console-warn': '#996600',
        '--console-log': '#0000CC',
        '--console-prompt': '#0000CC',
        '--scrollbar-track': '#FFFFFF',
        '--scrollbar-thumb': '#888888',
        '--scrollbar-thumb-hover': '#555555',
        '--gutter': '#888888',
        '--gutter-active': '#0000CC',
        '--statusbar-bg': '#F0F0F0',
        '--statusbar-text': '#000000',
      },
      editor: {
        rules: [
          { token: 'comment', foreground: '555555', fontStyle: 'italic' },
          { token: 'keyword', foreground: '0000CC' },
          { token: 'string', foreground: '006600' },
          { token: 'number', foreground: 'CC0000' },
          { token: 'variable', foreground: '000000' },
          { token: 'function', foreground: '660066' },
          { token: 'type', foreground: '0066CC' },
          { token: 'tag', foreground: 'CC0000' },
          { token: 'attribute.name', foreground: '660066' },
          { token: 'attribute.value', foreground: '006600' },
        ],
        colors: {
          'editor.background': '#FFFFFF',
          'editor.foreground': '#000000',
          'editorLineNumber.foreground': '#555555',
          'editorLineNumber.activeForeground': '#000000',
          'editor.selectionBackground': '#ADD6FF',
          'editor.selectionHighlightBackground': '#E0E0E0',
          'editorCursor.foreground': '#000000',
          'editorWhitespace.foreground': '#CCCCCC',
          'editor.lineHighlightBackground': '#F5F5F5',
          'editorIndentGuide.background': '#CCCCCC',
          'editorIndentGuide.activeBackground': '#888888',
        },
      },
    },
  };

  // Constants for common status messages
  static MESSAGES = {
    runningCode: 'Running code...',
    ready: 'Ready',
  };

  static FRAME_PROTOCOL = {
    maxMessagesPerSecond: 100,
    maxArgs: 20,
    maxDepth: 8,
    maxNodes: 2000,
    maxEntries: 100,
    maxStringLength: 10000,
    consoleMethods: new Set([
      'log',
      'error',
      'warn',
      'info',
      'table',
      'dir',
      'clear',
      'group-start',
      'group-collapsed',
      'group-end',
    ]),
  };

  static SHARE_LIMITS = {
    maxHashLength: 20000,
    maxCompressedBytes: 15000,
    maxDecodedBytes: 1000000,
    maxFiles: 50,
    maxPathLength: 240,
    maxFileBytes: 200000,
    maxTotalBytes: 1000000,
    languages: new Set([
      'javascript', 'jsx', 'typescript', 'tsx', 'html', 'css',
      'preact-jsx', 'lit', 'svelte', 'vue', 'solid-jsx',
      'json', 'markdown', 'plaintext',
    ]),
  };

  constructor() {
    this.editor = null;
    this.consoleEngine = window.consoleEngine;
    this.htmlRenderer = window.htmlRenderer;

    // Initialize unified state management
    this.stateManager = new StateManager();
    this.setupStateSubscriptions();

    // Load state from StateManager
    this.themeMode =
      this.stateManager.getState('preferences.themeMode') || 'dark';
    this.darkPalette =
      this.stateManager.getState('preferences.darkPalette') || 'deep-navy';
    this.lightPalette =
      this.stateManager.getState('preferences.lightPalette') || 'botanical';
    this.currentPalette = this.resolveActivePalette();
    this.isDarkTheme =
      JSConsoleApp.PALETTES[this.currentPalette]?.type === 'dark';

    this.currentFile =
      this.stateManager.getState('session.openFile') || 'script.js';

    this.executeTimeout = null;
    this.isSwitchingTabs = false; // Flag to prevent execution during tab switches
    this.collapsedFolders = new Set();
    this._replCallbacks = new Map(); // Pending REPL result callbacks keyed by id
    this._frameMessageWindowStart = Date.now();
    this._frameMessageCount = 0;
    this._renderVersion = 0;
    this._scrollRevealIntent = 0;
    this._scrollRevealResetTimer = null;
    this._scrollRevealTouchY = null;
    this._scrollRevealBound = false;

    // Loop protection always starts enabled by default (no persistence)
    // The console engine constructor already sets this to true

    // Font size management
    const defaultFontSize = window.innerWidth <= 768 ? 12 : 14;
    this.currentFontSize =
      this.stateManager.getState('preferences.fontSize') || defaultFontSize;
    this.minFontSize = 10;
    this.maxFontSize = 24;

    this.initializeApp();
  }

  setupStateSubscriptions() {
    // Subscribe to state changes for automatic UI updates
    this.stateManager.subscribe('state:changed:preferences.themeMode', () => {
      this.themeMode = this.stateManager.getState('preferences.themeMode');
      this.currentPalette = this.resolveActivePalette();
      this.isDarkTheme =
        JSConsoleApp.PALETTES[this.currentPalette]?.type === 'dark';
      this.stateManager.setState(
        'preferences.theme',
        this.isDarkTheme ? 'dark' : 'light',
      );
      this.applyTheme();
      this.renderPalettePickerState();
    });

    this.stateManager.subscribe('state:changed:preferences.darkPalette', () => {
      this.darkPalette = this.stateManager.getState('preferences.darkPalette');
      if (this.isDarkTheme) {
        this.currentPalette = this.darkPalette;
        this.applyTheme();
        this.renderPalettePickerState();
      }
    });

    this.stateManager.subscribe(
      'state:changed:preferences.lightPalette',
      () => {
        this.lightPalette = this.stateManager.getState(
          'preferences.lightPalette',
        );
        if (!this.isDarkTheme) {
          this.currentPalette = this.lightPalette;
          this.applyTheme();
          this.renderPalettePickerState();
        }
      },
    );

    this.stateManager.subscribe('state:changed:session.openFile', (data) => {
      this.currentFile = data.value;
    });

    this.stateManager.subscribe('state:changed:session.template', () => {
      this.updateTemplateName();
    });

    this.stateManager.subscribe('state:changed:files', () => {
      this.renderFileTabs();
    });
  }

  async initializeApp() {
    // Apply basic UI state before initializing editor (but not Monaco theme yet)
    this.applyUITheme(); // New method for non-Monaco UI elements
    this.renderFileTabs(); // Set initial file tabs state
    this.ensureTemplate();
    this.updateTemplateName();

    await this.initializeMonacoEditor();

    // Apply complete theme including Monaco editor after editor is ready
    this.applyTheme();

    this.setupEventListeners();
    this.setupTabSwitching();
    this.initializeSplitPane();
    this.setupNewFileButton();
    this.setupMobileFileDrawer();
    this.setupToolbarMore();
    this.setupPalettePicker();
    this.setupDragDrop();
    this.setupIntentionalScrollReveal();
    this.checkEmbedMode();
    this.showWelcomeMessage();
    this.setupHeaderControls();

    // Ensure theme icon is correct
    this.updateThemeToggleIcon();

    // Dispatch event to signal app is fully initialized
    document.dispatchEvent(new CustomEvent('appInitialized'));

    // Pre-warm brotli WASM in the background so it's ready before the user clicks Share
    getBrotli().catch(() => {});

    // Load shared project from URL if present
    this.loadFromURL().then((loaded) => {
      if (!loaded) {
        // Show welcome picker on first visit, otherwise render normally
        if (this.isFirstVisit()) {
          this.showWelcomePicker();
        } else {
          this.render();
        }
      }
    });
  }

  async initializeMonacoEditor() {
    return new Promise((resolve) => {
      require(['vs/editor/editor.main'], () => {
        // Store monaco reference for later use
        this.monaco = monaco;

        // Configure JS/TS language services (JSX, libs, ambient types) before
        // any model is created so completions are available on first paint.
        this.configureMonacoLanguageServices();

        const files = this.stateManager.getState('files') || [];
        const currentFileObj = files.find((f) => f.path === this.currentFile);
        const initialContent = currentFileObj ? currentFileObj.content : '';
        const rawLanguage = currentFileObj
          ? currentFileObj.language
          : 'javascript';
        const initialLanguage = this.monacoLanguage(rawLanguage);

        this.editor = monaco.editor.create(
          document.getElementById('monaco-editor'),
          {
            value: initialContent,
            language: initialLanguage,
            theme: 'custom-palette',
            fontSize: this.currentFontSize,
            fontFamily: "'Consolas', monospace", // Use only reliable system font
            fontLigatures: false,
            fontWeight: 'normal',
            letterSpacing: 0,
            lineHeight: 1.4,
            minimap: { enabled: false },
            automaticLayout: true,
            scrollBeyondLastLine: false,
            wordWrap: 'on',
            accessibilitySupport: 'off',
            lineNumbers: 'on',
            folding: true,
            contextmenu: true,
            selectOnLineNumbers: true,
            disableLayerHinting: true,
            roundedSelection: false,
            smoothScrolling: false,
            cursorBlinking: 'solid',
            cursorSmoothCaretAnimation: false,
          },
        );

        // Define custom themes from current palette
        const palette = JSConsoleApp.PALETTES[this.currentPalette];
        const base = palette.type === 'dark' ? 'vs-dark' : 'vs';
        this.monaco.editor.defineTheme('custom-palette', {
          base,
          inherit: true,
          rules: palette.editor.rules,
          colors: palette.editor.colors,
        });

        // Apply Monaco editor theme immediately after creation
        this.monaco.editor.setTheme('custom-palette');

        // Ensure theme sticks with a small delay (Monaco sometimes resets themes)
        setTimeout(() => {
          if (this.monaco && this.editor) {
            this.monaco.editor.setTheme('custom-palette');
          }
        }, 100);

        // Setup editor shortcuts
        this.editor.addCommand(
          monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
          () => {
            this.runEditorCode();
          },
        );

        this.editor.addCommand(
          monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF,
          () => {
            this.formatEditorCode();
          },
        );

        // Shift+Alt+F — standard format shortcut (Prettier)
        this.editor.addCommand(
          monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF,
          () => {
            this.formatEditorCode();
          },
        );

        // Ctrl+S — save current file and render
        this.editor.addCommand(
          monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS,
          () => {
            this.saveAndRender();
          },
        );

        // Setup auto-run on content change
        this.editor.onDidChangeModelContent(() => {
          this.handleEditorChange();
        });

        // Scroll passthrough: if editor has no scrollable content, wheel over
        // it scrolls the page instead of being swallowed by Monaco
        this.setupEditorScrollPassthrough();

        resolve();
      });
    });
  }

  /**
   * Configure Monaco's TypeScript/JavaScript language services so users get
   * meaningful completions for the framework starter templates.
   *
   * What this enables:
   *  - JSX (preserve mode) for both .js and .ts models, so `<div/>` parses.
   *  - ESNext target + DOM lib, NodeJs module resolution.
   *  - Quiet diagnostics for URL imports (esm.sh) and isolated-module quirks
   *    that don't apply in this browser-only sketchpad.
   *  - Ambient declarations for the bare-specifier modules our import-map
   *    plugin handles at runtime: react, react-dom/client, preact,
   *    preact/hooks, vue, lit, solid-js, solid-js/web, svelte.
   *
   * The ambient stubs are intentionally minimal — they cover the surface area
   * exercised by the bundled starter templates (useState, createSignal, html,
   * LitElement, defineComponent, render, ref, etc.). Users who want full
   * fidelity can install Monaco's TypeScript Worker types separately; this
   * just removes the "no completions at all" cliff.
   */
  configureMonacoLanguageServices() {
    if (!this.monaco) return;
    const ts = this.monaco.languages.typescript;
    if (!ts) return;

    const compilerOptions = {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.NodeJs,
      jsx: ts.JsxEmit.Preserve,
      allowJs: true,
      checkJs: false,
      allowNonTsExtensions: true,
      allowSyntheticDefaultImports: true,
      esModuleInterop: true,
      isolatedModules: false,
      noEmit: true,
      skipLibCheck: true,
      strict: false,
      lib: ['esnext', 'dom', 'dom.iterable'],
    };

    ts.javascriptDefaults.setCompilerOptions(compilerOptions);
    ts.typescriptDefaults.setCompilerOptions(compilerOptions);

    // Diagnostic codes we silence:
    //   2304 — Cannot find name 'X' (e.g. injected helpers $/$$)
    //   2307 — Cannot find module (URL imports like https://esm.sh/...)
    //   2792 — Cannot find module. Did you mean to set 'moduleResolution'...
    //   1375 — top-level 'await' outside module
    //   2580 — Cannot find name 'require'
    const diagnosticsOptions = {
      noSemanticValidation: false,
      noSyntaxValidation: false,
      diagnosticCodesToIgnore: [2304, 2307, 2792, 1375, 2580],
    };
    ts.javascriptDefaults.setDiagnosticsOptions(diagnosticsOptions);
    ts.typescriptDefaults.setDiagnosticsOptions(diagnosticsOptions);

    // Eager model sync so completions are ready immediately after typing
    ts.javascriptDefaults.setEagerModelSync(true);
    ts.typescriptDefaults.setEagerModelSync(true);

    this._registerAmbientFrameworkTypes();
  }

  /**
   * Register minimal ambient .d.ts content for the framework bare-specifiers
   * supported by the build pipeline's import-map plugin. The declarations are
   * registered against both javascriptDefaults and typescriptDefaults so they
   * apply to .js, .jsx, .ts, and .tsx models alike.
   */
  _registerAmbientFrameworkTypes() {
    const ts = this.monaco.languages.typescript;
    if (!ts) return;

    // prettier-ignore
    const libs = [
      {
        path: 'file:///node_modules/@types/react/index.d.ts',
        content: `
declare module 'react' {
  export type Key = string | number;
  export type ReactNode = any;
  export interface FC<P = {}> { (props: P & { children?: ReactNode }): any; }
  export type SetStateAction<S> = S | ((prev: S) => S);
  export type Dispatch<A> = (value: A) => void;
  export function useState<S>(initial: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  export function useEffect(effect: () => void | (() => void), deps?: any[]): void;
  export function useMemo<T>(factory: () => T, deps: any[]): T;
  export function useCallback<T extends (...a: any[]) => any>(cb: T, deps: any[]): T;
  export function useRef<T = any>(initial?: T): { current: T };
  export function useReducer<S, A>(r: (s: S, a: A) => S, init: S): [S, Dispatch<A>];
  export function useContext<T>(ctx: any): T;
  export function createContext<T>(defaultValue: T): any;
  export function memo<T>(component: T): T;
  export function forwardRef<T, P>(render: (p: P, ref: any) => any): any;
  export const Fragment: any;
  export const StrictMode: any;
  export function createElement(type: any, props?: any, ...children: any[]): any;
  const React: { useState: typeof useState; useEffect: typeof useEffect; createElement: typeof createElement; Fragment: typeof Fragment; };
  export default React;
}
declare module 'react-dom' {
  export function render(node: any, container: any): void;
  const ReactDOM: any;
  export default ReactDOM;
}
declare module 'react-dom/client' {
  export function createRoot(container: Element | null): { render(node: any): void; unmount(): void };
  const ReactDOMClient: any;
  export default ReactDOMClient;
}
declare namespace JSX {
  interface IntrinsicElements { [elem: string]: any; }
  interface Element {}
}
`,
      },
      {
        path: 'file:///node_modules/preact/index.d.ts',
        content: `
declare module 'preact' {
  export function h(type: any, props?: any, ...children: any[]): any;
  export function render(vnode: any, parent: Element): void;
  export const Fragment: any;
  export class Component<P = {}, S = {}> {
    props: P; state: S;
    setState(s: Partial<S> | ((s: S) => Partial<S>)): void;
    render(): any;
  }
}
declare module 'preact/hooks' {
  export function useState<S>(initial: S | (() => S)): [S, (v: S | ((p: S) => S)) => void];
  export function useEffect(effect: () => void | (() => void), deps?: any[]): void;
  export function useMemo<T>(factory: () => T, deps: any[]): T;
  export function useCallback<T extends (...a: any[]) => any>(cb: T, deps: any[]): T;
  export function useRef<T = any>(initial?: T): { current: T };
  export function useReducer<S, A>(r: (s: S, a: A) => S, init: S): [S, (a: A) => void];
  export function useContext<T>(ctx: any): T;
}
`,
      },
      {
        path: 'file:///node_modules/vue/index.d.ts',
        content: `
declare module 'vue' {
  export interface Ref<T = any> { value: T; }
  export function ref<T>(value: T): Ref<T>;
  export function reactive<T extends object>(target: T): T;
  export function computed<T>(getter: () => T): Ref<T>;
  export function watch(source: any, cb: (n: any, o: any) => void, options?: any): () => void;
  export function watchEffect(effect: () => void): () => void;
  export function onMounted(cb: () => void): void;
  export function onUnmounted(cb: () => void): void;
  export function onUpdated(cb: () => void): void;
  export function nextTick(cb?: () => void): Promise<void>;
  export function defineComponent(options: any): any;
  export function defineProps<T = any>(): T;
  export function defineEmits<T = any>(): T;
  export function createApp(rootComponent: any, rootProps?: any): {
    mount(selector: string | Element): any;
    unmount(): void;
    use(plugin: any, ...options: any[]): any;
    component(name: string, def?: any): any;
    provide(key: any, value: any): any;
  };
  export function h(type: any, props?: any, children?: any): any;
  export const Fragment: any;
  export const Teleport: any;
  export const Suspense: any;
}
`,
      },
      {
        path: 'file:///node_modules/lit/index.d.ts',
        content: `
declare module 'lit' {
  export function html(strings: TemplateStringsArray, ...values: any[]): any;
  export function css(strings: TemplateStringsArray, ...values: any[]): any;
  export function svg(strings: TemplateStringsArray, ...values: any[]): any;
  export class LitElement extends HTMLElement {
    static properties: Record<string, any>;
    static styles: any;
    requestUpdate(): void;
    update(changed: Map<string, any>): void;
    render(): any;
    connectedCallback(): void;
    disconnectedCallback(): void;
    updated(changed: Map<string, any>): void;
    firstUpdated(changed: Map<string, any>): void;
  }
  export const nothing: unique symbol;
}
declare module 'lit/decorators.js' {
  export function customElement(name: string): (cls: any) => any;
  export function property(opts?: any): (proto: any, name: string) => void;
  export function state(): (proto: any, name: string) => void;
  export function query(selector: string): (proto: any, name: string) => void;
}
`,
      },
      {
        path: 'file:///node_modules/solid-js/index.d.ts',
        content: `
declare module 'solid-js' {
  export type Accessor<T> = () => T;
  export type Setter<T> = (v: T | ((p: T) => T)) => T;
  export function createSignal<T>(value: T): [Accessor<T>, Setter<T>];
  export function createSignal<T>(): [Accessor<T | undefined>, Setter<T | undefined>];
  export function createEffect(fn: () => void): void;
  export function createMemo<T>(fn: () => T): Accessor<T>;
  export function createResource<T>(fetcher: () => Promise<T>): [Accessor<T | undefined>, { refetch(): void }];
  export function onMount(cb: () => void): void;
  export function onCleanup(cb: () => void): void;
  export function batch<T>(fn: () => T): T;
  export function untrack<T>(fn: () => T): T;
  export const Show: any;
  export const For: any;
  export const Switch: any;
  export const Match: any;
  export const Suspense: any;
  export const ErrorBoundary: any;
}
declare module 'solid-js/web' {
  export function render(component: () => any, element: Element): () => void;
  export function hydrate(component: () => any, element: Element): () => void;
  export function template(html: string): () => any;
}
declare module 'solid-js/store' {
  export function createStore<T extends object>(state: T): [T, (...args: any[]) => void];
  export function produce<T>(fn: (s: T) => void): (s: T) => T;
}
`,
      },
      {
        path: 'file:///node_modules/svelte/index.d.ts',
        content: `
declare module 'svelte' {
  export function onMount(cb: () => void | (() => void)): void;
  export function onDestroy(cb: () => void): void;
  export function beforeUpdate(cb: () => void): void;
  export function afterUpdate(cb: () => void): void;
  export function tick(): Promise<void>;
  export function createEventDispatcher<T = any>(): (event: string, detail?: T) => void;
  export function getContext<T>(key: any): T;
  export function setContext<T>(key: any, ctx: T): T;
}
declare module 'svelte/store' {
  export interface Readable<T> { subscribe(run: (value: T) => void): () => void; }
  export interface Writable<T> extends Readable<T> {
    set(value: T): void;
    update(updater: (value: T) => T): void;
  }
  export function writable<T>(value?: T): Writable<T>;
  export function readable<T>(value: T, start?: (set: (v: T) => void) => void | (() => void)): Readable<T>;
  export function derived<T>(stores: any, fn: any, initial?: T): Readable<T>;
  export function get<T>(store: Readable<T>): T;
}
declare module 'svelte/motion' {
  export function tweened<T>(value?: T, opts?: any): any;
  export function spring<T>(value?: T, opts?: any): any;
}
declare module 'svelte/transition' {
  export function fade(node: Element, params?: any): any;
  export function slide(node: Element, params?: any): any;
  export function fly(node: Element, params?: any): any;
  export function scale(node: Element, params?: any): any;
}
`,
      },
      {
        path: 'file:///node_modules/__js-console-globals.d.ts',
        content: `
// Globals injected by the JS Console iframe runtime (helpers + ergonomic shims)
declare function $<E extends Element = Element>(selector: string): E | null;
declare function $$<E extends Element = Element>(selector: string): E[];
declare function help(): void;
`,
      },
    ];

    for (const { path, content } of libs) {
      try {
        ts.javascriptDefaults.addExtraLib(content, path);
        ts.typescriptDefaults.addExtraLib(content, path);
      } catch (_) {
        // addExtraLib throws if the same path is registered twice — safe to ignore
      }
    }
  }

  setupEditorScrollPassthrough() {
    this.addScrollPassthrough(document.getElementById('monaco-editor'), () => {
      if (!this.editor) return false;
      const scrollHeight = this.editor.getScrollHeight();
      const layoutHeight = this.editor.getLayoutInfo().height;
      return scrollHeight > layoutHeight;
    });

    this.addScrollPassthrough(document.getElementById('console-log'), (el) => {
      return el.scrollHeight > el.clientHeight;
    });
  }

  addScrollPassthrough(el, isScrollableFn) {
    if (!el) return;
    el.addEventListener(
      'wheel',
      (e) => {
        if (!isScrollableFn(el)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          window.scrollBy({ top: e.deltaY, left: 0 });
        }
      },
      { passive: false, capture: true },
    );
  }

  setupEventListeners() {
    // Prevent buttons in toolbars from keeping their focus active state after click
    document
      .querySelectorAll('.app-toolbar, .secondary-toolbar')
      .forEach((toolbar) => {
        if (!toolbar) return;
        toolbar.addEventListener('click', (e) => {
          const btn = e.target.closest('button');
          if (btn) {
            // Add a tiny delay to allow default action, then remove the focus state
            setTimeout(() => btn.blur(), 10);
          }
        });
      });

    // Emergency stop
    document.getElementById('emergency-stop').addEventListener('click', () => {
      this.emergencyStop();
    });

    // Format button
    document.getElementById('format-code').addEventListener('click', () => {
      this.formatEditorCode();
    });

    // Clear buttons
    document.querySelectorAll('.mobile-clear-btn').forEach((button) => {
      button.addEventListener('click', () => {
        const target = button.dataset.tabTarget;
        if (target === 'console') {
          this.consoleEngine.clearOutput();
        } else if (target === 'render') {
          this.htmlRenderer.clear();
        }
      });
    });

    // Theme palette picker
    document.getElementById('toggle-theme').addEventListener('click', (e) => {
      this.openPalettePickerNear(e.currentTarget);
    });

    // Global keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      // Ctrl+P — Quick Open
      if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
        e.preventDefault();
        this.openQuickOpen();
      }
      // Ctrl+S — Save and render (when editor not focused)
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        this.saveAndRender();
      }
    });

    // Window resize
    window.addEventListener('resize', () => {
      if (this.editor) {
        this.editor.layout();
      }
    });

    // Listen for console messages and REPL results from iframe
    window.addEventListener('message', (event) => {
      if (!event.data || typeof event.data !== 'object') return;

      // Only trust messages from our preview iframe; ignore embedders, popups, etc.
      const iframe = this.htmlRenderer?.renderFrame;
      if (!iframe || event.source !== iframe.contentWindow) return;

      // The source WindowProxy survives iframe navigation. Require the
      // capability generated with the current preview document as well.
      if (event.data.token !== this.htmlRenderer.frameToken) return;
      if (!this._allowFrameMessage()) return;

      if (event.data.type === 'console') {
        const { method, args } = event.data;
        if (
          !JSConsoleApp.FRAME_PROTOCOL.consoleMethods.has(method) ||
          !Array.isArray(args) ||
          args.length > JSConsoleApp.FRAME_PROTOCOL.maxArgs
        ) {
          return;
        }
        if (
          !this.consoleEngine ||
          typeof this.consoleEngine.addOutput !== 'function'
        ) {
          return;
        }

        // console.clear() from iframe wipes the parent panel.
        if (method === 'clear') {
          this.consoleEngine.clearOutput();
          return;
        }

        try {
          const parsedArgs = args.map((arg) => this._deserializeValue(arg));
          this.consoleEngine.addOutput(method, parsedArgs);
        } catch (_) {
          this.consoleEngine.addOutput('warn', [
            'Discarded an invalid preview-console message.',
          ]);
        }
      }

      if (event.data.type === 'repl-result') {
        const { id, isError, kind, value } = event.data;
        if (typeof id !== 'string' || id.length > 128 || typeof isError !== 'boolean') {
          return;
        }
        const callback = this._replCallbacks.get(id);
        if (!callback) return;
        this._replCallbacks.delete(id);
        callback();

        if (isError) {
          this.consoleEngine.addOutput('error', [value]);
          return;
        }
        if (kind === 'undefined') return;

        try {
          const parsed = kind === 'rich' ? this._deserializeValue(value) : value;
          this.consoleEngine.addOutput('result', [parsed]);
        } catch (_) {
          this.consoleEngine.addOutput('error', ['REPL returned an invalid value.']);
        }
      }
    });
  }

  _allowFrameMessage() {
    const now = Date.now();
    if (now - this._frameMessageWindowStart >= 1000) {
      this._frameMessageWindowStart = now;
      this._frameMessageCount = 0;
    }
    if (
      this._frameMessageCount >=
      JSConsoleApp.FRAME_PROTOCOL.maxMessagesPerSecond
    ) {
      return false;
    }
    this._frameMessageCount++;
    return true;
  }

  _deserializeValue(serialized) {
    if (!serialized || typeof serialized !== 'object' || !serialized.__type) {
      if (typeof serialized === 'string') {
        return serialized.slice(0, JSConsoleApp.FRAME_PROTOCOL.maxStringLength);
      }
      if (
        serialized === null ||
        typeof serialized === 'number' ||
        typeof serialized === 'boolean'
      ) {
        return serialized;
      }
      throw new Error('Unsupported preview value');
    }

    const limits = JSConsoleApp.FRAME_PROTOCOL;
    const refMap = new Map();
    let nodes = 0;

    const stringValue = (value) =>
      String(value ?? '').slice(0, limits.maxStringLength);

    const resolve = (node, depth = 0) => {
      if (!node || typeof node !== 'object' || !node.__type) {
        if (typeof node === 'string') return stringValue(node);
        if (node === null || typeof node === 'number' || typeof node === 'boolean') {
          return node;
        }
        throw new Error('Invalid preview value node');
      }
      if (++nodes > limits.maxNodes || depth > limits.maxDepth) {
        return '[Preview value truncated]';
      }

      switch (node.__type) {
        case 'null':
          return null;
        case 'undefined':
          return undefined;
        case 'string':
          return stringValue(node.__value);
        case 'number':
          return typeof node.__value === 'number' ? node.__value : 0;
        case 'boolean':
          return typeof node.__value === 'boolean' ? node.__value : false;
        case 'function':
          return stringValue(node.__value);
        case 'symbol':
          return stringValue(node.__value);
        case 'bigint':
          return stringValue(node.__value);
        case 'error': {
          const errData = node.__value && typeof node.__value === 'object' ? node.__value : {};
          const err = new Error(stringValue(errData.message));
          err.name = stringValue(errData.name || 'Error');
          if (errData.stack) err.stack = stringValue(errData.stack);
          return err;
        }
        case 'date':
          return new Date(stringValue(node.__value));
        case 'regexp':
          return new RegExp(
            stringValue(node.__value?.source),
            stringValue(node.__value?.flags).replace(/[^dgimsuvy]/g, ''),
          );
        case 'dom':
          return stringValue(node.__value);
        case 'circular':
          return refMap.get(node.__ref) ?? '[Circular]';
        case 'accessor':
        case 'truncated':
          return stringValue(node.__value);
        case 'map': {
          const map = new Map();
          refMap.set(node.__id ?? -1, map);
          if (Array.isArray(node.__value)) {
            node.__value.slice(0, limits.maxEntries).forEach((entry) => {
              if (!Array.isArray(entry) || entry.length !== 2) return;
              map.set(resolve(entry[0], depth + 1), resolve(entry[1], depth + 1));
            });
          }
          return map;
        }
        case 'set': {
          const set = new Set();
          refMap.set(node.__id ?? -1, set);
          if (Array.isArray(node.__value)) {
            node.__value.slice(0, limits.maxEntries).forEach((v) => {
              set.add(resolve(v, depth + 1));
            });
          }
          return set;
        }
        case 'typedarray': {
          const allowedCtors = new Set([
            'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array',
            'Uint16Array', 'Int32Array', 'Uint32Array', 'Float32Array',
            'Float64Array', 'BigInt64Array', 'BigUint64Array',
          ]);
          const values = Array.isArray(node.__value)
            ? node.__value.slice(0, limits.maxEntries)
            : [];
          const Ctor = allowedCtors.has(node.__ctor) ? globalThis[node.__ctor] : Array;
          return new Ctor(values);
        }
        case 'array': {
          const arr = [];
          if (node.__id !== undefined) refMap.set(node.__id, arr);
          if (Array.isArray(node.__value)) {
            node.__value.slice(0, limits.maxEntries).forEach((v, i) => {
              arr[i] = resolve(v, depth + 1);
            });
          }
          return arr;
        }
        case 'object': {
          const obj = Object.create(null);
          if (node.__id !== undefined) refMap.set(node.__id, obj);
          if (Array.isArray(node.__value)) {
            node.__value.slice(0, limits.maxEntries).forEach((entry) => {
              if (entry && typeof entry === 'object' && 'key' in entry) {
                const key = stringValue(entry.key);
                if (!['__proto__', 'prototype', 'constructor'].includes(key)) {
                  obj[key] = resolve(entry.value, depth + 1);
                }
              }
            });
          }
          return obj;
        }
        default:
          return stringValue(node.__value);
      }
    };

    return resolve(serialized);
  }

  setupTabSwitching() {
    const mobileTabButtons = document.querySelectorAll('.mobile-tab-button');

    mobileTabButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const targetTab = button.dataset.tab;
        this.switchToOutputTab(targetTab);
      });
    });

    // Set initial mobile panel state on load
    this.initMobilePanelLayout();

    // Restore desktop layout when viewport grows beyond mobile breakpoint
    window.addEventListener('resize', () => this.handleMobileResize());
  }

  initMobilePanelLayout() {
    if (window.innerWidth > 768) return;
    this.switchToOutputTab('editor');
  }

  handleMobileResize() {
    const editorSection = document.getElementById('editor-section');
    const outputSection = document.getElementById('output-section');
    if (!editorSection || !outputSection) return;

    if (window.innerWidth > 768) {
      // Restore side-by-side desktop layout
      editorSection.classList.remove('mobile-panel-hidden');
      outputSection.classList.remove('output-collapsed');
      if (this.editor) {
        const savedSize = this.stateManager.getState('preferences.fontSize');
        if (!savedSize) this.editor.updateOptions({ fontSize: 14 });
        this.editor.layout();
      }
    } else {
      // Shrink editor font for mobile if no user preference is saved
      if (this.editor && !this.stateManager.getState('preferences.fontSize')) {
        this.editor.updateOptions({ fontSize: 12 });
      }
      // If neither nor both are in mobile state, reset to editor view
      const editorHidden = editorSection.classList.contains(
        'mobile-panel-hidden',
      );
      const outputCollapsed =
        outputSection.classList.contains('output-collapsed');
      if (editorHidden === outputCollapsed) {
        this.switchToOutputTab('editor');
      }
    }
  }

  switchToOutputTab(targetTab) {
    const mobileTabButtons = document.querySelectorAll('.mobile-tab-button');
    const outputPanels = document.querySelectorAll('.output-panel');
    const mobileClearButtons = document.querySelectorAll('.mobile-clear-btn');
    const editorSection = document.getElementById('editor-section');
    const outputSection = document.getElementById('output-section');
    const isMobile = window.innerWidth <= 768;

    // Update active tab button state
    mobileTabButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === targetTab);
    });

    // Handle mobile panel visibility toggling
    if (isMobile && editorSection && outputSection) {
      if (targetTab === 'editor') {
        editorSection.classList.remove('mobile-panel-hidden');
        outputSection.classList.add('output-collapsed');
        mobileClearButtons.forEach((btn) => (btn.style.display = 'none'));
        requestAnimationFrame(() => {
          if (this.editor) this.editor.layout();
        });
        return;
      }
      editorSection.classList.add('mobile-panel-hidden');
      outputSection.classList.remove('output-collapsed');
    }

    // Update clear button visibility
    mobileClearButtons.forEach((clearBtn) => {
      clearBtn.style.display =
        clearBtn.dataset.tabTarget === targetTab ? 'inline-flex' : 'none';
    });

    // Update active output panel
    outputPanels.forEach((panel) => {
      panel.classList.remove('active');

      if (targetTab === 'console' && panel.id === 'console-output') {
        panel.classList.add('active');
      } else if (targetTab === 'render' && panel.id === 'html-render') {
        panel.classList.add('active');
        this.render();
      }
    });
  }

  runEditorCode() {
    const code = this.editor.getValue();
    if (!code.trim()) return;

    // Persist current editor buffer so the pipeline sees the latest source.
    const files = this.stateManager.getState('files') || [];
    const currentFileIdx = files.findIndex((f) => f.path === this.currentFile);
    if (currentFileIdx !== -1) {
      files[currentFileIdx].content = code;
      this.stateManager.setState('files', files);
    }

    this.updateStatus(JSConsoleApp.MESSAGES.runningCode);
    this.consoleEngine.addOutput('command', [`▶ Running ${this.currentFile}`]);

    // All execution flows through the sandboxed iframe pipeline. No more
    // parent-window `new Function`.
    this.render();
    this.updateStatus(JSConsoleApp.MESSAGES.ready);
  }

  async formatEditorCode() {
    if (!this.editor) return;

    const code = this.editor.getValue();
    const files = this.stateManager.getState('files') || [];
    const currentFileObj = files.find((f) => f.path === this.currentFile);
    const language = currentFileObj ? currentFileObj.language : 'javascript';

    // Use Prettier if available for proper multi-language formatting
    if (
      typeof prettier !== 'undefined' &&
      typeof prettierPlugins !== 'undefined'
    ) {
      try {
        const parserMap = {
          javascript: { parser: 'babel', plugins: [prettierPlugins.babel] },
          html: { parser: 'html', plugins: [prettierPlugins.html] },
          css: { parser: 'css', plugins: [prettierPlugins.postcss] },
        };
        const config = parserMap[language];
        if (config) {
          const formatted = await prettier.format(code, {
            ...config,
            printWidth: 80,
            tabWidth: 2,
            semi: true,
            singleQuote: true,
          });
          this.editor.setValue(formatted);
          this.updateStatus('Code formatted');
          return;
        }
      } catch (err) {
        this.consoleEngine.addOutput('warn', [`Format failed: ${err.message}`]);
      }
    }

    // Fallback to Monaco's built-in formatter
    this.editor.getAction('editor.action.formatDocument').run();
  }

  /** Monaco language id used to highlight one of the project's languages. */
  monacoLanguage(language) {
    const monacoLangMap = {
      jsx: 'javascript',
      tsx: 'typescript',
      'preact-jsx': 'javascript',
      'solid-jsx': 'javascript',
      lit: 'javascript',
      svelte: 'html',
      vue: 'html',
    };
    return monacoLangMap[language] || language;
  }

  switchFile(filePath) {
    if (!this.editor) return;

    // Close mobile file drawer when selecting a file
    if (window.innerWidth <= 960) {
      this.closeFileDrawer();
    }

    // Set flag to prevent auto-run during tab switch
    this.isSwitchingTabs = true;

    const files = this.stateManager.getState('files') || [];

    // Save current code content before switching
    if (this.currentFile) {
      const currentCode = this.editor.getValue();
      const currentFileIdx = files.findIndex(
        (f) => f.path === this.currentFile,
      );

      if (currentFileIdx !== -1) {
        files[currentFileIdx].content = currentCode;
        // Save to state manager
        this.stateManager.setState('files', files);
      }
    }

    // Find the new file
    const newFile = files.find((f) => f.path === filePath);
    if (!newFile) {
      this.isSwitchingTabs = false;
      return;
    }

    // Update UI active state on tabs
    document.querySelectorAll('.language-tab[data-path]').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.path === filePath);
    });
    document
      .querySelectorAll('.sidebar-file-item[data-path]')
      .forEach((tab) => {
        tab.classList.toggle('active', tab.dataset.path === filePath);
      });

    // Update Monaco editor language
    const model = this.editor.getModel();
    if (this.monaco) {
      this.monaco.editor.setModelLanguage(
        model,
        this.monacoLanguage(newFile.language),
      );
    }

    this.editor.setValue(newFile.content);

    // Update current file
    this.currentFile = filePath;

    // Save file preference to state manager
    this.stateManager.setState('session.openFile', filePath);

    // Clear the flag after a short delay to allow setValue to complete
    setTimeout(() => {
      this.isSwitchingTabs = false;
    }, 100);
  }

  /**
   * Open a file whose stored content was just replaced. Unlike switchFile, this
   * does not first save the editor's text, which would overwrite that content
   * when the same file is already open.
   */
  switchFileFresh(filePath) {
    this.currentFile = null;
    this.switchFile(filePath);
  }

  render() {
    // Take a snapshot and associate it with this render. Compiler loading is
    // asynchronous, so an older request must never replace a newer preview.
    const files = (this.stateManager.getState('files') || []).map((file) => ({
      path: file.path,
      language: file.language,
      content: file.content,
    }));
    if (!window.buildPipeline || !window.htmlRenderer) return;
    const renderVersion = ++this._renderVersion;

    // Lazy-load compilers for frameworks that need them
    const needsCompiler = files.find((f) =>
      ['svelte', 'vue', 'solid-jsx'].includes(f.language),
    );
    if (needsCompiler) {
      window.buildPipeline.ensureCompilers(files).then(() => {
        if (renderVersion === this._renderVersion) {
          this._executeRender(files, renderVersion);
        }
      }).catch((err) => {
        if (renderVersion === this._renderVersion) {
          const message = `Failed to load compiler: ${err.message}`;
          this.consoleEngine.addOutput('error', [`[Build] ${message}`]);
          window.htmlRenderer.updateFrame({
            html: '',
            css: '',
            js: '',
            errors: [{ path: needsCompiler.path, message }],
          });
        }
      });
      return;
    }

    this._executeRender(files, renderVersion);
  }

  _executeRender(files, renderVersion = this._renderVersion) {
    if (renderVersion !== this._renderVersion) return;
    try {
      this.showEmergencyStop();
      const loopProtection = !!this.consoleEngine?.getLoopProtection?.();
      const payload = window.buildPipeline.process(files, { loopProtection });

      // Report any build errors to the console panel
      if (payload.errors.length > 0) {
        payload.errors.forEach((e) => {
          this.consoleEngine.addOutput('error', [
            `[Build] ${e.path}: ${e.message}`,
          ]);
        });
      }

      if (renderVersion === this._renderVersion) {
        window.htmlRenderer.updateFrame(payload);
      }
    } catch (err) {
      this.consoleEngine.addOutput('error', [
        `[Build] Internal error: ${err.message}`,
      ]);
    } finally {
      if (renderVersion === this._renderVersion) {
        this.hideEmergencyStop();
        this.updateShareButton();
      }
    }
  }

  saveAndRender() {
    if (!this.editor) return;
    const files = this.stateManager.getState('files') || [];
    const currentFileIdx = files.findIndex((f) => f.path === this.currentFile);
    if (currentFileIdx !== -1) {
      files[currentFileIdx].content = this.editor.getValue();
      this.stateManager.setState('files', files);
    }
    this.render();
    this.updateStatus('Saved');
  }

  updateShareButton() {
    const btn = document.getElementById('header-share');
    if (!btn) return;
    const files = this.stateManager.getState('files') || [];
    btn.disabled = files.length === 0;
    btn.title = 'Share Code';
  }

  togglePalettePicker() {
    const btn = document.getElementById('toggle-theme');
    this.openPalettePickerNear(btn);
  }

  openPalettePickerNear(anchorEl) {
    const picker = document.getElementById('palette-picker');
    if (!picker) return;
    if (!picker.hidden) {
      picker.hidden = true;
      return;
    }
    picker.hidden = false;
    if (anchorEl) {
      const rect = anchorEl.getBoundingClientRect();
      picker.style.top = `${rect.bottom + 4}px`;
      picker.style.left = `${Math.max(10, rect.right - 180)}px`;
      picker.style.right = 'auto';
    }
  }

  resolveActivePalette() {
    if (this.themeMode === 'system') {
      const prefersDark = window.matchMedia(
        '(prefers-color-scheme: dark)',
      ).matches;
      return prefersDark ? this.darkPalette : this.lightPalette;
    }
    return this.themeMode === 'dark' ? this.darkPalette : this.lightPalette;
  }

  setupPalettePicker() {
    const picker = document.getElementById('palette-picker');
    if (!picker) return;

    const list = picker.querySelector('.palette-list');
    list.innerHTML = '';

    // Mode selector
    const modeBar = document.createElement('div');
    modeBar.className = 'palette-mode-bar';
    ['dark', 'light', 'system'].forEach((mode) => {
      const btn = document.createElement('button');
      btn.className = `palette-mode-btn${mode === this.themeMode ? ' active' : ''}`;
      btn.dataset.mode = mode;
      btn.textContent = mode.charAt(0).toUpperCase() + mode.slice(1);
      btn.addEventListener('click', () => this.switchMode(mode));
      modeBar.appendChild(btn);
    });
    list.appendChild(modeBar);

    // Palette items container (rebuilt on mode change)
    const palettesContainer = document.createElement('div');
    palettesContainer.className = 'palette-items';
    list.appendChild(palettesContainer);
    this.renderPaletteItems();

    // Close when clicking outside
    document.addEventListener('click', (e) => {
      if (
        !picker.hidden &&
        !picker.contains(e.target) &&
        !e.target.closest('#toggle-theme') &&
        !e.target.closest('#tm-theme')
      ) {
        picker.hidden = true;
      }
    });

    // System preference listener
    window
      .matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', () => {
        if (this.themeMode === 'system') {
          this.currentPalette = this.resolveActivePalette();
          this.isDarkTheme =
            JSConsoleApp.PALETTES[this.currentPalette]?.type === 'dark';
          this.stateManager.setState(
            'preferences.theme',
            this.isDarkTheme ? 'dark' : 'light',
          );
          this.applyTheme();
          this.renderPalettePickerState();
        }
      });
  }

  renderPaletteItems() {
    const container = document.querySelector('.palette-items');
    if (!container) return;
    container.innerHTML = '';

    let activeType = this.themeMode;
    if (activeType === 'system') {
      activeType = window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
    }
    this.renderPaletteGroup(container, activeType);
  }

  renderPaletteGroup(container, type) {
    const entries = Object.entries(JSConsoleApp.PALETTES).filter(
      ([, p]) => p.type === type,
    );
    const activePaletteForType =
      type === 'dark' ? this.darkPalette : this.lightPalette;
    for (const [id, palette] of entries) {
      const btn = document.createElement('button');
      btn.className = `palette-option${id === activePaletteForType ? ' active' : ''}`;
      btn.dataset.palette = id;
      btn.dataset.type = type;
      btn.setAttribute('aria-label', `Switch to ${palette.label} theme`);
      btn.innerHTML = `
        <span class="palette-swatches">
          ${palette.swatches.map((c) => `<span class="palette-swatch" style="background:${c}"></span>`).join('')}
        </span>
        <span class="palette-label">${palette.label}</span>`;
      btn.addEventListener('click', () => this.switchPalette(id));
      container.appendChild(btn);
    }
  }

  renderPalettePickerState() {
    document.querySelectorAll('.palette-mode-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === this.themeMode);
    });
    this.renderPaletteItems();
  }

  switchMode(mode) {
    this.themeMode = mode;
    this.stateManager.setState('preferences.themeMode', mode);
    this.currentPalette = this.resolveActivePalette();
    this.isDarkTheme =
      JSConsoleApp.PALETTES[this.currentPalette]?.type === 'dark';
    this.stateManager.setState(
      'preferences.theme',
      this.isDarkTheme ? 'dark' : 'light',
    );
    this.applyTheme();
    this.renderPalettePickerState();
  }

  switchPalette(id) {
    const palette = JSConsoleApp.PALETTES[id];
    if (!palette) return;

    if (palette.type === 'dark') {
      this.darkPalette = id;
      this.stateManager.setState('preferences.darkPalette', id);
    } else {
      this.lightPalette = id;
      this.stateManager.setState('preferences.lightPalette', id);
    }

    if (this.themeMode === 'system') {
      // Stay in system mode — resolve which palette is active based on OS preference
      this.currentPalette = this.resolveActivePalette();
    } else {
      // Switch mode to match the selected palette's type and apply immediately
      this.themeMode = palette.type;
      this.stateManager.setState('preferences.themeMode', palette.type);
      this.currentPalette = id;
    }

    this.isDarkTheme =
      JSConsoleApp.PALETTES[this.currentPalette]?.type === 'dark';
    this.stateManager.setState(
      'preferences.theme',
      this.isDarkTheme ? 'dark' : 'light',
    );
    this.applyTheme();

    this.renderPalettePickerState();
    document.getElementById('palette-picker').hidden = true;
    this.updateStatus(`Switched to ${palette.label} theme`);
  }

  applyUITheme() {
    if (this.isDarkTheme) {
      document.body.classList.add('dark-theme');
    } else {
      document.body.classList.remove('dark-theme');
    }

    // Apply CSS custom properties from palette on body (inline styles beat both :root and body.dark-theme)
    const palette = JSConsoleApp.PALETTES[this.currentPalette];
    if (palette) {
      for (const [prop, value] of Object.entries(palette.tokens)) {
        document.body.style.setProperty(prop, value);
      }
    }

    this.updateThemeToggleIcon();
  }

  updateThemeToggleIcon() {
    const themeButton = document.getElementById('toggle-theme');
    if (!themeButton || typeof lucide === 'undefined') return;

    const iconElement =
      themeButton.querySelector('i') || themeButton.querySelector('svg');
    if (!iconElement) return;

    const iconName = this.isDarkTheme ? 'sun' : 'moon';
    iconElement.remove();
    const newIcon = document.createElement('i');
    newIcon.setAttribute('data-lucide', iconName);
    themeButton.appendChild(newIcon);
    if (lucide.createIcons) {
      lucide.createIcons({ nodes: [newIcon] });
    }
  }

  applyTheme() {
    this.applyUITheme();

    if (this.editor && this.monaco) {
      try {
        const palette = JSConsoleApp.PALETTES[this.currentPalette];
        const base = palette.type === 'dark' ? 'vs-dark' : 'vs';
        this.monaco.editor.defineTheme('custom-palette', {
          base,
          inherit: true,
          rules: palette.editor.rules,
          colors: palette.editor.colors,
        });
        this.monaco.editor.setTheme('custom-palette');
      } catch (error) {
        console.warn('Failed to update Monaco editor theme:', error);
      }
    }

    if (this.htmlRenderer && this.htmlRenderer.renderFrame) {
      this.htmlRenderer.renderFrame.style.backgroundColor = this.isDarkTheme
        ? '#161b22'
        : '#ffffff';
    }
  }

  // Example path for the new-file inputs, in the kind of file the project uses
  exampleFilePath(folder = 'components/') {
    const files = this.stateManager.getState('files') || [];
    const extension = files
      .map((f) => f.path.match(/\.(jsx|tsx|svelte|vue|ts)$/i)?.[1].toLowerCase())
      .find(Boolean);
    return `${folder}Button.${extension || 'js'}`;
  }

  setupNewFileButton() {
    const sidebarBtn = document.getElementById('sidebar-new-file-btn');
    const form = document.getElementById('new-file-form');
    const input = document.getElementById('new-file-name');
    if (!sidebarBtn || !form || !input) return;

    const show = () => {
      input.placeholder = this.exampleFilePath();
      form.hidden = false;
      input.value = '';
      input.focus();
    };

    const hide = () => {
      form.hidden = true;
      input.value = '';
    };

    sidebarBtn.addEventListener('click', show);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hide();
    });
    input.addEventListener('blur', () => {
      if (!input.value.trim()) hide();
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const rawName = input.value.trim();
      if (!rawName) return;
      if (!this.stateManager.isSafeFilePath(rawName)) {
        this.consoleEngine.addOutput('warn', [
          'Use a relative file path without "." or ".." segments.',
        ]);
        hide();
        return;
      }

      const files = this.stateManager.getState('files') || [];

      if (files.find((f) => f.path === rawName)) {
        this.consoleEngine.addOutput('warn', [
          `File "${rawName}" already exists.`,
        ]);
        hide();
        return;
      }

      const language = window.BuildPipeline.languageForPath(rawName, files);
      const newFile = { path: rawName, language, content: '' };
      files.push(newFile);
      this.stateManager.setState('files', files);

      hide();
      this.switchFile(rawName);
    });

    // Mobile new-file button in the language-tabs bar — triggers the same form
    const mobileNewFileBtn = document.getElementById('mobile-new-file-btn');
    mobileNewFileBtn?.addEventListener('click', () => {
      // Scroll to the form and show it
      show();
      // Ensure sidebar form is visible by opening drawer if on mobile
      if (window.innerWidth <= 960) {
        this.openFileDrawer();
      }
    });
  }

  setupMobileFileDrawer() {
    const sidebar = document.getElementById('file-sidebar');
    const overlay = document.getElementById('mobile-drawer-overlay');
    const toggleBtn = document.getElementById('mobile-files-btn');
    if (!sidebar || !overlay || !toggleBtn) return;

    toggleBtn.addEventListener('click', () => this.toggleFileDrawer());
    overlay.addEventListener('click', () => this.closeFileDrawer());
  }

  openFileDrawer() {
    const sidebar = document.getElementById('file-sidebar');
    const overlay = document.getElementById('mobile-drawer-overlay');
    sidebar?.classList.add('drawer-open');
    overlay?.classList.add('active');
    document
      .getElementById('mobile-files-btn')
      ?.setAttribute('aria-expanded', 'true');
  }

  closeFileDrawer() {
    const sidebar = document.getElementById('file-sidebar');
    const overlay = document.getElementById('mobile-drawer-overlay');
    sidebar?.classList.remove('drawer-open');
    overlay?.classList.remove('active');
    document
      .getElementById('mobile-files-btn')
      ?.setAttribute('aria-expanded', 'false');
  }

  toggleFileDrawer() {
    const sidebar = document.getElementById('file-sidebar');
    if (sidebar?.classList.contains('drawer-open')) {
      this.closeFileDrawer();
    } else {
      this.openFileDrawer();
    }
  }

  setupToolbarMore() {
    const moreBtn = document.getElementById('toolbar-more-btn');
    const morePanel = document.getElementById('toolbar-more-panel');
    if (!moreBtn || !morePanel) return;

    let iconsInitialized = false;

    const openPanel = () => {
      morePanel.hidden = false;
      moreBtn.setAttribute('aria-expanded', 'true');
      moreBtn.classList.add('icon-btn--active'); // Keep the main button lit up to indicate the panel is open

      // Ensure Lucide has rendered icons the first time the panel is shown
      if (!iconsInitialized) {
        iconsInitialized = true;
        if (typeof lucide !== 'undefined' && lucide.createIcons) {
          lucide.createIcons({
            nodes: Array.from(morePanel.querySelectorAll('[data-lucide]')),
          });
        }
      }
    };

    const closePanel = () => {
      morePanel.hidden = true;
      moreBtn.setAttribute('aria-expanded', 'false');
      moreBtn.classList.remove('icon-btn--active');
    };

    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      morePanel.hidden ? openPanel() : closePanel();
    });

    // Direct action wiring — stopPropagation prevents the document close handler firing first
    const action = (id, fn) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        // Blur to prevent the button from remaining in an active focus state when clicked
        btn.blur();
        fn();
      });
    };

    action('tm-theme', () =>
      this.openPalettePickerNear(document.getElementById('tm-theme')),
    );
    action('tm-font-increase', () => this.increaseFontSize());
    action('tm-font-decrease', () => this.decreaseFontSize());
    action('tm-download', () => this.downloadCode());
    action('tm-share', () => this.shareCode());
    action('tm-fullscreen', () => this.toggleFullscreenPreview());
    action('tm-settings', () => this.openSettingsModal());
    action('tm-shortcuts', () => this.openShortcutsModal());
    action('tm-help', () => this.consoleEngine?.context?.help());
    action('tm-loop-protection', () => {
      this.toggleLoopProtection();
      // Sync active state with real button
      const src = document.getElementById('header-loop-protection');
      const tm = document.getElementById('tm-loop-protection');
      if (src && tm) {
        tm.classList.toggle(
          'icon-btn--active',
          src.classList.contains('icon-btn--active'),
        );
        tm.classList.toggle(
          'icon-btn--inactive',
          src.classList.contains('icon-btn--inactive'),
        );
      }
    });

    // Keep loop-protection active state in sync on load
    const syncLoopState = () => {
      const src = document.getElementById('header-loop-protection');
      const tm = document.getElementById('tm-loop-protection');
      if (!src || !tm) return;
      new MutationObserver(() => {
        tm.classList.toggle(
          'icon-btn--active',
          src.classList.contains('icon-btn--active'),
        );
        tm.classList.toggle(
          'icon-btn--inactive',
          src.classList.contains('icon-btn--inactive'),
        );
      }).observe(src, { attributes: true, attributeFilter: ['class'] });
    };
    syncLoopState();
  }

  initializeSplitPane() {
    const getClientX = (e) => (e.touches ? e.touches[0].clientX : e.clientX);

    // Editor / Output Split
    const editorSection = document.getElementById('editor-section');
    const outputSection = document.getElementById('output-section');
    const splitGutter = document.getElementById('split-gutter');
    if (editorSection && outputSection && splitGutter) {
      const savedSize = this.stateManager.getState('session.paneSize') ?? 50;
      editorSection.style.flexBasis = `${savedSize}%`;

      let splitDragging = false;
      let splitStartX = 0;
      let splitStartBasis = savedSize;

      const onSplitStart = (e) => {
        splitDragging = true;
        splitStartX = getClientX(e);
        splitStartBasis = parseFloat(editorSection.style.flexBasis) || 50;
        splitGutter.classList.add('dragging');
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
      };

      const onSplitMove = (e) => {
        if (!splitDragging) return;
        const container = editorSection.parentElement;
        const totalWidth = container.clientWidth;
        const delta = getClientX(e) - splitStartX;
        const newBasis = Math.min(
          85,
          Math.max(15, splitStartBasis + (delta / totalWidth) * 100),
        );
        editorSection.style.flexBasis = `${newBasis}%`;
        if (this.editor) this.editor.layout();
      };

      const onSplitEnd = () => {
        if (!splitDragging) return;
        splitDragging = false;
        splitGutter.classList.remove('dragging');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        const finalSize = parseFloat(editorSection.style.flexBasis) || 50;
        this.stateManager.setState('session.paneSize', finalSize);
      };

      splitGutter.addEventListener('mousedown', onSplitStart);
      splitGutter.addEventListener('touchstart', onSplitStart, {
        passive: true,
      });
      document.addEventListener('mousemove', onSplitMove);
      document.addEventListener('touchmove', onSplitMove, { passive: true });
      document.addEventListener('mouseup', onSplitEnd);
      document.addEventListener('touchend', onSplitEnd);
    }

    // Sidebar / Workspace Split
    const sidebar = document.getElementById('file-sidebar');
    const sidebarGutter = document.getElementById('sidebar-gutter');
    if (sidebar && sidebarGutter) {
      const savedSidebarSize =
        this.stateManager.getState('session.sidebarSize') ?? 200;
      sidebar.style.flexBasis = `${savedSidebarSize}px`;

      let sidebarDragging = false;
      let sidebarStartX = 0;
      let sidebarStartBasis = savedSidebarSize;

      const onSidebarStart = (e) => {
        sidebarDragging = true;
        sidebarStartX = getClientX(e);
        sidebarStartBasis = parseFloat(sidebar.style.flexBasis) || 200;
        sidebarGutter.classList.add('dragging');
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
      };

      const onSidebarMove = (e) => {
        if (!sidebarDragging) return;
        const delta = getClientX(e) - sidebarStartX;
        const newBasis = Math.min(
          400,
          Math.max(140, sidebarStartBasis + delta),
        );
        sidebar.style.flexBasis = `${newBasis}px`;
        if (this.editor) this.editor.layout();
      };

      const onSidebarEnd = () => {
        if (!sidebarDragging) return;
        sidebarDragging = false;
        sidebarGutter.classList.remove('dragging');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        const finalSize = parseFloat(sidebar.style.flexBasis) || 200;
        this.stateManager.setState('session.sidebarSize', finalSize);
      };

      sidebarGutter.addEventListener('mousedown', onSidebarStart);
      sidebarGutter.addEventListener('touchstart', onSidebarStart, {
        passive: true,
      });
      document.addEventListener('mousemove', onSidebarMove);
      document.addEventListener('touchmove', onSidebarMove, { passive: true });
      document.addEventListener('mouseup', onSidebarEnd);
      document.addEventListener('touchend', onSidebarEnd);
    }
  }

  renderFileTabs() {
    const mobileFileTabsContainer = document.getElementById('mobile-file-tabs');
    const sidebarFileList = document.getElementById('sidebar-file-list');
    if (!mobileFileTabsContainer && !sidebarFileList) return;

    const langIconMap = {
      javascript: 'code-2',
      jsx: 'atom',
      typescript: 'code-2',
      tsx: 'atom',
      'solid-jsx': 'atom',
      'preact-jsx': 'atom',
      svelte: 'component',
      vue: 'component',
      lit: 'component',
      html: 'globe',
      css: 'paintbrush',
      json: 'braces',
      markdown: 'file-text',
      plaintext: 'file',
    };
    const langLabelMap = {
      javascript: 'JavaScript',
      jsx: 'JSX',
      typescript: 'TypeScript',
      tsx: 'TSX',
      html: 'HTML',
      css: 'CSS',
    };

    const files = this.stateManager.getState('files') || [];
    const newFileForm = sidebarFileList?.querySelector('#new-file-form');

    if (mobileFileTabsContainer) mobileFileTabsContainer.innerHTML = '';

    if (sidebarFileList) {
      sidebarFileList.innerHTML = '';
      if (newFileForm) sidebarFileList.appendChild(newFileForm);
    }

    // Build folder tree from file paths
    const tree = {};
    files.forEach((file) => {
      const parts = file.path.split('/');
      const fileName = parts.pop();
      let node = tree;
      parts.forEach((folder) => {
        if (!node[folder]) node[folder] = {};
        node = node[folder];
      });
      node['__files__'] = node['__files__'] || [];
      node['__files__'].push({ ...file, displayName: fileName });
    });

    // Mobile tabs — flat list
    if (mobileFileTabsContainer) {
      files.forEach((file) => {
        const icon = langIconMap[file.language] || 'file';
        const btn = document.createElement('button');
        btn.className = `language-tab${file.path === this.currentFile ? ' active' : ''}`;
        btn.dataset.path = file.path;
        btn.setAttribute('aria-label', `${file.path} editor`);
        btn.innerHTML = `
          <span class="tab-icon" aria-hidden="true"><i data-lucide="${icon}"></i></span>
          <div class="tab-content">
            <span class="tab-filename"></span>
          </div>`;
        btn.querySelector('.tab-filename').textContent = file.path;
        btn.addEventListener('click', () => this.switchFile(file.path));
        mobileFileTabsContainer.appendChild(btn);
      });
    }

    // Sidebar — folder tree
    if (sidebarFileList) {
      const renderTree = (node, container, depth = 0, parentPath = '') => {
        // Render folders first (sorted alphabetically)
        Object.keys(node)
          .filter((k) => k !== '__files__')
          .sort((a, b) => a.localeCompare(b))
          .forEach((folderName) => {
            const folderPath = parentPath
              ? `${parentPath}/${folderName}`
              : folderName;
            const isCollapsed = this.collapsedFolders.has(folderPath);
            const folderEl = document.createElement('div');
            folderEl.className = `sidebar-folder${isCollapsed ? ' collapsed' : ''}`;

            const folderBtn = document.createElement('button');
            folderBtn.className = 'sidebar-folder-toggle';
            folderBtn.style.setProperty('--depth', depth);
            folderBtn.setAttribute('aria-expanded', String(!isCollapsed));
            folderBtn.innerHTML = `
            <span class="folder-chevron" aria-hidden="true"><i data-lucide="chevron-down"></i></span>
            <span class="sidebar-file-icon" aria-hidden="true"><i data-lucide="folder" class="folder-closed"></i><i data-lucide="folder-open" class="folder-opened"></i></span>
            <span class="sidebar-folder-name"></span>`;
            folderBtn.querySelector('.sidebar-folder-name').textContent =
              folderName;
            folderBtn.addEventListener('click', () => {
              const nowCollapsed = folderEl.classList.toggle('collapsed');
              folderBtn.setAttribute('aria-expanded', String(!nowCollapsed));
              if (nowCollapsed) {
                this.collapsedFolders.add(folderPath);
              } else {
                this.collapsedFolders.delete(folderPath);
              }
            });
            folderBtn.addEventListener('contextmenu', (e) =>
              this.showFolderContextMenu(e, folderPath),
            );

            const folderContent = document.createElement('div');
            folderContent.className = 'sidebar-folder-content';
            folderContent.style.setProperty('--depth', depth);
            renderTree(node[folderName], folderContent, depth + 1, folderPath);

            folderEl.appendChild(folderBtn);
            folderEl.appendChild(folderContent);
            container.appendChild(folderEl);
          });

        // Render files (sorted alphabetically)
        const nodeFiles = (node['__files__'] || [])
          .slice()
          .sort((a, b) => a.displayName.localeCompare(b.displayName));
        nodeFiles.forEach((file) => {
          const icon = langIconMap[file.language] || 'file';
          const btn = document.createElement('button');
          btn.className = `sidebar-file-item${file.path === this.currentFile ? ' active' : ''}`;
          btn.dataset.path = file.path;
          btn.style.setProperty('--depth', depth);
          btn.setAttribute('aria-label', `Open ${file.path}`);
          btn.innerHTML = `
            <span class="sidebar-file-icon" aria-hidden="true"><i data-lucide="${icon}"></i></span>
            <span class="sidebar-file-meta">
              <span class="sidebar-file-name"></span>
            </span>`;
          btn.querySelector('.sidebar-file-name').textContent =
            file.displayName;
          btn.addEventListener('click', () => this.switchFile(file.path));
          btn.addEventListener('contextmenu', (e) =>
            this.showFileContextMenu(e, file.path),
          );
          container.appendChild(btn);
        });
      };
      // Files line up with folder icons, past the space a chevron takes up
      sidebarFileList.classList.toggle(
        'has-folders',
        files.some((file) => file.path.includes('/')),
      );
      renderTree(tree, sidebarFileList);
    }

    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      lucide.createIcons();
    }
  }

  showFileContextMenu(e, filePath) {
    e.preventDefault();
    this.hideFileContextMenu();

    const menu = document.createElement('div');
    menu.className = 'file-context-menu';
    menu.innerHTML = `
      <button class="context-menu-item" data-action="rename">
        <i data-lucide="pencil" aria-hidden="true"></i> Rename
      </button>
      <button class="context-menu-item" data-action="duplicate">
        <i data-lucide="copy" aria-hidden="true"></i> Duplicate
      </button>
      <button class="context-menu-item context-menu-item--danger" data-action="delete">
        <i data-lucide="trash-2" aria-hidden="true"></i> Delete
      </button>`;

    menu.style.top = `${e.clientY}px`;
    menu.style.left = `${e.clientX}px`;
    document.body.appendChild(menu);

    // Reposition if off-screen
    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth)
      menu.style.left = `${window.innerWidth - rect.width - 4}px`;
    if (rect.bottom > window.innerHeight)
      menu.style.top = `${window.innerHeight - rect.height - 4}px`;

    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      lucide.createIcons();
    }

    menu
      .querySelector('[data-action="rename"]')
      .addEventListener('click', () => {
        this.hideFileContextMenu();
        this.startRenameFile(filePath);
      });

    menu
      .querySelector('[data-action="delete"]')
      .addEventListener('click', () => {
        this.hideFileContextMenu();
        this.deleteFile(filePath);
      });

    menu
      .querySelector('[data-action="duplicate"]')
      .addEventListener('click', () => {
        this.hideFileContextMenu();
        this.duplicateFile(filePath);
      });

    const closeHandler = (ev) => {
      if (!menu.contains(ev.target)) {
        this.hideFileContextMenu();
        document.removeEventListener('click', closeHandler, true);
      }
    };
    setTimeout(() => document.addEventListener('click', closeHandler, true), 0);
  }

  hideFileContextMenu() {
    document.querySelectorAll('.file-context-menu').forEach((m) => m.remove());
  }

  showFolderContextMenu(e, folderPath) {
    e.preventDefault();
    this.hideFileContextMenu();

    const menu = document.createElement('div');
    menu.className = 'file-context-menu';
    menu.innerHTML = `
      <button class="context-menu-item" data-action="new-file">
        <i data-lucide="file-plus" aria-hidden="true"></i> New File
      </button>
      <button class="context-menu-item context-menu-item--danger" data-action="delete-folder">
        <i data-lucide="trash-2" aria-hidden="true"></i> Delete Folder
      </button>`;

    menu.style.top = `${e.clientY}px`;
    menu.style.left = `${e.clientX}px`;
    document.body.appendChild(menu);

    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth)
      menu.style.left = `${window.innerWidth - rect.width - 4}px`;
    if (rect.bottom > window.innerHeight)
      menu.style.top = `${window.innerHeight - rect.height - 4}px`;

    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      lucide.createIcons();
    }

    menu
      .querySelector('[data-action="new-file"]')
      .addEventListener('click', () => {
        this.hideFileContextMenu();
        this.createFileInFolder(folderPath);
      });

    menu
      .querySelector('[data-action="delete-folder"]')
      .addEventListener('click', () => {
        this.hideFileContextMenu();
        this.deleteFolder(folderPath);
      });

    const closeHandler = (ev) => {
      if (!menu.contains(ev.target)) {
        this.hideFileContextMenu();
        document.removeEventListener('click', closeHandler, true);
      }
    };
    setTimeout(() => document.addEventListener('click', closeHandler, true), 0);
  }

  createFileInFolder(folderPath) {
    const fileName = prompt(
      `New file in ${folderPath}/\nTo add a subfolder, include it in the name, e.g. ${this.exampleFilePath('forms/')}`,
      'newfile.js',
    );
    if (!fileName || !fileName.trim()) return;

    const fullPath = `${folderPath}/${fileName.trim()}`;
    if (!this.stateManager.isSafeFilePath(fullPath)) {
      this.updateStatus('Use a relative file path without "." or ".." segments');
      return;
    }
    const files = this.stateManager.getState('files') || [];
    if (files.some((f) => f.path === fullPath)) {
      this.updateStatus(`File "${fullPath}" already exists`);
      return;
    }

    files.push({
      path: fullPath,
      language: window.BuildPipeline.languageForPath(fullPath, files),
      content: '',
    });
    this.stateManager.setState('files', files);
    this.renderFileTabs();
    this.switchFile(fullPath);
  }

  deleteFolder(folderPath) {
    const files = this.stateManager.getState('files') || [];
    const prefix = folderPath + '/';
    const folderFiles = files.filter((f) => f.path.startsWith(prefix));

    if (folderFiles.length === 0) return;
    if (
      !confirm(
        `Delete folder "${folderPath}" and its ${folderFiles.length} file(s)?`,
      )
    )
      return;

    const remaining = files.filter((f) => !f.path.startsWith(prefix));
    this.stateManager.setState('files', remaining);

    if (this.currentFile && this.currentFile.startsWith(prefix)) {
      const fallback = remaining[0]?.path || 'script.js';
      this.switchFile(fallback);
    }

    this.collapsedFolders.delete(folderPath);
    this.renderFileTabs();
  }

  startRenameFile(filePath) {
    const item = document.querySelector(
      `.sidebar-file-item[data-path="${CSS.escape(filePath)}"]`,
    );
    if (!item) return;

    // Replace the button with a div so the input is fully interactive
    const wrapper = document.createElement('div');
    wrapper.className = item.className;
    wrapper.style.cssText = item.style.cssText;
    const iconHTML = item.querySelector('.sidebar-file-icon').outerHTML;
    wrapper.innerHTML = `
      ${iconHTML}
      <span class="sidebar-file-meta">
        <input class="rename-input" type="text" spellcheck="false" />
      </span>`;
    wrapper.querySelector('.rename-input').value = filePath;
    item.replaceWith(wrapper);

    const input = wrapper.querySelector('.rename-input');
    input.focus();
    input.select();

    let committed = false;
    const commit = () => {
      if (committed) return;
      committed = true;
      const newPath = input.value.trim();
      if (!newPath || newPath === filePath) {
        this.renderFileTabs();
        return;
      }
      this.renameFile(filePath, newPath);
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commit();
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        committed = true;
        this.renderFileTabs();
      }
    });
    input.addEventListener('blur', commit);
  }

  renameFile(oldPath, newPath) {
    const files = this.stateManager.getState('files') || [];

    if (!this.stateManager.isSafeFilePath(newPath)) {
      this.consoleEngine.addOutput('warn', [
        'Use a relative file path without "." or ".." segments.',
      ]);
      this.renderFileTabs();
      return;
    }

    if (files.find((f) => f.path === newPath)) {
      this.consoleEngine.addOutput('warn', [
        `File "${newPath}" already exists.`,
      ]);
      this.renderFileTabs();
      return;
    }

    const file = files.find((f) => f.path === oldPath);
    if (!file) return;

    // Keep edits that the debounced save has not written yet
    const openFile = files.find((f) => f.path === this.currentFile);
    if (openFile && this.editor) openFile.content = this.editor.getValue();

    // Imports and HTML tags follow the file to its new name
    const changes = window.buildPipeline.renameReferences(files, oldPath, newPath);
    const language = window.BuildPipeline.languageForPath(newPath, files, file);
    files.forEach((f) => {
      if (changes.has(f.path)) f.content = changes.get(f.path);
    });
    file.path = newPath;
    file.language = language;

    this.stateManager.setState('files', files);

    if (openFile === file) {
      this.currentFile = newPath;
      this.stateManager.setState('session.openFile', newPath);
      if (this.editor && this.monaco) {
        this.monaco.editor.setModelLanguage(
          this.editor.getModel(),
          this.monacoLanguage(language),
        );
      }
    }
    // Reload the open file if its references were rewritten
    if (openFile && this.editor?.getValue() !== openFile.content) {
      this.switchFileFresh(openFile.path);
    }

    this.render();
    this.updateStatus(`Renamed to ${newPath}`);
  }

  deleteFile(filePath) {
    const files = this.stateManager.getState('files') || [];
    if (files.length <= 1) {
      this.consoleEngine.addOutput('warn', ['Cannot delete the last file.']);
      return;
    }

    const idx = files.findIndex((f) => f.path === filePath);
    if (idx === -1) return;

    files.splice(idx, 1);
    this.stateManager.setState('files', files);

    if (this.currentFile === filePath) {
      const nextFile = files[Math.min(idx, files.length - 1)];
      this.switchFile(nextFile.path);
    }

    this.updateStatus(`Deleted ${filePath}`);
  }

  showEmergencyStop() {
    const stopButton = document.getElementById('emergency-stop');
    if (stopButton) {
      stopButton.style.display = 'inline-block';
    }
  }

  hideEmergencyStop() {
    const stopButton = document.getElementById('emergency-stop');
    if (stopButton) {
      stopButton.style.display = 'none';
    }
  }

  handleEditorChange() {
    // Don't execute if we're currently switching tabs
    if (this.isSwitchingTabs) {
      return;
    }

    // Clear existing timeout
    if (this.executeTimeout) {
      clearTimeout(this.executeTimeout);
    }

    // Auto-execute all code after a short delay
    this.executeTimeout = setTimeout(() => {
      const currentCode = this.editor.getValue();

      // Always update file context and save to state
      const files = this.stateManager.getState('files') || [];
      const currentFileIdx = files.findIndex(
        (f) => f.path === this.currentFile,
      );

      if (currentFileIdx !== -1) {
        files[currentFileIdx].content = currentCode;
        this.stateManager.setState('files', files);
      }

      // Single render path: every language goes through the iframe pipeline.
      this.render();
    }, 500);
  }

  emergencyStop() {
    // Cancel any pending auto-execute debounce.
    if (this.executeTimeout) {
      clearTimeout(this.executeTimeout);
      this.executeTimeout = null;
    }

    // Tear down whatever is running inside the sandbox by replacing the
    // preview document with an empty one. This kills the iframe's timers,
    // intervals, RAFs, and event loops without touching any parent state
    // (auto-save, debounces, etc.).
    if (this.htmlRenderer) {
      this.htmlRenderer.clear();
      this.htmlRenderer.updateFrame({
        html: '',
        css: '',
        js: '',
        importMap: null,
        errors: [],
      });
    }

    this.updateStatus('🛑 Emergency stop activated!');
    this.hideEmergencyStop();
    this.consoleEngine.addOutput('warn', [
      '🛑 Emergency stop activated - Execution halted',
    ]);
  }

  /** Show the selected starter template in the status bar. */
  updateTemplateName() {
    const label = document.getElementById('template-name');
    if (!label) return;
    const key = this.stateManager.getState('session.template');
    const name = JSConsoleApp.templateName(key) || JSConsoleApp.templateName('blank');
    label.textContent = name;
    label.title = `Starter template: ${name}`;
  }

  static templateName(key) {
    if (key === 'blank') return 'Blank Project';
    return Object.hasOwn(JSConsoleApp.TEMPLATES, key)
      ? JSConsoleApp.TEMPLATES[key].name
      : null;
  }

  // Projects that don't say which template they use get the closest match
  ensureTemplate() {
    if (JSConsoleApp.templateName(this.stateManager.getState('session.template'))) return;
    this.stateManager.setState(
      'session.template',
      this.detectTemplate(this.stateManager.getState('files') || []),
    );
  }

  detectTemplate(files) {
    return detectTemplate(
      files,
      JSConsoleApp.TEMPLATES,
      StateManager.DEFAULT_STATE.files,
    );
  }

  updateStatus(message) {
    const statusText = document.getElementById('status-text');
    if (statusText) {
      statusText.textContent = message;
    }
  }

  showToast(message, { icon = 'check', duration = 2500 } = {}) {
    const existing = document.querySelector('.app-toast');
    if (existing) existing.remove();

    const iconSvg =
      icon === 'check'
        ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
             stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
             <polyline points="20 6 9 17 4 12"/>
           </svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
             stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
             <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/>
             <line x1="12" y1="16" x2="12.01" y2="16"/>
           </svg>`;

    const toast = document.createElement('div');
    toast.className = 'app-toast';
    toast.innerHTML = `<span class="toast-icon">${iconSvg}</span><span>${message}</span>`;
    document.body.appendChild(toast);

    const dismiss = () => {
      toast.classList.add('toast-leaving');
      toast.addEventListener('animationend', () => toast.remove(), {
        once: true,
      });
    };

    setTimeout(dismiss, duration);
  }

  setupIntentionalScrollReveal() {
    const appContainer = document.querySelector('.app-container');
    if (!appContainer || this._scrollRevealBound) return;
    this._scrollRevealBound = true;

    const SECTION_IDS = ['file-sidebar', 'editor-section', 'output-section'];

    const findContainingSection = (target) => {
      let el = target instanceof Element ? target : null;
      while (el && el !== appContainer) {
        if (SECTION_IDS.includes(el.id)) return el;
        el = el.parentElement;
      }
      return null;
    };

    const hasScrollableAncestor = (target, deltaY) => {
      let el = target instanceof Element ? target : null;
      while (el && el !== appContainer) {
        const { overflowY } = window.getComputedStyle(el);
        const isScrollable =
          /(auto|scroll|overlay)/.test(overflowY) &&
          el.scrollHeight > el.clientHeight + 1;

        if (isScrollable) {
          const atTop = el.scrollTop <= 0;
          const atBottom =
            el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
          if ((deltaY < 0 && !atTop) || (deltaY > 0 && !atBottom)) return true;
        }

        el = el.parentElement;
      }
      return false;
    };

    const hasScrollableInSection = (target, deltaY) => {
      const section = findContainingSection(target);
      if (!section) return false;
      for (const desc of section.querySelectorAll('*')) {
        const { overflowY } = window.getComputedStyle(desc);
        if (
          /(auto|scroll|overlay)/.test(overflowY) &&
          desc.scrollHeight > desc.clientHeight + 1
        ) {
          const atTop = desc.scrollTop <= 0;
          const atBottom =
            desc.scrollTop + desc.clientHeight >= desc.scrollHeight - 1;
          if ((deltaY < 0 && !atTop) || (deltaY > 0 && !atBottom)) return true;
        }
      }
      return false;
    };

    const canMonacoScrollInDirection = (target, deltaY) => {
      if (!this.editor) return false;
      const section = findContainingSection(target);
      if (!section || section.id !== 'editor-section') return false;
      const scrollTop = this.editor.getScrollTop();
      const scrollHeight = this.editor.getScrollHeight();
      const layoutHeight = this.editor.getLayoutInfo().height;
      if (deltaY > 0) return scrollTop + layoutHeight < scrollHeight - 1;
      if (deltaY < 0) return scrollTop > 0;
      return false;
    };

    const innerWillHandle = (target, deltaY) =>
      hasScrollableAncestor(target, deltaY) ||
      canMonacoScrollInDirection(target, deltaY);

    const zoneHasRoomToScroll = (target, deltaY) =>
      innerWillHandle(target, deltaY) || hasScrollableInSection(target, deltaY);

    const isInsideAppContainer = (target) => {
      let el = target instanceof Element ? target : null;
      while (el) {
        if (el === appContainer) return true;
        el = el.parentElement;
      }
      return false;
    };

    const resetReveal = () => {
      clearTimeout(this._scrollRevealResetTimer);
      this._scrollRevealIntent = 0;
      appContainer.style.setProperty('--page-reveal-offset', '0px');
    };

    const armReveal = (deltaY) => {
      this._scrollRevealIntent = Math.min(
        180,
        this._scrollRevealIntent + Math.min(Math.abs(deltaY), 48),
      );

      const offset = Math.min(18, this._scrollRevealIntent * 0.12);
      appContainer.style.setProperty('--page-reveal-offset', `${offset}px`);

      clearTimeout(this._scrollRevealResetTimer);
      if (this._scrollRevealIntent >= 140) {
        resetReveal();
        window.scrollTo({
          top: appContainer.offsetHeight - 8,
          behavior: 'smooth',
        });
        this.updateStatus('Showing details section');
        return;
      }

      this._scrollRevealResetTimer = setTimeout(resetReveal, 140);
    };

    window.addEventListener(
      'wheel',
      (event) => {
        if (!isInsideAppContainer(event.target) || !event.deltaY) return;

        if (window.scrollY > 8) {
          event.preventDefault();
          event.stopPropagation();
          window.scrollBy({ top: event.deltaY, left: 0, behavior: 'auto' });
          return;
        }

        if (innerWillHandle(event.target, event.deltaY)) {
          resetReveal();
          return;
        }

        if (
          event.deltaY > 0 &&
          hasScrollableInSection(event.target, event.deltaY)
        ) {
          event.preventDefault();
          event.stopPropagation();
          resetReveal();
          return;
        }

        if (event.deltaY > 0) {
          event.preventDefault();
          event.stopPropagation();
          armReveal(event.deltaY);
        } else {
          resetReveal();
        }
      },
      { passive: false, capture: true },
    );

    window.addEventListener(
      'touchstart',
      (event) => {
        if (!isInsideAppContainer(event.target)) return;
        this._scrollRevealTouchY = event.touches?.[0]?.clientY ?? null;
      },
      { passive: true, capture: true },
    );

    window.addEventListener(
      'touchmove',
      (event) => {
        if (
          !isInsideAppContainer(event.target) ||
          this._scrollRevealTouchY == null
        )
          return;

        const currentY =
          event.touches?.[0]?.clientY ?? this._scrollRevealTouchY;
        const deltaY = this._scrollRevealTouchY - currentY;
        this._scrollRevealTouchY = currentY;

        if (window.scrollY > 8) {
          event.preventDefault();
          event.stopPropagation();
          window.scrollBy({ top: deltaY, left: 0, behavior: 'auto' });
          return;
        }

        if (innerWillHandle(event.target, deltaY)) {
          resetReveal();
          return;
        }

        if (deltaY > 0 && hasScrollableInSection(event.target, deltaY)) {
          event.preventDefault();
          event.stopPropagation();
          resetReveal();
          return;
        }

        if (deltaY > 0) {
          event.preventDefault();
          event.stopPropagation();
          armReveal(deltaY);
        } else {
          resetReveal();
        }
      },
      { passive: false, capture: true },
    );

    window.addEventListener('touchend', resetReveal, {
      passive: true,
      capture: true,
    });
    window.addEventListener('mouseleave', resetReveal, { capture: true });
  }

  showWelcomeMessage() {
    // Add welcome message to console
    this.consoleEngine.addOutput('info', [
      'Welcome to Multi-Language Web Console!',
    ]);
    this.consoleEngine.addOutput('info', [
      'JavaScript → Console | HTML/CSS/JS → Output tab',
    ]);
    this.consoleEngine.addOutput('info', [
      'Switch tabs freely - HTML+CSS+JS work together seamlessly',
    ]);
    this.consoleEngine.addOutput('info', [
      'All code executes automatically as you type - powered by loop detection',
    ]);
    this.consoleEngine.addOutput('info', [
      "View complete web pages in the 'Output' tab",
    ]);
    this.consoleEngine.addOutput('info', [
      "Use 'Clear Render' to start fresh, 'Clear Console' for JS output",
    ]);
  }

  setupHeaderControls() {
    const headerHelp = document.getElementById('header-help');
    const headerFontIncrease = document.getElementById('header-font-increase');
    const headerFontDecrease = document.getElementById('header-font-decrease');
    const headerLoopProtection = document.getElementById(
      'header-loop-protection',
    );

    headerHelp?.addEventListener('click', () => {
      this.consoleEngine.printHelp();
    });

    headerFontIncrease?.addEventListener('click', () => {
      this.increaseFontSize();
    });

    headerFontDecrease?.addEventListener('click', () => {
      this.decreaseFontSize();
    });

    headerLoopProtection?.addEventListener('click', () => {
      this.toggleLoopProtection();
    });

    document
      .getElementById('header-download')
      ?.addEventListener('click', () => {
        this.downloadCode();
      });

    document.getElementById('header-share')?.addEventListener('click', () => {
      this.shareCode();
    });

    document
      .getElementById('header-templates')
      ?.addEventListener('click', () => {
        this.openTemplatesModal();
      });

    document
      .getElementById('header-fullscreen')
      ?.addEventListener('click', () => {
        this.toggleFullscreenPreview();
      });

    document
      .getElementById('header-settings')
      ?.addEventListener('click', () => {
        this.openSettingsModal();
      });

    document
      .getElementById('header-shortcuts')
      ?.addEventListener('click', () => {
        this.openShortcutsModal();
      });

    // Modal close buttons
    document.querySelectorAll('[data-dismiss="modal"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.closest('.modal-overlay')?.classList.remove('active');
      });
    });

    // Close modals on backdrop click
    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.classList.remove('active');
      });
    });

    // Close modals on Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        // A confirmation sits on top of the dialog that opened it
        const active = document.querySelectorAll('.modal-overlay.active');
        const confirmation = [...active].find(
          (m) => m.getAttribute('role') === 'alertdialog',
        );
        (confirmation ? [confirmation] : active).forEach((m) =>
          m.classList.remove('active'),
        );
      }
    });

    // Set initial loop protection button state
    this.updateLoopProtectionButton();

    // Setup Console REPL
    this.setupConsoleREPL();
  }

  openSettingsModal() {
    const modal = document.getElementById('settings-modal');
    if (!modal) return;

    // Populate current values
    const tabSize = this.editor?.getModel()?.getOptions()?.tabSize || 2;
    const wordWrap =
      this.stateManager.getState('preferences.wordWrap') || 'off';
    const fontSize = this.stateManager.getState('preferences.fontSize') || 14;
    const minimap = this.stateManager.getState('preferences.minimap') || false;
    const autoSave =
      this.stateManager.getState('session.autoSaveEnabled') ?? true;

    const tabSizeEl = document.getElementById('setting-tab-size');
    const wordWrapEl = document.getElementById('setting-word-wrap');
    const fontSizeEl = document.getElementById('setting-font-size');
    const minimapEl = document.getElementById('setting-minimap');
    const autoSaveEl = document.getElementById('setting-auto-save');

    if (tabSizeEl) tabSizeEl.value = tabSize;
    if (wordWrapEl) wordWrapEl.value = wordWrap;
    if (fontSizeEl) fontSizeEl.value = fontSize;
    if (minimapEl) minimapEl.value = String(minimap);
    if (autoSaveEl) autoSaveEl.value = String(autoSave);

    // Bind listener once, remove old one properly via stored reference
    if (!this._onSettingChange) {
      this._onSettingChange = () => {
        const newTabSize = parseInt(tabSizeEl?.value, 10) || 2;
        const newWordWrap = wordWrapEl?.value || 'off';
        const newFontSize = parseInt(fontSizeEl?.value, 10) || 14;
        const newMinimap = minimapEl?.value === 'true';
        const newAutoSave = autoSaveEl?.value === 'true';

        if (this.editor) {
          this.editor.updateOptions({
            tabSize: newTabSize,
            wordWrap: newWordWrap,
            fontSize: newFontSize,
            minimap: { enabled: newMinimap },
          });
        }

        this.currentFontSize = newFontSize;
        this.stateManager.setState('preferences.fontSize', newFontSize);
        this.stateManager.setState('preferences.wordWrap', newWordWrap);
        this.stateManager.setState('preferences.minimap', newMinimap);
        this.stateManager.setState('preferences.tabSize', newTabSize);
        this.stateManager.setState('session.autoSaveEnabled', newAutoSave);
      };

      modal.querySelectorAll('.settings-input').forEach((input) => {
        input.addEventListener('change', this._onSettingChange);
      });
    }

    modal.classList.add('active');
  }

  openShortcutsModal() {
    const modal = document.getElementById('shortcuts-modal');
    if (modal) modal.classList.add('active');
  }

  setupConsoleREPL() {
    const replInput = document.getElementById('console-repl-input');
    if (!replInput) return;

    const autocomplete = new AutocompleteManager(replInput, this.consoleEngine);

    replInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !autocomplete.isVisible) {
        e.preventDefault();
        const code = replInput.value.trim();
        if (!code) return;

        this.consoleEngine.addOutput('command', [code]);
        this.consoleEngine.commandHistory.push(code);
        this.consoleEngine.historyIndex =
          this.consoleEngine.commandHistory.length;

        const iframe = this.htmlRenderer && this.htmlRenderer.renderFrame;
        if (!iframe || !iframe.contentWindow) {
          this.consoleEngine.addOutput('error', ['Preview is not ready.']);
          replInput.value = '';
          return;
        }

        const id = `repl-${Date.now()}-${Math.random().toString(36).slice(2)}`;

        // Register a cleanup callback that cancels the safety timeout
        const timeout = setTimeout(() => {
          if (this._replCallbacks.delete(id)) {
            this.consoleEngine.addOutput('error', ['REPL timed out.']);
          }
        }, 5000);
        this._replCallbacks.set(id, () => clearTimeout(timeout));

        const token = this.htmlRenderer?.frameToken;
        if (!token) {
          clearTimeout(timeout);
          this._replCallbacks.delete(id);
          this.consoleEngine.addOutput('error', ['Preview is not ready.']);
          replInput.value = '';
          return;
        }
        iframe.contentWindow.postMessage({ type: 'repl', id, code, token }, '*');
        replInput.value = '';
      }

      if (e.key === 'ArrowUp' && !autocomplete.isVisible) {
        e.preventDefault();
        const prev = this.consoleEngine.navigateHistory('up');
        if (prev !== null) replInput.value = prev;
      }

      if (e.key === 'ArrowDown' && !autocomplete.isVisible) {
        e.preventDefault();
        const next = this.consoleEngine.navigateHistory('down');
        if (next !== null) replInput.value = next;
      }
    });
  }

  updateLoopProtectionButton() {
    const btn = document.getElementById('header-loop-protection');
    if (!btn) return;
    const isEnabled = this.consoleEngine.getLoopProtection();
    btn.title = isEnabled
      ? 'Disable Loop Protection'
      : 'Enable Loop Protection';
    btn.classList.toggle('icon-btn--active', isEnabled);
    btn.classList.toggle('icon-btn--inactive', !isEnabled);
  }

  downloadCode() {
    const files = this.stateManager.getState('files') || [];
    if (files.length === 0) return;

    if (typeof JSZip !== 'undefined') {
      const zip = new JSZip();
      files.forEach((file) => {
        zip.file(file.path, file.content);
      });
      zip.generateAsync({ type: 'blob' }).then((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'project.zip';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        this.updateStatus('Project downloaded as ZIP');
      });
    } else {
      // Fallback: download individual files
      files.forEach((file, index) => {
        setTimeout(() => {
          const blob = new Blob([file.content], { type: 'text/plain' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = file.path.includes('/')
            ? file.path.split('/').pop()
            : file.path;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }, index * 200);
      });
    }
  }

  shareCode() {
    this.shareViaURL();
  }

  toggleLoopProtection() {
    const newState = this.consoleEngine.toggleLoopProtection();
    this.updateLoopProtectionButton();
    return newState;
  }

  increaseFontSize() {
    if (this.currentFontSize < this.maxFontSize) {
      this.currentFontSize += 1;
      this.updateEditorFontSize();
      this.stateManager.setState('preferences.fontSize', this.currentFontSize);
      this.consoleEngine.addOutput('info', [
        `Font size increased to ${this.currentFontSize}px`,
      ]);
    } else {
      this.consoleEngine.addOutput('info', [
        `Font size is already at maximum (${this.maxFontSize}px)`,
      ]);
    }
  }

  decreaseFontSize() {
    if (this.currentFontSize > this.minFontSize) {
      this.currentFontSize -= 1;
      this.updateEditorFontSize();
      this.stateManager.setState('preferences.fontSize', this.currentFontSize);
      this.consoleEngine.addOutput('info', [
        `Font size decreased to ${this.currentFontSize}px`,
      ]);
    } else {
      this.consoleEngine.addOutput('info', [
        `Font size is already at minimum (${this.minFontSize}px)`,
      ]);
    }
  }

  updateEditorFontSize() {
    if (this.editor) {
      this.editor.updateOptions({
        fontSize: this.currentFontSize,
      });
    }
  }

  // ========== Quick Open (Ctrl+P) ==========
  openQuickOpen() {
    const overlay = document.getElementById('quick-open-overlay');
    const input = document.getElementById('quick-open-input');
    if (!overlay || !input) return;

    overlay.hidden = false;
    input.value = '';
    input.focus();
    this._renderQuickOpenResults('');

    const onInput = () => this._renderQuickOpenResults(input.value);
    const onKeydown = (e) => {
      const items = overlay.querySelectorAll('.quick-open-item');
      const sel = overlay.querySelector('.quick-open-item.selected');
      let idx = Array.from(items).indexOf(sel);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        idx = Math.min(idx + 1, items.length - 1);
        items.forEach((it, i) => it.classList.toggle('selected', i === idx));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        idx = Math.max(idx - 1, 0);
        items.forEach((it, i) => it.classList.toggle('selected', i === idx));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (sel) sel.click();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.closeQuickOpen();
      }
    };
    const onOverlayClick = (e) => {
      if (e.target === overlay) this.closeQuickOpen();
    };

    this._quickOpenCleanup = () => {
      input.removeEventListener('input', onInput);
      input.removeEventListener('keydown', onKeydown);
      overlay.removeEventListener('click', onOverlayClick);
    };

    input.addEventListener('input', onInput);
    input.addEventListener('keydown', onKeydown);
    overlay.addEventListener('click', onOverlayClick);
  }

  closeQuickOpen() {
    const overlay = document.getElementById('quick-open-overlay');
    if (overlay) overlay.hidden = true;
    if (this._quickOpenCleanup) {
      this._quickOpenCleanup();
      this._quickOpenCleanup = null;
    }
  }

  _renderQuickOpenResults(query) {
    const results = document.getElementById('quick-open-results');
    if (!results) return;
    results.innerHTML = '';

    const files = this.stateManager.getState('files') || [];
    const q = query.toLowerCase();
    const filtered = q
      ? files.filter((f) => f.path.toLowerCase().includes(q))
      : files;

    filtered.forEach((file, i) => {
      const item = document.createElement('div');
      item.className = `quick-open-item${i === 0 ? ' selected' : ''}`;
      item.innerHTML = `<i data-lucide="file" aria-hidden="true"></i><span></span>`;
      item.querySelector('span').textContent = file.path;
      item.addEventListener('click', () => {
        this.switchFile(file.path);
        this.closeQuickOpen();
      });
      results.appendChild(item);
    });

    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      lucide.createIcons();
    }
  }

  // ========== Duplicate File ==========
  duplicateFile(filePath) {
    const files = this.stateManager.getState('files') || [];
    const file = files.find((f) => f.path === filePath);
    if (!file) return;

    const ext = filePath.includes('.') ? '.' + filePath.split('.').pop() : '';
    const base = ext ? filePath.slice(0, -ext.length) : filePath;

    let newPath = `${base}-copy${ext}`;
    let counter = 2;
    while (files.some((f) => f.path === newPath)) {
      newPath = `${base}-copy-${counter}${ext}`;
      counter++;
    }

    files.push({
      path: newPath,
      language: file.language,
      content: file.content,
    });
    this.stateManager.setState('files', files);
    this.switchFile(newPath);
    this.updateStatus(`Duplicated to ${newPath}`);
  }

  // ========== Share via URL ==========
  async shareViaURL() {
    const files = this.stateManager.getState('files') || [];
    if (files.length === 0) return;

    this.updateStatus('Generating share URL…');
    try {
      const payload = JSON.stringify(
        files.map((f, i) => ({
          p: f.path,
          l: f.language,
          c: f.content,
          // The template rides on the first file so older versions of the app,
          // which expect a plain list of files, can still open the link.
          ...(i === 0 && { t: this.stateManager.getState('session.template') }),
        })),
      );
      const brotli = await getBrotli();
      const compressed = brotli.compress(new TextEncoder().encode(payload), {
        quality: 6,
      });
      const encoded = toBase64Url(compressed);
      const url = `${window.location.origin}${window.location.pathname}#project=br:${encoded}`;

      if (url.length > 8000) {
        this.updateStatus('Project too large to share via URL');
        return;
      }

      try {
        await navigator.clipboard.writeText(url);
        this.showToast('Share URL copied to clipboard!');
        this.updateStatus('Share URL copied');
      } catch {
        // Clipboard denied (non-HTTPS or activation timeout) — show the URL directly
        prompt('Copy this share URL:', url);
        this.showToast('Share URL ready — copy from dialog', { icon: 'info' });
        this.updateStatus('Share URL ready');
      }
    } catch (e) {
      this.updateStatus('Failed to generate share URL');
    }
  }

  async loadFromURL() {
    const hash = window.location.hash;
    if (!hash.startsWith('#project=')) return false;

    this.updateStatus('Loading shared project…');
    try {
      const encoded = hash.slice('#project='.length);
      const limits = JSConsoleApp.SHARE_LIMITS;
      if (hash.length > limits.maxHashLength) {
        throw new Error('Shared project URL is too large');
      }

      const approved = window.confirm(
        'This shared project may contain untrusted code. Load it into the editor without running it?',
      );
      if (!approved) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
        this.updateStatus('Shared project not loaded');
        return false;
      }

      let json;

      if (encoded.startsWith('br:')) {
        const brotli = await getBrotli();
        const compressed = fromBase64Url(encoded.slice(3));
        if (compressed.length > limits.maxCompressedBytes) {
          throw new Error('Shared project payload is too large');
        }
        const decompressed = brotli.decompress(compressed);
        if (decompressed.length > limits.maxDecodedBytes) {
          throw new Error('Shared project expands beyond the allowed size');
        }
        json = new TextDecoder().decode(decompressed);
      } else {
        // Legacy btoa format
        if (encoded.length > limits.maxHashLength) {
          throw new Error('Shared project payload is too large');
        }
        json = decodeURIComponent(escape(atob(encoded)));
      }

      if (json.length > limits.maxDecodedBytes) {
        throw new Error('Shared project content is too large');
      }
      const data = JSON.parse(json);
      if (
        !Array.isArray(data) ||
        data.length === 0 ||
        data.length > limits.maxFiles
      ) {
        return false;
      }

      const paths = new Set();
      const files = data
        .filter(
          (f) =>
            typeof f.p === 'string' &&
            typeof f.l === 'string' &&
            typeof f.c === 'string' &&
            this._isSafeSharedPath(f.p) &&
            limits.languages.has(f.l) &&
            f.c.length <= limits.maxFileBytes &&
            !paths.has(f.p) &&
            paths.add(f.p),
        )
        .map((f) => ({
          path: f.p,
          language: f.l,
          content: f.c,
        }));
      const totalBytes = files.reduce(
        (total, file) => total + file.content.length,
        0,
      );
      if (files.length === 0 || totalBytes > limits.maxTotalBytes) return false;

      this.stateManager.setState('files', files);
      const template = data[0]?.t;
      this.stateManager.setState(
        'session.template',
        JSConsoleApp.templateName(template) ? template : this.detectTemplate(files),
      );
      this.switchFileFresh(files[0].path);
      history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search,
      );
      // Opening a share link is not permission to execute its code. Leave a
      // blank sandbox until the user intentionally presses Run.
      this.htmlRenderer?.updateFrame({
        html: '',
        css: '',
        js: '',
        importMap: null,
        errors: [],
      });
      this.showToast('Shared project loaded — review it, then press Run', {
        icon: 'info',
        duration: 5000,
      });
      this.updateStatus('Shared project loaded — not executed');
      return true;
    } catch (e) {
      this.updateStatus('Failed to load shared project');
      return false;
    }
  }

  _isSafeSharedPath(path) {
    if (
      typeof path !== 'string' ||
      path.length === 0 ||
      path.length > JSConsoleApp.SHARE_LIMITS.maxPathLength ||
      path.includes('\\') ||
      path.includes('\0') ||
      path.startsWith('/')
    ) {
      return false;
    }
    return path.split('/').every((part) => part && part !== '.' && part !== '..');
  }

  // ========== Welcome Picker (first visit) ==========
  isFirstVisit() {
    return !localStorage.getItem(StateManager.STORAGE_KEYS.appState);
  }

  showWelcomePicker() {
    const picker = document.getElementById('welcome-picker');
    const grid = document.getElementById('welcome-picker-grid');
    if (!picker || !grid) return;

    grid.innerHTML = '';

    // "Blank Project" card first
    const blankCard = document.createElement('div');
    blankCard.className = 'welcome-picker-card';
    blankCard.innerHTML = `
      <div class="welcome-picker-card-icon">${JSConsoleApp.TEMPLATE_ICONS.blank}</div>
      <div class="welcome-picker-card-name">${JSConsoleApp.templateName('blank')}</div>
      <div class="welcome-picker-card-desc">Start from scratch</div>`;
    blankCard.addEventListener('click', () => {
      picker.hidden = true;
      this.render();
    });
    grid.appendChild(blankCard);

    // Template cards
    Object.entries(JSConsoleApp.TEMPLATES).forEach(([key, tmpl]) => {
      const card = document.createElement('div');
      card.className = 'welcome-picker-card';
      card.innerHTML = `
        <div class="welcome-picker-card-icon">${JSConsoleApp.TEMPLATE_ICONS[key] || ''}</div>
        <div class="welcome-picker-card-name">${tmpl.name}</div>
        <div class="welcome-picker-card-desc">${tmpl.desc}</div>`;
      card.addEventListener('click', () => {
        picker.hidden = true;
        this.loadTemplate(key);
      });
      grid.appendChild(card);
    });

    picker.hidden = false;
  }

  // ========== Starter Templates ==========
  static TEMPLATE_ICONS = {
    blank:
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>',
    vanilla:
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 12l-2 4h4l-2 4"/></svg>',
    react:
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/></svg>',
    preact:
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="9" ry="4"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(120 12 12)"/><path d="M12 2v4M12 18v4"/></svg>',
    lit: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v8l4-4"/><path d="M12 10l-4-4"/><path d="M4 14l8 8 8-8"/></svg>',
    svelte:
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.5 5.5c-2-3-6.5-3.5-9-1s-2.5 6.5.5 8.5l5 3c3 2 3 5.5.5 7.5s-7 1.5-9-1"/><path d="M10 9.5l5 3"/></svg>',
    vue: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h4l6 10L18 3h4L12 21Z"/><path d="M7 3l5 8.5L17 3"/></svg>',
    solid:
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v4H4z"/><path d="M4 10l4 10h8l4-10"/><circle cx="12" cy="15" r="2"/></svg>',
    canvas:
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2Z"/></svg>',
    api: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>',
    typescript:
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 12h5M9.5 9v6"/><path d="M15 9v6l2-3-2-3z"/></svg>',
  };

  static TEMPLATES = {
    vanilla: {
      name: 'Vanilla JS',
      desc: 'Plain HTML + CSS + JS',
      files: [
        {
          path: 'index.html',
          language: 'html',
          content:
            '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>My App</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1>Hello World</h1>\n  <script src="main.js"><\/script>\n</body>\n</html>',
        },
        {
          path: 'style.css',
          language: 'css',
          content:
            'body {\n  font-family: system-ui, sans-serif;\n  display: flex;\n  justify-content: center;\n  align-items: center;\n  min-height: 100vh;\n  margin: 0;\n  background: #f5f5f5;\n}\n\nh1 {\n  color: #333;\n}',
        },
        {
          path: 'main.js',
          language: 'javascript',
          content:
            'console.log("Hello from Vanilla JS!");\n\ndocument.querySelector("h1").addEventListener("click", () => {\n  alert("Clicked!");\n});',
        },
      ],
    },
    react: {
      name: 'React',
      desc: 'React with JSX',
      files: [
        {
          path: 'index.html',
          language: 'html',
          content:
            '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>React App</title>\n</head>\n<body>\n  <div id="root"></div>\n  <script src="App.jsx"><\/script>\n</body>\n</html>',
        },
        {
          path: 'App.jsx',
          language: 'jsx',
          content:
            'import React from "react";\nimport ReactDOM from "react-dom/client";\n\nfunction App() {\n  const [count, setCount] = React.useState(0);\n  return (\n    <div style={{ textAlign: "center", marginTop: "4rem" }}>\n      <h1>React Counter</h1>\n      <p>Count: {count}</p>\n      <button onClick={() => setCount(c => c + 1)}>Increment</button>\n    </div>\n  );\n}\n\nReactDOM.createRoot(document.getElementById("root")).render(<App />);',
        },
        {
          path: 'style.css',
          language: 'css',
          content:
            'body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  background: #fafafa;\n}\n\nbutton {\n  padding: 8px 20px;\n  font-size: 1rem;\n  cursor: pointer;\n  border-radius: 6px;\n  border: 1px solid #ccc;\n}',
        },
      ],
    },
    canvas: {
      name: 'Canvas',
      desc: 'HTML5 Canvas drawing',
      files: [
        {
          path: 'index.html',
          language: 'html',
          content:
            '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>Canvas</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <canvas id="canvas" width="600" height="400"></canvas>\n  <script src="main.js"><\/script>\n</body>\n</html>',
        },
        {
          path: 'style.css',
          language: 'css',
          content:
            'body {\n  margin: 0;\n  display: flex;\n  justify-content: center;\n  align-items: center;\n  min-height: 100vh;\n  background: #1a1a2e;\n}\n\ncanvas {\n  border: 1px solid #333;\n  border-radius: 8px;\n}',
        },
        {
          path: 'main.js',
          language: 'javascript',
          content:
            'const canvas = document.getElementById("canvas");\nconst ctx = canvas.getContext("2d");\n\nlet hue = 0;\nfunction draw() {\n  ctx.fillStyle = `hsl(${hue}, 70%, 50%)`;\n  const x = Math.random() * canvas.width;\n  const y = Math.random() * canvas.height;\n  const r = Math.random() * 20 + 5;\n  ctx.beginPath();\n  ctx.arc(x, y, r, 0, Math.PI * 2);\n  ctx.fill();\n  hue = (hue + 1) % 360;\n  requestAnimationFrame(draw);\n}\ndraw();',
        },
      ],
    },
    api: {
      name: 'API Fetch',
      desc: 'Fetch data from an API',
      files: [
        {
          path: 'index.html',
          language: 'html',
          content:
            '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>API Demo</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1>Random User</h1>\n  <div id="user">Loading...</div>\n  <button id="refresh">Get Another</button>\n  <script src="main.js"><\/script>\n</body>\n</html>',
        },
        {
          path: 'style.css',
          language: 'css',
          content:
            'body {\n  font-family: system-ui, sans-serif;\n  max-width: 480px;\n  margin: 2rem auto;\n  padding: 0 1rem;\n}\n\n#user {\n  padding: 1rem;\n  border: 1px solid #ddd;\n  border-radius: 8px;\n  margin: 1rem 0;\n}\n\nbutton {\n  padding: 8px 16px;\n  cursor: pointer;\n}',
        },
        {
          path: 'main.js',
          language: 'javascript',
          content:
            'async function fetchUser() {\n  const res = await fetch("https://randomuser.me/api/");\n  const data = await res.json();\n  const user = data.results[0];\n  document.getElementById("user").innerHTML = `\n    <img src="${user.picture.medium}" alt="avatar" style="border-radius:50%">\n    <h2>${user.name.first} ${user.name.last}</h2>\n    <p>${user.email}</p>\n    <p>${user.location.city}, ${user.location.country}</p>\n  `;\n}\n\nfetchUser();\ndocument.getElementById("refresh").addEventListener("click", fetchUser);',
        },
      ],
    },
    preact: {
      name: 'Preact',
      desc: 'Lightweight React alternative',
      files: [
        {
          path: 'index.html',
          language: 'html',
          content:
            '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Preact App</title>\n</head>\n<body>\n  <div id="app"></div>\n  <script src="App.jsx"><\/script>\n</body>\n</html>',
        },
        {
          path: 'App.jsx',
          language: 'preact-jsx',
          content:
            'import { h, render } from "preact";\nimport { useState } from "preact/hooks";\n\nfunction App() {\n  const [count, setCount] = useState(0);\n  return (\n    <div style={{ textAlign: "center", marginTop: "4rem" }}>\n      <h1>Preact Counter</h1>\n      <p>Count: {count}</p>\n      <button onClick={() => setCount(c => c + 1)}>Increment</button>\n    </div>\n  );\n}\n\nrender(<App />, document.getElementById("app"));',
        },
        {
          path: 'style.css',
          language: 'css',
          content:
            'body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  background: #fafafa;\n}\n\nbutton {\n  padding: 8px 20px;\n  font-size: 1rem;\n  cursor: pointer;\n  border-radius: 6px;\n  border: 1px solid #ccc;\n}',
        },
      ],
    },
    lit: {
      name: 'Lit',
      desc: 'Web Components with Lit',
      files: [
        {
          path: 'index.html',
          language: 'html',
          content:
            '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Lit App</title>\n</head>\n<body>\n  <my-counter></my-counter>\n  <script src="my-counter.js"><\/script>\n</body>\n</html>',
        },
        {
          path: 'my-counter.js',
          language: 'lit',
          content:
            'import { LitElement, html, css } from "lit";\n\nclass MyCounter extends LitElement {\n  static properties = {\n    count: { type: Number },\n  };\n\n  static styles = css`\n    :host {\n      display: block;\n      text-align: center;\n      margin-top: 4rem;\n      font-family: system-ui, sans-serif;\n    }\n    button {\n      padding: 8px 20px;\n      font-size: 1rem;\n      cursor: pointer;\n      border-radius: 6px;\n      border: 1px solid #ccc;\n    }\n  `;\n\n  constructor() {\n    super();\n    this.count = 0;\n  }\n\n  render() {\n    return html`\n      <h1>Lit Counter</h1>\n      <p>Count: ${this.count}</p>\n      <button @click=${() => this.count++}>Increment</button>\n    `;\n  }\n}\n\ncustomElements.define("my-counter", MyCounter);',
        },
        {
          path: 'style.css',
          language: 'css',
          content:
            'body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  background: #fafafa;\n}',
        },
      ],
    },
    svelte: {
      name: 'Svelte',
      desc: 'Reactive UI with Svelte',
      files: [
        {
          path: 'index.html',
          language: 'html',
          content:
            '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Svelte App</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <div id="app"></div>\n</body>\n</html>',
        },
        {
          path: 'style.css',
          language: 'css',
          content:
            'body {\n  margin: 0;\n  background: #ffffff;\n  font-family: system-ui, sans-serif;\n}',
        },
        {
          path: 'App.svelte',
          language: 'svelte',
          content:
            '<script>\n  let count = 0;\n  function increment() {\n    count += 1;\n  }\n<\/script>\n\n<main>\n  <h1>Svelte Counter</h1>\n  <p>Count: {count}</p>\n  <button on:click={increment}>Increment</button>\n</main>\n\n<style>\n  main {\n    text-align: center;\n    margin-top: 4rem;\n    font-family: system-ui, sans-serif;\n  }\n  button {\n    padding: 8px 20px;\n    font-size: 1rem;\n    cursor: pointer;\n    border-radius: 6px;\n    border: 1px solid #ccc;\n  }\n</style>',
        },
      ],
    },
    vue: {
      name: 'Vue',
      desc: 'Vue 3 Single File Component',
      files: [
        {
          path: 'index.html',
          language: 'html',
          content:
            '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Vue App</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <div id="app"></div>\n</body>\n</html>',
        },
        {
          path: 'style.css',
          language: 'css',
          content:
            'body {\n  margin: 0;\n  background: #ffffff;\n  font-family: system-ui, sans-serif;\n}',
        },
        {
          path: 'App.vue',
          language: 'vue',
          content:
            '<script setup>\nimport { ref } from "vue";\nconst count = ref(0);\n<\/script>\n\n<template>\n  <div class="app">\n    <h1>Vue Counter</h1>\n    <p>Count: {{ count }}</p>\n    <button @click="count++">Increment</button>\n  </div>\n</template>\n\n<style>\n.app {\n  text-align: center;\n  margin-top: 4rem;\n  font-family: system-ui, sans-serif;\n}\nbutton {\n  padding: 8px 20px;\n  font-size: 1rem;\n  cursor: pointer;\n  border-radius: 6px;\n  border: 1px solid #ccc;\n}\n</style>',
        },
      ],
    },
    solid: {
      name: 'Solid',
      desc: 'Fine-grained reactive UI',
      files: [
        {
          path: 'index.html',
          language: 'html',
          content:
            '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Solid App</title>\n</head>\n<body>\n  <div id="app"></div>\n  <script src="App.jsx"><\/script>\n</body>\n</html>',
        },
        {
          path: 'App.jsx',
          language: 'solid-jsx',
          content:
            'import { render } from "solid-js/web";\nimport { createSignal } from "solid-js";\n\nfunction App() {\n  const [count, setCount] = createSignal(0);\n  return (\n    <div style={{ "text-align": "center", "margin-top": "4rem" }}>\n      <h1>Solid Counter</h1>\n      <p>Count: {count()}</p>\n      <button onClick={() => setCount(c => c + 1)}>Increment</button>\n    </div>\n  );\n}\n\nrender(App, document.getElementById("app"));',
        },
        {
          path: 'style.css',
          language: 'css',
          content:
            'body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  background: #fafafa;\n}\n\nbutton {\n  padding: 8px 20px;\n  font-size: 1rem;\n  cursor: pointer;\n  border-radius: 6px;\n  border: 1px solid #ccc;\n}',
        },
      ],
    },
    typescript: {
      name: 'TypeScript',
      desc: 'TypeScript starter project',
      files: [
        {
          path: 'index.html',
          language: 'html',
          content:
            '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>TypeScript App</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1 id="greeting"></h1>\n  <script src="main.ts"><\/script>\n</body>\n</html>',
        },
        {
          path: 'style.css',
          language: 'css',
          content:
            'body {\n  font-family: system-ui, sans-serif;\n  display: flex;\n  justify-content: center;\n  align-items: center;\n  min-height: 100vh;\n  margin: 0;\n  background: #f5f5f5;\n}\n\nh1 {\n  color: #3178c6;\n}',
        },
        {
          path: 'main.ts',
          language: 'typescript',
          content:
            'interface User {\n  name: string;\n  age: number;\n}\n\nfunction greet(user: User): string {\n  return `Hello, ${user.name}! You are ${user.age} years old.`;\n}\n\nconst user: User = { name: "TypeScript Dev", age: 25 };\nconst el = document.getElementById("greeting") as HTMLHeadingElement;\nel.textContent = greet(user);\nconsole.log(greet(user));',
        },
      ],
    },
  };

  openTemplatesModal() {
    const modal = document.getElementById('templates-modal');
    const grid = document.getElementById('templates-grid');
    if (!modal || !grid) return;

    grid.innerHTML = '';
    Object.entries(JSConsoleApp.TEMPLATES).forEach(([key, tmpl]) => {
      const card = document.createElement('div');
      card.className = 'template-card';
      card.innerHTML = `
        <div class="template-card-icon">${JSConsoleApp.TEMPLATE_ICONS[key] || ''}</div>
        <div class="template-card-name">${tmpl.name}</div>
        <div class="template-card-desc">${tmpl.desc}</div>`;
      card.addEventListener('click', () => {
        this.chooseTemplate(key);
      });
      grid.appendChild(card);
    });

    modal.classList.add('active');
  }

  // Load a template, asking first if that would throw away the user's work
  chooseTemplate(key) {
    const load = () => {
      document.getElementById('templates-modal')?.classList.remove('active');
      this.loadTemplate(key);
    };
    const changed = this.unsavedTemplateChanges();
    if (changed.length === 0) {
      load();
      return;
    }
    this.confirmReplaceFiles(JSConsoleApp.templateName(key), changed, load);
  }

  // Paths of files that differ from the template the project started from
  unsavedTemplateChanges() {
    const files = this.stateManager.getState('files') || [];
    // Include typing that the debounced save has not written yet
    const openFile = files.find((f) => f.path === this.currentFile);
    if (openFile && this.editor) openFile.content = this.editor.getValue();

    const template = this.stateManager.getState('session.template');
    const originals =
      template === 'blank'
        ? StateManager.DEFAULT_STATE.files
        : JSConsoleApp.TEMPLATES[template]?.files || [];
    return changedFiles(files, originals);
  }

  confirmReplaceFiles(templateName, changed, onConfirm) {
    const modal = document.getElementById('replace-files-modal');
    const list = document.getElementById('replace-files-list');
    const confirmBtn = document.getElementById('replace-files-confirm');
    const maxShown = 5;

    document.getElementById('replace-files-message').textContent =
      `Switching to ${templateName} replaces every file in this project. ` +
      'You will lose your changes to:';
    const names = changed.slice(0, maxShown);
    if (changed.length > maxShown) {
      names.push(`and ${changed.length - maxShown} more`);
    }
    list.replaceChildren(
      ...names.map((name) => {
        const item = document.createElement('li');
        item.textContent = name;
        return item;
      }),
    );
    confirmBtn.onclick = () => {
      modal.classList.remove('active');
      onConfirm();
    };

    modal.classList.add('active');
    document.getElementById('replace-files-cancel').focus();
  }

  loadTemplate(key) {
    const tmpl = JSConsoleApp.TEMPLATES[key];
    if (!tmpl) return;

    const files = tmpl.files.map((f) => ({
      path: f.path,
      language: f.language,
      content: f.content,
    }));

    this.stateManager.setState('files', files);
    this.stateManager.setState('session.template', key);
    this.switchFileFresh(files[0].path);
    this.render();
    this.updateStatus(`Loaded template: ${tmpl.name}`);
  }

  // ========== Fullscreen Preview ==========
  toggleFullscreenPreview() {
    const existing = document.querySelector('.fullscreen-preview');
    if (existing) {
      existing.remove();
      return;
    }

    const container = document.createElement('div');
    container.className = 'fullscreen-preview';

    const bar = document.createElement('div');
    bar.className = 'fullscreen-preview-bar';
    bar.innerHTML = `<span>Fullscreen Preview</span>`;

    const closeBtn = document.createElement('button');
    closeBtn.className = 'icon-btn';
    closeBtn.title = 'Close';
    closeBtn.innerHTML = '<i data-lucide="x"></i>';
    closeBtn.addEventListener('click', () => container.remove());
    bar.appendChild(closeBtn);

    const frame = document.createElement('iframe');
    frame.sandbox = 'allow-scripts allow-modals';
    frame.title = 'Fullscreen Preview';

    container.appendChild(bar);
    container.appendChild(frame);
    document.body.appendChild(container);

    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      lucide.createIcons();
    }

    // Build and inject content
    const files = this.stateManager.getState('files') || [];
    if (window.buildPipeline && window.htmlRenderer) {
      const loopProtection = !!this.consoleEngine?.getLoopProtection?.();
      const payload = window.buildPipeline.process(files, { loopProtection });
      const html = window.htmlRenderer.buildCompleteDocument(payload);
      frame.srcdoc = html;
    }

    // Escape to close
    const onKey = (e) => {
      if (e.key === 'Escape' && document.querySelector('.fullscreen-preview')) {
        container.remove();
        document.removeEventListener('keydown', onKey);
      }
    };
    document.addEventListener('keydown', onKey);
  }

  // ========== Embed Mode ==========
  checkEmbedMode() {
    const params = new URLSearchParams(window.location.search);
    if (params.has('embed')) {
      document.body.classList.add('embed-mode');
    }
  }

  /** Add files from disk to the project, replacing files with the same name. */
  async importFiles(droppedFiles) {
    const limits = StateManager.STATE_LIMITS;
    const read = await Promise.all(
      droppedFiles.map(async (file) => ({
        path: file.name,
        // A character takes at most 4 bytes, so larger files cannot fit
        content:
          file.size <= limits.maxFileContentLength * 4
            ? await file.text().catch(() => null)
            : null,
      })),
    );

    // Read the project after the await so edits made meanwhile are kept
    const files = this.stateManager.getState('files') || [];
    let total = files.reduce((sum, f) => sum + f.content.length, 0);
    const imported = [];
    const skipped = [];
    for (const { path, content } of read) {
      const existing = files.find((f) => f.path === path);
      const added = (content?.length || 0) - (existing?.content.length || 0);
      if (
        content === null ||
        content.length > limits.maxFileContentLength ||
        total + added > limits.maxTotalContentLength ||
        (!existing && files.length >= limits.maxFiles) ||
        !this.stateManager.isSafeFilePath(path)
      ) {
        skipped.push(path);
        continue;
      }
      total += added;
      if (existing) {
        existing.content = content;
      } else {
        files.push({
          path,
          language: window.BuildPipeline.languageForPath(path, files),
          content,
        });
      }
      imported.push(path);
    }

    if (skipped.length > 0) {
      this.consoleEngine.addOutput('warn', [
        `Not imported, either unreadable or over the project's size limits: ${skipped.join(', ')}`,
      ]);
    }
    if (imported.length === 0) {
      this.updateStatus('No files imported');
      return;
    }

    this.stateManager.setState('files', files);
    const last = imported[imported.length - 1];
    if (imported.includes(this.currentFile)) {
      this.switchFileFresh(last);
    } else {
      this.switchFile(last);
    }
    this.updateStatus(`Imported ${imported.length} file(s)`);
  }

  // ========== Drag & Drop File Upload ==========
  setupDragDrop() {
    let dragCounter = 0;
    const overlay = document.getElementById('drag-overlay');
    if (!overlay) return;

    document.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragCounter++;
      if (dragCounter === 1) overlay.classList.add('active');
    });

    document.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragCounter--;
      if (dragCounter === 0) overlay.classList.remove('active');
    });

    document.addEventListener('dragover', (e) => {
      e.preventDefault();
    });

    document.addEventListener('drop', (e) => {
      e.preventDefault();
      dragCounter = 0;
      overlay.classList.remove('active');

      const droppedFiles = e.dataTransfer?.files;
      if (!droppedFiles || droppedFiles.length === 0) return;

      this.importFiles(Array.from(droppedFiles));
    });
  }
}
// Start the application once the DOM is ready. The legacy bundle loads
// asynchronously and can miss DOMContentLoaded, so window load is the backup.
function startApp() {
  if (window.jsConsoleApp) return;
  window.jsConsoleApp = new JSConsoleApp();
}

if (document.readyState === 'complete') {
  startApp();
} else {
  document.addEventListener('DOMContentLoaded', startApp);
  window.addEventListener('load', startApp);
}
