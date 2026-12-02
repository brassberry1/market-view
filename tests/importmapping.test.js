/* node tests/importmapping.test.js — statement import maps purchase date, identifiers and P&L. */
'use strict';
var assert = require('assert');
var C = require('../js/core.js');

var rows = [
  ['ISIN Code', 'BSE Code', 'Purchase Date', 'Unrealised P&L', 'Realised P&L', 'Quantity', 'Avg Price', 'Name'],
  ['INE002A01018', 500325, '2024-05-07', '1,250.50', '(300.25)', 10, 2400, 'Reliance Industries']
];
var imported = C.tableAuto(rows);
var draft = imported.drafts[0];
assert.strictEqual(imported.mapping[0], 'isin');
assert.strictEqual(imported.mapping[1], 'bseCode');
assert.strictEqual(imported.mapping[2], 'date');
assert.strictEqual(imported.mapping[3], 'statementUnrealisedPnl');
assert.strictEqual(imported.mapping[4], 'realizedPnl');
assert.deepStrictEqual([draft.date, draft.isin, draft.bseCode, draft.symbol, draft.exchange], ['2024-05-07', 'INE002A01018', '500325', '500325', 'BSE']);
assert.strictEqual(draft.statementUnrealisedPnl, 1250.5);
assert.strictEqual(draft.realizedPnl, -300.25);

var diff = C.snapshotDiff([{ id: 'existing', type: 'stock', symbol: '500325', qty: 10, avgPrice: 2400 }], [draft]);
assert.strictEqual(diff.updated.length, 1);
assert.deepStrictEqual(diff.updated[0].changes.map(function (change) { return change.f; }), ['Purchase date', 'Realised P&L', 'Statement unrealised P&L', 'BSE code']);

var totals = C.summarize({ members: [], holdings: [{ id: 'h', type: 'stock', symbol: 'TCS', qty: 2, avgPrice: 50, realizedPnl: 900 }] }, { quotes: {}, navs: {} });
assert.strictEqual(totals.value, 100);
assert.strictEqual(totals.pnl, 0);
console.log('all checks passed');
