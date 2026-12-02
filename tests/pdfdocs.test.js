/* node tests/pdfdocs.test.js — 2.10.0 Downloads: PDF data building (doc specs), masking, ZIP. */
'use strict';
var assert = require('assert');
var P = require('../js/pdfdocs.js');
var fails = 0;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.stack.split('\n').slice(0, 3).join(' | ')); } }
var now = Date.UTC(2026, 10, 30, 6, 0);
var S = {
  persons: [
    { id: 'pR', name: 'Rajiv Dugar', entity: 'Individual', relation: 'Self', color: '#3d6bff', profile: { fullName: 'Rajiv Kumar Dugar', pan: 'ABCDE1234F', aadhaar: '1234 5678 9012', dob: '1974-03-30', phone: '9800000000', banks: [{ bank: 'HDFC Bank', acct: '50100123456789', ifsc: 'HDFC0000001' }], demats: [{ broker: 'Angel One', clientId: 'R123456', boId: '1203320012345678', dp: 'CDSL' }], nominee: { name: 'Priya Dugar', relation: 'Spouse', share: '100' } } },
    { id: 'pI', name: 'Indra Devi Dugar', entity: 'Individual', relation: 'Mother', color: '#e84393', profile: {} },
    { id: 'pX', name: 'Empty Person', entity: 'Individual', profile: {} }],
  members: [
    { id: 'mA', name: 'Rajiv Dugar · Angel One', personId: 'pR', kind: 'demat', broker: 'Angel One' },
    { id: 'mI', name: 'Indra Devi Dugar IFA Planet', personId: 'pI', kind: 'mf', broker: 'IFA Planet' },
    { id: 'mF', name: 'Indra Devi Dugar FD', personId: 'pI', kind: 'fd', broker: '' }],
  holdings: [
    { id: 's1', type: 'stock', memberId: 'mA', symbol: 'TCS', exchange: 'NSE', name: 'TCS', qty: 10, avgPrice: 3000, position: 'long', source: 'Angel One', buyDate: '2023-01-02' },
    { id: 'f1', type: 'mf', memberId: 'mA', msId: '0P0001RK6R', schemeCode: '152082', name: 'HDFC Pharma and Healthcare Fund - Direct Plan - Growth Option', units: 1234.567, invested: 15000, folio: '', source: 'Angel One', buyDate: '2024-01-10' },
    { id: 'f2', type: 'mf', memberId: 'mI', schemeCode: '122639', name: 'Parag Parikh Flexi Cap Fund Direct Growth', units: 400, invested: 25000, folio: '12345678/90', buyDate: '2022-05-01' },
    { id: 'f3', type: 'mf', memberId: 'mI', schemeCode: '122639', name: 'Parag Parikh Flexi Cap Fund Direct Growth', units: 100, invested: 9000, folio: '91234567' },
    { id: 'd1', type: 'fd', memberId: 'mF', bank: 'Union Bank of India', bankShort: 'Union Bank', fdNo: '300103030069293', principal: 546000, rate: 7.8, startDate: '2025-02-05', tenureMonths: 15, tenureDays: 2, compounding: 'quarterly', maturityAmount: 601609, nominee: 'Rajiv Dugar', maturityInstr: 'renew' },
    { id: 'd2', type: 'fd', memberId: 'mF', bank: 'SBI', principal: 100000, rate: 7, startDate: '2023-01-01', tenureMonths: 12, compounding: 'quarterly', fdStatus: 'closed', closedDate: '2024-01-01' },
    { id: 'o1', type: 'other', subtype: 'ppf', memberId: 'mA', name: 'PPF SBI', invested: 500000, currentValue: 620000 }],
  settings: {}
};
var env = { S: S, quotes: { 'TCS.NS': { price: 3412, prevClose: 3380, time: now - 600000, ts: now } }, navs: { '152082': { nav: 18.04, date: '27-11-2026', house: 'HDFC Mutual Fund' }, '122639': { nav: 88.4, date: '27-11-2026', house: 'PPFAS Mutual Fund' } }, stats: {}, now: now, docs: [{ id: 'x', name: 'FD receipt.jpg', type: 'image/jpeg', size: 204800, personId: 'pI', holdingId: 'd1', added: now }, { id: 'y', name: 'old.pdf', personId: 'pI', trashAt: 1 }] };
function flat(d) { return JSON.stringify(d.blocks); }

