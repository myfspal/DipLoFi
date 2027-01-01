import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { minifyGlslInModule } from './scripts/glsl-minify.mjs';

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

/**
 * Hosting options, all optional (the defaults suit GitHub Pages and any folder served with a trailing slash):
 *   DIPLOFI_BASE=/radio/     absolute folder the built files are served from
 *   DIPLOFI_PAGE=/radio      address of the page itself, when the host serves index.html WITHOUT a trailing slash
 *                            (the files still live under DIPLOFI_BASE). The service worker then needs the response
 *                            header "Service-Worker-Allowed: <DIPLOFI_PAGE>" on sw.js.
 *   DIPLOFI_NOINDEX=1        ask search engines not to list the page
 *   DIPLOFI_URL=https://example.org/radio   the page's public address: adds a canonical link and share-card tags
 *                            (og:/twitter:) with an absolute image URL. Without it only the title and description tags are added.
 *   DIPLOFI_ANALYTICS=site   the copy served on www.myfspal.com: anonymous usage events go to the host page's Google tag
 *                            (src/analytics.ts) and the landing footnote links the site's cookie settings and privacy policy.
 *                            Any other value, or none, builds the standalone app, which contains no analytics code at all.
 *   DIPLOFI_TEST=1           a private review copy: adds a panel that plays any encounter on demand (src/support/testPanel.ts).
 *                            Never set it for a public copy. Every other build leaves the panel's code out altogether.
 */
const BASE = process.env.DIPLOFI_BASE || './';
const PAGE = process.env.DIPLOFI_PAGE || '';
const NOINDEX = process.env.DIPLOFI_NOINDEX === '1';
const SITE_URL = process.env.DIPLOFI_URL || '';
const ANALYTICS = process.env.DIPLOFI_ANALYTICS === 'site';
const TEST = process.env.DIPLOFI_TEST === '1';

const esc = (s: string) => s.replace(/&(?!amp;)/g, '&amp;').replace(/"/g, '&quot;');

/** Share-card tags built from the page's own title and description, so the two never drift apart. */
function shareTags(html: string): string {
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || 'DipLoFi';
  const desc = (html.match(/name="description"\s+content="([^"]*)"/) || [])[1] || '';
  const tags = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="DipLoFi" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${esc(desc)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${esc(desc)}" />`,
  ];
  if (SITE_URL) {
    const page = new URL(SITE_URL);
    const image = new URL(BASE.startsWith('/') ? `${BASE}og-card.png` : 'og-card.png', page.href.endsWith('/') ? page : `${page.href}/`).href;
    tags.push(
      `<link rel="canonical" href="${page.href}" />`,
      `<meta property="og:url" content="${page.href}" />`,
      `<meta property="og:image" content="${image}" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
      `<meta property="og:image:alt" content="DipLoFi: a station list over a rain-lit night city" />`,
      `<meta name="twitter:image" content="${image}" />`,
    );
  }
  return tags.map((t) => `    ${t}\n`).join('');
}

function contentSecurityPolicy(): Plugin {
  return {
    name: 'diplofi-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const robots = NOINDEX ? '\n    <meta name="robots" content="noindex, nofollow, noarchive" />' : '';
      return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />${robots}`).replace('</head>', `${shareTags(html)}  </head>`);
    },
  };
}

/**
 * Emits sw.js with the exact list of built files. Install precaches the app shell: the page's own
 * script and styles, the Latin fonts, the icons and the default scene (the postcards). Each other
 * scene's chunk is cached the first time it is used, so a scene once visited works with the network
 * cable unplugged; a page that has been open a while asks the worker to fetch the rest quietly
 * (never in Audio only or with Save-Data on).
 */
