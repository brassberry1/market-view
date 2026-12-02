/* Dugar Portfolio - account, key ring and encrypted sync envelope (2.9.0). No server: the only copy outside the
 * device is an encrypted file in the user's own Google Drive app-data folder (js/gdrive.js).
 * Works in the browser (window.Account, needs window.Secure) and in node for tests (module.exports).
 *
 *  Key ring    a random 256-bit data key (DEK) encrypts the portfolio. The DEK is wrapped twice with AES-GCM:
 *              by a PBKDF2-SHA256 key from the sync password (wp) and by one from the Recovery Key (wr).
 *              { v, kdf, iter, kid, wp:{salt,iv,ct}, wr:{salt,iv,ct} }; kid = first 16 hex of SHA-256(DEK).
 *  Envelope    { fmt:'dugar-sync', v:1, alg, kid, keyring, iv, ct, z, stamp, userId, appVersion, savedAt }
 *              ct = AES-GCM(DEK, gzip(JSON payload)). The key ring travels with it so a new device needs only
 *              Google sign-in + the password (or the Recovery Key).
 *  Device      fingerprint / Face ID login: the DEK wrapped by a key from the WebAuthn PRF extension where the
 *              browser has it, else by a non-extractable device key kept in IndexedDB behind a biometric check.
 */
