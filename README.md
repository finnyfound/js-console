# JS Formatter Console

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

An online editor for JavaScript, TypeScript, HTML and CSS that shows the result as you type. It runs in the browser, with no backend.

Try it at [console.jsformatter.net](https://console.jsformatter.net).

## Features

- Code runs when you pause typing, or straight away with Ctrl+Enter
- Projects can have several files and folders that import each other
- Starter templates for React, Preact, Vue, Svelte, Solid, Lit and TypeScript
- npm packages can be imported by name and load from [esm.sh](https://esm.sh)
- The editor is [Monaco](https://microsoft.github.io/monaco-editor/), the one inside VS Code
- Projects are saved in the browser, and can be shared as a link or downloaded as a ZIP
- Loops that run too long are stopped with an error
- Dark and light themes

## Using it

Add, rename and delete files in the sidebar.

| Shortcut    | Action               |
| ----------- | -------------------- |
| Ctrl+Enter  | Run the code now     |
| Ctrl+S      | Save and run         |
| Shift+Alt+F | Format the open file |
| Ctrl+P      | Open a file by name  |

Formatting works for JavaScript, HTML and CSS files.

The input under the console runs JavaScript inside the preview, so it can use the page. These helpers work there and in your own code:

- `$(selector)`: the first matching element
- `$$(selector)`: an array of all matching elements
- `help()`: lists the helpers

## Development

You need Node.js 22.13 or newer.

```bash
git clone https://github.com/finnyfound/js-console.git
cd js-console
npm install
npm run dev       # http://localhost:3000
```

Other commands:

```bash
npm run lint      # ESLint
npm test          # Unit tests
npm run build     # Production build in dist/
npm run preview   # Serve the production build
```

The app is plain JavaScript, built with Vite:

```
src/
├── index.html
├── css/styles.css
├── public/                    # Icons, manifest, robots.txt and sitemap.xml
└── js/
    ├── main.js                # Entry point
    ├── app.js                 # User interface
    ├── state-manager.js       # Saves and loads the project
    ├── console-engine.js      # Console panel
    ├── autocomplete.js        # Console input suggestions
    ├── build-pipeline.js      # Compiles project files for the preview
    ├── html-renderer.js       # Sandboxed preview
    ├── template-detection.js  # Matches a project to its starter template
    ├── templates.js           # Starter templates
    ├── palettes.js            # Color themes
    └── framework-types.js     # Editor typings for the templates' packages
```

Merging into `main` deploys to Vercel. `vercel.json` holds the caching and security headers.

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE), by [Finny Kochummen](https://github.com/finnyfound).
