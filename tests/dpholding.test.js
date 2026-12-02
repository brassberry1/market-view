/* node tests/dpholding.test.js — 2.14.1: DP holding statement PDFs import only ISIN security rows.
   Lines are pdf.js text (Core.pdfItemsToLines) of a Mehta Equities CDSL holding statement (02/12/2026), a subset of
   its 188 security rows across all 5 pages; phone and BO ID digits are replaced (same shape). The full PDF gives
   188 holdings, 14,203,844.89 free + 740,862.50 pledged = 14,944,707.39 (checked in headless Chromium). */
'use strict';
var assert = require('assert');
var C = require('../js/core.js');
var M = require('../js/mfcodes.js');
var fails = 0;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.stack.split('\n').slice(0, 3).join(' | ')); } }
function near(a, b, msg) { assert.ok(Math.abs(a - b) < 0.005, (msg || '') + ' ' + a + ' != ' + b); }

var LINES = [
  "MEHTA EQUITIES PRIVATE LIMITED",
  "903, Lodha Supremus Dr. E Moses Road Worli Naka Mumbai , Maharashtra , Pin : 400018",
  "I.T. Pan : AAACR4143C,  CIN : U65990MH1994PLC078478,",
  "Tel. Phone : 02261507100,  Fax : 022-61507133,  Email : info@mehtagroup.in,  Web Site : www.mehtagroup.in",
  "Holding Statement",
  "Client Name  Sita Ram Sample",
  "Client Bo Id  1201370000999999  Holding As On  02/12/2026",
  "Address  A-1 SAMPLE TOWER  Type  INDIVIDUAL / Resident",
  "NR CITY GARDEN  Sub Type  Individual-Resident / Ordinary",
  "MAIN ROAD AREA  Client Status  Active",
  "Gujarat, India, SURAT, Pin : 395001  Ld Code  X99999",
  "Tel No. 9000000000  Category  Regular BO / Non House Beneficiary",
  "Second Holder  Third Holder",
  "Branch  B37  Family  B37",
  "Nominee Register Status : Yes",
  "ISIN Code  Scrip Name  Settlement Id  Quantity  Rate  Value",
  "Holding Description  Free Balance",
  "INE742F01042  ADANI PORTS -EQ 2/-  20.000  1869.00  37380.00",
  "INE242C01024  ANANT RAJ -EQ RS 2  300.000  456.90  137070.00",
  "INE257A01026  BHARAT HEAVY - EQ 2  650.000  446.00  289900.00",
  "INE989C01038  DIAMOND POWER-EQ1/-  20.000  344.95  6899.00",
  "Run Date  02/12/2026  Run Time  13:11:14  Page No  1/5",
  "MEHTA EQUITIES PRIVATE LIMITED",
  "Client Name  Sita Ram Sample",
  "Client Bo Id  1201370000999999  Holding As On  02/12/2026",
  "ISIN Code  Scrip Name  Settlement Id  Quantity  Rate  Value",
  "Holding Description  Free Balance",
  "INE361B01024  DIVIS LABOR-EQ 2/-  10.000  12133.90  121339.00",
  "INE776C01039  GMR AIRPOR - EQ RE 1  1400.000  99.50  139300.00",
  "INF109KB15Y7  ICICI BHARAT 22 ETF  1500.000  119.48  179220.00",
  "INE749A01030  JINDAL STEEL-EQ RE 1  205.000  1147.05  235145.25",
  "Run Date  02/12/2026  Run Time  13:11:14  Page No  2/5",
  "MEHTA EQUITIES PRIVATE LIMITED",
  "Client Name  Sita Ram Sample",
  "Client Bo Id  1201370000999999  Holding As On  02/12/2026",
  "ISIN Code  Scrip Name  Settlement Id  Quantity  Rate  Value",
  "Holding Description  Free Balance",
  "INE758E01017  JIO FINANCIAL -EQ  350.000  223.45  78207.50",
  "INE870H01013  NETWORK 18 MEDIA- EQ  200.000  24.95  4990.00",
  "INE976G01028  RBL BNK-EQ RE 10  400.000  394.90  157960.00",
  "Run Date  02/12/2026  Run Time  13:11:14  Page No  3/5",
  "MEHTA EQUITIES PRIVATE LIMITED",
  "Client Name  Sita Ram Sample",
  "Client Bo Id  1201370000999999  Holding As On  02/12/2026",
  "ISIN Code  Scrip Name  Settlement Id  Quantity  Rate  Value",
  "Holding Description  Free Balance",
  "INE020B01018  REC LTD - EQ  100.000  300.00  30000.00",
  "INE217K07AE0  REL HOME 9.05 030122  60.000  280.01  16800.60",
  "INE002A01018  RELIANCE INDUS-EQ  480.000  1370.00  657600.00",
  "INE1CLE01013  VEDANTA IRON AN - EQ  150.000  24.05  3607.50",
  "Run Date  02/12/2026  Run Time  13:11:14  Page No  4/5",
  "MEHTA EQUITIES PRIVATE LIMITED",
  "Client Name  Sita Ram Sample",
  "Client Bo Id  1201370000999999  Holding As On  02/12/2026",
  "ISIN Code  Scrip Name  Settlement Id  Quantity  Rate  Value",
  "Holding Description  Free Balance",
  "INE205A01025  VEDANTA LTD-EQ RE1/-  150.000  243.60  36540.00",
  "INE256A01028  ZEE ENTERTAINMENT-EQ  200.000  67.74  13548.00",
  "INE520A01027  ZENSAR TECHNO-EQ2/-  150.000  541.10  81165.00",
  "Total  6345.000  2226671.85",
  "Holding Description  Pledge Balance",
  "INE758E01017  JIO FINANCIAL -EQ  250.000  223.45  55862.50",
  "INE002A01018  RELIANCE INDUS-EQ  500.000  1370.00  685000.00",
  "Total  750.000  740862.50",
  "Grand Total  7095.000  2967534.35",
  "* Value Calculated on the basis of CDSL rates as on  01/12/2026  for information purpose only.",
  "Fees Scheme : Account Opening Charges",
  "Notes :-",
  "EMAIL ID & MOBILE NO. IS COMPULSARY FOR ALL DEMAT A/C. HOLDERS WHO FAILS TO SUBMIT THE SAME,KINDLY FIND THE\"FORM\"FROM",
  "YOUR NEAREST BRANCH & SUBMIT THE SAME TO RECEIVE YOUR STATEMENT ON EMAIL..",
  "KINDLY PAY YOUR AMC DUES BY 30th Nov 2026, IF YOU HAD ALREADY PAID PLEASE IGNORE THIS..",
  "FOR \"BSDA ACCOUNTS\" PLEASE CONTACT YOUR NEAREST BRANCH OF MEHTA EQUITIES PRIVATE LTD.,.",
  "ANY DISCREPANCY OR QUERY IN THE STATEMENT PLEASE CONTACT WITH MEHTA EQUITIES PRIVATE LIMITED - ON CONTACT:  022-",
  "61507174/75/73/59 OR EMAIL US ON dp@mehtagroup.in.",
  "This is computer generated statement and hence it does not require any signature.",
  "Run Date  02/12/2026  Run Time  13:11:14  Page No  5/5"
];
var TEXT = LINES.join('\n');
var D = C.parsePlainText(TEXT);
function by(isin) { return D.filter(function (d) { return d.isin === isin; })[0]; }

