/* node tests/sgbbond.test.js — 2.14.6: Sovereign Gold Bonds and bonds as their own classes: detection of demat
 * SGBs / bonds (never a normal equity), SGB interest and value, bond value / accrued coupon, matured-until-redeemed
 * rule, net worth split, one-time migration (idempotent, undoable) and the import snapshot match. */
'use strict';
var assert = require('assert');
var C = require('../js/core.js');
var fails = 0, DAY = 86400000;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.message); } }
function stock(sym, name, isin) { return { type: 'stock', symbol: sym || '', name: name || '', isin: isin || '', qty: 10, avgPrice: 100 }; }
var kind = function (sym, name, isin) { return C.debtKind(stock(sym, name, isin)); };

// ---- detection ----
check('SGB NSE symbols are SGBs', function () {
  ['SGBFEB32IV', 'SGBAUG28V', 'SGBMAR31IV', 'SGBJUN31I', 'SGBDEC2513', 'SGBFEB32IV-GB', 'NSE:SGBAUG28V', 'SGBAUG28V.NS'].forEach(function (s) { assert.strictEqual(kind(s, ''), 'sgb', s); });
});
check('SGB names and the government ISIN are SGBs', function () {
  assert.strictEqual(kind('', 'SOVEREIGN GOLD BOND 2.50% 2020-21 SR III', 'IN0020200153'), 'sgb');
  assert.strictEqual(kind('', 'Sovereign Gold Bonds Scheme 2023-24 Series IV'), 'sgb');
  assert.strictEqual(kind('', 'SGB 2017-18 SERIES XII'), 'sgb');
  assert.strictEqual(kind('IN0020230085', 'GOI GOLD 2.5% 2031'), 'sgb');
});
check('bonds / NCDs / G-secs / T-bills are bonds', function () {
  assert.strictEqual(kind('', '8.5% XYZ FINANCE NCD 2030'), 'bond');
  assert.strictEqual(kind('', 'REC LTD 8.30% TAX FREE BONDS 2027', 'INE020B07HN8'), 'bond');
  assert.strictEqual(kind('', 'SOME CO', 'INE053F08AB1'), 'bond'); // debt ISIN (security type 08)
  assert.strictEqual(kind('726GS2033', ''), 'bond');
  assert.strictEqual(kind('', '7.26% GOI 2033', 'IN0020220151'), 'bond');
  assert.strictEqual(kind('364D051226', ''), 'bond');
  assert.strictEqual(kind('', '182 DAY T-BILL 2026'), 'bond');
  assert.strictEqual(kind('IRFC-N2', 'IRFC 8.00 TAX FREE BONDS'), 'bond');
  assert.strictEqual(kind('', '7.18% MAHARASHTRA SDL 2032', 'IN2220220101'), 'bond');
});
check('normal equities, ETFs and funds are never SGB / bond', function () {
  [['RELIANCE', 'Reliance Industries Ltd', 'INE002A01018'], ['HDFCBANK', 'HDFC BANK LTD', 'INE040A01034'], ['BONDADA', 'Bondada Engineering Ltd', ''],
    ['', 'STERLING BONDS LTD', ''], ['', 'GLOBAL BONDS LIMITED', ''], ['XYZ', 'XYZ BONDS LTD', 'INE123A01011'], ['GOLDBEES', 'Nippon India ETF Gold BeES', 'INF204KB17I5'],
    ['EBBETF0430', 'BHARAT BOND ETF APRIL 2030', ''], ['SGBL', 'SGB Logistics', ''], ['TATAGOLD', 'Tata Gold ETF', ''], ['', '8% CUMULATIVE REDEEMABLE PREFERENCE SHARES 2027', ''],
    ['IRFC', 'Indian Railway Finance Corporation Ltd', 'INE053F01010'], ['MUTHOOTFIN', 'Muthoot Finance Ltd', 'INE414G01012'], ['GOLDIAM', 'Goldiam International', '']
  ].forEach(function (x) { assert.strictEqual(kind(x[0], x[1], x[2]), '', x.join(' | ')); });
  assert.strictEqual(C.debtKind({ type: 'mf', name: 'SBI Gold Fund' }), '');
  assert.strictEqual(C.debtKind({ type: 'stock', symbol: 'SGBFEB32IV', position: 'short' }), '');
});
check('SGB series info from the symbol', function () {
  var si = C.sgbSeriesInfo('SGBFEB32IV');
  assert.strictEqual(si.maturityDate, '2032-02-15'); assert.strictEqual(si.issueDate, '2024-02-15');
  assert.strictEqual(C.sgbSeriesInfo('RELIANCE'), null);
});

