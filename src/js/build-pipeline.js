/**
 * Build Pipeline
 *
 * Processes the VFS files before injecting into the iframe.
 * Responsibilities:
 *   - Route each file through the correct language plugin
 *   - Transpile JSX / TypeScript via Babel standalone
 *   - Scan JS imports and build an importmap pointing to esm.sh
 */
class BuildPipeline {
  constructor() {
    // Language plugins: keyed by Monaco language id
    this.plugins = new Map();
    this._registerBuiltins();
  }

  // ------------------------------------------------------------------ plugins

  registerPlugin(languageId, plugin) {
    this.plugins.set(languageId, plugin);
  }

  _registerBuiltins() {
    // Plain JavaScript — loop-protection only, no transpilation
    this.registerPlugin('javascript', {
      transpile: (code) => ({ code, error: null }),
    });

    // JSX — transpile via Babel standalone
    this.registerPlugin('jsx', {
      transpile: (code) => {
        if (typeof Babel === 'undefined') {
          return {
            code,
            error: 'Babel is not loaded — JSX cannot be transpiled.',
          };
        }
        try {
          const result = Babel.transform(code, {
            presets: ['react'],
            filename: 'App.jsx',
          });
          return { code: result.code, error: null };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });

    // TypeScript — transpile via Babel standalone with TS preset
    this.registerPlugin('typescript', {
      transpile: (code) => {
        if (typeof Babel === 'undefined') {
          return {
            code,
            error: 'Babel is not loaded — TypeScript cannot be transpiled.',
          };
        }
        try {
          const result = Babel.transform(code, {
            presets: ['typescript'],
            filename: 'index.ts',
          });
          return { code: result.code, error: null };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });

    // TSX — TypeScript + React
    this.registerPlugin('tsx', {
      transpile: (code) => {
        if (typeof Babel === 'undefined') {
          return {
            code,
            error: 'Babel is not loaded — TSX cannot be transpiled.',
          };
        }
        try {
          const result = Babel.transform(code, {
            presets: ['react', 'typescript'],
            filename: 'App.tsx',
          });
          return { code: result.code, error: null };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });

    // CSS / HTML — pass through, no transpilation needed
    this.registerPlugin('css', {
      transpile: (code) => ({ code, error: null }),
    });
    this.registerPlugin('html', {
      transpile: (code) => ({ code, error: null }),
    });

    // Preact — JSX with h() pragma via Babel
    this.registerPlugin('preact-jsx', {
      transpile: (code) => {
        if (typeof Babel === 'undefined') {
          return {
            code,
            error: 'Babel is not loaded — Preact JSX cannot be transpiled.',
          };
        }
        try {
          const result = Babel.transform(code, {
            presets: ['react'],
            plugins: [
              ['transform-react-jsx', { pragma: 'h', pragmaFrag: 'Fragment' }],
            ],
            filename: 'App.jsx',
          });
          return { code: result.code, error: null };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });

    // Lit — no transpilation needed, uses tagged template literals
    this.registerPlugin('lit', {
      transpile: (code) => ({ code, error: null }),
    });

    // Svelte — lazy-load svelte/compiler from esm.sh
    this.registerPlugin('svelte', {
      transpile: (code) => {
        if (!this._svelteCompiler) {
          return {
            code: '',
            error: 'Svelte compiler is loading — save again to compile.',
          };
        }
        try {
          const result = this._svelteCompiler.compile(code, {
            generate: 'dom',
            css: 'injected',
            filename: 'App.svelte',
            name: 'App',
          });
          return {
            code: `${result.js.code}\nnew App({ target: document.getElementById('app') || document.body });`,
            error: null,
          };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });

    // Vue SFC — lazy-load @vue/compiler-sfc from esm.sh
    this.registerPlugin('vue', {
      transpile: (code) => {
        if (!this._vueCompiler) {
          return {
            code: '',
            error: 'Vue compiler is loading — save again to compile.',
          };
        }
        try {
          const { descriptor, errors: parseErrors } = this._vueCompiler.parse(
            code,
            { filename: 'App.vue' },
          );
          if (parseErrors.length > 0) {
            const firstError = parseErrors[0];
            return {
              code: '',
              error: firstError.message || String(firstError),
            };
          }

          const scopeId = 'app';
          let script = 'const _component = {};';
          if (descriptor.scriptSetup) {
            const compiled = this._vueCompiler.compileScript(descriptor, {
              id: scopeId,
              genDefaultAs: '_component',
              inlineTemplate: Boolean(descriptor.template),
            });
            script = compiled.content;
          } else if (descriptor.script) {
            script = this._vueCompiler.rewriteDefault(
              descriptor.script.content,
              '_component',
            );
          }

          let templateCode = '';
          if (!descriptor.scriptSetup && descriptor.template) {
            const compiledTemplate = this._vueCompiler.compileTemplate({
              id: scopeId,
              source: descriptor.template.content,
              filename: 'App.vue',
            });

            if (compiledTemplate.errors.length > 0) {
              const firstError = compiledTemplate.errors[0];
              return {
                code: '',
                error:
                  typeof firstError === 'string'
                    ? firstError
                    : firstError.message || String(firstError),
              };
            }

            templateCode = `${compiledTemplate.code.replace(
              'export function render',
              'function render',
            )}\n_component.render = render;`;
          }

          const style = descriptor.styles.map((s) => s.content).join('\n');

          const output = `
import { createApp } from 'vue';
${script}
${templateCode}
${style ? `;(function(){const s=document.createElement("style");s.textContent=${JSON.stringify(style)};document.head.appendChild(s)})();` : ''}
createApp(_component).mount('#app');`;
          return { code: output, error: null };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });

    // Solid — JSX with Solid transform via Babel
    this.registerPlugin('solid-jsx', {
      transpile: (code) => {
        if (typeof Babel === 'undefined') {
          return {
            code,
            error: 'Babel is not loaded — Solid JSX cannot be transpiled.',
          };
        }
        if (!this._solidPresetLoaded) {
          return {
            code: '',
            error: 'Solid preset is loading — save again to compile.',
          };
        }
        try {
          const result = Babel.transform(code, {
            presets: ['solid'],
            filename: 'App.jsx',
          });
          return { code: result.code, error: null };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });
  }

  // ---------------------------------------- lazy compiler loading

  async loadSvelteCompiler() {
    if (this._svelteCompiler) return;
    try {
      this._svelteCompiler = await import('https://esm.sh/svelte@4/compiler');
    } catch (err) {
      console.error('Failed to load Svelte compiler:', err);
    }
  }

  async loadVueCompiler() {
    if (this._vueCompiler) return;
    try {
      this._vueCompiler = await import('https://esm.sh/@vue/compiler-sfc@3');
    } catch (err) {
      console.error('Failed to load Vue compiler:', err);
    }
  }

  async loadSolidPreset() {
    if (this._solidPresetLoaded) return;
    try {
      const mod = await import('https://esm.sh/babel-preset-solid@1');
      if (typeof Babel !== 'undefined' && Babel.registerPreset) {
        Babel.registerPreset('solid', mod.default || mod);
        this._solidPresetLoaded = true;
      }
    } catch (err) {
      console.error('Failed to load Solid preset:', err);
    }
  }

  /**
   * Detect which frameworks are used in the file list and
   * lazy-load the necessary compilers.
   */
  async ensureCompilers(files) {
    const languages = new Set(files.map((f) => f.language));
    const loads = [];
    if (languages.has('svelte')) loads.push(this.loadSvelteCompiler());
    if (languages.has('vue')) loads.push(this.loadVueCompiler());
    if (languages.has('solid-jsx')) loads.push(this.loadSolidPreset());
    if (loads.length > 0) await Promise.all(loads);
  }

  // ------------------------------------------ import-map resolution

  /**
   * Scan JS/TS code for bare specifier imports and build an importmap
   * that redirects them to https://esm.sh/<package>.
   *
   * Examples matched:
   *   import React from 'react'
   *   import { useState } from 'react'
   *   import _ from 'lodash'
   */
  buildImportMap(codeFiles) {
    const bareImportRe =
      /(?:^|\n)\s*import\s+(?:[\s\S]*?\s+from\s+)?['"]([^./][^'"]*)['"]/g;
    const packages = new Set();

    const scriptLanguages = [
      'javascript',
      'jsx',
      'typescript',
      'tsx',
      'preact-jsx',
      'lit',
      'svelte',
      'vue',
      'solid-jsx',
    ];

    for (const file of codeFiles) {
      if (!scriptLanguages.includes(file.language)) continue;
      let match;
      const re = new RegExp(bareImportRe.source, 'g');
      while ((match = re.exec(file.content)) !== null) {
        packages.add(match[1]);
      }
    }

    if (packages.size === 0) return null;

    const imports = {};
    for (const pkg of packages) {
      if (pkg.startsWith('svelte/')) {
        imports[pkg] = `https://esm.sh/svelte@4/${pkg.slice(7)}`;
      } else if (pkg === 'svelte') {
        imports[pkg] = `https://esm.sh/svelte@4`;
      } else if (pkg === 'vue') {
        imports[pkg] = `https://esm.sh/vue@3`;
      } else {
        imports[pkg] = `https://esm.sh/${pkg}`;
      }
    }

    return { imports };
  }

  // --------------------------------------------------------------- main entry

  /**
   * Combine multiple transpiled JS code chunks into a single module script.
   * Extracts and deduplicates all top-level `import` declarations and
   * `"use strict"` directives so that running multiple files together in one
   * <script type="module"> never produces "Identifier already declared" errors.
   *
   * @param {Array<{path: string, code: string}>} jsFiles
   * @returns {string}
   */
  /**
   * Strip all top-level import declarations and "use strict" directives from
   * each file, merge bindings by module specifier to eliminate duplicates, and
   * return a single combined script string.
   *
   * Handles single-line and multi-line import statements.
   */
  _buildModuleScript(jsFiles) {
    if (jsFiles.length === 0) return '';
    if (jsFiles.length === 1) return jsFiles[0].code;

    // Matches single-line and multi-line import statements:
    //   import X from 'y'
    //   import { X, Y } from 'y'
    //   import X, { Y } from 'y'
    //   import * as X from 'y'
    //   import 'y'  (side-effect)
    const importRe = /^import\s(?:[\s\S]*?from\s*)?['"][^'"]*['"]\s*;?/gm;
    const useStrictRe = /^['"]use strict['"]\s*;?\n?/gm;

    // specifier -> { defaultAs: string|null, namespaceAs: string|null, named: Map<local, clause> }
    const moduleImports = new Map();
    const sideEffects = new Set();
    const bodies = [];
    let hasUseStrict = false;

    for (const { path, code } of jsFiles) {
      let body = code.replace(useStrictRe, () => {
        hasUseStrict = true;
        return '';
      });

      body = body.replace(importRe, (match) => {
        this._parseImport(match.trim(), moduleImports, sideEffects);
        return '';
      });

      const trimmed = body.trim();
      if (trimmed) bodies.push(`// --- ${path} ---\n${trimmed}`);
    }

    const importLines = this._emitImports(moduleImports, sideEffects);
    const parts = [];
    if (hasUseStrict) parts.push('"use strict";');
    parts.push(...importLines);
    if (importLines.length > 0 || hasUseStrict) parts.push('');
    parts.push(...bodies);

    return parts.join('\n');
  }

  /** Parse one import declaration and merge its bindings into moduleImports / sideEffects. */
  _parseImport(importStr, moduleImports, sideEffects) {
    const fromMatch = importStr.match(/from\s*['"]([^'"]+)['"]/);

    if (!fromMatch) {
      // Side-effect import: import 'specifier'
      const seMatch = importStr.match(/^import\s+['"]([^'"]+)['"]/);
      if (seMatch) sideEffects.add(seMatch[1]);
      return;
    }

    const specifier = fromMatch[1];
    if (!moduleImports.has(specifier)) {
      moduleImports.set(specifier, {
        defaultAs: null,
        namespaceAs: null,
        named: new Map(),
      });
    }
    const info = moduleImports.get(specifier);

    // Extract binding clause: everything between 'import ' and ' from ...'
    const clause = importStr
      .replace(/^import\s+/, '')
      .replace(/\s*from\s*['"][^'"]+['"]\s*;?$/, '')
      .trim();

    // Namespace: * as Name
    const nsMatch = clause.match(/^\*\s+as\s+(\w+)$/);
    if (nsMatch) {
      if (!info.namespaceAs) info.namespaceAs = nsMatch[1];
      return;
    }

    let rest = clause;

    // Default import comes before the first comma or opening brace
    if (!rest.startsWith('{') && !rest.startsWith('*')) {
      const commaIdx = rest.indexOf(',');
      const defaultPart = (
        commaIdx >= 0 ? rest.slice(0, commaIdx) : rest
      ).trim();
      if (defaultPart && !info.defaultAs) info.defaultAs = defaultPart;
      rest = commaIdx >= 0 ? rest.slice(commaIdx + 1).trim() : '';
    }

    // Named imports: { a, b as c, ... }
    const namedMatch = rest.match(/\{([^}]+)\}/);
    if (namedMatch) {
      namedMatch[1].split(',').forEach((entry) => {
        const n = entry.trim();
        if (!n) return;
        const asMatch = n.match(/^(\S+)\s+as\s+(\S+)$/);
        const localName = asMatch ? asMatch[2] : n;
        if (!info.named.has(localName)) {
          info.named.set(localName, n);
        }
      });
    }
  }

  /** Emit deduplicated import statements from the merged import map. */
  _emitImports(moduleImports, sideEffects) {
    const lines = [];

    for (const specifier of sideEffects) {
      lines.push(`import '${specifier}';`);
    }

    for (const [specifier, info] of moduleImports) {
      if (info.namespaceAs) {
        lines.push(`import * as ${info.namespaceAs} from '${specifier}';`);
        continue;
      }
      const parts = [];
      if (info.defaultAs) parts.push(info.defaultAs);
      if (info.named.size > 0) {
        parts.push(`{ ${[...info.named.values()].join(', ')} }`);
      }
      if (parts.length > 0) {
        lines.push(`import ${parts.join(', ')} from '${specifier}';`);
      }
    }

    return lines;
  }

  /**
   * Process a VFS files array and return a render payload ready for HTMLRenderer.
   *
   * @param {Array<{path, language, content}>} files
   * @param {{ loopProtection?: boolean }} [options]
   * @returns {{ html, css, js, importMap, errors }}
   */
  process(files, options = {}) {
    const { loopProtection = false } = options;

    const executableLanguages = [
      'javascript',
      'jsx',
      'typescript',
      'tsx',
      'preact-jsx',
      'lit',
      'svelte',
      'vue',
      'solid-jsx',
    ];

    // Languages eligible for loop-safety injection. Skip framework-compiler
    // outputs (svelte/vue) — their generated code embeds runtime helpers that
    // a regex-based rewriter would corrupt.
    const loopSafetyLanguages = new Set([
      'javascript',
      'jsx',
      'typescript',
      'tsx',
      'preact-jsx',
      'lit',
      'solid-jsx',
    ]);

    let html = '';
    let css = '';
    const errors = [];
    const transpiledCodeFiles = [];
    const jsFiles = [];

    // Transpile first so compiler-injected imports appear in the import map scan
    for (const file of files) {
      const plugin =
        this.plugins.get(file.language) || this.plugins.get('javascript');
      const { code, error } = plugin.transpile(file.content);

      if (error) {
        errors.push({ path: file.path, message: error });
        continue;
      }

      let finalCode = code;
      if (loopProtection && loopSafetyLanguages.has(file.language)) {
        finalCode = BuildPipeline.applyLoopSafety(finalCode);
      }

      if (file.language === 'html') {
        html = finalCode;
      } else if (file.language === 'css') {
        css = finalCode;
      } else if (executableLanguages.includes(file.language)) {
        transpiledCodeFiles.push({
          language: file.language,
          content: finalCode,
        });
        jsFiles.push({ path: file.path, code: finalCode });
      }
      // Non-executable languages (markdown, plaintext) are intentionally skipped
    }

    const js = this._buildModuleScript(jsFiles);

    // Build import map from transpiled output so compiler-injected imports
    // (e.g. svelte/internal/disclose-version) are naturally discovered
    const importMap = this.buildImportMap(transpiledCodeFiles);

    return { html, css, js, importMap, errors };
  }

  /**
   * Inject runtime loop-safety guards into JavaScript-like source.
   *
   * Rewrites loop and array-iteration patterns to call __checkLoop(), which
   * throws a RangeError after a fixed iteration count or wall-clock budget.
   *
   * Known limitation: this is a regex-based transform and does not understand
   * string literals, template literals, comments, or regex literals. Patterns
   * that look like loops inside those constructs will be rewritten too.
   * Replacing this with an AST transform is tracked as a separate task.
   */
  static applyLoopSafety(code) {
    const maxIterations = 1500;
    const maxTime = 3000;

    const safetyPrefix = `
      let __globalCounter = 0;
      let __loopStartTime = Date.now();
      const __maxIterations = ${maxIterations};
      const __maxTime = ${maxTime};

      const __checkLoop = () => {
        __globalCounter++;
        const currentTime = Date.now();

        if (__globalCounter > __maxIterations) {
          throw new RangeError("Potential infinite loop: exceeded " + __maxIterations + " iterations.");
        }

        if (currentTime - __loopStartTime > __maxTime) {
          throw new Error("Loop safety: Maximum execution time (" + __maxTime + "ms) exceeded. Loop is taking too long.");
        }
      };
    `;

    const safeCode = code
      .replace(/(for\s*\([^)]*\)\s*\{)/gi, '$1 __checkLoop();')
      .replace(/(while\s*\([^)]*\)\s*\{)/gi, '$1 __checkLoop();')
      .replace(/(do\s*\{)/gi, '$1 __checkLoop();')
      .replace(/(for\s*\(\s*\w+\s+in\s+[^)]+\)\s*\{)/gi, '$1 __checkLoop();')
      .replace(/(for\s*\(\s*\w+\s+of\s+[^)]+\)\s*\{)/gi, '$1 __checkLoop();')
      .replace(
        /\.forEach\s*\(\s*function\s*\([^)]*\)\s*\{/gi,
        (m) => m + ' __checkLoop();',
      )
      .replace(
        /\.forEach\s*\(\s*\([^)]*\)\s*=>\s*\{/gi,
        (m) => m + ' __checkLoop();',
      )
      .replace(/\.forEach\s*\(\s*\w+\s*=>\s*\{/gi, (m) => m + ' __checkLoop();')
      .replace(
        /\.(map|filter|reduce|some|every|find|findIndex)\s*\(\s*function\s*\([^)]*\)\s*\{/gi,
        (m) => m + ' __checkLoop();',
      )
      .replace(
        /\.(map|filter|reduce|some|every|find|findIndex)\s*\(\s*\([^)]*\)\s*=>\s*\{/gi,
        (m) => m + ' __checkLoop();',
      )
      .replace(
        /\.(map|filter|reduce|some|every|find|findIndex)\s*\(\s*\w+\s*=>\s*\{/gi,
        (m) => m + ' __checkLoop();',
      )
      .replace(
        /Object\.(keys|values|entries)\([^)]*\)\.forEach\s*\(\s*function\s*\([^)]*\)\s*\{/gi,
        (m) => m + ' __checkLoop();',
      )
      .replace(
        /Object\.(keys|values|entries)\([^)]*\)\.forEach\s*\(\s*\([^)]*\)\s*=>\s*\{/gi,
        (m) => m + ' __checkLoop();',
      )
      .replace(
        /Object\.(keys|values|entries)\([^)]*\)\.forEach\s*\(\s*\w+\s*=>\s*\{/gi,
        (m) => m + ' __checkLoop();',
      );

    return safetyPrefix + safeCode;
  }
}

window.buildPipeline = new BuildPipeline();
