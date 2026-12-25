class ConsoleEngine {
  static MAX_OUTPUT_ENTRIES = 1000;

  // Limits for opening a logged value in the console
  static MAX_INSPECT_DEPTH = 5;
  static MAX_VISIBLE_ENTRIES = 100;

  static ENTRY_CLASSES = {
    dir: 'console-result',
    table: 'console-log',
  };

  static PROMPTS = { result: '← ', command: '› ' };

  constructor() {
    this.commandHistory = [];
    this.historyIndex = 0;
    this.output = [];
    this.displayTimeout = null;
    this.loopProtectionEnabled = true;

    this.captureConsole();
  }

  /** Also show what the app itself logs. Preview logs arrive as messages. */
  captureConsole() {
    for (const method of ['log', 'error', 'warn', 'info']) {
      const original = console[method];
      console[method] = (...args) => {
        this.addOutput(method, args);
        original.apply(console, args);
      };
    }
  }

  printHelp() {
    for (const line of [
      'JS Console — helpers available inside the preview iframe:',
      '  $(sel)   — querySelector',
      '  $$(sel)  — querySelectorAll (returned as an array)',
      '  console.* — log, table, group, time, count, assert, dir, clear',
      'Tip: code runs inside a sandboxed iframe — window.location.href is the preview URL.',
    ]) {
      this.addOutput('info', [line]);
    }
  }

  addOutput(type, args) {
    this.output.push({ type, args });
    if (this.output.length > ConsoleEngine.MAX_OUTPUT_ENTRIES) this.output.shift();

    // Entries that arrive together are drawn together
    clearTimeout(this.displayTimeout);
    this.displayTimeout = setTimeout(() => this.updateConsoleDisplay(), 16);
  }

  clearOutput() {
    this.output = [];
    this.updateConsoleDisplay();
  }

  formatValue(value) {
    if (value === null || typeof value !== 'object') return String(value);
    if (value instanceof Date) return value.toISOString();
    if (value instanceof RegExp) return value.toString();
    if (value instanceof Map) return `Map(${value.size})`;
    if (value instanceof Set) return `Set(${value.size})`;
    if (ArrayBuffer.isView(value)) return `${value.constructor.name}(${value.length})`;
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return '[Object with circular reference]';
    }
  }

  updateConsoleDisplay() {
    const consoleLog = document.getElementById('console-log');
    consoleLog.replaceChildren();

    // Innermost open console.group last
    const containers = [consoleLog];
    for (const { type, args } of this.output) {
      const container = containers.at(-1);
      if (type === 'group-end') {
        if (containers.length > 1) containers.pop();
      } else if (type === 'group-start' || type === 'group-collapsed') {
        const { group, content } = this.createGroupElement(args, type === 'group-collapsed');
        container.appendChild(group);
        containers.push(content);
      } else {
        container.appendChild(this.createEntryElement(type, args));
      }
    }

    consoleLog.scrollTop = consoleLog.scrollHeight;
  }

  createEntryElement(type, args) {
    const entry = document.createElement('div');
    entry.className = `console-entry ${ConsoleEngine.ENTRY_CLASSES[type] || `console-${type}`}`;

    if (type === 'table') {
      entry.appendChild(this.createTableElement(...args));
      return entry;
    }

    const container = document.createElement('div');
    container.className = 'console-entry-container';

    const prompt = document.createElement('span');
    prompt.className = 'console-prompt';
    prompt.textContent = ConsoleEngine.PROMPTS[type] || '> ';

    const content = document.createElement('div');
    content.className = 'console-content';
    const seen = new WeakSet();
    args.forEach((arg, i) => {
      if (i > 0) content.append(' ');
      if (type === 'command') {
        const command = document.createElement('span');
        command.textContent = arg;
        content.appendChild(command);
      } else {
        content.appendChild(this.createValueNode(arg, seen, 0));
      }
    });

    container.append(prompt, content);
    entry.appendChild(container);
    return entry;
  }

  createValueNode(value, seen, depth) {
    if (value === null) return this.createPrimitiveNode('null', 'null');
    if (typeof value === 'bigint') return this.createPrimitiveNode(`${value}n`, 'number');
    if (typeof value !== 'object') {
      return this.createPrimitiveNode(String(value), typeof value);
    }
    if (value instanceof Error) {
      return this.createPrimitiveNode(`${value.name}: ${value.message}`, 'error');
    }
    if (value instanceof Date || value instanceof RegExp) {
      return this.createPrimitiveNode(this.formatValue(value), 'string');
    }
    return this.createExpandableNode(value, seen, depth);
  }

  createPrimitiveNode(text, type) {
    const span = document.createElement('span');
    span.className = `console-value console-value-${type}`;
    span.textContent = text;
    return span;
  }

  createExpandableNode(value, seen, depth) {
    if (seen.has(value)) {
      return this.createPrimitiveNode('[Circular]', 'error');
    }
    seen.add(value);

    const wrapper = document.createElement('div');
    wrapper.className = 'console-inspector';

    const toggle = document.createElement('span');
    toggle.className = 'console-inspector-toggle';
    toggle.textContent = '▶';

    const preview = document.createElement('span');
    preview.className = 'console-inspector-preview';
    preview.textContent = this.getPreview(value);

    const detail = document.createElement('div');
    detail.className = 'console-inspector-detail';
    detail.style.display = 'none';

    let populated = false;
    toggle.addEventListener('click', () => {
      this.toggleSection(toggle, detail);
      if (populated) return;
      populated = true;
      detail.append(...this.createDetailRows(value, seen, depth));
    });

    wrapper.append(toggle, preview, detail);
    return wrapper;
  }

  toggleSection(toggle, content) {
    const isOpen = content.style.display !== 'none';
    content.style.display = isOpen ? 'none' : 'block';
    toggle.textContent = isOpen ? '▶' : '▼';
  }

  getPreview(value) {
    if (Array.isArray(value)) {
      if (value.length > 5) return `Array(${value.length})`;
      return `(${value.length}) [${value.map((v) => this.formatValue(v)).join(', ')}]`;
    }
    if (value instanceof Map || value instanceof Set || ArrayBuffer.isView(value)) {
      return this.formatValue(value);
    }
    const entries = Object.entries(value);
    if (entries.length > 3) return `{…} (${entries.length} keys)`;
    return `{${entries.map(([k, v]) => `${k}: ${this.formatValue(v)}`).join(', ')}}`;
  }

  /** Label and value of everything inside a value that can be opened. */
  getEntries(value) {
    if (value instanceof Map) {
      return [...value].map(([k, v]) => [
        typeof k === 'object' ? JSON.stringify(k) : String(k),
        v,
      ]);
    }
    if (value instanceof Set) return [...value].map((v, i) => [i, v]);
    return Object.entries(value);
  }

  createDetailRows(value, seen, depth) {
    if (depth >= ConsoleEngine.MAX_INSPECT_DEPTH) {
      return [
        this.createDetailRow(
          'console-inspector-key console-inspector-proto',
          '[[Max depth reached]]',
        ),
      ];
    }

    const { MAX_VISIBLE_ENTRIES } = ConsoleEngine;
    const entries = this.getEntries(value);
    const rows = entries
      .slice(0, MAX_VISIBLE_ENTRIES)
      .map(([key, item]) =>
        this.createDetailRow(
          'console-inspector-key',
          `${key}: `,
          this.createValueNode(item, seen, depth + 1),
        ),
      );

    if (entries.length > MAX_VISIBLE_ENTRIES) {
      rows.push(
        this.createDetailRow(
          'console-inspector-proto',
          `... ${entries.length - MAX_VISIBLE_ENTRIES} more entries`,
        ),
      );
    }
    if (Array.isArray(value)) {
      rows.push(
        this.createDetailRow(
          'console-inspector-key console-inspector-proto',
          'length: ',
          this.createPrimitiveNode(value.length, 'number'),
        ),
      );
    }
    return rows;
  }

  createDetailRow(labelClass, labelText, ...valueNodes) {
    const row = document.createElement('div');
    row.className = 'console-inspector-row';
    const label = document.createElement('span');
    label.className = labelClass;
    label.textContent = labelText;
    row.append(label, ...valueNodes);
    return row;
  }

  createGroupElement(args, collapsed) {
    const group = document.createElement('div');
    group.className = 'console-group';

    const header = document.createElement('div');
    header.className = 'console-group-header';

    const toggle = document.createElement('span');
    toggle.className = 'console-group-toggle';
    toggle.textContent = collapsed ? '▶' : '▼';

    const label = document.createElement('span');
    label.textContent = args.map((arg) => this.formatValue(arg)).join(' ');

    const content = document.createElement('div');
    content.className = 'console-group-content';
    content.style.display = collapsed ? 'none' : 'block';

    header.addEventListener('click', () => this.toggleSection(toggle, content));

    header.append(toggle, label);
    group.append(header, content);
    return { group, content };
  }

  createTableElement(data, columns) {
    const wrapper = document.createElement('div');
    wrapper.className = 'console-table-wrapper';

    if (!data || typeof data !== 'object') {
      wrapper.textContent = String(data);
      return wrapper;
    }

    const rows = Object.entries(data);
    if (rows.length === 0) {
      wrapper.textContent = 'Empty';
      return wrapper;
    }

    const firstRow = rows[0][1];
    const hasColumns = typeof firstRow === 'object' && firstRow !== null;
    const columnNames = hasColumns ? columns || Object.keys(firstRow) : ['Value'];

    const createRow = (tag, cells) => {
      const tr = document.createElement('tr');
      for (const text of cells) {
        const cell = document.createElement(tag);
        cell.textContent = text;
        tr.appendChild(cell);
      }
      return tr;
    };

    const thead = document.createElement('thead');
    thead.appendChild(createRow('th', ['(index)', ...columnNames]));

    const tbody = document.createElement('tbody');
    for (const [index, row] of rows) {
      const values = hasColumns ? columnNames.map((name) => row?.[name]) : [row];
      tbody.appendChild(
        createRow('td', [index, ...values.map((value) => this.formatValue(value))]),
      );
    }

    const table = document.createElement('table');
    table.className = 'console-table';
    table.append(thead, tbody);
    wrapper.appendChild(table);
    return wrapper;
  }

  recordCommand(code) {
    this.commandHistory.push(code);
    this.historyIndex = this.commandHistory.length;
  }

  /**
   * Step through earlier commands: -1 for older, 1 for newer.
   *
   * @returns {string | null} the command, '' after the newest one, or null when
   *   there is nothing further in that direction
   */
  navigateHistory(step) {
    const index = this.historyIndex + step;
    if (index < 0 || index > this.commandHistory.length) return null;
    this.historyIndex = index;
    return this.commandHistory[index] ?? '';
  }

  toggleLoopProtection() {
    this.loopProtectionEnabled = !this.loopProtectionEnabled;
    this.addOutput('info', [
      `Loop protection ${this.loopProtectionEnabled ? 'enabled' : 'disabled'}`,
    ]);
  }
}

window.consoleEngine = new ConsoleEngine();
