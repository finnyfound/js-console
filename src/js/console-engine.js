class ConsoleEngine {
  constructor() {
    this.context = {};
    this.history = [];
    this.variables = new Map();
    this.functions = new Map();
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
    this.setupBuiltinFunctions();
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

  setupBuiltinFunctions() {
    // Add helpful utility functions
    this.context.help = () => {
      console.log(`
JS Console Commands:
- help(): Show this help
- clear(): Clear console output
- vars(): Show all variables
- funcs(): Show all functions
- history(): Show command history
- document: Access to DOM
- $(): jQuery-like selector (returns first match)
- $$(): jQuery-like selector (returns all matches)
            `);
    };

    this.context.clear = () => {
      this.clearOutput();
    };

    this.context.vars = () => {
      console.log('Variables:', Object.fromEntries(this.variables));
    };

    this.context.funcs = () => {
      console.log('Functions:', Array.from(this.functions.keys()));
    };

    this.context.history = () => {
      console.log('Command History:', this.commandHistory);
    };

    // Simple jQuery-like selector
    this.context.$ = (selector) => {
      return document.querySelector(selector);
    };

    this.context.$$ = (selector) => {
      return document.querySelectorAll(selector);
    };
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
      try {
        return JSON.stringify(value, null, 2);
      } catch (e) {
        return '[Object with circular reference]';
      }
    }
    return String(value);
  }

  execute(code, showCommand = true, language = 'javascript') {
    if (!code.trim()) return;

    this.commandHistory.push(code);
    this.historyIndex = this.commandHistory.length;

    // Only add command to output if showCommand is true (for console input)
    if (showCommand) {
      this.addOutput('command', [code]);
    }

    try {
      const startTime = performance.now();

      // Handle different languages
      if (language === 'html') {
        this.executeHTML(code);
      } else if (language === 'css') {
        this.executeCSS(code);
      } else {
        // JavaScript execution (original logic)
        this.executeJavaScript(code);
      }

      const endTime = performance.now();
      const executionTime = (endTime - startTime).toFixed(2);

      // Update execution time in status
      this.updateExecutionTime(executionTime);
    } catch (error) {
      // Enhanced error display with detailed information
      this.displayDetailedError(error);
    }
  }

  displayDetailedError(error) {
    // Simple, clean error display - just show the error message
    const errorMessage = `${error.name}: ${error.message}`;
    this.addOutput('error', [errorMessage]);
  }

  // New method to clear the rendered page and start fresh
  clearRenderedPage() {
    if (window.htmlRenderer) {
      window.htmlRenderer.clear();
      // No console message needed - just clear silently
    }
  }

  // New method to build a complete page with HTML, CSS, and JS
  buildPage(htmlContent, cssContent, jsContent) {
    if (window.htmlRenderer) {
      if (htmlContent) window.htmlRenderer.setHTML(htmlContent);
      if (cssContent) window.htmlRenderer.setCSS(cssContent);
      if (jsContent) window.htmlRenderer.setJS(jsContent);
      // No console message needed - just update the renderer silently
    }
  }

  executeJavaScript(code) {
    // Add comprehensive loop safety protection if enabled
    const safeCode = this.loopProtectionEnabled
      ? this.addComprehensiveLoopSafety(code)
      : code;

    // Make sure document is available in context
    this.context.document = document;
    this.context.window = window;

    try {
      // Execute with timeout protection
      const startTime = Date.now();
      const maxExecutionTime = 5000; // 5 seconds max

      // Wrap in async IIFE to support top-level await; catch async errors via the engine
      const wrappedCode = `(async () => { ${safeCode} })().catch(__asyncErrorHandler)`;
      const func = new Function(
        ...Object.keys(this.context),
        '__asyncErrorHandler',
        wrappedCode,
      );
      const result = func(...Object.values(this.context), (err) =>
        this.displayDetailedError(err),
      );

      // Check if execution took too long
      if (Date.now() - startTime > maxExecutionTime) {
        throw new Error('🛑 Execution timeout: Code took too long to execute');
      }

      return result;
    } catch (error) {
      throw error;
    }
  }

  executeHTML(code) {
    try {
      // Render HTML to the HTML output panel
      if (window.htmlRenderer) {
        window.htmlRenderer.setHTML(code);
        // HTML/CSS should only update the renderer, not console
      } else {
        this.addOutput('error', ['HTML renderer not available']);
      }
    } catch (error) {
      this.addOutput('error', [`HTML Error: ${error.message}`]);
    }
  }

  executeCSS(code) {
    try {
      // Apply CSS styles to the HTML output
      if (window.htmlRenderer) {
        window.htmlRenderer.setCSS(code);
        // HTML/CSS should only update the renderer, not console
      } else {
        // Fallback: create a style element
        this.applyCSSToPage(code);
        this.addOutput('info', ['CSS applied to page']);
      }
    } catch (error) {
      this.addOutput('error', [`CSS Error: ${error.message}`]);
    }
  }

  applyCSSToPage(css) {
    try {
      // Remove any existing dynamic CSS
      const existingStyle = document.getElementById('dynamic-css');
      if (existingStyle) {
        existingStyle.remove();
      }

      // Create new style element
      const styleElement = document.createElement('style');
      styleElement.id = 'dynamic-css';
      styleElement.textContent = css;
      document.head.appendChild(styleElement);
    } catch (error) {
      this.addOutput('error', [`CSS Application Error: ${error.message}`]);
    }
  }

  extractDefinitions(code) {
    // Simple regex patterns to extract variable and function definitions
    const varPattern = /(?:var|let|const)\s+(\w+)/g;
    const funcPattern = /function\s+(\w+)/g;
    const arrowFuncPattern =
      /(?:var|let|const)\s+(\w+)\s*=\s*(?:\([^)]*\)|[^=])\s*=>/g;

    let match;

    // Extract variable declarations
    while ((match = varPattern.exec(code)) !== null) {
      this.variables.set(match[1], 'variable');
    }

    // Extract function declarations
    while ((match = funcPattern.exec(code)) !== null) {
      this.functions.set(match[1], 'function');
    }

    // Extract arrow function assignments
    while ((match = arrowFuncPattern.exec(code)) !== null) {
      this.functions.set(match[1], 'arrow function');
    }
  }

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

    // User-defined variables
    this.variables.forEach((type, name) => {
      items.push({ label: name, kind: 'variable', detail: 'Variable' });
    });

    // User-defined functions
    this.functions.forEach((type, name) => {
      items.push({ label: name, kind: 'function', detail: 'Function' });
    });

    // Context functions
    Object.keys(this.context).forEach((key) => {
      if (typeof this.context[key] === 'function') {
        items.push({ label: key, kind: 'method', detail: 'Method' });
      }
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
      logEntry.className = `console-entry console-${item.type === 'dir' || item.type === 'result' ? 'result' : item.type === 'table' ? 'log' : item.type === 'group-start' ? 'log' : item.type === 'group-collapsed' ? 'log' : item.type}`;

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
        rawArgs.forEach((arg, i) => {
          if (i > 0) content.appendChild(document.createTextNode(' '));
          content.appendChild(this.createValueNode(arg));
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

  createValueNode(value) {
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

    if (Array.isArray(value)) {
      return this.createExpandableNode(value, 'array');
    }

    if (typeof value === 'object') {
      return this.createExpandableNode(value, 'object');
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

  createExpandableNode(value, kind) {
    const wrapper = document.createElement('span');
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
        this.populateDetail(detail, value);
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

  populateDetail(container, value) {
    const entries = Array.isArray(value)
      ? value.map((v, i) => [String(i), v])
      : Object.entries(value);

    entries.forEach(([key, val]) => {
      const row = document.createElement('div');
      row.className = 'console-inspector-row';

      const keySpan = document.createElement('span');
      keySpan.className = 'console-inspector-key';
      keySpan.textContent = `${key}: `;
      row.appendChild(keySpan);

      row.appendChild(this.createValueNode(val));
      container.appendChild(row);
    });

    if (Array.isArray(value)) {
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
    // Check for common infinite loop patterns
    const dangerousPatterns = [
      /while\s*\(\s*true\s*\)/i, // while(true)
      /while\s*\(\s*1\s*\)/i, // while(1)
      /for\s*\(\s*;[^;]*;[^)]*\)\s*\{/i, // for(;;) or for(;condition;)
      /while\s*\(\s*[^)]*\)\s*\{(?![^}]*break)[^}]*\}/i, // while without break
      /for\s*\([^;]*;[^;]*\+\+[^;]*;[^)]*\)/i, // for with increment that might not reach end
      /for\s*\([^;]*;[^;]*--[^;]*;[^)]*\)/i, // for with decrement that might not reach end
    ];

    return dangerousPatterns.some((pattern) => pattern.test(code));
  }

  addComprehensiveLoopSafety(code) {
    const maxIterations = 1500; // Maximum loop iterations (matching your example)
    const maxTime = 3000; // Maximum execution time per loop in ms

    // Simple approach: inject safety checks into common loop patterns
    let safeCode = code;

    // Global safety variables
    const safetyPrefix = `
      let __globalCounter = 0;
      let __loopStartTime = Date.now();
      const __maxIterations = ${maxIterations};
      const __maxTime = ${maxTime};
      
      const __checkLoop = () => {
        __globalCounter++;
        const currentTime = Date.now();
        
        if (__globalCounter > __maxIterations) {
          const error = new RangeError("Potential infinite loop: exceeded " + __maxIterations + " iterations.");
          throw error;
        }
        
        if (currentTime - __loopStartTime > __maxTime) {
          const error = new Error("Loop safety: Maximum execution time (" + __maxTime + "ms) exceeded. Loop is taking too long.");
          throw error;
        }
      };
    `;

    // Inject safety checks into loops
    safeCode = safeCode
      // Handle for loops - add safety check after opening brace
      .replace(/(for\s*\([^)]*\)\s*\{)/gi, '$1 __checkLoop();')
      // Handle while loops - add safety check after opening brace
      .replace(/(while\s*\([^)]*\)\s*\{)/gi, '$1 __checkLoop();')
      // Handle do-while loops - add safety check after opening brace
      .replace(/(do\s*\{)/gi, '$1 __checkLoop();')
      // Handle for...in loops - add safety check after opening brace
      .replace(/(for\s*\(\s*\w+\s+in\s+[^)]+\)\s*\{)/gi, '$1 __checkLoop();')
      // Handle for...of loops - add safety check after opening brace
      .replace(/(for\s*\(\s*\w+\s+of\s+[^)]+\)\s*\{)/gi, '$1 __checkLoop();')
      // Handle Array.forEach and similar methods - inject check at start of callback
      .replace(
        /\.forEach\s*\(\s*function\s*\([^)]*\)\s*\{/gi,
        (match) => match + ' __checkLoop();',
      )
      .replace(
        /\.forEach\s*\(\s*\([^)]*\)\s*=>\s*\{/gi,
        (match) => match + ' __checkLoop();',
      )
      .replace(
        /\.forEach\s*\(\s*\w+\s*=>\s*\{/gi,
        (match) => match + ' __checkLoop();',
      )
      // Handle Array.map, filter, reduce, etc.
      .replace(
        /\.(map|filter|reduce|some|every|find|findIndex)\s*\(\s*function\s*\([^)]*\)\s*\{/gi,
        (match) => match + ' __checkLoop();',
      )
      .replace(
        /\.(map|filter|reduce|some|every|find|findIndex)\s*\(\s*\([^)]*\)\s*=>\s*\{/gi,
        (match) => match + ' __checkLoop();',
      )
      .replace(
        /\.(map|filter|reduce|some|every|find|findIndex)\s*\(\s*\w+\s*=>\s*\{/gi,
        (match) => match + ' __checkLoop();',
      )
      // Handle Object.keys().forEach, Object.values().forEach, Object.entries().forEach
      .replace(
        /Object\.(keys|values|entries)\([^)]*\)\.forEach\s*\(\s*function\s*\([^)]*\)\s*\{/gi,
        (match) => match + ' __checkLoop();',
      )
      .replace(
        /Object\.(keys|values|entries)\([^)]*\)\.forEach\s*\(\s*\([^)]*\)\s*=>\s*\{/gi,
        (match) => match + ' __checkLoop();',
      )
      .replace(
        /Object\.(keys|values|entries)\([^)]*\)\.forEach\s*\(\s*\w+\s*=>\s*\{/gi,
        (match) => match + ' __checkLoop();',
      );

    return safetyPrefix + safeCode;
  }

  addLoopSafety(code) {
    // Legacy method - now redirects to comprehensive version
    return this.addComprehensiveLoopSafety(code);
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
