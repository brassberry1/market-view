/* node tests/accountimport.test.js — 2.14.2: account details read from a holding statement (holder, BO ID, DP,
   address, phone, e-mail, PAN, holder type, joint holders, nominee, branch, as-on date) and filled into a new or
   existing person / sub-folder without overwriting anything. All names, ids, addresses and numbers are fake. */
'use strict';
var assert = require('assert');
var C = require('../js/core.js');
var fails = 0;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.stack.split('\n').slice(0, 3).join(' | ')); } }

// pdf.js lines of a CDSL DP holding statement (same layout as a Mehta Equities statement; fake data)
var PDF = [
  'SAMPLE EQUITIES PRIVATE LIMITED',
  '12, Fake Tower, Test Road, Mumbai , Maharashtra , Pin : 400001',
  'I.T. Pan : AAACZ9999Z,  CIN : U00000MH2000PTC000000,',
  'Tel. Phone : 02200000000,  Fax : 022-00000001,  Email : info@sample-dp.example,  Web Site : www.sample-dp.example',
  'Holding Statement',
  'Client Name  Asha Rani Testwala',
  'Client Bo Id  1299990000123456  Holding As On  15/11/2026',
  'Address  FLAT 7 TEST RESIDENCY  Type  INDIVIDUAL / Resident',
  'NEAR DEMO PARK  Sub Type  Individual-Resident / Ordinary',
  'SAMPLE NAGAR  Client Status  Active',
  'Gujarat, India, AHMEDABAD, Pin : 380000  Ld Code  Z12345',
  'Tel No. 9000011111  Category  Regular BO / Non House Beneficiary',
  'Email : asha.test@example.com  PAN  ABCPT1234Q',
  'Second Holder  Ravi Kumar Testwala  Third Holder',
  'Branch  Z12  Family  Z12',
  'Nominee Register Status : Yes',
  'ISIN Code  Scrip Name  Settlement Id  Quantity  Rate  Value',
  'Holding Description  Free Balance',
  'INE742F01042  ADANI PORTS -EQ 2/-  20.000  1869.00  37380.00',
  'INE009A01021  INFOSYS LTD-EQ 5/-  100.000  1177.60  117760.00',
  'Run Date  15/11/2026  Run Time  10:00:00  Page No  1/1'
].join('\n');

