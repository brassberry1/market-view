/* node tests/themeopts.test.js — Settings > Theme appearance options (2.13.0). */
'use strict';
var assert = require('assert');
var fs = require('fs'), path = require('path');
var T = require('../js/themeopts.js');
var fails = 0;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.message); } }

check('defaults follow the theme', function () {
  var a = T.appearance({});
  assert.deepStrictEqual(a, { font: '', pattern: '', cardStyle: '', corners: '', sideTone: '', sidebar: 'full' });
  assert.deepStrictEqual(T.appearance(null), a);
});
check('known values map to CSS', function () {
  var a = T.appearance({ font: 'inter', pattern: 'dots', cardStyle: 'glass', corners: 'pill', sideTone: 'dark', sidebar: 'rail' });
  assert.ok(/DP Inter/.test(a.font));
  assert.strictEqual(a.pattern, 'dots'); assert.strictEqual(a.cardStyle, 'glass'); assert.strictEqual(a.corners, 'pill');
  assert.strictEqual(a.sideTone, 'dark'); assert.strictEqual(a.sidebar, 'rail');
});
check('unknown values fall back without throwing', function () {
  var a = T.appearance({ font: 'comic', pattern: '<x>', cardStyle: 5, corners: {}, sideTone: 'blue', sidebar: 'x' });
  assert.deepStrictEqual(a, { font: '', pattern: '', cardStyle: '', corners: '', sideTone: '', sidebar: 'full' });
});
check('sanitize is idempotent and only touches set keys', function () {
  var st = { font: 'comic', pattern: 'grid', theme: 'aurora' };
  assert.strictEqual(T.sanitize(st), true);
  assert.deepStrictEqual(st, { font: '', pattern: 'grid', theme: 'aurora' });
  assert.strictEqual(T.sanitize(st), false);
  assert.strictEqual(T.sanitize({}), false);
  assert.strictEqual(T.sanitize(null), false);
});
check('every bundled font has an @font-face, a file and a service-worker entry', function () {
  var root = path.join(__dirname, '..');
  var css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  var sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  T.FONTS.forEach(function (f) {
    if (!f[3]) return;
    var m = f[3].match(/^"(DP [^"]+)"/); if (!m) return;
    var re = new RegExp('@font-face \\{ font-family: "' + m[1] + '"[^}]*url\\((fonts/[^)]+)\\)', 'g'), hit, n = 0;
    while ((hit = re.exec(css))) {
      n++;
      assert.ok(fs.existsSync(path.join(root, 'css', hit[1])), hit[1] + ' missing');
      assert.ok(sw.indexOf("'css/" + hit[1] + "'") >= 0, hit[1] + ' not precached in sw.js');
    }
    assert.ok(n > 0, m[1] + ' has no @font-face');
  });
});
check('option ids are unique', function () {
  [T.FONTS, T.PATTERNS, T.STYLES, T.CORNERS, T.SIDE_TONES].forEach(function (l) {
    var ids = l.map(function (x) { return x[0]; });
    assert.strictEqual(ids.length, new Set(ids).size);
  });
});
console.log(fails ? fails + ' FAILED' : 'all passed');
if (fails) process.exit(1);