check('masking keeps the last 4 only', function () {
  assert.strictEqual(P.mask('123456789012'), 'XXXX XXXX 9012'); assert.strictEqual(P.mask('1234 5678 9012'), 'XXXX XXXX 9012');
  assert.strictEqual(P.mask('50100123456789'), 'XXXXXXXXXX6789'); assert.strictEqual(P.maskPan('ABCDE1234F'), 'ABXXXXX34F'.replace('34F', '34F'));
  assert.strictEqual(P.mask(''), '—');
});
check('catalog lists profiles, statements, every report and the documents index', function () {
  var c = P.catalog(env, { type: 'family' }), ids = c.map(function (x) { return x.id; });
  ['family', 'person:pR', 'person:pI', 'mf', 'fd', 'stocks', 'other', 'all', 'docs', 'report:networth', 'report:sector', 'report:nottrading', 'report:newlist', 'report:events', 'report:tax', 'report:fdladder', 'report:mcap', 'report:insights'].forEach(function (i) { assert.ok(ids.indexOf(i) >= 0, i); });
  assert.ok(ids.indexOf('person:pX') < 0, 'empty person skipped');
  c.forEach(function (it) { var d = it.build(); assert.ok(d && d.title && d.blocks.length && /\.pdf$/.test(d.file), it.id); });
  var c2 = P.catalog(env, { type: 'person', id: 'pI' }).map(function (x) { return x.id; });
  assert.ok(c2.indexOf('person:pI') >= 0 && c2.indexOf('person:pR') < 0);
});
check('family profile: persons, net worth split, folders & brokers, masked IDs', function () {
  var d = P.familyProfile(env, { type: 'family' }), s = flat(d);
  assert.strictEqual(d.title, 'Family profile'); assert.strictEqual(d.who, 'Whole family');
  assert.ok(s.indexOf('Rajiv Dugar') >= 0 && s.indexOf('Indra Devi Dugar') >= 0 && s.indexOf('Angel One') >= 0 && s.indexOf('IFA Planet') >= 0);
  assert.ok(s.indexOf('ABCDE1234F') < 0 && s.indexOf('ABXXXXX34F') >= 0, 'PAN masked');
  assert.ok(s.indexOf('5678 9012') < 0 && s.indexOf('XXXX XXXX 9012') >= 0, 'Aadhaar masked');
  assert.ok(/₹/.test(s), 'rupee sign used');
  assert.ok(/Dugar-family-profile-whole-family-2026-11-30\.pdf/.test(d.file), d.file);
});
check('whole-family profile includes complete masked profiles and every holding', function () {
  var s2 = JSON.parse(JSON.stringify(S));
  for (var i = 0; i < 15; i++) s2.holdings.push({ id: 'extra' + i, type: 'stock', memberId: 'mA', symbol: 'EXTRA' + i, name: 'Extra ' + i, qty: 1, avgPrice: 10, position: 'long' });
  var d = P.familyProfile({ S: s2, quotes: {}, navs: {}, stats: {}, now: now }, { type: 'family' }), s = flat(d);
  assert.ok(s.indexOf('Bank accounts') >= 0 && s.indexOf('Demat / broker accounts') >= 0 && s.indexOf('Nominee') >= 0);
  assert.ok(s.indexOf('XXXXXXXXXX6789') >= 0 && s.indexOf('50100123456789') < 0);
  for (var j = 0; j < 15; j++) assert.ok(s.indexOf('EXTRA' + j) >= 0, 'includes stock ' + j);
  assert.ok(d.blocks.some(function (b) { return b.type === 'chart' && /asset class/.test(b.title); }));
});
check('Excel data sheets include the full report tables and chart values', function () {
  var d = P.familyProfile(env, { type: 'family' }), sheets = P.excelSheets([d]), s = JSON.stringify(sheets);
  assert.strictEqual(sheets.length, 1);
  assert.ok(s.indexOf('Net worth by person') >= 0 && s.indexOf('HDFC Pharma') >= 0 && s.toLowerCase().indexOf('portfolio value by asset class') >= 0);
  assert.ok(s.indexOf('XXXX XXXX 9012') >= 0 && s.indexOf('1234 5678 9012') < 0);
});
check('person doc: bank / demat numbers masked, all asset classes', function () {
  var s = flat(P.personDoc(env, 'pR'));
  assert.ok(s.indexOf('50100123456789') < 0 && s.indexOf('XXXXXXXXXX6789') >= 0);
  assert.ok(s.indexOf('1203320012345678') < 0 && s.indexOf('Priya Dugar') >= 0);
  assert.ok(s.indexOf('TCS') >= 0 && s.indexOf('HDFC Pharma') >= 0 && s.indexOf('PPF SBI') >= 0);
});
check('MF statement: folio column, grouped by person, folio summary, totals', function () {
  var d = P.mfDoc(env, { type: 'family' }), tb = d.blocks.filter(function (b) { return b.type === 'table'; });
  var main = tb[0];
  assert.strictEqual(main.head[1], 'Folio no. / broker'); // 2.11.0: broker / platform under the folio
  var data = main.rows.filter(function (r) { return Array.isArray(r); });
  assert.strictEqual(data.length, 3);
  assert.deepStrictEqual(data.map(function (r) { return r[1].split('\n')[0]; }).sort(), ['12345678/90', '91234567', '—']);
  assert.deepStrictEqual(data.map(function (r) { return r[1].split('\n')[1]; }).sort(), ['Angel One', 'IFA Planet', 'IFA Planet']);
  assert.ok(main.rows.some(function (r) { return r.group && r.c[0] === 'Indra Devi Dugar'; }));
  assert.ok(main.rows.some(function (r) { return r.sub; }), 'person subtotal for 2 schemes');
  var pp = data.filter(function (r) { return r[1].split('\n')[0] === '12345678/90'; })[0];
  assert.strictEqual(pp[6].t, '₹35,360'); assert.strictEqual(pp[7].tone, 'gain'); assert.ok(/%$/.test(pp[9].t), 'XIRR shown');
  assert.ok(/Total · 3 schemes/.test(main.foot[0]));
  var folio = tb[1]; assert.strictEqual(folio.head[1], 'Folio no.'); assert.ok(folio.rows.some(function (r) { return r[1] === 'Not recorded'; }));
  assert.ok(/1 scheme\(s\) have no folio/.test(flat(d)));
  // 2.13.1: folio summary follows the person > folio order of the scheme table
  assert.deepStrictEqual(folio.rows.map(function (r) { return r[0] + ' ' + r[1]; }), ['Indra Devi Dugar 12345678/90', 'Indra Devi Dugar 91234567', 'Rajiv Dugar Not recorded']);
  // schemes without a folio from different fund houses are not merged into one row
  var s2 = JSON.parse(JSON.stringify(S)); s2.holdings.push({ id: 'f4', type: 'mf', memberId: 'mA', schemeCode: '122639', name: 'Parag Parikh Flexi Cap Fund Direct Growth', units: 10, invested: 800, folio: '' });
  var f2 = P.mfDoc({ S: s2, quotes: {}, navs: env.navs, stats: {}, now: now }, { type: 'family' }).blocks.filter(function (b) { return b.type === 'table'; })[1];
  var nr = f2.rows.filter(function (r) { return r[0] === 'Rajiv Dugar' && r[1] === 'Not recorded'; });
  assert.deepStrictEqual(nr.map(function (r) { return r[2] + ' ' + r[3]; }).sort(), ['HDFC Mutual Fund 1', 'PPFAS Mutual Fund 1']);
});
check('FD statement: bank, FD no, holder, nominee, maturity, status, renewal; redeemed listed apart', function () {
  var d = P.fdDoc(env, { type: 'family' }), tb = d.blocks.filter(function (b) { return b.type === 'table'; });
  var act = tb[0].rows.filter(function (r) { return Array.isArray(r); });
  assert.strictEqual(act.length, 1);
  assert.deepStrictEqual(act[0].slice(0, 4), ['Union Bank of India', '300103030069293', 'Indra Devi Dugar', 'Rajiv Dugar']);
  assert.strictEqual(act[0][4].t, '₹5,46,000'); assert.strictEqual(act[0][8].t, '₹6,01,609'); assert.ok(/Auto renewal/.test(act[0][10]));
  assert.ok(/Redeemed/.test(flat(d)));
  assert.ok(tb[1].rows[0][3].t === 'Above ₹5 L', 'DICGC flag');
});
check('reports build for a sub-folder scope', function () {
  P.REPORTS.forEach(function (r) { var d = P.reportDoc(env, { type: 'folder', id: 'mA' }, r.id); assert.ok(d.blocks.length, r.id); assert.ok(/Rajiv Dugar > /.test(d.who), d.who); });
  var nw = flat(P.reportDoc(env, { type: 'family' }, 'networth')); assert.ok(nw.indexOf('By sub-folder') >= 0);
});
check('documents index skips trashed files and links FD receipts', function () {
  var d = P.docsIndex(env, { type: 'family' }), t = d.blocks.filter(function (b) { return b.type === 'table'; })[0];
  assert.strictEqual(t.rows.length, 1); assert.ok(/^FD Union Bank of India/.test(t.rows[0][3]));
});
check('clean(): text is safe for the embedded font', function () {
  assert.strictEqual(P.clean('Rajiv › Angel 🏦 ₹5 L ✓'), 'Rajiv > Angel ₹5 L Yes');
});
check('zip: valid archive (crc, names)', function () {
  assert.strictEqual(P.crc32(Buffer.from('hello')), 0x3610a686);
  var z = P.zip([{ name: 'a.pdf', data: new Uint8Array(Buffer.from('%PDF-1.3 a')) }, { name: 'b ₹.pdf', data: new Uint8Array(Buffer.from('%PDF-1.3 bb')) }], now);
  require('fs').writeFileSync('/tmp/t/pdfdocs-test.zip', Buffer.from(z));
  var r = require('child_process').execSync("python3 -c \"import zipfile;z=zipfile.ZipFile('/tmp/t/pdfdocs-test.zip');print(z.testzip(),[(i.filename,z.read(i).decode()) for i in z.infolist()])\"").toString();
  assert.ok(/None \[\('a.pdf', '%PDF-1.3 a'\), \('b ₹.pdf', '%PDF-1.3 bb'\)\]/.test(r), r);
});
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
