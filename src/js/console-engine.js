class ConsoleEngine {
  constructor() {
    this.commandHistory = [];
    this.historyIndex = -1;
    this.output = [];
    this.updateThrottleTimeout = null;
    this.loopProtectionEnabled = true; // Loop protection enabled by default

    // Capture console methods
    this.originalConsole = {
      log: console.log,
      error: console.error,
      warn: console.warn,
      info: console.info,
      clear: console.clear,
    };

    this.setupConsoleCapture();
  }

  setupConsoleCapture() {
    const engine = this;

    // Override console methods to capture output
    console.log = (...args) => {
      engine.addOutput('log', args);
      engine.originalConsole.log(...args);
    };

    console.error = (...args) => {
      engine.addOutput('error', args);
      engine.originalConsole.error(...args);
    };

    console.warn = (...args) => {
      engine.addOutput('warn', args);
      engine.originalConsole.warn(...args);
    };

    console.info = (...args) => {
      engine.addOutput('info', args);
      engine.originalConsole.info(...args);
    };

    console.clear = () => {
      engine.clearOutput();
      engine.originalConsole.clear();
    };

    console.table = (data, columns) => {
      engine.addOutput('table', [data, columns]);
      engine.originalConsole.log(data);
    };

    console.group = (...args) => {
      engine.addOutput('group-start', args.length ? args : ['console.group']);
      engine.originalConsole.log('▶', ...args);
    };

    console.groupCollapsed = (...args) => {
      engine.addOutput(
        'group-collapsed',
        args.length ? args : ['console.groupCollapsed'],
      );
      engine.originalConsole.log('▷', ...args);
    };

    console.groupEnd = () => {
      engine.addOutput('group-end', []);
      engine.originalConsole.log('◀ group end');
    };

    console.time = (label = 'default') => {
      if (!engine._timers) engine._timers = {};
      engine._timers[label] = performance.now();
    };

    console.timeEnd = (label = 'default') => {
      if (!engine._timers || !engine._timers[label]) {
        engine.addOutput('warn', [`Timer '${label}' does not exist`]);
        return;
      }
      const elapsed = performance.now() - engine._timers[label];
      delete engine._timers[label];
      engine.addOutput('log', [`${label}: ${elapsed.toFixed(3)}ms`]);
      engine.originalConsole.log(`${label}: ${elapsed.toFixed(3)}ms`);
    };

    console.timeLog = (label = 'default') => {
      if (!engine._timers || !engine._timers[label]) {
        engine.addOutput('warn', [`Timer '${label}' does not exist`]);
        return;
      }
      const elapsed = performance.now() - engine._timers[label];
      engine.addOutput('log', [`${label}: ${elapsed.toFixed(3)}ms`]);
      engine.originalConsole.log(`${label}: ${elapsed.toFixed(3)}ms`);
    };

    console.count = (label = 'default') => {
      if (!engine._counters) engine._counters = {};
      engine._counters[label] = (engine._counters[label] || 0) + 1;
      engine.addOutput('log', [`${label}: ${engine._counters[label]}`]);
    };

    console.countReset = (label = 'default') => {
      if (!engine._counters) engine._counters = {};
      engine._counters[label] = 0;
    };

    console.assert = (condition, ...args) => {
      if (!condition) {
        engine.addOutput('error', [
          `Assertion failed: ${args.length ? args.map((a) => engine.formatValue(a)).join(' ') : ''}`,
        ]);
      }
    };

    console.dir = (obj) => {
      engine.addOutput('dir', [obj]);
      engine.originalConsole.log(obj);
    };
  }

  /**
   * Print a help message to the console panel. Used by the header help
   * button and the welcome banner. Independent of iframe readiness so it
   * can be called immediately at app boot.
   */
  printHelp() {
    this.addOutput('info', [
      'JS Console — helpers available inside the preview iframe:',
    ]);
    this.addOutput('info', ['  $(sel)   — querySelector']);
    this.addOutput('info', [
      '  $$(sel)  — querySelectorAll (returned as an array)',
    ]);
    this.addOutput('info', [
      '  console.* — log, table, group, time, count, assert, dir, clear',
    ]);
    this.addOutput('info', [
      'Tip: code runs inside a sandboxed iframe — window.location.href is the preview URL.',
    ]);
  }

  addOutput(type, args) {
    const newOutput = {
      type,
      rawArgs: args,
      content: args.map((arg) => this.formatValue(arg)),
      timestamp: new Date().toLocaleTimeString(),
    };

    // Always add output - allow duplicates (user wants to see all console.log calls)
    this.output.push(newOutput);

    // Limit output history to prevent memory issues
    const maxOutputLines = 1000;
    if (this.output.length > maxOutputLines) {
      this.output = this.output.slice(-maxOutputLines);
    }

    this.throttledUpdateConsoleDisplay();
  }

  throttledUpdateConsoleDisplay() {
    // Throttle console updates for better performance
    if (this.updateThrottleTimeout) {
      clearTimeout(this.updateThrottleTimeout);
    }

    this.updateThrottleTimeout = setTimeout(() => {
      this.updateConsoleDisplay();
    }, 16); // ~60fps throttling
  }

  formatValue(value) {
    if (value === null) return 'null';
    if (value === undefined) return 'undefined';
    if (typeof value === 'string') return value;
    if (typeof value === 'function') return value.toString();
    if (typeof value === 'object') {
      if (value instanceof Date) return value.toISOString();
      if (value instanceof RegExp) return value.toString();
      if (value instanceof Map) return `Map(${value.size})`;
      if (value instanceof Set) return `Set(${value.size})`;
      if (value instanceof Promise) return 'Promise {<pending>}';
      if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
        return `${value.constructor.name}(${value.length})`;
      }
      try {
        return JSON.stringify(value, null, 2);
      } catch (e) {
        return '[Object with circular reference]';
      }
    }
    return String(value);
  }

  execute(code) {
    // All execution now flows through the sandboxed iframe pipeline
    // (see app.js::runEditorCode -> render). This stub remains only as a
    // public-API hook for callers that may track command history; it does
    // not evaluate code.
    if (!code || !code.trim()) return;
    this.commandHistory.push(code);
    this.historyIndex = this.commandHistory.length;
  }

  // executeJavaScript / executeHTML / executeCSS / applyCSSToPage /
  // buildPage / clearRenderedPage / displayDetailedError /
  // updateExecutionTime were removed in the unified-iframe migration.
  // See PLAN-unified-iframe-execution.md §5.6.

  getAutocompleteItems() {
    const items = [];

    // JavaScript built-ins
    const builtins = [
      'console',
      'document',
      'window',
      'Array',
      'Object',
      'String',
      'Number',
      'Boolean',
      'Date',
      'Math',
      'JSON',
      'Promise',
      'setTimeout',
      'setInterval',
      'clearTimeout',
      'clearInterval',
      'parseInt',
      'parseFloat',
      'isNaN',
      'isFinite',
    ];

    builtins.forEach((item) => {
      items.push({ label: item, kind: 'builtin', detail: 'Built-in' });
    });

    // Iframe-injected helpers (see html-renderer.js helperBootstrap). These
    // live in the preview sandbox, not in `this.context`, so add them
    // explicitly so REPL autocomplete still surfaces them.
    const helpers = [
      { label: '$', detail: 'querySelector helper' },
      { label: '$$', detail: 'querySelectorAll helper (array)' },
      { label: 'help', detail: 'Show help message' },
      { label: 'clear', detail: 'Clear console output' },
    ];
    helpers.forEach(({ label, detail }) => {
      items.push({ label, kind: 'method', detail });
    });

    return items;
  }

  clearOutput() {
    this.output = [];
    this.updateConsoleDisplay();
  }

  updateConsoleDisplay() {
    const consoleLog = document.getElementById('console-log');
    if (!consoleLog) return;

    consoleLog.innerHTML = '';

    let groupStack = [];
    this.output.forEach((item) => {
      if (item.type === 'group-end') {
        groupStack.pop();
        return;
      }

      const logEntry = document.createElement('div');
      logEntry.className = `console-entry ${this.getEntryClass(item.type)}`;

      if (item.type === 'group-start' || item.type === 'group-collapsed') {
        const groupEl = this.createGroupElement(item);
        const target =
          groupStack.length > 0
            ? groupStack[groupStack.length - 1]
            : consoleLog;
        target.appendChild(groupEl);
        groupStack.push(groupEl.querySelector('.console-group-content'));
        return;
      }

      if (item.type === 'table') {
        const tableEl = this.createTableElement(
          item.rawArgs[0],
          item.rawArgs[1],
        );
        logEntry.appendChild(tableEl);
        const target =
          groupStack.length > 0
            ? groupStack[groupStack.length - 1]
            : consoleLog;
        target.appendChild(logEntry);
        return;
      }

      const entryContainer = document.createElement('div');
      entryContainer.className = 'console-entry-container';

      const prompt = document.createElement('span');
      prompt.className = 'console-prompt';
      prompt.textContent =
        item.type === 'result' ? '← ' : item.type === 'command' ? '› ' : '> ';
      entryContainer.appendChild(prompt);

      const content = document.createElement('div');
      content.className = 'console-content';

      if (
        item.type === 'dir' ||
        item.type === 'result' ||
        item.type === 'log' ||
        item.type === 'info' ||
        item.type === 'warn' ||
        item.type === 'error'
      ) {
        const rawArgs = item.rawArgs || [];
        const seen = new WeakSet();
        rawArgs.forEach((arg, i) => {
          if (i > 0) content.appendChild(document.createTextNode(' '));
          content.appendChild(this.createValueNode(arg, seen, 0));
        });
      } else {
        item.content.forEach((text, i) => {
          if (i > 0) content.appendChild(document.createTextNode(' '));
          const span = document.createElement('span');
          span.textContent = text;
          content.appendChild(span);
        });
      }

      entryContainer.appendChild(content);
      logEntry.appendChild(entryContainer);

      const target =
        groupStack.length > 0 ? groupStack[groupStack.length - 1] : consoleLog;
      target.appendChild(logEntry);
    });

    consoleLog.scrollTop = consoleLog.scrollHeight;
  }

  getEntryClass(type) {
    const classByType = {
      dir: 'console-result',
      result: 'console-result',
      table: 'console-log',
      'group-start': 'console-log',
      'group-collapsed': 'console-log',
    };
    return classByType[type] || `console-${type}`;
  }

  createValueNode(value, seen = new WeakSet(), depth = 0) {
    if (value === null) return this.createPrimitiveNode('null', 'null');
    if (value === undefined)
      return this.createPrimitiveNode('undefined', 'undefined');
    if (typeof value === 'boolean')
      return this.createPrimitiveNode(String(value), 'boolean');
    if (typeof value === 'number')
      return this.createPrimitiveNode(String(value), 'number');
    if (typeof value === 'string')
      return this.createPrimitiveNode(value, 'string');
    if (typeof value === 'symbol')
      return this.createPrimitiveNode(value.toString(), 'symbol');
    if (typeof value === 'bigint')
      return this.createPrimitiveNode(`${value}n`, 'number');
    if (typeof value === 'function')
      return this.createPrimitiveNode(value.toString(), 'function');

    if (value instanceof Error) {
      return this.createPrimitiveNode(
        `${value.name}: ${value.message}`,
        'error',
      );
    }

    if (value instanceof HTMLElement || value instanceof Node) {
      return this.createDOMNode(value);
    }

    if (value instanceof Date) {
      return this.createPrimitiveNode(value.toISOString(), 'string');
    }

    if (value instanceof RegExp) {
      return this.createPrimitiveNode(value.toString(), 'string');
    }

    if (value instanceof Promise) {
      return this.createPrimitiveNode('Promise {<pending>}', 'function');
    }

    if (value instanceof Map) {
      return this.createExpandableNode(value, 'map', seen, depth);
    }

    if (value instanceof Set) {
      return this.createExpandableNode(value, 'set', seen, depth);
    }

    if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
      return this.createExpandableNode(value, 'typedarray', seen, depth);
    }

    if (Array.isArray(value)) {
      return this.createExpandableNode(value, 'array', seen, depth);
    }

    if (typeof value === 'object') {
      return this.createExpandableNode(value, 'object', seen, depth);
    }

    return this.createPrimitiveNode(String(value), 'string');
  }

  createPrimitiveNode(text, type) {
    const span = document.createElement('span');
    span.className = `console-value console-value-${type}`;
    span.textContent = text;
    return span;
  }

  createDOMNode(element) {
    const span = document.createElement('span');
    span.className = 'console-value console-value-dom';
    const tag = element.tagName
      ? element.tagName.toLowerCase()
      : element.nodeName;
    const id = element.id ? `#${element.id}` : '';
    const classes = element.classList?.length
      ? `.${[...element.classList].join('.')}`
      : '';
    span.textContent = `<${tag}${id}${classes}>`;
    return span;
  }

  createExpandableNode(value, kind, seen = new WeakSet(), depth = 0) {
    const MAX_DEPTH = 5;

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
    preview.textContent = this.getPreview(value, kind);

    const detail = document.createElement('div');
    detail.className = 'console-inspector-detail';
    detail.style.display = 'none';

    let populated = false;
    toggle.addEventListener('click', () => {
      const isOpen = detail.style.display !== 'none';
      detail.style.display = isOpen ? 'none' : 'block';
      toggle.textContent = isOpen ? '▶' : '▼';
      if (!populated) {
        populated = true;
        if (depth >= MAX_DEPTH) {
          const maxRow = document.createElement('div');
          maxRow.className = 'console-inspector-row';
          const kSpan = document.createElement('span');
          kSpan.className = 'console-inspector-key console-inspector-proto';
          kSpan.textContent = '[[Max depth reached]]';
          maxRow.appendChild(kSpan);
          detail.appendChild(maxRow);
        } else {
          this.populateDetail(detail, value, kind, seen, depth);
        }
      }
    });

    wrapper.appendChild(toggle);
    wrapper.appendChild(preview);
    wrapper.appendChild(detail);
    return wrapper;
  }

  getPreview(value, kind) {
    if (kind === 'array') {
      if (value.length <= 5) {
        const items = value.map((v) => this.formatValue(v)).join(', ');
        return `(${value.length}) [${items}]`;
      }
      return `Array(${value.length})`;
    }
    if (kind === 'map') {
      return `Map(${value.size})`;
    }
    if (kind === 'set') {
      return `Set(${value.size})`;
    }
    if (kind === 'typedarray') {
      return `${value.constructor.name}(${value.length})`;
    }
    const keys = Object.keys(value);
    if (keys.length <= 3) {
      const items = keys
        .map((k) => `${k}: ${this.formatValue(value[k])}`)
        .join(', ');
      return `{${items}}`;
    }
    const constructor = value.constructor?.name;
    return constructor && constructor !== 'Object'
      ? `${constructor} {…}`
      : `{…} (${keys.length} keys)`;
  }

  populateDetail(container, value, kind, seen, depth) {
    const LARGE_OBJECT_THRESHOLD = 100;
    const MAX_VISIBLE_ENTRIES = 100;

    let entries = [];
    if (kind === 'array') {
      entries = value.map((v, i) => [String(i), v]);
    } else if (kind === 'map') {
      entries = Array.from(value.entries()).map(([k, v]) => [
        typeof k === 'object' ? JSON.stringify(k) : String(k),
        v,
      ]);
    } else if (kind === 'set') {
      let idx = 0;
      for (const v of value) {
        entries.push([String(idx++), v]);
      }
    } else if (kind === 'typedarray') {
      entries = Array.from(value).map((v, i) => [String(i), v]);
    } else {
      entries = Object.entries(value);
    }

    const isLarge = entries.length > LARGE_OBJECT_THRESHOLD;
    const visibleEntries = isLarge
      ? entries.slice(0, MAX_VISIBLE_ENTRIES)
      : entries;

    visibleEntries.forEach(([key, val]) => {
      const row = document.createElement('div');
      row.className = 'console-inspector-row';

      const keySpan = document.createElement('span');
      keySpan.className = 'console-inspector-key';

      if (kind === 'object') {
        const desc = Object.getOwnPropertyDescriptor(value, key);
        if (desc) {
          if (desc.get || desc.set) {
            const parts = [];
            if (desc.get) parts.push('get');
            if (desc.set) parts.push('set');
            keySpan.textContent = `${key}: `;
            const accessorSpan = document.createElement('span');
            accessorSpan.className = 'console-inspector-proto';
            accessorSpan.textContent = `(${parts.join(' ')}) `;
            row.appendChild(keySpan);
            row.appendChild(accessorSpan);
            row.appendChild(this.createValueNode(val, seen, depth + 1));
            container.appendChild(row);
            return;
          }
        }
      }

      keySpan.textContent = `${key}: `;
      row.appendChild(keySpan);
      row.appendChild(this.createValueNode(val, seen, depth + 1));
      container.appendChild(row);
    });

    if (isLarge) {
      const moreRow = document.createElement('div');
      moreRow.className = 'console-inspector-row';
      const moreSpan = document.createElement('span');
      moreSpan.className = 'console-inspector-proto';
      moreSpan.textContent = `... ${entries.length - MAX_VISIBLE_ENTRIES} more entries`;
      moreRow.appendChild(moreSpan);
      container.appendChild(moreRow);
    }

    if (kind === 'array') {
      const lengthRow = document.createElement('div');
      lengthRow.className = 'console-inspector-row';
      const kSpan = document.createElement('span');
      kSpan.className = 'console-inspector-key console-inspector-proto';
      kSpan.textContent = 'length: ';
      lengthRow.appendChild(kSpan);
      lengthRow.appendChild(
        this.createPrimitiveNode(String(value.length), 'number'),
      );
      container.appendChild(lengthRow);
    }

    if (kind === 'object' || kind === 'array') {
      const proto = Object.getPrototypeOf(value);
      if (proto && proto !== Object.prototype && proto !== Array.prototype) {
        const protoRow = document.createElement('div');
        protoRow.className = 'console-inspector-row';
        const protoKey = document.createElement('span');
        protoKey.className = 'console-inspector-key console-inspector-proto';
        protoKey.textContent = '[[Prototype]]: ';
        protoRow.appendChild(protoKey);
        const protoName = proto.constructor?.name || 'Object';
        protoRow.appendChild(
          this.createPrimitiveNode(protoName, 'function'),
        );
        container.appendChild(protoRow);
      }
    }
  }

  createGroupElement(item) {
    const group = document.createElement('div');
    group.className = 'console-group';

    const header = document.createElement('div');
    header.className = 'console-group-header';

    const toggle = document.createElement('span');
    toggle.className = 'console-group-toggle';
    const collapsed = item.type === 'group-collapsed';
    toggle.textContent = collapsed ? '▶' : '▼';

    const label = document.createElement('span');
    label.textContent = item.content.join(' ');

    header.appendChild(toggle);
    header.appendChild(label);

    const content = document.createElement('div');
    content.className = 'console-group-content';
    content.style.display = collapsed ? 'none' : 'block';

    header.addEventListener('click', () => {
      const isOpen = content.style.display !== 'none';
      content.style.display = isOpen ? 'none' : 'block';
      toggle.textContent = isOpen ? '▶' : '▼';
    });

    group.appendChild(header);
    group.appendChild(content);
    return group;
  }

  createTableElement(data, columns) {
    const wrapper = document.createElement('div');
    wrapper.className = 'console-table-wrapper';

    if (!data || typeof data !== 'object') {
      wrapper.textContent = String(data);
      return wrapper;
    }

    const table = document.createElement('table');
    table.className = 'console-table';

    const rows = Array.isArray(data) ? data : Object.values(data);
    const keys = Array.isArray(data) ? null : Object.keys(data);

    if (rows.length === 0) {
      wrapper.textContent = 'Empty';
      return wrapper;
    }

    const firstRow = rows[0];
    const isObjectRows = typeof firstRow === 'object' && firstRow !== null;

    let colNames;
    if (isObjectRows) {
      colNames = columns || Object.keys(firstRow);
    } else {
      colNames = ['Value'];
    }

    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    const indexTh = document.createElement('th');
    indexTh.textContent = '(index)';
    headerRow.appendChild(indexTh);
    colNames.forEach((col) => {
      const th = document.createElement('th');
      th.textContent = col;
      headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    rows.forEach((row, i) => {
      const tr = document.createElement('tr');
      const indexTd = document.createElement('td');
      indexTd.textContent = keys ? keys[i] : i;
      tr.appendChild(indexTd);

      if (isObjectRows) {
        colNames.forEach((col) => {
          const td = document.createElement('td');
          td.textContent = this.formatValue(row[col]);
          tr.appendChild(td);
        });
      } else {
        const td = document.createElement('td');
        td.textContent = this.formatValue(row);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrapper.appendChild(table);
    return wrapper;
  }

  updateExecutionTime(time) {
    const executionTimeEl = document.getElementById('execution-time');
    if (executionTimeEl) {
      executionTimeEl.textContent = `Executed in ${time}ms`;
      setTimeout(() => {
        executionTimeEl.textContent = '';
      }, 3000);
    }
  }

  getCommandHistory() {
    return this.commandHistory;
  }

  navigateHistory(direction) {
    if (direction === 'up' && this.historyIndex > 0) {
      this.historyIndex--;
      return this.commandHistory[this.historyIndex];
    } else if (
      direction === 'down' &&
      this.historyIndex < this.commandHistory.length - 1
    ) {
      this.historyIndex++;
      return this.commandHistory[this.historyIndex];
    } else if (
      direction === 'down' &&
      this.historyIndex === this.commandHistory.length - 1
    ) {
      this.historyIndex = this.commandHistory.length;
      return '';
    }
    return null;
  }

  hasInfiniteLoopRisk(code) {
    // Heuristic only — retained because the loop-protection toggle UI may
    // surface a hint in the future. Not used in the execution path.
    const dangerousPatterns = [
      /while\s*\(\s*true\s*\)/i,
      /while\s*\(\s*1\s*\)/i,
      /for\s*\(\s*;[^;]*;[^)]*\)\s*\{/i,
    ];
    return dangerousPatterns.some((pattern) => pattern.test(code));
  }

  // Loop protection control methods
  setLoopProtection(enabled, silent = false) {
    this.loopProtectionEnabled = enabled;
    if (!silent) {
      this.addOutput('info', [
        `Loop protection ${enabled ? 'enabled' : 'disabled'}`,
      ]);
    }
    return this.loopProtectionEnabled;
  }

  getLoopProtection() {
    return this.loopProtectionEnabled;
  }

  toggleLoopProtection() {
    return this.setLoopProtection(!this.loopProtectionEnabled, false); // Always show feedback when toggling
  }
}

// Global instance
window.consoleEngine = new ConsoleEngine();
