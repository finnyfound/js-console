class HTMLRenderer {
  constructor() {
    this.renderFrame = document.getElementById('render-frame');
    this.htmlContent = '';
    this.cssContent = '';
    this.jsContent = '';
    this.customStyles = [];
    this.customScripts = [];
    this.lastRenderedContent = ''; // Track last rendered content to prevent unnecessary updates

    this.setupRenderFrame();
  }

  setupRenderFrame() {
    this.updateFrame();
  }

  /**
   * Build the complete iframe document.
   * When called with a pipeline payload ({ html, css, js, importMap, errors })
   * it uses that data directly. Otherwise falls back to the legacy content properties.
   */
  buildCompleteDocument(payload = null) {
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
                function sendToParent(type, args) {
                    try {
                        window.parent.postMessage({
                            type: 'console', method: type,
                            args: Array.from(args).map(arg => {
                                if (typeof arg === 'object' && arg !== null) {
                                    try { return JSON.stringify(arg); } catch(e) { return '[Object]'; }
                                }
                                return arg;
                            })
                        }, '*');
                    } catch(e) {}
                }
                ['log','error','warn','info'].forEach(m => {
                    console[m] = (...args) => sendToParent(m, args);
                });

                // REPL: execute commands sent from parent in this sandbox context
                window.addEventListener('message', function(ev) {
                    if (ev.source !== window.parent) return;
                    if (!ev.data || ev.data.type !== 'repl') return;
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
                    var payload = { type: 'repl-result', id: id, isError: isError };
                    try {
                        if (result === undefined) {
                            payload.kind = 'undefined';
                        } else if (result === null) {
                            payload.kind = 'null'; payload.value = null;
                        } else if (typeof result === 'object') {
                            payload.kind = 'object';
                            try { payload.value = JSON.stringify(result); }
                            catch(_) { payload.value = '[Object]'; }
                        } else {
                            payload.kind = typeof result; payload.value = result;
                        }
                    } catch(_) {
                        payload.kind = 'object'; payload.value = '[Object]';
                    }
                    window.parent.postMessage(payload, '*');
                });
            })();`;

    // Show build errors inline in the preview
    const errorBanner =
      pipelineErrors.length > 0
        ? pipelineErrors
            .map(
              (e) =>
                `<div role="alert" style="background:#ffe6e6;border:1px solid #ff6b6b;padding:10px;margin:8px;border-radius:4px;font-family:monospace;">
            <strong>Build error in ${e.path}:</strong><br>${e.message.replace(/</g, '&lt;')}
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
        ? `<script>
window.addEventListener('error', function(event) {
    const msg = event.error ? event.error.message : event.message;
    console.error('Script error: ' + msg);
    const d = document.createElement('div');
    d.role = 'alert';
    d.style = 'background:#ffe6e6;border:1px solid #ff6b6b;padding:10px;margin:8px;border-radius:4px;';
    d.innerHTML = '<strong>JavaScript Error:</strong> ' + (msg || '').replace(/</g,'&lt;');
    document.body.appendChild(d);
});
</script>
<script type="module">
${this.customScripts.join('\n')}
${jsContent}
</script>`
        : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Preview</title>
    ${importMapTag}
    <style>${allStyles}</style>
    <script>${consoleProxy}</script>
</head>
<body>
    ${errorBanner}
    ${htmlContent || '<p><em>No HTML content. Switch to index.html and add some markup.</em></p>'}
    ${userScriptTag}
</body>
</html>`;
  }

  updateFrame(payload = null) {
    const completeDocument = this.buildCompleteDocument(payload);

    if (completeDocument !== this.lastRenderedContent) {
      const dataUrl =
        'data:text/html;charset=utf-8,' + encodeURIComponent(completeDocument);
      requestAnimationFrame(() => {
        this.renderFrame.src = dataUrl;
        this.lastRenderedContent = completeDocument;
      });
    }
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
