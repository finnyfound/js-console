/**
 * Build Pipeline
 *
 * Turns the project's files into what the preview needs: compiled scripts,
 * stylesheets, HTML, and an import map that points packages to esm.sh.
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

  /** Languages that end up as JavaScript in the preview. */
  static EXECUTABLE_LANGUAGES = new Set([
    'javascript',
    'jsx',
    'typescript',
    'tsx',
    'preact-jsx',
    'lit',
    'svelte',
    'vue',
    'solid-jsx',
  ]);

  /** Languages whose compiler is only downloaded once a project needs it. */
  static COMPILER_LOADERS = {
    svelte: () => import('https://esm.sh/svelte@4/compiler'),
    vue: () => import('https://esm.sh/@vue/compiler-sfc@3'),
    'solid-jsx': async () => {
      const preset = await import('https://esm.sh/babel-preset-solid@1');
      if (typeof Babel === 'undefined') {
        throw new Error('Babel is not available to register the Solid preset.');
      }
      Babel.registerPreset('solid', preset.default || preset);
      return preset;
    },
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
    // Loaded compilers, and the downloads they come from, by language
    this.compilers = {};
    this._compilerLoads = {};

    // Functions that turn a file into JavaScript, by language. They throw when
    // the file cannot be compiled. Other languages are used as they are.
    const { _transpileWithBabel: babel, jsxPreset } = BuildPipeline;
    this.transpilers = {
      jsx: (code, path) => babel('JSX', code, path, [jsxPreset(code)]),
      typescript: (code, path) => babel('TypeScript', code, path, ['typescript']),
      tsx: (code, path) => babel('TSX', code, path, [jsxPreset(code), 'typescript']),
      'preact-jsx': (code, path) =>
        babel('Preact JSX', code, path, [jsxPreset(code, 'preact')]),
      'solid-jsx': (code, path) => {
        this._requireCompiler('solid-jsx', 'Solid preset');
        return babel('Solid JSX', code, path, ['solid']);
      },
      svelte: (code, path, isEntry) => this._compileSvelte(code, path, isEntry),
      vue: (code, path, isEntry) => this._compileVue(code, path, isEntry),
    };
  }

  // ---------------------------------------------------------------- compilers

  static _transpileWithBabel(name, code, filename, presets) {
    if (typeof Babel === 'undefined') {
      throw new Error(`Babel is not loaded, so ${name} cannot be compiled.`);
    }
    return Babel.transform(code, { presets, filename }).code;
  }

  /** Download the compilers the files need. A failed download can be retried. */
  async ensureCompilers(files) {
    const languages = new Set(files.map((file) => file.language));
    await Promise.all(
      Object.entries(BuildPipeline.COMPILER_LOADERS)
        .filter(([language]) => languages.has(language))
        .map(([language, load]) => {
          this._compilerLoads[language] ??= load().then(
            (compiler) => {
              this.compilers[language] = compiler;
            },
            (error) => {
              delete this._compilerLoads[language];
              throw error;
            },
          );
          return this._compilerLoads[language];
        }),
    );
  }

  _requireCompiler(language, name) {
    if (!this.compilers[language]) {
      throw new Error(`${name} is still loading. Save again to compile.`);
    }
    return this.compilers[language];
  }

  /** Name for a component's class or variables, taken from its file path. */
  static _componentName(path) {
    const name = path
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_$]/g, '_')
      .replace(/^(\d)/, '_$1');
    return name.charAt(0).toUpperCase() + name.slice(1);
  }

  /** Only the entry mounts itself; imported components are left to the app. */
  _compileSvelte(code, path, isEntry) {
    const compiler = this._requireCompiler('svelte', 'Svelte compiler');
    const name = BuildPipeline._componentName(path);
    const { js } = compiler.compile(code, {
      generate: 'dom',
      css: 'injected',
      filename: path,
      name,
    });
    const mountCode = isEntry
      ? `\nnew ${name}({ target: document.getElementById('app') || document.body });`
      : '';
    return `${js.code}${mountCode}`;
  }

  /** Only the entry mounts itself; imported components are left to the app. */
  _compileVue(code, path, isEntry) {
    const compiler = this._requireCompiler('vue', 'Vue compiler');
    const throwFirst = ([error]) => {
      if (error) throw new Error(error.message || String(error));
    };

    const name = BuildPipeline._componentName(path);
    const componentVar = `_${name}_component`;
    const renderVar = `_${name}_render`;
    const id = `data-v-${path
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .toLowerCase()}`;

    const { descriptor, errors } = compiler.parse(code, { filename: path });
    throwFirst(errors);
    const hasScopedStyle = descriptor.styles.some((style) => style.scoped);

    let script = `const ${componentVar} = {};`;
    if (descriptor.scriptSetup) {
      script = compiler.compileScript(descriptor, {
        id,
        genDefaultAs: componentVar,
        inlineTemplate: Boolean(descriptor.template),
        templateOptions: { scoped: hasScopedStyle },
      }).content;
    } else if (descriptor.script) {
      script = compiler.rewriteDefault(descriptor.script.content, componentVar);
    }

    let templateCode = '';
    if (!descriptor.scriptSetup && descriptor.template) {
      const template = compiler.compileTemplate({
        id,
        source: descriptor.template.content,
        filename: path,
        scoped: hasScopedStyle,
      });
      throwFirst(template.errors);
      const render = template.code.replace(
        'export function render',
        `function ${renderVar}`,
      );
      templateCode = `${render}\n${componentVar}.render = ${renderVar};`;
    }

    const style = descriptor.styles
      .map(({ content, scoped }) => {
        const compiled = compiler.compileStyle({ id, source: content, filename: path, scoped });
        throwFirst(compiled.errors);
        return compiled.code;
      })
      .join('\n');

    const mountCode = isEntry
      ? `\nimport { createApp as __createApp } from 'vue';\n__createApp(${componentVar}).mount('#app');`
      : '';

    return `
${script}
${templateCode}
${hasScopedStyle ? `${componentVar}.__scopeId = ${JSON.stringify(id)};` : ''}
export default ${componentVar};
${style ? `;(function(){const s=document.createElement("style");s.textContent=${JSON.stringify(style)};document.head.appendChild(s)})();` : ''}${mountCode}`;
  }

  // ------------------------------------------------------------------ imports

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

  /**
   * Import-map entries that point the packages the modules import to esm.sh.
   * Paths are not packages, and URL schemes are valid specifiers that must not
   * be redirected.
   */
  _packageImports(modules) {
    const imports = {};
    for (const { content } of modules) {
      for (const specifier of BuildPipeline.scanImports(content)) {
        if (/^[./]/.test(specifier) || specifier.includes(':')) continue;
        const [name, ...subpath] = specifier.split('/');
        const major = BuildPipeline.FRAMEWORK_MAJORS[name];
        const versioned = major ? [`${name}@${major}`, ...subpath].join('/') : specifier;
        imports[specifier] = `https://esm.sh/${versioned}`;
      }
    }
    return imports;
  }

  /**
   * Modules the preview loads over the network, so it can name the one that
   * failed: browsers report a failed static import without saying which.
   *
   * @returns {Array<{name: string, url: string}>}
   */
  _listRemoteModules(modules, packageImports) {
    const remote = new Map(Object.entries(packageImports));
    for (const { content } of modules) {
      for (const specifier of BuildPipeline.scanImports(content)) {
        if (/^https?:/i.test(specifier)) remote.set(specifier, specifier);
      }
    }
    return [...remote].map(([name, url]) => ({ name, url }));
  }

  /** Import-map key under which a project file is served to the preview. */
  _moduleSpecifier(path) {
    const encoded = path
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
      if (!BuildPipeline.EXECUTABLE_LANGUAGES.has(file.language)) return undefined;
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
      } else if (BuildPipeline.EXECUTABLE_LANGUAGES.has(file.language)) {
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
          const hadExtension = target.path.endsWith(specifier.split('/').pop());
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
        if (this._findFileByUrl(url, files) !== renamed) return match;
        const lead = url.match(/^(?:\.?\/)?/)[0];
        const suffix = url.match(/[?#].*$/)?.[0] || '';
        return `${head}${quote}${lead}${newPath}${suffix}${quote}`;
      },
    );
  }

  // -------------------------------------------------------------- project paths

  _relativePath(fromPath, toPath) {
    const from = this._dirname(fromPath).split('/').filter(Boolean);
    const to = toPath.split('/');
    while (from.length > 0 && to.length > 1 && from[0] === to[0]) {
      from.shift();
      to.shift();
    }
    return `${from.length > 0 ? '../'.repeat(from.length) : './'}${to.join('/')}`;
  }

  /** Resolve `.` and `..` in a path written by the user. */
  _normalizePath(path) {
    const normalized = [];
    for (const part of path.replace(/\\/g, '/').split('/')) {
      if (part === '..') normalized.pop();
      else if (part && part !== '.') normalized.push(part);
    }
    return normalized.join('/');
  }

  _dirname(path) {
    return path.slice(0, Math.max(0, path.lastIndexOf('/')));
  }

  /** Find a file by a path that may leave out the extension or `/index`. */
  _findFileByPath(path, files) {
    const normalized = this._normalizePath(path);
    const candidates = [
      normalized,
      ...['.js', '.jsx', '.ts', '.tsx', '.vue', '.svelte'].map((ext) => normalized + ext),
      ...['.js', '.jsx', '.ts', '.tsx'].map((ext) =>
        this._normalizePath(`${normalized}/index${ext}`),
      ),
    ];
    return files.find((file) => candidates.includes(file.path));
  }

  /** Find the project file an HTML `src` or `href` refers to. */
  _findFileByUrl(url, files) {
    const isExternal = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url);
    if (!url || isExternal) return undefined;
    return this._findFileByPath(url.split(/[?#]/)[0], files);
  }

  _resolveRelativeImport(currentPath, specifier, files) {
    if (!/^\.\.?\//.test(specifier)) return undefined;
    const path = specifier.split(/[?#]/)[0];
    return this._findFileByPath(`${this._dirname(currentPath)}/${path}`, files);
  }

  // --------------------------------------------------------------------- HTML

  static SCRIPT_TAG_RE = /<script\b[^>]*\bsrc\s*=\s*(['"])[\s\S]*?\1[^>]*>\s*<\/script>/gi;

  static LINK_TAG_RE = /<link\b[^>]*>/gi;

  _getTagAttribute(tag, name) {
    const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(['"])(.*?)\\1`, 'i'));
    return match ? match[2] : '';
  }

  /** The project script a <script> tag loads, if any. */
  _scriptFile(tag, files) {
    const file = this._findFileByUrl(this._getTagAttribute(tag, 'src'), files);
    return file && BuildPipeline.EXECUTABLE_LANGUAGES.has(file.language) ? file : undefined;
  }

  /** The project stylesheet a <link> tag loads, if any. */
  _stylesheetFile(tag, files) {
    if (!/\bstylesheet\b/i.test(this._getTagAttribute(tag, 'rel'))) return undefined;
    const file = this._findFileByUrl(this._getTagAttribute(tag, 'href'), files);
    return file?.language === 'css' ? file : undefined;
  }

  /** Drop the tags of project files, which the renderer adds itself. */
  _stripProjectTags(html, files) {
    return html
      .replace(BuildPipeline.SCRIPT_TAG_RE, (tag) => (this._scriptFile(tag, files) ? '' : tag))
      .replace(BuildPipeline.LINK_TAG_RE, (tag) => (this._stylesheetFile(tag, files) ? '' : tag));
  }

  // ---------------------------------------------------------- choosing the files

  _selectHtmlFile(files) {
    const htmlFiles = files.filter((file) => file.language === 'html');
    return (
      htmlFiles.find((file) => /(^|\/)index\.html$/i.test(file.path)) || htmlFiles[0]
    );
  }

  /** Scripts the page loads, or the project's most likely main file. */
  _selectEntryFiles(files, html) {
    const scripts = (html.match(BuildPipeline.SCRIPT_TAG_RE) || [])
      .map((tag) => this._scriptFile(tag, files))
      .filter(Boolean);
    if (scripts.length > 0) return [...new Set(scripts)];

    const executableFiles = files.filter((file) =>
      BuildPipeline.EXECUTABLE_LANGUAGES.has(file.language),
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
      const match = executableFiles.find((file) => file.path.split('/').pop() === name);
      if (match) return [match];
    }
    return executableFiles.slice(0, 1);
  }

  /** The entries and every script they import, directly or not. */
  _collectScripts(entryFiles, files) {
    const scripts = new Set();
    const visit = (file) => {
      if (!BuildPipeline.EXECUTABLE_LANGUAGES.has(file?.language) || scripts.has(file)) return;
      scripts.add(file);
      this._importedFiles(file, files).forEach(visit);
    };
    entryFiles.forEach(visit);
    return [...scripts];
  }

  _importedFiles(file, files) {
    return BuildPipeline.scanImports(file.content).map((specifier) =>
      this._resolveRelativeImport(file.path, specifier, files),
    );
  }

  /** Stylesheets the page or its scripts load, or all of them if it links none. */
  _selectStylesheets(files, html, scripts) {
    const linked = (html.match(BuildPipeline.LINK_TAG_RE) || [])
      .map((tag) => this._stylesheetFile(tag, files))
      .filter(Boolean);
    if (linked.length === 0) return files.filter((file) => file.language === 'css');

    const imported = scripts
      .flatMap((file) => this._importedFiles(file, files))
      .filter((file) => file?.language === 'css');
    return [...linked, ...imported];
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
   * @param {Array<{path, language, content, guarded}>} entries in page order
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
      bodies.push(entries[0].content);
      guarded = entries[0].guarded;
    } else {
      for (const entry of entries) {
        const parsed =
          !importedPaths.has(entry.path) &&
          !(entry.language in BuildPipeline.COMPILER_LOADERS) &&
          !/(?:^|[;\n}])\s*export\b\s*(?:[{*]|(?:default|const|let|var|function|async|class)\b)/.test(entry.content)
            ? this._extractImports(entry.content)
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
  _moduleUrl({ path, content, guarded }) {
    const setup = guarded ? BuildPipeline.getLoopSafetySetup() : '';
    // sourceURL keeps error stacks readable instead of showing the data URL.
    const name = path.replace(/\s/g, '%20');
    const bytes = new TextEncoder().encode(
      `${setup}${content}\n//# sourceURL=${name}`,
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
   * @returns {{ html, css, js, importMap, errors, remoteModules }}
   */
  process(files, { loopProtection = false } = {}) {
    const htmlFile = this._selectHtmlFile(files);
    const html = htmlFile?.content || '';
    const entryFiles = this._selectEntryFiles(files, html);
    const scripts = this._collectScripts(entryFiles, files);
    const stylesheets = this._selectStylesheets(files, html, scripts);

    const errors = [];
    const modules = [];
    const importedPaths = new Set();
    for (const file of files.filter((candidate) => scripts.includes(candidate))) {
      const { path, language } = file;
      const transpile = this.transpilers[language];
      let content = file.content;
      try {
        if (transpile) content = transpile(content, path, entryFiles.includes(file));
      } catch (error) {
        errors.push({ path, message: error.message });
        continue;
      }

      content = this._linkProjectImports(content, path, files, importedPaths);
      // Svelte and Vue output embeds runtime helpers that checks would corrupt
      const guarded = loopProtection && !['svelte', 'vue'].includes(language);
      if (guarded) content = BuildPipeline.applyLoopChecks(content);
      modules.push({ path, language, content, guarded });
    }

    const entries = entryFiles
      .map((entry) => modules.find((module) => module.path === entry.path))
      .filter(Boolean);
    const { js, inlined } = this._buildEntryScript(entries, importedPaths);

    // Scanning the compiled code also finds the imports compilers add
    const imports = this._packageImports(modules);
    const remoteModules = this._listRemoteModules(modules, imports);
    for (const module of modules) {
      if (!inlined.has(module.path)) {
        imports[this._moduleSpecifier(module.path)] = this._moduleUrl(module);
      }
    }

    return {
      html: this._stripProjectTags(html, files),
      css: files
        .filter((file) => stylesheets.includes(file))
        .map((file) => `/* ${file.path} */\n${file.content}`)
        .join('\n\n'),
      js,
      importMap: Object.keys(imports).length > 0 ? { imports } : null,
      errors,
      remoteModules,
    };
  }

  // ----------------------------------------------------------- loop protection

  /**
   * Add __checkLoop() calls to loops. The function itself comes from
   * getLoopSafetySetup().
   *
   * Uses Babel's AST when it is available, so comments and string literals are
   * never mistaken for source code. The regex fallback keeps basic JavaScript
   * working while the compiler has not loaded yet.
   */
  static applyLoopChecks(code) {
    if (typeof Babel === 'undefined') return BuildPipeline.applyLoopChecksWithRegex(code);
    try {
      return Babel.transform(code, {
        sourceType: 'module',
        configFile: false,
        babelrc: false,
        plugins: [BuildPipeline._loopGuardPlugin],
      }).code;
    } catch {
      return BuildPipeline.applyLoopChecksWithRegex(code);
    }
  }

  static _loopGuardPlugin({ types: t }) {
    return {
      visitor: {
        Loop(path) {
          const guard = t.expressionStatement(
            t.callExpression(t.identifier('__checkLoop'), []),
          );
          const body = path.get('body');
          if (body.isBlockStatement()) {
            body.unshiftContainer('body', guard);
          } else {
            body.replaceWith(t.blockStatement([guard, body.node]));
          }
        },
      },
    };
  }

  static applyLoopChecksWithRegex(code) {
    return code.replace(/\b(?:for|while)\s*\([^)]*\)\s*\{|\bdo\s*\{/g, '$& __checkLoop();');
  }

  /**
   * Code that defines __checkLoop(), added once to each module with loop checks.
   *
   * It stops code that loops for too long without letting the page respond. A
   * message to itself arrives as soon as the page is free again and restarts
   * the count, so awaited loops, timers and event handlers each start afresh.
   */
  static getLoopSafetySetup() {
    const maxTime = 3000;
    // Most that one step can add, so time spent in alert() or prompt() does not
    // use up the limit.
    const maxStepTime = 200;

    return `
const __checkLoop = (() => {
  let skip = 0;
  let lastTime = 0;
  let loopTime = 0;

  return () => {
    // Reading the clock on every step would slow down fast loops
    if (skip > 0) {
      skip--;
      return;
    }

    const now = Date.now();
    const elapsed = now - lastTime;
    if (lastTime === 0) {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        skip = lastTime = loopTime = 0;
        port1.close();
      };
      port2.postMessage(null);
    } else {
      loopTime += Math.min(elapsed, ${maxStepTime});
      if (loopTime > ${maxTime}) {
        throw new RangeError("Potential infinite loop: stopped after blocking the page for ${maxTime / 1000} seconds. Turn off loop protection to let it run.");
      }
      if (elapsed < 10) skip = 15;
    }
    lastTime = now;
  };
})();
`;
  }
}

window.BuildPipeline = BuildPipeline;
window.buildPipeline = new BuildPipeline();
