/**
 * Unified State Management System
 * Handles all application state persistence, validation, and synchronization
 */
class StateManager {
  // Schema version for state migration
  static STATE_VERSION = '2.2.0';

  // Storage keys configuration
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

  // Default state schema
  static DEFAULT_STATE = {
    version: StateManager.STATE_VERSION,
    preferences: {
      theme: 'dark',
      themeMode: 'dark',
      darkPalette: 'deep-navy',
      lightPalette: 'botanical',
      language: 'javascript',
      fontSize: 14,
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
    this.autoSaveDelay = 1000; // Auto-save after 1 second of inactivity

    // Setup auto-save
    this.setupAutoSave();
  }

  /**
   * Load and validate state from localStorage
   */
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
      if (this.validateState(state)) return state;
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

  /**
   * Create default state structure
   */
  createDefaultState() {
    return JSON.parse(JSON.stringify(StateManager.DEFAULT_STATE));
  }

  /**
   * Validate state schema
   */
  validateState(state) {
    if (!state || typeof state !== 'object') return false;
    if (!state.preferences || !state.session) return false;
    // Must have the new files array — old codeContent states are handled by migrateState
    if (!Array.isArray(state.files) || state.files.length === 0) return false;

    // Validate required preference keys
    const requiredPrefs = ['theme', 'language'];
    for (const key of requiredPrefs) {
      if (!(key in state.preferences)) return false;
    }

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

    // Preserve valid data from old state
    try {
      if (oldState.preferences) {
        Object.assign(newState.preferences, oldState.preferences);
      }
      if (oldState.session) {
        if (oldState.session.openFile) {
          newState.session.openFile = oldState.session.openFile;
        } else if (oldState.session.currentLanguage) {
          const langToFile = {
            javascript: 'script.js',
            html: 'index.html',
            css: 'style.css',
          };
          newState.session.openFile =
            langToFile[oldState.session.currentLanguage] || 'script.js';
        }
      }

      if (oldState.files && Array.isArray(oldState.files)) {
        newState.files = oldState.files;
      } else if (oldState.codeContent) {
        const langMap = {
          javascript: 'script.js',
          html: 'index.html',
          css: 'style.css',
        };
        newState.files = newState.files.map((f) => {
          const oldLang = Object.keys(langMap).find(
            (l) => langMap[l] === f.path,
          );
          if (oldLang && oldState.codeContent[oldLang]) {
            return { ...f, content: oldState.codeContent[oldLang] };
          }
          return f;
        });
      }
    } catch (error) {
      // Migration failed, use defaults
    }

    return newState;
  }

  /**
   * Save state to localStorage
   */
  saveState(immediate = false) {
    // Mark state as dirty; cleared once a write actually completes
    this._dirty = true;

    if (!immediate && this.autoSaveTimeout) {
      clearTimeout(this.autoSaveTimeout);
    }

    const save = () => {
      try {
        this.state.session.lastSaved = new Date().toISOString();
        localStorage.setItem(
          StateManager.STORAGE_KEYS.appState,
          JSON.stringify(this.state),
        );
        this._dirty = false;
        this.notifySubscribers('state:saved', {
          timestamp: this.state.session.lastSaved,
        });
      } catch (error) {
        console.error('Failed to save state:', error);
        this.notifySubscribers('state:error', { error: error.message });
      }
    };

    if (immediate) {
      save();
    } else {
      this.autoSaveTimeout = setTimeout(save, this.autoSaveDelay);
    }
  }

  /**
   * Setup auto-save functionality
   */
  setupAutoSave() {
    // Save state when page is about to unload
    window.addEventListener('beforeunload', () => {
      this.saveState(true);
    });

    // Periodic safety-net save (mainly for mobile where beforeunload is unreliable).
    // Only writes if state has been mutated since the last successful save.
    setInterval(() => {
      if (this.state.session.autoSaveEnabled && this._dirty) {
        this.saveState(true);
      }
    }, 30000); // Every 30 seconds
  }

  /**
   * Get current state or specific path
   */
  getState(path = null) {
    if (!path) return this.state;

    return path.split('.').reduce((obj, key) => obj?.[key], this.state);
  }

  /**
   * Update state and trigger save
   */
  setState(path, value, options = {}) {
    const { immediate = false, notify = true } = options;

    try {
      // Update nested state
      const keys = path.split('.');
      const lastKey = keys.pop();
      const target = keys.reduce((obj, key) => {
        if (!obj[key]) obj[key] = {};
        return obj[key];
      }, this.state);

      const oldValue = target[lastKey];
      target[lastKey] = value;

      // Trigger save
      this.saveState(immediate);

      // Notify subscribers
      if (notify) {
        this.notifySubscribers(`state:changed:${path}`, {
          path,
          value,
          oldValue,
        });
        this.notifySubscribers('state:changed', {
          path,
          value,
          oldValue,
        });
      }

      return true;
    } catch (error) {
      console.error('Failed to update state:', error);
      return false;
    }
  }

  /**
   * Update multiple state values at once
   */
  batchUpdate(updates, options = {}) {
    const { immediate = false } = options;

    try {
      const changes = [];

      for (const [path, value] of Object.entries(updates)) {
        const keys = path.split('.');
        const lastKey = keys.pop();
        const target = keys.reduce((obj, key) => {
          if (!obj[key]) obj[key] = {};
          return obj[key];
        }, this.state);

        const oldValue = target[lastKey];
        target[lastKey] = value;

        changes.push({ path, value, oldValue });
      }

      // Trigger save
      this.saveState(immediate);

      // Notify subscribers
      this.notifySubscribers('state:batch-changed', { changes });

      return true;
    } catch (error) {
      console.error('Failed to batch update state:', error);
      return false;
    }
  }

  /**
   * Subscribe to state changes
   */
  subscribe(event, callback) {
    if (!this.subscribers.has(event)) {
      this.subscribers.set(event, new Set());
    }
    this.subscribers.get(event).add(callback);

    // Return unsubscribe function
    return () => {
      const eventSubscribers = this.subscribers.get(event);
      if (eventSubscribers) {
        eventSubscribers.delete(callback);
      }
    };
  }

  /**
   * Notify all subscribers of an event
   */
  notifySubscribers(event, data) {
    const eventSubscribers = this.subscribers.get(event);
    if (eventSubscribers) {
      eventSubscribers.forEach((callback) => {
        try {
          callback(data);
        } catch (error) {
          console.error(`Subscriber error for ${event}:`, error);
        }
      });
    }
  }

  /**
   * Reset state to defaults
   */
  resetState() {
    this.state = this.createDefaultState();
    this.saveState(true);
    this.notifySubscribers('state:reset', {});
  }

  /**
   * Export state for backup
   */
  exportState() {
    return JSON.stringify(this.state, null, 2);
  }

  /**
   * Import state from backup
   */
  importState(stateJson) {
    try {
      const importedState = JSON.parse(stateJson);

      if (!this.validateState(importedState)) {
        throw new Error('Invalid state format');
      }

      this.state = importedState;
      this.saveState(true);
      this.notifySubscribers('state:imported', {});

      return true;
    } catch (error) {
      console.error('Failed to import state:', error);
      return false;
    }
  }

  /**
   * Get state debugging information
   */
  getDebugInfo() {
    return {
      version: this.state.version,
      lastSaved: this.state.session.lastSaved,
      autoSaveEnabled: this.state.session.autoSaveEnabled,
      stateSize: JSON.stringify(this.state).length,
      subscriberCount: Array.from(this.subscribers.values()).reduce(
        (total, set) => total + set.size,
        0,
      ),
    };
  }
}

// Export for use in other modules
window.StateManager = StateManager;
