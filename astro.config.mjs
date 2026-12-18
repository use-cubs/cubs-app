// @ts-check
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  /* Astro 7 removed `output: 'hybrid'`; `static` now behaves that way. Marketing pages are
     prerendered by default, and a route that exports `prerender = false` is served by the
     Node adapter. The site is mostly static by design — a control plane does not make a
     pricing page dynamic — so the 37 marketing pages stay files while /api/* runs as a
     server. */
  adapter: node({ mode: 'standalone' }),
  /* Syntax highlighting theme.
     Astro defaults to Shiki's `github-dark`, whose comment colour is #6a737d on
     #24292e: 3.04:1, which fails WCAG AA for body text. Every other token in that
     theme passes, so the whole code block becomes a single contrast violation that
     only appears on pages with code — easy to miss in a review of pages without it.
     `github-dark-default` was measured across all its token colours and its worst
     pair is 6.15:1, so no cell in any code sample can fail. */
  markdown: {
    shikiConfig: {
      theme: 'github-dark-default',
      wrap: false,
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
