# JS Formatter Console

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Deployed on Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-black?logo=vercel)](https://console.jsformatter.net)
[![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

An interactive JavaScript console with multi-language support, live preview, and modern web development features. Built with Monaco Editor, Vite, and modern web standards.

## Features

- **🎯 Multi-Language Support**: JavaScript, TypeScript, HTML and CSS, plus React, Preact, Vue, Svelte, Solid and Lit starter templates
- **📝 Monaco Editor**: Professional code editor with syntax highlighting, IntelliSense, and autocomplete
- **⚡ Live Execution**: Code runs as you type
- **🖼️ HTML Renderer**: Live preview for HTML/CSS output with iframe sandboxing
- **🎨 Modern UI**: Clean interface with Lucide icons and Urbanist font
- **🌙 Theme Support**: Light and dark themes with persistent settings

## Getting Started

### Prerequisites

- Node.js (version 22.13 or higher)
- npm or yarn

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/finnyfound/js-console.git
   cd js-console
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open your browser and navigate to `http://localhost:3000`

### Production Build

```bash
npm run build     # Build for production
npm run preview   # Preview production build
```

## Usage

### Files

A project can have several files and folders. Add, rename and delete them in the sidebar, or press Ctrl+P to open one by name.

### Controls

- **Ctrl+Enter**: Run the code now
- **Ctrl+S**: Save and run
- **Format Button**: Auto-format code
- **Loop Protection Button**: Stop endless loops before they freeze the page
- **Theme Button**: Choose a light or dark color theme
- **Trash Button**: Clear the console or the output

### Console Features

- **Live expressions**: Commands run inside the preview, so they can use its page
- **Command History**: Navigate through previous commands with arrow keys
- **Autocomplete**: Suggestions for JavaScript keywords, methods and globals

### Built-in Functions

Your code and the console can use these:

- `help()` - Show the available helpers
- `$(selector)` - The first matching element
- `$$(selector)` - An array of all matching elements

## Technology Stack

- **Frontend**: Vanilla JavaScript (ES Modules), HTML5, CSS3
- **Editor**: Monaco Editor (VS Code editor)
- **Build Tool**: Vite with Terser minification
- **Icons**: Lucide Icons
- **Fonts**: Urbanist (Google Fonts)
- **Deployment**: Vercel-optimized

## Development

### Project Structure

```
src/
├── index.html              # Main HTML file with enhanced metadata
├── css/
│   └── styles.css         # Modern CSS with theme support
└── js/
    ├── main.js                # Application entry point
    ├── app.js                 # Core application logic and UI
    ├── state-manager.js       # State management and persistence
    ├── console-engine.js      # Console panel
    ├── autocomplete.js        # Console input suggestions
    ├── build-pipeline.js      # Compiles project files for the preview
    ├── html-renderer.js       # Sandboxed preview
    ├── template-detection.js  # Matches a project to its starter template
    ├── templates.js           # Starter templates
    ├── palettes.js            # Color themes
    └── framework-types.js     # Editor typings for the templates' packages
```

### Build System

- **Development**: `npm run dev` - Vite dev server with hot reload
- **Production**: `npm run build` - Optimized build with minification
- **Preview**: `npm run preview` - Preview production build locally

### Key Features Implementation

- **Security**: XSS prevention, iframe sandboxing, safe eval context
- **Performance**: Code splitting, tree shaking, optimized bundling
- **Accessibility**: ARIA labels, keyboard navigation, screen reader support

## Browser Compatibility

| Browser         | Support              |
| --------------- | -------------------- |
| Chrome/Edge 88+ | ✅ Full support      |
| Firefox 85+     | ✅ Full support      |
| Safari 14+      | ✅ Full support      |
| Mobile browsers | ✅ Responsive design |

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Make your changes and test thoroughly
4. Commit with clear messages: `git commit -m "Add feature"`
5. Push to your fork: `git push origin feature-name`
6. Submit a pull request

## License

MIT License - see LICENSE file for details

## Author

**Finny Kochummen** - [GitHub](https://github.com/finnyfound)

---

**Live Demo**: [https://console.jsformatter.net](https://console.jsformatter.net)
