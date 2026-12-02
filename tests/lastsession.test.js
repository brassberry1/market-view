/* node tests/lastsession.test.js — 2.14.5: day change guards (stock / MF bounds, previous NAV from mfapi history,
 * unknown moves out of advances / declines) and matured FDs that stay in net worth until marked Redeemed. */
'use strict';
var assert = require('assert');
var C = require('../js/core.js');
var A = require('../js/analytics.js');
var fails = 0, DAY = 86400000;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.message); } }

var now = Date.now();
var sess = C.lastSessionKey(now);
var tSess = Date.parse(sess + 'T10:00:00Z'); // 15:30 IST on the latest session day
function q(o) { return Object.assign({ price: 100, prevClose: 100, time: tSess }, o); }
var long = { type: 'stock', qty: 100, avgPrice: 50 };
function dmy(key) { var p = key.split('-'); return p[2] + '-' + p[1] + '-' + p[0]; } // 2026-11-30 -> 30-11-2026
function keyMinus(key, days) { return new Date(Date.parse(key + 'T00:00:00Z') - days * DAY).toISOString().slice(0, 10); }

// ---- stocks: ±25% of the previous close ----
check('stock -22% fall is a real move (counted)', function () { var m = C.stockMetrics(long, q({ price: 78 })); assert.strictEqual(m.dayChange, -2200); assert.strictEqual(m.dayKnown, true); });
check('stock +25% counted, +26% left out and flagged', function () {
  assert.strictEqual(C.stockMetrics(long, q({ price: 125 })).dayChange, 2500);
  var m = C.stockMetrics(long, q({ price: 126 })); assert.strictEqual(m.dayChange, 0); assert.ok(m.dayFlag); assert.strictEqual(m.dayKnown, false);
});
check('stock -26% left out', function () { assert.strictEqual(C.stockMetrics(long, q({ price: 74 })).dayChange, 0); });
check('previous close null / 0 / negative / string -> unknown, 0', function () {
  [null, 0, -5, '98', undefined].forEach(function (pc) {
    var m = C.stockMetrics(long, JSON.parse(JSON.stringify(q({ price: 100, prevClose: pc }))));
    assert.strictEqual(m.dayChange, 0); assert.strictEqual(m.dayKnown, false);
  });
});
check('statement price / manual price never give a day change', function () {
  assert.strictEqual(C.stockMetrics({ type: 'stock', qty: 10, avgPrice: 5, lastPrice: 50 }, null).dayKnown, false);
  assert.strictEqual(C.stockMetrics({ type: 'stock', qty: 10, avgPrice: 5, manualPrice: 50 }, { prevClose: 40 }).dayChange, 0);
});

// ---- mutual funds: ±15% and the previous NAV ----
var navDate = dmy(sess);
check('MF +10% NAV move counted, +16% left out', function () {
  assert.ok(Math.abs(C.mfMetrics({ units: 10, invested: 100 }, { nav: 11, prevNav: 10, date: navDate }).dayChange - 10) < 1e-9);
  var m = C.mfMetrics({ units: 10, invested: 100 }, { nav: 11.6, prevNav: 10, date: navDate }); assert.strictEqual(m.dayChange, 0); assert.ok(m.dayFlag);
});
check('MF with no previous NAV (cached as null) -> unknown', function () {
  var m = C.mfMetrics({ units: 10, invested: 100 }, JSON.parse(JSON.stringify({ nav: 11, prevNav: NaN, date: navDate })));
  assert.strictEqual(m.dayChange, 0); assert.strictEqual(m.dayKnown, false);
});
check('mfapi history (startDate / endDate): previous NAV from the NAV day before', function () {
  var k0 = sess, k1 = keyMinus(sess, 3);
  var n = C.parseMfLatest({ meta: { scheme_name: 'X Fund' }, data: [{ date: dmy(k0), nav: '21.0000' }, { date: dmy(k1), nav: '20.0000' }, { date: dmy(keyMinus(sess, 4)), nav: '19.5000' }] });
  assert.strictEqual(n.nav, 21); assert.strictEqual(n.prevNav, 20); assert.strictEqual(n.prevDate, dmy(k1)); assert.strictEqual(n.name, 'X Fund');
});
check('mfapi rows out of order are sorted newest first', function () {
  var n = C.parseMfLatest({ data: [{ date: dmy(keyMinus(sess, 1)), nav: '20' }, { date: dmy(sess), nav: '21' }] });
  assert.strictEqual(n.nav, 21); assert.strictEqual(n.prevNav, 20);
});
check('previous NAV more than 7 days older -> none', function () {
  var n = C.parseMfLatest({ data: [{ date: dmy(sess), nav: '21' }, { date: dmy(keyMinus(sess, 9)), nav: '20' }] });
  assert.ok(isNaN(n.prevNav));
});
check('mfapi /latest (one NAV) -> no previous NAV', function () {
  var n = C.parseMfLatest(JSON.stringify({ data: [{ date: dmy(sess), nav: '21' }] }));
  assert.strictEqual(n.nav, 21); assert.ok(isNaN(n.prevNav));
});
check('empty history throws (app falls back to /latest)', function () { assert.throws(function () { C.parseMfLatest({ data: [] }); }); });

