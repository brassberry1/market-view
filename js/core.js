/* Dugar Portfolio - core logic (pure functions, no DOM). Works in browser (window.Core) and node (module.exports). */
(function (root) {
  'use strict';

  var DAY = 86400000;
  // 2.10.0: mutual fund codes (Morningstar 0P... ids) helper, loaded before core in the browser
  function MFC() { if (root && root.MfCodes) return root.MfCodes; try { return typeof require === 'function' ? require('./mfcodes.js') : null; } catch (e) { return null; } }
  function fixMf(list) { var m = MFC(); if (m) m.fixDrafts(list, MF_MAP); return list; }
  var MF_MAP = {};
  function setMfMap(m) { MF_MAP = m || {}; }

  // ---------- formatting ----------
  function num(v) {
    if (v === null || v === undefined) return NaN;
    if (typeof v === 'number') return v;
    var s = String(v).trim();
    if (!s) return NaN;
    var neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /\bDr\b/i.test(s);
    s = s.replace(/(rs\.?|inr|₹|,|\s|\(|\)|cr\b|dr\b)/gi, '').replace(/^-/, '');
    if (!/^\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return NaN;
    var n = parseFloat(s);
    return neg ? -n : n;
  }

  function fmtINR(n, dec) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    if (dec === undefined) dec = 2;
    var sign = n < 0 ? '-' : '';
    var s = Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return sign + '₹' + s;
  }

  function fmtShort(n) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    var a = Math.abs(n), sign = n < 0 ? '-' : '';
    if (a >= 1e7) return sign + '₹' + (a / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' Cr';
    if (a >= 1e5) return sign + '₹' + (a / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' L';
    return sign + '₹' + a.toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function fmtNum(n, dec) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    return Number(n).toLocaleString('en-IN', { maximumFractionDigits: dec === undefined ? 2 : dec });
  }

  function fmtPct(n) {
    if (n === null || n === undefined || isNaN(n) || !isFinite(n)) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }

  // ---------- dates ----------
  function parseDate(s) {
    if (!s) return null;
    if (s instanceof Date) return isNaN(s) ? null : s;
    if (typeof s === 'number') {
      // Excel serial date
      if (s > 20000 && s < 80000) return new Date(Math.round((s - 25569) * DAY));
      return new Date(s);
    }
    s = String(s).trim();
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/); // dd/mm/yyyy (Indian)
    if (m) { var y = +m[3]; if (y < 100) y += 2000; return new Date(Date.UTC(y, +m[2] - 1, +m[1])); }
    var mon = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    m = s.match(/^(\d{1,2})[\s\-\/]([A-Za-z]{3})[A-Za-z]*[\s\-\/,]*(\d{2,4})$/);
    if (m && mon[m[2].toLowerCase()] !== undefined) { var yy = +m[3]; if (yy < 100) yy += 2000; return new Date(Date.UTC(yy, mon[m[2].toLowerCase()], +m[1])); }
    var d = new Date(s);
    return isNaN(d) ? null : d;
  }

  function isoDate(d) {
    d = parseDate(d);
    if (!d) return '';
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }

  function addMonths(d, months) {
    d = parseDate(d);
    var r = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, d.getUTCDate()));
    // clamp to month end (e.g. 31 Jan + 1 month)
    if (r.getUTCDate() !== d.getUTCDate()) r = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth(), 0));
    return r;
  }

  function fmtDate(d) {
    d = parseDate(d);
    if (!d) return '—';
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return d.getUTCDate() + ' ' + m[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  // NSE market hours check, in IST regardless of device timezone
  function istNow(now) {
    var t = (now === undefined ? Date.now() : +now) + 5.5 * 3600000;
    var d = new Date(t);
    return { day: d.getUTCDay(), minutes: d.getUTCHours() * 60 + d.getUTCMinutes(), date: d };
  }
  function isMarketOpen(now) {
    var i = istNow(now);
    if (i.day === 0 || i.day === 6) return false;
    return i.minutes >= 9 * 60 + 15 && i.minutes <= 15 * 60 + 30;
  }

  // ---------- symbols ----------
  function yahooSymbol(symbol, exchange) {
    if (!symbol) return '';
    var s = String(symbol).trim().toUpperCase().replace(/\s+/g, '');
    if (/\.(NS|BO)$/.test(s) || s.indexOf('^') === 0) return s;
    if (/^(NSE|BSE):/.test(s)) { exchange = s.slice(0, 3); s = s.slice(4); }
    s = s.replace(/-EQ$|-BE$/, '');
    if (/^\d{6}$/.test(s)) return s + '.BO'; // BSE scrip code
    return s + ((exchange || 'NSE').toUpperCase() === 'BSE' ? '.BO' : '.NS');
  }

  // ---------- FD ----------
  var COMP = { monthly: 12, quarterly: 4, 'half-yearly': 2, yearly: 1 };

  function fdMaturityDate(fd) {
    var start = parseDate(fd.startDate);
    if (!start) return null;
    var d = addMonths(start, Math.floor(+fd.tenureMonths || 0));
    if (fd.tenureDays) d = new Date(+d + (+fd.tenureDays) * DAY);
    return d;
  }

  function fdAmountAt(P, ratePct, years, comp) {
    var r = (+ratePct || 0) / 100;
    if (years <= 0) return P;
    if (comp === 'simple') return P * (1 + r * years);
    var n = COMP[comp] || 4;
    return P * Math.pow(1 + r / n, n * years);
  }

  // Solve the annual rate (%) that turns P into M over `years` with the given compounding (bisection).
  function fdSolveRate(P, M, years, comp) {
    if (!(P > 0) || !(M > P) || !(years > 0)) return NaN;
    var lo = 0.001, hi = 40;
    for (var i = 0; i < 80; i++) { var mid = (lo + hi) / 2; if (fdAmountAt(P, mid, years, comp) > M) hi = mid; else lo = mid; }
    return Math.round((lo + hi) / 2 * 1000) / 1000;
  }
  // FD calculator. Needs principal + start date + tenure; the rate comes from fd.rate, or is solved from the
  // receipt's maturity amount when the rate is missing. Compounding defaults to quarterly (Indian bank standard).
  function fdValue(fd, asOf) {
    var P = pnum(fd.principal) || 0;
    var start = parseDate(fd.startDate);
    var mat = fdMaturityDate(fd);
    var now = asOf ? (asOf instanceof Date ? asOf : parseDate(asOf)) : new Date();
    var comp = fd.compounding || 'quarterly';
    if (!start || !mat) return { current: P, maturity: +fd.maturityAmount > P ? +fd.maturityAmount : P, maturityDate: null, matured: false, interestEarned: 0, interestAtMaturity: 0, rate: +fd.rate || 0, compounding: comp, incomplete: true };
    var totalYears = (+fd.tenureMonths || 0) / 12 + (+fd.tenureDays || 0) / 365;
    var span = mat - start;
    var elapsedYears = span > 0 ? totalYears * Math.max(0, Math.min(now, mat) - start) / span : 0;
    var rate = +fd.rate || 0, derived = false;
    if (!(rate > 0) && +fd.maturityAmount > P && P > 0) { var rr = fdSolveRate(P, +fd.maturityAmount, totalYears, comp); if (isFinite(rr)) { rate = rr; derived = true; } }
    var maturity = fdAmountAt(P, rate, totalYears, comp);
    var current = fdAmountAt(P, rate, elapsedYears, comp);
    return {
      current: current,
      maturity: maturity,
      maturityDate: mat,
      matured: now >= mat,
      interestEarned: current - P,
      interestAtMaturity: maturity - P,
      rate: rate, rateDerived: derived, compounding: comp,
      // effective annual yield of the compounding frequency (e.g. 7.10% quarterly = 7.29% a year)
      yield: totalYears > 0 && P > 0 ? (Math.pow(maturity / P, 1 / totalYears) - 1) * 100 : 0,
      totalDays: Math.round(span / DAY), elapsedDays: Math.max(0, Math.round((Math.min(now, mat) - start) / DAY)),
      daysLeft: Math.max(0, Math.ceil((mat - now) / DAY))
    };
  }

  // ---------- holdings metrics ----------
  // Returns a normalized row: {invested, value, pnl, pnlPct, dayChange, price, prevClose, exposure}
  // Short stock positions contribute only their unrealized P&L to net worth (invested 0, value = pnl),
  // while `exposure` keeps the notional qty*avg for display.
  // ---------- today's change (2.8.0) ----------
  // Day P&L counts only a real move in today's session: qty x (price - previous close), both valid numbers from a
  // fresh quote. Bug before 2.8.0: quotes are cached as JSON, where NaN becomes null, and isFinite(null) === true,
  // so a missing previous close read as 0 and the whole market value of the holding was counted as "today's profit"
  // (same for MF NAVs from AMFI, which have no previous NAV). A previous close carried over from an older quote
  // or a NAV from days ago also turned several days of movement into "today".
  // 2.14.5: the plausibility bound is a % move against the previous close: more than ±25% for a stock (NSE / BSE price
  // bands top out at 20%) or ±15% for a mutual fund NAV is almost always an unadjusted split / bonus, paise vs rupees
  // or a stale previous close, so that holding is left out of today's total (flagged). Before 2.14.5 the bound was
  // 25% of the smaller of today's / previous value, which also dropped real falls of 21-25%.
  var DAY_PCT_MAX = 25, MF_DAY_PCT_MAX = 15;
  function realNum(v) { return typeof v === 'number' && isFinite(v) ? v : NaN; }
  function istDayKey(ms) { return new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10); }
  function prevWeekdayKey(key) { var d = new Date(key + 'T00:00:00Z'); do { d = new Date(+d - DAY); } while (d.getUTCDay() === 0 || d.getUTCDay() === 6); return d.toISOString().slice(0, 10); }
  // the IST date of the latest NSE session that has started (today after 9:15 on a weekday, else the previous weekday)
  function lastSessionKey(now) {
    var ms = now ? +now : Date.now(), d = new Date(ms + 5.5 * 3600000), key = d.toISOString().slice(0, 10), dow = d.getUTCDay();
    if (dow >= 1 && dow <= 5 && d.getUTCHours() * 60 + d.getUTCMinutes() >= 555) return key;
    return prevWeekdayKey(key);
  }
  function quoteIsCurrent(q, now) {
    if (!q || q.stale) return false;
    var t = realNum(+q.time) || realNum(+q.ts);
    if (!(t > 0)) return false;
    return istDayKey(t) >= lastSessionKey(now);
  }
  // NAV dates: mfapi "30-11-2026", AMFI "30-Nov-2026"
  var MON3 = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function navDayKey(s) {
    var m = String(s || '').trim().match(/^(\d{1,2})[\-\/ ]([A-Za-z]{3}|\d{1,2})[\-\/ ](\d{4})$/);
    if (!m) { var iso = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return iso ? iso[0] : ''; }
    var mo = isNaN(+m[2]) ? MON3[m[2].toLowerCase()] : +m[2]; if (!mo) return '';
    return m[3] + '-' + (mo < 10 ? '0' : '') + mo + '-' + (+m[1] < 10 ? '0' : '') + (+m[1]);
  }
  // a NAV counts for "today" when it is the newest NAV that can exist: the latest trading day's, or (during the day,
  // before AMCs publish tonight's NAV) the trading day before it. Older NAVs give 0 change.
  function navIsCurrent(nav, now) {
    var k = navDayKey(nav && nav.date); if (!k) return false;
    return k >= prevWeekdayKey(lastSessionKey(now));
  }
  // returns { change, pct, known, flag } for qty units moving from prev to price (sign -1 for shorts).
  // known = false: no usable previous close / NAV (only a positive finite number counts; JSON-cached NaN is null)
  // or an implausible move; such a holding adds 0 and is left out of advances / declines.
  function posNum(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : NaN; }
  function dayMove(qty, price, prev, sign, maxPct) {
    price = posNum(price); prev = posNum(prev); sign = sign || 1;
    if (isNaN(price) || isNaN(prev) || !qty) return { change: 0, pct: 0, known: false };
    var raw = (price - prev) / prev * 100, lim = maxPct > 0 ? maxPct : DAY_PCT_MAX;
    if (Math.abs(raw) > lim) return { change: 0, pct: 0, known: false, flag: 'Day move of ' + (Math.round(raw * 10) / 10) + '% (price ' + price + ' vs previous ' + prev + ') looks wrong: left out of today\'s total' };
    return { change: qty * (price - prev) * sign, pct: raw * sign, known: true };
  }

  function stockMetrics(h, q, now) {
    var qty = +h.qty || 0, avg = +h.avgPrice || 0;
    var price = q ? realNum(q.price) : NaN;
    var prev = q ? realNum(q.prevClose) : NaN;
    if (!(prev > 0)) prev = NaN;
    var fromFile = false;
    var manual = false;
    if (isNaN(price) && +h.manualPrice > 0) { price = +h.manualPrice; manual = true; } // 2.7.9: value per share set by the user (no market price)
    if (isNaN(price) && +h.lastPrice > 0) { price = +h.lastPrice; fromFile = true; } // price from the imported statement
    var cost = qty * avg;
    var short = h.position === 'short';
    var hasPrice = !isNaN(price);
    var mv = hasPrice ? qty * price : cost;
    var pnl = hasPrice ? (short ? cost - mv : mv - cost) : 0;
    // today's change: only a market price from a current (today's session, not stale) quote with a real previous close
    var dm = (hasPrice && !manual && !fromFile && quoteIsCurrent(q, now)) ? dayMove(qty, price, prev, short ? -1 : 1, DAY_PCT_MAX) : { change: 0, pct: 0, known: false };
    // priceSource: 'live' (fresh quote), 'stale' (last known price; latest refresh failed), 'cost' (no price ever -> valued at cost)
    var src = manual ? 'manual' : (fromFile ? 'file' : (hasPrice ? (q.stale ? 'stale' : 'live') : 'cost'));
    return {
      price: price, prevClose: prev, hasPrice: hasPrice, priceSource: src, priceTime: q && q.time,
      exposure: cost, marketValue: mv,
      invested: short ? 0 : cost,
      value: short ? pnl : mv,
      pnl: pnl,
      pnlPct: cost ? (pnl / cost) * 100 : 0,
      dayChange: dm.change,
      dayChangePct: dm.pct,
      dayKnown: !!dm.known,
      dayFlag: dm.flag || ''
    };
  }

  function mfMetrics(h, nav, now) {
    var units = +h.units || 0;
    var invested = +h.invested || 0;
    var n = nav ? realNum(nav.nav) : NaN;
    if (!(n > 0)) n = NaN;
    // 2.10.0: a fund with no AMFI NAV yet (e.g. moved from stocks, scheme still being looked up) uses the statement price
    var fileNav = !(n > 0) && +h.lastNav > 0 ? +h.lastNav : NaN;
    var value = isNaN(n) ? (fileNav > 0 ? units * fileNav : invested) : units * n;
    var prev = nav ? realNum(nav.prevNav) : NaN;
    var dm = (!isNaN(n) && navIsCurrent(nav, now)) ? dayMove(units, n, prev, 1, MF_DAY_PCT_MAX) : { change: 0, pct: 0, known: false };
    return {
      price: isNaN(n) ? fileNav : n, hasPrice: !isNaN(n), priceSource: isNaN(n) ? (fileNav > 0 ? 'file' : 'cost') : 'nav', invested: invested, value: value,
      pnl: value - invested, pnlPct: invested ? ((value - invested) / invested) * 100 : 0,
      dayChange: dm.change,
      dayChangePct: dm.pct,
      dayKnown: !!dm.known,
      dayFlag: dm.flag || ''
    };
  }

  function otherMetrics(h) {
    var inv = +h.invested || 0;
    var val = (h.currentValue === '' || h.currentValue === undefined || h.currentValue === null) ? inv : +h.currentValue;
    if (isNaN(val)) val = inv;
    return { invested: inv, value: val, pnl: val - inv, pnlPct: inv ? ((val - inv) / inv) * 100 : 0, dayChange: 0, dayChangePct: 0 };
  }

  var CLASS_LABEL = { stock: 'Stocks', mf: 'Mutual Funds', fd: 'Fixed Deposits', ppf: 'PPF', epf: 'EPF', nps: 'NPS', gold: 'Gold', sgb: 'SGBs', bond: 'Bonds', realestate: 'Real Estate', crypto: 'Crypto', other: 'Other' };

  function assetClass(h) {
    if (h.type === 'other') return h.subtype || 'other';
    return h.type;
  }

  function holdingRow(h, ctx, asOf) {
    var m, name, sub = '';
    if (h.type === 'stock') {
      var ys = yahooSymbol(h.symbol, h.exchange);
      m = stockMetrics(h, ctx.quotes && ctx.quotes[ys]);
      name = stockName(h);
      sub = stockLabel(h) + ' · ' + (h.exchange || 'NSE') + (h.isin && cleanSymbol(h.isin) !== cleanSymbol(stockLabel(h)) && isCodeLike(h.symbol) ? ' · ' + cleanSymbol(h.isin) : '') + (h.position === 'short' ? ' · SHORT' : '') + ' · ' + fmtNum(h.qty, 4) + ' sh';
    } else if (h.type === 'mf') {
      m = mfMetrics(h, ctx.navs && ctx.navs[h.schemeCode]);
      name = h.name || (h.schemeCode ? 'Scheme ' + h.schemeCode : (h.msId ? 'Mutual fund ' + h.msId : 'Mutual fund'));
      sub = (h.folio ? 'Folio ' + h.folio + ' · ' : '') + fmtNum(h.units, 3) + ' units' + (h.sipActive ? ' · SIP · ' + (h.sipFrequency === 'weekly' ? 'weekly' : 'monthly') : (h.sipInstallment ? ' · SIP' : ''));
    } else if (h.type === 'fd') {
      var f = fdValue(h, asOf);
      var fP = pnum(h.principal) || 0;
      if (!isFinite(f.current)) f.current = fP;
      if (!isFinite(f.interestEarned)) f.interestEarned = f.current - fP;
      // 2.8.0: a matured FD is NOT closed automatically. It keeps counting in net worth at its maturity value
      // (the receipt's maturity amount when known) until the user marks it Redeemed or Renewed (fdInactive).
      if (f.matured) { var recM = pnum(h.maturityAmount); if (recM > fP) { f.current = recM; f.interestEarned = recM - fP; } f.notRedeemed = true; }
      m = { invested: fP, value: f.current, pnl: f.interestEarned, pnlPct: fP ? f.interestEarned / fP * 100 : 0, dayChange: 0, dayChangePct: 0, fd: f };
      name = (h.bank || 'FD');
      sub = (+h.rate || 0) + '% · matures ' + fmtDate(f.maturityDate);
    } else if (isDebt(h)) {
      var sg = isSgb(h), qd = h.symbol && ctx.quotes ? ctx.quotes[yahooSymbol(h.symbol, h.exchange)] : null;
      m = sg ? sgbMetrics(h, qd, asOf) : bondMetrics(h, qd, asOf);
      name = h.name || h.series || h.symbol || (sg ? 'Sovereign Gold Bond' : 'Bond');
      var md = sg ? m.sgb.maturityDate : m.bond.maturityDate;
      sub = (sg ? 'SGB' : 'Bond' + (+h.coupon > 0 ? ' · ' + (+h.coupon) + '%' : '')) + (h.symbol ? ' · ' + cleanSymbol(h.symbol) : '') + (+h.qty > 0 ? ' · ' + fmtNum(h.qty, 4) + (sg ? ' g' : ' units') : '') + (md ? ' · ' + (m.matured ? 'matured ' : 'matures ') + fmtDate(md) : '') + (debtRedeemed(h) ? ' · REDEEMED' : '');
    } else {
      m = otherMetrics(h);
      name = h.name || CLASS_LABEL[assetClass(h)] || 'Investment';
      sub = CLASS_LABEL[assetClass(h)] || 'Other';
    }
    var mem = (ctx.members || []).filter(function (x) { return x.id === h.memberId; })[0];
    return {
      id: h.id, type: h.type, cls: assetClass(h), name: name, sub: sub,
      memberId: h.memberId, member: mem ? mem.name : 'Unassigned',
      invested: m.invested, value: m.value, pnl: m.pnl, pnlPct: m.pnlPct,
      dayChange: m.dayChange || 0, dayChangePct: m.dayChangePct || 0, m: m, h: h
    };
  }

  // 2.6: view filter by asset class: 'stock' | 'mf' | 'fd' | 'other' (PPF, EPF, NPS, gold, bonds, property...)
  // 2.7.9: an FD marked Redeemed (paid out; stored as 'closed') or Renewed no longer counts in net worth or any total.
  // 2.8.0: maturity alone never makes an FD inactive (no auto-close).
  // 2.14.5: 'redeemed' is accepted as the same as 'closed' (the stored value stays 'closed' for older backups / devices).
  function fdRedeemed(h) { return !!h && h.type === 'fd' && (h.fdStatus === 'closed' || h.fdStatus === 'redeemed'); }
  function fdInactive(h) { return fdRedeemed(h) || (!!h && h.type === 'fd' && h.fdStatus === 'renewed'); }
  // 2.14.6: SGBs and bonds are their own classes ('sgb', 'bond')
  function viewClass(h) { var t = h && h.type; if (t === 'stock' || t === 'mf' || t === 'fd') return t; if (isSgb(h)) return 'sgb'; if (isBond(h)) return 'bond'; return 'other'; }
  // ---------- 2.14.6: Sovereign Gold Bonds (SGB) and bonds as their own asset classes ----------
  // Stored as type 'other' with subtype 'sgb' / 'bond', so older app versions (and synced devices not yet updated)
  // keep showing them as Other at invested / current value. They use the stock field names (qty, avgPrice, symbol,
  // exchange, isin, lastPrice, manualPrice), so an SGB / bond moved from stocks keeps its live price and can move back.
  // SGB: qty = units (1 unit = 1 gram), issuePrice per gram, issueDate, maturityDate (issue + 8 years), rate 2.5% a
  // year on the issue price, paid half-yearly. Bond: faceValue, qty, avgPrice (purchase price), coupon %, couponFreq,
  // maturityDate. A matured SGB / bond keeps counting in net worth until it is marked Redeemed (debtStatus), like FDs.
  var SGB_RATE = 2.5, SGB_MONTHS = 96;
  var BOND_FREQ = { monthly: 1, quarterly: 3, 'half-yearly': 6, yearly: 12 };
  function isSgb(h) { return !!h && h.type === 'other' && h.subtype === 'sgb'; }
  function isBond(h) { return !!h && h.type === 'other' && h.subtype === 'bond'; }
  function isDebt(h) { return isSgb(h) || isBond(h); }
  function debtRedeemed(h) { return isDebt(h) && (h.debtStatus === 'redeemed' || h.debtStatus === 'closed'); }
  function holdingInactive(h) { return fdInactive(h) || debtRedeemed(h); }
  // "SGB" alone counts only with a year / series / gold / bond word after it (never "SGB Logistics Ltd")
  var SGB_NAME = /SOVEREIGN\s*GOLD|\bSOV\.?\s*GOLD\b|\bGOLD\s*BONDS?\b|\bSGBS?\b(?=.*(\d{2}|SERIES|\bSR\b|TRANCHE|GOLD|BOND))/i;
  var SGB_SYM = /^SGB[A-Z]{0,6}\d{2,4}[A-Z]{0,6}$/;
  var FUNDISH = /\b(ETF|BEES|FUNDS?|INDEX|MUTUAL|GROWTH|IDCW|PLAN|SCHEME OF)\b/i;
  function debtParts(h) {
    var sym = String((h && h.symbol) || '').toUpperCase().replace(/\s+/g, '').replace(/^(NSE|BSE):/, '').replace(/\.(NS|BO)$/, '');
    var series = '', sm = sym.match(/^(.+)-([A-Z0-9]{2})$/);
    if (sm) { sym = sm[1]; series = sm[2]; }
    var isin = String((h && h.isin) || '').toUpperCase().replace(/\s+/g, '');
    if (!/^IN[A-Z0-9]{10}$/.test(isin)) isin = /^IN[A-Z0-9]{10}$/.test(sym) ? sym : '';
    return { sym: sym, series: series, isin: isin, name: String((h && h.name) || '').toUpperCase().replace(/\s+/g, ' ').trim() };
  }
  // 'sgb' | 'bond' | '' for a stock-like holding or import draft. Conservative: an equity-share ISIN (INE....01...)
  // or a fund / ETF name is never a bond (e.g. BHARAT BOND ETF, a company called "... Bonds Ltd").
  function debtKind(h) {
    if (!h || h.type === 'mf' || h.position === 'short') return '';
    var p = debtParts(h), n = p.name, s = p.sym, isin = p.isin;
    if (FUNDISH.test(n) || /^INF/.test(isin) || /(BEES|ETF)$/.test(s) || /^EBBETF/.test(s)) return '';
    var eqIsin = /^IN[E9][A-Z0-9]{4}0[1-6][A-Z0-9]{2}\d$/.test(isin);
    // central / state government securities: IN + 2-digit issuer code + 20YY (IN0020200153 = SGB 2020-21 Sr III, IN1520... = SDL)
    var govIsin = /^IN\d{2}(19|20)\d{2}[A-Z0-9]{4}$/.test(isin);
    var gold = SGB_NAME.test(n) || /\bGOLD\b/.test(n) && /\bBOND/.test(n);
    if (!eqIsin && (SGB_SYM.test(s) || p.series === 'GB' || gold || (govIsin && /GOLD|SGB/.test(n + ' ' + s)))) return 'sgb';
    if (eqIsin) return '';
    if (govIsin || /^INE[A-Z0-9]{4}0[78][A-Z0-9]{2}\d$/.test(isin)) return 'bond';
    if (/^(N[0-9A-Z]|GS|TB|SG)$/.test(p.series)) return 'bond';
    if (/^\d{3,4}GS20\d{2}[A-Z]?$/.test(s) || /^(91|182|364)D\d{6}$/.test(s)) return 'bond';
    if (/\bPREF(ERENCE)?\b/.test(n)) return '';
    var coupon = /(^|[^\d.])\d{1,2}(\.\d{1,4})?\s*%/.test(n) || /\b\d{1,2}\.\d{1,4}\s*(GS|GOI|SDL)\b/.test(n);
    var year = /\b(19|20)\d{2}\b/.test(n) || /\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*[\s\-']*\d{2}\b/.test(n);
    var strong = /\b(NCDS?|DEBENTURES?|G-?SECS?|GOI|T-?BILLS?|TREASURY BILLS?|SDL|TAX ?FREE|STRIPS)\b/.test(n);
    var bondWord = /\bBONDS?\b/.test(n) && !/\bBONDS?\s*(LTD|LIMITED|INDIA|CORP|CO)\b\.?\s*$/.test(n);
    if (coupon && (year || strong || bondWord)) return 'bond';
    if ((strong || bondWord) && year) return 'bond';
    return '';
  }
  var MON_IX = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
  // NSE SGB symbols carry the maturity month and year: SGBFEB32IV = matures Feb 2032 (issued Feb 2024, Series IV)
  function sgbSeriesInfo(symbol) {
    var m = debtParts({ symbol: symbol }).sym.match(/^SGB(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{2})/);
    if (!m) return null;
    var mat = new Date(Date.UTC(2000 + +m[2], MON_IX[m[1]], 15));
    return { maturityDate: isoDate(mat), issueDate: isoDate(addMonths(mat, -SGB_MONTHS)), estimated: true };
  }
  function asOfDate(asOf) { if (asOf === undefined || asOf === null || asOf === '') return new Date(); if (asOf instanceof Date) return asOf; return typeof asOf === 'number' ? new Date(asOf) : (parseDate(asOf) || new Date()); }
  function sgbMaturityDate(h) { var m = parseDate(h.maturityDate); if (m) return m; var i = parseDate(h.issueDate); return i ? addMonths(i, SGB_MONTHS) : null; }
  // interest 2.5% a year on the issue price, paid every 6 months from the issue date (last payout with the redemption)
  function sgbInterest(h, asOf) {
    var now = asOfDate(asOf), units = +h.qty || 0, ip = +h.issuePrice || +h.avgPrice || 0;
    var rate = h.rate === undefined || h.rate === null || h.rate === '' ? SGB_RATE : +h.rate || 0;
    var per = units * ip * rate / 100 / 2, issue = parseDate(h.issueDate), mat = sgbMaturityDate(h), from = parseDate(h.buyDate);
    var o = { rate: rate, perPayout: per, perYear: per * 2, paid: 0, paidCount: 0, next: null, nextAmount: 0, accrued: 0, remaining: 0, issueDate: issue, maturityDate: mat, matured: !!mat && now >= mat };
    if (!issue || !mat || !(per > 0)) return o;
    var last = from && from > issue ? from : issue;
    for (var k = 1; k <= 40; k++) {
      var d = addMonths(issue, 6 * k); if (d > mat) d = mat;
      if (d <= now) { if (!from || d > from) { o.paidCount++; o.paid += per; } last = d > last ? d : last; }
      else { if (!o.next) o.next = d; o.remaining++; }
      if (+d >= +mat) break;
    }
    if (o.next) { o.nextAmount = per; var span = o.next - last; o.accrued = span > 0 ? per * Math.max(0, Math.min(1, (now - last) / span)) : 0; }
    return o;
  }
  // coupon dates step back from the maturity date every 12 / 6 / 3 / 1 months
  function bondCoupon(h, asOf) {
    var now = asOfDate(asOf), qty = +h.qty || 0, face = +h.faceValue || 0, c = +h.coupon || 0, months = BOND_FREQ[h.couponFreq || 'yearly'];
    var mat = parseDate(h.maturityDate), issue = parseDate(h.issueDate);
    var o = { coupon: c, freq: h.couponFreq || 'yearly', perCoupon: 0, perYear: qty * face * c / 100, accrued: 0, next: null, nextAmount: 0, last: null, maturityDate: mat, matured: !!mat && now >= mat };
    if (!mat || !months || !(c > 0) || !(face > 0) || !(qty > 0)) return o;
    o.perCoupon = qty * face * c / 100 * months / 12;
    if (o.matured) return o;
    var k = 1, prev = addMonths(mat, -months);
    while (prev > now && k < 1200) { k++; prev = addMonths(mat, -months * k); }
    var next = addMonths(mat, -months * (k - 1)), last = issue && issue > prev ? issue : prev;
    o.next = next; o.last = last; o.nextAmount = o.perCoupon;
    var span = next - prev; o.accrued = span > 0 ? o.perCoupon * Math.max(0, Math.min(1, (now - last) / span)) : 0;
    return o;
  }
  function legacyDebt(h) { var o = otherMetrics(h); o.legacy = true; o.priceSource = 'manual'; return o; }
  // value: live exchange price of the SGB symbol > manual price per gram > statement price > issue / buy price
  function sgbMetrics(h, q, asOf) {
    if (!(+h.qty > 0)) { var lo = legacyDebt(h); lo.sgb = sgbInterest(h, asOf); return lo; }
    var hh = h; if (!(+h.avgPrice > 0) && +h.issuePrice > 0) hh = Object.assign({}, h, { avgPrice: +h.issuePrice });
    var m = stockMetrics(hh, h.symbol ? q : null, asOf === undefined ? undefined : +asOfDate(asOf));
    m.sgb = sgbInterest(h, asOf); m.matured = m.sgb.matured;
    return m;
  }
  // value: live price (listed bond) > manual price > statement price > face value; a matured bond is valued at face
  // value (its redemption amount) and keeps counting until it is marked Redeemed.
  function bondMetrics(h, q, asOf) {
    if (!(+h.qty > 0)) { var lo = legacyDebt(h); lo.bond = bondCoupon(h, asOf); return lo; }
    var face = +h.faceValue || 0, cp = bondCoupon(h, asOf), hh = Object.assign({}, h), faceUsed = false;
    if (!(+hh.avgPrice > 0) && face > 0) hh.avgPrice = face;
    if (cp.matured && face > 0) { hh.manualPrice = face; hh.lastPrice = 0; faceUsed = true; }
    else if (!(+h.manualPrice > 0) && !(+h.lastPrice > 0) && face > 0) { hh.lastPrice = face; faceUsed = true; }
    var m = stockMetrics(hh, h.symbol && !cp.matured ? q : null, asOf === undefined ? undefined : +asOfDate(asOf));
    if (faceUsed && (m.priceSource === 'file' || m.priceSource === 'manual')) m.priceSource = 'face';
    cp.faceValue = face; cp.redemption = (+h.qty || 0) * face;
    m.bond = cp; m.matured = cp.matured;
    return m;
  }
  function couponText(c) { return { monthly: 'monthly', quarterly: 'quarterly', 'half-yearly': 'half-yearly', yearly: 'yearly', none: 'cumulative / zero coupon' }[c || 'yearly'] || 'yearly'; }
  // move a stock (or an Other > Gold holding named like an SGB) to SGB / Bonds; keeps every field, remembers where it
  // came from (debtFrom) for Undo. Returns true when it changed.
  function toDebt(h, kind) {
    if (!h || (kind !== 'sgb' && kind !== 'bond')) return false;
    if (isDebt(h) && h.subtype === kind) return false;
    if (!h.debtFrom) h.debtFrom = { type: h.type, subtype: h.subtype === undefined ? null : h.subtype };
    var qty = +h.qty || 0;
    if (h.type === 'other') {
      // Other > Gold: invested / current value become a price per gram when units are known (same value as before)
      if (qty > 0 && +h.invested > 0 && !(+h.avgPrice > 0)) h.avgPrice = +h.invested / qty;
      if (qty > 0 && h.currentValue !== '' && h.currentValue !== undefined && h.currentValue !== null && isFinite(+h.currentValue) && !(+h.manualPrice > 0)) h.manualPrice = +h.currentValue / qty;
    } else {
      h.type = 'other';
      if (qty > 0 && +h.avgPrice > 0 && !(+h.invested > 0)) h.invested = qty * +h.avgPrice;
      if (qty > 0 && +h.lastPrice > 0 && (h.currentValue === undefined || h.currentValue === '')) h.currentValue = qty * +h.lastPrice;
    }
    h.subtype = kind;
    var pp = debtParts(h);
    if (h.symbol && pp.series) { if (kind === 'bond' && !h.nseSeries) h.nseSeries = pp.series; h.symbol = pp.sym; } // SGBFEB32IV-GB -> SGBFEB32IV
    if (h.symbol && /\s/.test(String(h.symbol).trim())) h.symbol = ''; // a name in the symbol column
    if (kind === 'sgb') {
      if (!(+h.issuePrice > 0) && +h.avgPrice > 0) h.issuePrice = +h.avgPrice;
      if (!h.series) h.series = h.name || h.symbol || '';
      var si = h.symbol ? sgbSeriesInfo(h.symbol) : null;
      if (si && !h.issueDate && !h.maturityDate) { h.issueDate = si.issueDate; h.maturityDate = si.maturityDate; h.datesEstimated = 1; }
    } else {
      var cm = String(h.name || '').match(/(^|[^\d.])(\d{1,2}(?:\.\d{1,4})?)\s*%/);
      if (cm && !(+h.coupon > 0)) h.coupon = +cm[2];
    }
    return true;
  }
  function undoDebt(h) {
    if (!h || !h.debtFrom) return false;
    h.type = h.debtFrom.type || 'stock';
    if (h.debtFrom.subtype === null || h.debtFrom.subtype === undefined) delete h.subtype; else h.subtype = h.debtFrom.subtype;
    delete h.debtFrom; h.debtKeep = 1;
    return true;
  }
  // stocks that are SGBs / bonds and Other > Gold holdings named like an SGB. Never deletes; holdings moved back by the
  // user (debtKeep) are left alone. Returns [{ id, kind, from }].
  function reclassifyDebt(st) {
    var moved = [];
    ((st && st.holdings) || []).forEach(function (h) {
      if (!h || h.debtKeep) return;
      var kind = '';
      if (h.type === 'stock') kind = debtKind(h);
      else if (h.type === 'other' && h.subtype === 'gold' && SGB_NAME.test(String(h.name || '') + ' ' + String(h.notes || ''))) kind = 'sgb';
      if (!kind) return;
      var from = h.type === 'stock' ? 'stock' : 'gold';
      if (toDebt(h, kind)) moved.push({ id: h.id, kind: kind, from: from });
    });
    return moved;
  }
  function hasDebt(st, kind) { return ((st && st.holdings) || []).some(function (h) { return kind === 'sgb' ? isSgb(h) : isBond(h); }); }
  function summarize(state, ctx, opts) {
    opts = opts || {};
    var c = { members: state.members, quotes: ctx.quotes || {}, navs: ctx.navs || {} };
    var idSet = null;
    if (opts.memberIds) { idSet = {}; opts.memberIds.forEach(function (id) { idSet[id] = 1; }); }
    var rows = (state.holdings || [])
      .filter(function (h) { return (opts.includeClosed || !holdingInactive(h)) && (!opts.memberId || h.memberId === opts.memberId) && (!idSet || idSet[h.memberId]) && (!opts.cls || viewClass(h) === opts.cls); })
      .map(function (h) { return holdingRow(h, c, opts.asOf); });
    var t = { invested: 0, value: 0, pnl: 0, dayChange: 0, dayFlagged: 0, dayFlags: [], byClass: {}, byMember: {}, unpriced: 0, unpricedValue: 0, stale: 0, staleValue: 0, priced: 0 };
    rows.forEach(function (r) {
      if (r.type === 'stock') {
        if (r.m.priceSource === 'cost') { t.unpriced++; t.unpricedValue += r.value; }
        else if (r.m.priceSource === 'stale') { t.stale++; t.staleValue += r.value; }
        else t.priced++;
      }
      t.invested += r.invested; t.value += r.value; t.pnl += r.pnl; t.dayChange += r.dayChange;
      if (r.m && r.m.dayFlag) { t.dayFlagged++; t.dayFlags.push(r.name); }
      t.byClass[r.cls] = (t.byClass[r.cls] || 0) + Math.max(0, r.value);
      t.byMember[r.member] = (t.byMember[r.member] || 0) + Math.max(0, r.value);
    });
    t.pnlPct = t.invested ? t.pnl / t.invested * 100 : 0;
    var prevValue = t.value - t.dayChange;
    t.dayChangePct = prevValue ? t.dayChange / prevValue * 100 : 0;
    t.rows = rows;
    return t;
  }

  function sortRows(rows, key, dir) {
    var d = dir === 'asc' ? 1 : -1;
    var get = {
      name: function (r) { return (r.name || '').toLowerCase(); },
      value: function (r) { return r.value; },
      invested: function (r) { return r.invested; },
      pnl: function (r) { return r.pnl; },
      pnlPct: function (r) { return r.pnlPct; },
      day: function (r) { return r.dayChange; },
      dayPct: function (r) { return r.dayChangePct; },
      member: function (r) { return (r.member || '').toLowerCase() + '\u0000' + (r.name || '').toLowerCase(); },
      type: function (r) { return r.cls + '\u0000' + (r.name || '').toLowerCase(); }
    }[key] || function (r) { return r.value; };
    return rows.slice().sort(function (a, b) {
      var x = get(a), y = get(b);
      if (x < y) return -d; if (x > y) return d; return 0;
    });
  }

  function filterRows(rows, f) {
    f = f || {};
    var q = (f.q || '').toLowerCase();
    return rows.filter(function (r) {
      if (f.cls && f.cls !== 'all') {
        if (f.cls === 'others') { if (['stock', 'mf', 'fd', 'sgb', 'bond'].indexOf(r.cls) >= 0) return false; }
        else if (r.cls !== f.cls) return false;
      }
      if (f.memberId && r.memberId !== f.memberId) return false;
      if (f.memberIds && f.memberIds.indexOf(r.memberId) < 0) return false;
      if (f.pnl === 'gain' && r.pnl < 0) return false;
      if (f.pnl === 'loss' && r.pnl >= 0) return false;
      if (f.position && r.type === 'stock' && (r.h.position || 'long') !== f.position) return false;
      if (f.position && r.type !== 'stock') return false;
      if (q && (r.name + ' ' + r.sub).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  // ---------- API response parsers ----------
  function parseYahooChart(json) {
    var j = typeof json === 'string' ? JSON.parse(json) : json;
    var r = j && j.chart && j.chart.result && j.chart.result[0];
    if (!r) throw new Error((j && j.chart && j.chart.error && j.chart.error.description) || 'No data');
    var m = r.meta || {};
    var closes = (r.indicators && r.indicators.quote && r.indicators.quote[0] && r.indicators.quote[0].close) || [];
    var ts = r.timestamp || [];
    var series = [];
    for (var i = 0; i < ts.length; i++) if (closes[i] !== null && closes[i] !== undefined) series.push([ts[i] * 1000, closes[i]]);
    var prev = m.chartPreviousClose !== undefined ? m.chartPreviousClose : m.previousClose;
    if (m.regularMarketChangePercent !== undefined && m.regularMarketPrice && m.range === '1d' && prev === undefined) {
      prev = m.regularMarketPrice / (1 + m.regularMarketChangePercent / 100);
    }
    return {
      symbol: m.symbol, name: m.longName || m.shortName || m.symbol, currency: m.currency,
      exchange: m.fullExchangeName || m.exchangeName,
      price: m.regularMarketPrice, prevClose: prev,
      dayHigh: m.regularMarketDayHigh, dayLow: m.regularMarketDayLow, volume: m.regularMarketVolume,
      high52: m.fiftyTwoWeekHigh, low52: m.fiftyTwoWeekLow,
      time: m.regularMarketTime ? m.regularMarketTime * 1000 : Date.now(),
      series: series
    };
  }

  function parseYahooSearch(json) {
    var j = typeof json === 'string' ? JSON.parse(json) : json;
    return ((j && j.quotes) || []).filter(function (q) {
      return q.symbol && (q.quoteType === 'EQUITY' || q.quoteType === 'ETF' || q.quoteType === 'MUTUALFUND' || q.quoteType === 'INDEX');
    }).map(function (q) {
      var sym = q.symbol, exch = /\.BO$/.test(sym) ? 'BSE' : (/\.NS$/.test(sym) ? 'NSE' : (q.exchDisp || q.exchange));
      return { yahoo: sym, symbol: sym.replace(/\.(NS|BO)$/, ''), exchange: exch, name: q.longname || q.shortname || sym, type: q.quoteType };
    });
  }

  function parseMfLatest(json) {
    var j = typeof json === 'string' ? JSON.parse(json) : json;
    var d = (j && j.data) || [];
    // 2.14.5: '/latest' has one NAV; '?startDate=&endDate=' (last ~2 weeks) has the previous one too. Rows are
    // ordered newest first by date (not trusted as given); the previous NAV counts only when it is a real positive
    // number from at most 7 days before the latest NAV (weekends / holidays), otherwise there is no day change.
    d = d.filter(function (r) { return r && posNum(parseFloat(r.nav)) > 0 && navDayKey(r.date); })
      .sort(function (a, b) { return navDayKey(b.date) < navDayKey(a.date) ? -1 : (navDayKey(b.date) > navDayKey(a.date) ? 1 : 0); });
    if (!d.length) throw new Error('No NAV');
    var k0 = navDayKey(d[0].date), k1 = d[1] ? navDayKey(d[1].date) : '';
    var gap = k1 ? (Date.parse(k0) - Date.parse(k1)) / DAY : 0, prevOk = gap > 0 && gap <= 7;
    return {
      nav: parseFloat(d[0].nav), date: d[0].date,
      prevNav: prevOk ? parseFloat(d[1].nav) : NaN, prevDate: prevOk ? d[1].date : '',
      name: j.meta && j.meta.scheme_name, house: j.meta && j.meta.fund_house, category: j.meta && j.meta.scheme_category
    };
  }

  function parseMfNavOnOrBefore(data, date) {
    var target = parseDate(date);
    if (!target || !Array.isArray(data)) return null;
    var targetDay = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate());
    var bestDay = -Infinity, best = null;
    data.forEach(function (row) {
      if (!row) return;
      var d = parseDate(row.date), nav = parseFloat(row.nav);
      if (!d || !(nav > 0) || !isFinite(nav)) return;
      var day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      if (day <= targetDay && day > bestDay) { bestDay = day; best = { nav: nav, date: isoDate(d) }; }
    });
    return best;
  }

  function mfSipDates(schedule, through) {
    schedule = schedule || {};
    var start = parseDate(schedule.startDate), end = parseDate(through);
    var frequency = schedule.frequency || 'monthly', months = +schedule.durationMonths || 0;
    if (!start || !end || (frequency !== 'weekly' && frequency !== 'monthly') || months < 0 || months > 1200 || Math.floor(months) !== months) return [];
    var limit = months ? addMonths(start, months) : null, out = [], index = 0, date;
    while (index < 3000) {
      date = frequency === 'weekly' ? new Date(start.getTime() + index * 7 * DAY) : addMonths(start, index);
      if (date > end || (limit && date >= limit)) break;
      out.push(isoDate(date));
      index++;
    }
    return out;
  }

  function applyMfSipSchedule(holding, history, through) {
    if (!holding || holding.type !== 'mf' || !holding.sipActive) return { added: 0, amount: 0, units: 0 };
    var dates = mfSipDates({ startDate: holding.sipStartDate, frequency: holding.sipFrequency, durationMonths: holding.sipDurationMonths }, through);
    var amount = +holding.sipAmount;
    if (!(amount > 0) || !isFinite(amount) || !dates.length) return { added: 0, amount: 0, units: 0 };
    var entries = Array.isArray(holding.sipContributions) ? holding.sipContributions : [];
    var existing = Object.create(null);
    entries.forEach(function (entry) { if (entry && entry.date) existing[entry.date] = 1; });
    var added = 0, addedAmount = 0, addedUnits = 0;
    dates.forEach(function (date) {
      if (existing[date]) return;
      var nav = parseMfNavOnOrBefore(history, date);
      if (!nav) return;
      var today = isoDate(new Date()), todayDate = parseDate(today);
      if (date === today && todayDate && todayDate.getUTCDay() > 0 && todayDate.getUTCDay() < 6 && nav.date !== date) return;
      var units = amount / nav.nav;
      if (!(units > 0) || !isFinite(units)) return;
      entries.push({ date: date, amount: amount, nav: nav.nav, navDate: nav.date, units: units });
      existing[date] = 1;
      added++;
      addedAmount += amount;
      addedUnits += units;
    });
    if (!isFinite(+holding.sipBaseInvested)) {
      holding.sipBaseInvested = (+holding.invested || 0) - entries.reduce(function (sum, entry) { return sum + (+entry.amount || 0); }, 0);
    }
    if (!isFinite(+holding.sipBaseUnits)) {
      holding.sipBaseUnits = (+holding.units || 0) - entries.reduce(function (sum, entry) { return sum + (+entry.units || 0); }, 0);
    }
    holding.sipContributions = entries;
    holding.invested = (+holding.sipBaseInvested || 0) + entries.reduce(function (sum, entry) { return sum + (+entry.amount || 0); }, 0);
    holding.units = (+holding.sipBaseUnits || 0) + entries.reduce(function (sum, entry) { return sum + (+entry.units || 0); }, 0);
    var duration = +holding.sipDurationMonths || 0, start = parseDate(holding.sipStartDate), end = parseDate(through);
    if (duration && start && end && end >= addMonths(start, duration) && dates.every(function (date) { return !!existing[date]; })) holding.sipActive = false;
    return { added: added, amount: addedAmount, units: addedUnits };
  }

  function parseAmfiNav(text, codes) {
    var want = {}; (codes || []).forEach(function (c) { want[String(c)] = 1; });
    var out = {};
    String(text).split(/\r?\n/).forEach(function (line) {
      var p = line.split(';');
      if (p.length >= 6 && /^\d+$/.test(p[0]) && (!codes || want[p[0]])) {
        var nav = parseFloat(p[p.length - 2]);
        if (!isNaN(nav)) out[p[0]] = { nav: nav, date: p[p.length - 1].trim(), name: p[3], prevNav: NaN };
      }
    });
    return out;
  }

  function decodeEntities(s) {
    return String(s || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); })
      .replace(/&amp;/g, '&');
  }

  function parseRss(xml) {
    var items = [];
    var re = /<item>([\s\S]*?)<\/item>/g, m;
    function tag(block, t) {
      var mm = block.match(new RegExp('<' + t + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + t + '>'));
      return mm ? decodeEntities(mm[1]).trim() : '';
    }
    while ((m = re.exec(xml))) {
      var b = m[1];
      var title = tag(b, 'title'), source = tag(b, 'source');
      if (source && title.slice(-(source.length + 3)) === ' - ' + source) title = title.slice(0, -(source.length + 3));
      items.push({ title: title, link: tag(b, 'link'), pubDate: tag(b, 'pubDate'), ts: Date.parse(tag(b, 'pubDate')) || 0, source: source });
    }
    return items;
  }

  // Yahoo v8 spark (batch, up to 20 symbols): { "TCS.NS": { close:[..], chartPreviousClose, timestamp:[..] }, ... }
  // Older shape: { spark: { result: [ { symbol, response: [ chart-result ] } ] } }
  function parseYahooSpark(json) {
    var j = typeof json === 'string' ? JSON.parse(json) : json, out = {};
    if (j && j.spark && j.spark.result) {
      j.spark.result.forEach(function (r) {
        var c = r.response && r.response[0]; if (!c) return;
        try { var q = parseYahooChart({ chart: { result: [c] } }); delete q.series; out[r.symbol] = q; } catch (e) { }
      });
      return out;
    }
    Object.keys(j || {}).forEach(function (k) {
      var r = j[k]; if (!r || typeof r !== 'object') return;
      var closes = (r.close || []).filter(function (v) { return v !== null && v !== undefined; });
      var price = r.fulldayPrice !== undefined && r.fulldayPrice !== null ? r.fulldayPrice : closes[closes.length - 1];
      if (price === undefined || price === null || isNaN(price)) return;
      var tsArr = r.timestamp || [];
      out[r.symbol || k] = {
        symbol: r.symbol || k, price: +price,
        prevClose: r.previousClose !== null && r.previousClose !== undefined ? r.previousClose : r.chartPreviousClose,
        time: tsArr.length ? tsArr[tsArr.length - 1] * 1000 : Date.now()
      };
    });
    return out;
  }

  function splitSourceFromTitle(title, source) {
    if (source && title.slice(-(source.length + 3)) === ' - ' + source) return { title: title.slice(0, -(source.length + 3)), source: source };
    var m = !source && title.match(/^(.*\S)\s+-\s+([^-]{2,60})$/);
    if (m) return { title: m[1], source: m[2].trim() };
    return { title: title, source: source || '' };
  }
  // News as JSON: rss2json.com ({status, items:[{title,link,pubDate,author}]}) or Yahoo search ({news:[...]}).
  // Returns the same item shape as parseRss.
  function parseNewsJson(json) {
    var j = typeof json === 'string' ? JSON.parse(json) : json;
    if (j && Array.isArray(j.items)) {
      return j.items.map(function (it) {
        var t = splitSourceFromTitle(decodeEntities(it.title || '').trim(), decodeEntities(it.source || '').trim());
        var pd = String(it.pubDate || '');
        var ts = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(pd) ? Date.parse(pd.replace(' ', 'T') + 'Z') : Date.parse(pd);
        return { title: t.title, link: it.link || it.guid || '', pubDate: pd, ts: ts || 0, source: t.source };
      });
    }
    if (j && Array.isArray(j.news)) {
      return j.news.map(function (n) {
        var ts = n.providerPublishTime ? n.providerPublishTime * 1000 : 0;
        return { title: n.title || '', link: n.link || '', pubDate: ts ? new Date(ts).toUTCString() : '', ts: ts, source: n.publisher || '' };
      });
    }
    return [];
  }
  function newsShortName(h) {
    return (h.name || h.symbol || '').replace(/\b(limited|ltd\.?|inc\.?|corporation|corp\.?|company|co\.?)\b/gi, '').replace(/[^\w&\s.-]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  // One Google News query for several holdings: ("HDFC Bank" OR "Infosys") share
  function groupNewsUrl(list) {
    var q = '(' + list.map(function (h) { return '"' + newsShortName(h) + '"'; }).join(' OR ') + ') share';
    return 'https://news.google.com/rss/search?q=' + encodeURIComponent(q).replace(/%20/g, '+') + '&hl=en-IN&gl=IN&ceid=IN:en';
  }
  // Which holding (of list) a headline is about, by name words / symbol; '' when unknown
  function matchNewsSymbol(title, list) {
    var t = ' ' + String(title || '').toLowerCase().replace(/[^a-z0-9&]+/g, ' ') + ' ';
    for (var i = 0; i < list.length; i++) {
      var h = list[i], nm = newsShortName(h).toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim();
      var words = nm.split(' ').filter(Boolean);
      var key2 = words.slice(0, 2).join(' ');
      if (key2 && t.indexOf(' ' + key2 + ' ') >= 0) return h.symbol;
      if (h.symbol && h.symbol.length >= 3 && t.indexOf(' ' + h.symbol.toLowerCase() + ' ') >= 0) return h.symbol;
    }
    for (var k = 0; k < list.length; k++) {
      var w = newsShortName(list[k]).toLowerCase().split(' ')[0];
      if (w && w.length >= 4 && t.indexOf(' ' + w + ' ') >= 0) return list[k].symbol;
    }
    return '';
  }

  function newsQuery(h) {
    var n = (h.name || h.symbol || '').replace(/\b(limited|ltd\.?|inc\.?)\b/gi, '').replace(/\s+/g, ' ').trim();
    return n + ' share';
  }
  function newsUrl(h) {
    return 'https://news.google.com/rss/search?q=' + encodeURIComponent(newsQuery(h)).replace(/%20/g, '+') + '&hl=en-IN&gl=IN&ceid=IN:en';
  }

  // ---------- import parsing ----------
  function decodeImportText(data) {
    var bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    var encoding = 'utf-8', offset = 0;
    if (bytes[0] === 0xff && bytes[1] === 0xfe) { encoding = 'utf-16le'; offset = 2; }
    else if (bytes[0] === 0xfe && bytes[1] === 0xff) { encoding = 'utf-16be'; offset = 2; }
    else {
      var evenNulls = 0, oddNulls = 0, sample = Math.min(bytes.length, 512);
      for (var i = 0; i < sample; i++) {
        if (bytes[i] === 0) { if (i % 2) oddNulls++; else evenNulls++; }
      }
      if (oddNulls > sample / 8 && oddNulls > evenNulls * 4) encoding = 'utf-16le';
      else if (evenNulls > sample / 8 && evenNulls > oddNulls * 4) encoding = 'utf-16be';
    }
    return new TextDecoder(encoding).decode(bytes.subarray(offset));
  }

  function detectDelimiter(text) {
    var lines = String(text).split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 10);
    var cands = ['\t', ',', ';', '|'], best = null, bestScore = 0;
    cands.forEach(function (d) {
      var counts = lines.map(function (l) { return l.split(d).length - 1; });
      var nz = counts.filter(function (c) { return c > 0; });
      if (!nz.length) return;
      var avg = nz.reduce(function (a, b) { return a + b; }, 0) / nz.length;
      var score = avg * nz.length / lines.length;
      if (score > bestScore) { bestScore = score; best = d; }
    });
    return bestScore >= 1 ? best : null;
  }

  function parseCSV(text, delim) {
    delim = delim || detectDelimiter(text) || ',';
    var rows = [], row = [], cur = '', q = false, s = String(text);
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (q) {
        if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cur.trim()); cur = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && s[i + 1] === '\n') i++;
        row.push(cur.trim()); cur = '';
        if (row.some(function (c) { return c !== ''; })) rows.push(row);
        row = [];
      } else cur += ch;
    }
    row.push(cur.trim());
    if (row.some(function (c) { return c !== ''; })) rows.push(row);
    return rows;
  }

  var FIELD_ALIASES = {
    symbol: ['symbol', 'nse code', 'stock code', 'security code', 'scrip id', 'trading symbol', 'tradingsymbol', 'scrip', 'scrip code', 'ticker', 'stock symbol', 'nse symbol', 'instrument', 'stock'],
    name: ['name', 'scrip name', 'scrip description', 'security description', 'instrument name', 'company', 'company name', 'security', 'security name', 'stock name', 'scheme', 'scheme name', 'fund', 'fund name', 'description', 'isin description', 'particulars'],
    isin: ['isin', 'isin code', 'isin no', 'isin number'],
    bseCode: ['bse code', 'bse scrip code', 'bse scrip id'],
    folio: ['folio', 'folio no', 'folio no.', 'folio number', 'folio num', 'folio id', 'account folio'],
    qty: ['qty', 'quantity', 'current qty', 'quantity held', 'holding qty', 'net balance', 'closing balance', 'closing qty', 'total quantity', 'settled qty', 'dp qty', 'demat qty', 'qty.', 'shares', 'no of shares', 'no. of shares', 'units', 'balance', 'current bal', 'free bal', 'holding', 'holdings', 'quantity available', 'total qty', 'net qty', 'available qty', 'balance units', 'closing balance'],
    avg: ['avg rate', 'avg. rate', 'average rate', 'purchase rate', 'wap', 'weighted avg', 'weighted average price', 'cost rate', 'holding price', 'avg', 'avg.', 'avg cost', 'avg. cost', 'average cost', 'avg price', 'avg. price', 'avg.price', 'average price', 'buy price', 'buy avg', 'buy avg.', 'cost price', 'purchase price', 'avg buy price', 'average buy price', 'buy rate', 'rate', 'avg rate', 'average'],
    invested: ['invested', 'invested value', 'invested amount', 'investment', 'buy value', 'cost value', 'total cost', 'purchase value', 'cost', 'amount invested', 'amount'],
    ltp: ['market rate', 'closing rate', 'mkt rate', 'current rate', 'last traded price', 'previous close', 'ltp', 'cmp', 'current price', 'close', 'close price', 'closing price', 'market price', 'last price', 'nav', 'price'],
    value: ['holding value', 'total value', 'market val', 'value at cmp', 'current value', 'market value', 'cur. val', 'present value', 'value', 'valuation', 'mkt value'],
    exchange: ['exchange', 'exch', 'exch.', 'segment'],
    date: ['date', 'date of purchase', 'acquisition date', 'allotment date', 'buy date', 'purchase date', 'trade date', 'investment date'],
    statementUnrealisedPnl: ['unrealised pnl', 'unrealized pnl', 'unrealised p&l', 'unrealized p&l', 'unrealised profit', 'unrealized profit', 'unrealised profit/loss', 'unrealized profit/loss', 'unrealised profit / loss', 'unrealized profit / loss', 'unrealised gain/loss', 'unrealized gain/loss'],
    realizedPnl: ['realised pnl', 'realized pnl', 'realised p&l', 'realized p&l', 'realised profit', 'realized profit', 'realised profit/loss', 'realized profit/loss', 'realised profit / loss', 'realized profit / loss', 'realised gain/loss', 'realized gain/loss'],
    member: ['member', 'owner', 'holder', 'account', 'family member', 'name of holder'],
    position: ['position', 'side', 'type', 'buy/sell', 'long/short']
  };

  function normHeader(h) { return String(h || '').toLowerCase().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').replace(/[()₹:]/g, '').replace(/\brs\b/g, '').trim(); }

  var IGNORE_HEADERS = /^(value date|valuation date|report date|freeze qty|frozen qty|locked qty|lock in qty|pledge qty|pledged qty|remat qty|demat pending|earmarked qty|lien qty|sr no|sr|s no|no)$/;
  function mapHeader(h) {
    var n = normHeader(h);
    if (!n || IGNORE_HEADERS.test(n)) return null;
    var best = null, bestLen = 0;
    Object.keys(FIELD_ALIASES).forEach(function (f) {
      FIELD_ALIASES[f].forEach(function (a) {
        if (n === a) { if (a.length + 100 > bestLen) { best = f; bestLen = a.length + 100; } }
        else if ((' ' + n + ' ').indexOf(' ' + a + ' ') >= 0 && a.length > bestLen) { best = f; bestLen = a.length; }
      });
    });
    return best;
  }

  function findHeaderRow(rows) {
    var best = -1, bestScore = 1;
    for (var i = 0; i < Math.min(rows.length, 40); i++) {
      var seen = {}, score = 0;
      (rows[i] || []).forEach(function (c) {
        if (typeof c === 'number') return;
        var f = mapHeader(c);
        if (f && !seen[f]) { seen[f] = 1; score += (f === 'qty' || f === 'symbol' || f === 'name' || f === 'avg') ? 2 : 1; }
      });
      if (score > bestScore) { bestScore = score; best = i; }
    }
    return best;
  }

  function autoMapping(header) {
    var map = {}, used = {};
    header.forEach(function (h, i) {
      var f = mapHeader(h);
      if (f && used[f] === undefined) { used[f] = i; map[i] = f; }
      else map[i] = '';
    });
    // A bare "Rate" next to a "Valuation" / "Value" column with no cost column is the market rate
    // (Upstox, Mehta and most DP holding statements), not your buy price.
    if (used.avg !== undefined && /^(rate|price)$/.test(normHeader(header[used.avg])) && used.value !== undefined && used.invested === undefined) {
      if (used.ltp === undefined) { map[used.avg] = 'ltp'; } else map[used.avg] = '';
    }
    return map;
  }
  // "AADHAR HOUSING-EQ" / "CDSL EQUITY" -> "AADHAR HOUSING" / "CDSL"
  function cleanSecName(n) { return String(n || '').replace(/\s*-\s*(EQ|BE|RE|BZ|SM|ST|E1|N\d)(?![A-Za-z]).*$/i, '').replace(/\s*[-–]\s*(EQ|BE|BZ|SM|ST|EQUITY)\s*$/i, '').replace(/\s+(EQUITY|EQ|SHARES?|LTD\.?|LIMITED)\s*$/i, '').replace(/\s+/g, ' ').trim(); }
  // Account details printed above the table: holder name, PAN, client code, DP / BO ID, statement date
  function sheetMeta(rows, headerIdx) {
    var m = {}, lim = headerIdx >= 0 ? headerIdx : Math.min(rows.length, 30);
    for (var i = 0; i < lim; i++) {
      var r = (rows[i] || []).map(function (c) { return String(c === null || c === undefined ? '' : c).trim(); });
      for (var j = 0; j < r.length; j++) {
        var k = r[j].toLowerCase().replace(/[:.]+$/, '').trim(), v = '';
        var inl = r[j].match(/^([A-Za-z /.]{2,30})\s*[:\-]\s*(.+)$/);
        if (inl) { k = inl[1].toLowerCase().trim(); v = inl[2].trim(); }
        else for (var q = j + 1; q < r.length; q++) if (r[q]) { v = r[q]; break; }
        if (!v) continue;
        if (!m.holder && /^(name|client name|account name|holder name|first holder|name of (the )?holder|investor name|customer name|account holder)$/.test(k)) m.holder = v;
        else if (!m.pan && /^(pan|pan no|pan number|first holder pan)$/.test(k) && /^[A-Z]{5}\d{4}[A-Z]$/i.test(v)) m.pan = v.toUpperCase();
        else if (!m.clientId && /^(ucc|client id|client code|clientid|client no|user id|account no|trading code)$/.test(k)) m.clientId = v;
        else if (!m.boid && /^(boid|bo id|dp id|demat no|demat account|dp client id|beneficiary id)$/.test(k)) m.boid = v;
        else if (!m.asOn && /(report date|as on|statement date|holding date|date till)/.test(k)) m.asOn = v;
      }
    }
    var flat = []; for (var fi = 0; fi < lim; fi++) flat.push((rows[fi] || []).join('  '));
    return dematMeta(mergeAccount(m, accountDetails(flat.join('\n'))), flat.join('\n'));
  }
  function textMeta(text) {
    var t = String(text || '').slice(0, 8000), m = {};
    // 2.14.1: the DP / broker's own letterhead ("I.T. Pan : AAACR4143C, CIN : ...") is not the account holder's PAN
    var tp = t.split(/\r?\n/).filter(function (l) { return !/\bCIN\b|\bGSTIN\b|I\.\s*T\.\s*PAN/i.test(l); }).join('\n');
    var pan = tp.match(/\bPAN\s*(no\.?|number)?\s*[:\-]?\s*([A-Z]{5}\d{4}[A-Z])\b/i) || tp.match(/\b([A-Z]{5}\d{4}[A-Z])\b/); if (pan) m.pan = (pan[2] || pan[1]).toUpperCase();
    var nm = t.match(/(?:client\s*name|account\s*name|name\s*of\s*(?:the\s*)?holder|first\s*holder|investor\s*name|\bname)\s*[:\-]\s*([A-Za-z][A-Za-z .]{2,50})/i) ||
      t.match(/(?:client\s*name|account\s*holder(?:\s*name)?|name\s*of\s*(?:the\s*)?holder|first\s*holder(?:\s*name)?|investor\s*name)[ \t]{2,}([A-Za-z][A-Za-z .]{2,50})/i);
    if (nm) m.holder = nm[1].split(/\s{2,}/)[0].trim();
    var ci = t.match(/(?:ucc|client\s*(?:id|code))\s*[:\-]?\s*([A-Z0-9]{4,16})/i); if (ci) m.clientId = ci[1];
    var bo = t.match(/(?:bo\s*id|boid|dp\s*id|client\s*id)\s*[:\-]?\s*(\d{8,16}|IN\d{6}\s*\d{8})/i); if (bo) m.boid = bo[1];
    var dt = t.match(/(?:as\s*on|report\s*(?:generated\s*)?date(?:\s*till)?|statement\s*date|holding\s*as\s*of)\s*[:\-]?\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/i); if (dt) m.asOn = dt[1];
    if (!m.holder || !m.clientId) {
      var ls = t.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12);
      for (var i = 0; i < ls.length - 1; i++) {
        if (/^[A-Z][A-Z .]{3,40}$/.test(ls[i]) && /^[A-Z]{1,3}\d{3,8}$/.test(ls[i + 1].split(/\s+/)[0])) {
          if (!m.holder) m.holder = ls[i]; if (!m.clientId) m.clientId = ls[i + 1].split(/\s+/)[0]; break;
        }
      }
      if (!m.clientId) { var cc = t.match(/^\s*([A-Z]{1,3}\d{4,8})\s+\S+@\S+/m); if (cc) m.clientId = cc[1]; }
    }
    return dematMeta(mergeAccount(m, accountDetails(t)), text);
  }

  var ISIN_RE = /\b(IN[EF][A-Z0-9]{8}\d)\b/;

  function guessType(r) {
    var t = (r.name || '') + ' ' + (r.symbol || '');
    // 2.14.1: ETFs / BeES have INF ISINs but are exchange-listed shares
    if (/\b(etf|bees)\b/i.test(r.name || '') && !/\b(fund of funds?|fof)\b/i.test(t)) return 'stock';
    if (/^INF/.test(r.isin || '') || /\b(fund|scheme|plan|growth|idcw|dividend option|direct|regular)\b/i.test(t)) return 'mf';
    return 'stock';
  }

  function cleanSymbol(s) {
    s = String(s || '').trim().toUpperCase();
    s = s.replace(/^(NSE|BSE):/, '').replace(/-(EQ|BE|BZ|SM)$/, '').replace(/\.(NS|BO)$/, '');
    return s;
  }

  // Turn a table (array of arrays) + column mapping into holdings drafts
  function tableToDrafts(rows, headerIdx, mapping) {
    var out = [];
    for (var i = headerIdx + 1; i < rows.length; i++) {
      var row = rows[i] || [], r = {};
      Object.keys(mapping).forEach(function (ci) { var f = mapping[ci]; if (f && r[f] === undefined) r[f] = row[ci]; });
      var qty = num(r.qty);
      var label = String(r.symbol || r.name || r.bseCode || r.isin || '').trim();
      if (!label || isNaN(qty) || qty === 0) continue;
      if (/^(total|grand total|sub ?total|net)/i.test(label)) continue;
      var avg = num(r.avg), inv = num(r.invested), ltp = num(r.ltp), val = num(r.value);
      if (isNaN(avg) && !isNaN(inv) && qty) avg = inv / qty;
      var d = {
        symbol: r.symbol ? cleanSymbol(r.symbol) : (r.bseCode ? cleanSymbol(r.bseCode) : ''),
        name: r.name ? String(r.name).trim() : '',
        isin: r.isin ? String(r.isin).trim() : ((label.match(ISIN_RE) || [])[1] || ''),
        bseCode: r.bseCode ? cleanSymbol(r.bseCode) : (/^\d{6}$/.test(cleanSymbol(r.symbol)) ? cleanSymbol(r.symbol) : ''),
        qty: Math.abs(qty),
        avgPrice: isNaN(avg) ? 0 : avg,
        invested: !isNaN(inv) ? inv : (isNaN(avg) ? 0 : avg * Math.abs(qty)),
        ltp: isNaN(ltp) ? null : ltp,
        exchange: /bse/i.test(String(r.exchange || '')) || r.bseCode || /^\d{6}$/.test(cleanSymbol(r.symbol)) ? 'BSE' : 'NSE',
        date: r.date ? isoDate(r.date) : '',
        statementUnrealisedPnl: num(r.statementUnrealisedPnl),
        realizedPnl: num(r.realizedPnl),
        position: (/short|sell/i.test(String(r.position || '')) || qty < 0) ? 'short' : 'long',
        memberName: r.member ? String(r.member).trim() : '',
        folio: r.folio !== undefined && r.folio !== null ? String(r.folio).replace(/\.0+$/, '').trim() : ''
      };
      if (d.symbol && (/\s/.test(d.symbol) || d.symbol.length > 20)) { if (!d.name) d.name = cleanSecName(r.symbol); d.symbol = ''; }
      if (d.name) d.name = cleanSecName(d.name) || d.name;
      if (!d.symbol && d.name && /^[A-Z0-9&\-]{2,20}$/.test(d.name.trim())) d.symbol = d.name.trim();
      d.type = guessType(d);
      if (isNaN(val)) val = null;
      d.value = val;
      out.push(d);
    }
    return fixMf(out);
  }

  function tableAuto(rows) {
    var hi = findHeaderRow(rows);
    if (hi < 0) return { headerIdx: -1, mapping: {}, drafts: [] };
    var mapping = autoMapping(rows[hi]);
    return { headerIdx: hi, header: rows[hi], mapping: mapping, drafts: tableToDrafts(rows, hi, mapping) };
  }

  var STOP = { 'TOTAL': 1, 'QTY': 1, 'NSE': 1, 'BSE': 1, 'EQ': 1, 'INR': 1, 'RS': 1, 'AVG': 1, 'BUY': 1, 'SELL': 1, 'LTP': 1, 'CMP': 1, 'NAV': 1, 'DATE': 1, 'PAGE': 1, 'LONG': 1, 'SHORT': 1, 'SHARES': 1, 'UNITS': 1, 'PRICE': 1, 'VALUE': 1, 'NIL': 1 };

  // Heuristic parser for pasted text / PDF text lines.
  // Mehta Equities style "Holding Reports (Equity & Bond)": Scrip | Free Qty | Pledge Qty | AVG Price | Buy Value | CMP | Current Value | P&L | Net Change%
  function parseHoldingReport(text) {
    var lines = String(text).split(/\r?\n/), out = [], on = false, seen = {};
    lines.forEach(function (raw) {
      var line = raw.replace(/\u00a0/g, ' ').trim();
      if (!line) return;
      if (/free\s*qty/i.test(line) && /pledge\s*qty/i.test(line) && /(avg|cmp|current\s*value)/i.test(line)) { on = true; return; }
      if (!on) return;
      if (/^total\b/i.test(line) || /corporate action/i.test(line)) { on = false; return; }
      var nums = (line.match(/-?[\d,]*\.\d+|-?\d[\d,]*(?=\s|$)/g) || []).map(function (x) { return num(x); }).filter(function (n) { return !isNaN(n); });
      if (nums.length < 8) return;
      var t = nums.slice(-8), free = t[0], pledge = t[1], avg = t[2], buyVal = t[3], cmp = t[4], cur = t[5];
      var qty = free + pledge;
      var firstNum = line.search(/\s-?[\d,]*\.\d+\s/);
      var label = (firstNum > 0 ? line.slice(0, firstNum) : line).replace(/\s+/g, ' ').trim();
      if (!label || !/[A-Za-z]/.test(label) || qty <= 0) return;
      var isin = (line.match(ISIN_RE) || [])[1] || '';
      var key = (isin || label).toUpperCase(); if (seen[key]) return; seen[key] = 1;
      var name = cleanSecName ? cleanSecName(label) : label;
      var d = { symbol: '', name: name, isin: isin, qty: qty, avgPrice: avg || (buyVal && qty ? buyVal / qty : 0), invested: buyVal || avg * qty,
        ltp: cmp || null, value: cur || null, exchange: 'NSE', date: '', position: 'long', memberName: '', pledged: pledge || 0 };
      d.type = guessType(d);
      out.push(d);
    });
    return out;
  }

  // 2.14.3: broker "Client Holding Report" (Mehta Equities and similar back-office reports):
  //   Scrip Name | Buy Qty | Avg Price | Buy Value | CMP | Current Value | Profit & Loss | Net Change%
  // Only rows inside the table (after the header, before "Total") whose numbers check out (qty x CMP = current value)
  // become holdings. The letterhead (address, Board / Fax phone numbers), client name / code lines and totals never do.
  function looksLikeClientHoldingReport(text) {
    return /scrip\s*name/i.test(text) && /\b(buy|net|hold(ing)?|total)?\s*qty\b|\bquantity\b/i.test(text) && /\bcmp\b|current\s*value|market\s*value|closing\s*price/i.test(text);
  }
  function parseClientHoldingReport(text) {
    var lines = String(text || '').split(/\r?\n/), out = [], on = false, seen = {};
    var NUMT = /^-?\d[\d,]*(\.\d+)?$/;
    function ok(q, r, v) { return q > 0 && r >= 0 && v >= 0 && Math.abs(q * r - v) <= Math.max(1, 0.01 * v); }
    lines.forEach(function (raw) {
      var line = raw.replace(/\u00a0/g, ' ').replace(/[|\t]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!line) return;
      if (/scrip\s*name/i.test(line) && /qty|quantity/i.test(line) && /\bcmp\b|current\s*value|market\s*value|closing/i.test(line)) { on = true; return; }
      if (!on) return;
      if (/^(grand\s*)?total\b/i.test(line)) { on = false; return; }
      if (/client\s*(name|code)|branch\s*code|^page\b|run\s*date/i.test(line)) return;
      var toks = line.split(' '), end = toks.length, start = end;
      while (start > 0 && NUMT.test(toks[start - 1])) start--;
      if (end - start < 4) return;
      var hit = null;
      // a name that ends in a number ("NETWORK 18") can lend its last token to the numeric run: try a few starts
      for (var s0 = start; s0 <= Math.min(start + 2, end - 3) && !hit; s0++) {
        var n = toks.slice(s0).map(num), q = n[0];
        if (!(q > 0) || toks.slice(0, s0).join(' ').search(/[A-Za-z]/) < 0) continue;
        var cmpI = -1, avgI = -1, i;
        // CMP / current value: the last pair with qty x CMP = value (both > 0); avg / buy value: an earlier matching pair (may be 0 / 0)
        for (i = 1; i < n.length - 1; i++) if (n[i] > 0 && n[i + 1] > 0 && ok(q, n[i], n[i + 1])) cmpI = i;
        if (cmpI < 0) continue;
        for (i = 1; i < cmpI - 1; i++) if (ok(q, n[i], n[i + 1])) { avgI = i; break; }
        hit = { s0: s0, q: q, avg: avgI >= 0 ? n[avgI] : 0, inv: avgI >= 0 ? n[avgI + 1] : 0, cmp: n[cmpI], val: n[cmpI + 1] };
      }
      if (!hit) return;
      var label = toks.slice(0, hit.s0).join(' ').replace(/\s+-?\s*EQ\b.*$/i, '').trim();
      var isin = (label.match(ISIN_RE) || [])[1] || '';
      if (isin) label = label.replace(isin, ' ').replace(/\s+/g, ' ').trim();
      var name = cleanSecName(label) || label;
      var key = (isin || label).toUpperCase(); if (seen[key]) return; seen[key] = 1;
      var avg = hit.avg > 0 ? hit.avg : 0, inv = hit.inv > 0.5 ? hit.inv : (avg ? avg * hit.q : 0);
      if (avg && inv && Math.abs(avg * hit.q - inv) > Math.max(1, 0.01 * inv)) avg = +(inv / hit.q).toFixed(4);
      var d = { symbol: '', name: name, isin: isin, qty: hit.q, avgPrice: avg, invested: avg ? inv : 0, ltp: hit.cmp > 0 ? hit.cmp : null,
        value: hit.val, exchange: 'NSE', date: '', position: 'long', memberName: '', verified: true };
      d.type = guessType(d);
      out.push(d);
    });
    return out;
  }

  // 2.14.3: online check of an imported row. cands = [{symbol, yahoo, name}], prices = {yahoo: live price}.
  // With a statement price (ltp), the candidate whose live price is closest and within 25% wins (INDIAN RAILWAY at 82
  // is IRFC, not IRCTC at 447). Returns {pick, status}: 'ok' (price matches), 'name' (found, no price to compare),
  // 'price' (found by name but no candidate's price is near the statement's), 'none' (not listed online).
  function pickByPrice(cands, prices, ltp) {
    cands = (cands || []).filter(function (c) { return c && c.yahoo; });
    if (!cands.length) return { pick: null, status: 'none' };
    if (!(ltp > 0)) { var first = cands.filter(function (c) { return /\.NS$/.test(c.yahoo); })[0] || cands[0]; return { pick: first, status: 'name' }; }
    var best = null, bestGap = Infinity;
    cands.forEach(function (c, i) {
      var p = (prices || {})[c.yahoo]; if (!(p > 0)) return;
      var gap = Math.abs(p - ltp) / ltp + (/\.NS$/.test(c.yahoo) ? 0 : 0.001) + i * 0.0001;
      if (gap < bestGap) { bestGap = gap; best = c; }
    });
    // the same company's NSE line wins over its BSE line when their prices are close
    if (best && /\.BO$/.test(best.yahoo)) {
      var ns = cands.filter(function (c) { return c.symbol === best.symbol && /\.NS$/.test(c.yahoo) && prices[c.yahoo] > 0; })[0];
      if (ns && Math.abs(prices[ns.yahoo] - ltp) / ltp <= bestGap + 0.03) { best = ns; bestGap = Math.abs(prices[ns.yahoo] - ltp) / ltp; }
    }
    if (best && bestGap <= 0.25) return { pick: best, status: 'ok', gap: bestGap };
    return { pick: null, status: 'price' };
  }

  // 2.14.1: DP / depository "Holding Statement" PDFs (CDSL / NSDL, any DP or broker). Only rows anchored by a valid
  // ISIN (2 letters + 9 alphanumerics + Luhn check digit) followed by Quantity, Rate and Value (qty x rate = value)
  // become holdings. Address, contact, header (Type / Category / Branch...), Total / Grand Total, notes and page
  // footers are never holdings. Pledge / lock-in / earmarked balances are still owned: they are added to the same
  // ISIN's quantity (pledged qty kept in d.pledged, note "includes pledged") instead of making duplicate rows.
  var ISIN_ANY_RE = /\b([A-Z]{2}[A-Z0-9]{9}\d)\b/g;
  function isinCheck(s) {
    s = String(s || '').toUpperCase();
    if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s)) return false;
    var digits = s.replace(/[A-Z]/g, function (c) { return String(c.charCodeAt(0) - 55); }), sum = 0;
    for (var i = digits.length - 1, k = 0; i >= 0; i--, k++) { var d = +digits.charAt(i); if (k % 2 === 1) { d *= 2; if (d > 9) d -= 9; } sum += d; }
    return sum % 10 === 0;
  }
  function looksLikeHoldingStatement(text) {
    var t = String(text || '');
    if (/consolidated\s+account\s+statement|\bfolio\s*(no|number)?\b/i.test(t)) return false;
    return /holding\s*statement|statement\s*of\s*holdings?|holdings?\s*as\s*(on|of)|free\s*bal(ance)?|pledge[d]?\s*bal(ance)?|beneficiary|\bbo\s*id\b|\bdp\s*id\b|demat\s*holding/i.test(t);
  }
  function parseDematStatement(text) {
    var lines = String(text || '').split(/\r?\n/), out = [], byIsin = {}, section = 'free';
    var NUM_TOKEN = /^-?\d[\d,]*(\.\d+)?$/;
    lines.forEach(function (raw) {
      var line = raw.replace(/\u00a0/g, ' ').replace(/[|\t]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!line) return;
      var isin = '', mm, re = new RegExp(ISIN_ANY_RE.source, 'g');
      while ((mm = re.exec(line))) { if (isinCheck(mm[1])) { isin = mm[1]; break; } }
      if (!isin) {
        // section headings: "Holding Description  Pledge Balance", "Free Balance", "Lock-in Balance"...
        if (/^(total|grand\s*total|sub\s*total)\b/i.test(line)) return;
        // a column header naming several balances ("Free Bal  Pledge Bal  Lock-in") is not a section heading
        if (/\bfree\b/i.test(line) && /\bpledge/i.test(line)) return;
        if (/\bpledge[de]?\b|\bpledgee\b/i.test(line) && line.length < 80) section = 'pledged';
        else if (/\b(lock\s*-?\s*in|locked)\b/i.test(line) && line.length < 80) section = 'locked';
        else if (/\bearmark(ed)?\b/i.test(line) && line.length < 80) section = 'earmarked';
        else if (/\bfree\s*bal(ance)?\b|\bfree\b\s*$/i.test(line) && line.length < 80) section = 'free';
        return;
      }
      var at = line.indexOf(isin), before = line.slice(0, at).trim(), after = line.slice(at + isin.length).trim();
      var toks = after.split(' ');
      // the rightmost run "qty rate value" with qty x rate = value (1% / Re 1 tolerance)
      var hit = -1;
      for (var i = toks.length - 3; i >= 0; i--) {
        if (!NUM_TOKEN.test(toks[i]) || !NUM_TOKEN.test(toks[i + 1]) || !NUM_TOKEN.test(toks[i + 2])) continue;
        var q = num(toks[i]), r = num(toks[i + 1]), v = num(toks[i + 2]);
        if (q > 0 && r >= 0 && v >= 0 && Math.abs(q * r - v) <= Math.max(1, 0.01 * v)) { hit = i; break; }
      }
      if (hit < 0) return;
      var qty = num(toks[hit]), rate = num(toks[hit + 1]), value = num(toks[hit + 2]);
      var nameToks = toks.slice(0, hit);
      // a settlement id between the name and the quantity (long pure number) is not part of the name
      while (nameToks.length && /^\d{7,}$/.test(nameToks[nameToks.length - 1])) nameToks.pop();
      var name = nameToks.join(' ').replace(/^[\s|:\-]+|[\s|:]+$/g, '').trim();
      if (!/[A-Za-z]/.test(name)) name = before.replace(/^\d+\s*[.)]?\s*/, '').replace(/[|:]+/g, ' ').trim();
      if (!/[A-Za-z]/.test(name)) name = '';
      var d = byIsin[isin];
      if (d) {
        d.qty = +(d.qty + qty).toFixed(6);
        d.value = +((d.value || 0) + value).toFixed(2);
        if (section !== 'free') { d[section === 'pledged' ? 'pledged' : section] = +((d[section === 'pledged' ? 'pledged' : section] || 0) + qty).toFixed(6); }
        if (!d.name && name) d.name = cleanSecName(name) || name;
        if (!(d.ltp > 0) && rate > 0) d.ltp = rate;
        if (d.ltp > 0 && Math.abs(d.ltp * d.qty - d.value) > Math.max(1, 0.01 * d.value) && d.qty > 0) d.ltp = +(d.value / d.qty).toFixed(4);
      } else {
        d = { symbol: isin, name: name ? (cleanSecName(name) || name) : '', isin: isin, qty: qty, avgPrice: 0, invested: 0,
          ltp: rate > 0 ? rate : null, value: value, exchange: 'NSE', date: '', position: 'long', memberName: '', pledged: 0, verified: true };
        if (section === 'pledged') d.pledged = qty; else if (section !== 'free') d[section] = qty;
        // ETFs / BeES (INF ISIN) are exchange-listed shares; other INF holdings are fund units
        d.type = guessType(d);
        if (d.type === 'mf') d.symbol = '';
        byIsin[isin] = d; out.push(d);
      }
    });
    out.forEach(function (d) {
      var parts = [];
      if (d.pledged) parts.push('pledged'); if (d.locked) parts.push('lock-in'); if (d.earmarked) parts.push('earmarked');
      if (parts.length) d.notes = 'includes ' + parts.join(', ') + (d.pledged ? ' (' + d.pledged + ')' : '');
    });
    return out;
  }

  var LETTERHEAD = /\+91|\b(board|fax|tel|telephone|phone|mobile|mob|e-?mail|website|web\s*site|cin|gstin|address|pin\s*code|pincode)\b\s*(no\.?)?\s*[:.\-]|\bwww\.|\b[\w.]+@[\w-]+\.[a-z]{2,}\b|\b(road|marg|nagar|floor|tower|building|lane|chowk|naka|society|apartment|near|opp)\b.*\b(mumbai|delhi|kolkata|chennai|ahmedabad|surat|bengaluru|bangalore|pune|hyderabad|jaipur|pin)\b/i;
  function parsePlainText(text) {
    var hr = parseHoldingReport(text);
    if (hr.length) return hr;
    // 2.14.3: broker client holding reports (Scrip Name | Buy Qty | Avg Price | ... | CMP | Current Value)
    if (looksLikeClientHoldingReport(text)) { var cr = parseClientHoldingReport(text), mc0 = MFC(); if (cr.length) { if (mc0) mc0.fixDrafts(cr, MF_MAP); return cr; } }
    // 2.14.1: DP holding statements: only valid-ISIN security rows (never address / header / total / footer lines)
    if (looksLikeHoldingStatement(text)) {
      var ds = parseDematStatement(text), mcd = MFC();
      if (ds.length) { if (mcd) mcd.fixDrafts(ds, MF_MAP); return ds; }
    }
    var lines = String(text).split(/\r?\n/);
    // If it looks like a delimited table with a header, use the table parser first.
    var delim = detectDelimiter(text);
    if (delim) {
      var t = tableAuto(parseCSV(text, delim));
      if (t.drafts.length) return t.drafts;
    }
    var out = [], curFolio = '';
    lines.forEach(function (raw) {
      var line = raw.replace(/\u00a0/g, ' ').trim();
      if (!line || line.length > 300) return;
      // 2.10.0: CAS / RTA statements print 'Folio No: 1234567/89' above (or inside) each scheme's lines
      var fm = line.match(/\bfolio\s*(?:no\.?|number|#)?\s*[:\-]?\s*([0-9][0-9A-Z]*(?:\s*\/\s*[0-9A-Z]+)?)/i);
      if (fm) { curFolio = fm[1].replace(/\s+/g, ''); line = line.replace(fm[0], ' ').replace(/\b(PAN|KYC)\b.*$/i, '').trim(); if (!/[A-Za-z]{3}/.test(line) || !/\d/.test(line)) return; }
      if (/^(total|grand total|statement|page \d|summary)/i.test(line)) return;
      // 2.14.3: letterhead / address / contact lines are never holdings (the broker's office address, "Board: +91 ..." phone numbers)
      if (LETTERHEAD.test(line)) return;
      var short = /\b(short|sell|sold short)\b/i.test(line);
      var exch = /\bBSE\b/.test(line) ? 'BSE' : 'NSE';
      var isin = (line.match(ISIN_RE) || [])[1] || '';
      var work = line.replace(ISIN_RE, ' ');
      // dates out of the way
      var dateM = work.match(/\b(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\s\-](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-,]+\d{2,4})\b/i);
      if (dateM) work = work.replace(dateM[0], ' ');
      // explicit "qty 10" / "avg 1500" / "@ 1500"
      var qtyKw = work.match(/\b(?:qty|quantity|shares|units)\s*[:=]?\s*([\d,]+(?:\.\d+)?)/i);
      var avgKw = work.match(/(?:@|\bavg(?:\.|\s*price|\s*cost)?|\bat|\bbuy\s*price|\bprice)\s*[:=]?\s*(?:rs\.?|₹|inr)?\s*([\d,]+(?:\.\d+)?)/i);
      var numsRaw = work.replace(/(?:rs\.?|₹|inr)\s*/gi, ' ').match(/(?:^|[\s,:@x×(])(-?[\d,]*\.?\d+)(?=$|[\s,)%])/g) || [];
      var nums = numsRaw.map(function (s) { return num(s.replace(/^[\s,:@x×(]/, '')); }).filter(function (n) { return !isNaN(n); });
      // label: the text before the first number
      var labelPart = work.split(/(?:\s|^)(?:qty|quantity|@|-?[\d,]*\.?\d+(?:\s|$))/i)[0] || '';
      labelPart = labelPart.replace(/\b(buy|sell|short|long|nse|bse|eq|equity|shares?|of)\b/gi, ' ').replace(/[,:;|]+/g, ' ').replace(/\s+/g, ' ').trim();
      var bseCode = '';
      if (!labelPart && nums.length >= 2 && /^\d{6}$/.test(String(nums[0]))) { bseCode = String(nums.shift()); labelPart = bseCode; }
      if (!labelPart && !isin) return;
      if (labelPart && STOP[labelPart.toUpperCase()]) return;
      if (labelPart && !bseCode && !/[A-Za-z]/.test(labelPart)) return;
      var qty = qtyKw ? num(qtyKw[1]) : NaN, avg = avgKw ? num(avgKw[1]) : NaN;
      var rest = nums.slice();
      if (!isNaN(qty)) { var qi = rest.indexOf(qty); if (qi >= 0) rest.splice(qi, 1); }
      if (!isNaN(avg)) { var ai = rest.indexOf(avg); if (ai >= 0) rest.splice(ai, 1); }
      var ltp = null, value = null;
      if (isNaN(qty) && rest.length) qty = rest.shift();
      if (isNaN(avg) && rest.length) {
        // pattern: qty price value  -> check product; CAS style: qty value -> price unknown
        if (rest.length >= 2 && Math.abs(qty * rest[0] - rest[1]) <= Math.max(1, 0.02 * rest[1])) { avg = rest[0]; value = rest[1]; }
        else if (rest.length === 1 && isin && rest[0] > qty * 1.0 && rest[0] > 1000 && !avgKw) { value = rest[0]; }
        else avg = rest[0];
      }
      if (isNaN(qty) || qty <= 0) return;
      var sym = '', name = '';
      if (bseCode) sym = bseCode;
      else if (/^[A-Z0-9&\-]{2,20}(\.(NS|BO))?$/.test(labelPart)) sym = cleanSymbol(labelPart);
      else if (/^[A-Z0-9&\-]{2,20}\s/.test(labelPart) && labelPart.split(' ').length <= 2 && labelPart === labelPart.toUpperCase() && !isin) sym = cleanSymbol(labelPart.split(' ')[0]);
      else name = labelPart;
      if (/^\d{6}$/.test(sym)) exch = 'BSE';
      var d = {
        symbol: sym, name: name, isin: isin, qty: qty, avgPrice: isNaN(avg) ? 0 : avg,
        invested: isNaN(avg) ? 0 : avg * qty, ltp: ltp, value: value, exchange: exch,
        date: dateM ? isoDate(dateM[0]) : '', position: short ? 'short' : 'long', memberName: ''
      };
      d.type = guessType(d);
      var mc = MFC(); if (mc) mc.fixDraft(d, MF_MAP);
      if (d.type === 'mf' && curFolio) d.folio = curFolio;
      out.push(d);
    });
    return out;
  }

  // Group pdf.js text items into lines (items: {str, transform:[a,b,c,d,x,y]})
  function pdfItemsToLines(items) {
    var rows = [];
    items.forEach(function (it) {
      if (!it.str || !it.str.trim()) return;
      var t = it.transform, x = t[4], y = t[5];
      // rotated pages (text drawn sideways, e.g. Mehta Equities landscape reports): swap axes
      if (Math.abs(t[0]) < 0.01 && Math.abs(t[1]) > 0.01) {
        if (t[1] > 0) { x = t[5]; y = -t[4]; } else { x = -t[5]; y = t[4]; }
      }
      var r = null;
      for (var i = 0; i < rows.length; i++) if (Math.abs(rows[i].y - y) < 3) { r = rows[i]; break; }
      if (!r) { r = { y: y, parts: [] }; rows.push(r); }
      r.parts.push({ x: x, s: it.str });
    });
    rows.sort(function (a, b) { return b.y - a.y; });
    return rows.map(function (r) {
      r.parts.sort(function (a, b) { return a.x - b.x; });
      return r.parts.map(function (p) { return p.s.trim(); }).join('  ');
    });
  }

  // ---------- misc ----------
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  var STATE_VERSION = 3;
  // Suggested persons (seeded only when there are no persons yet; fully editable / removable)
  var SEED_PERSONS = [
    ['p_rajiv', 'Rajiv Dugar', 'Individual', 'Self', '#3d6bff'],
    ['p_rajiv_huf', 'Rajiv Dugar HUF', 'HUF', '', '#f39c12'],
    ['p_priya', 'Priya', 'Individual', '', '#00b894'],
    ['p_rhythm', 'Rhythm', 'Individual', '', '#a685ff']
  ];
  function seedPersons() { return SEED_PERSONS.map(function (x) { return { id: x[0], name: x[1], entity: x[2], relation: x[3], color: x[4], profile: {}, suggested: true }; }); }
  function emptyState() {
    return {
      version: STATE_VERSION,
      persons: seedPersons(),
      members: [{ id: 'self', name: 'Rajiv Dugar · Main', relation: 'Self', color: '#4f7cff', personId: 'p_rajiv', kind: 'demat', broker: '' }],
      holdings: [],
      settings: { theme: 'auto', autoRefresh: true, sort: 'value', sortDir: 'desc', liveExchange: true, dataStyle: 'heat' }
    };
  }

  function validateBackup(obj) {
    if (!obj || typeof obj !== 'object') return 'Not a JSON object';
    var s = obj.state || obj;
    if (!Array.isArray(s.members) || !Array.isArray(s.holdings)) return 'Missing members/holdings';
    return null;
  }

  // ---------- brokers / sources ----------
  // [label, regex on file name or statement text, folder kind]
  var BROKERS = [
    ['Angel One', /angel\s*one|angelone|angel\s*broking|\bangel\b/i, 'demat'],
    ['Zerodha', /zerodha|\bkite\b|\bconsole\b/i, 'demat'],
    ['Groww', /groww/i, 'demat'],
    ['Upstox', /upstox|rksv/i, 'demat'],
    ['ICICI Direct', /icici\s*(direct|securities|sec|bank)|icicidirect/i, 'demat'],
    ['HDFC Securities', /hdfc\s*sec(urities)?|hdfcsec/i, 'demat'],
    ['Kotak Securities', /kotak\s*(sec(urities)?|neo|bank|mahindra)/i, 'demat'],
    ['Mehta Equities', /mehta\s*equit|mehtagroup|mehta\s*group/i, 'demat'],
    ['Motilal Oswal', /motilal/i, 'demat'],
    ['Sharekhan', /sharekhan/i, 'demat'],
    ['5paisa', /5\s*paisa/i, 'demat'],
    ['Dhan', /\bdhan\b/i, 'demat'],
    ['Paytm Money', /paytm\s*money/i, 'demat'],
    ['IIFL', /\biifl\b/i, 'demat'],
    ['Fyers', /fyers/i, 'demat'],
    ['Alice Blue', /alice\s*blue/i, 'demat'],
    ['Axis Direct', /axis\s*direct|axis\s*sec/i, 'demat'],
    ['SBI Securities', /sbi\s*(cap|sec)/i, 'demat'],
    ['Nuvama', /nuvama|edelweiss/i, 'demat'],
    ['IFA Planet', /ifa\s*planet|ifaplanet/i, 'mf'],
    ['CAMS', /\bcams\b|computer age management/i, 'mf'],
    ['KFintech', /kfin|karvy/i, 'mf'],
    ['CDSL CAS', /\bcdsl\b/i, 'demat'],
    ['NSDL CAS', /\bnsdl\b/i, 'demat'],
    ['MF Central', /mf\s*central|mfcentral/i, 'mf'],
    ['Coin (Zerodha)', /\bcoin\b/i, 'mf']
  ];
  // brokers / banks the user adds themselves (Settings > Brokers & banks): [{name, kind}]
  var CUSTOM = [];
  function setCustomBrokers(list) { CUSTOM = (list || []).filter(function (b) { return b && b.name; }); }
  function customRe(n) { return new RegExp(String(n).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*'), 'i'); }
  function brokerLabels() { return BROKERS.map(function (b) { return b[0]; }).concat(CUSTOM.map(function (c) { return c.name; })).filter(function (v, i, a) { return a.indexOf(v) === i; }); }
  function brokerKind(label) { var b = BROKERS.filter(function (x) { return x[0] === label; })[0]; if (b) return b[2]; var c = CUSTOM.filter(function (x) { return x.name === label; })[0]; return c ? (c.kind || 'demat') : ''; }
  // Which broker / RTA a statement comes from: file name first, then the first part of its text
  function detectSource(fileName, text) {
    var fn = String(fileName || '').replace(/[_\-.]+/g, ' ');
    var i;
    for (i = 0; i < BROKERS.length; i++) if (BROKERS[i][1].test(fn)) return BROKERS[i][0];
    for (i = 0; i < CUSTOM.length; i++) if (customRe(CUSTOM[i].name).test(fn)) return CUSTOM[i].name;
    var t = String(text || '').slice(0, 6000);
    for (i = 0; i < CUSTOM.length; i++) if (customRe(CUSTOM[i].name).test(t)) return CUSTOM[i].name;
    if (/consolidated account statement/i.test(t)) {
      if (/\bcdsl\b/i.test(t)) return 'CDSL CAS';
      if (/\bnsdl\b/i.test(t)) return 'NSDL CAS';
      if (/kfin|karvy/i.test(t)) return 'KFintech';
      if (/\bcams\b/i.test(t)) return 'CAMS';
    }
    // 2.14.1: the statement's own letterhead (text above the first ISIN row) wins over security names in the table
    // ("ICICI BANK-EQ" held in a Mehta Equities DP statement is not an ICICI Direct statement)
    var firstIsin = t.search(/\b[A-Z]{2}[A-Z0-9]{9}\d\b/), head = firstIsin > 0 ? t.slice(0, firstIsin) : '';
    if (head) for (i = 0; i < BROKERS.length; i++) if (BROKERS[i][0] !== 'Coin (Zerodha)' && BROKERS[i][1].test(head)) return BROKERS[i][0];
    for (i = 0; i < BROKERS.length; i++) if (BROKERS[i][0] !== 'Coin (Zerodha)' && BROKERS[i][1].test(t)) return BROKERS[i][0];
    return '';
  }
  function normKey(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  var FOLDER_WORDS = /\b(angel\s*one|angelone|angel|zerodha|kite|groww|upstox|icici(\s*direct)?|hdfc(\s*sec(urities)?)?|kotak(\s*sec(urities)?)?|motilal(\s*oswal)?|sharekhan|5\s*paisa|dhan|paytm(\s*money)?|iifl|fyers|alice\s*blue|axis(\s*direct)?|sbi(\s*sec)?|nuvama|edelweiss|mehta(\s*equities)?|ifa\s*planet|cams|kfin(tech)?|karvy|cdsl|nsdl|cas|mutual\s*funds?|mf|fds?|fixed\s*deposits?|demat|account|a\/c|portfolio|stocks?|shares?|equity|ppf|epf|nps|gold|bonds?|trading|holdings?)\b/gi;
  // "Rajiv Dugar - Angel One" -> "Rajiv Dugar"; returns '' when nothing personal is left
  function personNameGuess(folderName) {
    var s = String(folderName || '').replace(FOLDER_WORDS, ' ').replace(/[-_|·:()\[\]\/,]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s.length >= 2 ? s : '';
  }
  // Persons are grouped by the EXACT holder name (case/spacing ignored). "Rajiv Dugar HUF" is its own entity,
  // never merged into "Rajiv Dugar": only broker/account words are removed from folder names, never HUF/entity words.
  var ENTITIES = ['Individual', 'HUF', 'Minor', 'Joint', 'Trust', 'Company', 'Other'];
  function entityGuess(name) { return /\bHUF\b/i.test(String(name || '')) ? 'HUF' : 'Individual'; }
  function personKey(name) { return normKey(name); }
  function folderKindGuess(name) {
    var n = String(name || '');
    if (/\b(mf|mutual|cams|kfin|karvy|coin)\b/i.test(n)) return 'mf';
    if (/\b(fd|fds|fixed)\b/i.test(n)) return 'fd';
    if (/\b(ppf|epf|nps|gold|bond|property|real)\b/i.test(n)) return 'other';
    return 'demat';
  }
  function folderBrokerGuess(name) {
    for (var i = 0; i < BROKERS.length; i++) if (BROKERS[i][1].test(String(name || ''))) return BROKERS[i][0];
    return '';
  }

  // 2.7.1: canonical broker label so "Kotak", "Kotak Securities" and "kotak sec" count as the same source tag
  var BROKER_SHORT = [[/^kotak\b/i, 'Kotak Securities'], [/^icici\b/i, 'ICICI Direct'], [/^mehta\b/i, 'Mehta Equities'], [/^angel\b/i, 'Angel One'], [/^(zerodha|kite)\b/i, 'Zerodha'], [/^ifa\b/i, 'IFA Planet'], [/^hdfc\b/i, 'HDFC Securities'], [/^(bank\s*\/\s*fd|bank|banks|fd|fds|fixed\s*deposits?)$/i, 'Bank/FD']];
  function brokerCanon(label) {
    var s = String(label || '').trim().replace(/\s+/g, ' '), i;
    if (!s) return '';
    for (i = 0; i < BROKERS.length; i++) if (BROKERS[i][0].toLowerCase() === s.toLowerCase()) return BROKERS[i][0];
    for (i = 0; i < CUSTOM.length; i++) if (CUSTOM[i].name.toLowerCase() === s.toLowerCase()) return CUSTOM[i].name;
    for (i = 0; i < BROKER_SHORT.length; i++) if (BROKER_SHORT[i][0].test(s)) return BROKER_SHORT[i][1];
    for (i = 0; i < BROKERS.length; i++) if (BROKERS[i][1].test(s)) return BROKERS[i][0];
    return s;
  }
  function sameSource(a, b) { a = brokerCanon(a); b = brokerCanon(b); return !!a && !!b && normKey(a) === normKey(b); }

  // ---------- 2.11.0: demat account ids (DP ID + Client ID) and the MF broker / platform ----------
  // NSDL: DP ID "IN" + 6 digits, Client ID 8 digits (BO = IN300214 10234567). CDSL: 16-digit BO ID = DP ID (8) + Client ID (8).
  function digitsOnly(v) { return String(v || '').replace(/\D/g, ''); }
  function parseDemat(v) {
    var s = String(v || '').toUpperCase().replace(/\b(DP\s*ID|CLIENT\s*ID|BO\s*ID|BOID|DEMAT(\s*A\/?C)?)\b/g, ' ').replace(/[:]/g, ' ').trim();
    if (!s) return null;
    var n = s.match(/IN\s*[-\/]?\s*(\d{6})\s*[-\/,]?\s*(\d{8})(?!\d)/);
    if (n) return { depository: 'NSDL', dpId: 'IN' + n[1], clientId: n[2], boId: 'IN' + n[1] + n[2], valid: true };
    var nd = s.match(/^IN\s*(\d{6})$/); if (nd) return { depository: 'NSDL', dpId: 'IN' + nd[1], clientId: '', boId: '', valid: false };
    var d = digitsOnly(s);
    if (d.length === 16 && !/[A-Z]/.test(s)) return { depository: 'CDSL', dpId: d.slice(0, 8), clientId: d.slice(8), boId: d, valid: true };
    var two = s.match(/^(\d{8})\s*[-\/,\s]\s*(\d{8})$/); if (two) return { depository: 'CDSL', dpId: two[1], clientId: two[2], boId: two[1] + two[2], valid: true };
    return null;
  }
  // DP ID field + Client ID field as typed (either may hold the whole BO ID). Loose: returns a warning, never blocks.
  function dematFields(dpIn, clIn) {
    var dp = String(dpIn || '').toUpperCase().replace(/\s+/g, ''), cl = String(clIn || '').replace(/\s+/g, '');
    var whole = parseDemat(dp) || (!dp ? parseDemat(cl) : null);
    if (whole && whole.valid && (!cl || cl === whole.clientId || digitsOnly(cl) === whole.boId || cl.toUpperCase() === whole.boId)) return { depository: whole.depository, dpId: whole.dpId, clientId: whole.clientId, boId: whole.boId, valid: true, warn: '' };
    var out = { depository: '', dpId: dp, clientId: cl, boId: '', valid: false, warn: '' };
    if (/^IN\d{6}$/.test(dp)) out.depository = 'NSDL'; else if (/^\d{8}$/.test(dp)) out.depository = 'CDSL';
    if (dp && !out.depository) out.warn = 'DP ID is usually IN + 6 digits (NSDL) or 8 digits (CDSL)';
    else if (cl && !/^\d{8}$/.test(cl)) out.warn = 'Client ID is usually 8 digits';
    else if (dp && !cl) out.warn = 'Client ID missing';
    if (out.depository && /^\d{8}$/.test(cl)) { out.boId = dp + cl; out.valid = true; }
    return out;
  }
  function fmtDemat(o) { if (!o || !o.dpId) return ''; return o.dpId + (o.clientId ? ' ' + o.clientId : ''); }
  // All demat accounts printed in a statement / CAS text: [{ dpName, depository, dpId, clientId, boId }]
  function dematFromText(text) {
    var t = String(text || '').slice(0, 60000), out = [], seen = {}, m;
    function add(o, at) {
      if (!o || !o.valid || seen[o.boId]) return; seen[o.boId] = 1;
      var before = t.slice(Math.max(0, at - 260), at), dn = before.match(/DP\s*Name\s*[:\-]?\s*[A-Za-z][A-Za-z0-9&.,()' \-]{2,70}?(?=\s{2,}|\n|DP\s*ID|$)/gi);
      if (dn) o.dpName = dn[dn.length - 1].replace(/^DP\s*Name\s*[:\-]?\s*/i, '').trim();
      out.push(o);
    }
    var pair = /DP\s*[-.]?\s*ID\s*[:\-]?\s*(IN\s?\d{6}|\d{8})(?!\d)[\s,;|]*(?:and\s*)?(?:Client\s*[-.]?\s*ID|Cl\.?\s*ID)\s*[:\-]?\s*(\d{8})(?!\d)/gi;
    while ((m = pair.exec(t))) add(parseDemat(m[1].replace(/\s/g, '') + ' ' + m[2]), m.index);
    var one = /(?:BO\s*ID|BOID|Beneficiary\s*(?:ID|A\/?c(?:count)?)|Demat\s*(?:A\/?c|Account)(?:\s*No\.?)?|DP\s*ID\s*(?:&|and|\/|-)\s*Client\s*ID)\s*[:\-]?\s*(IN\s?\d{6}\s?[-\/]?\s?\d{8}|\d{16})(?!\d)/gi;
    while ((m = one.exec(t))) add(parseDemat(m[1]), m.index);
    var bare = /\b(IN\d{6})\s?(\d{8})\b/g;
    while ((m = bare.exec(t))) add(parseDemat(m[1] + m[2]), m.index);
    return out;
  }
  // meta from sheetMeta / textMeta: split the BO / DP ids into dpId, dpClientId, depository (boid kept, for matching folders)
  function dematMeta(m, text) {
    var list = text ? dematFromText(text) : [];
    var o = list[0] || null;
    if (!o && m.boid) {
      o = parseDemat(m.boid);
      if (o && !o.valid && o.dpId && /^\d{8}$/.test(String(m.clientId || ''))) o = parseDemat(o.dpId + ' ' + m.clientId);
      if (!o && /^\d{8}$/.test(digitsOnly(m.boid)) && /^\d{8}$/.test(String(m.clientId || ''))) o = parseDemat(digitsOnly(m.boid) + ' ' + m.clientId);
    }
    if (o && o.valid) { m.dpId = o.dpId; m.dpClientId = o.clientId; m.depository = o.depository; m.boid = o.boId; if (o.dpName) m.dpName = o.dpName; if (m.clientId === o.clientId) delete m.clientId; }
    if (list.length > 1) m.demats = list;
    return m;
  }
  // folders saved before 2.11.0 may only have m.boid (read from a statement): fill the split fields (idempotent)
  function migrateDemat(st) {
    var n = 0;
    (st.members || []).forEach(function (m) {
      if (m.dpId || !m.boid) return;
      var o = parseDemat(m.boid); if (o && o.valid) { m.dpId = o.dpId; m.dpClientId = o.clientId; m.depository = o.depository; n++; }
    });
    return n;
  }
  // ---------- 2.14.2: account details printed on a holding statement ----------
  // Holder name, BO ID, address (multi-line), phone, email, PAN, holder type, joint holders, nominee, branch, as-on date,
  // plus the DP / broker name from the letterhead. The letterhead's own PAN / phone / email are never the holder's.
  var ACC_LABELS = [
    ['holder', /^(client name|name of (the )?(account |first )?holder|account holder( name)?|holder name|first holder( name)?|sole( \/ first)? holder( name)?|investor name|customer name|account name|beneficiary name|name)$/],
    ['boid', /^(client bo id|bo id|boid|beneficiary (id|a \/ ?c( no)?|account( no)?)|demat (a \/ ?c|account)( no| number)?|dp id client id|dp id (and|&) client id|dp id \/ client id)$/],
    ['dpId', /^dp id$/], ['clientIdAny', /^client id$/],
    ['asOn', /^(holding(s)? as on|as on|as on date|statement date|holding(s)? as of|report date)$/],
    ['address', /^(address|correspondence address|address of (the )?first holder|permanent address|holder address|registered address)$/],
    ['holderType', /^(type|client type|holder type|bo type|beneficiary type|investor type|account type)$/],
    ['subType', /^(sub type|bo sub type|client sub type)$/],
    ['accountStatus', /^(client status|account status|bo status)$/],
    ['ucc', /^(ld code|ucc|ucc code|client code|trading code|unique client code|trading account( no)?)$/],
    ['category', /^(category|bo category|client category)$/],
    ['secondHolder', /^(second holder( name)?|2nd holder( name)?|joint holder 1|joint holder( name)?)$/],
    ['thirdHolder', /^(third holder( name)?|3rd holder( name)?|joint holder 2)$/],
    ['branch', /^(branch|branch name|branch code)$/],
    ['phone', /^(tel|tel no|telephone|telephone no|phone|phone no|mobile|mobile no|mobile number|contact no|contact number)$/],
    ['email', /^(email|e mail|email id|e mail id)$/],
    ['pan', /^(pan|pan no|pan number|first holder pan|pan of (the )?first holder|holder pan)$/],
    ['nominee', /^(nominee register(ed)? status|nominee registered|nominee status|nomination( status)?|nominee( name)?)$/],
    ['dpName', /^(dp name|depository participant|participant name|dp \/ broker|broker name|dp)$/],
    ['ignore', /^(family|ld|run date|run time|page no)$/]
  ];
  function accLabelNorm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9\/&]+/g, ' ').replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ').trim(); }
  function accLabel(cell) {
    var n = accLabelNorm(cell); if (!n || n.length > 40) return '';
    for (var i = 0; i < ACC_LABELS.length; i++) if (ACC_LABELS[i][1].test(n)) return ACC_LABELS[i][0];
    return '';
  }
  function titleWords(s) {
    return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|[\s\/(\-.&])([a-z])/g, function (a, b, c) { return b + c.toUpperCase(); })
      .replace(/\b(Huf|Llp|Pan|Bo|Dp|Nsdl|Cdsl|Nri|Ucc)\b/g, function (w) { return w.toUpperCase(); });
  }
  var ACC_EMAIL = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/;
  var ACC_PHONE = /(\+?\d[\d \-]{6,}\d)/;
  function accountDetails(text) {
    var lines = String(text || '').slice(0, 12000).split(/\r?\n/).map(function (l) { return l.replace(/\s+$/, ''); });
    var out = {}, start = -1, i;
    function cellsOf(l) { return l.split(/\t|\s{2,}/).map(function (c) { return c.trim(); }).filter(Boolean); }
    function inline(c) {
      var tel = c.match(/^(tel(?:ephone)?|phone|mobile|contact)\s*(?:no\.?|number)?\s*[:.\-]?\s*(\+?\d[\d \-]{6,}\d)$/i);
      if (tel) return ['phone', tel[2]];
      var mm = c.match(/^([A-Za-z][A-Za-z .\/&\-]{1,40}?)\s*(?::|\.(?=\s)|\s-\s)\s*(.+)$/);
      if (mm) { var lb = accLabel(mm[1]); if (lb) return [lb, mm[2].trim()]; }
      return null;
    }
    for (i = 0; i < Math.min(lines.length, 60); i++) {
      var c0 = cellsOf(lines[i])[0] || '', lb0 = accLabel(c0) || (inline(c0) || [])[0];
      if (lb0 === 'holder' || lb0 === 'boid') { start = i; break; }
      if (/\b[A-Z]{2}[A-Z0-9]{9}\d\b/.test(lines[i]) && i > 3) break;
    }
    if (start < 0) return out;
    // letterhead above the account block: the DP / broker's own name, PAN, phone and e-mail
    var head = lines.slice(0, start).join('\n'), not = {};
    (head.match(/\b[A-Z]{5}\d{4}[A-Z]\b/g) || []).forEach(function (p) { not[p] = 1; });
    (head.match(new RegExp(ACC_EMAIL.source, 'g')) || []).forEach(function (e) { not[e.toLowerCase()] = 1; });
    (head.match(/\d[\d \-]{6,}\d/g) || []).forEach(function (p) { not[p.replace(/\D/g, '')] = 1; });
    for (i = 0; i < start && i < 12; i++) {
      var hl = lines[i].trim();
      if (hl && !/\d{3,}|@|www\.|https?:/i.test(hl) && hl.length < 80 && /\b(limited|ltd|llp|securities|broking|brokers|capital|equities|stock|shares|finance|financial|investments?|wealth|depository|bank)\b/i.test(hl)) { out.dpName = titleWords(hl.replace(/[,.]+$/, '')).replace(/\bPvt\b/, 'Pvt'); out.dpFromLetterhead = true; break; }
    }
    var addr = [], addrOpen = false, end = Math.min(lines.length, start + 40);
    function set(k, v) {
      v = String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim().replace(/^[:\-]\s*/, '');
      if (k === 'ignore' || k === 'address') return;
      if (k === 'secondHolder' || k === 'thirdHolder') { if (!(k in out)) out[k] = /^[A-Za-z]/.test(v) ? titleWords(v) : ''; return; }
      if (!v) return;
      if (k === 'holder') { if (!out.holder && /^[A-Za-z][A-Za-z .&'()\-]{1,60}$/.test(v)) out.holder = v; return; }
      if (k === 'boid' || k === 'dpId') { var o = parseDemat(v); if (o && o.valid) { if (!out.boid) out.boid = o.boId; } else if (k === 'dpId' && /^(IN\d{6}|\d{8})$/i.test(v.replace(/\s/g, ''))) out.dpId = v.replace(/\s/g, '').toUpperCase(); return; }
      if (k === 'clientIdAny') { if (/^\d{8}$/.test(v)) out.dpClientId = v; else if (!out.ucc && /^[A-Z0-9]{3,16}$/i.test(v)) out.ucc = v.toUpperCase(); return; }
      if (k === 'phone') { var ph = v.match(ACC_PHONE); if (ph && !out.phone && !not[ph[1].replace(/\D/g, '')]) out.phone = ph[1].replace(/[ \-]/g, ''); return; }
      if (k === 'email') { var em = v.match(ACC_EMAIL); if (em && !out.email && !not[em[0].toLowerCase()]) out.email = em[0]; return; }
      if (k === 'pan') { var pn = v.toUpperCase().match(/\b[A-Z]{5}\d{4}[A-Z]\b/); if (pn && !out.pan && !not[pn[0]]) out.pan = pn[0]; return; }
      if (k === 'nominee') {
        if (/^(yes|y|registered|opted in|available)\b/i.test(v)) out.nominee = 'Yes';
        else if (/^(no|n|not registered|opted out|nil|none|not available)\b/i.test(v)) out.nominee = 'No';
        else if (/^[A-Za-z][A-Za-z .]{2,50}$/.test(v)) { out.nominee = 'Yes'; out.nomineeName = titleWords(v); }
        return;
      }
      if (k === 'dpName') { var dpn = v.replace(/\(([^)]*)\)/g, function (a, inner) { var d = inner.match(/\b(CDSL|NSDL)\b.*?\b(IN\d{6}|\d{8})\b/i); if (d && !out.dpId) out.dpId = d[2].toUpperCase(); return ' '; }).replace(/\s+/g, ' ').trim(); if (dpn && (!out.dpName || out.dpFromLetterhead)) { out.dpName = titleWords(dpn); delete out.dpFromLetterhead; } return; }
      if (k === 'ucc') { if (!out.ucc && /^[A-Z0-9\-\/]{3,20}$/i.test(v)) out.ucc = v.toUpperCase(); return; }
      if (k === 'holderType') { if (!out.holderType) out.holderType = titleWords(v); return; }
      if (k === 'asOn') { var dt = v.match(/\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}[\s\-][A-Za-z]{3,9}[\s\-]\d{2,4}/); if (dt && !out.asOn) out.asOn = dt[0]; return; }
      if (!out[k]) out[k] = k === 'branch' ? v : titleWords(v);
    }
    for (i = start; i < end; i++) {
      var l = lines[i];
      if (/\b[A-Z]{2}[A-Z0-9]{9}\d\b/.test(l) || /^\s*isin\b/i.test(l)) break;
      var cells = cellsOf(l); if (!cells.length) continue;
      for (var j = 0; j < cells.length;) {
        var c = cells[j], lb = accLabel(c), il = lb ? null : inline(c);
        if (lb) {
          var nx = cells[j + 1], nxLabel = nx !== undefined && (accLabel(nx) || (inline(nx) || [])[0]);
          if (lb === 'address') { addrOpen = true; if (nx !== undefined && !nxLabel) { addr.push(nx); j += 2; } else j += 1; continue; }
          if (j === 0) addrOpen = false;
          if (nx !== undefined && !nxLabel) { set(lb, nx); j += 2; } else { set(lb, ''); j += 1; }
          continue;
        }
        if (il) { if (j === 0) addrOpen = false; set(il[0], il[1]); j += 1; continue; }
        if (j === 0 && addrOpen) addr.push(c);
        j += 1;
      }
    }
    if (addr.length) {
      // a phone / e-mail written inside the address block
      addr = addr.filter(function (a) {
        var em = a.match(ACC_EMAIL); if (em && a.replace(ACC_EMAIL, '').replace(/[^A-Za-z0-9]/g, '').length < 8) { set('email', em[0]); return false; }
        return true;
      });
      out.address = addr.map(function (a) { return a.replace(/\s+,/g, ',').replace(/,\s*$/, '').trim(); }).filter(Boolean).join('\n');
    }
    if (out.dpId && out.dpClientId && !out.boid) { var oo = parseDemat(out.dpId + ' ' + out.dpClientId); if (oo && oo.valid) out.boid = oo.boId; }
    delete out.dpFromLetterhead;
    out.notIds = Object.keys(not);
    return out;
  }
  // merge statement account details into a textMeta / sheetMeta result (fills only what is missing)
  function mergeAccount(m, a) {
    var notPan = {}; (a.notIds || []).forEach(function (x) { notPan[x] = 1; });
    if (m.pan && notPan[m.pan]) delete m.pan;
    Object.keys(a).forEach(function (k) { if (k === 'notIds' || k === 'ucc' || k === 'dpClientId' || k === 'dpId') return; if ((m[k] === undefined || m[k] === '') && a[k] !== undefined) m[k] = a[k]; });
    if (a.ucc && !m.clientId) m.clientId = a.ucc;
    if (!m.boid && a.dpId && a.dpClientId) m.boid = a.dpId + a.dpClientId;
    return m;
  }

  // Which person / sub-folder a statement belongs to. Strict: BO ID / demat no. first, then trading code at the same
  // broker, then PAN, then the exact holder name (or a saved alias / full name). A partial name ("Dugar") never matches.
  function matchAccount(st, meta, src) {
    meta = meta || {}; st = st || {};
    var ps = st.persons || [], ms = st.members || [];
    function pOf(id) { return ps.filter(function (p) { return p.id === id; })[0] || null; }
    function boOf(v) { var o = parseDemat(v); return o && o.valid ? o.boId : ''; }
    function folderBo(m) { return boOf(m.boid) || boOf((m.dpId || '') + ' ' + (m.dpClientId || '')); }
    var bo = boOf(meta.boid) || boOf((meta.dpId || '') + ' ' + (meta.dpClientId || ''));
    function bySrc(p) {
      if (!p || !src) return null;
      return ms.filter(function (m) { var fb = folderBo(m); return m.personId === p.id && sameSource(m.broker, src) && (!bo || !fb || fb === bo); })[0] || null;
    }
    if (bo) {
      var f = ms.filter(function (m) { return folderBo(m) === bo; })[0];
      if (f && pOf(f.personId)) return { person: pOf(f.personId), folder: f, by: 'boid', folderBy: 'boid' };
      var pd = ps.filter(function (p) { return ((p.profile || {}).demats || []).some(function (d) { return boOf(d.boId) === bo; }); })[0];
      if (pd) { var f2 = bySrc(pd); return { person: pd, folder: f2, by: 'boid', folderBy: f2 ? 'broker' : '' }; }
    }
    if (meta.clientId && src) {
      var u = ms.filter(function (m) { return m.clientId && normKey(m.clientId) === normKey(meta.clientId) && sameSource(m.broker, src) && (!bo || !folderBo(m) || folderBo(m) === bo); })[0];
      if (u && pOf(u.personId)) return { person: pOf(u.personId), folder: u, by: 'ucc', folderBy: 'ucc' };
    }
    var p = null, by = '';
    if (meta.pan) { p = ps.filter(function (x) { return x.profile && String(x.profile.pan || '').toUpperCase() === String(meta.pan).toUpperCase(); })[0] || null; if (p) by = 'pan'; }
    if (!p && meta.holder) {
      var k = personKey(meta.holder);
      p = ps.filter(function (x) { return personKey(x.name) === k; })[0] ||
        ps.filter(function (x) { return (x.profile && x.profile.fullName && personKey(x.profile.fullName) === k) || (x.aliases || []).some(function (a) { return personKey(a) === k; }); })[0] || null;
      if (p) by = 'name';
    }
    if (!p) return { person: null, folder: null, by: '' };
    var fo = bySrc(p);
    return { person: p, folder: fo, by: by, folderBy: fo ? 'broker' : '' };
  }

  // Fields a statement can fill: on the person's profile and on the sub-folder (account).
  var ACCOUNT_FIELDS = [
    { t: 'person', k: 'fullName', label: 'Full name' },
    { t: 'person', k: 'address', label: 'Address', multi: true },
    { t: 'person', k: 'phone', label: 'Phone' },
    { t: 'person', k: 'email', label: 'Email' },
    { t: 'person', k: 'pan', label: 'PAN', mask: 'pan' },
    { t: 'person', k: 'demat', label: 'Demat account (profile list)', mask: 'id' },
    { t: 'folder', k: 'broker', label: 'Broker' },
    { t: 'folder', k: 'dpName', label: 'DP / depository participant' },
    { t: 'folder', k: 'boid', label: 'BO ID / demat no. (DP ID + Client ID)', mask: 'id' },
    { t: 'folder', k: 'clientId', label: 'Trading / UCC code' },
    { t: 'folder', k: 'holderType', label: 'Holder type' },
    { t: 'folder', k: 'secondHolder', label: 'Second holder' },
    { t: 'folder', k: 'thirdHolder', label: 'Third holder' },
    { t: 'folder', k: 'nominee', label: 'Nominee registered' },
    { t: 'folder', k: 'accountStatus', label: 'Account status' },
    { t: 'folder', k: 'branch', label: 'Branch' },
    { t: 'folder', k: 'stmtAsOn', label: 'Holdings as on' }
  ];
  function acctFromMeta(meta, k, src) {
    meta = meta || {};
    switch (k) {
      case 'fullName': return meta.holder ? titleWords(meta.holder) : '';
      case 'broker': return src || '';
      case 'boid': var o = parseDemat(meta.boid) || (meta.dpId && meta.dpClientId ? parseDemat(meta.dpId + ' ' + meta.dpClientId) : null); return o && o.valid ? o.boId : '';
      case 'demat': return acctFromMeta(meta, 'boid');
      case 'stmtAsOn': return meta.asOn || '';
      default: return meta[k] === undefined || meta[k] === null ? '' : String(meta[k]);
    }
  }
  function acctCurrent(f, p, m) {
    var pr = (p && p.profile) || {};
    if (f.t === 'person') {
      if (f.k === 'demat') return '';
      return pr[f.k] ? String(pr[f.k]) : '';
    }
    if (!m) return '';
    if (f.k === 'boid') { var o = parseDemat(m.boid) || parseDemat((m.dpId || '') + ' ' + (m.dpClientId || '')); return o && o.valid ? o.boId : (m.dpId ? m.dpId + (m.dpClientId || '') : ''); }
    return m[f.k] ? String(m[f.k]) : '';
  }
  function acctSame(k, a, b) {
    if (k === 'phone') { a = digitsOnly(a).slice(-10); b = digitsOnly(b).slice(-10); return a === b; }
    if (k === 'broker') return sameSource(a, b) || normKey(a) === normKey(b);
    if (k === 'stmtAsOn') { var da = parseDate(a), db = parseDate(b); if (da && db) return isoDate(da) === isoDate(db); }
    return normKey(a) === normKey(b);
  }
  // rows: { t, k, label, value, cur, state: 'new' | 'fill' | 'same' | 'diff', on }
  // new = the person / folder is being created; fill = the field is empty now; diff = it differs (a suggestion, off by default)
  function accountPlan(meta, src, p, m) {
    var rows = [];
    ACCOUNT_FIELDS.forEach(function (f) {
      var v = acctFromMeta(meta, f.k, src); if (!v) return;
      var r = { t: f.t, k: f.k, label: f.label, value: v, cur: '', state: '', on: false, multi: !!f.multi, mask: f.mask || '' };
      var obj = f.t === 'person' ? p : m;
      if (f.k === 'demat') {
        if (!p) { r.state = 'new'; r.on = true; }
        else { var has = ((p.profile || {}).demats || []).some(function (d) { var o = parseDemat(d.boId); return o && o.valid && o.boId === v; }); r.state = has ? 'same' : 'fill'; r.on = !has; }
        rows.push(r); return;
      }
      if (!obj) { r.state = 'new'; r.on = true; rows.push(r); return; }
      r.cur = acctCurrent(f, p, m);
      if (!r.cur) { r.state = 'fill'; r.on = true; }
      else if (acctSame(f.k, r.cur, v)) r.state = 'same';
      else r.state = 'diff';
      rows.push(r);
    });
    return rows;
  }
  // Writes the ticked rows (returns the number of fields written). Rows not ticked never change anything.
  function applyAccountPlan(rows, p, m) {
    var n = 0;
    (rows || []).forEach(function (r) {
      if (!r.on || r.state === 'same') return;
      var v = String(r.value || '').trim(); if (!v) return;
      if (r.t === 'person') {
        if (!p) return; p.profile = p.profile || {};
        if (r.k === 'demat') {
          var o = parseDemat(v); if (!o || !o.valid) return;
          p.profile.demats = p.profile.demats || [];
          if (p.profile.demats.some(function (d) { var x = parseDemat(d.boId); return x && x.valid && x.boId === o.boId; })) return;
          p.profile.demats.push({ broker: (m && m.broker) || '', dp: o.depository, clientId: (m && m.clientId) || o.clientId, boId: o.boId }); n++; return;
        }
        if (r.k === 'pan') v = v.toUpperCase();
        p.profile[r.k] = v; n++; return;
      }
      if (!m) return;
      if (r.k === 'boid') {
        var d = dematFields(v, ''); if (!d.dpId) return;
        m.dpId = d.dpId; m.dpClientId = d.clientId; if (d.depository) m.depository = d.depository; if (d.valid) m.boid = d.boId; n++; return;
      }
      if (r.k === 'clientId') v = v.toUpperCase();
      m[r.k] = v; n++;
    });
    return n;
  }
  var MF_PLATFORMS = ['Angel One', 'Zerodha Coin', 'IFA Planet', 'Kotak Securities', 'ICICI Direct', 'Mehta Equities', 'Groww', 'Upstox', 'Kuvera', 'Paytm Money', 'HDFC Securities', 'MF Central', 'Direct · CAMS', 'Direct · KFintech', 'Direct (AMC)'];
  var PLATFORM_RULES = [[/zerodha|\bcoin\b|\bkite\b/i, 'Zerodha Coin'], [/angel/i, 'Angel One'], [/ifa\s*planet|ifaplanet/i, 'IFA Planet'], [/kotak/i, 'Kotak Securities'], [/icici/i, 'ICICI Direct'], [/mehta/i, 'Mehta Equities'],
    [/groww/i, 'Groww'], [/upstox/i, 'Upstox'], [/kuvera/i, 'Kuvera'], [/paytm/i, 'Paytm Money'], [/hdfc\s*sec/i, 'HDFC Securities'], [/mf\s*central|mfcentral/i, 'MF Central'], [/\bcams\b/i, 'Direct · CAMS'], [/kfin|karvy/i, 'Direct · KFintech'],
    [/^\s*(direct|amc)\b/i, 'Direct (AMC)'], [/cdsl/i, 'Demat · CDSL'], [/nsdl/i, 'Demat · NSDL']];
  function canonPlatform(s) {
    s = String(s || '').trim(); if (!s || /^(manual|other|bank\s*\/?\s*fd)$/i.test(s)) return '';
    for (var i = 0; i < PLATFORM_RULES.length; i++) if (PLATFORM_RULES[i][0].test(s)) return PLATFORM_RULES[i][1];
    return brokerCanon(s);
  }
  // Broker / distributor / platform of a fund holding: the user's choice (h.mfBroker), else the folder's broker, else the statement source
  function mfPlatform(h, m) {
    if (!h) return '';
    if (h.mfBroker) return canonPlatform(h.mfBroker) || String(h.mfBroker);
    var f = m && canonPlatform(m.broker); if (f) return f;
    return canonPlatform(h.source);
  }

  // ---------- state migration (v1 -> v2: persons, folder kind, holding source) ----------
  // Old backups / old localStorage have only {members, holdings, settings}. Each member becomes a
  // "folder" that belongs to a person; folders whose names differ only by broker words share a person.
  function migrate(st) {
    var s = st && typeof st === 'object' ? st : emptyState();
    if (!Array.isArray(s.members) || !s.members.length) s.members = emptyState().members.slice();
    if (!Array.isArray(s.holdings)) s.holdings = [];
    if (!Array.isArray(s.persons) || !s.persons.length) s.persons = seedPersons();
    s.settings = Object.assign(emptyState().settings, s.settings || {});
    var byId = {}, byKey = {};
    s.persons.forEach(function (p) { if (!p.id) p.id = 'p_' + uid(); p.profile = p.profile || {}; if (!p.entity) p.entity = entityGuess(p.name); byId[p.id] = p; byKey[normKey(p.name)] = p; });
    s.members.forEach(function (m) {
      if (!m.id) m.id = uid();
      if (!m.kind) m.kind = folderKindGuess(m.name);
      if (m.broker === undefined) m.broker = folderBrokerGuess(m.name);
      if (m.personId && byId[m.personId]) return;
      var base = personNameGuess(m.name) || m.name || 'Me';
      var k = normKey(base), p = byKey[k];
      if (!p) {
        p = { id: 'p_' + uid(), name: base, entity: entityGuess(base), relation: m.relation === 'HUF' ? '' : (m.relation || ''), color: m.color, profile: {} };
        s.persons.push(p); byKey[k] = p; byId[p.id] = p;
      }
      m.personId = p.id;
    });
    s.members.forEach(function (m) { if (byId[m.personId]) delete byId[m.personId].suggested; });
    var mById = {}; s.members.forEach(function (m) { mById[m.id] = m; });
    s.holdings.forEach(function (h) {
      if (!h.id) h.id = uid();
      if (h.source === undefined) {
        var m = mById[h.memberId];
        // older holdings: tag with the folder's broker when its name says which; otherwise untagged ('')
        h.source = m && m.broker && (h.type === 'stock' || h.type === 'mf') ? m.broker : (h.type === 'stock' || h.type === 'mf' ? '' : 'Manual');
      }
    });
    // v3 (2.7.0): global data style (heat / column); every folder remembers the holder name it came from
    // (fromName) so statements that still carry the old name land in the right sub-folder after a merge.
    if (s.settings.dataStyle !== 'heat' && s.settings.dataStyle !== 'column') s.settings.dataStyle = 'heat';
    s.members.forEach(function (m) { if (m.fromName === undefined) { var p = byId[m.personId]; m.fromName = p ? p.name : ''; } });
    s.persons.forEach(function (p) { if (!Array.isArray(p.aliases)) p.aliases = []; });
    migrateDemat(s); // 2.11.0
    // 2.14.6 (one-time): demat SGBs / bonds saved as stocks and Other > Gold holdings named like an SGB move to the new
    // SGB / Bonds classes. Nothing is deleted; the app keeps a safety copy and offers Undo (debtFrom on each holding).
    if (!s.settings.debt2146) {
      var mvd = reclassifyDebt(s);
      s.settings.debt2146 = { at: Date.now(), ids: mvd.map(function (x) { return x.id; }), moved: mvd, pending: mvd.length ? 1 : 0 };
    }
    s.version = STATE_VERSION;
    return s;
  }

  // ---------- 2.7: organise separate entries into main names + sub-folders ----------
  // "Indra Devi Dugar IFA Planet" -> main "Indra Devi Dugar". Only broker / bank / account words are stripped
  // from the END of a name, never HUF / entity words, so "Rajiv Dugar HUF Bank" -> "Rajiv Dugar HUF" (its own
  // entity, created if missing) and never "Rajiv Dugar". Returns proposals only; nothing is changed here.
  var ORG_SUFFIX = /\s+(bank|banks|ifa\s*planet|ifaplanet|mehta(\s*equities)?|kotak(\s*(securities|bank|neo))?|icici(\s*(direct|bank|securities))?|hdfc(\s*(bank|securities|sec))?|sbi(\s*(bank|securities|cap))?|axis(\s*(bank|direct))?|zerodha|angel(\s*one)?|angelone|groww|upstox|motilal(\s*oswal)?|sharekhan|iifl|nuvama|cams|kfintech|kfin|demat|mf|mutual\s*funds?|fds?|fixed\s*deposits?|account|a\/c|portfolio|stocks?|equity)\s*$/i;
  function orgBase(name) {
    var s = String(name || '').replace(/[-_|·:()\[\]\/,]+/g, ' ').replace(/\s+/g, ' ').trim(), prev;
    do { prev = s; s = s.replace(ORG_SUFFIX, '').trim(); } while (s !== prev && s);
    return s.split(' ').length >= 2 ? s : '';
  }
  function suggestOrganise(st, hasFolders) {
    var ps = (st.persons || []), out = [];
    var byKey = {}; ps.forEach(function (p) { byKey[normKey(p.name)] = p; });
    ps.forEach(function (p) {
      if (hasFolders && !hasFolders(p.id)) return;
      var base = orgBase(p.name);
      if (!base || normKey(base) === normKey(p.name)) return;
      var dst = byKey[normKey(base)];
      if (dst && dst.id === p.id) return;
      out.push({ srcId: p.id, srcName: p.name, dstId: dst ? dst.id : '', dstName: dst ? dst.name : base, entity: entityGuess(base), suffix: String(p.name).slice(base.length).trim() });
    });
    return out;
  }

  // ---------- snapshot sync (import replaces one source's holdings in one folder) ----------
  function normFolio(f) { return String(f || '').toUpperCase().replace(/\s+/g, ''); }
  function holdingKey(x) {
    var t = x.type === 'mf' ? 'mf' : 'stock';
    if (t === 'mf') { var fo = x.folio ? '|F' + normFolio(x.folio) : ''; return (x.schemeCode ? 'M|' + String(x.schemeCode) : (x.msId ? 'MS|' + x.msId : (x.isin ? 'MI|' + x.isin : 'MN|' + normKey(x.name)))) + fo; }
    var sym = cleanSymbol(x.symbol || '');
    return sym ? 'S|' + sym + '|' + (x.position === 'short' ? 'S' : 'L') : (x.isin ? 'SI|' + x.isin : 'SN|' + normKey(x.name));
  }
  // merge duplicate rows of the same instrument (statements often split lots)
  function mergeDrafts(drafts) {
    var map = {}, out = [];
    drafts.forEach(function (d) {
      var k = holdingKey(d), e = map[k];
      if (!e) { e = map[k] = Object.assign({}, d); out.push(e); return; }
      var q1 = +e.qty || 0, q2 = +d.qty || 0, tot = q1 + q2;
      var c1 = (+e.avgPrice || 0) * q1, c2 = (+d.avgPrice || 0) * q2;
      e.avgPrice = tot && (e.avgPrice || d.avgPrice) ? (c1 + c2) / tot : 0;
      e.invested = (+e.invested || 0) + (+d.invested || 0);
      e.qty = tot;
      if (d.realizedPnl !== null && d.realizedPnl !== undefined && isFinite(+d.realizedPnl)) e.realizedPnl = (+e.realizedPnl || 0) + +d.realizedPnl;
      if (d.statementUnrealisedPnl !== null && d.statementUnrealisedPnl !== undefined && isFinite(+d.statementUnrealisedPnl)) e.statementUnrealisedPnl = (+e.statementUnrealisedPnl || 0) + +d.statementUnrealisedPnl;
      if (!e.date && d.date) e.date = d.date;
      if (!e.isin && d.isin) e.isin = d.isin;
      if (!e.bseCode && d.bseCode) e.bseCode = d.bseCode;
      if (!e.name && d.name) e.name = d.name;
    });
    return out;
  }
  function near(a, b) { a = +a || 0; b = +b || 0; return Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-6); }
  /** Compare a statement (drafts) with the folder's current holdings from that source.
   * existing: holdings already filtered to the folder + source (+ untagged if chosen).
   * Only the instrument types present in the file are compared (an equity-only statement never removes MFs).
   * Returns {added:[draft], updated:[{h,d,changes}], unchanged:[{h,d}], removed:[h], types:{stock,mf}} */
  function snapshotDiff(existing, drafts) {
    var inc = mergeDrafts(drafts), types = {};
    inc.forEach(function (d) { types[d.type === 'mf' ? 'mf' : 'stock'] = 1; });
    // 2.14.6: SGBs / bonds from a demat statement are compared with the statement's stock rows (same qty / symbol fields)
    var pool = existing.filter(function (h) { return types[h.type] || (types.stock && isDebt(h) && !!(h.symbol || h.isin || h.debtFrom)); });
    var byKey = {}, byIsin = {}, byName = {}, byMs = {};
    pool.forEach(function (h) {
      byKey[holdingKey(h)] = h; if (h.msId) byMs[h.msId] = h; if (h.isin) byIsin[(h.type === 'mf' ? 'M' : 'S') + h.isin] = h;
      var nk = normKey(h.name); if (nk) byName[(h.type === 'mf' ? 'M' : 'S') + nk] = h;
    });
    var used = {}, out = { added: [], updated: [], unchanged: [], removed: [], types: types };
    inc.forEach(function (d) {
      var h = byKey[holdingKey(d)];
      var tp = d.type === 'mf' ? 'M' : 'S';
      if ((!h || used[h.id]) && d.msId && byMs[d.msId]) h = byMs[d.msId];
      if ((!h || used[h.id]) && tp === 'M' && d.schemeCode) h = pool.filter(function (x) { return x.type === 'mf' && !used[x.id] && String(x.schemeCode) === String(d.schemeCode) && (!x.folio || !d.folio || normFolio(x.folio) === normFolio(d.folio)); })[0] || h;
      if ((!h || used[h.id]) && d.isin) h = byIsin[tp + d.isin];
      if ((!h || used[h.id]) && normKey(d.name)) h = byName[tp + normKey(d.name)];
      if (!h && tp === 'S' && d.symbol) h = pool.filter(function (x) { return (x.type === 'stock' || isDebt(x)) && !used[x.id] && cleanSymbol(x.symbol) === cleanSymbol(d.symbol); })[0];
      if (!h || used[h.id]) { out.added.push(d); return; }
      used[h.id] = 1;
      var changes = [];
      if (d.type === 'mf') {
        if (!near(h.units, d.qty)) changes.push({ f: 'Units', from: h.units, to: d.qty });
        var inv = +d.invested || (d.avgPrice ? d.avgPrice * d.qty : 0);
        if (inv && !near(h.invested, inv)) changes.push({ f: 'Invested', from: h.invested, to: inv });
      } else {
        if (!near(h.qty, d.qty)) changes.push({ f: 'Qty', from: h.qty, to: d.qty });
        if (+d.avgPrice > 0 && !near(h.avgPrice, d.avgPrice)) changes.push({ f: 'Avg', from: h.avgPrice, to: d.avgPrice });
      }
      if (d.date && h.buyDate !== d.date) changes.push({ f: 'Purchase date', from: h.buyDate, to: d.date });
      if (d.realizedPnl !== null && d.realizedPnl !== undefined && !near(h.realizedPnl, d.realizedPnl)) changes.push({ f: 'Realised P&L', from: h.realizedPnl, to: d.realizedPnl });
      if (d.statementUnrealisedPnl !== null && d.statementUnrealisedPnl !== undefined && !near(h.statementUnrealisedPnl, d.statementUnrealisedPnl)) changes.push({ f: 'Statement unrealised P&L', from: h.statementUnrealisedPnl, to: d.statementUnrealisedPnl });
      if (d.bseCode && h.bseCode !== d.bseCode) changes.push({ f: 'BSE code', from: h.bseCode, to: d.bseCode });
      (changes.length ? out.updated : out.unchanged).push(changes.length ? { h: h, d: d, changes: changes } : { h: h, d: d });
    });
    pool.forEach(function (h) { if (!used[h.id]) out.removed.push(h); });
    return out;
  }

  // ---------- NSE / BSE quote parsers ----------
  var MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  function istMs(y, mo, d, hh, mi, ss) { return Date.UTC(y, mo, d, hh || 0, mi || 0, ss || 0) - 5.5 * 3600000; }
  // "28-Nov-2026 15:41:12" (NSE) or "27 Nov 26 | 16:00" (BSE), both IST
  function parseIstStamp(s) {
    var m = String(s || '').match(/(\d{1,2})[\s\-]([A-Za-z]{3})[A-Za-z]*[\s\-](\d{2,4})\D+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (!m || MON[m[2].toLowerCase()] === undefined) return NaN;
    var y = +m[3]; if (y < 100) y += 2000;
    return istMs(y, MON[m[2].toLowerCase()], +m[1], +m[4], +m[5], +(m[6] || 0));
  }
  function pnum(v) { var n = parseFloat(String(v === undefined || v === null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : NaN; }
  function parseNseQuote(json) {
    var j = typeof json === 'string' ? JSON.parse(json) : json;
    // new NSE site API: /api/NextApi/apiClient/GetQuoteApi?functionName=getSymbolData -> {equityResponse:[{metaData, tradeInfo, priceInfo, lastUpdateTime}]}
    if (j && Array.isArray(j.equityResponse)) {
      var e = j.equityResponse[0] || {}, md = e.metaData || {}, ti = e.tradeInfo || {}, pi = e.priceInfo || {};
      var lp = pnum(ti.lastPrice !== undefined ? ti.lastPrice : (e.orderBook && e.orderBook.lastPrice));
      if (!isFinite(lp) || lp <= 0) lp = pnum(md.closePrice);
      if (!isFinite(lp) || lp <= 0) throw new Error('No NSE price');
      var t2 = parseIstStamp(e.lastUpdateTime);
      return {
        symbol: md.symbol, name: md.companyName, isin: md.isinCode, price: lp, prevClose: pnum(md.previousClose),
        dayHigh: pnum(md.dayHigh), dayLow: pnum(md.dayLow), high52: pnum(pi.yearHigh), low52: pnum(pi.yearLow),
        volume: pnum(ti.totalTradedVolume), time: isFinite(t2) ? t2 : Date.now(), src: 'nse'
      };
    }
    var p = j && j.priceInfo;
    if (!p || !isFinite(pnum(p.lastPrice))) throw new Error('No NSE price');
    var hl = p.intraDayHighLow || {}, w = p.weekHighLow || {};
    var t = parseIstStamp((j.metadata && j.metadata.lastUpdateTime) || (j.preOpenMarket && j.preOpenMarket.lastUpdateTime));
    return {
      symbol: j.info && j.info.symbol, name: j.info && j.info.companyName,
      price: pnum(p.lastPrice), prevClose: pnum(p.previousClose), dayHigh: pnum(hl.max), dayLow: pnum(hl.min),
      high52: pnum(w.max), low52: pnum(w.min), time: isFinite(t) ? t : Date.now(), src: 'nse'
    };
  }
  function parseBseHeader(json) {
    var s = typeof json === 'string' ? json : JSON.stringify(json);
    var j = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)), hd = j.Header || {}, cr = j.CurrRate || {};
    var ltp = pnum(cr.LTP || hd.LTP);
    if (!isFinite(ltp) || ltp <= 0) throw new Error('No BSE price');
    var t = parseIstStamp(hd.Ason);
    return {
      name: j.Cmpname && j.Cmpname.FullN, price: ltp, prevClose: pnum(hd.PrevClose), open: pnum(hd.Open),
      dayHigh: pnum(hd.High), dayLow: pnum(hd.Low), chg: pnum(cr.Chg), pct: pnum(cr.PcChg), asOn: hd.Ason || '',
      time: isFinite(t) ? t : Date.now(), src: 'bse'
    };
  }
  // BSE quote search (HTML-ish lines "SYMBOL  ISIN  CODE") -> 6-digit scrip code
  function parseBseSearch(text, symbol, isin) {
    var key = String(symbol || '').toUpperCase(), code = null, first = null;
    String(text).replace(/<[^>]+>/g, '\n').split(/\n/).forEach(function (l) {
      var m = l.trim().match(/^(\S+)\s+(IN[EF]\w{9})\s+(\d{6})$/);
      if (!m) return;
      if (!first) first = m[3];
      if (!code && ((isin && m[2] === isin) || m[1].toUpperCase() === key)) code = m[3];
    });
    return code || (isin ? first : null);
  }


  // ---------- readable stock names (ISIN / BSE scrip code -> company name) ----------
  // Some statements (Upstox, broker PDFs) give only an ISIN or a numeric scrip code. These are shown by company
  // name instead. Order: the name in the import file, names resolved on this device (cached in state.names),
  // then this small built-in list of common holdings.
  var KNOWN_NAMES = {
    'INE589A01014': 'NLC India', '513683': 'NLC India',
    'INE002A01018': 'Reliance Industries', '500325': 'Reliance Industries',
    'INE467B01029': 'Tata Consultancy Services', '532540': 'Tata Consultancy Services',
    'INE040A01034': 'HDFC Bank', '500180': 'HDFC Bank',
    'INE009A01021': 'Infosys', '500209': 'Infosys',
    'INE090A01021': 'ICICI Bank', '532174': 'ICICI Bank',
    'INE062A01020': 'State Bank of India', '500112': 'State Bank of India',
    'INE154A01025': 'ITC', '500875': 'ITC',
    'INE018A01030': 'Larsen & Toubro', '500510': 'Larsen & Toubro',
    'INE397D01024': 'Bharti Airtel', '532454': 'Bharti Airtel',
    'INE030A01027': 'Hindustan Unilever', '500696': 'Hindustan Unilever',
    'INE238A01034': 'Axis Bank', '532215': 'Axis Bank',
    'INE237A01028': 'Kotak Mahindra Bank', '500247': 'Kotak Mahindra Bank',
    'INE733E01010': 'NTPC', '532555': 'NTPC',
    'INE213A01029': 'Oil & Natural Gas Corporation', '500312': 'Oil & Natural Gas Corporation',
    'INE522F01014': 'Coal India', '533278': 'Coal India',
    'INE752E01010': 'Power Grid Corporation of India', '532898': 'Power Grid Corporation of India',
    'INE075A01022': 'Wipro', '507685': 'Wipro',
    'INE081A01020': 'Tata Steel', '500470': 'Tata Steel',
    'INE155A01022': 'Tata Motors', '500570': 'Tata Motors',
    'INE585B01010': 'Maruti Suzuki India', '532500': 'Maruti Suzuki India',
    'INE044A01036': 'Sun Pharmaceutical Industries', '524715': 'Sun Pharmaceutical Industries',
    'INE021A01026': 'Asian Paints', '500820': 'Asian Paints',
    'INE296A01024': 'Bajaj Finance', '500034': 'Bajaj Finance',
    'INE848E01016': 'NHPC', '533098': 'NHPC',
    'INE257A01026': 'Bharat Heavy Electricals', '500103': 'Bharat Heavy Electricals',
    'INE129A01019': 'GAIL (India)', '532155': 'GAIL (India)',
    'INE242A01010': 'Indian Oil Corporation', '530965': 'Indian Oil Corporation',
    'INE029A01011': 'Bharat Petroleum Corporation', '500547': 'Bharat Petroleum Corporation',
    'INE114A01011': 'Steel Authority of India', '500113': 'Steel Authority of India',
    'INE038A01020': 'Hindalco Industries', '500440': 'Hindalco Industries',
    'INE205A01025': 'Vedanta', '500295': 'Vedanta',
    'INE335Y01020': 'Indian Railway Catering & Tourism Corp', '542830': 'Indian Railway Catering & Tourism Corp',
    'INE053F01010': 'Indian Railway Finance Corporation', '543257': 'Indian Railway Finance Corporation',
    'INE263A01024': 'Bharat Electronics', '500049': 'Bharat Electronics',
    'INE066F01020': 'Hindustan Aeronautics', '541154': 'Hindustan Aeronautics',
    'INE239A01024': 'Nestle India', '500790': 'Nestle India'
  };
  var NAME_CACHE = {};
  function setNameMap(m) { NAME_CACHE = m || {}; }
  function isIsin(s) { return /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(String(s || '').trim().toUpperCase()); }
  // an ISIN, a bare number (BSE scrip / broker code) or nothing at all: not something to show as the stock's name
  function isCodeLike(s) {
    s = cleanSymbol(s);
    return !s || isIsin(s) || /^\d{3,8}$/.test(s);
  }
  function knownName(code) {
    var k = cleanSymbol(code);
    if (!k) return '';
    return NAME_CACHE[k] || KNOWN_NAMES[k] || '';
  }
  function tidyName(n) { return cleanSecName(n).replace(/\s+(LTD\.?|LIMITED)$/i, '').trim() || String(n || '').trim(); }
  // Full readable company name of a stock holding (never an ISIN when a name is known anywhere)
  function stockName(h) {
    if (!h) return '';
    if (h.name && !isCodeLike(h.name) && cleanSymbol(h.name) !== cleanSymbol(h.isin)) return String(h.name).trim();
    return knownName(h.isin) || knownName(h.symbol) || String(h.name || h.symbol || h.isin || '').trim();
  }
  // Short label for lists, tiles and heatmaps: the ticker when it is a readable ticker (NLCINDIA),
  // otherwise the company name (instead of INE589A01014 / 513683)
  function stockLabel(h) {
    if (!h) return '';
    var sym = cleanSymbol(h.symbol);
    if (sym && !isCodeLike(sym)) return sym;
    var n = stockName(h);
    return (n && !isCodeLike(n)) ? tidyName(n) : (sym || cleanSymbol(h.isin) || n);
  }
  // stock holdings whose name still has to be looked up (only an ISIN / code is known)
  function needsName(h) {
    return !!h && h.type === 'stock' && isCodeLike(stockLabel(h));
  }

  // ---------- market-cap buckets (SEBI / AMFI convention) ----------
  // Large = top 100 listed companies by full market cap, Mid = 101–250, Small = 251–500, Micro = everything after 500.
  // No market-cap feed is available to the app, so this is a built-in snapshot of well-known NSE symbols, based on the
  // AMFI half-yearly list (approx. H2 2025). Buckets change every six months: the user can override any stock
  // (state.capOverride[SYMBOL]); stocks not in the list show as 'Unclassified' until classified.
  var CAP_LARGE = 'RELIANCE HDFCBANK TCS BHARTIARTL ICICIBANK SBIN INFY BAJFINANCE HINDUNILVR ITC LICI LT HCLTECH KOTAKBANK SUNPHARMA MARUTI M&M AXISBANK ULTRACEMCO NTPC BAJAJFINSV HAL ONGC ADANIPORTS TITAN ADANIENT BEL POWERGRID DMART WIPRO JSWSTEEL TATAMOTORS TMPV TMCV BAJAJ-AUTO COALINDIA ETERNAL ZOMATO ASIANPAINT NESTLEIND ADANIPOWER TRENT IOC TATASTEEL SBILIFE JIOFIN HINDZINC GRASIM DLF EICHERMOT VEDL HDFCLIFE TECHM LTIM VBL DIVISLAB IRFC BAJAJHLDNG PIDILITIND ADANIGREEN HINDALCO AMBUJACEM LODHA BPCL BRITANNIA PFC TVSMOTOR CHOLAFIN GODREJCP TATAPOWER SIEMENS ENRIN ABB CIPLA BANKBARODA PNB GAIL SHRIRAMFIN HDFCAMC MAZDOCK TORNTPHARM RECLTD UNIONBANK INDHOTEL CGPOWER ADANIENSOL SOLARINDS DRREDDY APOLLOHOSP ICICIGI BOSCHLTD INDIGO MOTHERSON CANBK JINDALSTEL ZYDUSLIFE DABUR SHREECEM HAVELLS BAJAJHFL IOB POLYCAB NAUKRI HYUNDAI TATACONSUM SWIGGY INDUSTOWER ICICIPRULI BHEL MUTHOOTFIN UNITDSPR MCDOWELL-N HEROMOTOCO TATAMTRDVR LUPIN';
  var CAP_MID = 'AUROPHARMA PERSISTENT COFORGE DIXON BSE CUMMINSIND MAXHEALTH SUZLON PAYTM YESBANK IDFCFIRSTB AUBANK FEDERALBNK INDIANB BANKINDIA MAHABANK UCOBANK CENTRALBK MARICO COLPAL TIINDIA ASHOKLEY BHARATFORG MRF BALKRISIND APOLLOTYRE SRF PIIND UPL POLICYBZR NHPC IRCTC RVNL OIL HINDPETRO PETRONET IGL GODREJPROP OBEROIRLTY PRESTIGE PHOENIXLTD VOLTAS BLUESTARCO KEI SUPREMEIND ASTRAL APLAPOLLO JSWENERGY TORNTPOWER NMDC SAIL NATIONALUM HINDCOPPER LICHSGFIN MFSL ABCAPITAL LTF M&MFIN SUNDARMFIN POONAWALLA IREDA HUDCO SJVN COCHINSHIP BDL GMRAIRPORT GMRINFRA CONCOR OFSS MPHASIS LTTS TATAELXSI KPITTECH TATACOMM IDEA ALKEM MANKIND GLENMARK BIOCON IPCALAB LAURUSLABS ABBOTINDIA GLAXO FORTIS NYKAA PAGEIND JUBLFOOD UBL BERGEPAINT KALYANKJIL ESCORTS EXIDEIND SONACOMS UNOMINDA SCHAEFFLER TIMKEN SKFINDIA THERMAX ACC DALBHARAT JKCEMENT COROMANDEL DEEPAKNTR TATACHEM GUJGASLTD ATGL PATANJALI AWL CDSL MOTILALOFS NAM-INDIA 360ONE KAYNES WAAREEENER PREMIERENE NTPCGREEN HDBFS ITCHOTELS JSWINFRA LINDEINDIA GODREJIND TATAINVEST HONAUT 3MINDIA EMAMI PGHH GILLETTE POWERINDIA NLCINDIA APARINDS ENDURANCE CRISIL MCX DELHIVERY SBICARD PFIZER AJANTPHARM GLAND SYNGENE NATCOPHARM JBCHEPHARM TATATECH KPRMILL HAVELLS PERSISTENT ZFCVINDIA BHARTIHEXA LLOYDSME OLAELEC VMM ABREL INDUSINDBK BANDHANBNK COHANCE NUVAMA ANANDRATHI IKS GODFRYPHLP RADICO VISHAL FIRSTCRY ACMESOLAR IXIGO ABFRL ABLBL ICICIAMC MOTHERSUMI ASAHIINDIA';
  var CAP_SMALL = 'HFCL IRCON NBCC RAILTEL ANGELONE CAMS KFINTECH IEX BSOFT SONATSOFTW ZENSARTECH CYIENT TANLA ROUTE HAPPSTMNDS RBLBANK CUB KARURVYSYA J&KBANK UJJIVANSFB EQUITASBNK MANAPPURAM IIFL CREDITACC AAVAS CHAMBLFERT GNFC RCF NFL DEEPAKFERT BEML GRSE DATAPATTNS MTARTECH ASTRAMICRO ZENTEC TITAGARH JWL TEXRAIL RITES IRB NCC KEC KPIL ENGINERSIN MOIL GMDCLTD JBMA OLECTRA ARE&M AMARAJABAT CEATLTD JKTYRE TRIDENT WELSPUNLIV RAYMOND VGUARD CROMPTON AMBER BLUEDART CASTROLIND GRAPHITE HEG PCBL BIRLACORPN RAMCOCEM INDIACEM NUVOCO JKLAKSHMI CENTURYPLY GREENPANEL KAJARIACER CERA SUPRAJIT CRAFTSMAN SAMMAANCAP INDIAMART JUSTDIAL AFFLE NAZARA LATENTVIEW MASTEK INTELLECT NEWGEN BIRLASOFT ECLERX SAREGAMA PVRINOX ZEEL SUNTV NETWORK18 TV18BRDCST DEVYANI SAPPHIRE WESTLIFE BIKAJI METROBRAND CAMPUS VIPIND RELAXO BATAINDIA VSTIND GODFRY RENUKA BALRAMCHIN TRIVENI EIDPARRY CCL TATACOFFEE AVANTIFEED APLLTD ERIS GRANULES ALEMBICLTD CAPLIPOINT SUVENPHAR SANOFI ASTERDM NH RAINBOW KIMS MEDANTA METROPOLIS LALPATHLAB THYROCARE POLYMED VIJAYA FINEORG NAVINFLUOR CLEAN ATUL SUMICHEM BASF ALKYLAMINE AARTIIND VINATIORGA GALAXYSURF ROSSARI JUBLINGREA HSCL CHEMPLASTS EPL GPPL ADANIPOWER GESHIP SCI ALLCARGO MAHLIFE SOBHA BRIGADE SUNTECK KOLTEPATIL PURVA ANANTRAJ SIGNATURE ARVIND GOKEX PNBHOUSING CANFINHOME HOMEFIRST APTUS REPCOHOME IFCI TMB CSBBANK SOUTHBANK DCBBANK ESAFSFB SURYODAY UTKARSHBNK JMFINANCIL EDELWEISS ICRA CARERATING GICRE NIACL STARHEALTH MAXFIN CHOLAHLDNG KIRLOSENG KIRLOSBROS ELGIEQUIP AIAENG CARBORUNIV GRINDWELL TIMKEN ESABINDIA TRITURBINE PRAJIND ISGEC HBLENGINE GRAVITA HINDZINC JSL JINDALSAW WELCORP RATNAMANI SHYAMMETL APLAPOLLO MSUMI SUNDRMFAST GABRIEL LUMAXTECH MINDACORP SANSERA ZFCVINDIA SWANENERGY GSPL MGL INOXWIND INOXGREEN KPIGREEN BORORENEW STERLINWIL SJVN JPPOWER RPOWER RELINFRA RTNPOWER IEX PTC CESC';
  var CAP_MAP = null;
  function capMap() {
    if (CAP_MAP) return CAP_MAP;
    CAP_MAP = {};
    [['small', CAP_SMALL], ['mid', CAP_MID], ['large', CAP_LARGE]].forEach(function (x) { x[1].split(/\s+/).forEach(function (s) { if (s) CAP_MAP[s] = x[0]; }); }); // larger bucket wins on a duplicate
    return CAP_MAP;
  }
  var CAP_LABEL = { large: 'Large cap', mid: 'Mid cap', small: 'Small cap', micro: 'Micro cap', etf: 'ETF / index fund', none: 'Unclassified' };
  var CAP_ORDER = ['large', 'mid', 'small', 'micro', 'etf', 'none'];
  var CAP_COLOR = { large: '#3d6bff', mid: '#00b894', small: '#fdcb6e', micro: '#e17055', etf: '#a685ff', none: '#9aa1ad' };
  // h: a stock holding (or {symbol, name}); overrides: state.capOverride ({SYMBOL: 'large'|'mid'|'small'|'micro'|'etf'})
  function capOf(h, overrides) {
    var sym = cleanSymbol((h && (h.symbol || h.isin)) || '').toUpperCase();
    var o = overrides && (overrides[sym] || (h && h.isin && overrides[cleanSymbol(h.isin).toUpperCase()]));
    if (o && CAP_LABEL[o]) return o;
    if (/(BEES|ETF|IETF|NIFTY|SENSEX|LIQUID|GOLD1|SILVER1)$/.test(sym) || /\bETF\b/i.test((h && h.name) || '')) return 'etf';
    var m = capMap();
    if (m[sym]) return m[sym];
    // ISIN / BSE code: try the resolved company name against known symbols (e.g. NLC India -> NLCINDIA)
    var nm = String(stockName(h || {}) || '').toUpperCase().replace(/\b(LTD|LIMITED|INDIA LTD)\b\.?/g, '').replace(/[^A-Z0-9&]/g, '');
    if (nm && m[nm]) return m[nm];
    return 'none';
  }

  var Core = {
    num: num, fmtINR: fmtINR, fmtShort: fmtShort, fmtNum: fmtNum, fmtPct: fmtPct,
    parseDate: parseDate, isoDate: isoDate, addMonths: addMonths, fmtDate: fmtDate, isMarketOpen: isMarketOpen, istNow: istNow,
    yahooSymbol: yahooSymbol, fdValue: fdValue, fdSolveRate: fdSolveRate, fdMaturityDate: fdMaturityDate, fdAmountAt: fdAmountAt,
    stockMetrics: stockMetrics, mfMetrics: mfMetrics, dayMove: dayMove, quoteIsCurrent: quoteIsCurrent, navIsCurrent: navIsCurrent, lastSessionKey: lastSessionKey, navDayKey: navDayKey, otherMetrics: otherMetrics, holdingRow: holdingRow, summarize: summarize, fdInactive: fdInactive, fdRedeemed: fdRedeemed, DAY_PCT_MAX: DAY_PCT_MAX, MF_DAY_PCT_MAX: MF_DAY_PCT_MAX,
    sortRows: sortRows, filterRows: filterRows, CLASS_LABEL: CLASS_LABEL, assetClass: assetClass,
    parseYahooChart: parseYahooChart, parseYahooSearch: parseYahooSearch, parseMfLatest: parseMfLatest, parseMfNavOnOrBefore: parseMfNavOnOrBefore, mfSipDates: mfSipDates, applyMfSipSchedule: applyMfSipSchedule, parseAmfiNav: parseAmfiNav,
    parseRss: parseRss, newsUrl: newsUrl, parseYahooSpark: parseYahooSpark, parseNewsJson: parseNewsJson, groupNewsUrl: groupNewsUrl, matchNewsSymbol: matchNewsSymbol, newsShortName: newsShortName, newsQuery: newsQuery, decodeEntities: decodeEntities,
    decodeImportText: decodeImportText, detectDelimiter: detectDelimiter, parseCSV: parseCSV, mapHeader: mapHeader, findHeaderRow: findHeaderRow, autoMapping: autoMapping,
    tableToDrafts: tableToDrafts, tableAuto: tableAuto, parsePlainText: parsePlainText, pdfItemsToLines: pdfItemsToLines,
    cleanSymbol: cleanSymbol, guessType: guessType, FIELD_ALIASES: FIELD_ALIASES,
    isSgb: isSgb, isBond: isBond, isDebt: isDebt, debtRedeemed: debtRedeemed, holdingInactive: holdingInactive, debtKind: debtKind, sgbSeriesInfo: sgbSeriesInfo, sgbInterest: sgbInterest, sgbMaturityDate: sgbMaturityDate, bondCoupon: bondCoupon, sgbMetrics: sgbMetrics, bondMetrics: bondMetrics, toDebt: toDebt, undoDebt: undoDebt, reclassifyDebt: reclassifyDebt, hasDebt: hasDebt, couponText: couponText, SGB_RATE: SGB_RATE, SGB_NAME: SGB_NAME, BOND_FREQ: BOND_FREQ,
    uid: uid, viewClass: viewClass, emptyState: emptyState, validateBackup: validateBackup, migrate: migrate, STATE_VERSION: STATE_VERSION, suggestOrganise: suggestOrganise, orgBase: orgBase, brokerCanon: brokerCanon, sameSource: sameSource,
    detectSource: detectSource, brokerLabels: brokerLabels, setCustomBrokers: setCustomBrokers, brokerKind: brokerKind, sheetMeta: sheetMeta, textMeta: textMeta, parseHoldingReport: parseHoldingReport, parseClientHoldingReport: parseClientHoldingReport, pickByPrice: pickByPrice, looksLikeClientHoldingReport: looksLikeClientHoldingReport, parseDematStatement: parseDematStatement, looksLikeHoldingStatement: looksLikeHoldingStatement, isinCheck: isinCheck, cleanSecName: cleanSecName, personNameGuess: personNameGuess, folderKindGuess: folderKindGuess, folderBrokerGuess: folderBrokerGuess,
    ENTITIES: ENTITIES, entityGuess: entityGuess, personKey: personKey, holdingKey: holdingKey, mergeDrafts: mergeDrafts, snapshotDiff: snapshotDiff,
    parseNseQuote: parseNseQuote, parseBseHeader: parseBseHeader, parseBseSearch: parseBseSearch, parseIstStamp: parseIstStamp,
    isIsin: isIsin, isCodeLike: isCodeLike, knownName: knownName, stockName: stockName, stockLabel: stockLabel, needsName: needsName, setNameMap: setNameMap, KNOWN_NAMES: KNOWN_NAMES,
    capOf: capOf, CAP_LABEL: CAP_LABEL, CAP_ORDER: CAP_ORDER, CAP_COLOR: CAP_COLOR, setMfMap: setMfMap, normFolio: normFolio,
    parseDemat: parseDemat, dematFields: dematFields, fmtDemat: fmtDemat, dematFromText: dematFromText, dematMeta: dematMeta, migrateDemat: migrateDemat,
    accountDetails: accountDetails, matchAccount: matchAccount, accountPlan: accountPlan, applyAccountPlan: applyAccountPlan, ACCOUNT_FIELDS: ACCOUNT_FIELDS, titleWords: titleWords,
    MF_PLATFORMS: MF_PLATFORMS, canonPlatform: canonPlatform, mfPlatform: mfPlatform
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof window !== 'undefined' ? window : this);
