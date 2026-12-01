// @ts-check
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import expressiveCode from 'astro-expressive-code';
import tailwindcss from '@tailwindcss/vite';
import modulePreload from './integrations/module-preload.mjs';

// https://astro.build/config
export default defineConfig({
  site: 'https://sdedu.cloud',
  devToolbar: { enabled: false },
  // The CloudFront distribution appends .html to extensionless paths (/blog → blog.html),
  // so pages are built as files and links never end with a slash
  build: { format: 'file' },
  trailingSlash: 'never',
  // English at the root, French under /fr
  i18n: {
    locales: ['en', 'fr'],
    defaultLocale: 'en',
    routing: { prefixDefaultLocale: false },
  },
  integrations: [
    // Must come before mdx() so code blocks in .mdx go through Expressive Code
    expressiveCode({
      themes: ['min-dark', 'min-light'],
      themeCssSelector: (theme) => `[data-theme='${theme.type}']`,
      useDarkModeMediaQuery: false,
      styleOverrides: {
        borderRadius: '0.6rem',
        borderColor: 'var(--line)',
        codeFontFamily: "'JetBrains Mono Variable', ui-monospace, monospace",
        uiFontFamily: "'JetBrains Mono Variable', ui-monospace, monospace",
        codeFontSize: '0.84rem',
        frames: { shadowColor: 'transparent' },
      },
    }),
    mdx(),
    react(),
    modulePreload(),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
