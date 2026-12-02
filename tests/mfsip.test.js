/* node tests/mfsip.test.js — calculate SIP units using the latest available historical NAV */
'use strict';
var assert = require('assert');
var C = require('../js/core.js');
var fails = 0;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.message); } }

var history = [
  { date: '03-01-2025', nav: '12.5' },
  { date: '01-01-2025', nav: '10' },
  { date: '02-01-2025', nav: '11' },
  { date: '04-01-2025', nav: '0' }
];
check('uses exact-date NAV', function () {
  assert.deepStrictEqual(C.parseMfNavOnOrBefore(history, '2025-01-02'), { nav: 11, date: '2025-01-02' });
});
check('uses prior trading-day NAV when the SIP date has no NAV', function () {
  assert.deepStrictEqual(C.parseMfNavOnOrBefore(history, '2025-01-04'), { nav: 12.5, date: '2025-01-03' });
});
check('never uses a NAV after the selected SIP date', function () {
  assert.deepStrictEqual(C.parseMfNavOnOrBefore(history, '2024-12-31'), null);
});
check('ignores invalid NAV rows and invalid dates', function () {
  assert.deepStrictEqual(C.parseMfNavOnOrBefore([
    { date: 'bad-date', nav: '7' },
    { date: '01-01-2025', nav: '0' },
    { date: '02-01-2025', nav: 'NaN' }
  ], '2025-01-03'), null);
});
check('invalid inputs return no NAV', function () {
  assert.strictEqual(C.parseMfNavOnOrBefore(history, 'not-a-date'), null);
  assert.strictEqual(C.parseMfNavOnOrBefore(null, '2025-01-03'), null);
});
check('SIP installments are identified in the MF holding summary', function () {
  var row = C.holdingRow({ id: 'sip', type: 'mf', name: 'Example Fund', units: 2, invested: 100, sipInstallment: true }, { members: [], navs: {} });
  assert.ok(/2 units · SIP$/.test(row.sub), row.sub);
});
check('recurring SIP frequency appears in the MF holding summary', function () {
  var row = C.holdingRow({ id: 'sip', type: 'mf', name: 'Example Fund', units: 2, invested: 100, sipActive: true, sipFrequency: 'weekly' }, { members: [], navs: {} });
  assert.ok(/2 units · SIP · weekly$/.test(row.sub), row.sub);
});
check('weekly and monthly SIP dates retain their original anchor', function () {
  assert.deepStrictEqual(C.mfSipDates({ startDate: '2025-01-31', frequency: 'monthly', durationMonths: 3 }, '2025-04-30'), ['2025-01-31', '2025-02-28', '2025-03-31']);
  assert.deepStrictEqual(C.mfSipDates({ startDate: '2025-01-01', frequency: 'weekly' }, '2025-01-15'), ['2025-01-01', '2025-01-08', '2025-01-15']);
});
check('a limited SIP stops at the selected period boundary', function () {
  assert.deepStrictEqual(C.mfSipDates({ startDate: '2025-01-15', frequency: 'monthly', durationMonths: 2 }, '2025-04-01'), ['2025-01-15', '2025-02-15']);
  assert.strictEqual(C.mfSipDates({ startDate: '2025-01-01', frequency: 'monthly', durationMonths: 0 }, '2025-03-01').length, 3);
});
check('scheduled SIP installments accrue separately from the original amount and only once', function () {
  var h = { type: 'mf', invested: 1000, units: 100, sipActive: true, sipAmount: 500, sipStartDate: '2025-01-01', sipFrequency: 'monthly', sipDurationMonths: 2, sipBaseInvested: 1000, sipBaseUnits: 100 };
  var navs = [{ date: '01-01-2025', nav: 10 }, { date: '01-02-2025', nav: 20 }];
  var result = C.applyMfSipSchedule(h, navs, '2025-03-01');
  assert.deepStrictEqual(result, { added: 2, amount: 1000, units: 75 });
  assert.strictEqual(h.invested, 2000);
  assert.strictEqual(h.units, 175);
  assert.strictEqual(h.sipBaseInvested, 1000);
  assert.strictEqual(h.sipBaseUnits, 100);
  assert.strictEqual(h.sipActive, false);
  assert.deepStrictEqual(C.applyMfSipSchedule(h, navs, '2025-03-01'), { added: 0, amount: 0, units: 0 });
  assert.strictEqual(h.sipContributions.length, 2);
});
check('installments on non-trading dates use the latest earlier NAV', function () {
  var h = { type: 'mf', invested: 200, units: 20, sipActive: true, sipAmount: 100, sipStartDate: '2025-01-04', sipFrequency: 'weekly', sipBaseInvested: 200, sipBaseUnits: 20 };
  var result = C.applyMfSipSchedule(h, history, '2025-01-04');
  assert.strictEqual(result.added, 1);
  assert.strictEqual(h.sipContributions[0].navDate, '2025-01-03');
});

console.log(fails ? fails + ' check(s) failed' : 'all checks passed');
process.exit(fails ? 1 : 0);
