/* node tests/fdocr.test.js — image preparation helpers for the FD scanner (2.8.1). */
'use strict';
var assert = require('assert');
var O = require('../js/fdocr.js');
var fails = 0;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.message); } }

check('small phone screenshot is upscaled about 3x, big photo is not enlarged', function () {
  assert.ok(Math.abs(O.scaleFor(738, 1600) - 2.98) < 0.05);
  assert.ok(O.scaleFor(3000, 4000) <= 1);
  assert.ok(4000 * O.scaleFor(3000, 4000) <= 4800);
});
// synthetic 200 x 40 white image: black table borders at x = 10, 100, 190; light grey "text" (200) in between
function img() {
  var w = 200, h = 40, a = new Uint8ClampedArray(w * h * 4);
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
    var v = 255;
    if (x === 10 || x === 100 || x === 190) v = 30;
    else if (y >= 15 && y < 25 && ((x > 20 && x < 60) || (x > 120 && x < 170)) && x % 3 === 0) v = 200;
    var i = (y * w + x) * 4; a[i] = a[i + 1] = a[i + 2] = v; a[i + 3] = 255;
  }
  return { d: a, w: w, h: h };
}
check('stretch darkens light grey text, keeps white', function () {
  var m = img(); O.prep(m.d, m.w, m.h, { mode: 'stretch' });
  var px = function (x, y) { return m.d[(y * m.w + x) * 4]; };
  assert.strictEqual(px(5, 5), 255);
  assert.ok(px(21, 20) < 160, 'grey text should get darker, got ' + px(21, 20));
});
check('binary threshold gives black / white only', function () {
  var m = img(); O.prep(m.d, m.w, m.h, { mode: 'binary', thr: 215 });
  for (var i = 0; i < m.d.length; i += 4) assert.ok(m.d[i] === 0 || m.d[i] === 255);
});
check('cells are cut at the table borders', function () {
  var m = img(), c = O.bandCells(m.d, m.w, m.h, 0, 40, 20);
  assert.strictEqual(c.length, 2);
  assert.ok(c[0].x > 10 && c[0].x + c[0].w < 100 && c[1].x > 100 && c[1].x + c[1].w < 190);
});
check('crop scales a box 2x', function () {
  var m = img(), c = O.crop(m.d, m.w, m.h, { x: 20, y: 10, w: 50, h: 20 }, 2);
  assert.strictEqual(c.w, 100); assert.strictEqual(c.h, 40); assert.strictEqual(c.data.length, 100 * 40 * 4);
});
check('value row line is found, terms text is not', function () {
  var L = O.valueRowLine([
    { text: 'kept, at the rate of interest prevailing on the date of renewal', bbox: {} },
    { text: '300 103030068291        456 days O month 0 year', bbox: { y0: 1 } },
    { text: 'Date: 2026-11-30', bbox: {} }
  ]);
  assert.ok(L && /456 days/.test(L.text));
});
check('field score', function () { assert.strictEqual(O.fieldScore({ bank: 'x', rate: 6.7, principal: 5, principalDerived: true }), 2); });
console.log(fails ? fails + ' check(s) failed' : 'all checks passed');
process.exit(fails ? 1 : 0);
