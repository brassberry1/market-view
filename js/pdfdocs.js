/* Dugar Portfolio 2.10.0 (2.11.0: DP ID / client ID, MF broker, volume vs average) - Downloads: every statement and report as a designed PDF, made offline in the browser.
 * Part 1 (pure, node-testable): build "doc specs" from the app state:
 *   { file, title, who, sub, blocks: [ {type:'kpis'|'h'|'kv'|'table'|'note'|'break'|'chart', ...} ] }
 * Part 2 (browser only): render specs with jsPDF + AutoTable (lib/, loaded on demand) and the embedded Poppins
 *   font (lib/pdf-fonts.js, includes the rupee sign); pack several PDFs into a ZIP (store, no compression).
 * Browser: window.PdfDocs. Node: module.exports. Depends on Core and Analytics. */
(function (root) {
  'use strict';
  var C = root.Core || (typeof require === 'function' ? require('./core.js') : null);
  var A = root.Analytics || (typeof require === 'function' ? require('./analytics.js') : null);
  var DAY = 86400000;

  // ---------------- formatting ----------------
  function fin(v) { return typeof v === 'number' && isFinite(v); }
  function inr(n, dec) { return fin(n) ? C.fmtINR(n, dec === undefined ? 0 : dec) : '—'; }
  function lakh(n) { return fin(n) ? C.fmtShort(n) : '—'; }
  function sInr(n) { return fin(n) ? (n > 0 ? '+' : '') + C.fmtINR(n, 0) : '—'; }
  function tone(n) { return n > 0 ? 'gain' : (n < 0 ? 'loss' : ''); }
  function money(n) { return { t: inr(n), tone: '' }; }
  function gl(n) { return { t: sInr(n), tone: tone(n) }; }
  function pct(n) { return { t: fin(n) ? C.fmtPct(n) : '—', tone: fin(n) ? tone(n) : '' }; }
  function num(n, d) { return fin(+n) && n !== '' && n !== null ? C.fmtNum(+n, d === undefined ? 2 : d) : '—'; }
  function dt(d) { if (!d) return '—'; var x = d instanceof Date ? d : C.parseDate(d); return x ? C.fmtDate(x) : String(d); }
  function txt(v) { return v === undefined || v === null || v === '' ? '—' : String(v); }
  function slug(s) { return String(s || 'all').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'all'; }
  function stamp(now) { var d = new Date(now + 5.5 * 3600000); return d.toISOString().slice(0, 10); }
  // mask an ID: keep the last 4 characters (Aadhaar xxxx xxxx 1234, account XXXXXX5678)
  function mask(v, keep) {
    var s = String(v || '').replace(/\s+/g, ''); if (!s) return '—';
    keep = keep === undefined ? 4 : keep;
    if (s.length <= keep) return s;
    var m = s.slice(0, -keep).replace(/[A-Za-z0-9]/g, 'X') + s.slice(-keep);
    return /^\d{12}$/.test(s) ? 'XXXX XXXX ' + s.slice(-4) : m;
  }
  function maskPan(v) { var s = String(v || '').toUpperCase(); return /^[A-Z]{5}\d{4}[A-Z]$/.test(s) ? s.slice(0, 2) + 'XXXXX' + s.slice(7) : mask(s); }

  // ---------------- state helpers ----------------
  function ctxOf(env) { return { quotes: env.quotes || {}, navs: env.navs || {}, stats: env.stats || {} }; }
  function personById(env, id) { return (env.S.persons || []).filter(function (p) { return p.id === id; })[0]; }
  function memberById(env, id) { return (env.S.members || []).filter(function (m) { return m.id === id; })[0]; }
  function foldersOf(env, pid) { return (env.S.members || []).filter(function (m) { return m.personId === pid; }); }
  function folderName(env, mid) { if (env.folderLabel) return env.folderLabel(mid); var m = memberById(env, mid); return m ? m.name : 'No folder'; }
  function personOfMember(env, mid) { var m = memberById(env, mid); return m ? personById(env, m.personId) : null; }
  function personNameOf(env, mid) { var p = personOfMember(env, mid); return p ? p.name : 'Unassigned'; }
  // scope: {type:'family'} | {type:'person', id} | {type:'folder', id}
  function scopeIds(env, scope) {
    if (!scope || scope.type === 'family') return null;
    if (scope.type === 'folder') return [scope.id];
    return foldersOf(env, scope.id).map(function (m) { return m.id; });
  }
  function scopeName(env, scope) {
    if (!scope || scope.type === 'family') return 'Whole family';
    if (scope.type === 'folder') { var m = memberById(env, scope.id); return m ? personNameOf(env, m.id) + ' > ' + folderName(env, m.id) : 'Folder'; }
    var p = personById(env, scope.id); return p ? p.name : 'Person';
  }
  function summ(env, scope, opts) { var ids = scopeIds(env, scope); return C.summarize(env.S, ctxOf(env), Object.assign({ memberIds: ids || undefined }, opts || {})); }
  function persons(env, scope) {
    var ps = env.S.persons || [];
    if (scope && scope.type === 'person') return ps.filter(function (p) { return p.id === scope.id; });
    if (scope && scope.type === 'folder') { var m = memberById(env, scope.id); return ps.filter(function (p) { return m && p.id === m.personId; }); }
    return ps;
  }
  function holdingXirr(r, now) {
    var d = r.h && C.parseDate(r.h.buyDate || r.h.startDate);
    if (!d || !(r.invested > 0) || !(r.value > 0) || now - d < 30 * DAY) return NaN;
    var x = A.xirr([{ t: +d, v: -r.invested }, { t: now, v: r.value }]);
    return fin(x) ? x * 100 : NaN;
  }
  function base(env, scope, title, fileKey, sub) {
    var who = scopeName(env, scope);
    return { title: title, who: who, sub: sub || '', file: 'Dugar-' + fileKey + '-' + slug(who) + '-' + stamp(env.now) + '.pdf', blocks: [] };
  }
  function kpis(items) { return { type: 'kpis', items: items }; }
  function h(text, color) { return { type: 'h', text: text, color: color || '' }; }
  function chart(title, items) { return { type: 'chart', title: title, items: items.filter(function (x) { return fin(x.value) && x.value > 0; }) }; }
  function note(text) { return { type: 'note', text: text }; }
  function table(head, rows, o) { o = o || {}; return { type: 'table', head: head, rows: rows, foot: o.foot || null, num: o.num || [], widths: o.widths || null, empty: o.empty || 'Nothing to show' }; }
  function kv(rows) { return { type: 'kv', rows: rows.filter(function (r) { return r; }) }; }

  // ---------------- profile (personal details) ----------------
  function profileBlocks(env, p, full) {
    var f = p.profile || {}, n = f.nominee || {}, b = [];
    var huf = p.entity === 'HUF';
    b.push(kv([['Full name', txt(f.fullName || p.name)], ['Entity', txt(p.entity)], ['Relation', txt(p.relation)],
      [huf ? 'Karta' : 'Date of birth', huf ? txt(f.karta) : dt(f.dob)], ['Father\'s name', txt(f.fatherName)], ['Gender', txt(f.gender)],
      ['PAN', f.pan ? (env.maskIds === false ? f.pan : maskPan(f.pan)) : '—'], ['Aadhaar', f.aadhaar ? (env.maskIds === false ? f.aadhaar : mask(f.aadhaar)) : '—'],
      ['Phone', txt(f.phone)], ['Email', txt(f.email)], f.ckyc ? ['CKYC', mask(f.ckyc)] : null,
      ['Address', txt(f.address)]]));
    if (!full) return b;
    var banks = f.banks || [], demats = f.demats || [];
    b.push(h('Bank accounts'));
    b.push(table(['Bank', 'Type', 'Account no.', 'IFSC', 'Branch'], banks.map(function (x) { return [txt(x.bank), txt(x.type), x.acct ? mask(x.acct) : '—', txt(x.ifsc), txt(x.branch)]; }), { empty: 'No bank accounts added' }));
    b.push(h('Demat / broker accounts'));
    b.push(table(['Broker', 'Depository', 'Client ID', 'DP / BO ID'], demats.map(function (x) { return [txt(x.broker), txt(x.dp), x.clientId ? mask(x.clientId) : '—', x.boId ? mask(x.boId) : '—']; }), { empty: 'No demat accounts added' }));
    b.push(h('Nominee'));
    b.push(kv([['Name', txt(n.name)], ['Relation', txt(n.relation)], ['Phone', txt(n.phone)], ['Share', txt(n.share)]]));
    if (f.insurance || f.notes) { b.push(h('Insurance & notes')); b.push(kv([['Insurance', txt(f.insurance)], ['Notes', txt(f.notes)]])); }
    return b;
  }

  // ---------------- holdings tables ----------------
  function stockTable(env, rows, withWho) {
    var t = { inv: 0, val: 0, pnl: 0 };
    var body = rows.map(function (r) {
      t.inv += r.invested; t.val += r.value; t.pnl += r.pnl;
      var row = [C.stockLabel(r.h) + (r.h.position === 'short' ? ' (short)' : ''), num(r.h.qty, 4), inr(+r.h.avgPrice, 2), r.m.hasPrice ? inr(r.m.price, 2) : (r.m.price > 0 ? inr(r.m.price, 2) + '*' : '—'), money(r.invested), money(r.value), gl(r.pnl), pct(r.pnlPct)];
      if (withWho) row.splice(1, 0, personNameOf(env, r.memberId) + ' > ' + folderName(env, r.memberId) + (r.h.source && r.h.source !== 'Manual' ? ' · ' + r.h.source : ''));
      else row.splice(1, 0, txt(r.h.source || folderName(env, r.memberId)));
      return row;
    });
    var head = ['Stock', withWho ? 'Person > folder' : 'Broker', 'Qty', 'Avg', 'Price', 'Invested', 'Value', 'Gain / loss', 'Gain %'];
    var foot = ['Total · ' + rows.length, '', '', '', '', inr(t.inv), inr(t.val), gl(t.pnl), pct(t.inv ? t.pnl / t.inv * 100 : NaN)];
    return table(head, body, { foot: rows.length ? foot : null, num: [2, 3, 4, 5, 6, 7, 8], empty: 'No stocks' });
  }
  // 2.11.0: broker / distributor / platform of a fund (user's choice, else the sub-folder's broker, else the statement source)
  function platformOf(env, r) { return C.mfPlatform ? C.mfPlatform(r.h, memberById(env, r.memberId)) : ''; }
  function platformTable(env, rows) {
    var by = {}, order = [];
    rows.forEach(function (r) { var k = platformOf(env, r) || 'Not set'; if (!by[k]) { by[k] = { n: 0, inv: 0, val: 0, ppl: {} }; order.push(k); } var b = by[k]; b.n++; b.inv += r.invested; b.val += r.value; b.ppl[personNameOf(env, r.memberId)] = 1; });
    order.sort(function (a, b) { return by[b].val - by[a].val; });
    var T = rows.reduce(function (s, r) { return s + r.value; }, 0);
    return table(['Broker / platform', 'People', 'Schemes', 'Invested', 'Value', 'Gain / loss', 'Gain %', 'Share'], order.map(function (k) { var b = by[k]; return [k, Object.keys(b.ppl).join(', '), String(b.n), money(b.inv), money(b.val), gl(b.val - b.inv), pct(b.inv ? (b.val - b.inv) / b.inv * 100 : NaN), (b.val / (T || 1) * 100).toFixed(1) + '%']; }), { num: [2, 3, 4, 5, 6, 7], empty: 'No mutual funds' });
  }
  // 2.11.0: demat ids of a sub-folder: DP ID in full (it identifies the depository participant), client ID masked (last 4)
  function dpCell(m) { return m && m.dpId ? (m.depository ? m.depository + ' ' : '') + m.dpId : '—'; }
  function clientCell(m) { return m && m.dpClientId ? mask(m.dpClientId) : '—'; }
  function mfRows(env, rows) {
    // group: person > folio > scheme
    return rows.slice().sort(function (a, b) {
      var pa = personNameOf(env, a.memberId), pb = personNameOf(env, b.memberId);
      return pa.localeCompare(pb) || String(a.h.folio || '~').localeCompare(String(b.h.folio || '~')) || String(a.name).localeCompare(String(b.name));
    });
  }
  function mfTable(env, rows, withWho) {
    var t = { inv: 0, val: 0, pnl: 0 }, body = [], lastP = null, sub = null;
    function flushSub() { if (sub && withWho && sub.n > 1) body.push({ sub: true, c: [lastP + ' · subtotal', '', '', '', '', inr(sub.inv), inr(sub.val), gl(sub.val - sub.inv), pct(sub.inv ? (sub.val - sub.inv) / sub.inv * 100 : NaN), ''] }); }
    mfRows(env, rows).forEach(function (r) {
      var pn = personNameOf(env, r.memberId);
      if (withWho && pn !== lastP) { flushSub(); lastP = pn; sub = { inv: 0, val: 0, n: 0 }; body.push({ group: true, c: [pn] }); }
      if (sub) { sub.inv += r.invested; sub.val += r.value; sub.n++; }
      t.inv += r.invested; t.val += r.value; t.pnl += r.pnl;
      var nm = r.name + (r.h.schemeCode ? '\nAMFI ' + r.h.schemeCode : (r.h.msId ? '\nCode ' + r.h.msId + ' (scheme to be confirmed)' : ''));
      var plat = platformOf(env, r);
      body.push([nm, txt(r.h.folio) + (plat ? '\n' + plat : ''), num(r.h.units, 3), r.m.hasPrice ? num(r.m.price, 4) : (r.m.price > 0 ? num(r.m.price, 4) + '*' : '—'), num(r.h.units && r.invested ? r.invested / r.h.units : NaN, 4), money(r.invested), money(r.value), gl(r.pnl), pct(r.pnlPct), pct(holdingXirr(r, env.now))]);
    });
    flushSub();
    var foot = ['Total · ' + rows.length + ' scheme' + (rows.length === 1 ? '' : 's'), '', '', '', '', inr(t.inv), inr(t.val), gl(t.pnl), pct(t.inv ? t.pnl / t.inv * 100 : NaN), ''];
    return table(['Scheme', 'Folio no. / broker', 'Units', 'NAV', 'Avg NAV', 'Invested', 'Value', 'Gain / loss', 'Gain %', 'XIRR'], body, { foot: rows.length ? foot : null, num: [2, 3, 4, 5, 6, 7, 8, 9], empty: 'No mutual funds' });
  }
  var INSTR = { renew: 'Auto renewal', withdraw: 'Withdraw on maturity', unsure: 'Not sure' };
  function fdStatus(r) {
    var hh = r.h, f = r.m.fd || {};
    if (hh.fdStatus === 'closed' || hh.fdStatus === 'redeemed') return 'Redeemed' + (hh.closedDate ? ' ' + dt(hh.closedDate) : '');
    if (hh.fdStatus === 'renewed') return 'Renewed' + (hh.closedDate ? ' ' + dt(hh.closedDate) : '');
    if (f.matured) return 'Matured, not redeemed';
    return 'Active · ' + (fin(f.daysLeft) ? f.daysLeft + ' days left' : '');
  }
  function fdTable(env, rows, withWho) {
    var t = { p: 0, m: 0, v: 0 }, body = [], lastP = null;
    rows.slice().sort(function (a, b) { return personNameOf(env, a.memberId).localeCompare(personNameOf(env, b.memberId)) || String(a.h.bankShort || a.h.bank).localeCompare(String(b.h.bankShort || b.h.bank)) || ((a.m.fd && a.m.fd.maturityDate) - (b.m.fd && b.m.fd.maturityDate)); }).forEach(function (r) {
      var pn = personNameOf(env, r.memberId), f = r.m.fd || {};
      if (withWho && pn !== lastP) { lastP = pn; body.push({ group: true, c: [pn] }); }
      var mv = +r.h.maturityAmount > 0 ? +r.h.maturityAmount : f.maturity;
      t.p += +r.h.principal || 0; t.m += fin(mv) ? mv : 0; t.v += r.value;
      body.push([txt(r.h.bank), txt(r.h.fdNo), txt(r.h.holderName || pn), txt(r.h.nominee), money(+r.h.principal), (+r.h.rate || 0) + '%', dt(r.h.startDate), dt(f.maturityDate), money(mv), money(r.value), fdStatus(r) + (r.h.maturityInstr ? '\n' + INSTR[r.h.maturityInstr] : '')]);
    });
    var foot = ['Total · ' + rows.length + ' FD' + (rows.length === 1 ? '' : 's'), '', '', '', inr(t.p), '', '', '', inr(t.m), inr(t.v), ''];
    return table(['Bank', 'FD no.', 'Holder', 'Nominee', 'Principal', 'Rate', 'Start', 'Maturity', 'Maturity value', 'Value today', 'Status / renewal'], body, { foot: rows.length ? foot : null, num: [4, 5, 8, 9], empty: 'No fixed deposits' });
  }
  function otherTable(env, rows, withWho) {
    var t = { i: 0, v: 0 };
    var body = rows.map(function (r) { t.i += r.invested; t.v += r.value; return [txt(r.name), C.CLASS_LABEL[r.cls] || 'Other', withWho ? personNameOf(env, r.memberId) : txt(folderName(env, r.memberId)), dt(r.h.date), money(r.invested), money(r.value), gl(r.pnl), txt(r.h.notes)]; });
    return table(['Asset', 'Type', withWho ? 'Person' : 'Folder', 'Date', 'Invested', 'Value', 'Gain / loss', 'Notes'], body, { foot: rows.length ? ['Total · ' + rows.length, '', '', '', inr(t.i), inr(t.v), gl(t.v - t.i), ''] : null, num: [4, 5, 6], empty: 'No other assets' });
  }
  // 2.14.6: Sovereign Gold Bonds and bonds
  function debtStatus(r) { if (C.debtRedeemed(r.h)) return 'Redeemed' + (r.h.closedDate ? ' ' + dt(r.h.closedDate) : ''); return r.m.matured ? 'Matured, not redeemed' : 'Active'; }
  function sgbTable(env, rows, withWho) {
    var t = { g: 0, i: 0, v: 0, p: 0 };
    var body = rows.map(function (r) { var i = r.m.sgb || {}; t.g += +r.h.qty || 0; t.i += r.invested; t.v += r.value; t.p += i.paid || 0;
      return [txt(r.name) + (r.h.symbol ? '\n' + C.cleanSymbol(r.h.symbol) : ''), withWho ? personNameOf(env, r.memberId) : txt(folderName(env, r.memberId)), +r.h.qty > 0 ? C.fmtNum(r.h.qty, 4) : '—', +r.h.issuePrice > 0 ? money(+r.h.issuePrice) : '—', dt(i.issueDate), dt(i.maturityDate), money(r.invested), money(r.value), money(i.paid || 0), i.next ? dt(i.next) + '\n' + inr(i.nextAmount) : '—', debtStatus(r)]; });
    return table(['Series', withWho ? 'Person' : 'Folder', 'Grams', 'Issue price', 'Issued', 'Matures', 'Invested', 'Value', 'Interest so far', 'Next payout', 'Status'], body, { foot: rows.length ? ['Total · ' + rows.length, '', C.fmtNum(t.g, 3), '', '', '', inr(t.i), inr(t.v), inr(t.p), '', ''] : null, num: [2, 3, 6, 7, 8], empty: 'No Sovereign Gold Bonds' });
  }
  function bondTable(env, rows, withWho) {
    var t = { i: 0, v: 0, a: 0 };
    var body = rows.map(function (r) { var i = r.m.bond || {}; t.i += r.invested; t.v += r.value; t.a += i.accrued || 0;
      return [txt(r.name) + (r.h.isin ? '\n' + r.h.isin : ''), withWho ? personNameOf(env, r.memberId) : txt(folderName(env, r.memberId)), +r.h.qty > 0 ? C.fmtNum(r.h.qty, 4) : '—', +r.h.faceValue > 0 ? money(+r.h.faceValue) : '—', +r.h.coupon > 0 ? (+r.h.coupon) + '% ' + C.couponText(r.h.couponFreq) : '—', dt(i.maturityDate), money(r.invested), money(r.value), money(i.accrued || 0), debtStatus(r)]; });
    return table(['Bond', withWho ? 'Person' : 'Folder', 'Qty', 'Face value', 'Coupon', 'Matures', 'Invested', 'Value', 'Accrued coupon', 'Status'], body, { foot: rows.length ? ['Total · ' + rows.length, '', '', '', '', '', inr(t.i), inr(t.v), inr(t.a), ''] : null, num: [2, 3, 6, 7, 8], empty: 'No bonds' });
  }
  function debtBlocks(env, d, t, withWho) {
    var sg = byType(t, 'sgb'), bd = byType(t, 'bond');
    if (sg.length) { d.blocks.push(h('Sovereign Gold Bonds')); d.blocks.push(sgbTable(env, sg, withWho)); }
    if (bd.length) { d.blocks.push(h('Bonds')); d.blocks.push(bondTable(env, bd, withWho)); }
  }
  // the classes of a chart / table: SGBs / bonds only when held
  function classKeys(t) { return ['stock', 'mf', 'fd'].concat(['sgb', 'bond'].filter(function (k) { return byType(t, k).length; })).concat(['other']); }
  function sgbDoc(env, scope) {
    var d = base(env, scope, 'Sovereign Gold Bonds', 'sgbs', 'Series, grams, issue price, interest received, next payout, maturity'), t = summ(env, scope, { cls: 'sgb', includeClosed: true });
    var act = t.rows.filter(function (r) { return !C.debtRedeemed(r.h); });
    var V = act.reduce(function (s, r) { return s + r.value; }, 0), I = act.reduce(function (s, r) { return s + r.invested; }, 0), P = act.reduce(function (s, r) { return s + ((r.m.sgb || {}).paid || 0); }, 0), G = act.reduce(function (s, r) { return s + (+r.h.qty || 0); }, 0);
    d.blocks.push(kpis([{ label: 'Value', value: lakh(V), sub: inr(V) }, { label: 'Invested', value: lakh(I) }, { label: 'Gold', value: C.fmtNum(G, 3) + ' g', sub: act.length + ' SGBs' }, { label: 'Interest so far', value: lakh(P), tone: 'gain' }]));
    d.blocks.push(sgbTable(env, t.rows, true));
    d.blocks.push(note('Interest: 2.5% a year on the issue price, paid half-yearly. Value: live NSE / BSE price of the SGB when loaded, else the price per gram you set, else the issue / buy price. A matured SGB keeps counting until marked redeemed.'));
    return d;
  }
  function bondDoc(env, scope) {
    var d = base(env, scope, 'Bonds', 'bonds', 'Bonds, NCDs, G-secs and T-bills: coupon, accrued interest, maturity'), t = summ(env, scope, { cls: 'bond', includeClosed: true });
    var act = t.rows.filter(function (r) { return !C.debtRedeemed(r.h); });
    var V = act.reduce(function (s, r) { return s + r.value; }, 0), I = act.reduce(function (s, r) { return s + r.invested; }, 0), A = act.reduce(function (s, r) { return s + ((r.m.bond || {}).accrued || 0); }, 0), Y = act.reduce(function (s, r) { return s + ((r.m.bond || {}).perYear || 0); }, 0);
    d.blocks.push(kpis([{ label: 'Value', value: lakh(V), sub: inr(V) }, { label: 'Invested', value: lakh(I) }, { label: 'Coupon a year', value: lakh(Y), sub: act.length + ' bonds' }, { label: 'Accrued coupon', value: lakh(A), tone: 'gain' }]));
    d.blocks.push(bondTable(env, t.rows, true));
    d.blocks.push(note('Value: live price for a listed bond when loaded, else the price you set, else face value; a matured bond counts at face value until marked redeemed.'));
    return d;
  }
  function classSummary(t) {
    var keys = Object.keys(t.byClass || {}).sort(function (a, b) { return (t.byClass[b] || 0) - (t.byClass[a] || 0); });
    return table(['Asset class', 'Value', 'Share'], keys.map(function (k) { return [C.CLASS_LABEL[k] || k, money(t.byClass[k]), ((t.byClass[k] || 0) / (t.value || 1) * 100).toFixed(1) + '%']; }), { foot: keys.length ? ['Total', inr(t.value), '100%'] : null, num: [1, 2], empty: 'No holdings' });
  }
  function headKpis(t) {
    return kpis([{ label: 'Net worth', value: lakh(t.value), sub: inr(t.value) }, { label: 'Invested', value: lakh(t.invested), sub: inr(t.invested) },
      { label: 'Gain / loss', value: (t.pnl > 0 ? '+' : '') + lakh(t.pnl), sub: C.fmtPct(t.pnlPct), tone: tone(t.pnl) }, { label: 'Holdings', value: String(t.rows.length), sub: 'stocks, funds, FDs, other' }]);
  }
  function byType(t, k) { return t.rows.filter(function (r) { return C.viewClass(r.h) === k; }); }

  // ---------------- documents ----------------
  function familyProfile(env, scope) {
    scope = scope || { type: 'family' };
    var d = base(env, scope, 'Family profile', 'family-profile', 'Persons, sub-folders, brokers, net worth and holdings');
    var t = summ(env, scope), ps = persons(env, scope);
    d.blocks.push(headKpis(t));
    d.blocks.push(h('Net worth by person'));
    var rows = ps.map(function (p) {
      var pt = C.summarize(env.S, ctxOf(env), { memberIds: foldersOf(env, p.id).map(function (m) { return m.id; }) });
      return { p: p, t: pt };
    });
    var ck = classKeys(t), CN = { stock: 'Stocks', mf: 'Mutual funds', fd: 'FDs', sgb: 'SGBs', bond: 'Bonds', other: 'Other' };
    var tv = function (k) { return byType(t, k).reduce(function (s, r) { return s + r.value; }, 0); };
    d.blocks.push(table(['Person', 'Entity'].concat(ck.map(function (k) { return CN[k]; })).concat(['Net worth', 'Share', 'Gain / loss']), rows.map(function (x) {
      var bc0 = function (k) { return x.t.rows.filter(function (r) { return C.viewClass(r.h) === k; }).reduce(function (s, r) { return s + r.value; }, 0); }, bc = function (k) { var v = bc0(k); return v ? v : NaN; };
      return [x.p.name + (x.p.relation ? '\n' + x.p.relation : ''), txt(x.p.entity)].concat(ck.map(function (k) { return lakh(bc(k)); })).concat([money(x.t.value), (x.t.value / (t.value || 1) * 100).toFixed(1) + '%', gl(x.t.pnl)]);
    }), { foot: ['Total', ''].concat(ck.map(function (k) { return lakh(tv(k)); })).concat([inr(t.value), '100%', gl(t.pnl)]), num: ck.map(function (k, i) { return i + 2; }).concat([ck.length + 2, ck.length + 3, ck.length + 4]) }));
    d.blocks.push(h('Net worth by asset class'));
    d.blocks.push(classSummary(t));
    d.blocks.push(chart('Portfolio value by asset class', classKeys(t).map(function (k) {
      return { label: C.CLASS_LABEL[k] || k, value: byType(t, k).reduce(function (s, r) { return s + r.value; }, 0), display: lakh(byType(t, k).reduce(function (s, r) { return s + r.value; }, 0)) };
    })));
    d.blocks.push(h('Sub-folders & brokers'));
    var ids = scopeIds(env, scope);
    var folders = (env.S.members || []).filter(function (m) { return !ids || ids.indexOf(m.id) >= 0; });
    d.blocks.push(table(['Person', 'Sub-folder', 'Kind', 'Broker / bank', 'DP ID', 'Client ID', 'Holdings', 'Value'], folders.map(function (m) {
      var ft = C.summarize(env.S, ctxOf(env), { memberId: m.id });
      return [personNameOf(env, m.id), folderName(env, m.id), ({ demat: 'Demat', mf: 'Mutual funds', fd: 'Fixed deposits', other: 'Other' })[m.kind] || txt(m.kind), txt(m.broker), dpCell(m), clientCell(m), String(ft.rows.length), money(ft.value)];
    }).sort(function (a, b) { return a[0].localeCompare(b[0]); }), { num: [6, 7] }));
    rows.forEach(function (x) {
      d.blocks.push({ type: 'break' });
      d.blocks.push(h(x.p.name + (x.p.entity && x.p.entity !== 'Individual' ? ' (' + x.p.entity + ')' : ''), x.p.color));
      profileBlocks(env, x.p, true).forEach(function (b) { d.blocks.push(b); });
      d.blocks.push(kpis([{ label: 'Net worth', value: lakh(x.t.value) }, { label: 'Invested', value: lakh(x.t.invested) }, { label: 'Gain / loss', value: (x.t.pnl > 0 ? '+' : '') + lakh(x.t.pnl), sub: C.fmtPct(x.t.pnlPct), tone: tone(x.t.pnl) }, { label: 'Holdings', value: String(x.t.rows.length) }]));
      d.blocks.push(classSummary(x.t));
      d.blocks.push(chart('Net worth by asset class · ' + x.p.name, classKeys(x.t).map(function (k) {
        var v = byType(x.t, k).reduce(function (s, r) { return s + r.value; }, 0);
        return { label: C.CLASS_LABEL[k] || k, value: v, display: lakh(v) };
      })));
      d.blocks.push(h('Stocks')); d.blocks.push(stockTable(env, byType(x.t, 'stock'), false));
      d.blocks.push(h('Mutual funds')); d.blocks.push(mfTable(env, byType(x.t, 'mf'), false));
      d.blocks.push(h('Fixed deposits')); d.blocks.push(fdTable(env, C.summarize(env.S, ctxOf(env), { memberIds: foldersOf(env, x.p.id).map(function (m) { return m.id; }), cls: 'fd', includeClosed: true }).rows, false));
      debtBlocks(env, d, x.t, false);
      d.blocks.push(h('Other assets')); d.blocks.push(otherTable(env, byType(x.t, 'other'), false));
    });
    d.blocks.push(note('PAN, Aadhaar, account and client numbers are masked (last 4 shown). Values use the latest prices and NAVs loaded in the app.'));
    return d;
  }
  function personDoc(env, pid) {
    var p = personById(env, pid); if (!p) return null;
    var scope = { type: 'person', id: pid };
    var d = base(env, scope, 'Personal profile & holdings', 'profile', [p.entity, p.relation].filter(Boolean).join(' · '));
    var t = summ(env, scope);
    d.blocks.push(headKpis(t));
    d.blocks.push(h('Personal details'));
    profileBlocks(env, p, true).forEach(function (b) { d.blocks.push(b); });
    d.blocks.push(h('Sub-folders'));
    d.blocks.push(table(['Sub-folder', 'Kind', 'Broker / bank', 'DP ID', 'Client ID', 'Trading code', 'Holdings', 'Value'], foldersOf(env, pid).map(function (m) { var ft = C.summarize(env.S, ctxOf(env), { memberId: m.id }); return [folderName(env, m.id), txt(m.kind), txt(m.broker), dpCell(m), clientCell(m), m.clientId ? mask(m.clientId) : '—', String(ft.rows.length), money(ft.value)]; }), { num: [6, 7] }));
    if (byType(t, 'mf').length) { d.blocks.push(h('Mutual funds by broker / platform')); d.blocks.push(platformTable(env, byType(t, 'mf'))); }
    d.blocks.push(h('Net worth by asset class')); d.blocks.push(classSummary(t));
    d.blocks.push({ type: 'break' });
    d.blocks.push(h('Stocks')); d.blocks.push(stockTable(env, byType(t, 'stock'), false));
    d.blocks.push(h('Mutual funds')); d.blocks.push(mfTable(env, byType(t, 'mf'), false));
    d.blocks.push(h('Fixed deposits')); d.blocks.push(fdTable(env, C.summarize(env.S, ctxOf(env), { memberIds: scopeIds(env, scope), cls: 'fd', includeClosed: true }).rows, false));
    debtBlocks(env, d, t, false);
    d.blocks.push(h('Other assets')); d.blocks.push(otherTable(env, byType(t, 'other'), false));
    d.blocks.push(note('IDs and account numbers are masked (last 4 shown). * = statement price, live NAV / price not loaded yet.'));
    return d;
  }
  function stocksDoc(env, scope) {
    var d = base(env, scope, 'Stock holdings', 'stocks'), t = summ(env, scope, { cls: 'stock' });
    d.blocks.push(kpis([{ label: 'Value', value: lakh(t.value), sub: inr(t.value) }, { label: 'Invested', value: lakh(t.invested) }, { label: 'Gain / loss', value: (t.pnl > 0 ? '+' : '') + lakh(t.pnl), sub: C.fmtPct(t.pnlPct), tone: tone(t.pnl) }, { label: 'Stocks', value: String(t.rows.length) }]));
    d.blocks.push(stockTable(env, t.rows.slice().sort(function (a, b) { return b.value - a.value; }), true));
    return d;
  }
  function mfDoc(env, scope) {
    var d = base(env, scope, 'Mutual fund statement', 'mutual-funds', 'Scheme, folio number, units, NAV, invested, value, gain, XIRR'), t = summ(env, scope, { cls: 'mf' });
    var xr = A.portfolioXirr(t.rows, env.now);
    d.blocks.push(kpis([{ label: 'Current value', value: lakh(t.value), sub: inr(t.value) }, { label: 'Invested', value: lakh(t.invested), sub: inr(t.invested) }, { label: 'Gain / loss', value: (t.pnl > 0 ? '+' : '') + lakh(t.pnl), sub: C.fmtPct(t.pnlPct), tone: tone(t.pnl) }, { label: 'XIRR', value: fin(xr.rate) ? C.fmtPct(xr.rate * 100) : '—', sub: t.rows.length + ' schemes', tone: fin(xr.rate) ? tone(xr.rate) : '' }]));
    d.blocks.push(h('Schemes by person and folio'));
    d.blocks.push(mfTable(env, t.rows, true));
    // folio summary
    var fol = {}, order = [];
    // same person > folio order as the scheme table; schemes without a folio are split by fund house (a folio belongs to one AMC)
    mfRows(env, t.rows).forEach(function (r) { var nv = (env.navs || {})[r.h.schemeCode], hs = (nv && nv.house) || ''; var k = personNameOf(env, r.memberId) + '|' + (r.h.folio || '') + '|' + (r.h.folio ? '' : hs); if (!fol[k]) { fol[k] = { p: personNameOf(env, r.memberId), f: r.h.folio || '', house: '', n: 0, inv: 0, val: 0 }; order.push(k); } if (hs && !fol[k].house) fol[k].house = hs; fol[k].n++; fol[k].inv += r.invested; fol[k].val += r.value; });
    d.blocks.push(h('Folio summary'));
    d.blocks.push(table(['Person', 'Folio no.', 'Fund house', 'Schemes', 'Invested', 'Value', 'Gain / loss'], order.map(function (k) { var x = fol[k]; return [x.p, x.f || 'Not recorded', txt(x.house), String(x.n), money(x.inv), money(x.val), gl(x.val - x.inv)]; }), { num: [3, 4, 5, 6] }));
    d.blocks.push(h('By broker / platform'));
    d.blocks.push(platformTable(env, t.rows));
    var noFolio = t.rows.filter(function (r) { return !r.h.folio; }).length;
    d.blocks.push(note((noFolio ? noFolio + ' scheme(s) have no folio number yet: add it in the fund\'s Edit form or import a CAS / RTA statement. ' : '') + 'NAV from AMFI / mfapi.in. XIRR uses the start date and amount invested of each holding. * = statement price, live NAV not loaded yet.'));
    return d;
  }
  function fdDoc(env, scope) {
    var d = base(env, scope, 'Fixed deposit statement', 'fixed-deposits', 'Bank, FD number, holder, nominee, rate, maturity');
    var all = summ(env, scope, { cls: 'fd', includeClosed: true }).rows;
    var act = all.filter(function (r) { return !C.fdInactive(r.h); }), done = all.filter(function (r) { return C.fdInactive(r.h); });
    var P = act.reduce(function (s, r) { return s + (+r.h.principal || 0); }, 0), V = act.reduce(function (s, r) { return s + r.value; }, 0);
    var wr = P ? act.reduce(function (s, r) { return s + (+r.h.principal || 0) * (+r.h.rate || 0); }, 0) / P : 0;
    var soon = act.filter(function (r) { return r.m.fd && !r.m.fd.matured && r.m.fd.daysLeft <= 90; }), matd = act.filter(function (r) { return r.m.fd && r.m.fd.matured; }).length;
    d.blocks.push(kpis([{ label: 'Active FDs', value: String(act.length) }, { label: 'Principal', value: lakh(P), sub: inr(P) }, { label: 'Value today', value: lakh(V), sub: 'avg rate ' + wr.toFixed(2) + '%' }, { label: 'Maturing in 90 days', value: String(soon.length), sub: lakh(soon.reduce(function (s, r) { return s + (+r.h.maturityAmount || r.m.fd.maturity || 0); }, 0)) + (matd ? ' · ' + matd + ' matured, not redeemed' : ''), tone: soon.length || matd ? 'warn' : '' }]));
    d.blocks.push(h('Active fixed deposits'));
    d.blocks.push(fdTable(env, act, true));
    var bank = {}; act.forEach(function (r) { var k = personNameOf(env, r.memberId) + '|' + (r.h.bankShort || r.h.bank || 'Unknown'); bank[k] = (bank[k] || 0) + r.value; });
    d.blocks.push(h('Bank-wise exposure per person'));
    d.blocks.push(table(['Person', 'Bank', 'Value', 'DICGC ₹5 L limit'], Object.keys(bank).sort(function (a, b) { return bank[b] - bank[a]; }).map(function (k) { var p = k.split('|'); return [p[0], p[1], money(bank[k]), bank[k] > 500000 ? { t: 'Above ₹5 L', tone: 'loss' } : { t: 'Within', tone: 'gain' }]; }), { num: [2] }));
    if (done.length) { d.blocks.push(h('Redeemed / renewed')); d.blocks.push(fdTable(env, done, true)); }
    d.blocks.push(note('A matured FD keeps counting at its maturity value until it is marked Redeemed or Renewed. DICGC insures up to ₹5 lakh per depositor per bank.'));
    return d;
  }
  function otherDoc(env, scope) {
    var d = base(env, scope, 'Other assets', 'other-assets', 'PPF, EPF, NPS, gold, property, crypto'), t = summ(env, scope, { cls: 'other' });
    d.blocks.push(otherTable(env, t.rows, true));
    return d;
  }
  function allHoldingsDoc(env, scope) {
    var d = base(env, scope, 'All holdings', 'all-holdings'), t = summ(env, scope);
    d.blocks.push(headKpis(t));
    d.blocks.push(chart('Portfolio value by asset class', classKeys(t).map(function (k) {
      var v = byType(t, k).reduce(function (s, r) { return s + r.value; }, 0);
      return { label: C.CLASS_LABEL[k] || k, value: v, display: lakh(v) };
    })));
    d.blocks.push(h('Stocks')); d.blocks.push(stockTable(env, byType(t, 'stock'), true));
    d.blocks.push(h('Mutual funds')); d.blocks.push(mfTable(env, byType(t, 'mf'), true));
    d.blocks.push(h('Fixed deposits')); d.blocks.push(fdTable(env, byType(t, 'fd'), true));
    debtBlocks(env, d, t, true);
    d.blocks.push(h('Other assets')); d.blocks.push(otherTable(env, byType(t, 'other'), true));
    return d;
  }
  function docsIndex(env, scope) {
    var d = base(env, scope, 'Documents index', 'documents', 'Files kept in the app\'s Documents (stored only on the device)');
    var ids = scope && scope.type !== 'family' ? persons(env, scope).map(function (p) { return p.id; }) : null;
    var list = (env.docs || []).filter(function (x) { return !x.trashAt && (!ids || ids.indexOf(x.personId) >= 0); });
    var hs = {}; (env.S.holdings || []).forEach(function (x) { hs[x.id] = x; });
    var folderOf = function (x) { return x.folder || (x.holdingId ? 'FD receipts' : 'Profile documents'); };
    list.sort(function (a, b) { return folderOf(a).localeCompare(folderOf(b)) || (b.added || 0) - (a.added || 0); });
    d.blocks.push(kpis([{ label: 'Files', value: String(list.length) }, { label: 'Size', value: (list.reduce(function (s, x) { return s + (x.size || 0); }, 0) / 1048576).toFixed(1) + ' MB' }]));
    d.blocks.push(table(['Document', 'Folder', 'Person', 'Linked to', 'Type', 'Size', 'Added'], list.map(function (x) {
      var p = personById(env, x.personId), hh = x.holdingId && hs[x.holdingId];
      return [txt(x.name), folderOf(x), p ? p.name : '—', hh ? 'FD ' + (hh.bank || '') + (hh.fdNo ? ' ' + hh.fdNo : '') : '—', /pdf/.test(x.type || '') ? 'PDF' : (/^image\//.test(x.type || '') ? 'Image' : 'File'), Math.max(1, Math.round((x.size || 0) / 1024)) + ' KB', x.added ? C.fmtDate(new Date(x.added)) : '—'];
    }), { num: [5], empty: 'No documents saved' }));
    d.blocks.push(note('This is a list only. The files themselves stay encrypted on the device; open Documents in the app to view or download them.'));
    return d;
  }

  // ---------------- reports ----------------
  function stockRow(a, extra) { return [a.label || a.symbol, a.hasPrice ? inr(a.price, 2) : '—', pct(a.dayPct)].concat(extra || []); }
  function R_(env, scope) { var t = summ(env, scope); return { t: t, R: A.buildReports(t.rows, env.quotes || {}, env.stats || {}, 15, env.avgVol || {}) }; }
  var REPORTS = [
    ['networth', 'Net worth & returns', 'By person, sub-folder and asset class', function (env, scope, d) {
      var t = summ(env, scope), xr = A.portfolioXirr(t.rows, env.now);
      d.blocks.push(headKpis(t));
      d.blocks.push(kpis([{ label: 'Day change', value: (t.dayChange > 0 ? '+' : '') + lakh(t.dayChange), sub: C.fmtPct(t.dayChangePct), tone: tone(t.dayChange) }, { label: 'XIRR (all)', value: fin(xr.rate) ? C.fmtPct(xr.rate * 100) : '—', sub: fin(xr.rate) ? 'annualised' : (xr.reason || ''), tone: fin(xr.rate) ? tone(xr.rate) : '' }]));
      d.blocks.push(h('By asset class')); d.blocks.push(classSummary(t));
      d.blocks.push(chart('Portfolio value by asset class', classKeys(t).map(function (k) {
        var v = byType(t, k).reduce(function (s, r) { return s + r.value; }, 0);
        return { label: C.CLASS_LABEL[k] || k, value: v, display: lakh(v) };
      })));
      var P = A.portfolioTable(env.S, ctxOf(env)), ids = scopeIds(env, scope);
      P = P.filter(function (p) { return (!ids || ids.indexOf(p.id) >= 0) && p.count; });
      d.blocks.push(h('By sub-folder (portfolio)'));
      d.blocks.push(table(['Person > folder', 'Holdings', 'Cost', 'Value', 'Gain / loss', 'G/L %', 'Day change', 'Day %'], P.sort(function (a, b) { return b.value - a.value; }).map(function (p) { return [personNameOf(env, p.id) + ' > ' + folderName(env, p.id), String(p.count), money(p.invested), money(p.value), gl(p.pnl), pct(p.pnlPct), gl(p.day), pct(p.dayPct)]; }),
        { foot: ['Total', String(t.rows.length), inr(t.invested), inr(t.value), gl(t.pnl), pct(t.pnlPct), gl(t.dayChange), pct(t.dayChangePct)], num: [1, 2, 3, 4, 5, 6, 7] }));
    }],
    ['movers', 'Gainers & losers today', 'Top movers among held stocks', function (env, scope, d) {
      var x = R_(env, scope), hd = ['Stock', 'Price', 'Today', 'Value', 'Gain %'];
      d.blocks.push(h('Top gainers today')); d.blocks.push(table(hd, x.R.gainers.map(function (a) { return stockRow(a, [money(a.value), pct(a.pnlPct)]); }), { num: [1, 2, 3, 4], empty: 'No gainers (prices may not be loaded)' }));
      d.blocks.push(h('Top losers today')); d.blocks.push(table(hd, x.R.losers.map(function (a) { return stockRow(a, [money(a.value), pct(a.pnlPct)]); }), { num: [1, 2, 3, 4], empty: 'No losers' }));
    }],
    ['volume', 'Volume', 'Highest and lowest traded volume today', function (env, scope, d) {
      var x = R_(env, scope), hd = ['Stock', 'Price', 'Today', 'Volume', 'Turnover'];
      var f = function (a) { return stockRow(a, [num(a.volume, 0), lakh(a.turnover)]); };
      var vx = function (a) { return stockRow(a, [num(a.volume, 0), num(a.avgVol, 0), fin(a.volX) ? a.volX.toFixed(1) + 'x' : '—']); };
      d.blocks.push(h('Volume shockers (today at least ' + (A.VOL_SHOCK || 2) + 'x the 3-month average)')); d.blocks.push(table(['Stock', 'Price', 'Today', 'Volume', '3M avg volume', 'x avg'], x.R.volShock.map(vx), { num: [1, 2, 3, 4, 5], empty: 'None (or 3-month averages not loaded yet: open Reports › Volume in the app)' }));
      d.blocks.push(h('Highest volume')); d.blocks.push(table(hd, x.R.topVolume.map(f), { num: [1, 2, 3, 4] }));
      d.blocks.push(h('Lowest volume')); d.blocks.push(table(hd, x.R.lowVolume.map(f), { num: [1, 2, 3, 4] }));
    }],
    ['dayrange', 'Day high / low', 'Where each price sits in today\'s range', function (env, scope, d) {
      var x = R_(env, scope);
      d.blocks.push(table(['Stock', 'Price', 'Today', 'Day low', 'Day high', 'In range'], x.R.dayRange.map(function (a) { return stockRow(a, [num(a.dayLow), num(a.dayHigh), fin(a.dayRangePos) ? a.dayRangePos.toFixed(0) + '%' : '—']); }), { num: [1, 2, 3, 4, 5] }));
    }],
    ['mfbroker', 'Mutual funds by broker', 'Each fund\'s broker / distributor / platform, with value and gain', function (env, scope, d) {
      var t = summ(env, scope, { cls: 'mf' });
      d.blocks.push(h('By broker / platform')); d.blocks.push(platformTable(env, t.rows));
      var by = {}, order = []; t.rows.forEach(function (r) { var k = platformOf(env, r) || 'Not set'; if (!by[k]) { by[k] = []; order.push(k); } by[k].push(r); });
      order.sort().forEach(function (k) { d.blocks.push(h(k)); d.blocks.push(mfTable(env, by[k], true)); });
    }],
    ['w52', '52-week high / low', 'Near the 52-week high or low', function (env, scope, d) {
      var x = R_(env, scope), hd = ['Stock', 'Price', 'Today', '52W low', '52W high', 'From high', 'From low'];
      var f = function (a) { return stockRow(a, [num(a.low52), num(a.high52), pct(a.from52h), pct(a.from52l)]); };
      d.blocks.push(h('Near 52-week high (within 5%)')); d.blocks.push(table(hd, x.R.near52h.map(f), { num: [1, 2, 3, 4, 5, 6], empty: 'None' }));
      d.blocks.push(h('Near 52-week low (within 5%)')); d.blocks.push(table(hd, x.R.near52l.map(f), { num: [1, 2, 3, 4, 5, 6], empty: 'None' }));
      d.blocks.push(h('All stocks')); d.blocks.push(table(hd, x.R.stocks.filter(function (a) { return fin(a.rangePos); }).sort(function (a, b) { return b.rangePos - a.rangePos; }).map(f), { num: [1, 2, 3, 4, 5, 6] }));
    }],
    ['ath', 'All-time high / low', 'Distance from all-time high and low', function (env, scope, d) {
      var x = R_(env, scope), hd = ['Stock', 'Price', 'Today', 'All-time high', 'From ATH', 'All-time low', 'From ATL'];
      var f = function (a) { return stockRow(a, [num(a.ath), pct(a.fromAth), num(a.atl), pct(a.fromAtl)]); };
      d.blocks.push(h('At / near all-time high')); d.blocks.push(table(hd, x.R.atAth.map(f), { num: [1, 2, 3, 4, 5, 6], empty: 'None (or all-time data not loaded yet)' }));
      d.blocks.push(h('At / near all-time low')); d.blocks.push(table(hd, x.R.atAtl.map(f), { num: [1, 2, 3, 4, 5, 6], empty: 'None' }));
      d.blocks.push(h('All stocks by distance from ATH')); d.blocks.push(table(hd, x.R.stocks.filter(function (a) { return fin(a.fromAth); }).sort(function (a, b) { return a.fromAth - b.fromAth; }).map(f), { num: [1, 2, 3, 4, 5, 6] }));
    }],
    ['nonperf', 'Non-performers', 'Stocks below cost', function (env, scope, d) {
      var x = R_(env, scope), loss = x.R.nonPerformers.reduce(function (s, a) { return s + a.pnl; }, 0);
      d.blocks.push(kpis([{ label: 'Below cost', value: String(x.R.nonPerformers.length) }, { label: 'Unrealised loss', value: lakh(loss), tone: 'loss' }]));
      d.blocks.push(table(['Stock', 'Cost', 'Value', 'Loss', 'Loss %', 'vs 52W low'], x.R.nonPerformers.map(function (a) { return [a.label || a.symbol, money(a.cost), money(a.value), gl(a.pnl), pct(a.pnlPct), pct(a.from52l)]; }), { num: [1, 2, 3, 4, 5], empty: 'Every priced stock is above cost' }));
    }],
    ['biggest', 'Biggest holdings & concentration', 'Largest positions and their weight', function (env, scope, d) {
      var x = R_(env, scope), tv = x.t.value || 1, eq = x.R.stocks.reduce(function (s, a) { return s + Math.max(0, a.value); }, 0) || 1;
      var w = x.R.stocks.map(function (a) { return Math.max(0, a.value) / eq; }).sort(function (a, b) { return b - a; });
      var top = function (n) { return w.slice(0, n).reduce(function (s, v) { return s + v; }, 0) * 100; }, hhi = w.reduce(function (s, v) { return s + v * v; }, 0);
      d.blocks.push(kpis([{ label: 'Stocks', value: String(x.R.stocks.length) }, { label: 'Top 5 weight', value: top(5).toFixed(1) + '%' }, { label: 'Top 10 weight', value: top(10).toFixed(1) + '%' }, { label: 'Effective no.', value: hhi ? (1 / hhi).toFixed(1) : '—', sub: '1 / HHI' }]));
      d.blocks.push(table(['Stock', 'Price', 'Today', 'Value', 'Weight (all)', 'Weight (stocks)', 'Gain %'], x.R.stocks.slice().sort(function (a, b) { return b.value - a.value; }).slice(0, 40).map(function (a) { return stockRow(a, [money(a.value), (a.value / tv * 100).toFixed(1) + '%', { t: (a.value / eq * 100).toFixed(1) + '%', tone: a.value / eq > 0.1 ? 'loss' : '' }, pct(a.pnlPct)]); }), { num: [1, 2, 3, 4, 5, 6] }));
      d.blocks.push(note('Red weight: a single stock above 10% of the stock portfolio.'));
    }],
    ['events', 'Events & dividends', 'Corporate actions ahead and dividends received', function (env, scope, d) {
      var t = summ(env, scope), syms = {}; t.rows.forEach(function (r) { if (r.type === 'stock') syms[String(r.h.symbol).toUpperCase()] = 1; });
      var ev = (env.events || []).filter(function (e) { return syms[e.sym] && e.date >= env.now - DAY && e.date <= env.now + 90 * DAY; }).sort(function (a, b) { return a.date - b.date; });
      d.blocks.push(h('Next 90 days'));
      d.blocks.push(table(['Date', 'Stock', 'Event', 'Details'], ev.map(function (e) { return [C.fmtDate(new Date(e.date)), e.sym, e.type === 'results' ? 'Results' : e.type.charAt(0).toUpperCase() + e.type.slice(1), txt(e.text)]; }), { empty: env.events ? 'No events for held stocks' : 'Events calendar not loaded yet (open Reports > Events in the app first)' }));
      var ids = scopeIds(env, scope), dv = env.dividends;
      var items = dv ? dv.items.filter(function (i) { return !ids || ids.indexOf(i.memberId) >= 0; }) : [];
      d.blocks.push(h('Dividends · last 12 months'));
      d.blocks.push(table(['Ex-date', 'Stock', 'Person > folder', 'Per share', 'Qty', 'Amount'], items.map(function (i) { return [C.fmtDate(new Date(i.date)), i.sym, personNameOf(env, i.memberId) + ' > ' + folderName(env, i.memberId), inr(i.perShare, 2), num(i.qty, 0), money(i.amount)]; }), { foot: items.length ? ['Total', '', '', '', '', inr(items.reduce(function (s, i) { return s + i.amount; }, 0))] : null, num: [3, 4, 5], empty: 'No dividend data' }));
    }],
    ['newlist', 'New listings', 'Stocks you hold that listed in the last 12 months', function (env, scope, d) {
      var x = R_(env, scope), list = A.newListings(x.R.stocks, env.stats || {}, env.now);
      d.blocks.push(table(['Stock', 'Listed on', 'Listing price', 'Price', 'Since listing', 'Your return', 'Value'], list.map(function (a) { return [a.label || a.symbol, C.fmtDate(new Date(a.listedOn)), a.listPrice > 0 ? num(a.listPrice) : '—', fin(a.price) ? inr(a.price, 2) : '—', pct(a.sinceList), pct(a.yourRet), money(a.value)]; }), { num: [2, 3, 4, 5, 6], empty: 'No holdings listed in the last 12 months (or listing data not loaded yet)' }));
    }],
    ['nottrading', 'Not trading', 'Stocks with no price, no trade or zero volume', function (env, scope, d) {
      var t = summ(env, scope), list = A.notTrading(t.rows, env.quotes || {}, env.vol3m || {}, { refreshed: !!env.refreshed });
      d.blocks.push(table(['Stock', 'Person > folder', 'Qty', 'Counted at', 'Reason'], list.map(function (x) { return [C.stockLabel(x.row.h), personNameOf(env, x.row.memberId) + ' > ' + folderName(env, x.row.memberId), num(x.row.h.qty, 4), money(x.row.value), x.reasons.map(function (z) { return z.text; }).join('; ')]; }), { num: [2, 3], empty: 'Every held stock has a recent price and volume' }));
      d.blocks.push(note('Mutual funds are never listed here: fund codes such as 0P0001RK6R from Angel One are mutual funds priced by NAV.'));
    }],
    ['insights', 'Insights', 'Rule-based flags (not investment advice)', function (env, scope, d) {
      var list = env.insights ? env.insights(scopeIds(env, scope)) : [];
      d.blocks.push(table(['Level', 'Insight', 'Details'], list.map(function (i) { return [{ t: i.level === 'warn' ? 'Watch' : (i.level === 'good' ? 'Good' : 'Info'), tone: i.level === 'warn' ? 'loss' : (i.level === 'good' ? 'gain' : '') }, i.title, txt(i.detail)]; }), { empty: 'No flags right now' }));
    }],
    ['sector', 'Sector & industry', 'Stock allocation by sector and industry', function (env, scope, d) {
      var x = R_(env, scope), eq = x.R.stocks.reduce(function (s, a) { return s + a.value; }, 0) || 1;
      ['sector', 'industry'].forEach(function (k) {
        var g = {}; x.R.stocks.forEach(function (a) { var s = env.sectorOf ? env.sectorOf(a.ys, a.symbol) : null, n = (s && s[k]) || 'Unclassified'; g[n] = g[n] || { v: 0, p: 0, n: 0, names: [] }; g[n].v += a.value; g[n].p += a.pnl; g[n].n++; g[n].names.push(a.label || a.symbol); });
        d.blocks.push(h(k === 'sector' ? 'By sector' : 'By industry'));
        d.blocks.push(table([k === 'sector' ? 'Sector' : 'Industry', 'Stocks', 'Value', 'Share', 'Gain / loss', 'Holdings'], Object.keys(g).sort(function (a, b) { return g[b].v - g[a].v; }).map(function (n) { return [n, String(g[n].n), money(g[n].v), (g[n].v / eq * 100).toFixed(1) + '%', gl(g[n].p), g[n].names.slice(0, 8).join(', ') + (g[n].names.length > 8 ? '…' : '')]; }), { num: [1, 2, 3, 4] }));
      });
    }],
    ['mcap', 'Market cap', 'Large / mid / small / micro cap split', function (env, scope, d) {
      var x = R_(env, scope), eq = x.R.stocks.reduce(function (s, a) { return s + a.value; }, 0) || 1, g = {};
      x.R.stocks.forEach(function (a) { var k = C.capOf({ symbol: a.symbol, isin: a.isin, name: a.name }, env.S.capOverride || {}); g[k] = g[k] || { v: 0, p: 0, names: [] }; g[k].v += a.value; g[k].p += a.pnl; g[k].names.push(a.label || a.symbol); });
      d.blocks.push(table(['Bucket', 'Stocks', 'Value', 'Share', 'Gain / loss', 'Holdings'], C.CAP_ORDER.filter(function (k) { return g[k]; }).map(function (k) { return [C.CAP_LABEL[k], String(g[k].names.length), money(g[k].v), (g[k].v / eq * 100).toFixed(1) + '%', gl(g[k].p), g[k].names.slice(0, 10).join(', ') + (g[k].names.length > 10 ? '…' : '')]; }), { num: [1, 2, 3, 4] }));
      d.blocks.push(note('Buckets follow the AMFI half-yearly list (large = top 100, mid = 101-250, small = 251-500) with your own changes.'));
    }],
    ['mix', 'Asset mix', 'Stocks, funds, FDs and other assets per person', function (env, scope, d) {
      var all = summ(env, scope), keys = Object.keys(all.byClass || {});
      d.blocks.push(table(['Person'].concat(keys.map(function (k) { return C.CLASS_LABEL[k] || k; })).concat(['Total']), persons(env, scope).map(function (p) {
        var pt = C.summarize(env.S, ctxOf(env), { memberIds: foldersOf(env, p.id).map(function (m) { return m.id; }) }); if (!pt.rows.length) return null;
        return [p.name].concat(keys.map(function (k) { var v = pt.byClass[k] || 0; return v ? lakh(v) + '\n' + (v / (pt.value || 1) * 100).toFixed(0) + '%' : '—'; })).concat([money(pt.value)]);
      }).filter(Boolean), { foot: ['Total'].concat(keys.map(function (k) { return lakh(all.byClass[k]); })).concat([inr(all.value)]), num: keys.map(function (k, i) { return i + 1; }).concat([keys.length + 1]) }));
    }],
    ['fdladder', 'FD ladder', 'Maturity value by year and month', function (env, scope, d) {
      // 2.14.5: matured FDs not yet redeemed / renewed are still held and stay in the ladder (at their maturity month)
      var act = summ(env, scope, { cls: 'fd' }).rows.filter(function (r) { return r.m.fd && r.m.fd.maturityDate; }), byY = {};
      act.forEach(function (r) { var dd = r.m.fd.maturityDate, k = dd.getFullYear() + '-' + ('0' + (dd.getMonth() + 1)).slice(-2); byY[k] = byY[k] || { n: 0, v: 0, banks: [] }; byY[k].n++; byY[k].v += (+r.h.maturityAmount || r.m.fd.maturity); if (byY[k].banks.indexOf(r.h.bankShort || r.h.bank) < 0) byY[k].banks.push(r.h.bankShort || r.h.bank); });
      d.blocks.push(table(['Month', 'FDs', 'Maturity value', 'Banks'], Object.keys(byY).sort().map(function (k) { var p = k.split('-'); return [new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }), String(byY[k].n), money(byY[k].v), byY[k].banks.join(', ')]; }), { num: [1, 2], empty: 'No active FDs' }));
    }],
    ['income', 'Income', 'Dividends (last 12 months) and FD interest (next 12 months)', function (env, scope, d) {
      var ids = scopeIds(env, scope), dv = env.dividends, div12 = dv ? dv.items.filter(function (i) { return !ids || ids.indexOf(i.memberId) >= 0; }).reduce(function (s, i) { return s + i.amount; }, 0) : NaN;
      var fds = summ(env, scope, { cls: 'fd' }).rows.filter(function (r) { return r.m.fd && !r.m.fd.matured; });
      var rows = fds.map(function (r) { var yrs = Math.min(1, r.m.fd.daysLeft / 365); var inc = Math.max(0, C.fdValue(r.h, new Date(env.now + yrs * 365 * DAY)).current - r.value); return { r: r, inc: inc }; });
      var fdInt = rows.reduce(function (s, x) { return s + x.inc; }, 0);
      d.blocks.push(kpis([{ label: 'Dividends · last 12 m', value: fin(div12) ? lakh(div12) : '—', tone: 'gain' }, { label: 'FD interest · next 12 m', value: lakh(fdInt), tone: 'gain' }]));
      d.blocks.push(h('FD interest by deposit'));
      d.blocks.push(table(['Bank', 'Person', 'Principal', 'Rate', 'Interest next 12 m'], rows.sort(function (a, b) { return b.inc - a.inc; }).map(function (x) { return [txt(x.r.h.bank), personNameOf(env, x.r.memberId), money(+x.r.h.principal), (+x.r.h.rate || 0) + '%', gl(x.inc)]; }), { num: [2, 3, 4] }));
      d.blocks.push(note('FD interest is taxable at your slab; TDS applies above ₹40,000 a year per bank (₹50,000 for senior citizens).'));
    }],
    ['tax', 'Tax view', 'Long-term and short-term unrealised gains', function (env, scope, d) {
      var t = summ(env, scope), lt = [], st = [], nod = 0;
      t.rows.filter(function (r) { return (r.type === 'stock' || r.type === 'mf') && r.h.position !== 'short'; }).forEach(function (r) { var bd = C.parseDate(r.h.buyDate); if (!bd) { nod++; return; } ((env.now - bd) / DAY > 365 ? lt : st).push({ r: r, days: (env.now - bd) / DAY }); });
      var sum = function (l) { return l.reduce(function (s, x) { return s + x.r.pnl; }, 0); };
      d.blocks.push(kpis([{ label: 'Long-term (> 1 yr)', value: (sum(lt) > 0 ? '+' : '') + lakh(sum(lt)), sub: lt.length + ' holdings · 12.5% above ₹1.25 L', tone: tone(sum(lt)) }, { label: 'Short-term (≤ 1 yr)', value: (sum(st) > 0 ? '+' : '') + lakh(sum(st)), sub: st.length + ' holdings · 20%', tone: tone(sum(st)) }]));
      var f = function (x) { return [x.r.type === 'stock' ? C.stockLabel(x.r.h) : x.r.name, personNameOf(env, x.r.memberId), dt(x.r.h.buyDate), Math.round(x.days) + ' d', gl(x.r.pnl)]; };
      d.blocks.push(h('Turning long-term within 65 days (in profit)'));
      d.blocks.push(table(['Holding', 'Person', 'Bought', 'Held', 'Gain'], st.filter(function (x) { return x.r.pnl > 0 && x.days > 300; }).sort(function (a, b) { return b.days - a.days; }).map(f), { num: [3, 4], empty: 'None' }));
      d.blocks.push(h('Unrealised losses (could offset gains)'));
      d.blocks.push(table(['Holding', 'Person', 'Bought', 'Held', 'Loss'], lt.concat(st).filter(function (x) { return x.r.pnl < 0; }).sort(function (a, b) { return a.r.pnl - b.r.pnl; }).slice(0, 30).map(f), { num: [3, 4], empty: 'None' }));
      d.blocks.push(note('Estimate only, not tax advice. ' + (nod ? nod + ' holding(s) without a buy date are not included. ' : '') + 'Debt funds and FDs are taxed at your slab.'));
    }]
  ];
  function reportDoc(env, scope, id) {
    var r = REPORTS.filter(function (x) { return x[0] === id; })[0]; if (!r) return null;
    var d = base(env, scope, r[1], 'report-' + id, r[2]);
    r[3](env, scope, d);
    return d;
  }

  // Everything that can be downloaded for a scope: [{id, group, title, desc, sensitive, build()}]
  function catalog(env, scope) {
    scope = scope || { type: 'family' };
    var out = [], add = function (id, group, title, desc, fn, sensitive) { out.push({ id: id, group: group, title: title, desc: desc, sensitive: !!sensitive, build: fn }); };
    var nm = scopeName(env, scope);
    add('family', 'Profiles', scope.type === 'family' ? 'Whole family · detailed profile' : nm + ' · profile summary', 'Full person and account details, masked IDs, and every holding', function () { return familyProfile(env, scope); }, true);
    persons(env, scope).forEach(function (p) {
      var has = (env.S.holdings || []).some(function (x) { var m = memberById(env, x.memberId); return m && m.personId === p.id; }) || (p.profile && Object.keys(p.profile).length);
      if (has) add('person:' + p.id, 'Profiles', p.name + ' · personal details & holdings', 'Profile (IDs masked), bank, demat, nominee, stocks, MF, FD, other assets', function () { return personDoc(env, p.id); }, true);
    });
    add('mf', 'Statements', 'Mutual fund statement', 'Scheme, folio number, units, NAV, invested, value, gain, XIRR', function () { return mfDoc(env, scope); });
    add('fd', 'Statements', 'Fixed deposit statement', 'Bank, FD no., holder, nominee, principal, rate, maturity, status', function () { return fdDoc(env, scope); });
    add('stocks', 'Statements', 'Stock holdings', 'Quantity, average, price, value and gain per stock', function () { return stocksDoc(env, scope); });
    if ((env.S.holdings || []).some(C.isSgb)) add('sgb', 'Statements', 'Sovereign Gold Bonds', 'Series, grams, issue price, interest received, next payout, maturity', function () { return sgbDoc(env, scope); });
    if ((env.S.holdings || []).some(C.isBond)) add('bond', 'Statements', 'Bonds', 'Bonds, NCDs, G-secs, T-bills: coupon, accrued interest, maturity', function () { return bondDoc(env, scope); });
    add('other', 'Statements', 'Other assets', 'PPF, EPF, NPS, gold, property, crypto', function () { return otherDoc(env, scope); });
    add('all', 'Statements', 'All holdings', 'Every stock, fund, FD and other asset in one statement', function () { return allHoldingsDoc(env, scope); });
    REPORTS.forEach(function (r) { add('report:' + r[0], 'Reports', r[1], r[2], function () { return reportDoc(env, scope, r[0]); }); });
    add('docs', 'Documents', 'Documents index', 'List of FD receipts, ID proofs and other files in the app', function () { return docsIndex(env, scope); }, true);
    return out;
  }
  function excelSheets(docs) {
    function cell(v) { return v && typeof v === 'object' && Object.prototype.hasOwnProperty.call(v, 't') ? v.t : (v === undefined || v === null ? '' : String(v)); }
    return docs.filter(Boolean).map(function (d) {
      var rows = [[d.title], [d.who], [d.sub || ''], []];
      d.blocks.forEach(function (b) {
        if (b.type === 'h') rows.push([b.text]);
        else if (b.type === 'kpis') {
          rows.push(['Metric', 'Value', 'Details']);
          b.items.forEach(function (x) { rows.push([x.label, x.value, x.sub || '']); });
        } else if (b.type === 'kv') {
          rows.push(['Field', 'Value']); b.rows.forEach(function (x) { rows.push([cell(x[0]), cell(x[1])]); });
        } else if (b.type === 'table') {
          rows.push(b.head.slice());
          b.rows.forEach(function (r) {
            if (isGrp(r)) rows.push([cell(r.c[0])]);
            else rows.push((isSub(r) ? r.c : r).map(cell));
          });
          if (b.foot) rows.push(b.foot.map(cell));
        } else if (b.type === 'chart') {
          rows.push([b.title], ['Category', 'Value']); b.items.forEach(function (x) { rows.push([x.label, x.value]); });
        } else if (b.type === 'note') rows.push(['Note', b.text]);
      });
      return { name: d.title + ' · ' + d.who, rows: rows };
    });
  }

  // ======================= browser rendering (jsPDF + AutoTable) =======================
  var SAFE = /[^\x20-\x7E\xA0-\xFF\u2013\u2014\u2018-\u201D\u2022\u2026\u20B9\u2191\u2193\u25B2\u25BC\u2212\n]/g;
  function clean(s) { return String(s === undefined || s === null ? '' : s).replace(/›/g, '>').replace(/[≤]/g, '<=').replace(/[≥]/g, '>=').replace(/[✓✔]/g, 'Yes').replace(SAFE, '').replace(/[ \t]+/g, ' ').trim(); }
  function hex(c) { c = String(c || '').trim(); var m = c.match(/^#?([0-9a-f]{6})$/i); if (m) { var n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; } m = c.match(/^#?([0-9a-f]{3})$/i); if (m) return m[1].split('').map(function (x) { return parseInt(x + x, 16); }); m = c.match(/rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/); return m ? [+m[1], +m[2], +m[3]] : null; }
  function mix(a, b, t) { return [0, 1, 2].map(function (i) { return Math.round(a[i] + (b[i] - a[i]) * t); }); }
  function darkEnough(c) { return (c[0] * 299 + c[1] * 587 + c[2] * 114) / 1000 < 170; }

  // (rows are arrays, or {group:true,c} / {sub:true,c} objects; never read .group on an array: newer browsers have Array.prototype.group)
  function isGrp(r) { return !!r && !Array.isArray(r) && !!r.group; }
  function isSub(r) { return !!r && !Array.isArray(r) && !!r.sub; }
  function render(docs, opts) {
    opts = opts || {};
    var J = root.jspdf && root.jspdf.jsPDF; if (!J) throw new Error('PDF library not loaded');
    var pdf = new J({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    var FONT = 'helvetica';
    var F = root.DUGAR_PDF_FONTS;
    if (F && F.regular) {
      pdf.addFileToVFS('Poppins-Regular.ttf', F.regular); pdf.addFont('Poppins-Regular.ttf', 'Poppins', 'normal');
      pdf.addFileToVFS('Poppins-Bold.ttf', F.bold); pdf.addFont('Poppins-Bold.ttf', 'Poppins', 'bold');
      FONT = 'Poppins';
    }
    var rupee = FONT === 'Poppins';
    var T = function (s) { s = clean(s); return rupee ? s : s.replace(/₹/g, 'Rs.'); };
    var c1 = hex(opts.accent) || [61, 107, 255], c2 = hex(opts.accent2) || [124, 77, 255];
    if (!darkEnough(c1)) c1 = mix(c1, [0, 0, 0], 0.35);
    if (!darkEnough(c2)) c2 = mix(c2, [0, 0, 0], 0.35);
    var GAIN = [10, 159, 92], LOSS = [224, 56, 74], WARN = [232, 154, 28], INK = [33, 37, 52], MUTED = [110, 118, 135];
    var W = 210, H = 297, M = 12, y = 0, cur = null, first = true;
    var genAt = new Date(opts.now || Date.now()).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST';
    var pageDoc = {};
    function band(tall) {
      var hgt = tall ? 34 : 13, steps = 48;
      for (var i = 0; i < steps; i++) { var c = mix(c1, c2, i / (steps - 1)); pdf.setFillColor(c[0], c[1], c[2]); pdf.rect(W * i / steps, 0, W / steps + 0.4, hgt, 'F'); }
      pdf.setFillColor(255, 255, 255); pdf.setGState && pdf.setGState(new pdf.GState({ opacity: 0.12 })); pdf.circle(W - 18, tall ? 6 : 2, tall ? 26 : 12, 'F'); pdf.circle(W - 52, tall ? 36 : 16, tall ? 14 : 7, 'F'); pdf.setGState && pdf.setGState(new pdf.GState({ opacity: 1 }));
      pdf.setTextColor(255, 255, 255);
      if (tall) {
        pdf.setFont(FONT, 'bold'); pdf.setFontSize(9); pdf.text(T('DUGAR PORTFOLIO'), M, 9);
        pdf.setFontSize(17); pdf.text(T(cur.title), M, 19, { maxWidth: W - 2 * M });
        pdf.setFont(FONT, 'normal'); pdf.setFontSize(9.5); pdf.text(T(cur.who + (cur.sub ? '  ·  ' + cur.sub : '')), M, 25.5, { maxWidth: W - 2 * M });
        pdf.setFontSize(8); pdf.text(T('Generated ' + genAt), M, 30.5);
        return hgt + 6;
      }
      pdf.setFont(FONT, 'bold'); pdf.setFontSize(8.5); pdf.text(T('Dugar Portfolio  ·  ' + cur.title), M, 8.3);
      pdf.setFont(FONT, 'normal'); pdf.text(T(cur.who), W - M, 8.3, { align: 'right' });
      return hgt + 5;
    }
    function newPage(tall) { if (!first) pdf.addPage(); first = false; pageDoc[pdf.getNumberOfPages()] = cur; y = band(tall); }
    function need(hh) { if (y + hh > H - 16) newPage(false); }
    function kpiBlock(b) {
      var n = b.items.length, per = Math.min(4, n), gap = 3, cw = (W - 2 * M - gap * (per - 1)) / per, ch = 18;
      b.items.forEach(function (it, i) {
        if (i % per === 0) { need(ch + 3); if (i) y += ch + gap; }
        var x = M + (i % per) * (cw + gap), tc = it.tone === 'gain' ? GAIN : (it.tone === 'loss' ? LOSS : (it.tone === 'warn' ? WARN : c1));
        var bg = mix(tc, [255, 255, 255], 0.9);
        pdf.setFillColor(bg[0], bg[1], bg[2]); pdf.roundedRect(x, y, cw, ch, 2.5, 2.5, 'F');
        pdf.setFillColor(tc[0], tc[1], tc[2]); pdf.roundedRect(x, y, 1.6, ch, 0.8, 0.8, 'F');
        pdf.setTextColor(MUTED[0], MUTED[1], MUTED[2]); pdf.setFont(FONT, 'normal'); pdf.setFontSize(7.2); pdf.text(T(it.label), x + 4, y + 5, { maxWidth: cw - 6 });
        pdf.setTextColor(tc[0], tc[1], tc[2]); pdf.setFont(FONT, 'bold'); pdf.setFontSize(12.5); pdf.text(T(it.value), x + 4, y + 11.5, { maxWidth: cw - 6 });
        if (it.sub) { pdf.setTextColor(MUTED[0], MUTED[1], MUTED[2]); pdf.setFont(FONT, 'normal'); pdf.setFontSize(6.8); pdf.text(T(it.sub), x + 4, y + 15.6, { maxWidth: cw - 6 }); }
      });
      y += ch + 5;
    }
    function heading(b) {
      need(16);
      var hc = hex(b.color) || c1; if (!darkEnough(hc)) hc = mix(hc, [0, 0, 0], 0.35);
      var bg = mix(hc, [255, 255, 255], 0.88);
      pdf.setFillColor(bg[0], bg[1], bg[2]); pdf.roundedRect(M, y, W - 2 * M, 8, 1.8, 1.8, 'F');
      pdf.setFillColor(hc[0], hc[1], hc[2]); pdf.roundedRect(M, y, 2.2, 8, 1, 1, 'F');
      pdf.setTextColor(hc[0], hc[1], hc[2]); pdf.setFont(FONT, 'bold'); pdf.setFontSize(10.5); pdf.text(T(b.text), M + 5, y + 5.6);
      y += 11;
    }
    function kvBlock(b) {
      var col = 2, cw = (W - 2 * M) / col, rows = b.rows;
      pdf.setFontSize(8.6);
      for (var i = 0; i < rows.length; i += col) {
        var lines = [], hh = 0;
        for (var j = 0; j < col && i + j < rows.length; j++) { var l = pdf.splitTextToSize(T(rows[i + j][1]), cw - 6); lines.push(l); hh = Math.max(hh, l.length); }
        var rh = 4 + hh * 4;
        need(rh + 1);
        if ((i / col) % 2 === 0) { var z = mix(c1, [255, 255, 255], 0.95); pdf.setFillColor(z[0], z[1], z[2]); pdf.rect(M, y - 1, W - 2 * M, rh, 'F'); }
        for (j = 0; j < lines.length; j++) {
          var x = M + j * cw + 2;
          pdf.setTextColor(MUTED[0], MUTED[1], MUTED[2]); pdf.setFont(FONT, 'normal'); pdf.setFontSize(6.8); pdf.text(T(rows[i + j][0]).toUpperCase(), x, y + 2);
          pdf.setTextColor(INK[0], INK[1], INK[2]); pdf.setFontSize(8.6); pdf.text(lines[j], x, y + 5.6);
        }
        y += rh;
      }
      y += 3;
    }
    function tableBlock(b) {
      var at = pdf.autoTable; if (!at) throw new Error('PDF table plug-in not loaded');
      var body = [], meta = [];
      b.rows.forEach(function (r) {
        if (isGrp(r)) { body.push([{ content: T(r.c[0]), colSpan: b.head.length }]); meta.push('group'); return; }
        var cells = isSub(r) ? r.c : r; meta.push(isSub(r) ? 'sub' : '');
        body.push(cells.map(function (c) { return T(c && typeof c === 'object' ? c.t : c); }));
      });
      var tones = b.rows.map(function (r) { var cells = isSub(r) ? r.c : r; return isGrp(r) ? [] : cells.map(function (c) { return c && typeof c === 'object' ? c.tone : ''; }); });
      if (!body.length) { body.push([{ content: T(b.empty), colSpan: b.head.length }]); meta.push('empty'); }
      var foot = b.foot ? [b.foot.map(function (c) { return T(c && typeof c === 'object' ? c.t : c); })] : undefined;
      var footT = b.foot ? b.foot.map(function (c) { return c && typeof c === 'object' ? c.tone : ''; }) : [];
      var colStyles = {}; (b.num || []).forEach(function (i) { colStyles[i] = { halign: 'right' }; });
      var zebra = mix(c1, [255, 255, 255], 0.93), groupBg = mix(c2, [255, 255, 255], 0.82), footBg = mix(c1, [255, 255, 255], 0.8);
      need(20);
      pdf.autoTable({
        startY: y, head: [b.head.map(T)], body: body, foot: foot, showFoot: 'lastPage', margin: { left: M, right: M, top: 18, bottom: 16 },
        styles: { font: FONT, fontSize: b.head.length > 9 ? 6.6 : (b.head.length > 7 ? 7.2 : 8), cellPadding: 1.6, textColor: INK, overflow: 'linebreak', lineColor: [228, 231, 240], lineWidth: 0.1, valign: 'middle' },
        headStyles: { fillColor: c1, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'left' },
        footStyles: { fillColor: footBg, textColor: INK, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: zebra },
        columnStyles: colStyles,
        didParseCell: function (data) {
          var ri = data.row.index, ci = data.column.index;
          if (data.section === 'head' && (b.num || []).indexOf(ci) >= 0) data.cell.styles.halign = 'right';
          if (data.section === 'body') {
            var mt = meta[ri];
            if (mt === 'group') { data.cell.styles.fillColor = groupBg; data.cell.styles.fontStyle = 'bold'; data.cell.styles.textColor = mix(c2, [0, 0, 0], 0.3); }
            else if (mt === 'sub') { data.cell.styles.fontStyle = 'bold'; data.cell.styles.fillColor = mix(c1, [255, 255, 255], 0.86); }
            else if (mt === 'empty') { data.cell.styles.textColor = MUTED; data.cell.styles.halign = 'center'; }
            var tn = (tones[ri] || [])[ci];
            if (tn === 'gain') data.cell.styles.textColor = GAIN; else if (tn === 'loss') data.cell.styles.textColor = LOSS;
            if (ci === 0 && mt !== 'group') data.cell.styles.fontStyle = 'bold';
          }
          if (data.section === 'foot') { var ft = footT[ci]; if (ft === 'gain') data.cell.styles.textColor = GAIN; else if (ft === 'loss') data.cell.styles.textColor = LOSS; if ((b.num || []).indexOf(ci) >= 0) data.cell.styles.halign = 'right'; }
        },
        willDrawPage: function () { if (pdf.getNumberOfPages() > 1 && !pageDoc[pdf.getNumberOfPages()]) { pageDoc[pdf.getNumberOfPages()] = cur; band(false); } }
      });
      y = pdf.lastAutoTable.finalY + 6;
    }
    function noteBlock(b) {
      pdf.setFont(FONT, 'normal'); pdf.setFontSize(7.4);
      var l = pdf.splitTextToSize(T(b.text), W - 2 * M - 6); need(l.length * 3.4 + 5);
      var bg = mix(WARN, [255, 255, 255], 0.88); pdf.setFillColor(bg[0], bg[1], bg[2]); pdf.roundedRect(M, y, W - 2 * M, l.length * 3.4 + 3.5, 1.5, 1.5, 'F');
      pdf.setTextColor(MUTED[0], MUTED[1], MUTED[2]); pdf.text(l, M + 3, y + 4.2); y += l.length * 3.4 + 7;
    }
    function chartBlock(b) {
      if (!b.items || !b.items.length) return;
      heading({ text: b.title });
      var max = b.items.reduce(function (m, x) { return Math.max(m, x.value); }, 0), labelW = 42, valueW = 25, barW = W - 2 * M - labelW - valueW - 4;
      b.items.forEach(function (it) {
        need(8);
        pdf.setFont(FONT, 'normal'); pdf.setFontSize(7.2); pdf.setTextColor(INK[0], INK[1], INK[2]);
        pdf.text(T(it.label), M, y + 4.8, { maxWidth: labelW - 2 });
        var w = max > 0 ? Math.max(0.8, barW * it.value / max) : 0;
        var bg = mix(c1, [255, 255, 255], 0.88);
        pdf.setFillColor(bg[0], bg[1], bg[2]); pdf.roundedRect(M + labelW, y + 1, barW, 5, 1.2, 1.2, 'F');
        if (w) { pdf.setFillColor(c1[0], c1[1], c1[2]); pdf.roundedRect(M + labelW, y + 1, w, 5, 1.2, 1.2, 'F'); }
        pdf.setFont(FONT, 'bold'); pdf.setFontSize(7.2); pdf.setTextColor(INK[0], INK[1], INK[2]);
        pdf.text(T(it.display || lakh(it.value)), W - M, y + 4.8, { align: 'right', maxWidth: valueW });
        y += 8;
      });
      y += 2;
    }
    docs.forEach(function (d) {
      if (!d) return;
      cur = d; newPage(true);
      d.blocks.forEach(function (b) {
        if (b.type === 'kpis') kpiBlock(b); else if (b.type === 'h') heading(b); else if (b.type === 'kv') kvBlock(b);
        else if (b.type === 'table') tableBlock(b); else if (b.type === 'note') noteBlock(b); else if (b.type === 'break') { if (y > 60) newPage(false); }
        else if (b.type === 'chart' && opts.includeCharts !== false) chartBlock(b);
      });
    });
    var n = pdf.getNumberOfPages();
    for (var i = 1; i <= n; i++) {
      pdf.setPage(i);
      var dd = pageDoc[i] || cur;
      pdf.setDrawColor(c1[0], c1[1], c1[2]); pdf.setLineWidth(0.4); pdf.line(M, H - 11, W - M, H - 11);
      pdf.setFont(FONT, 'normal'); pdf.setFontSize(7.2); pdf.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      pdf.text(T('Dugar Portfolio  ·  ' + dd.title + '  ·  ' + dd.who), M, H - 6.5, { maxWidth: W - 2 * M - 30 });
      pdf.setFont(FONT, 'bold'); pdf.setTextColor(c1[0], c1[1], c1[2]); pdf.text('Page ' + i + ' of ' + n, W - M, H - 6.5, { align: 'right' });
    }
    pdf.setProperties({ title: T(docs.length === 1 && docs[0] ? docs[0].title + ' · ' + docs[0].who : 'Dugar Portfolio downloads'), creator: 'Dugar Portfolio', author: 'Dugar Portfolio' });
    return pdf;
  }
  function toBlob(docs, opts) { return render(docs, opts).output('blob'); }
  function toBytes(docs, opts) { return new Uint8Array(render(docs, opts).output('arraybuffer')); }

  // ---------------- ZIP (store only, no compression: PDFs are already compressed) ----------------
  var CRC = null;
  function crc32(u8) {
    if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
    var crc = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) crc = CRC[(crc ^ u8[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function utf8(s) { if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s); return Uint8Array.from(Buffer.from(s, 'utf8')); }
  // files: [{name, data: Uint8Array}] -> Uint8Array (a valid .zip)
  function zip(files, when) {
    var d = new Date(when || Date.now());
    var dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    var parts = [], central = [], off = 0;
    files.forEach(function (f) {
      var nm = utf8(f.name), data = f.data, crc = crc32(data);
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosT, true); lh.setUint16(12, dosD, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), nm, data);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), nm);
      off += 30 + nm.length + data.length;
    });
    var cSize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cSize, true); end.setUint32(16, off, true);
    var all = parts.concat(central, [new Uint8Array(end.buffer)]), len = all.reduce(function (s, p) { return s + p.length; }, 0), out = new Uint8Array(len), p = 0;
    all.forEach(function (a) { out.set(a, p); p += a.length; });
    return out;
  }

  var PdfDocs = {
    catalog: catalog, familyProfile: familyProfile, personDoc: personDoc, mfDoc: mfDoc, fdDoc: fdDoc, stocksDoc: stocksDoc, otherDoc: otherDoc, sgbDoc: sgbDoc, bondDoc: bondDoc, allHoldingsDoc: allHoldingsDoc,
    docsIndex: docsIndex, reportDoc: reportDoc, excelSheets: excelSheets, REPORTS: REPORTS.map(function (r) { return { id: r[0], title: r[1], desc: r[2] }; }),
    scopeName: scopeName, mask: mask, maskPan: maskPan, clean: clean, render: render, toBlob: toBlob, toBytes: toBytes, zip: zip, crc32: crc32
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = PdfDocs;
  else root.PdfDocs = PdfDocs;
})(typeof window !== 'undefined' ? window : this);
