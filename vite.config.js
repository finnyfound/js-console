import { defineConfig } from 'vite';
import legacy from '@vitejs/plugin-legacy';

export default defineConfig({
  root: 'src',
  base: './', // Use relative paths for deployment flexibility
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: false, // Keep console logs for debugging
        drop_debugger: true,
      },
      mangle: true,
    },
    rollupOptions: {
      // vercel.json lets browsers keep js/ and css/ for a year, so a file's name
      // has to change whenever its content does.
      output: {
        entryFileNames: 'js/[name]-[hash].min.js',
        chunkFileNames: 'js/[name]-[hash].min.js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name.endsWith('.css')) {
            return 'css/[name]-[hash].min.css';
          }
          return 'assets/[name]-[hash].[ext]';
        },
      },
    },
  },
  plugins: [
    legacy({
      targets: ['defaults', 'not IE 11'],
    }),
  ],
  server: {
    port: 3000,
    open: true,
  },
  preview: {
    port: 3001,
  },
});