// ---- the reported bug: market-closed day, cached quotes / NAVs ----
check('cached quotes and NAVs without previous values add nothing to the day change', function () {
  var st = { members: [{ id: 'm', name: 'A' }], holdings: [
    { id: '1', type: 'stock', symbol: 'ABC', exchange: 'NSE', qty: 50000, avgPrice: 400, memberId: 'm' },
    { id: '2', type: 'mf', schemeCode: '100', units: 100000, invested: 2000000, memberId: 'm' },
    { id: '3', type: 'stock', symbol: 'XYZ', exchange: 'NSE', qty: 100, avgPrice: 50, memberId: 'm' }] };
  var quotes = {}; quotes[C.yahooSymbol('ABC', 'NSE')] = JSON.parse(JSON.stringify(q({ price: 600, prevClose: NaN })));
  quotes[C.yahooSymbol('XYZ', 'NSE')] = q({ price: 102, prevClose: 100 });
  var navs = { '100': JSON.parse(JSON.stringify({ nav: 30, prevNav: NaN, date: navDate })) };
  var t = C.summarize(st, { quotes: quotes, navs: navs });
  assert.strictEqual(t.dayChange, 200);
});
check('unknown moves are neither advances, declines nor unchanged', function () {
  var st = { members: [{ id: 'm', name: 'A' }], holdings: [
    { id: '1', type: 'stock', symbol: 'UNK', exchange: 'NSE', qty: 10, avgPrice: 50, memberId: 'm' },
    { id: '2', type: 'stock', symbol: 'UPP', exchange: 'NSE', qty: 10, avgPrice: 50, memberId: 'm' },
    { id: '3', type: 'stock', symbol: 'BAD', exchange: 'NSE', qty: 10, avgPrice: 50, memberId: 'm' }] };
  var quotes = {}; quotes[C.yahooSymbol('UNK', 'NSE')] = JSON.parse(JSON.stringify(q({ prevClose: NaN })));
  quotes[C.yahooSymbol('UPP', 'NSE')] = q({ price: 101 });
  quotes[C.yahooSymbol('BAD', 'NSE')] = q({ price: 100, prevClose: 9800 });
  var t = C.summarize(st, { quotes: quotes, navs: {} });
  var agg = A.aggregateStocks(t.rows, quotes, {});
  var by = {}; agg.forEach(function (a) { by[a.symbol] = a; });
  assert.ok(isNaN(by.UNK.dayPct)); assert.ok(isNaN(by.BAD.dayPct)); assert.ok(Math.abs(by.UPP.dayPct - 1) < 1e-9);
  var known = agg.filter(function (a) { return isFinite(a.dayPct); });
  assert.strictEqual(known.length, 1);
});

// ---- FDs: matured stays in net worth until marked Redeemed / Renewed ----
function fdState(status) {
  var h = { id: 'f', type: 'fd', bank: 'SBI', principal: 100000, rate: 7, startDate: '2023-01-01', tenureMonths: 12, maturityAmount: 107186, memberId: 'm' };
  if (status !== undefined) h.fdStatus = status;
  return { members: [{ id: 'm', name: 'A' }], holdings: [h, { id: 'p', type: 'other', subtype: 'ppf', invested: 50000, currentValue: 60000, memberId: 'm' }] };
}
check('matured FD with no status counts in net worth at its maturity value', function () {
  var t = C.summarize(fdState(), { quotes: {}, navs: {} });
  var fd = t.rows.filter(function (r) { return r.type === 'fd'; })[0];
  assert.ok(fd && fd.m.fd.matured); assert.strictEqual(fd.value, 107186);
  assert.strictEqual(t.value, 167186); assert.strictEqual(t.byClass.fd, 107186);
  assert.strictEqual(C.summarize(fdState(), { quotes: {}, navs: {} }, { cls: 'fd' }).value, 107186);
  assert.strictEqual(C.fdInactive(fdState().holdings[0]), false);
});
check('redeemed FD (stored as "closed" or "redeemed") leaves net worth', function () {
  ['closed', 'redeemed'].forEach(function (st) {
    var s = fdState(st);
    assert.ok(C.fdRedeemed(s.holdings[0])); assert.ok(C.fdInactive(s.holdings[0]));
    assert.strictEqual(C.summarize(s, { quotes: {}, navs: {} }).value, 60000);
    assert.strictEqual(C.summarize(s, { quotes: {}, navs: {} }, { includeClosed: true }).rows.length, 2); // still listed on the FDs screen
  });
});
check('renewed FD leaves net worth; it is not "redeemed"', function () {
  var s = fdState('renewed');
  assert.ok(C.fdInactive(s.holdings[0])); assert.ok(!C.fdRedeemed(s.holdings[0]));
  assert.strictEqual(C.summarize(s, { quotes: {}, navs: {} }).value, 60000);
});

console.log(fails ? fails + ' check(s) failed' : 'all checks passed'); process.exit(fails ? 1 : 0);
