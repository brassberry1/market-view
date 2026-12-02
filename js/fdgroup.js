/* Dugar Portfolio - FD grouping helpers (2.8.2): Person > Bank on the FDs screen.
 * Works in the browser (window.FdGroup) and in node (module.exports). No DOM.
 *   bankShort(name)            "Union Bank of India" -> "Union Bank", "Kotak Mahindra Bank" -> "Kotak", ...
 *   nameSim(a, b)              0..1 similarity of two person names (case, spacing, titles, OCR slips tolerated)
 *   matchPerson(name, persons) best person for the holder name on a receipt: { person, score, confident, candidates }
 *   group(items, persons)      [{ person, total, count, banks: [{ bank, total, count, items }] }]
 */
(function (root) {
  'use strict';

  // ---------- bank short names ----------
  // order matters: "Union Bank of India" and "Central Bank of India" before "Bank of India"
  var BANK_SHORT = [
    [/\b(state\s*bank\s*of\s*india|s\.?\s*b\.?\s*i\.?)\b/i, 'SBI'],
    [/\bunion\s*bank\b/i, 'Union Bank'],
    [/\bcentral\s*bank\b/i, 'Central Bank'],
    [/\bindian\s*overseas\b|\bi\.?o\.?b\b/i, 'IOB'],
    [/\bbank\s*of\s*baroda\b|\bb\.?o\.?b\b/i, 'Bank of Baroda'],
    [/\bbank\s*of\s*maharashtra\b/i, 'Bank of Maharashtra'],
    [/\bbank\s*of\s*india\b|\bb\.?o\.?i\b/i, 'Bank of India'],
    [/\bpunjab\s*(&|and)?\s*sind\b/i, 'Punjab & Sind'],
    [/\bpunjab\s*national\b|\bp\.?n\.?b\.?\b(?!\s*housing)/i, 'PNB'],
    [/\bpnb\s*housing\b/i, 'PNB Housing'],
    [/\bhdfc\s*(ltd|limited)\b|\bhdfc\s*home\b/i, 'HDFC Ltd'],
    [/\bhdfc\b/i, 'HDFC Bank'],
    [/\bicici\s*home\b/i, 'ICICI Home Finance'],
    [/\bicici\b/i, 'ICICI'],
    [/\baxis\b/i, 'Axis'],
    [/\bkotak\b/i, 'Kotak'],
    [/\bcanara\b/i, 'Canara'],
    [/\bidfc\b/i, 'IDFC First'],
    [/\bidbi\b/i, 'IDBI'],
    [/\byes\s*bank\b/i, 'Yes Bank'],
    [/\bindusind\b/i, 'IndusInd'],
    [/\bindian\s*bank\b/i, 'Indian Bank'],
    [/\bfederal\s*bank\b/i, 'Federal Bank'],
    [/\buco\s*bank\b/i, 'UCO Bank'],
    [/\brbl\b|\bratnakar\b/i, 'RBL'],
    [/\bbandhan\b/i, 'Bandhan'],
    [/\bau\s*small\s*finance\b|\bau\s*bank\b/i, 'AU SFB'],
    [/\bequitas\b/i, 'Equitas SFB'],
    [/\bujjivan\b/i, 'Ujjivan SFB'],
    [/\bsuryoday\b/i, 'Suryoday SFB'],
    [/\butkarsh\b/i, 'Utkarsh SFB'],
    [/\bjana\s*small\b/i, 'Jana SFB'],
    [/\bpost\s*office\b|\bindia\s*post\b|\bpo\s*(td|fd|time\s*deposit)\b|\bnational\s*savings\b/i, 'Post Office'],
    [/\bbajaj\s*fin/i, 'Bajaj Finance'],
    [/\bshriram\b/i, 'Shriram Finance'],
    [/\bmahindra\s*fin/i, 'Mahindra Finance'],
    [/\blic\s*housing\b|\blic\s*hfl\b/i, 'LIC Housing'],
    [/\bsundaram\b/i, 'Sundaram Finance'],
    [/\bkarur\s*vysya\b|\bkvb\b/i, 'Karur Vysya'],
    [/\bsouth\s*indian\s*bank\b/i, 'South Indian Bank'],
    [/\bcity\s*union\b/i, 'City Union'],
    [/\bkarnataka\s*bank\b/i, 'Karnataka Bank'],
    [/\bdcb\b/i, 'DCB'],
    [/\bsaraswat\b/i, 'Saraswat'],
    [/\bcosmos\b/i, 'Cosmos'],
    [/\bkalupur\b/i, 'Kalupur Bank']
  ];
  function titleWord(w) { return /^[A-Z0-9&.]{2,5}$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); }
  function bankShort(name) {
    var s = String(name || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    for (var i = 0; i < BANK_SHORT.length; i++) if (BANK_SHORT[i][0].test(s)) return BANK_SHORT[i][1];
    // unknown bank: drop "Ltd" / "Limited" / "Co-operative" tails and punctuation, keep the rest readable
    s = s.replace(/[.,]+$/g, '').replace(/\b(ltd|limited|pvt|private)\b\.?/ig, ' ').replace(/\s+/g, ' ').trim();
    return s.split(' ').map(titleWord).join(' ') || String(name).trim();
  }

  // ---------- person names ----------
  var TITLES = /\b(mr|mrs|ms|miss|smt|shri|shree|sri|kumari|km|dr|late|master|mstr)\b\.?/g;
  function nameTokens(n) {
    return String(n || '').toLowerCase().replace(/[^a-z ]+/g, ' ').replace(TITLES, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  }
  function lev(a, b) {
    if (a === b) return 0;
    var m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      prev = cur.slice();
    }
    return prev[n];
  }
  function strSim(a, b) { var L = Math.max(a.length, b.length); return L ? 1 - lev(a, b) / L : 1; }
  function tokSim(a, b) {
    if (a === b) return 1;
    if (a.length === 1 || b.length === 1) return a.charAt(0) === b.charAt(0) ? 0.8 : 0; // initials: "I D Dugar"
    return Math.max(0, strSim(a, b));
  }
  // weighted share of tokens in A that have a good partner in B
  function cover(A, B) {
    var w = 0, s = 0;
    A.forEach(function (t) { var best = 0; B.forEach(function (u) { best = Math.max(best, tokSim(t, u)); }); var k = Math.max(2, t.length); w += k; s += k * best; });
    return w ? s / w : 0;
  }
  function isHuf(T) { return T.indexOf('huf') >= 0; }
  // 0..1. HUF and the person of the same name are different holders (never merged), so a HUF mismatch scores 0.
  function nameSim(a, b) {
    var A = nameTokens(a), B = nameTokens(b);
    if (!A.length || !B.length) return 0;
    if (isHuf(A) !== isHuf(B)) return 0;
    var whole = strSim(A.join(''), B.join(''));
    var tok = 0.5 * cover(A, B) + 0.5 * cover(B, A);
    return Math.max(whole, tok);
  }
  var CONFIDENT = 0.8, MARGIN = 0.08;
  // persons: [{ id, name, aliases?: [], profile?: { fullName } }]
  function matchPerson(name, persons) {
    var scored = (persons || []).map(function (p) {
      var names = [p.name].concat(p.aliases || [], p.profile && p.profile.fullName ? [p.profile.fullName] : []);
      var sc = 0; names.forEach(function (n) { sc = Math.max(sc, nameSim(name, n)); });
      return { person: p, score: sc };
    }).filter(function (x) { return x.score > 0; }).sort(function (a, b) { return b.score - a.score; });
    var top = scored[0], second = scored[1];
    var confident = !!top && (top.score >= 0.97 || (top.score >= CONFIDENT && (!second || top.score - second.score >= MARGIN)));
    return { person: top ? top.person : null, score: top ? top.score : 0, confident: confident, candidates: scored.slice(0, 4) };
  }

  // ---------- grouping ----------
  // items: [{ personId, bank, value, ... }], persons: [{ id, name }] (their order is kept; unknown person last)
  function group(items, persons) {
    var order = (persons || []).map(function (p) { return p.id; }), byP = {};
    (items || []).forEach(function (it) {
      var pid = it.personId || '';
      var g = byP[pid] || (byP[pid] = { person: (persons || []).filter(function (p) { return p.id === pid; })[0] || null, personId: pid, total: 0, count: 0, banksBy: {} });
      var bk = it.bankShort || bankShort(it.bank) || 'Other';
      var b = g.banksBy[bk] || (g.banksBy[bk] = { bank: bk, total: 0, count: 0, items: [] });
      b.items.push(it); b.count++; b.total += +it.value || 0; g.count++; g.total += +it.value || 0;
    });
    return Object.keys(byP).map(function (k) {
      var g = byP[k];
      g.banks = Object.keys(g.banksBy).map(function (b) { return g.banksBy[b]; }).sort(function (a, b) { return b.total - a.total || a.bank.localeCompare(b.bank); });
      delete g.banksBy; return g;
    }).sort(function (a, b) {
      var ia = order.indexOf(a.personId), ib = order.indexOf(b.personId);
      if (ia < 0) ia = 1e6; if (ib < 0) ib = 1e6;
      return ia - ib || b.total - a.total;
    });
  }
  // one-time data migration: every FD gets bankShort from its bank field (kept in sync on save)
  function migrateFds(state) {
    var n = 0;
    ((state && state.holdings) || []).forEach(function (h) { if (h.type === 'fd') { var b = bankShort(h.bank); if (h.bankShort !== b) { h.bankShort = b; n++; } } });
    return n;
  }

  var FdGroup = { bankShort: bankShort, nameTokens: nameTokens, nameSim: nameSim, matchPerson: matchPerson, group: group, migrateFds: migrateFds, CONFIDENT: CONFIDENT };
  if (typeof module !== 'undefined' && module.exports) module.exports = FdGroup;
  else root.FdGroup = FdGroup;
})(typeof window !== 'undefined' ? window : this);
