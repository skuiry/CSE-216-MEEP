import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the built site works from any folder:
  // GitHub Pages serves it at https://<owner>.github.io/CSE-216-MEEP/ (and forks
  // at their own names), not at the domain root.
  base: './',
});
