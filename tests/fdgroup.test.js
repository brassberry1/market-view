/* node tests/fdgroup.test.js — FD Person > Bank grouping helpers (2.8.2). */
'use strict';
var assert = require('assert');
var G = require('../js/fdgroup.js');
var fails = 0;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.message); } }

check('bank short names', function () {
  var cases = {
    'Union Bank of India': 'Union Bank', 'UNION BANK OF INDIA': 'Union Bank', 'HDFC Bank Ltd': 'HDFC Bank', 'HDFC Bank': 'HDFC Bank', 'HDFC Ltd': 'HDFC Ltd',
    'Kotak Mahindra Bank': 'Kotak', 'Kotak Mahindra Bank Ltd.': 'Kotak', 'State Bank of India': 'SBI', 'SBI': 'SBI', 'S.B.I.': 'SBI',
    'ICICI Bank': 'ICICI', 'ICICI Bank Limited': 'ICICI', 'Axis Bank': 'Axis', 'Bank of Baroda': 'Bank of Baroda', 'Punjab National Bank': 'PNB', 'PNB': 'PNB',
    'Canara Bank': 'Canara', 'IDFC First Bank': 'IDFC First', 'IDFC FIRST Bank Ltd': 'IDFC First', 'Yes Bank': 'Yes Bank', 'IndusInd Bank': 'IndusInd',
    'Post Office': 'Post Office', 'India Post': 'Post Office', 'Bank of India': 'Bank of India', 'Central Bank of India': 'Central Bank',
    'Indian Overseas Bank': 'IOB', 'Indian Bank': 'Indian Bank', 'Bajaj Finance Ltd': 'Bajaj Finance', 'some co-op bank ltd': 'Some Co-op Bank', '': ''
  };
  Object.keys(cases).forEach(function (k) { assert.strictEqual(G.bankShort(k), cases[k], k); });
});

var P = [
  { id: 'p1', name: 'Indra Devi Dugar' }, { id: 'p2', name: 'Rajiv Dugar' }, { id: 'p3', name: 'Rajiv Dugar HUF' },
  { id: 'p4', name: 'Vimal Singh Dugar' }, { id: 'p5', name: 'Sunita Dugar', aliases: ['Sunita Jain'] }
];
check('exact name, any case / spacing / title', function () {
  ['INDRA DEVI DUGAR', '  indra   devi dugar ', 'Smt. Indra Devi Dugar', 'IndraDevi Dugar', 'DUGAR INDRA DEVI'].forEach(function (n) {
    var m = G.matchPerson(n, P); assert.ok(m.confident, n + ' ' + m.score); assert.strictEqual(m.person.id, 'p1', n);
  });
});
check('OCR slips: YINORA DEVI DUGAR -> Indra Devi Dugar', function () {
  ['YINORA DEVI DUGAR', 'INDRA DEV1 DUGAR', 'lNDRA DEVI DUGAR', 'INDRA DEVI DUGAP', 'INDRA DUGAR', 'I D DUGAR'].forEach(function (n) {
    var m = G.matchPerson(n, P); assert.strictEqual(m.person && m.person.id, 'p1', n + ' -> ' + (m.person && m.person.name)); assert.ok(m.confident, n + ' not confident ' + m.score.toFixed(3));
  });
});
check('HUF never matches the person and vice versa', function () {
  var m = G.matchPerson('RAJIV DUGAR HUF', P); assert.strictEqual(m.person.id, 'p3'); assert.ok(m.confident);
  m = G.matchPerson('RAJIV DUGAR', P); assert.strictEqual(m.person.id, 'p2'); assert.ok(m.confident);
  assert.strictEqual(G.nameSim('Rajiv Dugar', 'Rajiv Dugar HUF'), 0);
});
check('aliases count', function () { var m = G.matchPerson('SUNITA JAIN', P); assert.strictEqual(m.person.id, 'p5'); assert.ok(m.confident); });
check('unknown holder is not a confident match', function () {
  ['RAMESH KUMAR SHARMA', 'MOHAN DUGAR', 'ANITA'].forEach(function (n) { var m = G.matchPerson(n, P); assert.ok(!m.confident, n + ' matched ' + (m.person && m.person.name) + ' ' + m.score.toFixed(3)); });
});
check('group person > bank with totals, persons order kept', function () {
  var items = [
    { personId: 'p2', bank: 'HDFC Bank Ltd', value: 100 }, { personId: 'p1', bank: 'Union Bank of India', value: 50 },
    { personId: 'p1', bank: 'Kotak Mahindra Bank', value: 300 }, { personId: 'p1', bank: 'UNION BANK OF INDIA', value: 70 }, { personId: '', bank: '', value: 5 }
  ];
  var g = G.group(items, P);
  assert.deepStrictEqual(g.map(function (x) { return x.personId; }), ['p1', 'p2', '']);
  assert.strictEqual(g[0].total, 420); assert.strictEqual(g[0].count, 3);
  assert.deepStrictEqual(g[0].banks.map(function (b) { return b.bank + ':' + b.count + ':' + b.total; }), ['Kotak:1:300', 'Union Bank:2:120']);
  assert.strictEqual(g[2].banks[0].bank, 'Other');
});
check('migration derives bankShort from bank', function () {
  var st = { holdings: [{ type: 'fd', bank: 'State Bank of India' }, { type: 'stock', symbol: 'TCS' }, { type: 'fd', bank: 'Kotak Mahindra Bank' }] };
  assert.strictEqual(G.migrateFds(st), 2); assert.strictEqual(st.holdings[0].bankShort, 'SBI'); assert.strictEqual(st.holdings[2].bankShort, 'Kotak'); assert.ok(!('bankShort' in st.holdings[1]));
  assert.strictEqual(G.migrateFds(st), 0);
});

if (fails) { console.log(fails + ' failed'); process.exit(1); } else console.log('all checks passed');