check('ISIN check digit (Luhn): equity, ETF (INF), bond (INE...07AE0); invalid ones rejected', function () {
  ['INE742F01042', 'INF109KB15Y7', 'INE217K07AE0', 'INE256A01028', 'INE1CLE01013', 'US0378331005'].forEach(function (i) { assert.ok(C.isinCheck(i), i); });
  ['INE742F01043', 'U65990MH1994P', 'AAACR4143C', '1201370000999999', 'INE742F0104'].forEach(function (i) { assert.ok(!C.isinCheck(i), i); });
});

check('statement is recognised as a DP holding statement', function () { assert.ok(C.looksLikeHoldingStatement(TEXT)); });

check('only security rows: 18 free ISIN rows + 2 pledge rows merged = 18 holdings', function () {
  assert.strictEqual(D.length, 18);
  D.forEach(function (d) { assert.ok(C.isinCheck(d.isin), 'isin ' + d.isin); assert.ok(d.qty > 0 && d.value > 0 && d.ltp > 0, d.isin); });
});

check('address, contact, header, Total / Grand Total, notes and page footer lines never become holdings', function () {
  var junk = /address|sample tower|city garden|main road|surat|gujarat|pin|tel|phone|fax|email|client|bo id|type|category|branch|family|holder|nominee|total|run date|page|notes|kindly|discrepancy|mehta|lodha|pan|cin|value calculated|fees/i;
  D.forEach(function (d) { assert.ok(!junk.test(d.name), 'junk name: ' + d.name); });
  [395001, 9000000000, 1201370000999999, 2261507100, 400018, 903, 2026, 14].forEach(function (q) {
    assert.ok(!D.some(function (d) { return d.qty === q && !d.isin; }), 'junk qty ' + q);
  });
  assert.ok(!D.some(function (d) { return !d.isin; }));
});

