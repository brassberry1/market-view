/* Dugar MarketView service worker.
 * App shell + libraries: cache-first (precached on install, versioned).
 * Everything cross-origin (prices, NAVs, news, relays, and since 2.9.0 accounts.google.com, *.googleapis.com):
 * not intercepted -> network only, never cached.
 * 2.10.0: jsPDF + AutoTable + the PDF font are precached so Downloads (PDF / ZIP) work offline.
 * 2.11.0: js/gsearch.js (global search) added; new bull app icons (same file names).
 * 2.12.3: rose-gold MarketView opening screen, Stock Analysis module and brand refresh.
 * 2.12.4: side menu scrolling and labels no longer clip on small screens; desktop width preserved.
 * 2.12.5: Stock Analysis handles unavailable historical P/E without failing chart display.
 * 2.12.6: mutual fund names wrap up to three lines without overlapping row values.
 * 2.12.7: six selectable navigation presets, detailed family PDFs, optional charts and Excel exports.
 * 2.13.0: Settings > Theme (fonts, patterns, card styles, Harbor), laptop sidebar, 8 navigation styles; js/themeopts.js + 7 fonts.
 * 2.13.1: six more fonts (Roboto, IBM Plex Sans, Plus Jakarta Sans, Source Sans 3, Hindi-capable Mukta and Noto Sans Devanagari); MF PDF folio summary order.
 * 2.13.2: independent dark menu colour, glass-style reminders and pending DP ID tracking.
 * 2.13.3: animated startup splash with staged logo reveal, ripples, orbit and market-line entrance.
 * 2.13.4: family candlestick pattern menu scans latest daily candles and explains bullish, bearish and neutral matches.
 * 2.13.5: separate fundamental analysis menu for company, valuation, performance, metrics, historical P/E and shareholding fields.
 * 2.13.6: clicked menu tiles receive a short zoom animation across drawer, grid, bottom and popup navigation.
 * 2.13.7: Stock Analysis is merged into Fundamental & Stock Analysis as a submenu.
 * 2.13.8: 5-second startup splash and direct exit with no confirmation or reopen prompt.
 * 2.13.9: removed the exit-screen fallback; web/PWA exit leaves without an Open-again screen.
 * 2.13.10: restores confirmation on every exit and adds light, dark and custom menu colours.
 * 2.13.11: extends the animated startup to 7 seconds, then presents the fingerprint / PIN unlock prompt.
 * 2.13.12: adds menu icon styling choices (current, theme-coloured or distinct colours).
 * 2.13.13: puts Stock Analysis, candlestick scans and all fundamental sections under one analysis menu.
 * 2.13.14: fixes startup theme initialization and avoids candlestick rerendering with no saved stocks.
 * 2.13.15: calculates MF SIP installment units from historical NAV for the entered amount and date.
 * 2.13.16: reuses portfolio summaries during each render and avoids redundant post-refresh renders.
 * 2.13.17: auto-accrues scheduled MF SIP installments, shows renewal FD rates in the renewal chain, and adds a navigation menu-colour toggle.
 * 2.14.3: after an update, open windows are reloaded once; cache misses revalidate with the server.
 * 2.14.4: bull & bear cover opening screen; img/cover-bull-bear.webp precached (the .jpg fallback is cached on first use).
 * 2.14.5: day change guards (previous NAV from mfapi history, Last session label) and matured FDs kept until marked redeemed.
 * 2.14.6: Sovereign Gold Bonds and bonds as their own asset classes (screens, forms, detection from demat holdings).
 * 2.14.7: statement import captures purchase date, identifiers and P&L; realised P&L report; responsive full-screen cover.
 * 2.14.8: detects UTF-16 text exports, recognises additional import headers, and restores the full desktop cover framing.
 * Bump VERSION whenever any shell file changes so clients pick up the new build. */
var VERSION = 'mv-web-v2.14.8';
var SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css', 'css/themes2.css', 'js/market.js',
  'js/config.js', 'js/mfcodes.js', 'js/core.js', 'js/vault.js', 'js/secure.js', 'js/account.js', 'js/gdrive.js', 'js/sectors.js', 'js/analytics.js', 'js/pdfdocs.js', 'js/net.js', 'js/livedata.js', 'js/charts.js', 'js/fdparse.js', 'js/fdocr.js', 'js/fdgroup.js', 'js/gsearch.js', 'js/stockanalysis.js', 'js/themeopts.js', 'js/app.js',
  'css/fonts/poppins-latin-400.woff2', 'css/fonts/poppins-latin-600.woff2', 'css/fonts/poppins-latin-700.woff2',
  'css/fonts/montserrat-latin-500.woff2', 'css/fonts/montserrat-latin-700.woff2', 'css/fonts/montserrat-latin-800.woff2',
  'css/fonts/inter-latin-var.woff2', 'css/fonts/nunito-latin-var.woff2', 'css/fonts/dmsans-latin-var.woff2', 'css/fonts/outfit-latin-var.woff2',
  'css/fonts/manrope-latin-var.woff2', 'css/fonts/lora-latin-var.woff2', 'css/fonts/jetbrainsmono-latin-var.woff2',
  'css/fonts/roboto-latin-var.woff2', 'css/fonts/ibmplexsans-latin-var.woff2', 'css/fonts/plusjakartasans-latin-var.woff2', 'css/fonts/sourcesans3-latin-var.woff2',
  'css/fonts/mukta-latin-400.woff2', 'css/fonts/mukta-latin-600.woff2', 'css/fonts/mukta-latin-700.woff2',
  'css/fonts/mukta-devanagari-400.woff2', 'css/fonts/mukta-devanagari-600.woff2', 'css/fonts/mukta-devanagari-700.woff2',
  'css/fonts/notosansdevanagari-latin-var.woff2', 'css/fonts/notosansdevanagari-devanagari-var.woff2',
  'lib/xlsx.full.min.js', 'lib/pdf.min.js', 'lib/pdf.worker.min.js',
  'lib/jspdf.umd.min.js', 'lib/jspdf.plugin.autotable.min.js', 'lib/pdf-fonts.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-192.png', 'icons/maskable-512.png',
  'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'img/market-hero.svg', 'img/cover-bull-bear.webp'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('mv-web-') === 0 && k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }).then(function () {
    // 2.14.3: open windows still run the old build; reload them once so the new version shows right away
    return self.clients.matchAll({ type: 'window' }).then(function (cs) {
      cs.forEach(function (c) { try { if (c.navigate) c.navigate(c.url); } catch (err) { } });
    });
  }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // APIs and relays: network only
  // (2.9.0: Google sign-in / Drive / Gmail hosts are cross-origin too, so they are never cached or intercepted)
  if (/version\.json$/.test(url.pathname)) return;   // update check: always network
  if (req.mode === 'navigate') {
    // app shell for navigations (works offline); falls back to network for unknown pages
    e.respondWith(caches.match('index.html', { cacheName: VERSION, ignoreSearch: true }).then(function (r) { return r || fetch(req); }));
    return;
  }
  e.respondWith(caches.match(req, { cacheName: VERSION, ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return fetch(req, { cache: 'no-cache' }).then(function (res) {
      if (res && res.ok && res.type === 'basic') { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
      return res;
    });
  }));
});

// "Update now" button: let a freshly installed worker take over immediately
self.addEventListener('message', function (e) { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
