import { defineConfig } from 'vite';

export default defineConfig({
  base: './',          // relative paths: the build can be opened from any URL and wrapped into a mobile app
  build: {
    target: 'es2022',
    // One script: the Capacitor plugins load their web halves with dynamic imports, and the GitHub Pages build
    // (tools/inline-build.mjs) must inline everything into one page.
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
