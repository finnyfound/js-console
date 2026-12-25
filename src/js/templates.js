export const TEMPLATE_ICONS = {
  blank:
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>',
  vanilla:
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 12l-2 4h4l-2 4"/></svg>',
  react:
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/></svg>',
  preact:
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="9" ry="4"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(120 12 12)"/><path d="M12 2v4M12 18v4"/></svg>',
  lit: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v8l4-4"/><path d="M12 10l-4-4"/><path d="M4 14l8 8 8-8"/></svg>',
  svelte:
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.5 5.5c-2-3-6.5-3.5-9-1s-2.5 6.5.5 8.5l5 3c3 2 3 5.5.5 7.5s-7 1.5-9-1"/><path d="M10 9.5l5 3"/></svg>',
  vue: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h4l6 10L18 3h4L12 21Z"/><path d="M7 3l5 8.5L17 3"/></svg>',
  solid:
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v4H4z"/><path d="M4 10l4 10h8l4-10"/><circle cx="12" cy="15" r="2"/></svg>',
  canvas:
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2Z"/></svg>',
  api: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>',
  typescript:
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 12h5M9.5 9v6"/><path d="M15 9v6l2-3-2-3z"/></svg>',
};

/** Starter projects, in the order the pickers list them. */
export const TEMPLATES = {
  vanilla: {
    name: 'Vanilla JS',
    desc: 'Plain HTML + CSS + JS',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content:
          '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>My App</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1>Hello World</h1>\n  <script src="main.js"></script>\n</body>\n</html>',
      },
      {
        path: 'style.css',
        language: 'css',
        content:
          'body {\n  font-family: system-ui, sans-serif;\n  display: flex;\n  justify-content: center;\n  align-items: center;\n  min-height: 100vh;\n  margin: 0;\n  background: #f5f5f5;\n}\n\nh1 {\n  color: #333;\n}',
      },
      {
        path: 'main.js',
        language: 'javascript',
        content:
          'console.log("Hello from Vanilla JS!");\n\ndocument.querySelector("h1").addEventListener("click", () => {\n  alert("Clicked!");\n});',
      },
    ],
  },
  react: {
    name: 'React',
    desc: 'React with JSX',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content:
          '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>React App</title>\n</head>\n<body>\n  <div id="root"></div>\n  <script src="App.jsx"></script>\n</body>\n</html>',
      },
      {
        path: 'App.jsx',
        language: 'jsx',
        content:
          'import React from "react";\nimport ReactDOM from "react-dom/client";\n\nfunction App() {\n  const [count, setCount] = React.useState(0);\n  return (\n    <div style={{ textAlign: "center", marginTop: "4rem" }}>\n      <h1>React Counter</h1>\n      <p>Count: {count}</p>\n      <button onClick={() => setCount(c => c + 1)}>Increment</button>\n    </div>\n  );\n}\n\nReactDOM.createRoot(document.getElementById("root")).render(<App />);',
      },
      {
        path: 'style.css',
        language: 'css',
        content:
          'body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  background: #fafafa;\n}\n\nbutton {\n  padding: 8px 20px;\n  font-size: 1rem;\n  cursor: pointer;\n  border-radius: 6px;\n  border: 1px solid #ccc;\n}',
      },
    ],
  },
  canvas: {
    name: 'Canvas',
    desc: 'HTML5 Canvas drawing',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content:
          '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>Canvas</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <canvas id="canvas" width="600" height="400"></canvas>\n  <script src="main.js"></script>\n</body>\n</html>',
      },
      {
        path: 'style.css',
        language: 'css',
        content:
          'body {\n  margin: 0;\n  display: flex;\n  justify-content: center;\n  align-items: center;\n  min-height: 100vh;\n  background: #1a1a2e;\n}\n\ncanvas {\n  border: 1px solid #333;\n  border-radius: 8px;\n}',
      },
      {
        path: 'main.js',
        language: 'javascript',
        content:
          'const canvas = document.getElementById("canvas");\nconst ctx = canvas.getContext("2d");\n\nlet hue = 0;\nfunction draw() {\n  ctx.fillStyle = `hsl(${hue}, 70%, 50%)`;\n  const x = Math.random() * canvas.width;\n  const y = Math.random() * canvas.height;\n  const r = Math.random() * 20 + 5;\n  ctx.beginPath();\n  ctx.arc(x, y, r, 0, Math.PI * 2);\n  ctx.fill();\n  hue = (hue + 1) % 360;\n  requestAnimationFrame(draw);\n}\ndraw();',
      },
    ],
  },
  api: {
    name: 'API Fetch',
    desc: 'Fetch data from an API',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content:
          '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>API Demo</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1>Random User</h1>\n  <div id="user">Loading...</div>\n  <button id="refresh">Get Another</button>\n  <script src="main.js"></script>\n</body>\n</html>',
      },
      {
        path: 'style.css',
        language: 'css',
        content:
          'body {\n  font-family: system-ui, sans-serif;\n  max-width: 480px;\n  margin: 2rem auto;\n  padding: 0 1rem;\n}\n\n#user {\n  padding: 1rem;\n  border: 1px solid #ddd;\n  border-radius: 8px;\n  margin: 1rem 0;\n}\n\nbutton {\n  padding: 8px 16px;\n  cursor: pointer;\n}',
      },
      {
        path: 'main.js',
        language: 'javascript',
        content:
          'async function fetchUser() {\n  const res = await fetch("https://randomuser.me/api/");\n  const data = await res.json();\n  const user = data.results[0];\n  document.getElementById("user").innerHTML = `\n    <img src="${user.picture.medium}" alt="avatar" style="border-radius:50%">\n    <h2>${user.name.first} ${user.name.last}</h2>\n    <p>${user.email}</p>\n    <p>${user.location.city}, ${user.location.country}</p>\n  `;\n}\n\nfetchUser();\ndocument.getElementById("refresh").addEventListener("click", fetchUser);',
      },
    ],
  },
  preact: {
    name: 'Preact',
    desc: 'Lightweight React alternative',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content:
          '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Preact App</title>\n</head>\n<body>\n  <div id="app"></div>\n  <script src="App.jsx"></script>\n</body>\n</html>',
      },
      {
        path: 'App.jsx',
        language: 'preact-jsx',
        content:
          'import { h, render } from "preact";\nimport { useState } from "preact/hooks";\n\nfunction App() {\n  const [count, setCount] = useState(0);\n  return (\n    <div style={{ textAlign: "center", marginTop: "4rem" }}>\n      <h1>Preact Counter</h1>\n      <p>Count: {count}</p>\n      <button onClick={() => setCount(c => c + 1)}>Increment</button>\n    </div>\n  );\n}\n\nrender(<App />, document.getElementById("app"));',
      },
      {
        path: 'style.css',
        language: 'css',
        content:
          'body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  background: #fafafa;\n}\n\nbutton {\n  padding: 8px 20px;\n  font-size: 1rem;\n  cursor: pointer;\n  border-radius: 6px;\n  border: 1px solid #ccc;\n}',
      },
    ],
  },
  lit: {
    name: 'Lit',
    desc: 'Web Components with Lit',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content:
          '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Lit App</title>\n</head>\n<body>\n  <my-counter></my-counter>\n  <script src="my-counter.js"></script>\n</body>\n</html>',
      },
      {
        path: 'my-counter.js',
        language: 'lit',
        content:
          'import { LitElement, html, css } from "lit";\n\nclass MyCounter extends LitElement {\n  static properties = {\n    count: { type: Number },\n  };\n\n  static styles = css`\n    :host {\n      display: block;\n      text-align: center;\n      margin-top: 4rem;\n      font-family: system-ui, sans-serif;\n    }\n    button {\n      padding: 8px 20px;\n      font-size: 1rem;\n      cursor: pointer;\n      border-radius: 6px;\n      border: 1px solid #ccc;\n    }\n  `;\n\n  constructor() {\n    super();\n    this.count = 0;\n  }\n\n  render() {\n    return html`\n      <h1>Lit Counter</h1>\n      <p>Count: ${this.count}</p>\n      <button @click=${() => this.count++}>Increment</button>\n    `;\n  }\n}\n\ncustomElements.define("my-counter", MyCounter);',
      },
      {
        path: 'style.css',
        language: 'css',
        content:
          'body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  background: #fafafa;\n}',
      },
    ],
  },
  svelte: {
    name: 'Svelte',
    desc: 'Reactive UI with Svelte',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content:
          '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Svelte App</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <div id="app"></div>\n</body>\n</html>',
      },
      {
        path: 'style.css',
        language: 'css',
        content:
          'body {\n  margin: 0;\n  background: #ffffff;\n  font-family: system-ui, sans-serif;\n}',
      },
      {
        path: 'App.svelte',
        language: 'svelte',
        content:
          '<script>\n  let count = 0;\n  function increment() {\n    count += 1;\n  }\n</script>\n\n<main>\n  <h1>Svelte Counter</h1>\n  <p>Count: {count}</p>\n  <button on:click={increment}>Increment</button>\n</main>\n\n<style>\n  main {\n    text-align: center;\n    margin-top: 4rem;\n    font-family: system-ui, sans-serif;\n  }\n  button {\n    padding: 8px 20px;\n    font-size: 1rem;\n    cursor: pointer;\n    border-radius: 6px;\n    border: 1px solid #ccc;\n  }\n</style>',
      },
    ],
  },
  vue: {
    name: 'Vue',
    desc: 'Vue 3 Single File Component',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content:
          '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Vue App</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <div id="app"></div>\n</body>\n</html>',
      },
      {
        path: 'style.css',
        language: 'css',
        content:
          'body {\n  margin: 0;\n  background: #ffffff;\n  font-family: system-ui, sans-serif;\n}',
      },
      {
        path: 'App.vue',
        language: 'vue',
        content:
          '<script setup>\nimport { ref } from "vue";\nconst count = ref(0);\n</script>\n\n<template>\n  <div class="app">\n    <h1>Vue Counter</h1>\n    <p>Count: {{ count }}</p>\n    <button @click="count++">Increment</button>\n  </div>\n</template>\n\n<style>\n.app {\n  text-align: center;\n  margin-top: 4rem;\n  font-family: system-ui, sans-serif;\n}\nbutton {\n  padding: 8px 20px;\n  font-size: 1rem;\n  cursor: pointer;\n  border-radius: 6px;\n  border: 1px solid #ccc;\n}\n</style>',
      },
    ],
  },
  solid: {
    name: 'Solid',
    desc: 'Fine-grained reactive UI',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content:
          '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Solid App</title>\n</head>\n<body>\n  <div id="app"></div>\n  <script src="App.jsx"></script>\n</body>\n</html>',
      },
      {
        path: 'App.jsx',
        language: 'solid-jsx',
        content:
          'import { render } from "solid-js/web";\nimport { createSignal } from "solid-js";\n\nfunction App() {\n  const [count, setCount] = createSignal(0);\n  return (\n    <div style={{ "text-align": "center", "margin-top": "4rem" }}>\n      <h1>Solid Counter</h1>\n      <p>Count: {count()}</p>\n      <button onClick={() => setCount(c => c + 1)}>Increment</button>\n    </div>\n  );\n}\n\nrender(App, document.getElementById("app"));',
      },
      {
        path: 'style.css',
        language: 'css',
        content:
          'body {\n  font-family: system-ui, sans-serif;\n  margin: 0;\n  background: #fafafa;\n}\n\nbutton {\n  padding: 8px 20px;\n  font-size: 1rem;\n  cursor: pointer;\n  border-radius: 6px;\n  border: 1px solid #ccc;\n}',
      },
    ],
  },
  typescript: {
    name: 'TypeScript',
    desc: 'TypeScript starter project',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content:
          '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>TypeScript App</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1 id="greeting"></h1>\n  <script src="main.ts"></script>\n</body>\n</html>',
      },
      {
        path: 'style.css',
        language: 'css',
        content:
          'body {\n  font-family: system-ui, sans-serif;\n  display: flex;\n  justify-content: center;\n  align-items: center;\n  min-height: 100vh;\n  margin: 0;\n  background: #f5f5f5;\n}\n\nh1 {\n  color: #3178c6;\n}',
      },
      {
        path: 'main.ts',
        language: 'typescript',
        content:
          'interface User {\n  name: string;\n  age: number;\n}\n\nfunction greet(user: User): string {\n  return `Hello, ${user.name}! You are ${user.age} years old.`;\n}\n\nconst user: User = { name: "TypeScript Dev", age: 25 };\nconst el = document.getElementById("greeting") as HTMLHeadingElement;\nel.textContent = greet(user);\nconsole.log(greet(user));',
      },
    ],
  },
};
