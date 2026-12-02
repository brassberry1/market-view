/* Dugar Portfolio 2.11.0 - global search (pure, no DOM). Browser: window.GSearch. Node: module.exports.
 * build(state, opts) -> index of entries { kind, id, label, sub, icon, hay } over stocks, mutual funds, FDs,
 * other assets, people (main names), sub-folders, screens and reports. query(index, q, limit) -> ranked entries. */
(function (root) {
  'use strict';
  var C = root.Core || (typeof require === 'function' ? require('./core.js') : null);
  var KIND_ORDER = ['screen', 'report', 'person', 'folder', 'stock', 'mf', 'fd', 'other'];
  var KIND_LABEL = { screen: 'Screens', report: 'Reports', person: 'People', folder: 'Sub-folders & accounts', stock: 'Stocks', mf: 'Mutual funds', fd: 'Fixed deposits', other: 'Other assets' };
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9₹&]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function compact(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }

  // opts: { dests: [{id, icon, label, kind:'screen'|'report'}], folderLabel(m), personName(pid), platform(h, m) }
  function build(state, opts) {
    opts = opts || {}; state = state || {};
    var out = [], mById = {}, pById = {};
    (state.members || []).forEach(function (m) { mById[m.id] = m; });
    (state.persons || []).forEach(function (p) { pById[p.id] = p; });
    function whoOf(mid) { var m = mById[mid], p = m && pById[m.personId]; return (p ? p.name : '') + (m ? ' › ' + (opts.folderLabel ? opts.folderLabel(m) : m.name) : ''); }
    function push(e) { e.hay = norm(e.label + ' ' + (e.sub || '') + ' ' + (e.keys || '')); e.hayC = compact(e.label + ' ' + (e.keys || '')); delete e.keys; out.push(e); }
    (opts.dests || []).forEach(function (d) { push({ kind: d.kind || 'screen', id: d.id, label: d.label, icon: d.icon || '•', sub: d.kind === 'report' ? (d.group || 'Report') : 'Open screen', keys: d.keys || '' }); });
    (state.persons || []).forEach(function (p) {
      var f = p.profile || {};
      push({ kind: 'person', id: p.id, label: p.name, icon: '👤', sub: [p.entity && p.entity !== 'Individual' ? p.entity : '', p.relation].filter(Boolean).join(' · ') || 'Person', keys: (f.fullName || '') + ' ' + (p.aliases || []).join(' ') });
    });
    (state.members || []).forEach(function (m) {
      var p = pById[m.personId], lbl = opts.folderLabel ? opts.folderLabel(m) : m.name;
      push({ kind: 'folder', id: m.id, label: (p ? p.name + ' › ' : '') + lbl, icon: '🗂️', sub: [m.broker, m.dpId ? (m.depository || 'DP') + ' ' + m.dpId : ''].filter(Boolean).join(' · ') || 'Sub-folder', keys: m.name + ' ' + (m.broker || '') + ' ' + (m.dpId || '') + ' ' + (m.clientId || '') });
    });
    var seen = {};
    (state.holdings || []).forEach(function (h) {
      var cls = C ? C.viewClass(h) : h.type, who = whoOf(h.memberId);
      if (cls === 'stock') {
        var sym = C ? C.cleanSymbol(h.symbol || '') : h.symbol, k = 'S|' + sym + '|' + (h.position || '');
        if (seen[k]) { seen[k].n++; return; }
        var lab = C && C.stockLabel ? C.stockLabel(h) : sym;
        var e = { kind: 'stock', id: h.id, label: lab, icon: '📈', sub: (h.name && h.name !== lab ? h.name + ' · ' : '') + who, keys: sym + ' ' + (h.name || '') + ' ' + (h.isin || '') + ' ' + (h.source || ''), n: 1 };
        seen[k] = e; push(e);
      } else if (cls === 'mf') {
        var pl = opts.platform ? opts.platform(h, mById[h.memberId]) : (h.source || '');
        push({ kind: 'mf', id: h.id, label: h.name || h.msId || 'Mutual fund', icon: '🧺', sub: who + (h.folio ? ' · Folio ' + h.folio : '') + (pl ? ' · ' + pl : ''), keys: (h.schemeCode || '') + ' ' + (h.isin || '') + ' ' + (h.msId || '') + ' ' + (h.folio || '') + ' ' + pl });
      } else if (cls === 'fd') {
        push({ kind: 'fd', id: h.id, label: (h.bankShort || h.bank || 'FD') + (h.fdNo ? ' #' + h.fdNo : ''), icon: '🏦', sub: who + (h.principal ? ' · ₹' + (C ? C.fmtNum(+h.principal, 0) : h.principal) : '') + (h.fdStatus === 'closed' || h.fdStatus === 'redeemed' ? ' · redeemed' : (h.fdStatus === 'renewed' ? ' · renewed' : '')), keys: (h.bank || '') + ' ' + (h.fdNo || '') + ' ' + (h.holderName || '') + ' ' + (h.nominee || '') + ' fd fixed deposit' });
      } else {
        push({ kind: 'other', id: h.id, label: h.name || (C ? C.CLASS_LABEL[h.type] : h.type) || 'Asset', icon: '💼', sub: who + ' · ' + ((C && C.CLASS_LABEL[h.type]) || h.type), keys: h.type + ' ' + (h.notes || '') });
      }
    });
    out.forEach(function (e) { if (e.n > 1) e.sub += ' · ' + e.n + ' holdings'; });
    return out;
  }
  function score(e, toks, qc) {
    var s = 0, lab = norm(e.label);
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i], at = e.hay.indexOf(t);
      if (at < 0 && e.hayC.indexOf(compact(t)) < 0) return 0;
      if (lab.indexOf(t) === 0) s += 6; else if ((' ' + lab).indexOf(' ' + t) >= 0) s += 4; else if (at >= 0 && (' ' + e.hay).indexOf(' ' + t) >= 0) s += 2; else s += 1;
    }
    if (qc && compact(e.label) === qc) s += 10;
    if (e.kind === 'screen' || e.kind === 'report') s += 0.5;
    return s;
  }
  function query(index, q, limit) {
    var toks = norm(q).split(' ').filter(Boolean), qc = compact(q);
    if (!toks.length) return [];
    var hits = [];
    (index || []).forEach(function (e) { var sc = score(e, toks, qc); if (sc > 0) hits.push({ e: e, s: sc }); });
    hits.sort(function (a, b) { return b.s - a.s || KIND_ORDER.indexOf(a.e.kind) - KIND_ORDER.indexOf(b.e.kind) || String(a.e.label).localeCompare(String(b.e.label)); });
    return hits.slice(0, limit || 60).map(function (h) { return h.e; });
  }
  // results grouped in a fixed order: [{ kind, label, items }]
  function group(list) {
    var by = {}; list.forEach(function (e) { (by[e.kind] = by[e.kind] || []).push(e); });
    return KIND_ORDER.filter(function (k) { return by[k]; }).map(function (k) { return { kind: k, label: KIND_LABEL[k], items: by[k] }; });
  }
  var GSearch = { build: build, query: query, group: group, KIND_LABEL: KIND_LABEL, norm: norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = GSearch;
  else root.GSearch = GSearch;
})(typeof window !== 'undefined' ? window : this);
