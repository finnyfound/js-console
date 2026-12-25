class AutocompleteManager {
  static MAX_SUGGESTIONS = 10;

  static WORD_BEFORE_CURSOR = /[\w$]+$/;

  static BUILTINS = [
    'console', 'document', 'window', 'Array', 'Object', 'String', 'Number',
    'Boolean', 'Date', 'Math', 'JSON', 'Promise', 'setTimeout', 'setInterval',
    'clearTimeout', 'clearInterval', 'parseInt', 'parseFloat', 'isNaN',
    'isFinite',
  ];

  static KEYWORDS = [
    'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
    'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false',
    'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'new',
    'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try',
    'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield', 'let',
    'async', 'await',
  ];

  static METHODS = [
    'forEach', 'map', 'filter', 'reduce', 'find', 'findIndex', 'indexOf',
    'includes', 'slice', 'splice', 'push', 'pop', 'shift', 'unshift', 'join',
    'split', 'replace', 'match', 'search', 'toLowerCase', 'toUpperCase',
    'trim', 'substring', 'charAt', 'charCodeAt', 'toString', 'valueOf',
    'hasOwnProperty', 'keys', 'values', 'entries', 'assign', 'create',
    'defineProperty',
  ];

  static SUGGESTIONS = [
    ...this.BUILTINS.map((label) => ({ label, kind: 'builtin', detail: 'Built-in' })),
    // Defined inside the preview, see HTMLRenderer.HELPERS
    { label: '$', kind: 'method', detail: 'querySelector helper' },
    { label: '$$', kind: 'method', detail: 'querySelectorAll helper (array)' },
    { label: 'help', kind: 'method', detail: 'Show help message' },
    ...this.KEYWORDS.map((label) => ({ label, kind: 'keyword', detail: 'JS Keyword' })),
    ...this.METHODS.map((label) => ({ label, kind: 'method', detail: 'JS Method' })),
  ];

  constructor(inputElement) {
    this.input = inputElement;
    this.dropdown = document.getElementById('autocomplete-dropdown');
    this.isVisible = false;
    this.selectedIndex = -1;
    this.items = [];

    this.setupEventListeners();
  }

  setupEventListeners() {
    this.input.addEventListener('input', () => this.handleInput());
    this.input.addEventListener('keydown', (e) => this.handleKeydown(e));

    this.input.addEventListener('blur', () => {
      // Hide dropdown after a short delay to allow clicking
      setTimeout(() => this.hide(), 150);
    });

    document.addEventListener('click', (e) => {
      if (!this.dropdown.contains(e.target) && e.target !== this.input) {
        this.hide();
      }
    });
  }

  handleInput() {
    const beforeCursor = this.input.value.slice(0, this.input.selectionStart);
    const word = beforeCursor.match(AutocompleteManager.WORD_BEFORE_CURSOR)?.[0];
    const suggestions = word ? this.getSuggestions(word) : [];
    if (suggestions.length === 0) {
      this.hide();
      return;
    }

    this.items = suggestions;
    this.selectedIndex = -1;
    this.render();
    this.show();
  }

  handleKeydown(e) {
    if (!this.isVisible) return;

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        this.select(Math.min(this.selectedIndex + 1, this.items.length - 1));
        break;

      case 'ArrowUp':
        e.preventDefault();
        this.select(Math.max(this.selectedIndex - 1, -1));
        break;

      case 'Tab':
      case 'Enter':
        e.preventDefault();
        if (this.selectedIndex >= 0) {
          this.applySuggestion(this.items[this.selectedIndex]);
        }
        break;

      case 'Escape':
        this.hide();
        break;
    }
  }

  /** Suggestions that start with the query, closest in length first. */
  getSuggestions(query) {
    const lowerQuery = query.toLowerCase();
    return AutocompleteManager.SUGGESTIONS
      .filter(({ label }) => label.toLowerCase().startsWith(lowerQuery))
      .sort((a, b) => a.label.length - b.label.length)
      .slice(0, AutocompleteManager.MAX_SUGGESTIONS);
  }

  render() {
    this.dropdown.replaceChildren(
      ...this.items.map((suggestion) => {
        const item = document.createElement('div');
        item.className = 'autocomplete-item';

        const label = document.createElement('span');
        label.className = 'autocomplete-label';
        label.textContent = suggestion.label;

        const detail = document.createElement('span');
        detail.className = `autocomplete-detail autocomplete-${suggestion.kind}`;
        detail.textContent = suggestion.detail;

        item.append(label, detail);
        item.addEventListener('click', () => this.applySuggestion(suggestion));
        return item;
      }),
    );
  }

  /** Replace the word before the cursor with the suggestion. */
  applySuggestion({ label }) {
    const cursor = this.input.selectionStart;
    const before = this.input.value
      .slice(0, cursor)
      .replace(AutocompleteManager.WORD_BEFORE_CURSOR, () => label);

    this.input.value = before + this.input.value.slice(cursor);
    this.input.setSelectionRange(before.length, before.length);
    this.hide();
    this.input.focus();
  }

  select(selectedIndex) {
    this.selectedIndex = selectedIndex;
    [...this.dropdown.children].forEach((item, index) => {
      item.classList.toggle('selected', index === selectedIndex);
    });
  }

  show() {
    this.dropdown.style.display = 'block';
    this.isVisible = true;
  }

  hide() {
    this.dropdown.style.display = 'none';
    this.isVisible = false;
    this.selectedIndex = -1;
  }
}

window.AutocompleteManager = AutocompleteManager;
