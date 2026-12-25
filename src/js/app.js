import { FRAMEWORK_TYPES } from './framework-types.js';
import { PALETTES } from './palettes.js';
import { changedFiles, detectTemplate } from './template-detection.js';
import { TEMPLATE_ICONS, TEMPLATES } from './templates.js';

const byId = (id) => document.getElementById(id);

const isMobile = () => window.innerWidth <= 768;

/** Draw newly added [data-lucide] icons. Lucide comes from a CDN and can be missing. */
function drawIcons() {
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

let brotliLoad = null;

function getBrotli() {
  brotliLoad ??= import(
    'https://unpkg.com/brotli-wasm@3.0.0/index.web.js?module'
  ).then((mod) => mod.default);
  return brotliLoad;
}

function toBase64Url(bytes) {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function saveAs(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

class JSConsoleApp {
  static FONT_SIZE = { min: 10, max: 24 };

  static FILE_ICONS = {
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
    typedArrays: new Set([
      'Int8Array',
      'Uint8Array',
      'Uint8ClampedArray',
      'Int16Array',
      'Uint16Array',
      'Int32Array',
      'Uint32Array',
      'Float32Array',
      'Float64Array',
      'BigInt64Array',
      'BigUint64Array',
    ]),
  };

  static SHARE_LIMITS = {
    maxHashLength: 20000,
    maxDecodedBytes: 1000000,
    maxFiles: 50,
    maxFileLength: 200000,
  };

  constructor() {
    this.editor = null;
    this.consoleEngine = window.consoleEngine;
    this.htmlRenderer = window.htmlRenderer;
    this.buildPipeline = window.buildPipeline;
    this.stateManager = new StateManager();

    this.renderTimeout = null;
    this.isOpeningFile = false;
    this.collapsedFolders = new Set();
    this._replTimeouts = new Map(); // by the id of the command that is running
    this._frameMessageWindowStart = Date.now();
    this._frameMessageCount = 0;
    this._renderVersion = 0;

    this.initializeApp();
  }

  /** The project's files. There is always at least one. */
  get files() {
    return this.stateManager.state.files;
  }

  get currentFile() {
    const path = this.stateManager.getState('session.openFile');
    return this.files.find((file) => file.path === path) || this.files[0];
  }

  async initializeApp() {
    // Checked first, because the app saves its state while the editor loads
    const isFirstVisit = !localStorage.getItem(StateManager.STORAGE_KEYS.appState);

    this.stateManager.subscribe('files', () => this.renderFileTabs());
    this.stateManager.subscribe('session.template', () => this.updateTemplateName());

    this.setupPalettePicker();
    this.applyTheme();
    this.renderFileTabs();
    this.ensureTemplate();
    this.updateTemplateName();

    await this.initializeMonacoEditor();

    this.setupEventListeners();
    this.setupToolbar();
    this.setupTabSwitching();
    this.setupGutters();
    this.setupNewFileForm();
    this.setupQuickOpen();
    this.setupSettings();
    this.setupModals();
    this.setupConsoleREPL();
    this.setupDragDrop();
    this.setupEditorScrollPassthrough();
    this.setupIntentionalScrollReveal();
    this.checkEmbedMode();
    this.showWelcomeMessage();

    // Pre-warm brotli WASM in the background so it's ready before the user clicks Share
    getBrotli().catch(() => {});

    if (await this.loadFromURL()) return;
    if (isFirstVisit) this.showWelcomePicker();
    else this.render();
  }

  // ========== Editor ==========
  async initializeMonacoEditor() {
    await new Promise((resolve) => require(['vs/editor/editor.main'], resolve));

    // Before any model is created, so completions are there from the start
    this.configureMonacoLanguageServices();
    this.applyMonacoTheme();

    this.editor = monaco.editor.create(byId('monaco-editor'), {
      value: this.currentFile.content,
      language: this.monacoLanguage(this.currentFile.language),
      theme: 'custom-palette',
      fontFamily: "'Consolas', monospace",
      fontLigatures: false,
      fontWeight: 'normal',
      letterSpacing: 0,
      lineHeight: 1.4,
      automaticLayout: true,
      scrollBeyondLastLine: false,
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
      ...this.editorPreferences(),
    });

    const { KeyMod, KeyCode } = monaco;
    const format = () => this.formatEditorCode();
    this.editor.addCommand(KeyMod.CtrlCmd | KeyCode.Enter, () => this.runEditorCode());
    this.editor.addCommand(KeyMod.CtrlCmd | KeyMod.Shift | KeyCode.KeyF, format);
    this.editor.addCommand(KeyMod.Shift | KeyMod.Alt | KeyCode.KeyF, format);
    this.editor.addCommand(KeyMod.CtrlCmd | KeyCode.KeyS, () => this.save());
    this.editor.onDidChangeModelContent(() => this.handleEditorChange());
  }

  /** Teach the editor JSX, browser globals and the starter templates' packages. */
  configureMonacoLanguageServices() {
    const ts = monaco.languages.typescript;
    for (const defaults of [ts.javascriptDefaults, ts.typescriptDefaults]) {
      defaults.setCompilerOptions({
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
      });

      // Diagnostic codes we silence:
      //   2304 — Cannot find name 'X' (e.g. injected helpers $/$$)
      //   2307 — Cannot find module (URL imports like https://esm.sh/...)
      //   2792 — Cannot find module. Did you mean to set 'moduleResolution'...
      //   1375 — top-level 'await' outside module
      //   2580 — Cannot find name 'require'
      defaults.setDiagnosticsOptions({
        noSemanticValidation: false,
        noSyntaxValidation: false,
        diagnosticCodesToIgnore: [2304, 2307, 2792, 1375, 2580],
      });

      defaults.setEagerModelSync(true);
      for (const { path, content } of FRAMEWORK_TYPES) {
        defaults.addExtraLib(content, path);
      }
    }
  }

  /** Monaco language id used to highlight one of the project's languages. */
  monacoLanguage(language) {
    const monacoLanguages = {
      jsx: 'javascript',
      tsx: 'typescript',
      'preact-jsx': 'javascript',
      'solid-jsx': 'javascript',
      lit: 'javascript',
      svelte: 'html',
      vue: 'html',
    };
    return monacoLanguages[language] || language;
  }

  editorPreferences() {
    const { fontSize, tabSize, wordWrap, minimap } =
      this.stateManager.state.preferences;
    return { fontSize, tabSize, wordWrap, minimap: { enabled: minimap } };
  }

  /** Copy the editor's text into the project. */
  saveEditor() {
    this.currentFile.content = this.editor.getValue();
    this.stateManager.setState('files', this.files);
  }

  handleEditorChange() {
    if (this.isOpeningFile) return;
    clearTimeout(this.renderTimeout);
    this.renderTimeout = setTimeout(() => this.saveAndRender(), 500);
  }

  saveAndRender() {
    clearTimeout(this.renderTimeout);
    this.saveEditor();
    this.render();
  }

  save() {
    this.saveAndRender();
    this.updateStatus('Saved');
  }

  runEditorCode() {
    if (!this.editor.getValue().trim()) return;
    this.consoleEngine.addOutput('command', [`▶ Running ${this.currentFile.path}`]);
    this.saveAndRender();
    this.updateStatus('Ready');
  }

  async formatEditorCode() {
    const parsers = {
      javascript: 'babel',
      html: 'html',
      css: 'css',
    };
    const parser = parsers[this.currentFile.language];
    if (parser && typeof prettier !== 'undefined') {
      try {
        const formatted = await prettier.format(this.editor.getValue(), {
          parser,
          // JavaScript needs both babel and estree, and HTML can contain
          // scripts and styles
          plugins: Object.values(prettierPlugins),
          printWidth: 80,
          tabWidth: 2,
          semi: true,
          singleQuote: true,
        });
        this.editor.setValue(formatted);
        this.updateStatus('Code formatted');
        return;
      } catch (err) {
        this.consoleEngine.addOutput('warn', [`Format failed: ${err.message}`]);
      }
    }

    this.editor.getAction('editor.action.formatDocument').run();
  }

  /**
   * Show a file in the editor, discarding the editor's text. Use switchFile
   * unless that text is out of date.
   */
  openFile(path) {
    this.closeFileDrawer();
    this.stateManager.setState('session.openFile', path);

    document
      .querySelectorAll('.language-tab, .sidebar-file-item')
      .forEach((tab) => tab.classList.toggle('active', tab.dataset.path === path));

    const { language, content } = this.currentFile;
    monaco.editor.setModelLanguage(this.editor.getModel(), this.monacoLanguage(language));
    this.isOpeningFile = true;
    this.editor.setValue(content);
    this.isOpeningFile = false;
  }

  switchFile(path) {
    // The file list can be clicked before the editor has loaded
    if (!this.editor) return;
    this.saveEditor();
    this.openFile(path);
  }

  setupEditorScrollPassthrough() {
    this.addScrollPassthrough(
      byId('monaco-editor'),
      () => this.editor.getScrollHeight() > this.editor.getLayoutInfo().height,
    );
    this.addScrollPassthrough(
      byId('console-log'),
      (el) => el.scrollHeight > el.clientHeight,
    );
  }

  /** Scroll the page when the wheel is over a panel with nothing to scroll. */
  addScrollPassthrough(el, isScrollable) {
    el.addEventListener(
      'wheel',
      (e) => {
        if (isScrollable(el)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        window.scrollBy({ top: e.deltaY, left: 0 });
      },
      { passive: false, capture: true },
    );
  }

  // ========== Page and toolbar events ==========
  setupEventListeners() {
    // Prevent buttons in toolbars from keeping their focus active state after click
    document
      .querySelectorAll('.app-toolbar, .secondary-toolbar')
      .forEach((toolbar) => {
        toolbar.addEventListener('click', (e) => {
          const btn = e.target.closest('button');
          // Add a tiny delay to allow default action, then remove the focus state
          if (btn) setTimeout(() => btn.blur(), 10);
        });
      });

    document.querySelector('.mobile-clear-console').addEventListener('click', () => {
      this.consoleEngine.clearOutput();
    });
    document.querySelector('.mobile-clear-render').addEventListener('click', () => {
      this.htmlRenderer.clear();
    });

    document.addEventListener('keydown', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      if (e.key === 'p') {
        e.preventDefault();
        this.openQuickOpen();
      }
      if (e.key === 's') {
        e.preventDefault();
        this.save();
      }
    });

    window.addEventListener('message', (event) => this.receiveFrameMessage(event));
  }

  setupToolbar() {
    const actions = {
      'emergency-stop': () => this.emergencyStop(),
      'format-code': () => this.formatEditorCode(),
      'mobile-files-btn': () => this.toggleFileDrawer(),
      'mobile-drawer-overlay': () => this.closeFileDrawer(),
      'toolbar-more-btn': () => this.toggleMorePanel(),
      'header-templates': () => this.openTemplatesModal(),
      'header-loop-protection': () => this.toggleLoopProtection(),
      'tm-help': () => this.consoleEngine.printHelp(),
    };
    // Small screens show these in the "More" panel instead
    const sharedActions = {
      'font-increase': () => this.changeFontSize(1),
      'font-decrease': () => this.changeFontSize(-1),
      download: () => this.downloadCode(),
      share: () => this.shareViaURL(),
      fullscreen: () => this.toggleFullscreenPreview(),
      settings: () => this.openSettingsModal(),
      shortcuts: () => byId('shortcuts-modal').classList.add('active'),
    };
    for (const [name, action] of Object.entries(sharedActions)) {
      actions[`header-${name}`] = action;
      actions[`tm-${name}`] = action;
    }
    for (const [id, action] of Object.entries(actions)) {
      byId(id).addEventListener('click', action);
    }

    for (const id of ['toggle-theme', 'tm-theme']) {
      byId(id).addEventListener('click', (e) => this.togglePalettePicker(e.currentTarget));
    }
  }

  toggleMorePanel() {
    const panel = byId('toolbar-more-panel');
    const button = byId('toolbar-more-btn');
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
    button.classList.toggle('icon-btn--active', !panel.hidden);
  }

  toggleLoopProtection() {
    this.consoleEngine.toggleLoopProtection();
    const isEnabled = this.consoleEngine.loopProtectionEnabled;
    const btn = byId('header-loop-protection');
    btn.title = isEnabled ? 'Disable Loop Protection' : 'Enable Loop Protection';
    btn.classList.toggle('icon-btn--active', isEnabled);
    btn.classList.toggle('icon-btn--inactive', !isEnabled);
  }

  changeFontSize(step) {
    const { min, max } = JSConsoleApp.FONT_SIZE;
    const current = this.stateManager.getState('preferences.fontSize');
    const size = current + step;
    if (step > 0 ? size > max : size < min) {
      this.consoleEngine.addOutput('info', [
        `Font size is already at ${step > 0 ? `maximum (${max}px)` : `minimum (${min}px)`}`,
      ]);
      return;
    }
    this.stateManager.setState('preferences.fontSize', size);
    this.editor.updateOptions({ fontSize: size });
    this.consoleEngine.addOutput('info', [
      `Font size ${step > 0 ? 'increased' : 'decreased'} to ${size}px`,
    ]);
  }

  updateStatus(message) {
    byId('status-text').textContent = message;
  }

  showToast(message, { icon = 'check', duration = 2500 } = {}) {
    document.querySelector('.app-toast')?.remove();

    const iconShape =
      icon === 'check'
        ? '<polyline points="20 6 9 17 4 12"/>'
        : `<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/>
             <line x1="12" y1="16" x2="12.01" y2="16"/>`;

    const toast = document.createElement('div');
    toast.className = 'app-toast';
    toast.innerHTML = `<span class="toast-icon"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
             stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
             ${iconShape}
           </svg></span><span>${message}</span>`;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('toast-leaving');
      toast.addEventListener('animationend', () => toast.remove(), { once: true });
    }, duration);
  }

  showWelcomeMessage() {
    for (const line of [
      'Welcome to Multi-Language Web Console!',
      'JavaScript → Console | HTML/CSS/JS → Output tab',
      'Switch tabs freely - HTML+CSS+JS work together seamlessly',
      'All code executes automatically as you type - powered by loop detection',
      "View complete web pages in the 'Output' tab",
      "Use 'Clear Render' to start fresh, 'Clear Console' for JS output",
    ]) {
      this.consoleEngine.addOutput('info', [line]);
    }
  }

  // ========== Messages from the preview ==========
  receiveFrameMessage({ data, source }) {
    // Only trust messages from our preview iframe; ignore embedders, popups, etc.
    if (source !== this.htmlRenderer.renderFrame.contentWindow) return;

    // The source WindowProxy survives iframe navigation. Require the
    // capability generated with the current preview document as well.
    if (data?.token !== this.htmlRenderer.frameToken) return;
    if (!this._allowFrameMessage()) return;

    if (data.type === 'console') this._receiveConsoleMessage(data);
    if (data.type === 'repl-result') this._receiveReplResult(data);
  }

  _allowFrameMessage() {
    const now = Date.now();
    if (now - this._frameMessageWindowStart >= 1000) {
      this._frameMessageWindowStart = now;
      this._frameMessageCount = 0;
    }
    this._frameMessageCount++;
    return this._frameMessageCount <= JSConsoleApp.FRAME_PROTOCOL.maxMessagesPerSecond;
  }

  _receiveConsoleMessage({ method, args }) {
    const { consoleMethods, maxArgs } = JSConsoleApp.FRAME_PROTOCOL;
    if (!consoleMethods.has(method) || !Array.isArray(args) || args.length > maxArgs) {
      return;
    }
    if (method === 'clear') {
      this.consoleEngine.clearOutput();
      return;
    }

    try {
      const values = args.map((arg) => this._deserializeValue(arg));
      this.consoleEngine.addOutput(method, values);
    } catch {
      this.consoleEngine.addOutput('warn', [
        'Discarded an invalid preview-console message.',
      ]);
    }
  }

  _receiveReplResult({ id, isError, value }) {
    if (!this._replTimeouts.has(id)) return;
    clearTimeout(this._replTimeouts.get(id));
    this._replTimeouts.delete(id);

    try {
      const result = this._deserializeValue(value);
      if (isError) this.consoleEngine.addOutput('error', [result]);
      else if (result !== undefined) this.consoleEngine.addOutput('result', [result]);
    } catch {
      this.consoleEngine.addOutput('error', ['REPL returned an invalid value.']);
    }
  }

  /**
   * Rebuild a value the preview serialized. The preview runs untrusted code, so
   * nothing about the message's shape or size can be relied on.
   */
  _deserializeValue(serialized) {
    const limits = JSConsoleApp.FRAME_PROTOCOL;
    const seen = new Map();
    let nodes = 0;

    const toText = (value) => String(value ?? '').slice(0, limits.maxStringLength);

    const resolve = (node, depth) => {
      if (!node?.__type) throw new Error('Invalid preview value node');
      if (++nodes > limits.maxNodes || depth > limits.maxDepth) {
        return '[Preview value truncated]';
      }

      const value = node.__value;
      const items = Array.isArray(value) ? value.slice(0, limits.maxEntries) : [];
      const resolveChild = (child) => resolve(child, depth + 1);
      // Recorded before its contents, which may refer back to it
      const remember = (container) => {
        seen.set(node.__id, container);
        return container;
      };

      switch (node.__type) {
        case 'null':
          return null;
        case 'undefined':
          return undefined;
        case 'number':
          return typeof value === 'number' ? value : 0;
        case 'boolean':
          return value === true;
        case 'error': {
          const error = new Error(toText(value?.message));
          error.name = toText(value?.name || 'Error');
          if (value?.stack) error.stack = toText(value.stack);
          return error;
        }
        case 'date':
          return new Date(toText(value));
        case 'regexp':
          return new RegExp(
            toText(value?.source),
            toText(value?.flags).replace(/[^dgimsuvy]/g, ''),
          );
        case 'circular':
          return seen.get(node.__ref) ?? '[Circular]';
        case 'map': {
          const map = remember(new Map());
          for (const entry of items) {
            if (Array.isArray(entry) && entry.length === 2) {
              map.set(...entry.map(resolveChild));
            }
          }
          return map;
        }
        case 'set': {
          const set = remember(new Set());
          for (const item of items) set.add(resolveChild(item));
          return set;
        }
        case 'typedarray': {
          const isKnown = limits.typedArrays.has(node.__ctor);
          return new (isKnown ? globalThis[node.__ctor] : Array)(items);
        }
        case 'array': {
          const array = remember([]);
          for (const item of items) array.push(resolveChild(item));
          return array;
        }
        case 'object': {
          const object = remember(Object.create(null));
          for (const entry of items) {
            if (typeof entry?.key !== 'string') continue;
            const key = toText(entry.key);
            if (!['__proto__', 'prototype', 'constructor'].includes(key)) {
              object[key] = resolveChild(entry.value);
            }
          }
          return object;
        }
        default:
          return toText(value);
      }
    };

    return resolve(serialized, 0);
  }

  // ========== Output tabs and layout ==========
  setupTabSwitching() {
    document.querySelectorAll('.mobile-tab-button').forEach((button) => {
      button.addEventListener('click', () => this.switchToOutputTab(button.dataset.tab));
    });

    if (isMobile()) this.switchToOutputTab('editor');
    window.addEventListener('resize', () => this.handleMobileResize());
  }

  /** Show both panels on wide screens, and exactly one on small ones. */
  handleMobileResize() {
    const editorPanel = byId('editor-section').classList;
    const outputPanel = byId('output-section').classList;
    if (!isMobile()) {
      editorPanel.remove('mobile-panel-hidden');
      outputPanel.remove('output-collapsed');
    } else if (
      editorPanel.contains('mobile-panel-hidden') ===
      outputPanel.contains('output-collapsed')
    ) {
      this.switchToOutputTab('editor');
    }
  }

  switchToOutputTab(tab) {
    document.querySelectorAll('.mobile-tab-button').forEach((button) => {
      button.classList.toggle('active', button.dataset.tab === tab);
    });
    document.querySelectorAll('.mobile-clear-btn').forEach((button) => {
      button.style.display = button.dataset.tabTarget === tab ? 'inline-flex' : 'none';
    });

    if (isMobile()) {
      const showEditor = tab === 'editor';
      byId('editor-section').classList.toggle('mobile-panel-hidden', !showEditor);
      byId('output-section').classList.toggle('output-collapsed', showEditor);
      if (showEditor) return;
    }

    byId('console-output').classList.toggle('active', tab === 'console');
    byId('html-render').classList.toggle('active', tab === 'render');
    if (tab === 'render') this.render();
  }

  setupGutters() {
    const editorPanel = byId('editor-section');
    this.setupGutter({
      gutter: byId('split-gutter'),
      panel: editorPanel,
      statePath: 'session.paneSize',
      initial: 50,
      min: 15,
      max: 85,
      unit: '%',
      unitsPerPixel: () => 100 / editorPanel.parentElement.clientWidth,
    });
    this.setupGutter({
      gutter: byId('sidebar-gutter'),
      panel: byId('file-sidebar'),
      statePath: 'session.sidebarSize',
      initial: 200,
      min: 140,
      max: 400,
      unit: 'px',
      unitsPerPixel: () => 1,
    });
  }

  /** Let the user drag a gutter to resize the panel before it. */
  setupGutter({ gutter, panel, statePath, initial, min, max, unit, unitsPerPixel }) {
    const pointerX = (e) => (e.touches ? e.touches[0].clientX : e.clientX);
    const panelSize = () => parseFloat(panel.style.flexBasis);
    panel.style.flexBasis = `${this.stateManager.getState(statePath) ?? initial}${unit}`;

    let startX = 0;
    let startSize = 0;

    const onMove = (e) => {
      const size = startSize + (pointerX(e) - startX) * unitsPerPixel();
      panel.style.flexBasis = `${Math.min(max, Math.max(min, size))}${unit}`;
    };

    const onEnd = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('mouseup', onEnd);
      document.removeEventListener('touchend', onEnd);
      gutter.classList.remove('dragging');
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      this.stateManager.setState(statePath, panelSize());
    };

    const onStart = (e) => {
      startX = pointerX(e);
      startSize = panelSize();
      gutter.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      document.addEventListener('mousemove', onMove);
      document.addEventListener('touchmove', onMove, { passive: true });
      document.addEventListener('mouseup', onEnd);
      document.addEventListener('touchend', onEnd);
    };

    gutter.addEventListener('mousedown', onStart);
    gutter.addEventListener('touchstart', onStart, { passive: true });
  }

  /** Reveal the page below the app once the user keeps scrolling past its end. */
  setupIntentionalScrollReveal() {
    const appContainer = document.querySelector('.app-container');
    let intent = 0;
    let resetTimer = null;
    let touchY = null;

    const canScroll = (el, deltaY) => {
      const { overflowY } = window.getComputedStyle(el);
      if (!/(auto|scroll|overlay)/.test(overflowY)) return false;
      if (el.scrollHeight <= el.clientHeight + 1) return false;
      return deltaY < 0
        ? el.scrollTop > 0
        : deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    };

    const canAncestorScroll = (target, deltaY) => {
      for (let el = target; el !== appContainer; el = el.parentElement) {
        if (canScroll(el, deltaY)) return true;
      }
      return false;
    };

    const canEditorScroll = (target, deltaY) => {
      if (!target.closest('#editor-section')) return false;
      const scrollTop = this.editor.getScrollTop();
      const { height } = this.editor.getLayoutInfo();
      return deltaY < 0
        ? scrollTop > 0
        : deltaY > 0 && scrollTop + height < this.editor.getScrollHeight() - 1;
    };

    const canPanelScroll = (target, deltaY) => {
      const panel = target.closest('#file-sidebar, #editor-section, #output-section');
      return [...(panel?.querySelectorAll('*') || [])].some((el) => canScroll(el, deltaY));
    };

    const resetReveal = () => {
      clearTimeout(resetTimer);
      intent = 0;
      appContainer.style.setProperty('--page-reveal-offset', '0px');
    };

    const armReveal = (deltaY) => {
      intent += Math.min(deltaY, 48);
      if (intent >= 140) {
        resetReveal();
        window.scrollTo({ top: appContainer.offsetHeight - 8, behavior: 'smooth' });
        this.updateStatus('Showing details section');
        return;
      }

      const offset = Math.min(18, intent * 0.12);
      appContainer.style.setProperty('--page-reveal-offset', `${offset}px`);
      clearTimeout(resetTimer);
      resetTimer = setTimeout(resetReveal, 140);
    };

    const handleScroll = (event, deltaY) => {
      const { target } = event;
      const isPageScrolled = window.scrollY > 8;
      if (
        !isPageScrolled &&
        (deltaY <= 0 || canAncestorScroll(target, deltaY) || canEditorScroll(target, deltaY))
      ) {
        resetReveal();
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      if (isPageScrolled) window.scrollBy({ top: deltaY, left: 0, behavior: 'auto' });
      else if (canPanelScroll(target, deltaY)) resetReveal();
      else armReveal(deltaY);
    };

    window.addEventListener(
      'wheel',
      (event) => {
        if (event.deltaY && appContainer.contains(event.target)) {
          handleScroll(event, event.deltaY);
        }
      },
      { passive: false, capture: true },
    );

    window.addEventListener(
      'touchstart',
      (event) => {
        if (appContainer.contains(event.target)) touchY = event.touches[0].clientY;
      },
      { passive: true, capture: true },
    );

    window.addEventListener(
      'touchmove',
      (event) => {
        if (touchY === null || !appContainer.contains(event.target)) return;
        const deltaY = touchY - event.touches[0].clientY;
        touchY = event.touches[0].clientY;
        handleScroll(event, deltaY);
      },
      { passive: false, capture: true },
    );

    window.addEventListener('touchend', resetReveal, { passive: true, capture: true });
    window.addEventListener('mouseleave', resetReveal, { capture: true });
  }

  checkEmbedMode() {
    const isEmbedded = new URLSearchParams(window.location.search).has('embed');
    document.body.classList.toggle('embed-mode', isEmbedded);
  }

  // ========== Rendering ==========
  async render() {
    // Compilers are downloaded on demand, so an older request must never
    // replace a newer preview.
    const renderVersion = ++this._renderVersion;
    try {
      await this.buildPipeline.ensureCompilers(this.files);
    } catch (err) {
      if (renderVersion === this._renderVersion) this._showCompilerError(err);
      return;
    }
    if (renderVersion === this._renderVersion) this._renderFiles();
  }

  _showCompilerError(err) {
    const { path } = this.files.find(
      ({ language }) => language in BuildPipeline.COMPILER_LOADERS,
    );
    const message = `Failed to load compiler: ${err.message}`;
    this.consoleEngine.addOutput('error', [`[Build] ${message}`]);
    this.htmlRenderer.showErrors([{ path, message }]);
  }

  _renderFiles() {
    this.showEmergencyStop();
    try {
      const payload = this.buildPayload();
      for (const { path, message } of payload.errors) {
        this.consoleEngine.addOutput('error', [`[Build] ${path}: ${message}`]);
      }
      this.htmlRenderer.updateFrame(payload);
    } catch (err) {
      this.consoleEngine.addOutput('error', [`[Build] Internal error: ${err.message}`]);
    } finally {
      this.hideEmergencyStop();
    }
  }

  buildPayload() {
    return this.buildPipeline.process(this.files, {
      loopProtection: this.consoleEngine.loopProtectionEnabled,
    });
  }

  showEmergencyStop() {
    byId('emergency-stop').style.display = 'inline-block';
  }

  hideEmergencyStop() {
    byId('emergency-stop').style.display = 'none';
  }

  emergencyStop() {
    clearTimeout(this.renderTimeout);

    // An empty preview document takes the old one's timers and event loop
    // with it, without touching any of the app's own state.
    this.htmlRenderer.clear();

    this.updateStatus('🛑 Emergency stop activated!');
    this.hideEmergencyStop();
    this.consoleEngine.addOutput('warn', [
      '🛑 Emergency stop activated - Execution halted',
    ]);
  }

  toggleFullscreenPreview() {
    const existing = document.querySelector('.fullscreen-preview');
    if (existing) {
      existing.remove();
      return;
    }

    const container = document.createElement('div');
    container.className = 'fullscreen-preview';
    container.innerHTML = `
      <div class="fullscreen-preview-bar">
        <span>Fullscreen Preview</span>
        <button class="icon-btn" title="Close"><i data-lucide="x"></i></button>
      </div>`;

    const frame = document.createElement('iframe');
    frame.sandbox = 'allow-scripts allow-modals';
    frame.title = 'Fullscreen Preview';
    frame.srcdoc = this.htmlRenderer.buildCompleteDocument(this.buildPayload());
    container.appendChild(frame);

    const onKeydown = (e) => {
      if (e.key === 'Escape') close();
    };
    const close = () => {
      container.remove();
      document.removeEventListener('keydown', onKeydown);
    };
    container.querySelector('button').addEventListener('click', close);
    document.addEventListener('keydown', onKeydown);

    document.body.appendChild(container);
    drawIcons();
  }

  // ========== Theme ==========
  get themeMode() {
    return this.stateManager.getState('preferences.themeMode');
  }

  /** 'dark' or 'light', following the operating system in system mode. */
  get themeType() {
    if (this.themeMode !== 'system') return this.themeMode;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  get paletteId() {
    return this.stateManager.getState(`preferences.${this.themeType}Palette`);
  }

  setupPalettePicker() {
    const picker = byId('palette-picker');

    const modeBar = document.createElement('div');
    modeBar.className = 'palette-mode-bar';
    for (const mode of ['dark', 'light', 'system']) {
      const btn = document.createElement('button');
      btn.className = 'palette-mode-btn';
      btn.dataset.mode = mode;
      btn.textContent = mode.charAt(0).toUpperCase() + mode.slice(1);
      btn.addEventListener('click', () => this.switchMode(mode));
      modeBar.appendChild(btn);
    }
    const items = document.createElement('div');
    items.className = 'palette-items';
    picker.querySelector('.palette-list').replaceChildren(modeBar, items);

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#palette-picker, #toggle-theme, #tm-theme')) {
        picker.hidden = true;
      }
    });

    window
      .matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', () => this.applyTheme());
  }

  togglePalettePicker(anchor) {
    const picker = byId('palette-picker');
    picker.hidden = !picker.hidden;
    if (picker.hidden) return;
    const rect = anchor.getBoundingClientRect();
    picker.style.top = `${rect.bottom + 4}px`;
    picker.style.left = `${Math.max(10, rect.right - 180)}px`;
    picker.style.right = 'auto';
  }

  renderPalettePicker() {
    document.querySelectorAll('.palette-mode-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === this.themeMode);
    });

    const options = Object.entries(PALETTES)
      .filter(([, palette]) => palette.type === this.themeType)
      .map(([id, palette]) => {
        const btn = document.createElement('button');
        btn.className = `palette-option${id === this.paletteId ? ' active' : ''}`;
        btn.dataset.palette = id;
        btn.setAttribute('aria-label', `Switch to ${palette.label} theme`);
        btn.innerHTML = `
        <span class="palette-swatches">
          ${palette.swatches.map((c) => `<span class="palette-swatch" style="background:${c}"></span>`).join('')}
        </span>
        <span class="palette-label">${palette.label}</span>`;
        btn.addEventListener('click', () => this.switchPalette(id));
        return btn;
      });
    document.querySelector('.palette-items').replaceChildren(...options);
  }

  switchMode(mode) {
    this.stateManager.setState('preferences.themeMode', mode);
    this.applyTheme();
  }

  switchPalette(id) {
    const { type, label } = PALETTES[id];
    this.stateManager.setState(`preferences.${type}Palette`, id);
    this.applyTheme();
    byId('palette-picker').hidden = true;
    this.updateStatus(`Switched to ${label} theme`);
  }

  /** Show the mode and palette from the preferences everywhere. */
  applyTheme() {
    const isDark = this.themeType === 'dark';
    this.stateManager.setState('preferences.theme', this.themeType);

    // Inline styles on body beat both :root and body.dark-theme
    document.body.classList.toggle('dark-theme', isDark);
    for (const [property, value] of Object.entries(PALETTES[this.paletteId].tokens)) {
      document.body.style.setProperty(property, value);
    }
    this.htmlRenderer.renderFrame.style.backgroundColor = isDark ? '#161b22' : '#ffffff';
    if (this.editor) this.applyMonacoTheme();

    const icon = document.createElement('i');
    icon.dataset.lucide = isDark ? 'sun' : 'moon';
    byId('toggle-theme').replaceChildren(icon);
    drawIcons();

    this.renderPalettePicker();
  }

  applyMonacoTheme() {
    const { type, editor } = PALETTES[this.paletteId];
    monaco.editor.defineTheme('custom-palette', {
      base: type === 'dark' ? 'vs-dark' : 'vs',
      inherit: true,
      rules: editor.rules,
      colors: editor.colors,
    });
    monaco.editor.setTheme('custom-palette');
  }

  // ========== File list ==========
  renderFileTabs() {
    this.renderMobileTabs();
    this.renderFileTree();
    drawIcons();
  }

  renderMobileTabs() {
    const tabs = this.files.map(({ path, language }) => {
      const btn = document.createElement('button');
      btn.className = `language-tab${path === this.currentFile.path ? ' active' : ''}`;
      btn.dataset.path = path;
      btn.setAttribute('aria-label', `${path} editor`);
      btn.innerHTML = `
          <span class="tab-icon" aria-hidden="true"><i data-lucide="${JSConsoleApp.FILE_ICONS[language]}"></i></span>
          <div class="tab-content">
            <span class="tab-filename"></span>
          </div>`;
      btn.querySelector('.tab-filename').textContent = path;
      btn.addEventListener('click', () => this.switchFile(path));
      return btn;
    });
    byId('mobile-file-tabs').replaceChildren(...tabs);
  }

  renderFileTree() {
    const list = byId('sidebar-file-list');

    const newFolder = () => ({ folders: new Map(), files: [] });
    const root = newFolder();
    for (const { path, language } of this.files) {
      const folderNames = path.split('/');
      const name = folderNames.pop();
      let folder = root;
      for (const folderName of folderNames) {
        if (!folder.folders.has(folderName)) folder.folders.set(folderName, newFolder());
        folder = folder.folders.get(folderName);
      }
      folder.files.push({ path, language, name });
    }

    // Files line up with folder icons, past the space a chevron takes up
    list.classList.toggle('has-folders', root.folders.size > 0);
    list.replaceChildren(byId('new-file-form'), ...this._createTreeItems(root, 0, ''));
  }

  /** Elements for a folder's contents: subfolders, then files, both by name. */
  _createTreeItems({ folders, files }, depth, parentPath) {
    return [
      ...[...folders]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, folder]) =>
          this._createFolderItem(name, folder, depth, `${parentPath}${name}`),
        ),
      ...files
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((file) => this._createFileItem(file, depth)),
    ];
  }

  _createFolderItem(name, folder, depth, path) {
    const isCollapsed = this.collapsedFolders.has(path);
    const item = document.createElement('div');
    item.className = `sidebar-folder${isCollapsed ? ' collapsed' : ''}`;

    const toggle = document.createElement('button');
    toggle.className = 'sidebar-folder-toggle';
    toggle.style.setProperty('--depth', depth);
    toggle.setAttribute('aria-expanded', String(!isCollapsed));
    toggle.innerHTML = `
            <span class="folder-chevron" aria-hidden="true"><i data-lucide="chevron-down"></i></span>
            <span class="sidebar-file-icon" aria-hidden="true"><i data-lucide="folder" class="folder-closed"></i><i data-lucide="folder-open" class="folder-opened"></i></span>
            <span class="sidebar-folder-name"></span>`;
    toggle.querySelector('.sidebar-folder-name').textContent = name;
    toggle.addEventListener('click', () => {
      const nowCollapsed = item.classList.toggle('collapsed');
      toggle.setAttribute('aria-expanded', String(!nowCollapsed));
      if (nowCollapsed) this.collapsedFolders.add(path);
      else this.collapsedFolders.delete(path);
    });
    toggle.addEventListener('contextmenu', (e) =>
      this.showContextMenu(e, [
        { label: 'New File', icon: 'file-plus', action: () => this.createFileInFolder(path) },
        {
          label: 'Delete Folder',
          icon: 'trash-2',
          isDanger: true,
          action: () => this.deleteFolder(path),
        },
      ]),
    );

    const content = document.createElement('div');
    content.className = 'sidebar-folder-content';
    content.style.setProperty('--depth', depth);
    content.append(...this._createTreeItems(folder, depth + 1, `${path}/`));

    item.append(toggle, content);
    return item;
  }

  _createFileItem({ path, language, name }, depth) {
    const btn = document.createElement('button');
    btn.className = `sidebar-file-item${path === this.currentFile.path ? ' active' : ''}`;
    btn.dataset.path = path;
    btn.style.setProperty('--depth', depth);
    btn.setAttribute('aria-label', `Open ${path}`);
    btn.innerHTML = `
            <span class="sidebar-file-icon" aria-hidden="true"><i data-lucide="${JSConsoleApp.FILE_ICONS[language]}"></i></span>
            <span class="sidebar-file-meta">
              <span class="sidebar-file-name"></span>
            </span>`;
    btn.querySelector('.sidebar-file-name').textContent = name;
    btn.addEventListener('click', () => this.switchFile(path));
    btn.addEventListener('contextmenu', (e) =>
      this.showContextMenu(e, [
        { label: 'Rename', icon: 'pencil', action: () => this.startRenameFile(path) },
        { label: 'Duplicate', icon: 'copy', action: () => this.duplicateFile(path) },
        {
          label: 'Delete',
          icon: 'trash-2',
          isDanger: true,
          action: () => this.deleteFile(path),
        },
      ]),
    );
    return btn;
  }

  showContextMenu(e, items) {
    e.preventDefault();
    document.querySelector('.file-context-menu')?.remove();

    const menu = document.createElement('div');
    menu.className = 'file-context-menu';
    for (const { label, icon, isDanger, action } of items) {
      const item = document.createElement('button');
      item.className = `context-menu-item${isDanger ? ' context-menu-item--danger' : ''}`;
      item.innerHTML = `<i data-lucide="${icon}" aria-hidden="true"></i> ${label}`;
      item.addEventListener('click', action);
      menu.appendChild(item);
    }
    document.body.appendChild(menu);
    drawIcons();

    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.min(e.clientX, window.innerWidth - width - 4)}px`;
    menu.style.top = `${Math.min(e.clientY, window.innerHeight - height - 4)}px`;

    document.addEventListener('click', () => menu.remove(), { once: true, capture: true });
  }

  openFileDrawer() {
    this.setFileDrawer(true);
  }

  closeFileDrawer() {
    this.setFileDrawer(false);
  }

  toggleFileDrawer() {
    this.setFileDrawer(!byId('file-sidebar').classList.contains('drawer-open'));
  }

  setFileDrawer(isOpen) {
    byId('file-sidebar').classList.toggle('drawer-open', isOpen);
    byId('mobile-drawer-overlay').classList.toggle('active', isOpen);
    byId('mobile-files-btn').setAttribute('aria-expanded', String(isOpen));
  }

  // ========== File operations ==========
  /** Why a file cannot be created at this path, or null if it can. */
  pathProblem(path) {
    if (!this.stateManager.isSafeFilePath(path)) {
      return 'Use a relative file path without "." or ".." segments.';
    }
    if (this.files.some((file) => file.path === path)) {
      return `File "${path}" already exists.`;
    }
    return null;
  }

  addFile(file) {
    this.stateManager.setState('files', [...this.files, file]);
    this.switchFile(file.path);
  }

  addEmptyFile(path) {
    const language = BuildPipeline.languageForPath(path, this.files);
    this.addFile({ path, language, content: '' });
  }

  /** Example path for the new-file inputs, in the kind of file the project uses. */
  exampleFilePath(folder) {
    const extension = this.files
      .map(({ path }) => path.match(/\.(jsx|tsx|svelte|vue|ts)$/i)?.[1].toLowerCase())
      .find(Boolean);
    return `${folder}Button.${extension || 'js'}`;
  }

  setupNewFileForm() {
    const form = byId('new-file-form');
    const input = byId('new-file-name');

    const show = () => {
      input.placeholder = this.exampleFilePath('components/');
      form.hidden = false;
      input.value = '';
      input.focus();
    };
    const hide = () => {
      form.hidden = true;
      input.value = '';
    };

    byId('sidebar-new-file-btn').addEventListener('click', show);
    byId('mobile-new-file-btn').addEventListener('click', () => {
      show();
      this.openFileDrawer();
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hide();
    });
    input.addEventListener('blur', () => {
      if (!input.value.trim()) hide();
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const path = input.value.trim();
      if (!path) return;
      hide();
      const problem = this.pathProblem(path);
      if (problem) this.consoleEngine.addOutput('warn', [problem]);
      else this.addEmptyFile(path);
    });
  }

  createFileInFolder(folderPath) {
    const name = prompt(
      `New file in ${folderPath}/\nTo add a subfolder, include it in the name, e.g. ${this.exampleFilePath('forms/')}`,
      'newfile.js',
    )?.trim();
    if (!name) return;

    const path = `${folderPath}/${name}`;
    const problem = this.pathProblem(path);
    if (problem) this.updateStatus(problem);
    else this.addEmptyFile(path);
  }

  duplicateFile(path) {
    const { language, content } = this.files.find((file) => file.path === path);
    const [, base, extension] = path.match(/^(.*?)(\.[^./]*)?$/);

    let newPath = `${base}-copy${extension || ''}`;
    for (let i = 2; this.pathProblem(newPath); i++) {
      newPath = `${base}-copy-${i}${extension || ''}`;
    }

    this.addFile({ path: newPath, language, content });
    this.updateStatus(`Duplicated to ${newPath}`);
  }

  startRenameFile(path) {
    const item = document.querySelector(
      `.sidebar-file-item[data-path="${CSS.escape(path)}"]`,
    );

    // Replace the button with a div so the input is fully interactive
    const wrapper = document.createElement('div');
    wrapper.className = item.className;
    wrapper.style.cssText = item.style.cssText;
    wrapper.innerHTML = `
      ${item.querySelector('.sidebar-file-icon').outerHTML}
      <span class="sidebar-file-meta">
        <input class="rename-input" type="text" spellcheck="false" />
      </span>`;
    item.replaceWith(wrapper);

    const input = wrapper.querySelector('.rename-input');
    input.value = path;
    input.focus();
    input.select();

    // Removing the input also blurs it, so only the first call counts
    let isDone = false;
    const finish = (newPath) => {
      if (isDone) return;
      isDone = true;
      if (newPath && newPath !== path) this.renameFile(path, newPath);
      else this.renderFileTabs();
    };

    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      finish(e.key === 'Enter' ? input.value.trim() : path);
    });
    input.addEventListener('blur', () => finish(input.value.trim()));
  }

  renameFile(oldPath, newPath) {
    const problem = this.pathProblem(newPath);
    if (problem) {
      this.consoleEngine.addOutput('warn', [problem]);
      this.renderFileTabs();
      return;
    }

    // Keep edits that the debounced save has not written yet
    this.saveEditor();

    const { files, currentFile } = this;
    const file = files.find(({ path }) => path === oldPath);
    const language = BuildPipeline.languageForPath(newPath, files, file);
    // Imports and HTML tags follow the file to its new name
    const changes = this.buildPipeline.renameReferences(files, oldPath, newPath);
    for (const changed of files) {
      changed.content = changes.get(changed.path) ?? changed.content;
    }
    Object.assign(file, { path: newPath, language });

    this.stateManager.setState('session.openFile', currentFile.path);
    this.stateManager.setState('files', files);

    if (this.editor.getValue() !== currentFile.content) {
      this.openFile(currentFile.path);
    } else {
      monaco.editor.setModelLanguage(
        this.editor.getModel(),
        this.monacoLanguage(currentFile.language),
      );
    }

    this.render();
    this.updateStatus(`Renamed to ${newPath}`);
  }

  deleteFile(path) {
    const index = this.files.findIndex((file) => file.path === path);
    if (this._removeFiles((file) => file.path === path, index)) {
      this.updateStatus(`Deleted ${path}`);
    }
  }

  deleteFolder(folderPath) {
    const isInFolder = ({ path }) => path.startsWith(`${folderPath}/`);
    const count = this.files.filter(isInFolder).length;
    if (!confirm(`Delete folder "${folderPath}" and its ${count} file(s)?`)) return;

    if (this._removeFiles(isInFolder, 0)) this.collapsedFolders.delete(folderPath);
  }

  /**
   * Remove files, unless that would leave the project empty.
   *
   * @param {(file) => boolean} isRemoved
   * @param {number} nextIndex which remaining file to open if the open one goes
   * @returns {boolean} whether the files were removed
   */
  _removeFiles(isRemoved, nextIndex) {
    const remaining = this.files.filter((file) => !isRemoved(file));
    if (remaining.length === 0) {
      this.consoleEngine.addOutput('warn', ['Cannot delete the last file.']);
      return false;
    }

    const wasOpen = isRemoved(this.currentFile);
    this.stateManager.setState('files', remaining);
    if (wasOpen) this.openFile((remaining[nextIndex] || remaining.at(-1)).path);
    return true;
  }

  downloadCode() {
    // JSZip comes from a CDN and can be missing
    if (typeof JSZip === 'undefined') {
      this.files.forEach(({ path, content }, index) => {
        const blob = new Blob([content], { type: 'text/plain' });
        setTimeout(() => saveAs(blob, path.split('/').pop()), index * 200);
      });
      return;
    }

    const zip = new JSZip();
    this.files.forEach(({ path, content }) => zip.file(path, content));
    zip.generateAsync({ type: 'blob' }).then((blob) => {
      saveAs(blob, 'project.zip');
      this.updateStatus('Project downloaded as ZIP');
    });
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
    this.saveEditor();
    const { files } = this;
    let total = files.reduce((sum, { content }) => sum + content.length, 0);
    const imported = [];
    const skipped = [];
    for (const { path, content } of read) {
      const existing = files.find((file) => file.path === path);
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
        const language = BuildPipeline.languageForPath(path, files);
        files.push({ path, language, content });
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
    this.openFile(imported.at(-1));
    this.updateStatus(`Imported ${imported.length} file(s)`);
  }

  setupDragDrop() {
    const overlay = byId('drag-overlay');
    let dragCounter = 0; // enter and leave also fire for every nested element

    document.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragCounter++;
      overlay.classList.add('active');
    });

    document.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragCounter--;
      if (dragCounter === 0) overlay.classList.remove('active');
    });

    document.addEventListener('dragover', (e) => e.preventDefault());

    document.addEventListener('drop', (e) => {
      e.preventDefault();
      dragCounter = 0;
      overlay.classList.remove('active');
      if (e.dataTransfer.files.length > 0) this.importFiles([...e.dataTransfer.files]);
    });
  }

  // ========== Quick Open (Ctrl+P) ==========
  setupQuickOpen() {
    const overlay = byId('quick-open-overlay');
    const input = byId('quick-open-input');

    input.addEventListener('input', () => this._renderQuickOpenResults(input.value));
    input.addEventListener('keydown', (e) => {
      const items = [...overlay.querySelectorAll('.quick-open-item')];
      const index = items.findIndex((item) => item.classList.contains('selected'));
      const select = (selected) =>
        items.forEach((item, i) => item.classList.toggle('selected', i === selected));

      if (e.key === 'ArrowDown') select(Math.min(index + 1, items.length - 1));
      else if (e.key === 'ArrowUp') select(Math.max(index - 1, 0));
      else if (e.key === 'Enter') items[index]?.click();
      else if (e.key === 'Escape') overlay.hidden = true;
      else return;
      e.preventDefault();
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.hidden = true;
    });
  }

  openQuickOpen() {
    const input = byId('quick-open-input');
    byId('quick-open-overlay').hidden = false;
    input.value = '';
    input.focus();
    this._renderQuickOpenResults('');
  }

  _renderQuickOpenResults(query) {
    const items = this.files
      .filter(({ path }) => path.toLowerCase().includes(query.toLowerCase()))
      .map(({ path }, i) => {
        const item = document.createElement('div');
        item.className = `quick-open-item${i === 0 ? ' selected' : ''}`;
        item.innerHTML = '<i data-lucide="file" aria-hidden="true"></i><span></span>';
        item.querySelector('span').textContent = path;
        item.addEventListener('click', () => {
          this.switchFile(path);
          byId('quick-open-overlay').hidden = true;
        });
        return item;
      });
    byId('quick-open-results').replaceChildren(...items);
    drawIcons();
  }

  // ========== Dialogs and settings ==========
  setupModals() {
    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay || e.target.closest('[data-dismiss="modal"]')) {
          overlay.classList.remove('active');
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      // A confirmation sits on top of the dialog that opened it
      const active = [...document.querySelectorAll('.modal-overlay.active')];
      const confirmation = active.find((m) => m.getAttribute('role') === 'alertdialog');
      (confirmation ? [confirmation] : active).forEach((m) => m.classList.remove('active'));
    });
  }

  setupSettings() {
    const preferenceInputs = {
      tabSize: byId('setting-tab-size'),
      wordWrap: byId('setting-word-wrap'),
      fontSize: byId('setting-font-size'),
      minimap: byId('setting-minimap'),
    };
    const autoSaveInput = byId('setting-auto-save');

    this.openSettingsModal = () => {
      for (const [name, input] of Object.entries(preferenceInputs)) {
        input.value = String(this.stateManager.getState(`preferences.${name}`));
      }
      autoSaveInput.value = String(this.stateManager.getState('session.autoSaveEnabled'));
      byId('settings-modal').classList.add('active');
    };

    byId('settings-modal').addEventListener('change', () => {
      const { tabSize, wordWrap, fontSize, minimap } = preferenceInputs;
      const preferences = {
        tabSize: Number(tabSize.value),
        wordWrap: wordWrap.value,
        fontSize: parseInt(fontSize.value, 10) || 14,
        minimap: minimap.value === 'true',
      };
      for (const [name, value] of Object.entries(preferences)) {
        this.stateManager.setState(`preferences.${name}`, value);
      }
      this.stateManager.setState('session.autoSaveEnabled', autoSaveInput.value === 'true');
      this.editor.updateOptions(this.editorPreferences());
    });
  }

  // ========== Console input ==========
  setupConsoleREPL() {
    const input = byId('console-repl-input');
    const autocomplete = new AutocompleteManager(input);

    input.addEventListener('keydown', (e) => {
      // Autocomplete handles its keys first
      if (e.defaultPrevented || autocomplete.isVisible) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        const code = input.value.trim();
        input.value = '';
        if (code) this.runCommand(code);
      }

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const command = this.consoleEngine.navigateHistory(e.key === 'ArrowUp' ? -1 : 1);
        if (command !== null) input.value = command;
      }
    });
  }

  /** Run a console command in the preview, which answers with a message. */
  runCommand(code) {
    this.consoleEngine.addOutput('command', [code]);
    this.consoleEngine.recordCommand(code);

    const id = crypto.randomUUID();
    const timeout = setTimeout(() => {
      this._replTimeouts.delete(id);
      this.consoleEngine.addOutput('error', ['REPL timed out.']);
    }, 5000);
    this._replTimeouts.set(id, timeout);

    const { renderFrame, frameToken } = this.htmlRenderer;
    renderFrame.contentWindow.postMessage({ type: 'repl', id, code, token: frameToken }, '*');
  }

  // ========== Share via URL ==========
  async shareViaURL() {
    this.updateStatus('Generating share URL…');
    try {
      const payload = JSON.stringify(
        this.files.map((f, i) => ({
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
      const { origin, pathname } = window.location;
      const url = `${origin}${pathname}#project=br:${toBase64Url(compressed)}`;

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
    } catch {
      this.updateStatus('Failed to generate share URL');
    }
  }

  /** @returns {Promise<boolean>} whether a shared project was loaded */
  async loadFromURL() {
    const { hash, pathname, search } = window.location;
    if (!hash.startsWith('#project=')) return false;

    this.updateStatus('Loading shared project…');
    const removeHash = () => history.replaceState(null, '', pathname + search);
    try {
      if (hash.length > JSConsoleApp.SHARE_LIMITS.maxHashLength) {
        throw new Error('Shared project URL is too large');
      }

      const approved = window.confirm(
        'This shared project may contain untrusted code. Load it into the editor without running it?',
      );
      if (!approved) {
        removeHash();
        this.updateStatus('Shared project not loaded');
        return false;
      }

      const { files, template } = await this._decodeSharedProject(
        hash.slice('#project='.length),
      );
      this.stateManager.setState('files', files);
      this.stateManager.setState(
        'session.template',
        JSConsoleApp.templateName(template) ? template : this.detectTemplate(files),
      );
      this.openFile(files[0].path);
      removeHash();
      // Opening a share link is not permission to execute its code. Leave a
      // blank sandbox until the user intentionally presses Run.
      this.htmlRenderer.clear();
      this.showToast('Shared project loaded — review it, then press Run', {
        icon: 'info',
        duration: 5000,
      });
      this.updateStatus('Shared project loaded — not executed');
      return true;
    } catch {
      this.updateStatus('Failed to load shared project');
      return false;
    }
  }

  /** Decode a share link's project, dropping files that are not valid. */
  async _decodeSharedProject(encoded) {
    const limits = JSConsoleApp.SHARE_LIMITS;
    let json;
    if (encoded.startsWith('br:')) {
      const brotli = await getBrotli();
      const decompressed = brotli.decompress(fromBase64Url(encoded.slice(3)));
      if (decompressed.length > limits.maxDecodedBytes) {
        throw new Error('Shared project expands beyond the allowed size');
      }
      json = new TextDecoder().decode(decompressed);
    } else {
      // Links made before compression was added
      json = decodeURIComponent(escape(atob(encoded)));
    }

    const data = JSON.parse(json);
    if (!Array.isArray(data) || data.length > limits.maxFiles) {
      throw new Error('Shared project is not a valid list of files');
    }

    const paths = new Set();
    const files = data
      .filter(
        ({ p, l, c }) =>
          typeof p === 'string' &&
          typeof c === 'string' &&
          this.stateManager.isSafeFilePath(p) &&
          StateManager.STATE_LIMITS.languages.has(l) &&
          c.length <= limits.maxFileLength &&
          !paths.has(p) &&
          paths.add(p),
      )
      .map(({ p, l, c }) => ({ path: p, language: l, content: c }));
    if (files.length === 0) throw new Error('Shared project has no valid files');

    return { files, template: data[0].t };
  }

  // ========== Starter templates ==========
  static templateName(key) {
    if (key === 'blank') return 'Blank Project';
    return Object.hasOwn(TEMPLATES, key) ? TEMPLATES[key].name : null;
  }

  /** Projects that don't say which template they use get the closest match. */
  ensureTemplate() {
    if (JSConsoleApp.templateName(this.stateManager.getState('session.template'))) return;
    this.stateManager.setState('session.template', this.detectTemplate(this.files));
  }

  detectTemplate(files) {
    return detectTemplate(files, TEMPLATES, StateManager.DEFAULT_STATE.files);
  }

  /** Show the selected starter template in the status bar. */
  updateTemplateName() {
    const name = JSConsoleApp.templateName(this.stateManager.getState('session.template'));
    const label = byId('template-name');
    label.textContent = name;
    label.title = `Starter template: ${name}`;
  }

  showWelcomePicker() {
    const picker = byId('welcome-picker');
    const className = 'welcome-picker-card';
    byId('welcome-picker-grid').replaceChildren(
      this._createTemplateCard(className, 'blank', 'Start from scratch', () => {
        picker.hidden = true;
        this.render();
      }),
      ...Object.entries(TEMPLATES).map(([key, { desc }]) =>
        this._createTemplateCard(className, key, desc, () => {
          picker.hidden = true;
          this.loadTemplate(key);
        }),
      ),
    );
    picker.hidden = false;
  }

  openTemplatesModal() {
    const cards = Object.entries(TEMPLATES).map(([key, { desc }]) =>
      this._createTemplateCard('template-card', key, desc, () => this.chooseTemplate(key)),
    );
    byId('templates-grid').replaceChildren(...cards);
    byId('templates-modal').classList.add('active');
  }

  _createTemplateCard(className, key, description, onClick) {
    const card = document.createElement('div');
    card.className = className;
    card.innerHTML = `
        <div class="${className}-icon">${TEMPLATE_ICONS[key]}</div>
        <div class="${className}-name">${JSConsoleApp.templateName(key)}</div>
        <div class="${className}-desc">${description}</div>`;
    card.addEventListener('click', onClick);
    return card;
  }

  /** Load a template, asking first if that would throw away the user's work. */
  chooseTemplate(key) {
    const load = () => {
      byId('templates-modal').classList.remove('active');
      this.loadTemplate(key);
    };
    const changed = this.unsavedTemplateChanges();
    if (changed.length === 0) load();
    else this.confirmReplaceFiles(JSConsoleApp.templateName(key), changed, load);
  }

  /** Paths of files that differ from the template the project started from. */
  unsavedTemplateChanges() {
    // Include typing that the debounced save has not written yet
    this.saveEditor();
    const template = this.stateManager.getState('session.template');
    const originals =
      template === 'blank' ? StateManager.DEFAULT_STATE.files : TEMPLATES[template].files;
    return changedFiles(this.files, originals);
  }

  confirmReplaceFiles(templateName, changed, onConfirm) {
    const modal = byId('replace-files-modal');
    const maxShown = 5;

    byId('replace-files-message').textContent =
      `Switching to ${templateName} replaces every file in this project. ` +
      'You will lose your changes to:';
    const names = changed.slice(0, maxShown);
    if (changed.length > maxShown) {
      names.push(`and ${changed.length - maxShown} more`);
    }
    byId('replace-files-list').replaceChildren(
      ...names.map((name) => {
        const item = document.createElement('li');
        item.textContent = name;
        return item;
      }),
    );
    byId('replace-files-confirm').onclick = () => {
      modal.classList.remove('active');
      onConfirm();
    };

    modal.classList.add('active');
    byId('replace-files-cancel').focus();
  }

  loadTemplate(key) {
    const files = structuredClone(TEMPLATES[key].files);
    this.stateManager.setState('files', files);
    this.stateManager.setState('session.template', key);
    this.openFile(files[0].path);
    this.render();
    this.updateStatus(`Loaded template: ${TEMPLATES[key].name}`);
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
