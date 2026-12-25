class StateManager {
  static STATE_VERSION = '2.2.0';

  static STORAGE_KEYS = {
    appState: 'js-console-app-state',
    // Raw copy of saved state that could not be loaded, kept for recovery
    rejectedState: 'js-console-app-state-rejected',
  };

  static STATE_LIMITS = {
    maxPathLength: 240,
    // Size limits apply when files are imported. They must not decide whether a
    // saved project loads, or outgrowing them would throw away the user's work.
    maxFiles: 100,
    maxFileContentLength: 200000,
    maxTotalContentLength: 1000000,
    languages: new Set([
      'javascript', 'jsx', 'typescript', 'tsx', 'html', 'css',
      'preact-jsx', 'lit', 'svelte', 'vue', 'solid-jsx',
      'json', 'markdown', 'plaintext',
    ]),
  };

  static DEFAULT_STATE = {
    version: StateManager.STATE_VERSION,
    preferences: {
      theme: 'dark',
      themeMode: 'dark',
      darkPalette: 'deep-navy',
      lightPalette: 'botanical',
      language: 'javascript',
      fontSize: 14,
      tabSize: 2,
      wordWrap: 'on',
      minimap: false,
    },

    files: [
      {
        path: 'script.js',
        language: 'javascript',
        content: `// Welcome to JS Formatter Console!
// Press Ctrl+Enter (Cmd+Enter on Mac) to run.

// --- Logging ---
console.log("Hello from JS Console!");
console.info("Supports info, warn, and error too.");
console.warn("This is a warning.");
console.error("This is an error.");

// --- Objects & Arrays ---
const user = { name: "Finny", role: "developer", active: true };
console.log("User:", user);

const nums = [1, 2, 3, 4, 5];
const doubled = nums.map(n => n * 2);
console.log("Doubled:", doubled);

// --- Async ---
const result = await Promise.resolve("Async works too!");
console.log(result);`,
      },
      {
        path: 'index.html',
        language: 'html',
        content: `<!-- Switch to the Output tab to preview this -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Preview</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="card">
    <div class="badge">Live Preview</div>
    <h1>JS Formatter Console</h1>
    <p>Edit the files, then check the <strong>Output</strong> tab to see your page rendered live.</p>
    <div class="features">
      <div class="feature">JavaScript</div>
      <div class="feature">CSS</div>
      <div class="feature">HTML</div>
    </div>
    <button onclick="this.textContent = 'It works!'" class="btn">Click me</button>
  </div>
  <script type="module" src="script.js"></script>
</body>
</html>`,
      },
      {
        path: 'style.css',
        language: 'css',
        content: `/* Switch to the Output tab to preview styles */
* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: system-ui, sans-serif;
  background: #0d1117;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem;
}

.card {
  background: #161b22;
  border: 1px solid #21262d;
  border-radius: 16px;
  padding: 2.5rem;
  max-width: 480px;
  width: 100%;
  text-align: center;
}

.badge {
  display: inline-block;
  background: rgba(8,145,178,0.15);
  color: #22d3ee;
  border: 1px solid rgba(8,145,178,0.3);
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  padding: 4px 12px;
  margin-bottom: 1.25rem;
}

h1 {
  font-size: 1.75rem;
  font-weight: 700;
  color: #e6edf3;
  margin-bottom: 0.75rem;
}

p {
  color: #8b949e;
  font-size: 0.95rem;
  margin-bottom: 1.5rem;
}

.features {
  display: flex;
  gap: 0.5rem;
  justify-content: center;
  margin-bottom: 1.5rem;
}

.feature {
  background: #21262d;
  color: #e6edf3;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 0.85rem;
}

.btn {
  background: #238636;
  color: #ffffff;
  border: 1px solid rgba(240,246,252,0.1);
  padding: 10px 20px;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
  transition: .2s ease;
}

.btn:hover { background: #2ea043; }`,
      },
    ],
    session: {
      openFile: 'script.js',
      template: 'blank', // key of the selected starter template
      paneSize: 50,
      autoSaveEnabled: true,
    },
  };

  constructor() {
    this.state = this.loadState();
    this.subscribers = new Map();
    this.autoSaveTimeout = null;
    this.autoSaveDelay = 1000;
    this.hasUnsavedChanges = false;

    this.setupAutoSave();
  }

  loadState() {
    let storedState = null;
    try {
      storedState = localStorage.getItem(StateManager.STORAGE_KEYS.appState);
      if (!storedState) return this.createDefaultState();

      const parsedState = JSON.parse(storedState);

      // Migrate before validating: older schemas are not valid current state
      const state =
        parsedState?.version === StateManager.STATE_VERSION
          ? parsedState
          : this.migrateState(parsedState);
      if (this.validateState(state)) {
        // Preferences that were never saved get their defaults
        const { preferences } = StateManager.DEFAULT_STATE;
        return { ...state, preferences: { ...preferences, ...state.preferences } };
      }
      console.error('Saved state is not valid');
    } catch (error) {
      console.error('Failed to load state:', error);
    }

    this.keepRejectedState(storedState);
    return this.createDefaultState();
  }

  /**
   * Keep saved state that could not be loaded, since the defaults that replace
   * it will be saved over the original.
   */
  keepRejectedState(storedState) {
    if (!storedState) return;
    try {
      localStorage.setItem(StateManager.STORAGE_KEYS.rejectedState, storedState);
      console.warn(
        `The unreadable project was kept in localStorage under "${StateManager.STORAGE_KEYS.rejectedState}".`,
      );
    } catch (error) {
      console.error('Failed to keep the unreadable project:', error);
    }
  }

  createDefaultState() {
    return structuredClone(StateManager.DEFAULT_STATE);
  }

  validateState(state) {
    if (!state.preferences || !state.session) return false;
    if (!Array.isArray(state.files) || state.files.length === 0) return false;

    if (!('theme' in state.preferences) || !('language' in state.preferences)) return false;

    const paths = new Set();
    for (const file of state.files) {
      if (
        !file ||
        typeof file.path !== 'string' ||
        typeof file.language !== 'string' ||
        typeof file.content !== 'string' ||
        !StateManager.STATE_LIMITS.languages.has(file.language) ||
        !this.isSafeFilePath(file.path) ||
        paths.has(file.path)
      ) {
        return false;
      }
      paths.add(file.path);
    }

    return true;
  }

  isSafeFilePath(path) {
    if (
      path.length === 0 ||
      path.length > StateManager.STATE_LIMITS.maxPathLength ||
      path.includes('\\') ||
      path.includes('\0') ||
      path.startsWith('/')
    ) {
      return false;
    }
    return path.split('/').every((part) => part && part !== '.' && part !== '..');
  }

  /**
   * Migrate state from older versions. The caller validates the result.
   */
  migrateState(oldState) {
    const newState = this.createDefaultState();
    newState.session.template = null; // unknown: the app detects it
    Object.assign(newState.preferences, oldState.preferences);

    // The first versions had one file per language instead of a list of files
    const pathByLanguage = {
      javascript: 'script.js',
      html: 'index.html',
      css: 'style.css',
    };
    const { openFile, currentLanguage } = oldState.session || {};
    newState.session.openFile =
      openFile || pathByLanguage[currentLanguage] || 'script.js';

    if (Array.isArray(oldState.files)) {
      newState.files = oldState.files;
    } else {
      for (const [language, path] of Object.entries(pathByLanguage)) {
        const content = oldState.codeContent?.[language];
        if (content) newState.files.find((f) => f.path === path).content = content;
      }
    }

    return newState;
  }

  scheduleSave() {
    this.hasUnsavedChanges = true;
    clearTimeout(this.autoSaveTimeout);
    this.autoSaveTimeout = setTimeout(() => this.saveNow(), this.autoSaveDelay);
  }

  saveNow() {
    try {
      this.state.session.lastSaved = new Date().toISOString();
      localStorage.setItem(
        StateManager.STORAGE_KEYS.appState,
        JSON.stringify(this.state),
      );
      this.hasUnsavedChanges = false;
    } catch (error) {
      console.error('Failed to save state:', error);
    }
  }

  setupAutoSave() {
    window.addEventListener('beforeunload', () => this.saveNow());

    // Retries a save that failed, which matters most on mobile, where
    // beforeunload is unreliable.
    setInterval(() => {
      if (this.state.session.autoSaveEnabled && this.hasUnsavedChanges) {
        this.saveNow();
      }
    }, 30000);
  }

  /** Read a value by its dotted path, such as `preferences.theme`. */
  getState(path) {
    return path.split('.').reduce((obj, key) => obj?.[key], this.state);
  }

  setState(path, value) {
    const keys = path.split('.');
    const lastKey = keys.pop();
    const target = keys.reduce((obj, key) => obj[key], this.state);
    target[lastKey] = value;

    this.scheduleSave();
    this.subscribers.get(path)?.forEach((callback) => callback());
  }

  /** Call back after every `setState` for exactly this path. */
  subscribe(path, callback) {
    const callbacks = this.subscribers.get(path) || [];
    this.subscribers.set(path, [...callbacks, callback]);
  }
}

window.StateManager = StateManager;