// ---- SGB interest and value ----
var sgb = { id: 's1', type: 'other', subtype: 'sgb', memberId: 'm1', name: 'SGB 2020-21 Sr III', qty: 10, issuePrice: 5000, avgPrice: 5000, issueDate: '2020-06-16' };
check('SGB maturity = issue + 8 years; 2.5% a year paid half-yearly', function () {
  var i = C.sgbInterest(sgb, '2023-07-01');
  assert.strictEqual(C.isoDate(i.maturityDate), '2028-06-16');
  assert.strictEqual(i.perPayout, 625); // 10 g x 5000 x 2.5% / 2
  assert.strictEqual(i.paidCount, 6); // Dec 20, Jun 21, Dec 21, Jun 22, Dec 22, Jun 23
  assert.strictEqual(i.paid, 3750);
  assert.strictEqual(C.isoDate(i.next), '2023-12-16'); assert.strictEqual(i.nextAmount, 625);
  assert.ok(i.accrued > 0 && i.accrued < 625);
});
check('SGB bought later on the exchange: only payouts after the buy date', function () {
  var i = C.sgbInterest(Object.assign({}, sgb, { buyDate: '2022-01-10' }), '2023-07-01');
  assert.strictEqual(i.paidCount, 3); // Jun 22, Dec 22, Jun 23
});
check('SGB: 16 payouts over 8 years, none after maturity', function () {
  var i = C.sgbInterest(sgb, '2030-01-01');
  assert.strictEqual(i.paidCount, 16); assert.strictEqual(i.paid, 10000); assert.strictEqual(i.next, null); assert.strictEqual(i.matured, true);
});
check('SGB value: live price > your price > issue price; day change guarded like stocks', function () {
  var now = Date.now(), sess = C.lastSessionKey(now), t = Date.parse(sess + 'T09:00:00Z');
  var ls = Object.assign({}, sgb, { symbol: 'SGBJUN28' });
  var m = C.sgbMetrics(ls, { price: 7000, prevClose: 6900, time: t });
  assert.strictEqual(C.sgbMetrics(sgb, { price: 7000, prevClose: 6900, time: t }).value, 50000); // no symbol: a quote is never used
  assert.strictEqual(m.value, 70000); assert.strictEqual(m.invested, 50000); assert.strictEqual(m.priceSource, 'live'); assert.strictEqual(m.dayChange, 1000);
  var bad = C.sgbMetrics(ls, { price: 7000, prevClose: 3000, time: t }); assert.strictEqual(bad.dayChange, 0); assert.ok(bad.dayFlag);
  var noPrev = C.sgbMetrics(ls, JSON.parse(JSON.stringify({ price: 7000, prevClose: NaN, time: t }))); assert.strictEqual(noPrev.dayChange, 0);
  var man = C.sgbMetrics(Object.assign({}, sgb, { manualPrice: 6800 }), null); assert.strictEqual(man.value, 68000); assert.strictEqual(man.priceSource, 'manual'); assert.strictEqual(man.dayChange, 0);
  var cost = C.sgbMetrics(Object.assign({}, sgb, { avgPrice: '' }), null); assert.strictEqual(cost.value, 50000); assert.strictEqual(cost.priceSource, 'cost');
});

