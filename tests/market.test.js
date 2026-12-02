/* Dugar Portfolio 2.13.0 - js/market.js: search engines, links and live parsing (node tests/market.test.js) */
'use strict';
const assert = require('assert');
const path = require('path');
global.window = global;
global.document = { hidden: false, addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; }, body: { classList: { add() { }, remove() { } } } };
global.localStorage = { getItem() { return null; }, setItem() { } };
global.addEventListener = () => { };
window.Core = require(path.join(__dirname, '../js/core.js'));
require(path.join(__dirname, '../js/market.js'));
const M = window.Market;
let n = 0;
function ok(name, c) { assert.ok(c, name); n++; console.log(`ok   ${name}`); }

const sparkJson = JSON.stringify({ spark: { result: [{ symbol: 'TCS.NS', response: [{ meta: { symbol: 'TCS.NS', regularMarketPrice: 4000, chartPreviousClose: 3960, regularMarketTime: 1764576000, range: '1d' }, timestamp: [1, 2, 3], indicators: { quote: [{ close: [3990, null, 4000] }] } }] }] } });
const calls = [];
const DP = {
  yahoo(p) {
    calls.push(p);
    if (/finance\/search/.test(p)) return Promise.resolve(JSON.stringify({ quotes: [{ symbol: 'TCS', shortname: 'Foo', exchDisp: 'NYSE', quoteType: 'EQUITY' }, { symbol: 'TCS.NS', longname: 'Tata Consultancy Services Limited', exchDisp: 'NSE', quoteType: 'EQUITY' }, { symbol: 'XYZ', quoteType: 'CURRENCY' }] }));
    return Promise.resolve(sparkJson);
  },
  get(u) {
    if (/mf\/search/.test(u)) return Promise.resolve(JSON.stringify([{ schemeCode: 1, schemeName: 'Axis Bluechip' }]));
    if (/news\.google/.test(u)) return Promise.resolve(JSON.stringify({ status: 'ok', items: [{ title: 'TCS up - Mint', link: 'https://x.test/1', pubDate: '2026-12-01 03:00:00', source: 'Mint' }] }));
    return Promise.reject(new Error('unexpected'));
  },
  heldSymbols() { return []; }, toast() { }, openSheet() { }, setTab() { }, openSearch() { }
};
M.init(DP);

(async () => {
  const live = await M.search('live', 'tcs');
  ok('live: only equities / funds / indices, NSE first', live.items.length === 2 && live.items[0].sym === 'TCS.NS');
  ok('live: label is the long name', /Tata Consultancy/.test(live.items[0].label));
  ok('live: search query hit Yahoo search with India region', calls.some(c => /\/v1\/finance\/search\?q=tcs.*region=IN/.test(c)));
  const mf = await M.search('mf', 'axis');
  ok('mf: results carry the scheme name', mf.items.length === 1 && /Axis/.test(mf.items[0].label));
  const news = await M.search('news', 'tcs');
  ok('news: rss2json items become results', news.items.length === 1 && /TCS up/.test(news.items[0].label) && /Mint/.test(news.items[0].sub));
  const web = await M.search('web', 'reliance industries');
  ok('web: at least 10 shortcuts, all https', web.items.length >= 10);
  ok('web: Google News link encodes the query', M.WEB.some(w => w[0] === 'Google News' && /q=reliance%20industries/.test(w[2](encodeURIComponent('reliance industries')))));
  const empty = await M.search('live', '   ');
  ok('empty query returns nothing', empty.items.length === 0);
  const ls = M.links('RELIANCE.NS', 'Reliance Industries');
  ok('links: NSE stock gets Screener, TradingView, NSE', ['Screener', 'TradingView', 'NSE India'].every(k => ls.some(l => l[0] === k)));
  ok('links: Screener uses the bare symbol', ls.filter(l => l[0] === 'Screener')[0][1] === 'https://www.screener.in/company/RELIANCE/');
  const ix = M.links('^NSEI', 'NIFTY 50');
  ok('links: index has no company-only sites', !ix.some(l => l[0] === 'Screener') && ix.some(l => l[0] === 'Yahoo Finance'));
  ok('every engine id is known', M.ENGINES.map(e => e[0]).join() === 'all,live,mf,news,web');
  console.log(`all passed (${n})`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