check('PDF: account details from the block under the letterhead', function () {
  var m = C.textMeta(PDF);
  assert.strictEqual(m.holder, 'Asha Rani Testwala');
  assert.strictEqual(m.boid, '1299990000123456');
  assert.strictEqual(m.dpId, '12999900'); assert.strictEqual(m.dpClientId, '00123456'); assert.strictEqual(m.depository, 'CDSL');
  assert.strictEqual(m.dpName, 'Sample Equities Private Limited');
  assert.strictEqual(m.address, 'FLAT 7 TEST RESIDENCY\nNEAR DEMO PARK\nSAMPLE NAGAR\nGujarat, India, AHMEDABAD, Pin : 380000');
  assert.strictEqual(m.phone, '9000011111');
  assert.strictEqual(m.email, 'asha.test@example.com');
  assert.strictEqual(m.pan, 'ABCPT1234Q');
  assert.strictEqual(m.holderType, 'Individual / Resident');
  assert.strictEqual(m.accountStatus, 'Active');
  assert.strictEqual(m.secondHolder, 'Ravi Kumar Testwala'); assert.strictEqual(m.thirdHolder, '');
  assert.strictEqual(m.nominee, 'Yes');
  assert.strictEqual(m.branch, 'Z12');
  assert.strictEqual(m.clientId, 'Z12345');
  assert.strictEqual(m.asOn, '15/11/2026');
});
check('PDF: the DP letterhead PAN / phone / e-mail are never the holder\'s', function () {
  var noBlock = PDF.replace('Email : asha.test@example.com  PAN  ABCPT1234Q\n', '').replace('Tel No. 9000011111', 'Tel No.');
  var m = C.textMeta(noBlock);
  assert.ok(!m.pan, 'pan ' + m.pan); assert.ok(!m.email, 'email ' + m.email); assert.ok(!m.phone, 'phone ' + m.phone);
  assert.ok(!/AAACZ9999Z|sample-dp|02200000000/.test(JSON.stringify(m)));
  assert.strictEqual(m.address.split('\n').length, 4);
});
check('CSV / XLSX header lines fill the same fields', function () {
  var csv = 'Client Name,Asha Rani Testwala\nBO ID,1299990000123456\nDP / Broker,Sample Equities Private Limited (CDSL DP 12999900)\nHolding As On,15/11/2026\n' +
    'Address,"FLAT 7 TEST RESIDENCY\nNEAR DEMO PARK\nSAMPLE NAGAR"\nTel No,9000011111\nEmail,asha.test@example.com\nPAN,ABCPT1234Q\nType,INDIVIDUAL / Resident\nLd Code,Z12345\nSecond Holder,\nThird Holder,\nNominee Register Status,No\nBranch,Z12\n\n' +
    'Symbol,ISIN,Scrip Name,Quantity,Market Rate,Market Value\nINE742F01042,INE742F01042,ADANI PORTS,20,1869.00,37380.00\nINE009A01021,INE009A01021,INFOSYS,100,1177.60,117760.00\n';
  var rows = C.parseCSV(csv, C.detectDelimiter(csv)), t = C.tableAuto(rows), m = C.sheetMeta(rows, t.headerIdx);
  assert.strictEqual(t.drafts.length, 2);
  assert.strictEqual(m.holder, 'Asha Rani Testwala'); assert.strictEqual(m.boid, '1299990000123456'); assert.strictEqual(m.dpName, 'Sample Equities Private Limited');
  assert.strictEqual(m.address, 'FLAT 7 TEST RESIDENCY\nNEAR DEMO PARK\nSAMPLE NAGAR');
  assert.strictEqual(m.phone, '9000011111'); assert.strictEqual(m.email, 'asha.test@example.com'); assert.strictEqual(m.pan, 'ABCPT1234Q');
  assert.strictEqual(m.nominee, 'No'); assert.strictEqual(m.clientId, 'Z12345'); assert.strictEqual(m.branch, 'Z12'); assert.strictEqual(m.holderType, 'Individual / Resident');
});
check('NSDL: DP ID + Client ID lines give the BO ID', function () {
  var t = 'Statement of Holding\nName  Mohan Fake Lal\nDP ID  IN300999  Client ID  10000001\nMobile No : 9000022222\nISIN  Security  Qty\nINE742F01042  ADANI PORTS  10';
  var m = C.textMeta(t);
  assert.strictEqual(m.holder, 'Mohan Fake Lal'); assert.strictEqual(m.boid, 'IN30099910000001'); assert.strictEqual(m.depository, 'NSDL'); assert.strictEqual(m.phone, '9000022222');
});

