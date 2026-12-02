/* node tests/account.test.js — account key ring, Recovery Key, sync envelope and Google request builders (2.9.0).
 * Loads the real js/secure.js (WebCrypto from node) so the same AES-GCM + PBKDF2 code is tested. */
'use strict';
var assert = require('assert'), fs = require('fs'), path = require('path');
global.window = globalThis;
var mem = {}; global.localStorage = { getItem: function (k) { return k in mem ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); }, removeItem: function (k) { delete mem[k]; } };
global.location = { hostname: 'localhost', origin: 'https://localhost' };
eval(fs.readFileSync(path.join(__dirname, '../js/secure.js'), 'utf8'));
var A = require('../js/account.js'), G = require('../js/gdrive.js'), CFG = require('../js/config.js');
var fails = 0, queue = Promise.resolve();
function check(name, fn) { queue = queue.then(fn).then(function () { console.log('ok   ' + name); }, function (e) { fails++; console.log('FAIL ' + name + ': ' + (e && e.message)); }); }

check('User ID rules (4-20, a-z 0-9 . _)', function () {
  ['rajiv', 'rajiv.dugar_1', 'abcd', 'a2345678901234567890', 'RAJIV'].forEach(function (u) { assert.strictEqual(A.userIdError(u), '', u); });
  ['abc', 'a23456789012345678901', 'raj iv', 'raj-iv', 'rajiv@x', ''].forEach(function (u) { assert.ok(A.userIdError(u), u); });
  assert.strictEqual(A.normUserId('  Rajiv.D '), 'rajiv.d');
});
check('Gmail match ignores case, dots, +tags, googlemail', function () {
  assert.ok(A.sameGoogleEmail('HelloRajiv1008@gmail.com', 'hellorajiv1008@gmail.com'));
  assert.ok(A.sameGoogleEmail('hello.rajiv1008+x@googlemail.com', 'hellorajiv1008@gmail.com'));
  assert.ok(!A.sameGoogleEmail('hellorajiv1009@gmail.com', 'hellorajiv1008@gmail.com'));
  assert.ok(!A.sameGoogleEmail('a.b@company.com', 'ab@company.com'));
  assert.strictEqual(A.emailError('x@gmail.com'), ''); assert.ok(A.emailError('nope'));
});
check('password strength', function () {
  assert.ok(!A.passwordCheck('short1A!').ok);
  assert.ok(!A.passwordCheck('password12345').ok);
  assert.ok(!A.passwordCheck('aaaaaaaaaaaa').ok);
  assert.ok(!A.passwordCheck('Rajivdugar#2026', { userId: 'rajivdugar' }).ok);
  assert.ok(A.passwordCheck('Kesar-Chai 4 Guwahati').ok);
  assert.ok(A.passwordCheck('tR7#mq2Lp9xz').ok);
});
check('Recovery Key: 32 Crockford chars in 8 groups, typo tolerant', function () {
  var k = A.genRecoveryKey(); assert.ok(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/.test(k), k);
  assert.notStrictEqual(k, A.genRecoveryKey());
  var n = A.normRecoveryKey(k); assert.strictEqual(n.length, 32);
  assert.strictEqual(A.normRecoveryKey(' ' + k.toLowerCase().replace(/-/g, ' ') + ' '), n);
  assert.strictEqual(A.normRecoveryKey(n.replace(/0/g, 'O').replace(/1/g, 'l')), n);
  assert.strictEqual(A.normRecoveryKey('ABCD'), '');
});
var RK = A.genRecoveryKey(), PW = 'Kesar-Chai 4 Guwahati', ring, dek;
check('key ring: password and Recovery Key unwrap the same data key; wrong ones fail', function () {
  return A.createKeyring(PW, RK).then(function (r) {
    ring = r.keyring; dek = r.dek;
    assert.strictEqual(dek.length, 32); assert.ok(ring.wp && ring.wr && /^[0-9a-f]{16}$/.test(ring.kid));
    assert.ok(JSON.stringify(ring).indexOf(PW) < 0);
    return A.unwrapWithPassword(ring, PW);
  }).then(function (d1) {
    assert.deepStrictEqual(Array.from(d1), Array.from(dek));
    return A.unwrapWithRecovery(ring, RK.toLowerCase());
  }).then(function (d2) {
    assert.deepStrictEqual(Array.from(d2), Array.from(dek));
    return A.unwrapWithPassword(ring, PW + 'x').then(function () { throw new Error('wrong password accepted'); }, function (e) { assert.strictEqual(e.message, 'Wrong password'); });
  }).then(function () {
    return A.unwrapWithRecovery(ring, A.genRecoveryKey()).then(function () { throw new Error('wrong key accepted'); }, function (e) { assert.strictEqual(e.message, 'Wrong Recovery Key'); });
  });
});
check('forgot password: Recovery Key -> new password, old password stops working', function () {
  return A.unwrapWithRecovery(ring, RK).then(function (d) { return A.rewrapPassword(ring, d, 'New #Password 2027'); }).then(function (r2) {
    assert.strictEqual(r2.kid, ring.kid); assert.deepStrictEqual(r2.wr, ring.wr);
    return A.unwrapWithPassword(r2, 'New #Password 2027').then(function (d) { assert.deepStrictEqual(Array.from(d), Array.from(dek)); return A.unwrapWithPassword(r2, PW); })
      .then(function () { throw new Error('old password still works'); }, function (e) { assert.strictEqual(e.message, 'Wrong password'); });
  });
});
check('sync envelope round trip (gzip), carries key ring, nothing in clear', function () {
  var payload = { app: 'DugarPortfolio', state: { persons: [{ name: 'Indra Devi Dugar' }], holdings: Array.apply(null, Array(200)).map(function (_, i) { return { id: 'h' + i, type: 'fd', bank: 'Union Bank of India', principal: 410000 + i }; }) } };
  return A.sealState(dek, ring, payload, { stamp: 123, userId: 'rajiv' }).then(function (env) {
    assert.ok(A.isSyncEnvelope(env)); assert.strictEqual(env.z, 'gzip'); assert.strictEqual(env.stamp, 123);
    var txt = JSON.stringify(env); assert.ok(txt.indexOf('Indra') < 0 && txt.indexOf('Union Bank') < 0);
    return A.unwrapWithPassword(env.keyring, PW).then(function (d) { return A.openState(env, d); });
  }).then(function (o) { assert.deepStrictEqual(o, payload); });
});
check('tampered or foreign envelope is refused', function () {
  return A.sealState(dek, ring, { a: 1 }, {}).then(function (env) {
    var bad = JSON.parse(JSON.stringify(env)); bad.ct = bad.ct.slice(0, -6) + (bad.ct.slice(-6, -5) === 'A' ? 'B' : 'A') + bad.ct.slice(-5);
    return A.openState(bad, dek).then(function () { throw new Error('tamper accepted'); }, function (e) { assert.ok(/decrypt/.test(e.message)); })
      .then(function () { return A.openState(env, new Uint8Array(32)); }).then(function () { throw new Error('foreign key accepted'); }, function (e) { assert.ok(/different key/.test(e.message)); });
  });
});
check('sync decision', function () {
  assert.strictEqual(A.decide(5, 0, 0), 'upload');        // no Drive copy yet
  assert.strictEqual(A.decide(10, 10, 10), 'none');
  assert.strictEqual(A.decide(12, 10, 10), 'upload');      // changed here only
  assert.strictEqual(A.decide(10, 10, 15), 'download');    // changed on another device only
  assert.strictEqual(A.decide(12, 10, 15), 'conflict');    // both
  assert.strictEqual(A.decide(0, 0, 15), 'download');      // new device
});
check('local account record', function () {
  assert.strictEqual(A.load(), null);
  A.save({ userId: 'rajiv', email: 'x@gmail.com', keyring: ring }); assert.strictEqual(A.load().userId, 'rajiv');
  A.clear(); assert.strictEqual(A.load(), null);
});
check('Gmail message: RFC 2822, UTF-8 subject, base64url', function () {
  var m = G.buildMail('hellorajiv1008@gmail.com', 'Your Dugar Portfolio User ID', 'Your User ID is rajiv.d\n₹ ok');
  assert.ok(/^[A-Za-z0-9_-]+$/.test(m.raw));
  var txt = Buffer.from(m.raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  assert.ok(/^To: hellorajiv1008@gmail\.com\r\nSubject: Your Dugar Portfolio User ID\r\n/.test(txt));
  var body = txt.split('\r\n\r\n')[1].replace(/\r\n/g, ''); assert.ok(Buffer.from(body, 'base64').toString('utf8').indexOf('rajiv.d\n₹ ok') >= 0);
  assert.ok(/=\?UTF-8\?B\?/.test(Buffer.from(G.buildMail('a@b.c', 'ID ₹', 'x').raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString()));
  assert.throws(function () { G.buildMail('a@b.c\r\nBcc: x@y.z', 's', 't'); });
});
check('Drive multipart body + appDataFolder list query', function () {
  var mp = G.multipart({ name: 'dugar-portfolio.enc', parents: ['appDataFolder'] }, '{"x":1}', 'application/json', 'BND');
  assert.strictEqual(mp.type, 'multipart/related; boundary=BND');
  assert.ok(mp.body.indexOf('--BND\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"dugar-portfolio.enc","parents":["appDataFolder"]}\r\n--BND\r\n') === 0 && /\r\n--BND--$/.test(mp.body));
  var u = decodeURIComponent(G.listUrl("dugar-portfolio.enc"));
  assert.ok(/spaces=appDataFolder/.test(u) && /name = 'dugar-portfolio\.enc' and trashed = false/.test(u));
  assert.ok(G.HOSTS.test('www.googleapis.com') && G.HOSTS.test('accounts.google.com') && !G.HOSTS.test('google.com.evil.io'));
});
check('config: client ID set, files named', function () {
  assert.ok(/\.apps\.googleusercontent\.com$/.test(CFG.GOOGLE_CLIENT_ID)); assert.strictEqual(CFG.DRIVE_FILE, 'dugar-portfolio.enc');
});
queue.then(function () { console.log(fails ? fails + ' check(s) failed' : 'all checks passed'); process.exit(fails ? 1 : 0); });
