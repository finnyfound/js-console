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
  // Framework majors the templates are written for, so a new major release
  // cannot break existing projects. Svelte, Vue and Solid must also match the
  // compiler versions loaded from esm.sh below.
  static FRAMEWORK_MAJORS = {
    react: 19,
    'react-dom': 19,
    preact: 11,
    lit: 3,
    svelte: 4,
    vue: 3,
    'solid-js': 1,
  };

  /**
   * Babel preset for JSX. The automatic runtime imports what JSX needs, so a
   * component file works without importing React or h itself. Files that set
   * their own `@jsx` pragma need the classic runtime.
   */
  static jsxPreset(code, importSource = 'react') {
    return /@jsx\s/.test(code)
      ? ['react', { runtime: 'classic' }]
      : ['react', { runtime: 'automatic', importSource }];
  }

  static LANGUAGE_BY_EXTENSION = {
    js: 'javascript',
    jsx: 'jsx',
    ts: 'typescript',
    tsx: 'tsx',
    html: 'html',
    htm: 'html',
    css: 'css',
    json: 'json',
    md: 'markdown',
    txt: 'plaintext',
    svelte: 'svelte',
    vue: 'vue',
  };

  /**
   * Language for a new or renamed file. An extension alone cannot tell Solid,
   * Preact and React apart, so `.jsx` files follow, in order: an explicit
   * `.solid.jsx` or `.preact.jsx` suffix, the file's own language when only its
   * name changes, then the JSX flavour the project already uses.
   *
   * @param {string} path
   * @param {Array<{path, language}>} [files] the project's files
   * @param {{path, language}} [renamedFile] the file being renamed, if any
   */
  static languageForPath(path, files = [], renamedFile = null) {
    const extensionOf = (name) => name.match(/\.([^./]+)$/)?.[1].toLowerCase() || '';
    const extension = extensionOf(path);

    const flavour = path.match(/\.(solid|preact)\.jsx$/i);
    if (flavour) return `${flavour[1].toLowerCase()}-jsx`;
    if (renamedFile && extensionOf(renamedFile.path) === extension) {
      return renamedFile.language;
    }
    if (extension === 'jsx') {
      const sibling = files.find(
        (file) => file !== renamedFile && extensionOf(file.path) === 'jsx',
      );
      if (sibling) return sibling.language;
    }
    return BuildPipeline.LANGUAGE_BY_EXTENSION[extension] || 'plaintext';
  }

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
      transpile: (code, filePath, allFiles) => {
        if (typeof Babel === 'undefined') {
          return {
            code,
            error: 'Babel is not loaded — JSX cannot be transpiled.',
          };
        }
        try {
          const result = Babel.transform(code, {
            presets: [BuildPipeline.jsxPreset(code)],
            filename: filePath || 'App.jsx',
          });
          return { code: result.code, error: null };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });

    // TypeScript — transpile via Babel standalone with TS preset
    this.registerPlugin('typescript', {
      transpile: (code, filePath, allFiles) => {
        if (typeof Babel === 'undefined') {
          return {
            code,
            error: 'Babel is not loaded — TypeScript cannot be transpiled.',
          };
        }
        try {
          const result = Babel.transform(code, {
            presets: ['typescript'],
            filename: filePath || 'index.ts',
          });
          return { code: result.code, error: null };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });

    // TSX — TypeScript + React
    this.registerPlugin('tsx', {
      transpile: (code, filePath, allFiles) => {
        if (typeof Babel === 'undefined') {
          return {
            code,
            error: 'Babel is not loaded — TSX cannot be transpiled.',
          };
        }
        try {
          const result = Babel.transform(code, {
            presets: [BuildPipeline.jsxPreset(code), 'typescript'],
            filename: filePath || 'App.tsx',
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

    // Preact — JSX via Babel
    this.registerPlugin('preact-jsx', {
      transpile: (code, filePath, allFiles) => {
        if (typeof Babel === 'undefined') {
          return {
            code,
            error: 'Babel is not loaded — Preact JSX cannot be transpiled.',
          };
        }
        try {
          const result = Babel.transform(code, {
            presets: [BuildPipeline.jsxPreset(code, 'preact')],
            filename: filePath || 'App.jsx',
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
      transpile: (code, filePath, allFiles) => {
        if (!this._svelteCompiler) {
          return {
            code: '',
            error: 'Svelte compiler is loading — save again to compile.',
          };
        }
        try {
          const baseName = (filePath || 'App')
            .replace(/\.[^.]+$/, '')
            .replace(/[^a-zA-Z0-9_$]/g, '_')
            .replace(/^(\d)/, '_$1');
          const componentName =
            baseName.charAt(0).toUpperCase() + baseName.slice(1);

          const result = this._svelteCompiler.compile(code, {
            generate: 'dom',
            css: 'injected',
            filename: filePath || 'App.svelte',
            name: componentName,
          });

          const compiledCode = result.js.code;

          // Only instantiate the selected app entry. Imported Svelte
          // components must not mount themselves just because they exist.
          const isEntry = this._isEntryFile(filePath, allFiles);
          const instantiation = isEntry
            ? `\nnew ${componentName}({ target: document.getElementById('app') || document.body });`
            : '';

          return {
            code: `${compiledCode}${instantiation}`,
            error: null,
          };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });

    // Vue SFC — lazy-load @vue/compiler-sfc from esm.sh
    this.registerPlugin('vue', {
      transpile: (code, filePath, allFiles) => {
        if (!this._vueCompiler) {
          return {
            code: '',
            error: 'Vue compiler is loading — save again to compile.',
          };
        }
        try {
          const baseName = (filePath || 'App')
            .replace(/\.[^.]+$/, '')
            .replace(/[^a-zA-Z0-9_$]/g, '_')
            .replace(/^(\d)/, '_$1');
          const componentName =
            baseName.charAt(0).toUpperCase() + baseName.slice(1);
          const componentVar = `_${componentName}_component`;
          const renderVar = `_${componentName}_render`;

          const scopeId = `data-v-${(filePath || 'app')
            .replace(/\.[^.]+$/, '')
            .replace(/[^a-zA-Z0-9_-]/g, '-')
            .toLowerCase()}`;
          const { descriptor, errors: parseErrors } = this._vueCompiler.parse(
            code,
            { filename: filePath || 'App.vue' },
          );
          if (parseErrors.length > 0) {
            const firstError = parseErrors[0];
            return {
              code: '',
              error: firstError.message || String(firstError),
            };
          }
          const hasScopedStyle = descriptor.styles.some((styleBlock) => styleBlock.scoped);

          let script = `const ${componentVar} = {};`;
          if (descriptor.scriptSetup) {
            const compiled = this._vueCompiler.compileScript(descriptor, {
              id: scopeId,
              genDefaultAs: componentVar,
              inlineTemplate: Boolean(descriptor.template),
              templateOptions: { scoped: hasScopedStyle },
            });
            script = compiled.content;
          } else if (descriptor.script) {
            script = this._vueCompiler.rewriteDefault(
              descriptor.script.content,
              componentVar,
            );
          }

          let templateCode = '';
          if (!descriptor.scriptSetup && descriptor.template) {
            const compiledTemplate = this._vueCompiler.compileTemplate({
              id: scopeId,
              source: descriptor.template.content,
              filename: filePath || 'App.vue',
              scoped: hasScopedStyle,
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
              `function ${renderVar}`,
            )}\n${componentVar}.render = ${renderVar};`;
          }

          const styleChunks = [];
          for (const styleBlock of descriptor.styles) {
            const compiledStyle = this._vueCompiler.compileStyle({
              id: scopeId,
              source: styleBlock.content,
              filename: filePath || 'App.vue',
              scoped: styleBlock.scoped,
            });
            if (compiledStyle.errors.length > 0) {
              const firstError = compiledStyle.errors[0];
              return {
                code: '',
                error:
                  typeof firstError === 'string'
                    ? firstError
                    : firstError.message || String(firstError),
              };
            }
            styleChunks.push(compiledStyle.code);
          }
          const style = styleChunks.join('\n');

          // Only mount the selected app entry. Imported Vue components should
          // be available to the app code, not mounted independently.
          const isEntry = this._isEntryFile(filePath, allFiles);
          const mountCode = isEntry
            ? `\nimport { createApp as __createApp } from 'vue';\n__createApp(${componentVar}).mount('#app');`
            : '';

          const output = `
${script}
${templateCode}
${hasScopedStyle ? `${componentVar}.__scopeId = ${JSON.stringify(scopeId)};` : ''}
export default ${componentVar};
${style ? `;(function(){const s=document.createElement("style");s.textContent=${JSON.stringify(style)};document.head.appendChild(s)})();` : ''}${mountCode}`;
          return { code: output, error: null };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });

    // Solid — JSX with Solid transform via Babel
    this.registerPlugin('solid-jsx', {
      transpile: (code, filePath, allFiles) => {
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
            filename: filePath || 'App.jsx',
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
    if (!this._svelteCompilerLoad) {
      this._svelteCompilerLoad = import('https://esm.sh/svelte@4/compiler')
        .then((compiler) => {
          this._svelteCompiler = compiler;
        })
        .finally(() => {
          this._svelteCompilerLoad = null;
        });
    }
    return this._svelteCompilerLoad;
  }

  async loadVueCompiler() {
    if (this._vueCompiler) return;
    if (!this._vueCompilerLoad) {
      this._vueCompilerLoad = import('https://esm.sh/@vue/compiler-sfc@3')
        .then((compiler) => {
          this._vueCompiler = compiler;
        })
        .finally(() => {
          this._vueCompilerLoad = null;
        });
    }
    return this._vueCompilerLoad;
  }

  async loadSolidPreset() {
    if (this._solidPresetLoaded) return;
    if (!this._solidPresetLoad) {
      this._solidPresetLoad = import('https://esm.sh/babel-preset-solid@1')
        .then((mod) => {
          if (typeof Babel === 'undefined' || !Babel.registerPreset) {
            throw new Error('Babel is not available to register the Solid preset.');
          }
          Babel.registerPreset('solid', mod.default || mod);
          this._solidPresetLoaded = true;
        })
        .finally(() => {
          this._solidPresetLoad = null;
        });
    }
    return this._solidPresetLoad;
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
      for (const specifier of BuildPipeline.scanImports(file.content)) {
        // Paths are not packages, and URL schemes are valid specifiers that
        // must not be redirected through esm.sh.
        if (!/^[./]/.test(specifier) && !specifier.includes(':')) {
          packages.add(specifier);
        }
      }
    }

    if (packages.size === 0) return null;

    const imports = {};
    for (const pkg of packages) {
      const [name, ...subpath] = pkg.split('/');
      const major = BuildPipeline.FRAMEWORK_MAJORS[name];
      const versioned = major ? [`${name}@${major}`, ...subpath].join('/') : pkg;
      imports[pkg] = `https://esm.sh/${versioned}`;
    }

    return { imports };
  }

  /**
   * Modules the preview loads over the network, so it can name the one that
   * failed: browsers report a failed static import without saying which.
   *
   * @returns {Array<{name: string, url: string}>}
   */
  _listRemoteModules(codeFiles, packageImports) {
    const remote = new Map(Object.entries(packageImports));
    for (const file of codeFiles) {
      for (const specifier of BuildPipeline.scanImports(file.content)) {
        if (/^https?:/i.test(specifier)) remote.set(specifier, specifier);
      }
    }
    return [...remote].map(([name, url]) => ({ name, url }));
  }

  // Static `import`/`export ... from` statements. The clause may span lines but
  // cannot contain quotes, `;`, `=` or parentheses, which keeps the match
  // inside one statement. `>` covers the first line of a <script> block.
  static STATIC_IMPORT_RE =
    /(^|[;\n}>]|\*\/)(\s*(?:import|export)\b(?:[^'"`;=()]*?\bfrom)?\s*)(['"])([^'"\n]+)\3/g;

  static DYNAMIC_IMPORT_RE = /(\bimport\s*\(\s*)(['"])([^'"\n]+)\2(?=\s*\))/g;

  /**
   * Replace module specifiers in code. `replace(specifier, isSideEffect)`
   * returns the new specifier, null to drop a side-effect import, or undefined
   * to leave it unchanged.
   */
  static rewriteImports(code, replace) {
    return code
      .replace(
        BuildPipeline.STATIC_IMPORT_RE,
        (match, prefix, head, quote, specifier) => {
          const next = replace(specifier, !/from\s*$/.test(head));
          if (next === undefined) return match;
          return next === null ? prefix : `${prefix}${head}${quote}${next}${quote}`;
        },
      )
      .replace(
        BuildPipeline.DYNAMIC_IMPORT_RE,
        (match, head, quote, specifier) => {
          const next = replace(specifier, false);
          return typeof next === 'string' ? `${head}${quote}${next}${quote}` : match;
        },
      );
  }

  /** List every module specifier the code imports or re-exports. */
  static scanImports(code) {
    const specifiers = [];
    BuildPipeline.rewriteImports(code, (specifier) => {
      specifiers.push(specifier);
    });
    return specifiers;
  }

  /** Import-map key under which a project file is served to the preview. */
  _moduleSpecifier(path) {
    const encoded = this._normalizePath(path)
      .split('/')
      .map((part) => encodeURIComponent(part).replace(/'/g, '%27'))
      .join('/');
    return `vfs:/${encoded}`;
  }

  /**
   * Point relative imports at the project modules they resolve to, and record
   * those files in `importedPaths`. Stylesheet imports are dropped because the
   * renderer adds project CSS to the document itself.
   */
  _linkProjectImports(code, currentPath, files, importedPaths) {
    return BuildPipeline.rewriteImports(code, (specifier, isSideEffect) => {
      const file = this._resolveRelativeImport(currentPath, specifier, files);
      if (!file) return undefined;
      if (file.language === 'css' && isSideEffect) return null;
      if (!this._isExecutableLanguage(file.language)) return undefined;
      importedPaths.add(file.path);
      return this._moduleSpecifier(file.path);
    });
  }

  /**
   * Update everything that refers to a file that is about to be renamed.
   *
   * @param {Array<{path, language, content}>} files project before the rename
   * @returns {Map<string, string>} new content, keyed by each file's old path
   */
  renameReferences(files, oldPath, newPath) {
    const renamed = files.find((file) => file.path === oldPath);
    const filesAfter = files.map((file) =>
      file === renamed ? { ...file, path: newPath } : file,
    );
    const changes = new Map();

    files.forEach((file, index) => {
      let content = file.content;

      if (file.language === 'html') {
        content = this._renameHtmlReferences(content, renamed, newPath, files);
      } else if (this._isExecutableLanguage(file.language)) {
        content = BuildPipeline.rewriteImports(content, (specifier) => {
          const target = this._resolveRelativeImport(file.path, specifier, files);
          // Moving a file also changes what its own relative imports mean.
          if (!target || (target !== renamed && file !== renamed)) return undefined;
          const targetAfter = filesAfter[files.indexOf(target)];
          const pathAfter = filesAfter[index].path;
          if (
            this._resolveRelativeImport(pathAfter, specifier, filesAfter) ===
            targetAfter
          ) {
            return undefined;
          }

          const next = this._relativePath(pathAfter, targetAfter.path);
          const hadExtension = this._normalizePath(target.path).endsWith(
            specifier.split('/').pop(),
          );
          const short = next.replace(/\.[^./]+$/, '');
          return !hadExtension &&
            this._resolveRelativeImport(pathAfter, short, filesAfter) === targetAfter
            ? short
            : next;
        });
      }

      if (content !== file.content) changes.set(file.path, content);
    });

    return changes;
  }

  _renameHtmlReferences(html, renamed, newPath, files) {
    return html.replace(
      /(<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*)(['"])(.*?)\2/gi,
      (match, head, quote, url) => {
        if (!url || this._isExternalUrl(url)) return match;
        if (this._findFileByPath(url, files) !== renamed) return match;
        const lead = url.match(/^(?:\.?\/)?/)[0];
        const suffix = url.slice(this._withoutUrlSuffix(url).length);
        return `${head}${quote}${lead}${newPath}${suffix}${quote}`;
      },
    );
  }

  _relativePath(fromPath, toPath) {
    const from = this._dirname(fromPath).split('/').filter(Boolean);
    const to = this._normalizePath(toPath).split('/');
    while (from.length > 0 && to.length > 1 && from[0] === to[0]) {
      from.shift();
      to.shift();
    }
    return `${from.length > 0 ? '../'.repeat(from.length) : './'}${to.join('/')}`;
  }

  _isExecutableLanguage(language) {
    return [
      'javascript',
      'jsx',
      'typescript',
      'tsx',
      'preact-jsx',
      'lit',
      'svelte',
      'vue',
      'solid-jsx',
    ].includes(language);
  }

  _normalizePath(path) {
    const parts = String(path || '')
      .replace(/\\/g, '/')
      .split('/');
    const normalized = [];
    for (const part of parts) {
      if (!part || part === '.') continue;
      if (part === '..') {
        normalized.pop();
      } else {
        normalized.push(part);
      }
    }
    return normalized.join('/');
  }

  _dirname(path) {
    const normalized = this._normalizePath(path);
    const slashIndex = normalized.lastIndexOf('/');
    return slashIndex === -1 ? '' : normalized.slice(0, slashIndex);
  }

  _withoutUrlSuffix(path) {
    return String(path || '').split('#')[0].split('?')[0];
  }

  _isExternalUrl(path) {
    return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path || '');
  }

  _findFileByPath(path, files) {
    const normalized = this._normalizePath(this._withoutUrlSuffix(path));
    const candidates = [
      normalized,
      normalized.replace(/^\.\//, ''),
      ...['.js', '.jsx', '.ts', '.tsx', '.vue', '.svelte'].map(
        (ext) => normalized + ext,
      ),
      ...['.js', '.jsx', '.ts', '.tsx'].map(
        (ext) => `${normalized}/index${ext}`,
      ),
    ];

    return files.find((file) => {
      const filePath = this._normalizePath(file.path);
      return candidates.some((candidate) => this._normalizePath(candidate) === filePath);
    });
  }

  _resolveRelativeImport(currentPath, importedPath, files) {
    if (!importedPath || this._isExternalUrl(importedPath)) return null;
    if (!importedPath.startsWith('./') && !importedPath.startsWith('../')) {
      return null;
    }

    const baseDir = this._dirname(currentPath);
    const resolved = this._normalizePath(`${baseDir}/${importedPath}`);
    return this._findFileByPath(resolved, files);
  }

  _getTagAttribute(tag, attrName) {
    const re = new RegExp(`\\b${attrName}\\s*=\\s*(['"])(.*?)\\1`, 'i');
    const match = tag.match(re);
    return match ? match[2] : null;
  }

  _selectHtmlFile(files) {
    const htmlFiles = files.filter((file) => file.language === 'html');
    if (htmlFiles.length === 0) return null;
    return (
      htmlFiles.find((file) => /(^|\/)index\.html$/i.test(file.path)) ||
      htmlFiles[0]
    );
  }

  _extractHtmlScriptEntries(html, files) {
    if (!html) return [];
    const entries = [];
    const scriptRe = /<script\b[^>]*\bsrc\s*=\s*(['"])[\s\S]*?\1[^>]*>\s*<\/script>/gi;
    let match;
    while ((match = scriptRe.exec(html)) !== null) {
      const tag = match[0];
      const src = this._getTagAttribute(tag, 'src');
      if (!src || this._isExternalUrl(src)) continue;

      const file = this._findFileByPath(src, files);
      if (file && this._isExecutableLanguage(file.language)) {
        entries.push(file);
      }
    }
    return entries;
  }

  _extractHtmlStylesheetRefs(html, files) {
    if (!html) return [];
    const refs = [];
    const linkRe = /<link\b[^>]*>/gi;
    let match;
    while ((match = linkRe.exec(html)) !== null) {
      const tag = match[0];
      const rel = this._getTagAttribute(tag, 'rel') || '';
      const href = this._getTagAttribute(tag, 'href');
      if (!/\bstylesheet\b/i.test(rel) || !href || this._isExternalUrl(href)) {
        continue;
      }

      const file = this._findFileByPath(href, files);
      if (file && file.language === 'css') refs.push(file);
    }
    return refs;
  }

  _selectEntryFiles(files, htmlFile) {
    const htmlEntries = htmlFile
      ? this._extractHtmlScriptEntries(htmlFile.content, files)
      : [];
    if (htmlEntries.length > 0) return htmlEntries;

    const executableFiles = files.filter((file) =>
      this._isExecutableLanguage(file.language),
    );
    const entryNames = [
      'main.tsx',
      'main.jsx',
      'main.ts',
      'main.js',
      'index.tsx',
      'index.jsx',
      'index.ts',
      'index.js',
      'App.svelte',
      'App.vue',
      'App.tsx',
      'App.jsx',
      'script.js',
    ];

    for (const name of entryNames) {
      const match = executableFiles.find(
        (file) => this._normalizePath(file.path).split('/').pop() === name,
      );
      if (match) return [match];
    }

    return executableFiles.length > 0 ? [executableFiles[0]] : [];
  }

  _collectExecutableClosure(entryFiles, allFiles) {
    const byPath = new Map(
      allFiles.map((file) => [this._normalizePath(file.path), file]),
    );
    const selected = new Map();

    const visit = (file) => {
      if (!file || !this._isExecutableLanguage(file.language)) return;
      const normalizedPath = this._normalizePath(file.path);
      if (selected.has(normalizedPath)) return;
      selected.set(normalizedPath, file);

      for (const importedPath of BuildPipeline.scanImports(file.content)) {
        const importedFile = this._resolveRelativeImport(
          file.path,
          importedPath,
          allFiles,
        );
        if (importedFile && byPath.has(this._normalizePath(importedFile.path))) {
          visit(importedFile);
        }
      }
    };

    entryFiles.forEach(visit);
    return [...selected.values()];
  }

  _isEntryFile(filePath, allFiles) {
    if (!filePath) return true;
    if (this._entryPaths && this._entryPaths.size > 0) {
      return this._entryPaths.has(filePath);
    }
    return (
      filePath === 'App.svelte' ||
      filePath === 'App.vue' ||
      (allFiles && allFiles.findIndex((file) => file.path === filePath) === 0)
    );
  }

  _stripVfsAssetTags(html, files) {
    if (!html) return html;

    const stripScript = (tag) => {
      const src = this._getTagAttribute(tag, 'src');
      if (!src || this._isExternalUrl(src)) return tag;
      const file = this._findFileByPath(src, files);
      return file && this._isExecutableLanguage(file.language) ? '' : tag;
    };

    const stripStylesheet = (tag) => {
      const rel = this._getTagAttribute(tag, 'rel') || '';
      const href = this._getTagAttribute(tag, 'href');
      if (!/\bstylesheet\b/i.test(rel) || !href || this._isExternalUrl(href)) {
        return tag;
      }
      const file = this._findFileByPath(href, files);
      return file && file.language === 'css' ? '' : tag;
    };

    return html
      .replace(/<script\b[^>]*\bsrc\s*=\s*(['"])[\s\S]*?\1[^>]*>\s*<\/script>/gi, stripScript)
      .replace(/<link\b[^>]*>/gi, stripStylesheet);
  }

  // --------------------------------------------------------------- main entry

  /**
   * Build the preview's entry script.
   *
   * Several plain scripts referenced by the page share one scope, like classic
   * <script> tags do. Everything else is loaded as its own module: files that
   * are imported or have exports, and compiler output, whose generated helper
   * names repeat from file to file.
   *
   * @param {Array<{path, language, code, guarded}>} entries in page order
   * @param {Set<string>} importedPaths files that other project files import
   * @returns {{ js: string, inlined: Set<string> }}
   */
  _buildEntryScript(entries, importedPaths) {
    const inlined = new Set();
    const imports = [];
    const bindings = new Map();
    const bodies = [];
    let guarded = false;

    if (entries.length === 1 && !importedPaths.has(entries[0].path)) {
      inlined.add(entries[0].path);
      bodies.push(entries[0].code);
      guarded = entries[0].guarded;
    } else {
      for (const entry of entries) {
        const parsed =
          !importedPaths.has(entry.path) &&
          !['svelte', 'vue', 'solid-jsx'].includes(entry.language) &&
          !/(?:^|[;\n}])\s*export\b\s*(?:[{*]|(?:default|const|let|var|function|async|class)\b)/.test(entry.code)
            ? this._extractImports(entry.code)
            : null;
        const clashes = parsed?.bindings.some(
          ({ local, source }) =>
            bindings.has(local) && bindings.get(local) !== source,
        );

        if (!parsed || clashes) {
          // Awaited in place so the page's script order is preserved.
          bodies.push(`await import('${this._moduleSpecifier(entry.path)}');`);
          continue;
        }

        parsed.bindings.forEach(({ local, source }) => bindings.set(local, source));
        parsed.statements.forEach((statement) => {
          if (!imports.includes(statement)) imports.push(statement);
        });
        inlined.add(entry.path);
        bodies.push(`// --- ${entry.path} ---\n${parsed.body.trim()}`);
        guarded = guarded || entry.guarded;
      }
    }

    const js = [
      ...imports,
      ...(guarded ? [BuildPipeline.getLoopSafetySetup()] : []),
      ...bodies,
    ].join('\n');
    return { js, inlined };
  }

  /**
   * Split code into its import statements, normalized to one binding each so
   * duplicates across files can be recognised, and the remaining body.
   */
  _extractImports(code) {
    const statements = [];
    const bindings = [];
    const add = (specifier, imported, local) => {
      const from = `from '${specifier}';`;
      const source = `${imported} ${from}`;
      bindings.push({ local, source });
      if (imported === '*') statements.push(`import * as ${local} ${from}`);
      else if (imported === 'default') statements.push(`import ${local} ${from}`);
      else if (imported === local) statements.push(`import { ${local} } ${from}`);
      else statements.push(`import { ${imported} as ${local} } ${from}`);
    };

    const body = code.replace(
      /(^|[;\n}]|\*\/)\s*import\b\s*(?:([^'"`;=()]*?)\bfrom)?\s*(['"])([^'"\n]+)\3[ \t]*;?/g,
      (_, prefix, rawClause, _quote, specifier) => {
        const clause = (rawClause || '')
          .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
          .trim();
        const named = clause.match(/\{([\s\S]*)\}/);
        const rest = clause.replace(/\{[\s\S]*\}/, '');

        // `import 'x'` and `import {} from 'x'` still run the module.
        if (!rest.trim() && !named?.[1].trim()) {
          statements.push(`import '${specifier}';`);
        }
        for (const part of rest.split(',').map((item) => item.trim())) {
          const namespace = part.match(/^\*\s*as\s+(\S+)$/);
          if (namespace) add(specifier, '*', namespace[1]);
          else if (part) add(specifier, 'default', part);
        }
        for (const part of (named?.[1] || '').split(',').map((item) => item.trim())) {
          const [imported, local = imported] = part.split(/\s+as\s+/);
          if (part) add(specifier, imported, local);
        }
        return prefix;
      },
    );

    return { statements, bindings, body };
  }

  /** Encode module source as a URL the preview's import map can point to. */
  _moduleUrl({ path, code, guarded }) {
    const setup = guarded ? BuildPipeline.getLoopSafetySetup() : '';
    // sourceURL keeps error stacks readable instead of showing the data URL.
    const name = this._normalizePath(path).replace(/\s/g, '%20');
    const bytes = new TextEncoder().encode(
      `${setup}${code}\n//# sourceURL=${name}`,
    );
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return `data:text/javascript;charset=utf-8;base64,${btoa(binary)}`;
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
    const cssChunks = [];
    const errors = [];
    const transpiledCodeFiles = [];
    const modules = [];
    const importedPaths = new Set();

    const htmlFile = this._selectHtmlFile(files);
    const entryFiles = this._selectEntryFiles(files, htmlFile);
    const executableFiles = this._collectExecutableClosure(entryFiles, files);
    const referencedCssFiles = htmlFile
      ? this._extractHtmlStylesheetRefs(htmlFile.content, files)
      : [];
    const cssFiles =
      referencedCssFiles.length > 0
        ? [...referencedCssFiles, ...this._importedStylesheets(executableFiles, files)]
        : files.filter((file) => file.language === 'css');

    const selectedPaths = new Set([
      ...executableFiles.map((file) => file.path),
      ...cssFiles.map((file) => file.path),
      ...(htmlFile ? [htmlFile.path] : []),
    ]);
    const renderFiles = files.filter((file) => selectedPaths.has(file.path));

    this._entryPaths = new Set(entryFiles.map((file) => file.path));

    // Transpile first so compiler-injected imports appear in the import map scan
    try {
      for (const file of renderFiles) {
        const plugin =
          this.plugins.get(file.language) || this.plugins.get('javascript');
        const { code, error } = plugin.transpile(file.content, file.path, renderFiles);

        if (error) {
          errors.push({ path: file.path, message: error });
          continue;
        }

        const isExecutable = this._isExecutableLanguage(file.language);
        const guarded = loopProtection && loopSafetyLanguages.has(file.language);
        let finalCode = isExecutable
          ? this._linkProjectImports(code, file.path, files, importedPaths)
          : code;
        if (guarded) finalCode = BuildPipeline.applyLoopChecks(finalCode);

        if (file.language === 'html') {
          html = this._stripVfsAssetTags(finalCode, files);
        } else if (file.language === 'css') {
          cssChunks.push(`/* ${file.path} */\n${finalCode}`);
        } else if (isExecutable) {
          transpiledCodeFiles.push({
            language: file.language,
            content: finalCode,
          });
          modules.push({
            path: file.path,
            language: file.language,
            code: finalCode,
            guarded,
          });
        }
        // Non-executable languages (markdown, plaintext) are intentionally skipped
      }
    } finally {
      this._entryPaths = null;
    }

    css = cssChunks.join('\n\n');
    const entries = [...new Set(entryFiles)]
      .map((entry) => modules.find((module) => module.path === entry.path))
      .filter(Boolean);
    const { js, inlined } = this._buildEntryScript(entries, importedPaths);

    // Build import map from transpiled output so compiler-injected imports
    // (e.g. svelte/internal/disclose-version) are naturally discovered
    const imports = this.buildImportMap(transpiledCodeFiles)?.imports || {};
    const remoteModules = this._listRemoteModules(transpiledCodeFiles, imports);
    for (const module of modules) {
      if (!inlined.has(module.path)) {
        imports[this._moduleSpecifier(module.path)] = this._moduleUrl(module);
      }
    }
    const importMap = Object.keys(imports).length > 0 ? { imports } : null;

    return { html, css, js, importMap, errors, remoteModules };
  }

  /** Project stylesheets that scripts pull in with `import './x.css'`. */
  _importedStylesheets(executableFiles, files) {
    return executableFiles.flatMap((file) =>
      BuildPipeline.scanImports(file.content)
        .map((specifier) => this._resolveRelativeImport(file.path, specifier, files))
        .filter((target) => target?.language === 'css'),
    );
  }

  /**
   * Inject runtime loop-safety guards into JavaScript-like source.
   *
   * Rewrites loop and array-iteration patterns to call __checkLoop(), which
   * throws a RangeError after a fixed iteration count or wall-clock budget.
   *
   * Uses Babel's AST when it is available, so comments and string literals are
   * never mistaken for source code. The regex fallback keeps basic JavaScript
   * working while the compiler has not loaded yet.
   */
  static applyLoopSafety(code) {
    return BuildPipeline.getLoopSafetySetup() + BuildPipeline.applyLoopChecks(code);
  }

  /**
   * Apply only the loop checks (__checkLoop() calls) without the setup.
   * Used when merging multiple files to avoid duplicate variable declarations.
   */
  static applyLoopChecks(code) {
    if (typeof Babel !== 'undefined' && typeof Babel.transform === 'function') {
      try {
        const result = Babel.transform(code, {
          sourceType: 'module',
          configFile: false,
          babelrc: false,
          plugins: [
            ({ types: t }) => ({
              visitor: {
                ForStatement: BuildPipeline._addLoopGuard(t),
                ForInStatement: BuildPipeline._addLoopGuard(t),
                ForOfStatement: BuildPipeline._addLoopGuard(t),
                WhileStatement: BuildPipeline._addLoopGuard(t),
                DoWhileStatement: BuildPipeline._addLoopGuard(t),
              },
            }),
          ],
        });
        return result.code;
      } catch (_) {
        // Fall through to the conservative compatibility transform below.
      }
    }

    return BuildPipeline.applyLoopChecksWithRegex(code);
  }

  static _addLoopGuard(t) {
    return (path) => {
      const guard = t.expressionStatement(
        t.callExpression(t.identifier('__checkLoop'), []),
      );
      const body = path.get('body');

      if (body.isBlockStatement()) {
        body.unshiftContainer('body', guard);
      } else {
        body.replaceWith(t.blockStatement([guard, body.node]));
      }
    };
  }

  static applyLoopChecksWithRegex(code) {
    return code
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
  }

  /**
   * Get the loop safety setup code (variable declarations and __checkLoop function).
   * Must be added once at the top of each module that has loop checks.
   */
  static getLoopSafetySetup() {
    const maxIterations = 1500;
    const maxTime = 3000;

    return `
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
  }
}

window.BuildPipeline = BuildPipeline;
window.buildPipeline = new BuildPipeline();
