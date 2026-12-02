/* node tests/importmapping.test.js — statement import maps purchase date, identifiers and P&L. */
'use strict';
var assert = require('assert');
var C = require('../js/core.js');

var exportRows = [
  ['Symbol ', 'Qty', 'Avg.Price ', 'LTP', '% change over prev close', 'Invested Value', 'Market Value', 'Realized Profit / Loss', 'Unrealized Profit / Loss', 'Unrealized Profit / Loss %'],
  ['SAMPLE', 2, 10.5, 12, 1.2, 21, 24, -1, 3, 14.28]
];
var exportImport = C.tableAuto(exportRows);
assert.deepStrictEqual([
  exportImport.mapping[0], exportImport.mapping[1], exportImport.mapping[2], exportImport.mapping[3],
  exportImport.mapping[5], exportImport.mapping[6], exportImport.mapping[7], exportImport.mapping[8]
], ['symbol', 'qty', 'avg', 'ltp', 'invested', 'value', 'realizedPnl', 'statementUnrealisedPnl']);
assert.deepStrictEqual([
  exportImport.drafts[0].avgPrice, exportImport.drafts[0].invested, exportImport.drafts[0].ltp,
  exportImport.drafts[0].value, exportImport.drafts[0].realizedPnl, exportImport.drafts[0].statementUnrealisedPnl
], [10.5, 21, 12, 24, -1, 3]);

var utf16 = new Uint8Array([0x53, 0, 0x79, 0, 0x6d, 0, 0x62, 0, 0x6f, 0, 0x6c, 0, 0x2c, 0, 0x51, 0, 0x74, 0, 0x79, 0]);
assert.strictEqual(C.decodeImportText(utf16), 'Symbol,Qty');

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
