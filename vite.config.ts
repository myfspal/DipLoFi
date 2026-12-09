import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base ensures the build works on GitHub Pages subpaths
  // (e.g. myfspal.github.io/DipLoFi/), custom domains, and local static servers.
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 8192,
  },
});
