/* Dugar Portfolio 2.13.0 - Live market + extra search engines.
 * window.Market:
 *   init(DP)            mounts the live bar under the top bar and starts the polling loop
 *   renderTab(el)       the "Live market" screen (indices, global, watchlist, my movers)
 *   search(engine, q)   engines for the search sheet: live (Yahoo Finance), mf (mfapi.in), news (Google News), web (shortcuts)
 *   openQuote(sym, nm)  quote sheet with a live price, intraday chart, watchlist star and links to other sites
 *   paint()             writes the latest ticks into every [data-lq="SYMBOL"] element on screen
 * DP is the small bridge that app.js exposes (window.DP): network, sheets, toast, held symbols and applyQuotes().
 * Prices come from Yahoo Finance through the same network layer as the rest of the app (net.js), so a relay or a
 * custom proxy set in API keys is used automatically. Live bar / interval / watchlist live in localStorage (fp_live_v1).
 */
(() => {
  'use strict';
  const C = window.Core;
  const KEY = 'fp_live_v1';
  const INDEX = [['^NSEI', 'NIFTY 50'], ['^BSESN', 'SENSEX'], ['^NSEBANK', 'BANK NIFTY'], ['^CNXIT', 'NIFTY IT'], ['NIFTY_MIDCAP_100.NS', 'MIDCAP 100'], ['^INDIAVIX', 'INDIA VIX']];
  const GLOBAL = [['USDINR=X', 'USD / INR'], ['GC=F', 'Gold (USD)'], ['SI=F', 'Silver (USD)'], ['CL=F', 'Crude oil'], ['^GSPC', 'S&P 500'], ['^IXIC', 'Nasdaq'], ['^N225', 'Nikkei 225'], ['BTC-USD', 'Bitcoin']];
  const BAR = ['^NSEI', '^BSESN', '^NSEBANK', '^INDIAVIX', 'USDINR=X', 'GC=F', 'CL=F'];
  const NAMES = {};
  INDEX.concat(GLOBAL).forEach(x => { NAMES[x[0]] = x[1]; });
  const EVERY = [['auto', 'Auto'], ['10', '10 s'], ['30', '30 s'], ['60', '1 min'], ['300', '5 min']];
  const ENGINES = [['all', 'Everything', '🔍'], ['live', 'Live stocks', '📈'], ['mf', 'Mutual funds', '🧺'], ['news', 'News', '📰'], ['web', 'Web', '🌐']];
  const Q = {}; // symbol -> { price, prev, pct, series, time, dir, at, name, ... }
  let DP = null;
  let cfg = loadCfg();
  let timer = null;
  let busy = false;
  let fails = 0;
  let lastOk = 0;
  let lastErr = '';
  let rot = 0; // rotating batch of held stocks
  const pinned = {}; // symbols a sheet / search result needs right now -> expiry ms

  function loadCfg() {
    let c = {};
    try { c = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { c = {}; }
    return { bar: c.bar !== false, every: c.every || 'auto', paused: !!c.paused, watch: Array.isArray(c.watch) ? c.watch.slice(0, 40) : [], held: c.held !== false };
  }
  function saveCfg() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { } }
  const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
  const isNum = n => typeof n === 'number' && isFinite(n);

  // ---------------- number formats ----------------
  function fmt(n, sym) {
    if (!isNum(n)) return '—';
    const big = Math.abs(n) >= 1000;
    const d = 2;
    return n.toLocaleString('en-IN', { minimumFractionDigits: big ? 2 : d, maximumFractionDigits: 2 });
  }
  function fmtPct(p) { return isNum(p) ? `${p > 0 ? '+' : ''}${p.toFixed(2)}%` : '—'; }
  function fmtChg(a) { return isNum(a) ? `${a > 0 ? '+' : ''}${a.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''; }
  function nameOf(sym) { return NAMES[sym] || (Q[sym] && Q[sym].name) || String(sym).replace(/\.(NS|BO)$/, ''); }
  function istTime(ms) { const d = new Date((ms || Date.now()) + 5.5 * 3600000); const p = n => (n < 10 ? '0' : '') + n; return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`; }

  // ---------------- fetching ----------------
  function parseBatch(text) {
    const j = typeof text === 'string' ? JSON.parse(text) : text;
    const out = {};
    if (j && j.spark && j.spark.result) {
      j.spark.result.forEach(r => {
        const c = r.response && r.response[0]; if (!c) return;
        try { out[r.symbol] = C.parseYahooChart({ chart: { result: [c] } }); } catch (e) { }
      });
      return out;
    }
    return C.parseYahooSpark(j);
  }
  function fetchBatch(syms) {
    const qs = `symbols=${syms.map(encodeURIComponent).join(',')}&range=1d&interval=5m`;
    return DP.yahoo(`/v7/finance/spark?${qs}`).then(parseBatch).catch(() => DP.yahoo(`/v8/finance/spark?${qs}`).then(parseBatch));
  }
  function fetchChart(sym) {
    return DP.yahoo(`/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=5m`).then(t => C.parseYahooChart(t));
  }
  function store(m) {
    const at = Date.now();
    Object.keys(m).forEach(s => {
      const q = m[s]; if (!q || !isNum(q.price)) return;
      const o = Q[s];
      const prev = isNum(q.prevClose) && q.prevClose > 0 ? q.prevClose : (o ? o.prev : NaN);
      const n = { price: q.price, prev, chg: isNum(prev) ? q.price - prev : NaN, pct: isNum(prev) ? (q.price - prev) / prev * 100 : NaN, series: (q.series && q.series.length > 1) ? q.series.map(p => p[1]) : (o ? o.series : []), time: q.time, name: q.name || (o && o.name), hi: q.dayHigh, lo: q.dayLow, vol: q.volume, h52: q.high52, l52: q.low52, cur: q.currency, exch: q.exchange, at, dir: o ? o.dir : 0, fl: o ? o.fl : 0 };
      if (o && isNum(o.price) && n.price !== o.price) { n.dir = n.price > o.price ? 1 : -1; n.fl = at; }
      Q[s] = n;
    });
  }
  function coreSyms() {
    const set = {};
    BAR.concat(INDEX.map(x => x[0]), GLOBAL.map(x => x[0]), cfg.watch).forEach(s => { set[s] = 1; });
    const now = Date.now();
    Object.keys(pinned).forEach(s => { if (pinned[s] > now) set[s] = 1; else delete pinned[s]; });
    return Object.keys(set);
  }
  function pin(syms, ms) { const t = Date.now() + (ms || 120000); syms.forEach(s => { pinned[s] = t; }); }
  function heldBatch() {
    if (!cfg.held || !DP.heldSymbols) return [];
    const all = DP.heldSymbols();
    if (!all.length) return [];
    const start = (rot * 20) % all.length;
    rot++;
    return all.slice(start, start + 20);
  }
  function tick(force) {
    if (busy || !DP) return Promise.resolve();
    if (!force && (document.hidden || cfg.paused)) return Promise.resolve();
    busy = true; setStatus();
    const core = coreSyms();
    const jobs = [];
    for (let i = 0; i < core.length; i += 20) jobs.push({ syms: core.slice(i, i + 20), held: false });
    const held = heldBatch();
    if (held.length) jobs.push({ syms: held, held: true });
    let ok = 0;
    // one request at a time: keeps the free relay's per-minute budget for the rest of the app
    return jobs.reduce((p, job) => p.then(() => fetchBatch(job.syms).then(m => {
      store(m); ok++;
      if (job.held && DP.applyQuotes) DP.applyQuotes(m, job.syms);
    }, e => { lastErr = e && e.message || 'Network error'; })), Promise.resolve()).then(() => {
      busy = false;
      if (ok) { fails = 0; lastOk = Date.now(); lastErr = ''; } else fails++;
      paint(); setStatus(); schedule();
    });
  }
  function delay() {
    if (cfg.paused) return 0;
    let ms;
    if (cfg.every === 'auto') ms = (C.isMarketOpen() ? 20 : 300) * 1000; else ms = (+cfg.every || 30) * 1000;
    if (fails) ms = Math.min(300000, ms * Math.pow(2, Math.min(fails, 4)));
    return ms;
  }
  function schedule() {
    clearTimeout(timer); timer = null;
    const d = delay(); if (!d) return;
    timer = setTimeout(() => { tick(); }, d);
  }

  // ---------------- painting (no re-render: only text / classes change, so scroll and taps survive) ----------------
  function sparkPath(vals, w, h) {
    if (!vals || vals.length < 2) return '';
    const n = vals.length, step = Math.max(1, Math.floor(n / 60));
    const v = vals.filter((x, i) => i % step === 0 || i === n - 1);
    let lo = Infinity, hi = -Infinity;
    v.forEach(x => { if (x < lo) lo = x; if (x > hi) hi = x; });
    const r = hi - lo || 1;
    return v.map((x, i) => `${i ? 'L' : 'M'}${(i / (v.length - 1) * w).toFixed(1)} ${(h - 2 - (x - lo) / r * (h - 4)).toFixed(1)}`).join('');
  }
  function paintEl(el) {
    const s = el.getAttribute('data-lq'); const q = Q[s];
    if (!q) return;
    const up = q.pct > 0, dn = q.pct < 0;
    const vix = s === '^INDIAVIX';
    const good = vix ? dn : up, bad = vix ? up : dn;
    el.classList.toggle('lq-up', good); el.classList.toggle('lq-dn', bad);
    const p = $('.lq-p', el); if (p) p.textContent = fmt(q.price, s);
    const c = $('.lq-c', el); if (c) c.textContent = `${fmtPct(q.pct)}`;
    const a = $('.lq-a', el); if (a) a.textContent = fmtChg(q.chg);
    const sp = $('.lq-sp path', el); if (sp) sp.setAttribute('d', sparkPath(q.series, 100, 28));
    const t = $('.lq-t', el); if (t) t.textContent = istTime(q.time);
    if (q.fl && Date.now() - q.fl < 1200 && el.getAttribute('data-fl') !== String(q.fl)) {
      el.setAttribute('data-fl', String(q.fl));
      el.classList.remove('fl-up', 'fl-dn'); void el.offsetWidth;
      el.classList.add(q.dir > 0 ? 'fl-up' : 'fl-dn');
    }
  }
  function paint() { $$('[data-lq]').forEach(paintEl); movers(); }

  // ---------------- status ----------------
  function stateInfo() {
    if (cfg.paused) return ['paused', '⏸ Paused'];
    if (busy && !lastOk) return ['wait', 'Connecting…'];
    if (fails >= 2 && Date.now() - lastOk > 120000) return ['err', '⚠ Reconnecting'];
    return C.isMarketOpen() ? ['live', '● LIVE'] : ['closed', '○ Market closed'];
  }
  function setStatus() {
    const st = stateInfo();
    $$('.lq-status').forEach(el => {
      el.textContent = st[1];
      ['st-live', 'st-closed', 'st-wait', 'st-paused', 'st-err'].forEach(c => { el.classList.remove(c); });
      el.classList.add('lq-status', `st-${st[0]}`); el.classList.toggle('busy', busy);
    });
    $$('.lq-updated').forEach(el => { el.textContent = lastOk ? `Updated ${istTime(lastOk)} IST` : (lastErr ? lastErr : 'Waiting for first update'); });
    const bar = $('#liveBar'); if (bar) { bar.setAttribute('data-st', st[0]); }
  }

  // ---------------- live bar ----------------
  function chipHtml(s) {
    return `<button type="button" class="lb-chip" data-lq="${esc(s)}" data-open="${esc(s)}" aria-label="${esc(nameOf(s))}"><span class="lb-n">${esc(nameOf(s))}</span><span class="lb-p lq-p">—</span><span class="lb-c lq-c"></span></button>`;
  }
  function mountBar() {
    let bar = $('#liveBar');
    if (!cfg.bar) { if (bar) bar.remove(); document.body.classList.remove('has-livebar'); return; }
    if (!bar) {
      const top = $('.topbar'); if (!top || !top.parentNode) return;
      bar = document.createElement('div'); bar.id = 'liveBar'; bar.className = 'livebar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Live market ticker');
      top.parentNode.insertBefore(bar, top.nextSibling);
    }
    const items = BAR.slice(0, 4).concat(cfg.watch.slice(0, 4), BAR.slice(4));
    bar.innerHTML = `<button type="button" class="lb-live lq-status" aria-label="Open live market">…</button><div class="lb-track">${items.map(chipHtml).join('')}</div>`;
    document.body.classList.add('has-livebar');
    $('.lb-live', bar).onclick = () => { DP.setTab('market'); };
    $$('.lb-chip', bar).forEach(b => { b.onclick = () => { openQuote(b.getAttribute('data-open')); }; });
    paint(); setStatus();
  }

  // ---------------- Market tab ----------------
  function rowHtml(s, opts = {}) {
    return `<div class="lq-row"><button type="button" class="lq" data-lq="${esc(s)}" data-open="${esc(s)}"><span class="lq-nm"><b>${esc(opts.name || nameOf(s))}</b><small class="lq-t"></small></span><svg class="lq-sp" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><path d="" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg><span class="lq-px"><b class="lq-p">—</b><small><span class="lq-a"></span> <span class="lq-c"></span></small></span></button>${opts.remove ? `<button type="button" class="lq-x" data-rm="${esc(s)}" aria-label="Remove ${esc(nameOf(s))} from watchlist">✕</button>` : ''}</div>`;
  }
  function tileHtml(s) {
    return `<button type="button" class="lq-tile" data-lq="${esc(s)}" data-open="${esc(s)}"><small>${esc(nameOf(s))}</small><b class="lq-p">—</b><span class="lq-c"></span><svg class="lq-sp" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><path d="" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg></button>`;
  }
  function movers() {
    const box = $('#lqMovers'); if (!box || !DP || !DP.heldQuotes) return;
    const list = DP.heldQuotes().filter(x => isNum(x.pct));
    if (!list.length) { box.innerHTML = '<p class="hint">Add stocks to a folder and they show up here, updating live while the market is open.</p>'; return; }
    list.sort((a, b) => b.pct - a.pct);
    const top = list.filter(x => x.pct > 0).slice(0, 5), low = list.slice().reverse().filter(x => x.pct < 0).slice(0, 5);
    const row = x => `<button type="button" class="lq-mv" data-held="${esc(x.sym)}"><span><b>${esc(x.name)}</b><small>₹${esc(fmt(x.price))}</small></span><span class="${x.pct >= 0 ? 'gain' : 'loss'}">${fmtPct(x.pct)}</span></button>`;
    const sig = top.concat(low).map(x => x.sym + x.price).join('|');
    if (box.getAttribute('data-sig') === sig) return;
    box.setAttribute('data-sig', sig);
    box.innerHTML = `<div class="lq-mvcols"><div><div class="gs-h">Gainers</div>${top.map(row).join('') || '<small class="muted">None</small>'}</div><div><div class="gs-h">Losers</div>${low.map(row).join('') || '<small class="muted">None</small>'}</div></div>`;
    $$('[data-held]', box).forEach(b => { b.onclick = () => { DP.openHolding(b.getAttribute('data-held')); }; });
  }
  function bindRows(root) {
    $$('[data-open]', root).forEach(b => { b.onclick = () => { openQuote(b.getAttribute('data-open')); }; });
    $$('[data-rm]', root).forEach(b => { b.onclick = () => { unwatch(b.getAttribute('data-rm')); renderTab($('#main')); }; });
  }
  function renderTab(el) {
    const wl = cfg.watch;
    let x = '<div class="live-page">';
    x += `<div class="card lq-head"><div class="row between"><div><span class="lq-status st-wait">…</span><div class="lq-updated hint" style="margin:4px 0 0"></div></div><div class="row" style="gap:6px"><button type="button" class="btn sm ghost" id="lqNow">↻ Now</button><button type="button" class="btn sm ${cfg.paused ? '' : 'ghost'}" id="lqPause">${cfg.paused ? '▶ Resume' : '⏸ Pause'}</button></div></div>`;
    x += `<div class="seg lq-every" id="lqEvery" role="group" aria-label="Update interval">${EVERY.map(e => `<button type="button" data-ev="${e[0]}" class="${cfg.every === e[0] ? 'on' : ''}">${e[1]}</button>`).join('')}</div>`;
    x += `<p class="hint" style="margin:8px 0 0">Auto = every 20 s while NSE is open, every 5 min otherwise. Updates pause when the app is in the background. A faster interval needs your own proxy (Menu › API keys); the free relay may slow down.</p></div>`;
    x += `<button type="button" class="lq-search" id="lqSearch"><span>🔎</span><span class="grow">Search stocks, funds, news, other sites…</span><kbd>Ctrl K</kbd></button>`;
    x += `<div class="card"><h3>Indian indices</h3><div class="lq-tiles">${INDEX.map(i => tileHtml(i[0])).join('')}</div></div>`;
    x += `<div class="card"><div class="row between"><h3 style="margin:0">⭐ Watchlist</h3><button type="button" class="btn sm ghost" id="lqAdd">＋ Add</button></div><div id="lqWl" class="mt">${wl.length ? wl.map(s => rowHtml(s, { remove: true })).join('') : '<p class="hint">Star any stock, index or fund price to keep it here. Tap ＋ Add to search NSE / BSE / world markets.</p>'}</div></div>`;
    x += `<div class="card"><h3>📊 My stocks · today</h3><div id="lqMovers"></div></div>`;
    x += `<div class="card"><h3>🌍 World &amp; commodities</h3><div class="lq-tiles">${GLOBAL.map(i => tileHtml(i[0])).join('')}</div></div>`;
    x += `<div class="card"><div class="row between toggle-row"><div><b>Live bar under the top bar</b><div class="hint">Nifty, Sensex, Bank Nifty, VIX, USD/INR, gold, crude and your watchlist on every screen.</div></div><label class="switch"><input type="checkbox" id="lqBar" ${cfg.bar ? 'checked' : ''}><span></span></label></div>`;
    x += `<div class="row between toggle-row" style="margin-top:10px"><div><b>Keep my holdings live</b><div class="hint">Refreshes prices of your stocks in rotating batches of 20 and updates Home, Stocks and Holdings.</div></div><label class="switch"><input type="checkbox" id="lqHeld" ${cfg.held ? 'checked' : ''}><span></span></label></div></div>`;
    x += '<p class="hint" style="text-align:center">Quotes: Yahoo Finance, usually 0–15 min delayed on NSE / BSE. For information only, not investment advice.</p></div>';
    el.innerHTML = x;
    bindRows(el);
    $('#lqNow', el).onclick = () => { tick(true); };
    $('#lqPause', el).onclick = () => { cfg.paused = !cfg.paused; saveCfg(); if (cfg.paused) { clearTimeout(timer); } else tick(true); renderTab(el); };
    $$('#lqEvery [data-ev]', el).forEach(b => { b.onclick = () => { cfg.every = b.getAttribute('data-ev'); saveCfg(); fails = 0; schedule(); renderTab(el); }; });
    $('#lqSearch', el).onclick = () => { DP.openSearch('', 'live'); };
    $('#lqAdd', el).onclick = () => { DP.openSearch('', 'live'); };
    $('#lqBar', el).onchange = function () { cfg.bar = this.checked; saveCfg(); mountBar(); };
    $('#lqHeld', el).onchange = function () { cfg.held = this.checked; saveCfg(); };
    paint(); setStatus();
    if (!cfg.paused && Date.now() - lastOk > 5000) tick(true);
  }

  // ---------------- watchlist ----------------
  function watched(s) { return cfg.watch.indexOf(s) >= 0; }
  function watch(s) { if (!watched(s)) { cfg.watch.unshift(s); cfg.watch = cfg.watch.slice(0, 40); saveCfg(); mountBar(); } }
  function unwatch(s) { cfg.watch = cfg.watch.filter(x => x !== s); saveCfg(); mountBar(); }

  // ---------------- links to other sites ----------------
  function plain(sym) { return String(sym).replace(/\.(NS|BO)$/, '').replace(/^\^/, ''); }
  function links(sym, name, q) {
    const nse = /\.NS$/.test(sym), bse = /\.BO$/.test(sym);
    const base = plain(sym);
    const term = encodeURIComponent(q || name || base);
    const out = [];
    if (nse || bse) {
      out.push(['Screener', `https://www.screener.in/company/${encodeURIComponent(base)}/`]);
      out.push(['TradingView', `https://in.tradingview.com/symbols/${nse ? 'NSE' : 'BSE'}-${encodeURIComponent(base)}/`]);
      out.push(['Google Finance', `https://www.google.com/finance/quote/${encodeURIComponent(base)}:${nse ? 'NSE' : 'BOM'}`]);
      if (nse) out.push(['NSE India', `https://www.nseindia.com/get-quotes/equity?symbol=${encodeURIComponent(base)}`]);
      out.push(['Moneycontrol', `https://www.google.com/search?q=${term}+site%3Amoneycontrol.com`]);
      out.push(['Trendlyne', `https://www.google.com/search?q=${term}+site%3Atrendlyne.com`]);
    }
    out.push(['Yahoo Finance', `https://finance.yahoo.com/quote/${encodeURIComponent(sym)}`]);
    out.push(['Google News', `https://news.google.com/search?q=${term}&hl=en-IN&gl=IN&ceid=IN%3Aen`]);
    return out;
  }
  const WEB = [
    ['Google', '🔍', q => `https://www.google.com/search?q=${q}`],
    ['Google Finance', '💹', q => `https://www.google.com/finance/?q=${q}`],
    ['Screener.in', '📋', q => `https://www.google.com/search?q=${q}+site%3Ascreener.in`],
    ['Moneycontrol', '📰', q => `https://www.google.com/search?q=${q}+site%3Amoneycontrol.com`],
    ['Economic Times', '🗞️', q => `https://www.google.com/search?q=${q}+site%3Aeconomictimes.indiatimes.com`],
    ['TradingView', '📈', q => `https://www.google.com/search?q=${q}+site%3Atradingview.com`],
    ['NSE India', '🏛️', q => `https://www.google.com/search?q=${q}+site%3Anseindia.com`],
    ['BSE India', '🏛️', q => `https://www.google.com/search?q=${q}+site%3Absindia.com`],
    ['Trendlyne', '📊', q => `https://www.google.com/search?q=${q}+site%3Atrendlyne.com`],
    ['Yahoo Finance', '🟣', q => `https://finance.yahoo.com/lookup?s=${q}`],
    ['Google News', '📡', q => `https://news.google.com/search?q=${q}&hl=en-IN&gl=IN&ceid=IN%3Aen`],
    ['DuckDuckGo', '🦆', q => `https://duckduckgo.com/?q=${q}`],
    ['Bing', '🅱️', q => `https://www.bing.com/search?q=${q}`]
  ];
  function openUrl(u) { try { window.open(u, '_blank', 'noopener,noreferrer'); } catch (e) { location.href = u; } }

  // ---------------- search engines ----------------
  function searchLive(q) {
    return DP.yahoo(`/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0&lang=en-IN&region=IN`).then(t => {
      const rows = C.parseYahooSearch(t);
      rows.sort((a, b) => (/\.(NS|BO)$/.test(b.yahoo) ? 1 : 0) - (/\.(NS|BO)$/.test(a.yahoo) ? 1 : 0) || (/\.NS$/.test(b.yahoo) ? 1 : 0) - (/\.NS$/.test(a.yahoo) ? 1 : 0));
      const items = rows.slice(0, 12).map(r => ({ icon: r.type === 'INDEX' ? '📊' : (r.type === 'MUTUALFUND' ? '🧺' : '📈'), label: r.name, sub: `${r.yahoo} · ${r.exchange || ''}`.trim(), tag: r.type === 'EQUITY' ? 'Stock' : r.type, sym: r.yahoo, act: () => openQuote(r.yahoo, r.name) }));
      // names for the live bar / rows
      rows.forEach(r => { if (!NAMES[r.yahoo]) NAMES[r.yahoo] = r.name.length > 22 ? (r.symbol || r.name) : r.name; });
      const syms = items.slice(0, 8).map(i => i.sym);
      if (syms.length) { pin(syms, 90000); fetchBatch(syms).then(m => { store(m); paint(); }).catch(() => { }); }
      return { items, note: items.length ? 'Live prices from Yahoo Finance · tap a result for the chart, watchlist star and links.' : '' };
    });
  }
  function searchMf(q) {
    return DP.get(`https://api.mfapi.in/mf/search?q=${encodeURIComponent(q)}`).then(t => {
      const j = JSON.parse(t);
      const items = (Array.isArray(j) ? j : []).slice(0, 30).map(r => ({ icon: '🧺', label: r.schemeName, sub: `Scheme code ${r.schemeCode}`, tag: 'Fund', act: () => openMf(r.schemeCode, r.schemeName) }));
      return { items, note: items.length ? 'Fund list from mfapi.in (AMFI data). Tap one for today’s NAV.' : '' };
    });
  }
  function searchNews(q) {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} share OR stock OR market`).replace(/%20/g, '+')}&hl=en-IN&gl=IN&ceid=IN:en`;
    return DP.get(url).then(t => {
      const s = String(t).trim();
      const list = s[0] === '{' ? C.parseNewsJson(s) : C.parseRss(s);
      list.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      const items = list.slice(0, 20).map(n => ({ icon: '📰', label: n.title, sub: `${n.source || 'News'}${n.ts ? ` · ${ago(n.ts)}` : ''}`, tag: 'News', act: () => openUrl(n.link) }));
      return { items, note: items.length ? 'Latest headlines from Google News (opens the publisher’s site).' : '' };
    });
  }
  function ago(ts) { const m = Math.round((Date.now() - ts) / 60000); if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`; if (m < 1440) return `${Math.round(m / 60)} h ago`; return `${Math.round(m / 1440)} d ago`; }
  function searchWeb(q) {
    const t = encodeURIComponent(q);
    return Promise.resolve({ items: WEB.map(w => ({ icon: w[1], label: `${w[0]}`, sub: `Search “${q}” on ${w[0]}`, tag: 'Open', act: () => openUrl(w[2](t)) })), note: 'Opens in a new tab. Sites without a public search link are searched through Google (site: filter).' });
  }
  function search(engine, q) {
    q = String(q || '').trim();
    if (!q) return Promise.resolve({ items: [], note: '' });
    if (engine === 'live') return searchLive(q);
    if (engine === 'mf') return searchMf(q);
    if (engine === 'news') return searchNews(q);
    return searchWeb(q);
  }

  // ---------------- mutual fund NAV sheet ----------------
  function openMf(code, name) {
    DP.openSheet(name || 'Mutual fund', body => {
      body.innerHTML = '<div class="card"><div class="muted">Loading NAV…</div></div>';
      DP.get(`https://api.mfapi.in/mf/${encodeURIComponent(code)}`).then(t => {
        const j = JSON.parse(t); const d = j.data || [];
        if (!d.length) throw new Error('No NAV');
        const nav = parseFloat(d[0].nav); const prev = d[1] ? parseFloat(d[1].nav) : NaN;
        const back = n => { const i = Math.min(d.length - 1, n); return parseFloat(d[i].nav); };
        const ret = (n, label) => { if (d.length <= n) return ''; const p = (nav / back(n) - 1) * 100; return `<div><small>${label}</small><b class="${p >= 0 ? 'gain' : 'loss'}">${fmtPct(p)}</b></div>`; };
        const m = j.meta || {};
        body.innerHTML = `<div class="card"><div class="lq-big"><span class="muted">NAV · ${esc(d[0].date)}</span><b>₹${esc(fmt(nav))}</b>${isNum(prev) ? `<span class="${nav >= prev ? 'gain' : 'loss'}">${fmtPct((nav / prev - 1) * 100)} vs previous day</span>` : ''}</div><div class="lq-stats">${ret(7, '1 week')}${ret(30, '1 month')}${ret(91, '3 months')}${ret(182, '6 months')}${ret(365, '1 year')}</div><p class="hint">${esc(m.fund_house || '')}${m.scheme_category ? ` · ${esc(m.scheme_category)}` : ''}${m.scheme_type ? ` · ${esc(m.scheme_type)}` : ''}</p></div><div class="card"><h3>Open on another site</h3><div class="lq-links">${[['Google', `https://www.google.com/search?q=${encodeURIComponent(name || code)}+NAV`], ['Value Research', `https://www.google.com/search?q=${encodeURIComponent(name || code)}+site%3Avalueresearchonline.com`], ['Moneycontrol', `https://www.google.com/search?q=${encodeURIComponent(name || code)}+site%3Amoneycontrol.com`], ['AMFI', 'https://www.amfiindia.com/net-asset-value/nav-history']].map(l => `<a class="chip" target="_blank" rel="noopener noreferrer" href="${esc(l[1])}">${esc(l[0])} ↗</a>`).join('')}</div></div>`;
      }).catch(e => { body.innerHTML = `<div class="card"><div class="loss">Could not load NAV: ${esc(e.message)}</div></div>`; });
    }, '', { size: 'wide' });
  }

  // ---------------- quote sheet ----------------
  function bigChart(series, up) {
    if (!series || series.length < 2) return '<div class="muted small" style="padding:20px 0;text-align:center">No intraday chart yet</div>';
    const w = 320, h = 120;
    const d = sparkPath(series, w, h);
    return `<svg class="lq-chart ${up ? 'up' : 'dn'}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Intraday chart"><path d="${d} L${w} ${h} L0 ${h} Z" class="area"/><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
  }
  function openQuote(sym, name) {
    if (!sym) return;
    pin([sym], 600000);
    DP.openSheet(name || nameOf(sym), (body, entry) => {
      const held = DP.isHeld ? DP.isHeld(sym) : false;
      function draw() {
        const q = Q[sym] || {};
        const up = q.pct >= 0;
        const st = (k, v) => (v === undefined || v === null || !isFinite(v) ? '' : `<div><small>${k}</small><b>${esc(fmt(v, sym))}</b></div>`);
        body.innerHTML = `<div class="card"><div class="row between"><div><b class="lq-sym">${esc(sym)}</b><div class="muted small">${esc(q.exch || '')} ${esc(q.cur || '')}</div></div><button type="button" class="btn sm ${watched(sym) ? '' : 'ghost'}" id="qStar" aria-pressed="${watched(sym)}">${watched(sym) ? '★ In watchlist' : '☆ Watch'}</button></div>
          <div class="lq-big" data-lq="${esc(sym)}"><b class="lq-p">${esc(fmt(q.price, sym))}</b><span class="lq-a">${esc(fmtChg(q.chg))}</span> <span class="lq-c">${esc(fmtPct(q.pct))}</span><small class="lq-t muted">${q.time ? esc(istTime(q.time)) : ''}</small></div>
          <div id="qChart">${bigChart(q.series, up)}</div>
          <div class="lq-stats">${st('Prev close', q.prev)}${st('Day high', q.hi)}${st('Day low', q.lo)}${st('52-wk high', q.h52)}${st('52-wk low', q.l52)}${q.vol ? `<div><small>Volume</small><b>${esc(q.vol.toLocaleString('en-IN'))}</b></div>` : ''}</div>
          <p class="hint">Updates by itself while this sheet is open (${C.isMarketOpen() ? 'market is open' : 'market closed: last close shown'}).</p></div>
          ${held ? '<button type="button" class="btn" id="qHeld" style="width:100%;margin-bottom:12px">📂 Open my holding</button>' : ''}
          <div class="card"><h3>Open on another site</h3><div class="lq-links">${links(sym, name || q.name).map(l => `<a class="chip" target="_blank" rel="noopener noreferrer" href="${esc(l[1])}">${esc(l[0])} ↗</a>`).join('')}</div></div>`;
        $('#qStar', body).onclick = () => { if (watched(sym)) unwatch(sym); else watch(sym); DP.toast(watched(sym) ? 'Added to watchlist' : 'Removed from watchlist'); draw(); };
        const hb = $('#qHeld', body); if (hb) hb.onclick = () => { DP.openHolding(sym); };
        paint();
      }
      draw();
      fetchChart(sym).then(q => { store({ [sym]: q }); if (document.body.contains(body)) draw(); }).catch(() => { });
      entry.refresh = () => { const c = $('#qChart', body); if (c && Q[sym]) c.innerHTML = bigChart(Q[sym].series, Q[sym].pct >= 0); };
    }, '', { size: 'wide' });
  }

  // ---------------- init ----------------
  let inited = false;
  function init(bridge) {
    if (inited) return;
    inited = true;
    DP = bridge;
    mountBar();
    tick(true);
    const wake = () => { if (!document.hidden && !cfg.paused) { fails = 0; tick(true); } };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
  }
  function onTab(t) { if (t === 'market') { /* the tab renders itself */ } }

  window.Market = { init, renderTab, search, openQuote, openMf, paint, ENGINES, WEB, links, onTab, tick, state: () => ({ cfg, Q, lastOk, lastErr }), pin };
})();