// ---- bonds ----
var bond = { id: 'b1', type: 'other', subtype: 'bond', memberId: 'm1', name: '8% ABC NCD 2030', qty: 10, faceValue: 1000, avgPrice: 980, coupon: 8, couponFreq: 'half-yearly', maturityDate: '2030-03-31' };
check('bond value: face value when no price; your price; live price for a listed bond', function () {
  var m = C.bondMetrics(bond, null, '2026-01-01'); assert.strictEqual(m.value, 10000); assert.strictEqual(m.invested, 9800); assert.strictEqual(m.priceSource, 'face');
  assert.strictEqual(C.bondMetrics(Object.assign({}, bond, { manualPrice: 1010 }), null, '2026-01-01').value, 10100);
  var now = Date.now(), t = Date.parse(C.lastSessionKey(now) + 'T09:00:00Z');
  var lv = C.bondMetrics(Object.assign({}, bond, { symbol: 'ABC-N1', maturityDate: '2040-03-31' }), { price: 1025, prevClose: 1020, time: t });
  assert.strictEqual(lv.value, 10250); assert.strictEqual(lv.priceSource, 'live'); assert.strictEqual(lv.dayChange, 50);
});
check('bond accrued coupon and next coupon (dates counted back from maturity)', function () {
  var c = C.bondCoupon(bond, '2026-06-30');
  assert.strictEqual(c.perCoupon, 400); // 10 x 1000 x 8% / 2
  assert.strictEqual(C.isoDate(c.next), '2026-09-30'); assert.strictEqual(C.isoDate(c.last), '2026-03-31');
  assert.ok(Math.abs(c.accrued - 400 * 91 / 183) < 0.5, String(c.accrued));
  assert.strictEqual(C.bondCoupon(Object.assign({}, bond, { couponFreq: 'none' }), '2026-06-30').accrued, 0);
});
check('matured bond: valued at face value and kept in net worth until marked Redeemed', function () {
  var st = { members: [{ id: 'm1', name: 'Me' }], holdings: [Object.assign({}, bond, { maturityDate: '2024-03-31', symbol: 'ABC-N1', manualPrice: 1100 })] };
  var t = C.summarize(st, { quotes: { 'ABC-N1.NS': { price: 1500, prevClose: 1490, time: Date.now() } } }, { asOf: '2026-01-01' });
  assert.strictEqual(t.rows.length, 1); assert.strictEqual(t.value, 10000); assert.strictEqual(t.rows[0].m.matured, true); assert.strictEqual(t.dayChange, 0);
  st.holdings[0].debtStatus = 'redeemed';
  assert.strictEqual(C.summarize(st, {}, {}).rows.length, 0);
  assert.strictEqual(C.summarize(st, {}, { includeClosed: true }).rows.length, 1);
});
check('matured SGB stays counted until redeemed', function () {
  var st = { members: [{ id: 'm1', name: 'Me' }], holdings: [Object.assign({}, sgb, { issueDate: '2016-02-08', manualPrice: 6000 })] };
  var t = C.summarize(st, {}, {}); assert.strictEqual(t.value, 60000); assert.strictEqual(t.rows[0].m.matured, true);
  st.holdings[0].debtStatus = 'redeemed'; assert.strictEqual(C.summarize(st, {}, {}).value, 0);
});
check('legacy total-only bond / SGB (no quantity) keeps its entered value', function () {
  var m = C.bondMetrics({ type: 'other', subtype: 'bond', name: 'Old bond', invested: 50000, currentValue: 52000 });
  assert.strictEqual(m.value, 52000); assert.strictEqual(m.legacy, true);
});

// ---- net worth ----
check('net worth includes SGBs and bonds, each in its own class', function () {
  var st = { members: [{ id: 'm1', name: 'Me' }], holdings: [
    { id: 'x1', type: 'stock', memberId: 'm1', symbol: 'TCS', qty: 1, avgPrice: 3000, lastPrice: 3500 },
    Object.assign({}, sgb, { manualPrice: 7000 }), Object.assign({}, bond),
    { id: 'g1', type: 'other', subtype: 'gold', memberId: 'm1', name: 'Gold coins', invested: 1000, currentValue: 1500 }] };
  var t = C.summarize(st, {}, { asOf: '2026-01-01' });
  assert.strictEqual(t.value, 3500 + 70000 + 10000 + 1500);
  assert.strictEqual(t.byClass.sgb, 70000); assert.strictEqual(t.byClass.bond, 10000); assert.strictEqual(t.byClass.gold, 1500);
  assert.strictEqual(C.viewClass(st.holdings[1]), 'sgb'); assert.strictEqual(C.viewClass(st.holdings[2]), 'bond'); assert.strictEqual(C.viewClass(st.holdings[3]), 'other');
  assert.strictEqual(C.summarize(st, {}, { cls: 'sgb' }).value, 70000);
  assert.strictEqual(C.summarize(st, {}, { cls: 'other' }).value, 1500);
  var rows = C.filterRows(t.rows, { cls: 'others' }); assert.deepStrictEqual(rows.map(function (r) { return r.id; }), ['g1']);
  assert.strictEqual(C.CLASS_LABEL.sgb, 'SGBs'); assert.strictEqual(C.CLASS_LABEL.bond, 'Bonds');
});