function offlineServiceWorker(): Plugin {
  return {
    name: 'diplofi-offline',
    apply: 'build',
    generateBundle(_options, bundle) {
      // Sorted: the bundle's key order varies from build to build, and the cache name below is a hash of this list, so an
      // unsorted list gave every build of the same commit a new cache name (and returning listeners a full re-download).
      const files = Object.keys(bundle).filter((name) => {
        if (name.endsWith('.map')) return false;
        if (/\.woff2?$/.test(name)) return /-latin-(wght|opsz|full|standard)-normal/.test(name);
        return true;
      }).sort();
      // a scene's own chunk (loaded with import() on first use), except the default scene's. The station engines
      // that load on first use (v6, src/audio/stations/lazy.ts) are precached: music must play offline, even in Audio only.
      const lazy = (name: string): boolean => {
        const c = bundle[name];
        const id = c.type === 'chunk' ? c.facadeModuleId ?? '' : '';
        return c.type === 'chunk' && c.isDynamicEntry && !c.isEntry && !/glsl[\\/]postcards\.ts$/.test(id) && !/audio[\\/]stations[\\/]/.test(id);
      };
      const staticAssets = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
      const precache = [
        ...staticAssets.map((f) => `./${f}`),
        ...files.filter((f) => f !== 'index.html' && !lazy(f)).map((f) => `./${f}`),
      ];
      const later = files.filter(lazy).map((f) => `./${f}`);
      const hash = createHash('sha256').update(precache.join('|') + '|' + later.join('|'));
      const indexEntry = bundle['index.html'];
      if (indexEntry && indexEntry.type === 'asset') {
        hash.update(typeof indexEntry.source === 'string' ? indexEntry.source : Buffer.from(indexEntry.source));
      }
      for (const f of staticAssets) {
        try {
          hash.update(readFileSync(`public/${f}`));
        } catch {
          // ignore if missing
        }
      }
      const version = hash.digest('hex').slice(0, 12);
      const source = `/* Generated at build time. Everything the app needs is precached and served cache-first. */
const CACHE = 'diplofi-${version}';
const PRECACHE = ${JSON.stringify(precache)};
// The other scenes' chunks: cached on first use, or all at once when the page asks (see 'message').
const LATER = ${JSON.stringify(later)};

// The page itself is cached under the worker's scope, which is the page's own address wherever the app is hosted
// (a folder with a trailing slash, or a single address without one).
const PAGE = self.registration.scope;

// v5 WO-0.1: a new release installs and then waits. It takes over when the page asks (on opening, before anything
// plays, or "restart now" while paused) or once every DipLoFi tab is closed; never in the middle of a session.
// The very first install has nothing to wait for and takes over at once.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([PAGE, ...PRECACHE])));
});

// The page has been open a while (not in Audio only, not on Save-Data): fetch the scenes not yet
// cached, one at a time, so every scene works offline from the next visit on.
self.addEventListener('message', (event) => {
  if (event.data === 'diplofi:skip-waiting') {
    self.skipWaiting();
    return;
  }
  if (event.data !== 'diplofi:prefetch') return;
  event.waitUntil(caches.open(CACHE).then(async (cache) => {
    for (const f of LATER) {
      const url = new URL(f, self.location.href).href;
      try {
        if (await cache.match(url, { ignoreVary: true })) continue;
        const response = await fetch(url);
        if (response.ok) await cache.put(url, response);
      } catch {
        return; // offline again: the rest wait for their first use
      }
    }
  }));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('diplofi-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The app's own files live next to this worker. Anything else the page asks for (on a host site: its analytics loader,
// cookie script or /api/ answers) goes straight to the network and is never stored here.
const FILES = new URL('./', self.location.href).href;
const ownFile = (url) => url.href.startsWith(FILES) || url.origin + url.pathname === PAGE;

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Network-first with a short timeout so online visitors always get new deploys immediately,
    // while offline or packet-dropping embassy links fall back cleanly to the cached page.
    // The cached page is never overwritten from here: it was stored at install together with the
    // exact files it loads, and a newer page saved next to older files would be blank offline.
    // (Any address under the scope is a "navigate" too, e.g. the icon opened in a tab.)
    event.respondWith(
      new Promise((resolve) => {
        let settled = false;
        const finish = (res) => { if (!settled) { settled = true; resolve(res); } };
        const fallback = () => caches.match(PAGE, { ignoreVary: true, ignoreSearch: true });
        const timer = setTimeout(() => { fallback().then((hit) => { if (hit) finish(hit); }); }, 2500);
        fetch(request, { cache: 'no-cache' })
          .then((response) => {
            clearTimeout(timer);
            // A server error (or a captive portal's 5xx) should not replace a page we already hold.
            if (response.status >= 500) return fallback().then((hit) => finish(hit || response));
            finish(response);
          })
          .catch(() => {
            clearTimeout(timer);
            fallback().then((hit) => finish(hit || new Response('Offline', { status: 503 })));
          });
      })
    );
    return;
  }
  if (!ownFile(url)) return;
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

/** Shader comments and indentation out of the bundle (scripts/glsl-minify.mjs). Build only. */
function smallerShaders(): Plugin {
  return {
    name: 'diplofi-glsl-minify',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      // Only the files that hold shaders: everything under glsl/, and the Rain Corridor lens (its own shaders).
      // Other visual files have template strings of plain text and markup, which must reach the bundle as written.
      if (!/[\\/]src[\\/]visuals[\\/](?:glsl[\\/].*|rainCorridorLens)\.ts$/.test(id.split('?')[0])) return null;
      return { code: minifyGlslInModule(code), map: null };
    },
  };
}

/** When the page has its own address (DIPLOFI_PAGE), the installed app must start there, not at the files folder. */
function manifestStartUrl(): Plugin {
  let outDir = 'dist';
  return {
    name: 'diplofi-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      if (!PAGE) return;
      const file = `${outDir}/manifest.webmanifest`;
      const manifest = JSON.parse(readFileSync(file, 'utf8'));
      manifest.start_url = PAGE;
      manifest.scope = PAGE;
      writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
    },
  };
}

/** v5 WO-0.1: the version the help footer shows and bug reports carry: package.json's, the commit and the build date. */
const APP_VERSION: string = JSON.parse(readFileSync('package.json', 'utf8')).version;
function gitSha(): string {
  const env = process.env.DIPLOFI_SHA || process.env.GITHUB_SHA;
  if (env) return env.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'unknown';
  } catch {
    return 'unknown'; // built from a copy without git history
  }
}
const GIT_SHA = gitSha();
const BUILD_DATE = new Date().toISOString().slice(0, 10);

export default defineConfig({
  // Relative base ensures the build works on GitHub Pages subpaths
  // (e.g. myfspal.github.io/DipLoFi/), custom domains, and local static servers.
  base: BASE,
  define: {
    __DIPLOFI_PAGE__: JSON.stringify(PAGE),
    __DIPLOFI_ANALYTICS__: JSON.stringify(ANALYTICS),
    __DIPLOFI_TEST__: JSON.stringify(TEST),
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __GIT_SHA__: JSON.stringify(GIT_SHA),
    __BUILD_DATE__: JSON.stringify(BUILD_DATE),
  },
  plugins: [smallerShaders(), contentSecurityPolicy(), offlineServiceWorker(), manifestStartUrl()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    // Nothing is inlined as data: URIs, so the CSP can keep font-src and img-src tight.
    assetsInlineLimit: 0,
  },
});
