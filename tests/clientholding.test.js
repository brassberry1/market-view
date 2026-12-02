/* node tests/clientholding.test.js — 2.14.3: broker "Client Holding Report" PDFs (Scrip Name | Buy Qty | Avg Price |
   Buy Value | CMP | Current Value | P&L | Net Change%). Fake client; letterhead lines like the real report's shape. */
'use strict';
var assert = require('assert');
var C = require('../js/core.js');
var fails = 0;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.stack.split('\n').slice(0, 3).join(' | ')); } }
function near(a, b, msg) { assert.ok(Math.abs(a - b) < 0.005, (msg || '') + ' ' + a + ' != ' + b); }

var TEXT = [
  'SAMPLE BROKING LTD',
  '101,Sample House,Main Road,Fort,Mumbai-400 001',
  'Board: +91 22 6000 1000, Fax: +91 22 6000 1001',
  'CLIENT HOLDING REPORT',
  'Scrip Name  Buy Qty  Avg Price  Buy Value  CMP  Current Value  Profit & Loss  Net Change%',
  'Client Name :  SITA RAM SAMPLE  ClientCode : X99999  Branch Code :  X99',
  'BSE LIMITED-EQ 2/-  120  0  0.01  4080  489600  489599.99  4079999900',
  'DATA PATTERNS (I)-EQ  25  0  0  4410.2  110255  0  0',
  'INDIAN RAILWAY-EQ  1575  78.03  122902.6  82.2  129465  6562.4  5.34',
  'LARSEN & TOUBR-EQ2/-  20  3023.09  60461.84  4139.8  82796  22334.16  36.94',
  'NTPC LTD  150  0  0  327.45  49117.5  0  0',
  'PAL CRE & CAP EQ 1/-  500  0  0  1.31  655  0  0',
  'PRAJ INDUSTRI-EQ RS2  50  405.21  20260.6  247.05  12352.5  -7908.1  -39.03',
  'TATA MOTORS LTD - EQ  5  195.53  977.64  429  2145  1167.36  119.41',
  'TATA MOTORS-EQ RS2/-  5  432.17  2160.86  270.4  1352  -808.86  -37.43',
  'Total :  0  0  267145.56  0  877738  0  0'
].join('\n');
var D = C.parsePlainText(TEXT);
function by(n) { return D.filter(function (d) { return d.name === n; }); }

check('recognised as a client holding report; 9 rows, all verified by qty x CMP = value', function () {
  assert.ok(C.looksLikeClientHoldingReport(TEXT));
  assert.strictEqual(D.length, 9);
  D.forEach(function (d) { assert.ok(d.verified && Math.abs(d.qty * d.ltp - d.value) <= 1, d.name); });
  near(D.reduce(function (a, d) { return a + d.value; }, 0), 877738);
});

check('letterhead address, Board/Fax numbers, client line and Total never become rows', function () {
  D.forEach(function (d) { assert.ok(!/house|road|mumbai|board|fax|client|total|\+91/i.test(d.name), d.name); });
  [101, 400, 1, 22, 6000, 91, 99999].forEach(function (q) { assert.ok(!D.some(function (d) { return d.qty === q; }), 'qty ' + q); });
});

check('avg price and buy value read; 0 avg (transferred-in) stays 0; CMP is the current price', function () {
  var ir = by('INDIAN RAILWAY')[0]; assert.strictEqual(ir.qty, 1575); near(ir.avgPrice, 78.03); near(ir.invested, 122902.6); near(ir.ltp, 82.2); near(ir.value, 129465);
  var b = by('BSE')[0]; assert.strictEqual(b.qty, 120); assert.strictEqual(b.avgPrice, 0); near(b.ltp, 4080);
  var dp = by('DATA PATTERNS (I)')[0]; assert.strictEqual(dp.qty, 25); near(dp.ltp, 4410.2); near(dp.value, 110255);
  var lt = by('LARSEN & TOUBR')[0]; near(lt.avgPrice, 3023.09); near(lt.ltp, 4139.8);
});

check('names cleaned (-EQ 2/-, EQ 1/-, LTD); both Tata Motors lines kept (two different shares)', function () {
  assert.strictEqual(by('PAL CRE & CAP').length, 1); assert.strictEqual(by('PRAJ INDUSTRI').length, 1);
  var tm = by('TATA MOTORS'); assert.strictEqual(tm.length, 2); near(tm[0].ltp, 429); near(tm[1].ltp, 270.4);
});

check('online check picks the listed share whose live price matches the statement (IRFC, not IRCTC)', function () {
  var c = [{ yahoo: 'IRCTC.NS', symbol: 'IRCTC' }, { yahoo: 'IRFC.NS', symbol: 'IRFC' }, { yahoo: 'IRFC.BO', symbol: 'IRFC' }];
  var r = C.pickByPrice(c, { 'IRCTC.NS': 447.45, 'IRFC.NS': 80.14, 'IRFC.BO': 80.1 }, 82.2);
  assert.strictEqual(r.status, 'ok'); assert.strictEqual(r.pick.yahoo, 'IRFC.NS');
  var t = C.pickByPrice([{ yahoo: 'TMPV.NS', symbol: 'TMPV' }, { yahoo: 'TMCV.NS', symbol: 'TMCV' }], { 'TMPV.NS': 264.4, 'TMCV.NS': 424.7 }, 429);
  assert.strictEqual(t.pick.symbol, 'TMCV');
  var n = C.pickByPrice([{ yahoo: 'NTPC.NS', symbol: 'NTPC' }, { yahoo: 'NTPC.BO', symbol: 'NTPC' }], { 'NTPC.NS': 325.9, 'NTPC.BO': 326.05 }, 327.45);
  assert.strictEqual(n.pick.yahoo, 'NTPC.NS');
  assert.strictEqual(C.pickByPrice([], {}, 1.31).status, 'none');
  assert.strictEqual(C.pickByPrice(c, { 'IRCTC.NS': 447.45 }, 82.2).status, 'price');
  assert.strictEqual(C.pickByPrice(c, {}, null).status, 'name');
});

check('plain pasted lines still import; address / phone lines in pasted text are skipped', function () {
  var p = C.parsePlainText('101,Sample House,Main Road,Fort,Mumbai-400 001\nBoard: +91 22 6000 1000\nINFY 10 @ 1500\nTCS 5 3200');
  assert.deepStrictEqual(p.map(function (d) { return d.symbol + ' ' + d.qty; }), ['INFY 10', 'TCS 5']);
});

check('account details: holder name and client code read, letterhead phone not taken', function () {
  var m = C.textMeta(TEXT);
  assert.strictEqual(m.holder, 'SITA RAM SAMPLE'); assert.strictEqual(m.clientId, 'X99999'); assert.ok(!m.phone || !/6000/.test(m.phone));
});

if (fails) { console.log(fails + ' failed'); process.exit(1); } else console.log('all ok');