// ---- migration ----
function oldState() {
  return { version: 3, persons: [{ id: 'p1', name: 'Rajiv Dugar' }], members: [{ id: 'm1', name: 'Rajiv Dugar · Kotak', personId: 'p1', kind: 'demat', broker: 'Kotak Securities' }], settings: {}, holdings: [
    { id: 'h1', type: 'stock', memberId: 'm1', symbol: 'SGBFEB32IV', name: 'SGBFEB32IV', qty: 20, avgPrice: 6263, lastPrice: 7900, exchange: 'NSE', source: 'Kotak Securities' },
    { id: 'h2', type: 'stock', memberId: 'm1', symbol: 'RELIANCE', name: 'RELIANCE INDUSTRIES', isin: 'INE002A01018', qty: 5, avgPrice: 2400, source: 'Kotak Securities' },
    { id: 'h3', type: 'other', subtype: 'gold', memberId: 'm1', name: 'SGB 2018-19 Series II', invested: 31000, currentValue: 70000, qty: 10, source: 'Manual' },
    { id: 'h4', type: 'other', subtype: 'gold', memberId: 'm1', name: 'Gold coins', invested: 50000, currentValue: 80000, source: 'Manual' },
    { id: 'h5', type: 'other', subtype: 'bond', memberId: 'm1', name: 'RBI Floating Rate Bond', invested: 100000, currentValue: 100000, source: 'Manual' },
    { id: 'h6', type: 'stock', memberId: 'm1', symbol: '', name: '8.30% REC TAX FREE BONDS 2027', isin: 'INE020B07HN8', qty: 50, avgPrice: 1000, source: 'Kotak Securities' }] };
}
check('one-time migration moves demat SGBs / bonds and SGB-named gold; nothing deleted; value unchanged', function () {
  var raw = oldState(), before = C.summarize(C.migrate(JSON.parse(JSON.stringify(Object.assign({}, raw, { settings: { debt2146: { ids: [] } } })))), {}, {}).value;
  var s = C.migrate(JSON.parse(JSON.stringify(raw)));
  assert.strictEqual(s.holdings.length, 6);
  var by = {}; s.holdings.forEach(function (h) { by[h.id] = h; });
  assert.strictEqual(C.viewClass(by.h1), 'sgb'); assert.strictEqual(by.h1.symbol, 'SGBFEB32IV'); assert.strictEqual(by.h1.issuePrice, 6263); assert.strictEqual(by.h1.maturityDate, '2032-02-15'); assert.strictEqual(by.h1.datesEstimated, 1);
  assert.strictEqual(C.viewClass(by.h2), 'stock');
  assert.strictEqual(C.viewClass(by.h3), 'sgb'); assert.strictEqual(by.h3.manualPrice, 7000); assert.strictEqual(by.h3.avgPrice, 3100);
  assert.strictEqual(C.viewClass(by.h4), 'other');
  assert.strictEqual(C.viewClass(by.h5), 'bond');
  assert.strictEqual(C.viewClass(by.h6), 'bond'); assert.strictEqual(by.h6.coupon, 8.3);
  assert.deepStrictEqual(s.settings.debt2146.ids.sort(), ['h1', 'h3', 'h6']); assert.strictEqual(s.settings.debt2146.pending, 1);
  var after = C.summarize(s, {}, {}).value;
  assert.strictEqual(Math.round(after), Math.round(before)); // same statement / manual prices -> same net worth
});
check('migration is idempotent (second run changes nothing)', function () {
  var s1 = C.migrate(oldState()), j1 = JSON.stringify(s1.holdings);
  var s2 = C.migrate(JSON.parse(JSON.stringify(s1)));
  assert.strictEqual(JSON.stringify(s2.holdings), j1);
  assert.deepStrictEqual(C.reclassifyDebt(s2), []);
});
check('undo moves back and is never re-moved', function () {
  var s = C.migrate(oldState());
  s.holdings.forEach(function (h) { C.undoDebt(h); });
  var by = {}; s.holdings.forEach(function (h) { by[h.id] = h; });
  assert.strictEqual(by.h1.type, 'stock'); assert.strictEqual(by.h1.subtype, undefined); assert.strictEqual(by.h3.subtype, 'gold');
  assert.strictEqual(by.h5.subtype, 'bond'); // was a bond before 2.14.6: stays
  assert.deepStrictEqual(C.reclassifyDebt(s), []);
});
check('re-import: a demat statement row matches the SGB already saved (no duplicate, qty updated)', function () {
  var s = C.migrate(oldState());
  var existing = s.holdings.filter(function (h) { return h.source === 'Kotak Securities'; });
  var d = C.snapshotDiff(existing, [{ type: 'stock', symbol: 'SGBFEB32IV', qty: 25, avgPrice: 6263 }, { type: 'stock', symbol: 'RELIANCE', qty: 5, avgPrice: 2400 }, { type: 'stock', symbol: '', name: '8.30% REC TAX FREE BONDS 2027', isin: 'INE020B07HN8', qty: 50, avgPrice: 1000 }]);
  assert.strictEqual(d.added.length, 0); assert.strictEqual(d.updated.length, 1); assert.strictEqual(d.updated[0].h.id, 'h1'); assert.strictEqual(d.removed.length, 0);
});
check('toDebt on an import draft strips the NSE series suffix', function () {
  var h = { id: 'z', type: 'stock', symbol: 'SGBAUG28V-GB', name: 'SGBAUG28V', qty: 5, avgPrice: 4000 };
  assert.strictEqual(C.toDebt(h, C.debtKind(h)), true);
  assert.strictEqual(h.symbol, 'SGBAUG28V'); assert.strictEqual(h.subtype, 'sgb'); assert.strictEqual(h.invested, 20000);
  assert.strictEqual(C.yahooSymbol(h.symbol, h.exchange), 'SGBAUG28V.NS');
});

