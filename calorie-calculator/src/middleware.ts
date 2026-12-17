import { defineMiddleware } from 'astro:middleware';

// With trailingSlash: 'always', Astro only matches the image endpoint at /_image/,
// and it does not redirect internal paths. Serve /_image?… from the same endpoint
// (no redirect) so existing image URLs keep working.
export const onRequest = defineMiddleware((context, next) => {
  if (context.url.pathname === '/_image') {
    return context.rewrite(new URL(`/_image/${context.url.search}`, context.url));
  }
  return next();
});
