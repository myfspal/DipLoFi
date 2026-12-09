import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';

/**
 * The promise is "zero external calls". This makes the browser enforce it:
 * nothing may be fetched from, or sent to, any other origin. Build only — the
 * dev server needs inline scripts for hot reload.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'diplofi-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

/**
 * Emits sw.js with the exact list of built files, so the second visit works
 * with the network cable unplugged. Only the Latin font files are precached;
 * the other scripts are fetched (and then cached) if a page ever needs them.
 */
function offlineServiceWorker(): Plugin {
  return {
    name: 'diplofi-offline',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((name) => {
        if (name.endsWith('.map')) return false;
        if (/\.woff2?$/.test(name)) return /-latin-(wght|opsz|full|standard)-normal/.test(name);
        return true;
      });
      const precache = ['./', './index.html', './manifest.webmanifest', './icon.svg', ...files.map((f) => `./${f}`)];
      const version = createHash('sha256').update(precache.join('|')).digest('hex').slice(0, 12);
      const source = `/* Generated at build time. Everything the app needs is precached and served cache-first. */
const CACHE = 'diplofi-${version}';
const PRECACHE = ${JSON.stringify(precache)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('diplofi-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // The page comes from the cache too: on a link that silently drops packets a network-first
    // page would hang until the request timed out. A new release arrives as a new sw.js, which
    // precaches a complete, matching set of files and takes over on the next visit.
    event.respondWith(
      caches.match('./index.html', { ignoreVary: true }).then((hit) => hit || fetch(request))
    );
    return;
  }
  event.respondWith(
    // ignoreVary: static hosts answer with "Vary: Origin" / "Accept-Encoding", which would make the
    // precached copy miss for module scripts and leave a blank page when offline.
    caches.match(request, { ignoreVary: true }).then((hit) => hit || fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    }))
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // Relative base ensures the build works on GitHub Pages subpaths
  // (e.g. myfspal.github.io/DipLoFi/), custom domains, and local static servers.
  base: './',
  plugins: [contentSecurityPolicy(), offlineServiceWorker()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    // Nothing is inlined as data: URIs, so the CSP can keep font-src and img-src tight.
    assetsInlineLimit: 0,
  },
});