// ---- PDF / reports ----
check('PDF statements: SGB and bond sections, own columns, catalog entries only when held', function () {
  var P = require('../js/pdfdocs.js');
  var st = C.migrate(oldState());
  var env = { S: st, quotes: {}, navs: {}, now: Date.UTC(2026, 11, 2, 6, 0) };
  var ids = P.catalog(env, { type: 'family' }).map(function (x) { return x.id; });
  assert.ok(ids.indexOf('sgb') >= 0 && ids.indexOf('bond') >= 0, ids.join(','));
  var sd = JSON.stringify(P.sgbDoc(env, { type: 'family' }).blocks); assert.ok(/SGBFEB32IV/.test(sd) && /Interest so far/.test(sd));
  var bd = JSON.stringify(P.bondDoc(env, { type: 'family' }).blocks); assert.ok(/REC TAX FREE/.test(bd) && /Accrued coupon/.test(bd));
  var fam = JSON.stringify(P.familyProfile(env, { type: 'family' }).blocks); assert.ok(/"SGBs"/.test(fam) && /"Bonds"/.test(fam) && /Sovereign Gold Bonds/.test(fam));
  var all = JSON.stringify(P.allHoldingsDoc(env, { type: 'family' }).blocks); assert.ok(/Sovereign Gold Bonds/.test(all));
  var none = P.catalog({ S: C.migrate({ members: [{ id: 'm', name: 'A' }], holdings: [{ id: 'q', type: 'stock', memberId: 'm', symbol: 'TCS', qty: 1, avgPrice: 1 }] }), quotes: {}, navs: {}, now: Date.now() }, { type: 'family' }).map(function (x) { return x.id; });
  assert.ok(none.indexOf('sgb') < 0 && none.indexOf('bond') < 0);
});

if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all checks passed');
