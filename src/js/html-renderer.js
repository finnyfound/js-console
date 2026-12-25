class HTMLRenderer {
  constructor() {
    this.renderFrame = document.getElementById('render-frame');
    this.htmlContent = '';
    this.cssContent = '';
    this.jsContent = '';
    this.customStyles = [];
    this.customScripts = [];
    this.lastRenderedContent = ''; // Track last rendered content to prevent unnecessary updates
    // A capability scoped to one generated preview document. It prevents a
    // document that navigates the iframe from impersonating the preview.
    this.frameToken = null;

    this.setupRenderFrame();
  }

  setupRenderFrame() {
    this.updateFrame();
  }

  /**
   * Preview script that shows runtime errors and failed loads in the page and
   * the console. It must run before any user script. A failed static import
   * only fires an `error` event on its <script>, which does not bubble and
   * names no module, so the event is captured and each module is requested
   * again to find the one that failed.
   */
  static errorReporter(remoteModules = []) {
    // `<` is escaped so a module name cannot close the <script> element.
    const modules = JSON.stringify(remoteModules).replace(/</g, '\\u003c');
    return `
            (function() {
                var remoteModules = ${modules};
                var logError = console.error;
                var PROBE_TIMEOUT_MS = 10000;
                var reportedModules = false;

                function report(title, message) {
                    logError(title + ': ' + message);
                    var box = document.createElement('div');
                    box.setAttribute('role', 'alert');
                    box.style.cssText = 'background:#ffe6e6;color:#5c0011;border:1px solid #ff6b6b;padding:10px;margin:8px;border-radius:4px;white-space:pre-wrap;overflow-wrap:anywhere;';
                    var heading = document.createElement('strong');
                    heading.textContent = title + ': ';
                    box.appendChild(heading);
                    box.appendChild(document.createTextNode(message));
                    (document.body || document.documentElement).appendChild(box);
                }

                // Resolves to why the module cannot be loaded, or null if it can.
                function probe(module) {
                    var controller = new AbortController();
                    var timer = setTimeout(function() { controller.abort(); }, PROBE_TIMEOUT_MS);
                    return fetch(module.url, { signal: controller.signal }).then(function(response) {
                        if (response.ok) return null;
                        return response.text().then(function(text) {
                            return 'HTTP ' + response.status + (text ? ', ' + text.trim().slice(0, 200) : '');
                        });
                    }).catch(function() {
                        return 'no response from the server';
                    }).then(function(reason) {
                        clearTimeout(timer);
                        return reason && { module: module, reason: reason };
                    });
                }

                function reportFailedModules() {
                    if (reportedModules) return;
                    reportedModules = true;
                    Promise.all(remoteModules.map(probe)).then(function(results) {
                        var failures = results.filter(Boolean);
                        failures.forEach(function(failure) {
                            var name = failure.module.name;
                            var url = failure.module.url;
                            report('Could not load package', name + (name === url ? '' : ' from ' + url) + ' (' + failure.reason + ')');
                        });
                        if (failures.length === 0) {
                            report('Could not load a module', remoteModules.length
                                ? 'one of these packages, or something it imports, failed to load: ' + remoteModules.map(function(m) { return m.name; }).join(', ')
                                : 'an imported file failed to load.');
                        }
                    });
                }

                window.addEventListener('error', function(event) {
                    var source = event.target;
                    if (source && source !== window && source.tagName) {
                        if (source.tagName !== 'SCRIPT') return;
                        var src = source.getAttribute('src');
                        if (src) report('Could not load script', src);
                        else reportFailedModules();
                        return;
                    }
                    var message = (event.error && event.error.message) || event.message || 'Unknown error';
                    // Project files loaded with import() fail with this message,
                    // which only holds the file's encoded address.
                    if (message.indexOf('dynamically imported module') !== -1 || message.indexOf('Importing a module script failed') !== -1) {
                        reportFailedModules();
                        return;
                    }
                    report('JavaScript Error', message);
                }, true);
            })();`;
  }

  /**
   * Build the complete iframe document.
   * When called with a pipeline payload ({ html, css, js, importMap, errors,
   * remoteModules }) it uses that data directly. Otherwise falls back to the
   * legacy content properties.
   */
  buildCompleteDocument(payload = null, frameToken = this.frameToken) {
    const htmlContent = payload ? payload.html : this.htmlContent;
    const cssContent = payload ? payload.css : this.cssContent;
    const jsContent = payload ? payload.js : this.jsContent;
    const importMap = payload ? payload.importMap : null;
    const pipelineErrors = payload ? payload.errors || [] : [];

    const allStyles = `
            *, *::before, *::after { box-sizing: border-box; }
            ${this.customStyles.join('\n')}
            ${cssContent}
        `;

    const consoleProxy = `
            (function() {
                // This value stays inside this bootstrap closure. The parent
                // requires it on every protocol message from the preview.
                var __frameToken = ${JSON.stringify(frameToken)};
                var MAX_SERIALIZATION_DEPTH = 8;
                var MAX_COLLECTION_ENTRIES = 100;
                var MAX_STRING_LENGTH = 10000;
                var MAX_MESSAGES_PER_SECOND = 100;
                var __messageWindowStart = Date.now();
                var __messageCount = 0;

                function truncateString(value) {
                    value = String(value);
                    return value.length > MAX_STRING_LENGTH
                        ? value.slice(0, MAX_STRING_LENGTH) + '… [truncated]'
                        : value;
                }

                function canSendToParent() {
                    var now = Date.now();
                    if (now - __messageWindowStart >= 1000) {
                        __messageWindowStart = now;
                        __messageCount = 0;
                    }
                    if (__messageCount >= MAX_MESSAGES_PER_SECOND) return false;
                    __messageCount++;
                    return true;
                }

                // Rich serialization that preserves type info across iframe boundary.
                // Returns a structured object with __type and __value fields.
                // Handles circular references via a seen Map with IDs.
                function serializeValue(val, seen, idCounter, depth) {
                    if (depth >= MAX_SERIALIZATION_DEPTH) {
                        return { __type: 'truncated', __value: '[Max serialization depth reached]' };
                    }
                    if (val === null) return { __type: 'null' };
                    if (val === undefined) return { __type: 'undefined' };
                    if (typeof val === 'string') return { __type: 'string', __value: truncateString(val) };
                    if (typeof val === 'number') return { __type: 'number', __value: val };
                    if (typeof val === 'boolean') return { __type: 'boolean', __value: val };
                    if (typeof val === 'function') return { __type: 'function', __value: truncateString(val) };
                    if (typeof val === 'symbol') return { __type: 'symbol', __value: truncateString(val) };
                    if (typeof val === 'bigint') return { __type: 'bigint', __value: truncateString(val) };

                    if (typeof val === 'object') {
                        if (seen.has(val)) {
                            return { __type: 'circular', __ref: seen.get(val) };
                        }
                        const myId = idCounter.n++;
                        seen.set(val, myId);

                        if (val instanceof Error) {
                            return { __type: 'error', __value: { name: val.name, message: val.message, stack: val.stack || '' } };
                        }
                        if (val instanceof Date) {
                            return { __type: 'date', __value: val.toISOString() };
                        }
                        if (val instanceof RegExp) {
                            return { __type: 'regexp', __value: { source: val.source, flags: val.flags } };
                        }
                        if (val instanceof Map) {
                            const entries = [];
                            var mapCount = 0;
                            val.forEach(function(v, k) {
                                if (mapCount++ >= MAX_COLLECTION_ENTRIES) return;
                                entries.push([serializeValue(k, seen, idCounter, depth + 1), serializeValue(v, seen, idCounter, depth + 1)]);
                            });
                            return { __type: 'map', __value: entries, __id: myId };
                        }
                        if (val instanceof Set) {
                            const items = [];
                            var setCount = 0;
                            val.forEach(function(v) {
                                if (setCount++ >= MAX_COLLECTION_ENTRIES) return;
                                items.push(serializeValue(v, seen, idCounter, depth + 1));
                            });
                            return { __type: 'set', __value: items, __id: myId };
                        }
                        if (val instanceof HTMLElement || val instanceof Node) {
                            var tag = val.tagName ? val.tagName.toLowerCase() : val.nodeName;
                            var id = val.id ? '#' + val.id : '';
                            var cls = val.classList && val.classList.length ? '.' + Array.prototype.join.call(val.classList, '.') : '';
                            return { __type: 'dom', __value: '<' + tag + id + cls + '>' };
                        }
                        if (ArrayBuffer.isView(val) && !(val instanceof DataView)) {
                            return { __type: 'typedarray', __value: Array.from(val).slice(0, MAX_COLLECTION_ENTRIES), __ctor: val.constructor.name };
                        }
                        if (Array.isArray(val)) {
                            return { __type: 'array', __value: val.slice(0, MAX_COLLECTION_ENTRIES).map(function(v) { return serializeValue(v, seen, idCounter, depth + 1); }), __id: myId };
                        }
                        // Plain object
                        var entries = [];
                        var keys = Object.keys(val).slice(0, MAX_COLLECTION_ENTRIES);
                        for (var i = 0; i < keys.length; i++) {
                            var k = keys[i];
                            var desc = Object.getOwnPropertyDescriptor(val, k);
                            // Do not execute user-defined getters merely to log an object.
                            var entry = desc && (desc.get || desc.set)
                                ? { key: k, value: { __type: 'accessor', __value: '[Getter/Setter]' } }
                                : { key: k, value: serializeValue(val[k], seen, idCounter, depth + 1) };
                            if (desc && (desc.get || desc.set)) {
                                entry.accessor = [];
                                if (desc.get) entry.accessor.push('get');
                                if (desc.set) entry.accessor.push('set');
                            }
                            entries.push(entry);
                        }
                        var proto = Object.getPrototypeOf(val);
                        var protoName = (proto && proto.constructor && proto.constructor.name !== 'Object') ? proto.constructor.name : null;
                        return { __type: 'object', __value: entries, __proto: protoName, __id: myId };
                    }

                    return { __type: 'unknown', __value: String(val) };
                }

                function serializeArg(arg) {
                    var seen = new Map();
                    var idCounter = { n: 0 };
                    return serializeValue(arg, seen, idCounter, 0);
                }

                function sendToParent(method, args) {
                    try {
                        if (!canSendToParent()) return;
                        window.parent.postMessage({
                            type: 'console',
                            method: method,
                            args: Array.prototype.slice.call(args).slice(0, 20).map(serializeArg),
                            token: __frameToken
                        }, '*');
                    } catch (e) {}
                }

                function sendRaw(method, argsArray) {
                    try {
                        if (!canSendToParent()) return;
                        window.parent.postMessage({
                            type: 'console',
                            method: method,
                            args: argsArray.slice(0, 20).map(serializeArg),
                            token: __frameToken
                        }, '*');
                    } catch (e) {}
                }

                // Basic level methods: forward verbatim.
                ['log', 'error', 'warn', 'info'].forEach(function(m) {
                    console[m] = function() { sendToParent(m, arguments); };
                });

                // console.table(data, columns) — parent renderer expects
                // type 'table' with args [data, columns].
                console.table = function(data, columns) {
                    sendRaw('table', [data, columns]);
                };

                // console.dir(obj) — parent renders as expandable.
                console.dir = function(obj) {
                    sendRaw('dir', [obj]);
                };

                // console.clear() — parent clears its output buffer.
                console.clear = function() {
                    try {
                        if (!canSendToParent()) return;
                        window.parent.postMessage({ type: 'console', method: 'clear', args: [], token: __frameToken }, '*');
                    } catch (e) {}
                };

                // Grouping — map to renderer-canonical type names.
                console.group = function() {
                    sendToParent('group-start', arguments.length ? arguments : ['console.group']);
                };
                console.groupCollapsed = function() {
                    sendToParent('group-collapsed', arguments.length ? arguments : ['console.groupCollapsed']);
                };
                console.groupEnd = function() {
                    sendRaw('group-end', []);
                };

                // Timers — keep state inside the iframe so the math is local
                // and accurate; only forward the resolved string to parent.
                var __timers = Object.create(null);
                console.time = function(label) {
                    label = label === undefined ? 'default' : String(label);
                    __timers[label] = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                };
                console.timeEnd = function(label) {
                    label = label === undefined ? 'default' : String(label);
                    if (!(label in __timers)) {
                        sendRaw('warn', ["Timer '" + label + "' does not exist"]);
                        return;
                    }
                    var now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                    var elapsed = now - __timers[label];
                    delete __timers[label];
                    sendRaw('log', [label + ': ' + elapsed.toFixed(3) + 'ms']);
                };
                console.timeLog = function(label) {
                    label = label === undefined ? 'default' : String(label);
                    if (!(label in __timers)) {
                        sendRaw('warn', ["Timer '" + label + "' does not exist"]);
                        return;
                    }
                    var now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                    var elapsed = now - __timers[label];
                    sendRaw('log', [label + ': ' + elapsed.toFixed(3) + 'ms']);
                };

                // Counters — also iframe-local.
                var __counters = Object.create(null);
                console.count = function(label) {
                    label = label === undefined ? 'default' : String(label);
                    __counters[label] = (__counters[label] || 0) + 1;
                    sendRaw('log', [label + ': ' + __counters[label]]);
                };
                console.countReset = function(label) {
                    label = label === undefined ? 'default' : String(label);
                    __counters[label] = 0;
                };

                // Assertions — only forward when the assertion fails.
                console.assert = function(condition) {
                    if (condition) return;
                    var rest = Array.prototype.slice.call(arguments, 1);
                    var msg = rest.length
                        ? rest.map(function(a) {
                            try { return typeof a === 'object' ? JSON.stringify(a) : String(a); }
                            catch (e) { return '[Object]'; }
                        }).join(' ')
                        : '';
                    sendRaw('error', ['Assertion failed: ' + msg]);
                };

                // Unhandled promise rejections become console errors so they
                // surface in the parent panel just like sync throws.
                window.addEventListener('unhandledrejection', function(ev) {
                    var reason = ev.reason;
                    var msg = (reason && reason.stack)
                        ? reason.stack
                        : (reason && reason.message)
                            ? reason.message
                            : String(reason);
                    sendRaw('error', ['Unhandled promise rejection: ' + msg]);
                });

                // REPL: execute commands sent from parent in this sandbox context
                window.addEventListener('message', function(ev) {
                    if (ev.source !== window.parent) return;
                    if (!ev.data || ev.data.type !== 'repl' || ev.data.token !== __frameToken) return;
                    var id = ev.data.id;
                    var code = ev.data.code;
                    var result, isError = false;
                    try {
                        try { result = (0, eval)('(' + code + ')'); }
                        catch (_) { result = (0, eval)(code); }
                    } catch (err) {
                        result = err.message;
                        isError = true;
                    }
                    var payload = { type: 'repl-result', id: id, isError: isError, token: __frameToken };
                    if (isError) {
                        payload.value = result;
                    } else if (result === undefined) {
                        payload.kind = 'undefined';
                    } else {
                        payload.kind = 'rich';
                        payload.value = serializeArg(result);
                    }
                    window.parent.postMessage(payload, '*');
                });
            })();`;

    // Show build errors inline in the preview
    const escapeHTML = (value) =>
      String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const errorBanner =
      pipelineErrors.length > 0
        ? pipelineErrors
            .map(
              (e) =>
                `<div role="alert" style="background:#ffe6e6;border:1px solid #ff6b6b;padding:10px;margin:8px;border-radius:4px;font-family:monospace;">
            <strong>Build error in ${escapeHTML(e.path)}:</strong><br>${escapeHTML(e.message)}
          </div>`,
            )
            .join('')
        : '';

    const importMapTag = importMap
      ? `<script type="importmap">\n${JSON.stringify(importMap, null, 2)}\n</script>`
      : '';

    // Use type="module" so ES imports inside user JS work
    const userScriptTag =
      jsContent || this.customScripts.length
        ? `<script type="module">
${this.customScripts.join('\n')}
${jsContent}
</script>`
        : '';

    // Helpers injected into the iframe global scope before user code runs.
    // Keep this list minimal — these are the only helpers user code may call.
    const helperBootstrap = `
            (function() {
                window.$ = function(selector) { return document.querySelector(selector); };
                window.$$ = function(selector) { return Array.prototype.slice.call(document.querySelectorAll(selector)); };
                window.help = function() {
                    console.log('JS Console helpers:\\n  $(sel)  — querySelector\\n  $$(sel) — querySelectorAll (array)\\n  console.* — log / table / group / time / count / assert / dir / clear');
                };
            })();`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Preview</title>
    ${importMapTag}
    <style>${allStyles}</style>
    <script>${consoleProxy}</script>
    <script>${helperBootstrap}</script>
    <script>${HTMLRenderer.errorReporter(payload?.remoteModules)}</script>
</head>
<body>
    ${errorBanner}
    ${htmlContent || (errorBanner ? '' : '<p><em>No HTML content. Switch to index.html and add some markup.</em></p>')}
    ${userScriptTag}
</body>
</html>`;
  }

  updateFrame(payload = null) {
    this.frameToken = this._createFrameToken();
    const completeDocument = this.buildCompleteDocument(payload, this.frameToken);

    if (completeDocument !== this.lastRenderedContent) {
      const dataUrl =
        'data:text/html;charset=utf-8,' + encodeURIComponent(completeDocument);
      requestAnimationFrame(() => {
        this.renderFrame.src = dataUrl;
        this.lastRenderedContent = completeDocument;
      });
    }
  }

  _createFrameToken() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  setHTML(html) {
    this.htmlContent = html;
    this.updateFrame();
  }

  addHTML(html) {
    this.htmlContent += html;
    this.updateFrame();
  }

  setCSS(css) {
    this.cssContent = css;
    this.updateFrame();
  }

  addCSS(css) {
    this.cssContent += '\n' + css;
    this.updateFrame();
  }

  setJS(js) {
    this.jsContent = js;
    this.updateFrame();
  }

  addJS(js) {
    this.jsContent += '\n' + js;
    this.updateFrame();
  }

  // Legacy methods for backward compatibility
  renderHTML(html) {
    this.setHTML(html);
  }

  applyCSS(css) {
    this.setCSS(css);
  }

  clear() {
    // Clear all content silently
    this.htmlContent = '';
    this.cssContent = '';
    this.jsContent = '';
    this.customStyles = [];
    this.customScripts = [];
    this.lastRenderedContent = ''; // Reset tracked content
    this.updateFrame();
  }

  // Methods to add persistent styles/scripts that persist across language switches
  addPersistentStyle(css) {
    this.customStyles.push(css);
    this.updateFrame();
  }

  addPersistentScript(js) {
    this.customScripts.push(js);
    this.updateFrame();
  }

  // Helper methods for common HTML operations
  createElement(tag, content = '', attributes = {}) {
    let html = `<${tag}`;

    // Add attributes
    for (const [key, value] of Object.entries(attributes)) {
      html += ` ${key}="${value}"`;
    }

    html += `>${content}</${tag}>`;
    return html;
  }

  createTable(data, headers = null) {
    let html =
      '<table border="1" style="border-collapse: collapse; width: 100%;">';

    // Add headers if provided
    if (headers) {
      html += '<thead><tr>';
      headers.forEach((header) => {
        html += `<th scope="col" style="padding: 8px; background-color: #f5f5f5;">${header}</th>`;
      });
      html += '</tr></thead>';
    }

    // Add data rows
    html += '<tbody>';
    data.forEach((row) => {
      html += '<tr>';
      if (Array.isArray(row)) {
        row.forEach((cell) => {
          html += `<td style="padding: 8px; border: 1px solid #ddd;">${cell}</td>`;
        });
      } else if (typeof row === 'object') {
        Object.values(row).forEach((cell) => {
          html += `<td style="padding: 8px; border: 1px solid #ddd;">${cell}</td>`;
        });
      }
      html += '</tr>';
    });
    html += '</tbody></table>';

    return html;
  }

  createList(items, ordered = false) {
    const tag = ordered ? 'ol' : 'ul';
    let html = `<${tag}>`;

    items.forEach((item) => {
      html += `<li>${item}</li>`;
    });

    html += `</${tag}>`;
    return html;
  }

  // Method to handle special render commands from console
  handleRenderCommand(command, data) {
    switch (command) {
      case 'html':
        this.setHTML(data);
        break;
      case 'text':
        this.setHTML(`<p>${data}</p>`);
        break;
      case 'table':
        if (Array.isArray(data)) {
          const tableHTML = this.createTable(data);
          this.setHTML(tableHTML);
        }
        break;
      case 'list':
        if (Array.isArray(data)) {
          const listHTML = this.createList(data);
          this.setHTML(listHTML);
        }
        break;
      case 'clear':
        this.clear();
        break;
      default:
        console.warn('Unknown render command:', command);
    }
  }
}

// Global instance
window.htmlRenderer = new HTMLRenderer();

// Add render function to global context for console use
window.render = {
  html: (html) => window.htmlRenderer.setHTML(html),
  text: (text) => window.htmlRenderer.setHTML(`<p>${text}</p>`),
  table: (data, headers) => {
    const tableHTML = window.htmlRenderer.createTable(data, headers);
    window.htmlRenderer.setHTML(tableHTML);
  },
  list: (items, ordered = false) => {
    const listHTML = window.htmlRenderer.createList(items, ordered);
    window.htmlRenderer.setHTML(listHTML);
  },
  clear: () => window.htmlRenderer.clear(),
  css: (css) => window.htmlRenderer.setCSS(css),
  js: (js) => window.htmlRenderer.setJS(js),
};