(function (root) {
  'use strict';
  var ACC_KEY = 'fp_account_v1';
  function SC() { if (!root.Secure || !root.Secure.crypto) throw new Error('Encryption module missing'); return root.Secure.crypto; }
  var te = new TextEncoder(), td = new TextDecoder();

  // ---------- validation ----------
  function normUserId(id) { return String(id || '').trim().toLowerCase(); }
  function userIdError(id) {
    var v = normUserId(id);
    if (v.length < 4 || v.length > 20) return 'User ID must be 4 to 20 characters';
    if (!/^[a-z0-9._]+$/.test(v)) return 'Use only a-z, 0-9, dot and underscore';
    return '';
  }
  function normEmail(e) { return String(e || '').trim().toLowerCase(); }
  function emailError(e) { return /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i.test(normEmail(e)) ? '' : 'Enter your Gmail address'; }
  function sameGoogleEmail(a, b) {
    // Gmail ignores dots and +tags in the local part, and googlemail.com = gmail.com
    function canon(x) { x = normEmail(x); var m = x.match(/^([^@]+)@(gmail\.com|googlemail\.com)$/); return m ? m[1].replace(/\+.*$/, '').replace(/\./g, '') + '@gmail.com' : x; }
    return !!a && !!b && canon(a) === canon(b);
  }
  var COMMON = ['password', 'passw0rd', 'qwerty', '123456', '12345678', '123456789', 'iloveyou', 'admin', 'welcome', 'letmein', 'dugar', 'portfolio', 'india', 'abc123', '111111', 'monkey', 'dragon'];
  // { score 0..4, ok, label, tips[] }: ok needs >= 10 characters and score >= 3
  function passwordCheck(pw, ctx) {
    pw = String(pw || ''); ctx = ctx || {};
    var tips = [], low = pw.toLowerCase(), cls = 0;
    if (/[a-z]/.test(pw)) cls++; if (/[A-Z]/.test(pw)) cls++; if (/[0-9]/.test(pw)) cls++; if (/[^A-Za-z0-9]/.test(pw)) cls++;
    var score = 0;
    if (pw.length >= 10) score++; if (pw.length >= 14) score++; if (cls >= 3) score++; if (cls === 4 || pw.length >= 18) score++;
    if (pw.length < 10) tips.push('at least 10 characters');
    if (cls < 3) tips.push('mix upper and lower case, digits and symbols');
    var bad = COMMON.filter(function (w) { return low.indexOf(w) >= 0; });
    var uid = normUserId(ctx.userId), mail = normEmail(ctx.email).split('@')[0];
    if (uid && uid.length >= 4 && low.indexOf(uid) >= 0) bad.push('your User ID');
    if (mail && mail.length >= 4 && low.indexOf(mail) >= 0) bad.push('your email name');
    if (bad.length) { score = Math.min(score, 1); tips.push('avoid ' + bad.join(', ')); }
    if (/(.)\1{3,}/.test(pw) || /^(?:0123|1234|abcd)/i.test(pw)) { score = Math.min(score, 2); tips.push('avoid repeats and runs'); }
    score = Math.max(0, Math.min(4, score));
    return { score: score, ok: pw.length >= 10 && score >= 3, label: ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'][score], tips: tips };
  }

  // ---------- Recovery Key: 160 random bits, Crockford base32, XXXX-XXXX-… (8 groups) ----------
  var B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  function genRecoveryKey() {
    var b = SC().rand(20), bits = 0, val = 0, out = '';
    for (var i = 0; i < b.length; i++) { val = (val << 8) | b[i]; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
    return out.match(/.{4}/g).join('-');
  }
  function normRecoveryKey(s) {
    var v = String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');
    return v.length === 32 && v.split('').every(function (c) { return B32.indexOf(c) >= 0; }) ? v : '';
  }

  // ---------- key ring ----------
  function wrap(secret, raw, iter) {
    var c = SC(), salt = c.rand(16);
    return c.deriveKey(secret, salt, iter).then(function (k) { return c.aesEnc(k, raw); }).then(function (box) { return { salt: c.b64(salt), iv: box.iv, ct: box.ct }; });
  }
  function unwrapBox(box, secret, iter) {
    var c = SC();
    return c.deriveKey(secret, c.unb64(box.salt), iter).then(function (k) { return c.aesDec(k, box); });
  }
  function kidOf(raw) { return SC().sha256Hex(SC().b64(raw)).then(function (h) { return h.slice(0, 16); }); }
  function createKeyring(password, recoveryKey) {
    var rk = normRecoveryKey(recoveryKey);
    if (!passwordCheck(password).ok && String(password || '').length < 10) return Promise.reject(new Error('Password too weak'));
    if (!rk) return Promise.reject(new Error('Bad Recovery Key'));
    var c = SC(), dek = c.rand(32), iter = c.ITER;
    return Promise.all([wrap(password, dek, iter), wrap(rk, dek, iter), kidOf(dek)]).then(function (r) {
      return { keyring: { v: 1, kdf: 'PBKDF2-SHA256', iter: iter, kid: r[2], wp: r[0], wr: r[1], created: Date.now() }, dek: dek };
    });
  }
  function checkKid(kr, raw) { return kidOf(raw).then(function (k) { if (kr.kid && k !== kr.kid) throw new Error('Key check failed'); return raw; }); }
  function unwrapWithPassword(kr, password) {
    return unwrapBox(kr.wp, password, kr.iter).then(function (raw) { return checkKid(kr, raw); }, function () { throw new Error('Wrong password'); });
  }
  function unwrapWithRecovery(kr, recoveryKey) {
    var rk = normRecoveryKey(recoveryKey); if (!rk) return Promise.reject(new Error('That is not a Recovery Key (32 letters / digits)'));
    return unwrapBox(kr.wr, rk, kr.iter).then(function (raw) { return checkKid(kr, raw); }, function () { throw new Error('Wrong Recovery Key'); });
  }
  function rewrapPassword(kr, dek, newPassword) {
    return wrap(newPassword, dek, kr.iter || SC().ITER).then(function (wp) { var o = JSON.parse(JSON.stringify(kr)); o.wp = wp; o.pwChanged = Date.now(); return o; });
  }

  // ---------- sync envelope ----------
  function sealState(dek, keyring, payload, meta) {
    var c = SC(), raw = te.encode(JSON.stringify(payload));
    return Promise.all([c.importAes(dek), c.gzip(raw)]).then(function (r) {
      var z = r[1] && r[1].length < raw.length ? r[1] : null;
      return c.aesEnc(r[0], z || raw).then(function (box) {
        return Object.assign({ fmt: 'dugar-sync', v: 1, alg: 'AES-GCM-256', kid: keyring.kid, keyring: keyring, iv: box.iv, ct: box.ct, z: z ? 'gzip' : '' }, meta || {});
      });
    });
  }
  function isSyncEnvelope(o) { return !!(o && o.fmt === 'dugar-sync' && o.ct && o.iv && o.keyring && o.keyring.wp); }
  function openState(env, dek) {
    var c = SC();
    if (!isSyncEnvelope(env)) return Promise.reject(new Error('Not a Dugar Portfolio sync file'));
    return checkKid(env.keyring, dek).then(function () { return c.importAes(dek); })
      .then(function (k) { return c.aesDec(k, env); }).catch(function (e) { throw new Error(/Key check/.test(e.message) ? 'This Drive file was made with a different key (another account?)' : 'Could not decrypt the Drive copy (damaged?)'); })
      .then(function (pt) { return env.z === 'gzip' ? c.gunzip(pt) : pt; })
      .then(function (pt) { return JSON.parse(td.decode(pt)); });
  }

  // ---------- sync decision ----------
  // local = stamp of the last change on this device, synced = stamp both sides agreed on at the last sync,
  // remote = stamp on the Drive file (0 / '' when there is none)
  function decide(local, synced, remote) {
    local = +local || 0; synced = +synced || 0; remote = +remote || 0;
    if (!remote) return 'upload';
    var remoteChanged = remote !== synced, localChanged = local > synced;
    if (remoteChanged && localChanged) return 'conflict';
    if (remoteChanged) return 'download';
    if (localChanged) return 'upload';
    return 'none';
  }

  // ---------- local account record (this device) ----------
  function store() { try { return root.localStorage; } catch (e) { return null; } }
  function load() { try { var r = JSON.parse(store().getItem(ACC_KEY) || 'null'); return r && r.userId && r.keyring ? r : null; } catch (e) { return null; } }
  function save(rec) { store().setItem(ACC_KEY, JSON.stringify(rec)); return rec; }
  function clear() { store().removeItem(ACC_KEY); }

  // ---------- fingerprint / Face ID login on this device ----------
  var KDB = 'dugar_marketview_keys';
  function kdb() {
    return new Promise(function (res, rej) {
      if (!root.indexedDB) return rej(new Error('IndexedDB not available'));
      var r = root.indexedDB.open(KDB, 1);
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains('k')) r.result.createObjectStore('k'); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
  }
  function kget(id) { return kdb().then(function (d) { return new Promise(function (res, rej) { var q = d.transaction('k', 'readonly').objectStore('k').get(id); q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); }; }); }); }
  function kput(id, v) { return kdb().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction('k', 'readwrite'); t.objectStore('k').put(v, id); t.oncomplete = function () { res(); }; t.onerror = function () { rej(t.error); }; }); }); }
  function kdel(id) { return kdb().then(function (d) { return new Promise(function (res) { var t = d.transaction('k', 'readwrite'); t.objectStore('k').delete(id); t.oncomplete = function () { res(); }; t.onerror = function () { res(); }; }); }).catch(function () { }); }
  // non-extractable AES key that never leaves this browser profile
  function deviceKey(create) {
    return kget('device').then(function (k) {
      if (k || !create) return k || null;
      return root.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']).then(function (nk) { return kput('device', nk).then(function () { return nk; }); });
    });
  }
  function prfKey(prf) {
    var s = root.crypto.subtle;
    return s.importKey('raw', prf, 'HKDF', false, ['deriveKey']).then(function (k) {
      return s.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('dugar-portfolio-account'), info: te.encode('dek-login-v1') }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  // -> { mode:'prf', cred, salt, iv, ct } or { mode:'device', cred, iv, ct }
  function bioWrap(dek) {
    var B = root.Secure.bio, c = SC();
    var enrol = B.enrolled() ? Promise.resolve(B.info()) : B.enrol({ displayName: 'Dugar Portfolio (this device)' });
    return enrol.then(function (info) {
      var salt = c.rand(32);
      return B.verify({ prfSalt: salt }).then(function (r) {
        if (r.prf) return prfKey(r.prf).then(function (k) { return c.aesEnc(k, dek); }).then(function (box) { return { mode: 'prf', cred: info.id, salt: c.b64(salt), iv: box.iv, ct: box.ct }; });
        return deviceKey(true).then(function (k) { return c.aesEnc(k, dek); }).then(function (box) { return { mode: 'device', cred: info.id, iv: box.iv, ct: box.ct }; });
      });
    });
  }
  function bioUnwrap(w) {
    var B = root.Secure.bio, c = SC();
    if (!w || !B.enrolled() || B.info().id !== w.cred) return Promise.reject(new Error('Fingerprint / Face ID login is not set up on this device'));
    if (w.mode === 'prf') return B.verify({ prfSalt: c.unb64(w.salt) }).then(function (r) {
      if (!r.prf) throw new Error('This browser did not return the fingerprint key; use your password');
      return prfKey(r.prf).then(function (k) { return c.aesDec(k, w); });
    });
    return B.verify().then(function () { return deviceKey(false); }).then(function (k) { if (!k) throw new Error('Device key missing; use your password'); return c.aesDec(k, w); })
      .catch(function (e) { throw /fingerprint|face|cancel|password/i.test(e.message) ? e : new Error('Fingerprint login failed; use your password'); });
  }
  function bioForget() { return kdel('device'); }

  var Account = {
    KEY: ACC_KEY, normUserId: normUserId, userIdError: userIdError, normEmail: normEmail, emailError: emailError, sameGoogleEmail: sameGoogleEmail,
    passwordCheck: passwordCheck, genRecoveryKey: genRecoveryKey, normRecoveryKey: normRecoveryKey,
    createKeyring: createKeyring, unwrapWithPassword: unwrapWithPassword, unwrapWithRecovery: unwrapWithRecovery, rewrapPassword: rewrapPassword,
    sealState: sealState, openState: openState, isSyncEnvelope: isSyncEnvelope, decide: decide,
    load: load, save: save, clear: clear, bioWrap: bioWrap, bioUnwrap: bioUnwrap, bioForget: bioForget
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Account;
  else root.Account = Account;
})(typeof window !== 'undefined' ? window : globalThis);
