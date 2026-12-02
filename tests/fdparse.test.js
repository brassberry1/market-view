/* node tests/fdparse.test.js — FD receipt text parser checks (Union Bank of India receipts, 2.8.0 + 2.8.1 fixes).
 * OCR runs on the phone (tesseract); here we feed OCR-like text of the same receipt in the layouts tesseract produces. */
'use strict';
var assert = require('assert');
var FP = require('../js/fdparse.js');

var BLOCK = [ // page-segmentation "auto" (block mode): two-column header, then the table row by row
  'Union Bank of India',
  'A Government of India Undertaking',
  'FIXED DEPOSIT DETAILS',
  'Name : INDRA DEVI DUGAR Mobile No : 919435541212',
  'Address : CO VIMAL SINGH Nominee Name : RAJIV DUGAR',
  'DUGAR MADHUKUNJ',
  'Email Id : Branch Name : GUWAHATI MAIN',
  'City : GUWAHATI Type of FD : DRIC-DEP.',
  'REINVEST.CERT.',
  'Pin : 781001 FD Account No : 300103030069292',
  'Maturity Amount | INR 471968.00',
  'Tenure | 2 Years',
  'Maturity Date | 05 Feb 2027',
  'Interest Rate | 7.1 %P.A',
  'Start Date | 05 Feb 2025'
].join('\n');

var SPARSE = [ // sparse mode (psm 11): every cell on its own line, labels column first, then values
  'Name', ': INDRA DEVI DUGAR', 'Mobile No', ': 919435541212', 'Pin', ': 781001', 'FD Account No', ': 300103030069292',
  'Maturity Amount', 'Tenure', 'Maturity Date', 'Interest Rate', 'Start Date',
  'INR 471968.00', '2 Years', '05 Feb 2027', '7.1 %P.A', '05 Feb 2025'
].join('\n');

var WRAPPED = [ // what produced the bug: "Maturity Amount" followed by the date column before the amount
  'Maturity Amount Tenure Maturity Date 05 Feb 2027 Interest Rate 7.1 %P.A',
  'Start Date 05 Feb 2025 INR 471968.00 2 Years',
  'Pin : 781001 Mobile No : 919435541212 FD Account No : 300103030069292'
].join('\n');

var COMMAS = 'Principal Amount : Rs. 4,10,000.00\nMaturity Value : ₹ 4,71,968\nRate of Interest 7.10%\nDeposit Date 05/02/2025 Maturity Date 05/02/2027';

function near(a, b, tol) { return Math.abs(a - b) <= tol; }
var fails = 0;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.message); } }

[['block layout', BLOCK], ['sparse / column layout', SPARSE], ['wrapped row (2.7.9 bug)', WRAPPED], ['sparse + block combined (app second pass)', SPARSE + '\n' + BLOCK]].forEach(function (c) {
  var r = FP.parseFdText(c[1]);
  check(c[0] + ': maturity amount 471968', function () { assert.strictEqual(r.maturityAmount, 471968); });
  check(c[0] + ': principal derived ≈ 4.10 L', function () { assert.ok(r.principalDerived, 'principal should be derived'); assert.ok(near(r.principal, 410000, 1500), 'got ' + r.principal); });
  check(c[0] + ': rate 7.1', function () { assert.strictEqual(r.rate, 7.1); });
  check(c[0] + ': dates and tenure', function () {
    assert.strictEqual(r.startDate.toDateString(), new Date(2025, 1, 5).toDateString());
    assert.strictEqual(r.maturityDate.toDateString(), new Date(2027, 1, 5).toDateString());
    assert.strictEqual(r.tenureMonths, 24);
  });
  if (/Union Bank/.test(c[1])) check(c[0] + ': bank', function () { assert.strictEqual(r.bank, 'Union Bank of India'); });
  console.log('     -> principal ' + r.principal + ', maturity ' + r.maturityAmount + ', rate ' + r.rate + ', fdNo ' + r.fdNo);
});
var rc = FP.parseFdText(COMMAS);
check('Indian commas + Rs/₹: principal 410000', function () { assert.strictEqual(rc.principal, 410000); assert.ok(!rc.principalDerived); });
check('Indian commas + Rs/₹: maturity 471968', function () { assert.strictEqual(rc.maturityAmount, 471968); });
check('years, PIN, phone and account numbers are never amounts', function () {
  var r = FP.parseFdText('Maturity Amount 2027\nPin 781001\nMobile No 919435541212\nFD Account No 300103030069292');
  assert.strictEqual(r.maturityAmount, undefined);
  assert.strictEqual(r.principal, undefined);
});
check('amount below ₹1,000 rejected', function () { assert.ok(isNaN(FP.findAmount('Maturity Amount : 999', /maturity amount/i))); });

