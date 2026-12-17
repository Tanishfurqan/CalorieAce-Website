import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://calorieace.com',
  trailingSlash: 'always',
  output: 'server',
  adapter: cloudflare(),
  integrations: [
    sitemap({
      // /progress/ only shows the visitor's own locally saved data (noindex).
      filter: (page) => new URL(page).pathname !== '/progress/',
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
