/**
 * Shows a project in the sandboxed preview iframe. The preview talks to the app
 * only through messages, which app.js receives.
 */
class HTMLRenderer {
  static EMPTY_PAYLOAD = {
    html: '',
    css: '',
    js: '',
    importMap: null,
    errors: [],
    remoteModules: [],
  };

  /** Preview script with the helpers user code may call. */
  static HELPERS = `
            (function() {
                window.$ = function(selector) { return document.querySelector(selector); };
                window.$$ = function(selector) { return Array.from(document.querySelectorAll(selector)); };
                window.help = function() {
                    console.log('Helpers for your code and this console:\\n  $(selector)   the first matching element\\n  $$(selector)  an array of all matching elements\\n  console       log, table, group, time, count, assert, dir, clear');
                };
            })();`;

  constructor() {
    this.renderFrame = document.getElementById('render-frame');
    // A capability scoped to one generated preview document. It prevents a
    // document that navigates the iframe from impersonating the preview.
    this.frameToken = null;

    this.clear();
  }

  /**
   * Preview script that shows runtime errors and failed loads in the page and
   * the console. It must run before any user script. A failed static import
   * only fires an `error` event on its <script>, which does not bubble and
   * names no module, so the event is captured and each module is requested
   * again to find the one that failed.
   */
  static errorReporter(remoteModules) {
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
   * Preview script that sends console output to the app, and runs the commands
   * typed in the app's console.
   */
  static consoleBridge(frameToken) {
    return `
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

                // Describes a value as { __type, __value } so its type survives
                // the message. Repeated objects refer back to the first by id.
                function serializeValue(val, seen, depth) {
                    if (depth >= MAX_SERIALIZATION_DEPTH) {
                        return { __type: 'truncated', __value: '[Max serialization depth reached]' };
                    }
                    if (val === null) return { __type: 'null' };
                    if (val === undefined) return { __type: 'undefined' };
                    if (typeof val === 'number' || typeof val === 'boolean') {
                        return { __type: typeof val, __value: val };
                    }
                    if (typeof val !== 'object') {
                        return { __type: typeof val, __value: truncateString(val) };
                    }

                    if (seen.has(val)) return { __type: 'circular', __ref: seen.get(val) };
                    var myId = seen.size;
                    seen.set(val, myId);
                    function serializeChild(child) {
                        return serializeValue(child, seen, depth + 1);
                    }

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
                        var pairs = Array.from(val).slice(0, MAX_COLLECTION_ENTRIES);
                        return { __type: 'map', __value: pairs.map(function(pair) { return pair.map(serializeChild); }), __id: myId };
                    }
                    if (val instanceof Set) {
                        return { __type: 'set', __value: Array.from(val).slice(0, MAX_COLLECTION_ENTRIES).map(serializeChild), __id: myId };
                    }
                    if (val instanceof Node) {
                        var tag = val.tagName ? val.tagName.toLowerCase() : val.nodeName;
                        var id = val.id ? '#' + val.id : '';
                        var cls = val.classList && val.classList.length ? '.' + Array.from(val.classList).join('.') : '';
                        return { __type: 'dom', __value: '<' + tag + id + cls + '>' };
                    }
                    if (ArrayBuffer.isView(val) && !(val instanceof DataView)) {
                        return { __type: 'typedarray', __value: Array.from(val.subarray(0, MAX_COLLECTION_ENTRIES)), __ctor: val.constructor.name };
                    }
                    if (Array.isArray(val)) {
                        return { __type: 'array', __value: val.slice(0, MAX_COLLECTION_ENTRIES).map(serializeChild), __id: myId };
                    }
                    var entries = Object.keys(val).slice(0, MAX_COLLECTION_ENTRIES).map(function(key) {
                        // Do not execute user-defined getters merely to log an object.
                        var desc = Object.getOwnPropertyDescriptor(val, key);
                        var isAccessor = desc && (desc.get || desc.set);
                        return {
                            key: key,
                            value: isAccessor
                                ? { __type: 'accessor', __value: '[Getter/Setter]' }
                                : serializeChild(val[key])
                        };
                    });
                    return { __type: 'object', __value: entries, __id: myId };
                }

                function serializeArg(arg) {
                    return serializeValue(arg, new Map(), 0);
                }

                function send(method, args) {
                    try {
                        if (!canSendToParent()) return;
                        window.parent.postMessage({
                            type: 'console',
                            method: method,
                            args: Array.from(args).slice(0, 20).map(serializeArg),
                            token: __frameToken
                        }, '*');
                    } catch (e) {}
                }

                ['log', 'error', 'warn', 'info'].forEach(function(method) {
                    console[method] = function() { send(method, arguments); };
                });
                console.table = function(data, columns) { send('table', [data, columns]); };
                console.dir = function(obj) { send('dir', [obj]); };
                console.clear = function() { send('clear', []); };
                console.group = function() {
                    send('group-start', arguments.length ? arguments : ['console.group']);
                };
                console.groupCollapsed = function() {
                    send('group-collapsed', arguments.length ? arguments : ['console.groupCollapsed']);
                };
                console.groupEnd = function() { send('group-end', []); };

                var __timers = Object.create(null);
                console.time = function(label = 'default') {
                    __timers[label] = performance.now();
                };
                console.timeLog = function(label = 'default') {
                    if (!(label in __timers)) {
                        send('warn', ["Timer '" + label + "' does not exist"]);
                        return;
                    }
                    var elapsed = performance.now() - __timers[label];
                    send('log', [label + ': ' + elapsed.toFixed(3) + 'ms']);
                };
                console.timeEnd = function(label = 'default') {
                    console.timeLog(label);
                    delete __timers[label];
                };

                var __counters = Object.create(null);
                console.count = function(label = 'default') {
                    __counters[label] = (__counters[label] || 0) + 1;
                    send('log', [label + ': ' + __counters[label]]);
                };
                console.countReset = function(label = 'default') {
                    __counters[label] = 0;
                };

                console.assert = function(condition, ...details) {
                    if (condition) return;
                    var message = details.map(function(detail) {
                        try { return typeof detail === 'object' ? JSON.stringify(detail) : String(detail); }
                        catch (e) { return '[Object]'; }
                    }).join(' ');
                    send('error', ['Assertion failed: ' + message]);
                };

                window.addEventListener('unhandledrejection', function(ev) {
                    var reason = ev.reason;
                    var message = (reason && (reason.stack || reason.message)) || String(reason);
                    send('error', ['Unhandled promise rejection: ' + message]);
                });

                window.addEventListener('message', function(ev) {
                    if (ev.source !== window.parent) return;
                    if (!ev.data || ev.data.type !== 'repl' || ev.data.token !== __frameToken) return;
                    var code = ev.data.code;
                    var result, isError = false;
                    try {
                        try { result = (0, eval)('(' + code + ')'); }
                        catch (_) { result = (0, eval)(code); }
                    } catch (err) {
                        result = (err && err.message) || String(err);
                        isError = true;
                    }
                    window.parent.postMessage({
                        type: 'repl-result',
                        id: ev.data.id,
                        isError: isError,
                        value: serializeArg(result),
                        token: __frameToken
                    }, '*');
                });
            })();`;
  }

  static escapeHTML(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return value.replace(/[&<>"']/g, (char) => entities[char]);
  }

  /** Build the preview document from the payload BuildPipeline.process returns. */
  buildCompleteDocument({ html, css, js, importMap, errors, remoteModules }) {
    const errorBanner = errors
      .map(
        ({ path, message }) =>
          `<div role="alert" style="background:#ffe6e6;border:1px solid #ff6b6b;padding:10px;margin:8px;border-radius:4px;font-family:monospace;">
            <strong>Build error in ${HTMLRenderer.escapeHTML(path)}:</strong><br>${HTMLRenderer.escapeHTML(message)}
          </div>`,
      )
      .join('');

    const importMapTag = importMap
      ? `<script type="importmap">\n${JSON.stringify(importMap, null, 2)}\n</script>`
      : '';

    // Use type="module" so ES imports inside user JS work
    const userScriptTag = js ? `<script type="module">\n${js}\n</script>` : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Preview</title>
    ${importMapTag}
    <style>
            *, *::before, *::after { box-sizing: border-box; }
            ${css}
    </style>
    <script>${HTMLRenderer.consoleBridge(this.frameToken)}</script>
    <script>${HTMLRenderer.HELPERS}</script>
    <script>${HTMLRenderer.errorReporter(remoteModules)}</script>
</head>
<body>
    ${errorBanner}
    ${html || (errorBanner ? '' : '<p><em>No HTML content. Switch to index.html and add some markup.</em></p>')}
    ${userScriptTag}
</body>
</html>`;
  }

  updateFrame(payload) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    this.frameToken = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

    const page = this.buildCompleteDocument(payload);
    requestAnimationFrame(() => {
      this.renderFrame.src = `data:text/html;charset=utf-8,${encodeURIComponent(page)}`;
    });
  }

  /** Show only these errors, for a project that could not be built at all. */
  showErrors(errors) {
    this.updateFrame({ ...HTMLRenderer.EMPTY_PAYLOAD, errors });
  }

  clear() {
    this.updateFrame(HTMLRenderer.EMPTY_PAYLOAD);
  }
}

window.htmlRenderer = new HTMLRenderer();