check('quantity / rate (current price) / value per row; symbol = ISIN; avg price left empty', function () {
  var a = by('INE742F01042');
  assert.strictEqual(a.qty, 20); near(a.ltp, 1869); near(a.value, 37380); assert.strictEqual(a.symbol, 'INE742F01042'); assert.strictEqual(a.avgPrice, 0);
  assert.strictEqual(a.name, 'ADANI PORTS'); assert.strictEqual(a.type, 'stock');
  var b = by('INE257A01026'); assert.strictEqual(b.qty, 650); near(b.ltp, 446); near(b.value, 289900);   // "BHARAT HEAVY - EQ 2"
  var c = by('INE242C01024'); assert.strictEqual(c.qty, 300); near(c.ltp, 456.9);                        // "ANANT RAJ -EQ RS 2"
});

check('names with numbers: ICICI BHARAT 22 ETF, NETWORK 18 MEDIA, REL HOME 9.05 030122 (bond)', function () {
  var e = by('INF109KB15Y7'); assert.strictEqual(e.qty, 1500); near(e.value, 179220); assert.strictEqual(e.name, 'ICICI BHARAT 22 ETF'); assert.strictEqual(e.type, 'stock');
  var n = by('INE870H01013'); assert.strictEqual(n.qty, 200); near(n.ltp, 24.95);
  var r = by('INE217K07AE0'); assert.strictEqual(r.qty, 60); near(r.ltp, 280.01); near(r.value, 16800.6); assert.strictEqual(r.name, 'REL HOME 9.05 030122');
});

check('page 5 rows (ZEE ENTERTAINMENT in another column) and page 2-4 merged headers', function () {
  var z = by('INE256A01028'); assert.ok(z && z.qty === 200 && /ZEE ENTERTAINMENT/.test(z.name)); near(z.value, 13548);
  assert.ok(by('INE361B01024') && by('INE976G01028') && by('INE1CLE01013') && by('INE520A01027'));
  // the PDF's table extract puts the name in a different cell: pipes / tabs / empty cells
  var alt = C.parseDematStatement('Holding Statement\nINE256A01028 | | ZEE ENTERTAINMENT-EQ | | 200.000 | 67.74 | 13548.00\nINE205A01025\tVEDANTA LTD-EQ RE1/-\t\t\t150.000\t243.60\t36540.00');
  assert.strictEqual(alt.length, 2); assert.strictEqual(alt[0].qty, 200); assert.ok(/ZEE/.test(alt[0].name)); assert.strictEqual(alt[1].qty, 150);
});