// ---- 2.8.1: Union Bank "Term Deposit Advice" (Fresh Renewal) phone screenshot, values light grey italic in a table
// whose header row sits above the value row. UB_APP is what the app's pipeline read with the bundled tesseract.js
// (lib/ocr, eng) on the real screenshot: page pass on the upscaled + stretched image, then the value row cell by cell.
var UB_APP = [
  '10:17  © A', '{ 21785XXXX_Deposi...', 'gloaat do in, Union Bank', 'Advice Copy', 'Term Depo Advice',
  'Date: 2026-11-30                                                                         - Transferaable', 'Fresh Renewal',
  'Dear Sir/ Madam,', 'We have pleasure in confirming your deposit held with us, the details of which are as shown below.',
  'Your FD account no. 300103030069291 Please quote this is in all future correspondences.', 'Thank you for banking with us',
  'A. Customer Name/s         1)INDRA DEVI DUGAR         2) Mode of Operation:         3) Scheme:', 'aot',
  'CIF Number:                        Frequency of Interest          Credit Interest & maturity',
  '217850089                           Payment:                           proceeds to account no. :', '6.78 300102010014148',
  'Maturity Instructions:', 'Reverse Account:', 'NO. 300102010014 148', '300 103030068291        456 days O month 0 year',
  'B. Terms and Conditions for TDR', 'deposit. In case of auto renewal, the deposit will be renewed for the same duration for which it was originally',
  'kept, at the rate of interest prevailing on the date of renewal for that duration, if auto renewal instructions are',
  'FD table row: 30010006291 | 456 days 0 month 0 year | 67 | 1077107 __ | 2025-02-05 | 2027-08-06 | 1170146'
].join('\n');
// the same advice read from a PDF text layer / clean OCR: header row, then value row (column layout)
var UB_COLS = [
  'Union Bank of India', 'Advice Copy', 'Term Deposit Advice', 'Date: 2026-11-30 Non - Transferaable', 'Fresh Renewal',
  'Your FD account no. 300103030069291 Please quote this is in all future correspondences.',
  'A. Customer Name/s 1)INDRA DEVI DUGAR 2) Mode of Operation: 3) Scheme:', '001',
  'CIF Number: Frequency of Interest Credit Interest & maturity', '217850089 Payment: proceeds to account no. :', '6.7 & 300102010014148',
  'TDR a/c No. Tenure Interest Rate Principal Amt Value Date Maturity Date Maturity Value',
  '300103030069291 456 days 0 month 0 year 6.7 1077107 2025-02-05 2027-08-06 1170146'
].join('\n');
[['Union Bank advice, app OCR (screenshot)', UB_APP], ['Union Bank advice, header row + value row', UB_COLS]].forEach(function (c) {
  var r = FP.parseFdText(c[1]);
  check(c[0] + ': bank', function () { assert.strictEqual(r.bank, 'Union Bank of India'); });
  check(c[0] + ': holder', function () { assert.strictEqual(r.holder, 'INDRA DEVI DUGAR'); });
  check(c[0] + ': FD no', function () { assert.strictEqual(r.fdNo, '300103030069291'); });
  check(c[0] + ': principal 1077107 (printed, not derived)', function () { assert.strictEqual(r.principal, 1077107); assert.ok(!r.principalDerived); });
  check(c[0] + ': maturity value 1170146', function () { assert.strictEqual(r.maturityAmount, 1170146); });
  check(c[0] + ': rate 6.7', function () { assert.strictEqual(r.rate, 6.7); });
  check(c[0] + ': tenure 456 days', function () { assert.deepStrictEqual(r.tenurePrinted, { m: 0, d: 456 }); assert.strictEqual(r.tenureDays, 456); assert.strictEqual(r.tenureMonths, 0); });
  check(c[0] + ': maturity date 2027-08-06', function () { assert.strictEqual(r.maturityDate.toDateString(), new Date(2027, 7, 6).toDateString()); });
  // value date 2025-02-05 + 456 days = 2026-05-07, + 456 days = 2027-08-06: the advice covers the renewed term
  check(c[0] + ': value date kept, current term starts 2026-05-07', function () {
    assert.strictEqual(r.firstValueDate.toDateString(), new Date(2025, 1, 5).toDateString());
    assert.strictEqual(r.startDate.toDateString(), new Date(2026, 4, 7).toDateString());
  });
  check(c[0] + ': renewal flag', function () { assert.strictEqual(r.renewal, true); });
  check(c[0] + ': CIF + payout account', function () { assert.strictEqual(r.cif, '217850089'); assert.strictEqual(r.payoutAccount, '300102010014148'); });
  check(c[0] + ': letter date 2026-11-30 not used', function () { assert.notStrictEqual(r.startDate.toDateString(), new Date(2026, 10, 30).toDateString()); });
});
check('table row: ISO / yyyymmdd dates, dropped decimal point', function () {
  var t = FP.parseTableRow('| 2001003006929! | 456 dmys Omonthoyesr | 67 | 1077107 | 20250205 | 20270806 | 1170146');
  assert.strictEqual(t.principal, 1077107); assert.strictEqual(t.maturityAmount, 1170146); assert.strictEqual(t.rate, 6.7);
  assert.strictEqual(t.startDate.toDateString(), new Date(2025, 1, 5).toDateString()); assert.strictEqual(t.maturityDate.toDateString(), new Date(2027, 7, 6).toDateString());
  assert.deepStrictEqual(t.tenure, { m: 0, d: 456 });
});
check('rate tokens', function () { assert.strictEqual(FP.rateOf('6.7'), 6.7); assert.strictEqual(FP.rateOf('67'), 6.7); assert.strictEqual(FP.rateOf('675'), 6.75); assert.strictEqual(FP.rateOf('6&7'), 6.7); assert.ok(isNaN(FP.rateOf('1077107'))); });
check('terms text "in case of auto renewal" alone is not a renewal advice', function () { assert.ok(!FP.parseFdText('In case of auto renewal, the deposit will be renewed for the same duration.').renewal); });
check('maturity instruction wordings (2.8.3)', function () {
  var M = function (x) { return FP.parseFdText(x).maturityInstr; };
  assert.strictEqual(M('Maturity Instruction : Auto Renewal'), 'renew');
  assert.strictEqual(M('Maturity Instructions: Credit to SB A/c'), 'withdraw');
  assert.strictEqual(M('Auto Renewal : Yes'), 'renew');
  assert.strictEqual(M('Auto Renewal Flag: N'), 'withdraw');
  assert.strictEqual(M('On Maturity : Renew principal and interest'), 'renew');
  assert.strictEqual(M('At maturity - Pay to savings account'), 'withdraw');
  assert.strictEqual(M('Mode of renewal: Auto'), 'renew');
  assert.strictEqual(M('In case of auto renewal, the deposit will be renewed for the same duration.'), undefined);
});
console.log(fails ? fails + ' check(s) failed' : 'all checks passed');
process.exit(fails ? 1 : 0);