function state() {
  return { persons: [{ id: 'p_r', name: 'Ramesh Testwala', profile: {} }, { id: 'p_a', name: 'Asha Rani Testwala', profile: { phone: '9888800000' } }],
    members: [{ id: 'm_r', name: 'Ramesh Testwala · Sample Equities', personId: 'p_r', broker: 'Sample Equities' }, { id: 'm_a', name: 'Asha Rani Testwala · Upstox', personId: 'p_a', broker: 'Upstox' }], holdings: [] };
}
check('match: no one with that name -> create (a shared surname is not a match)', function () {
  var meta = C.textMeta(PDF), st = state(); st.persons.splice(1, 1); st.members.splice(1, 1);
  var r = C.matchAccount(st, meta, 'Sample Equities');
  assert.strictEqual(r.person, null); assert.strictEqual(r.folder, null);
});
check('match: exact name + broker; BO ID first; another BO ID at the same broker is a new folder', function () {
  var meta = C.textMeta(PDF), st = state();
  var r = C.matchAccount(st, meta, 'Sample Equities');
  assert.strictEqual(r.person.id, 'p_a'); assert.strictEqual(r.folder, null, 'Upstox folder is another broker');
  st.members.push({ id: 'm_a2', name: 'Asha · Sample', personId: 'p_a', broker: 'Sample Equities' });
  r = C.matchAccount(st, meta, 'Sample Equities'); assert.strictEqual(r.folder.id, 'm_a2'); assert.strictEqual(r.folderBy, 'broker');
  st.members[2].boid = '1299990000999999';
  r = C.matchAccount(st, meta, 'Sample Equities'); assert.strictEqual(r.folder, null, 'different BO ID');
  st.members.push({ id: 'm_x', name: 'Renamed folder', personId: 'p_r', broker: 'Other', dpId: '12999900', dpClientId: '00123456' });
  r = C.matchAccount(st, meta, 'Sample Equities'); assert.strictEqual(r.folder.id, 'm_x'); assert.strictEqual(r.by, 'boid');
});
check('plan + apply on a new person / folder fills every field', function () {
  var meta = C.textMeta(PDF), rows = C.accountPlan(meta, 'Sample Equities', null, null);
  assert.ok(rows.every(function (r) { return r.state === 'new' && r.on; }));
  var p = { id: 'p1', name: 'Asha Rani Testwala', profile: {} }, m = { id: 'm1', personId: 'p1', broker: 'Sample Equities' };
  var n = C.applyAccountPlan(C.accountPlan(meta, 'Sample Equities', p, m), p, m);
  assert.ok(n >= 14, 'filled ' + n);
  assert.deepStrictEqual([p.profile.fullName, p.profile.phone, p.profile.email, p.profile.pan], ['Asha Rani Testwala', '9000011111', 'asha.test@example.com', 'ABCPT1234Q']);
  assert.strictEqual(p.profile.address.split('\n').length, 4);
  assert.strictEqual(p.profile.demats.length, 1); assert.strictEqual(p.profile.demats[0].boId, '1299990000123456');
  assert.deepStrictEqual([m.dpName, m.dpId, m.dpClientId, m.depository, m.boid, m.clientId, m.holderType, m.secondHolder, m.nominee, m.branch, m.stmtAsOn, m.accountStatus],
    ['Sample Equities Private Limited', '12999900', '00123456', 'CDSL', '1299990000123456', 'Z12345', 'Individual / Resident', 'Ravi Kumar Testwala', 'Yes', 'Z12', '15/11/2026', 'Active']);
  // second upload: everything already saved, nothing to write, no duplicate demat entry
  var again = C.accountPlan(meta, 'Sample Equities', p, m);
  assert.ok(again.every(function (r) { return r.state === 'same'; }), JSON.stringify(again.filter(function (r) { return r.state !== 'same'; })));
  assert.strictEqual(C.applyAccountPlan(again, p, m), 0); assert.strictEqual(p.profile.demats.length, 1);
});
check('existing person: only empty fields filled; a differing value is an unticked suggestion', function () {
  var meta = C.textMeta(PDF);
  var p = { id: 'p1', name: 'Asha Rani Testwala', profile: { phone: '9888800000', email: '' } }, m = { id: 'm1', personId: 'p1', broker: 'Sample Equities', branch: 'OLD1', dpId: '12999900', dpClientId: '00123456' };
  var rows = C.accountPlan(meta, 'Sample Equities', p, m), by = {};
  rows.forEach(function (r) { by[r.t + '.' + r.k] = r; });
  assert.strictEqual(by['person.phone'].state, 'diff'); assert.strictEqual(by['person.phone'].on, false); assert.strictEqual(by['person.phone'].cur, '9888800000');
  assert.strictEqual(by['person.email'].state, 'fill'); assert.strictEqual(by['person.email'].on, true);
  assert.strictEqual(by['folder.branch'].state, 'diff'); assert.strictEqual(by['folder.boid'].state, 'same'); assert.strictEqual(by['folder.broker'].state, 'same');
  C.applyAccountPlan(rows, p, m);
  assert.strictEqual(p.profile.phone, '9888800000'); assert.strictEqual(m.branch, 'OLD1');
  assert.strictEqual(p.profile.email, 'asha.test@example.com'); assert.strictEqual(m.nominee, 'Yes');
  // the user ticks the suggestion: replaced
  var r2 = C.accountPlan(meta, 'Sample Equities', p, m).filter(function (r) { return r.k === 'branch'; });
  r2[0].on = true; C.applyAccountPlan(r2, p, m); assert.strictEqual(m.branch, 'Z12');
});

console.log(fails ? fails + ' FAILED' : 'all checks passed');
process.exit(fails ? 1 : 0);