check('Pledge Balance is still owned: added to the same holding (JIO 350+250, RELIANCE 480+500), note "includes pledged"', function () {
  var j = by('INE758E01017'), r = by('INE002A01018');
  assert.strictEqual(j.qty, 600); assert.strictEqual(j.pledged, 250); near(j.value, 78207.5 + 55862.5); near(j.ltp, 223.45); assert.ok(/includes pledged/.test(j.notes));
  assert.strictEqual(r.qty, 980); assert.strictEqual(r.pledged, 500); near(r.value, 657600 + 685000); assert.ok(/includes pledged/.test(r.notes));
  assert.strictEqual(D.filter(function (d) { return d.isin === 'INE758E01017'; }).length, 1);
  assert.ok(!by('INE742F01042').pledged && !by('INE742F01042').notes);
});

check('totals match the statement lines (Total + Total = Grand Total)', function () {
  var qty = D.reduce(function (a, d) { return a + d.qty; }, 0), val = D.reduce(function (a, d) { return a + d.value; }, 0);
  var pq = D.reduce(function (a, d) { return a + (d.pledged || 0); }, 0);
  assert.strictEqual(qty, 7095); assert.strictEqual(pq, 750);
  near(val, 2967534.35); near(val - 740862.5, 2226671.85);
});

check('holder name / BO ID go to the statement meta (folder), never to a holding; DP letterhead PAN ignored; source = Mehta Equities', function () {
  var m = C.textMeta(TEXT);
  assert.strictEqual(m.holder, 'Sita Ram Sample'); assert.strictEqual(m.boid, '1201370000999999'); assert.strictEqual(m.depository, 'CDSL');
  assert.strictEqual(m.asOn, '02/12/2026'); assert.ok(!m.pan, 'company PAN taken as holder PAN: ' + m.pan);
  assert.strictEqual(C.detectSource('statement.pdf', TEXT), 'Mehta Equities');   // not "ICICI Direct" from the ICICI BANK-EQ row
});

check('generic DP formats: serial no., settlement id, name before ISIN, comma numbers', function () {
  var t = ['Statement of Holdings as on 30-11-2026', 'DP ID : IN300214  Client ID : 12345678',
    'Sr ISIN Security Settlement Free Pledged Rate Value', '1 INE002A01018 RELIANCE INDUSTRIES LTD 2425123 10 1,370.00 13,700.00',
    'TATA CONSULTANCY SERVICES LTD INE467B01029 5 2,615.50 13,077.50', 'Total 15 26,777.50', 'Address: 12, MG Road, Pune 411001 Tel 9876543210'].join('\n');
  var d = C.parsePlainText(t);
  assert.strictEqual(d.length, 2);
  assert.strictEqual(d[0].isin, 'INE002A01018'); assert.strictEqual(d[0].qty, 10); assert.strictEqual(d[0].name, 'RELIANCE INDUSTRIES'); near(d[0].ltp, 1370);
  assert.strictEqual(d[1].isin, 'INE467B01029'); assert.strictEqual(d[1].qty, 5); assert.ok(/TATA CONSULTANCY/.test(d[1].name));
});

check('CAS / folio statements and plain pasted lines keep the old parser', function () {
  assert.ok(!C.looksLikeHoldingStatement('Consolidated Account Statement\nFolio No: 123/45'));
  var p = C.parsePlainText('RELIANCE 10 2500\nTCS qty 5 @ 3500');
  assert.strictEqual(p.length, 2); assert.strictEqual(p[0].symbol, 'RELIANCE'); assert.strictEqual(p[0].avgPrice, 2500);
});

check('an ETF held in demat (INF ISIN as symbol) stays a stock, not a mutual fund', function () {
  assert.ok(!M.stockIsMf({ type: 'stock', symbol: 'INF109KB15Y7', isin: 'INF109KB15Y7', name: 'ICICI BHARAT 22 ETF', qty: 1500 }));
  assert.strictEqual(C.guessType({ isin: 'INF109KB15Y7', name: 'ICICI BHARAT 22 ETF' }), 'stock');
  assert.strictEqual(C.guessType({ isin: 'INF109K01Z48', name: 'ICICI Prudential Bluechip Fund' }), 'mf');
  assert.ok(M.stockIsMf({ type: 'stock', symbol: 'INF109K01Z48', isin: 'INF109K01Z48', name: 'ICICI Prudential Bluechip Fund - Direct Plan - Growth', qty: 10 }));
});

if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all passed');
