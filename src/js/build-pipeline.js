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
      transpile: (code, filePath, allFiles) => {
        let result = code;
        if (allFiles) {
          result = this._transformRelativeImports(result, filePath, allFiles);
        }
        return { code: result, error: null };
      },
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
            presets: ['react'],
            filename: filePath || 'App.jsx',
          });
          let transpiled = result.code;

          // Transform relative imports to inline component references
          if (allFiles) {
            transpiled = this._transformRelativeImports(transpiled, filePath, allFiles);
          }

          return { code: transpiled, error: null };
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
          let transpiled = result.code;

          if (allFiles) {
            transpiled = this._transformRelativeImports(transpiled, filePath, allFiles);
          }

          return { code: transpiled, error: null };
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
            presets: ['react', 'typescript'],
            filename: filePath || 'App.tsx',
          });
          let transpiled = result.code;

          if (allFiles) {
            transpiled = this._transformRelativeImports(transpiled, filePath, allFiles);
          }

          return { code: transpiled, error: null };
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
      transpile: (code, filePath, allFiles) => {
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
            filename: filePath || 'App.jsx',
          });
          let transpiled = result.code;

          if (allFiles) {
            transpiled = this._transformRelativeImports(transpiled, filePath, allFiles);
          }

          return { code: transpiled, error: null };
        } catch (err) {
          return { code: '', error: err.message };
        }
      },
    });

    // Lit — no transpilation needed, uses tagged template literals
    this.registerPlugin('lit', {
      transpile: (code, filePath, allFiles) => {
        let result = code;
        if (allFiles) {
          result = this._transformRelativeImports(result, filePath, allFiles);
        }
        return { code: result, error: null };
      },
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

          let compiledCode = result.js.code;

          // Transform imports of other .svelte files (remove them - components are in same scope)
          if (allFiles) {
            compiledCode = this._transformRelativeImports(compiledCode, filePath, allFiles);
          }

          // Only instantiate the selected app entry. Imported Svelte
          // components are compiled into the merged module but must not mount
          // themselves just because they exist in the VFS.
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

          // Transform imports of other .vue files (remove them - components are in same scope)
          let transformedScript = script;
          if (allFiles) {
            transformedScript = this._transformRelativeImports(script, filePath, allFiles);
          }

          // Only mount the selected app entry. Imported Vue components should
          // be available to the app code, not mounted independently.
          const isEntry = this._isEntryFile(filePath, allFiles);
          const mountCode = isEntry
            ? `\nimport { createApp } from 'vue';\ncreateApp(${componentVar}).mount('#app');`
            : '';

          const output = `
${transformedScript}
${templateCode}
${hasScopedStyle ? `${componentVar}.__scopeId = ${JSON.stringify(scopeId)};` : ''}
const ${this._vfsDefaultBinding(filePath)} = ${componentVar};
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
          let transpiled = result.code;

          if (allFiles) {
            transpiled = this._transformRelativeImports(transpiled, filePath, allFiles);
          }

          return { code: transpiled, error: null };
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
        const specifier = match[1];
        // URL schemes are valid module specifiers, but are not npm packages
        // and must not be redirected through esm.sh.
        if (!specifier.includes(':') && !specifier.startsWith('//')) {
          packages.add(specifier);
        }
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

  /**
   * Transform relative imports of VFS files to direct references.
   * Since all files are merged into one module script, relative imports are
   * replaced with aliases to the matching declarations in their dependency.
   */
  _transformRelativeImports(code, currentPath, allFiles) {
    if (!allFiles || !currentPath) return code;

    // Match imports with 'from': import X from './File.jsx'
    let result = code.replace(
      /import\s+((?:(?!\bimport\s)[\s\S])*?)\s+from\s*['"](\.{1,2}\/[^'"]+)['"]\s*;?/g,
      (match, clause, importedPath) => {
        const importedFile = this._resolveRelativeImport(
          currentPath,
          importedPath,
          allFiles,
        );
        if (importedFile) {
          return this._createVfsImportAliases(clause.trim(), importedFile);
        }
        return match;
      }
    );

    // Match side-effect imports: import './File.jsx'
    result = result.replace(
      /import\s*['"](\.{1,2}\/[^'"]+)['"]\s*;?/g,
      (match, importedPath) => {
        if (this._resolveRelativeImport(currentPath, importedPath, allFiles)) {
          return '/* import removed - file in same scope */';
        }
        return match;
      }
    );

    return result;
  }

  _createVfsImportAliases(clause, importedFile) {
    const bindings = this._getVfsExportBindings(importedFile);
    const aliases = [];
    let remainder = clause.trim();

    const namespace = remainder.match(/^\*\s+as\s+(\w+)$/);
    if (namespace) {
      const entries = [...bindings.named.entries()].map(
        ([exported, local]) => `${JSON.stringify(exported)}: ${local}`,
      );
      if (bindings.defaultName) entries.unshift(`default: ${bindings.defaultName}`);
      return `const ${namespace[1]} = { ${entries.join(', ')} };`;
    }

    if (!remainder.startsWith('{')) {
      const comma = remainder.indexOf(',');
      const defaultLocal = (comma < 0 ? remainder : remainder.slice(0, comma)).trim();
      if (
        defaultLocal &&
        bindings.defaultName &&
        defaultLocal !== bindings.defaultOriginalName
      ) {
        aliases.push(`const ${defaultLocal} = ${bindings.defaultName};`);
      }
      remainder = comma < 0 ? '' : remainder.slice(comma + 1).trim();
    }

    const named = remainder.match(/^\{([\s\S]*)\}$/);
    if (named) {
      named[1].split(',').forEach((part) => {
        const match = part.trim().match(/^(\w+)(?:\s+as\s+(\w+))?$/);
        if (!match) return;
        const exported = match[1];
        const local = match[2] || exported;
        if (exported === 'default') {
          if (bindings.defaultName && local !== bindings.defaultOriginalName) {
            aliases.push(`const ${local} = ${bindings.defaultName};`);
          }
          return;
        }
        const source = bindings.named.get(exported) || exported;
        if (source !== local) aliases.push(`const ${local} = ${source};`);
      });
    }

    return aliases.length > 0
      ? aliases.join('\n')
      : '/* relative VFS import resolved in merged module scope */';
  }

  _getVfsExportBindings(file) {
    const { content: code, path, language } = file;
    const named = new Map();
    let defaultName = null;
    let defaultOriginalName = null;
    const declarationRe = /(?:^|[;\n])\s*export\s+(?:const|let|var|function|class)\s+(\w+)/g;
    let match;
    while ((match = declarationRe.exec(code)) !== null) named.set(match[1], match[1]);

    // `extends` is not a name: `export default class extends Base {}`.
    const defaultDeclaration = code.match(
      /(?:^|[;\n])\s*export\s+default\s+(?:(?:async\s+)?function\b(?:\s*\*)?|class\b)\s*(?!extends\b)([\w$]+)/,
    );
    if (defaultDeclaration) defaultOriginalName = defaultDeclaration[1];

    // Only a bare identifier counts. When an operator follows, possibly on the
    // next line, the default export is an expression with no original name.
    const defaultReference = code.match(
      /(?:^|[;\n])\s*export\s+default\s+([\w$]+)(?![\w$])(?!\s*[.,([`?*%&|^<>=+-])\s*?(?:;|\n|\/[/*]|$)/,
    );
    if (!defaultOriginalName && defaultReference) {
      defaultOriginalName = defaultReference[1];
    }

    // Svelte and Vue SFCs are component modules even though their source does
    // not contain a JavaScript `export default` declaration. Every default
    // export is given a stable internal binding when the VFS modules are merged.
    const hasDefaultExport =
      language === 'svelte' ||
      language === 'vue' ||
      /(?:^|[;\n])\s*export\s+default\b/.test(code);
    if (hasDefaultExport) {
      defaultName = this._vfsDefaultBinding(path);
      if (language === 'svelte' && !defaultOriginalName) {
        defaultOriginalName = this._vfsComponentName(path);
      }
    }

    const namedListRe = /(?:^|[;\n])\s*export\s*\{([^}]+)\}\s*;?/g;
    while ((match = namedListRe.exec(code)) !== null) {
      match[1].split(',').forEach((part) => {
        const item = part.trim().match(/^(\w+)(?:\s+as\s+(\w+))?$/);
        if (item) named.set(item[2] || item[1], item[1]);
      });
    }

    // `export { X as default }` is a default export too.
    if (named.has('default')) {
      defaultName = this._vfsDefaultBinding(path);
      defaultOriginalName = named.get('default');
      named.delete('default');
    }

    return { defaultName, defaultOriginalName, named };
  }

  /**
   * Strip export declarations from code, converting them to regular declarations.
   * This is needed when merging multiple files into one module script.
   */
  _stripExports(code, filePath = '') {
    const defaultBinding = this._vfsDefaultBinding(filePath);
    let defaultLocalName = null;
    let result = code
      // Default functions and classes stay declarations, so they keep their
      // hoisting. Named ones keep their name and get a VFS alias below;
      // anonymous ones are named after the VFS binding.
      .replace(
        /(^|[;\n])\s*export\s+default\s+((?:async\s+)?function\b(?:\s*\*)?|class\b)\s*((?!extends\b)[\w$]+)?/gm,
        (_, prefix, declaration, name) => {
          if (name) defaultLocalName = name;
          return `${prefix}${declaration} ${name || `${defaultBinding} `}`;
        },
      )
      // Any other default export is an expression: an identifier, object,
      // array, literal, call, arrow function, and so on.
      .replace(
        /(^|[;\n])\s*export\s+default\b\s*/gm,
        (_, prefix) => `${prefix}const ${defaultBinding} = `,
      )
      // export const/let/var/function/class X → const/let/var/function/class X
      .replace(/(^|[;\n])\s*export\s+(const|let|var|function|class)\s+/gm, '$1$2 ')
      // export { X, Y } or export { X as Y } → (remove), noting X as default
      .replace(
        /(^|[;\n])\s*export\s*\{([^}]*)\}\s*;?\s*$/gm,
        (_, prefix, list) => {
          const asDefault = list.match(/([\w$]+)\s+as\s+default\b/);
          if (asDefault) defaultLocalName = asDefault[1];
          return prefix;
        },
      );

    if (defaultLocalName && defaultLocalName !== defaultBinding) {
      result += `\nconst ${defaultBinding} = ${defaultLocalName};`;
    }

    return result;
  }

  _vfsDefaultBinding(filePath) {
    const normalizedPath = this._normalizePath(filePath || 'module');
    let hash = 5381;
    for (const char of normalizedPath) {
      hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
    }
    return `__vfs_default_${hash.toString(36)}`;
  }

  _vfsComponentName(filePath) {
    const baseName = String(filePath || 'App')
      .split('/')
      .pop()
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_$]/g, '_')
      .replace(/^(\d)/, '_$1');
    return baseName.charAt(0).toUpperCase() + baseName.slice(1);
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

  _extractRelativeImports(code) {
    const imports = [];
    const importRe =
      /import\s+(?:[\s\S]*?\s+from\s*)?['"](\.{1,2}\/[^'"]+)['"]/g;
    let match;
    while ((match = importRe.exec(code)) !== null) {
      imports.push(match[1]);
    }
    return imports;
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

      for (const importedPath of this._extractRelativeImports(file.content)) {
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
  _buildModuleScript(jsFiles, needsLoopSafetySetup = false) {
    if (jsFiles.length === 0) return '';
    if (jsFiles.length === 1) {
      const code = this._stripExports(jsFiles[0].code, jsFiles[0].path);
      return needsLoopSafetySetup ? BuildPipeline.getLoopSafetySetup() + code : code;
    }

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
    const defaultAliases = new Set();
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

      // Strip exports since all files are merged into one module scope
      body = this._stripExports(body, path);

      // Files importing the same default under the same name share one alias;
      // declaring it again in the merged scope would be a syntax error.
      body = body.replace(/^const [\w$]+ = __vfs_default_\w+;/gm, (alias) => {
        if (defaultAliases.has(alias)) return '';
        defaultAliases.add(alias);
        return alias;
      });

      const trimmed = body.trim();
      if (trimmed) bodies.push(`// --- ${path} ---\n${trimmed}`);
    }

    const importLines = this._emitImports(moduleImports, sideEffects);
    const parts = [];
    if (hasUseStrict) parts.push('"use strict";');
    parts.push(...importLines);
    if (importLines.length > 0 || hasUseStrict) parts.push('');

    // Add loop safety setup once at the top of the merged module
    if (needsLoopSafetySetup) {
      parts.push(BuildPipeline.getLoopSafetySetup());
    }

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
    const jsFiles = [];
    let needsLoopSafetySetup = false;

    const htmlFile = this._selectHtmlFile(files);
    const entryFiles = this._selectEntryFiles(files, htmlFile);
    const executableFiles = this._collectExecutableClosure(entryFiles, files);
    const referencedCssFiles = htmlFile
      ? this._extractHtmlStylesheetRefs(htmlFile.content, files)
      : [];
    const cssFiles =
      referencedCssFiles.length > 0
        ? referencedCssFiles
        : files.filter((file) => file.language === 'css');

    const selectedPaths = new Set([
      ...executableFiles.map((file) => file.path),
      ...cssFiles.map((file) => file.path),
      ...(htmlFile ? [htmlFile.path] : []),
    ]);
    const renderFiles = files.filter((file) => selectedPaths.has(file.path));

    // Sort files: dependencies should come before dependents to avoid
    // "Cannot access before initialization" errors.
    const sortedFiles = this._sortByDependencies(renderFiles);
    this._entryPaths = new Set(entryFiles.map((file) => file.path));

    // Transpile first so compiler-injected imports appear in the import map scan
    try {
      for (const file of sortedFiles) {
        const plugin =
          this.plugins.get(file.language) || this.plugins.get('javascript');
        const { code, error } = plugin.transpile(file.content, file.path, sortedFiles);

        if (error) {
          errors.push({ path: file.path, message: error });
          continue;
        }

        let finalCode = code;
        if (loopProtection && loopSafetyLanguages.has(file.language)) {
          // Only apply loop checks here; setup will be added once in _buildModuleScript
          finalCode = BuildPipeline.applyLoopChecks(finalCode);
          needsLoopSafetySetup = true;
        }

        if (file.language === 'html') {
          html = this._stripVfsAssetTags(finalCode, files);
        } else if (file.language === 'css') {
          cssChunks.push(`/* ${file.path} */\n${finalCode}`);
        } else if (this._isExecutableLanguage(file.language)) {
          transpiledCodeFiles.push({
            language: file.language,
            content: finalCode,
          });
          jsFiles.push({ path: file.path, code: finalCode, language: file.language });
        }
        // Non-executable languages (markdown, plaintext) are intentionally skipped
      }
    } finally {
      this._entryPaths = null;
    }

    css = cssChunks.join('\n\n');
    const js = this._buildModuleScript(jsFiles, needsLoopSafetySetup);

    // Build import map from transpiled output so compiler-injected imports
    // (e.g. svelte/internal/disclose-version) are naturally discovered
    const importMap = this.buildImportMap(transpiledCodeFiles);

    return { html, css, js, importMap, errors };
  }

  /**
   * Sort files so that dependencies come before dependents.
   * This prevents "Cannot access before initialization" errors when
   * multiple files import each other.
   */
  _sortByDependencies(files) {
    if (files.length <= 1) return files;

    // Languages that could have relative imports between VFS files
    const sortableLanguages = ['javascript', 'typescript', 'jsx', 'tsx', 'preact-jsx', 'solid-jsx', 'svelte', 'vue'];
    const sortableFiles = files.filter(f => sortableLanguages.includes(f.language));
    const otherFiles = files.filter(f => !sortableLanguages.includes(f.language));

    if (sortableFiles.length <= 1) return files;

    // Build a map of file paths to indices
    const fileMap = new Map();
    sortableFiles.forEach((file, idx) => {
      fileMap.set(file.path, idx);
    });

    // Build dependency graph
    const deps = new Map();
    sortableFiles.forEach((file, idx) => {
      deps.set(idx, new Set());

      // Look for imports of other files in the VFS
      const importRe = /import\s+(?:[\s\S]*?\s+from\s+)?['"]\.\/([^'"]+)['"]/g;
      let match;
      while ((match = importRe.exec(file.content)) !== null) {
        const importedPath = match[1];
        // Try to find the file in our list
        for (const [path, depIdx] of fileMap) {
          if (path.endsWith(importedPath) || path === importedPath) {
            deps.get(idx).add(depIdx);
          }
        }
      }
    });

    // Topological sort
    const sorted = [];
    const visited = new Set();
    const visiting = new Set();

    const visit = (idx) => {
      if (visited.has(idx)) return;
      if (visiting.has(idx)) {
        // Circular dependency - just add it
        return;
      }
      visiting.add(idx);
      for (const depIdx of deps.get(idx)) {
        visit(depIdx);
      }
      visiting.delete(idx);
      visited.add(idx);
      sorted.push(sortableFiles[idx]);
    };

    for (let i = 0; i < sortableFiles.length; i++) {
      visit(i);
    }

    // Put other files at the end
    return [...sorted, ...otherFiles];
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
   * Should be added once at the top of the merged module script.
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

window.buildPipeline = new BuildPipeline();
