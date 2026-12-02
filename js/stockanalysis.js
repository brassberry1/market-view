/* Daily-price indicators and public Screener fundamentals for Stock Analysis. */
(function (root) {
  'use strict';

  function finite(n) { return typeof n === 'number' && isFinite(n); }
  function number(s) {
    var n = parseFloat(String(s || '').replace(/,/g, '').replace(/%$/, '').trim());
    return isFinite(n) ? n : NaN;
  }
  function parseChart(input) {
    var j = typeof input === 'string' ? JSON.parse(input) : input;
    var r = j && j.chart && j.chart.result && j.chart.result[0];
    if (!r) throw new Error((j && j.chart && j.chart.error && j.chart.error.description) || 'No chart data');
    var m = r.meta || {}, q = r.indicators && r.indicators.quote && r.indicators.quote[0] || {};
    var ts = r.timestamp || [], bars = [];
    for (var i = 0; i < ts.length; i++) {
      var b = { time: ts[i] * 1000, open: q.open && q.open[i], high: q.high && q.high[i], low: q.low && q.low[i], close: q.close && q.close[i] };
      if (!finite(b.time) || !finite(b.open) || !finite(b.high) || !finite(b.low) || !finite(b.close)) continue;
      if (b.open <= 0 || b.close <= 0 || b.high < b.low) continue;
      bars.push(b);
    }
    if (!bars.length) throw new Error('No complete daily candles in chart data');
    return { symbol: m.symbol || '', name: m.longName || m.shortName || m.symbol || '', currency: m.currency || '', price: finite(m.regularMarketPrice) ? m.regularMarketPrice : bars[bars.length - 1].close, time: finite(m.regularMarketTime) ? m.regularMarketTime * 1000 : bars[bars.length - 1].time, bars: bars };
  }
  function sma(values, period) {
    var out = [], sum = 0;
    for (var i = 0; i < values.length; i++) {
      sum += values[i];
      if (i >= period) sum -= values[i - period];
      out.push(i >= period - 1 ? sum / period : NaN);
    }
    return out;
  }
  function rsi(values, period) {
    if (values.length <= period) return NaN;
    var gain = 0, loss = 0, i;
    for (i = 1; i <= period; i++) {
      var d = values[i] - values[i - 1];
      gain += Math.max(0, d); loss += Math.max(0, -d);
    }
    var avgGain = gain / period, avgLoss = loss / period;
    for (i = period + 1; i < values.length; i++) {
      d = values[i] - values[i - 1];
      avgGain = (avgGain * (period - 1) + Math.max(0, d)) / period;
      avgLoss = (avgLoss * (period - 1) + Math.max(0, -d)) / period;
    }
    return avgLoss === 0 ? (avgGain === 0 ? 50 : 100) : 100 - 100 / (1 + avgGain / avgLoss);
  }
  function isoWeek(time) {
    var d = new Date(time), day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    var year = d.getUTCFullYear(), start = new Date(Date.UTC(year, 0, 1));
    return year + '-' + Math.ceil((((d - start) / 86400000) + 1) / 7);
  }
  function weeklyCloses(bars) {
    var out = [], key = '';
    bars.forEach(function (b) {
      var k = isoWeek(b.time);
      if (k !== key) { out.push(b.close); key = k; }
      else out[out.length - 1] = b.close;
    });
    return out;
  }
  function candlePatterns(bars, support, resistance) {
    var n = bars.length, c = bars[n - 1], p = bars[n - 2], p2 = bars[n - 3], out = [];
    if (!c || !p) return out;
    var range = c.high - c.low, body = Math.abs(c.close - c.open);
    var upper = c.high - Math.max(c.open, c.close), lower = Math.min(c.open, c.close) - c.low;
    var up = c.close >= c.open, prevDown = p.close < p.open, prevUp = p.close > p.open;
    var nearSupport = finite(support) && c.low <= support * 1.03;
    var nearResistance = finite(resistance) && c.high >= resistance * .97;
    function add(name, side, level) { out.push({ name: name, side: side, level: level }); }
    if (range > 0 && body / range <= .1) add('Doji', 'neutral', nearSupport ? 'support' : (nearResistance ? 'resistance' : ''));
    if (prevDown && up && c.open <= p.close && c.close >= p.open) add('Bullish engulfing', 'bullish', nearSupport ? 'support' : '');
    if (prevUp && !up && c.open >= p.close && c.close <= p.open) add('Bearish engulfing', 'bearish', nearResistance ? 'resistance' : '');
    if (range > 0 && body > 0 && lower >= body * 2 && upper <= body * .8 && nearSupport) add('Hammer near support', 'bullish', 'support');
    if (range > 0 && body > 0 && upper >= body * 2 && lower <= body * .8 && nearResistance) add('Shooting star near resistance', 'bearish', 'resistance');
    if (p2) {
      var p2body = Math.abs(p2.close - p2.open), pbody = Math.abs(p.close - p.open);
      var smallMiddle = pbody <= p2body * .5;
      if (p2.close < p2.open && smallMiddle && up && c.close > (p2.open + p2.close) / 2) add('Morning star', 'bullish', nearSupport ? 'support' : '');
      if (p2.close > p2.open && smallMiddle && !up && c.close < (p2.open + p2.close) / 2) add('Evening star', 'bearish', nearResistance ? 'resistance' : '');
    }
    return out;
  }
  function analyzeChart(input) {
    var data = parseChart(input), bars = data.bars;
    var closes = bars.map(function (b) { return b.close; });
    var ma20s = sma(closes, 20), ma50s = sma(closes, 50), ma200s = sma(closes, 200);
    var last = bars.length - 1, price = data.price;
    var ma20 = ma20s[last], ma50 = ma50s[last], ma200 = ma200s[last];
    var alignment = finite(ma200) && price > ma20 && ma20 > ma50 && ma50 > ma200 ? 'Bullish' :
      (finite(ma200) && price < ma20 && ma20 < ma50 && ma50 < ma200 ? 'Bearish' : 'Mixed');
    var cross = '';
    for (var i = Math.max(1, last - 20); i <= last; i++) {
      if (!finite(ma50s[i - 1]) || !finite(ma200s[i - 1]) || !finite(ma50s[i]) || !finite(ma200s[i])) continue;
      if (ma50s[i - 1] <= ma200s[i - 1] && ma50s[i] > ma200s[i]) cross = 'Golden cross within the last 20 sessions';
      if (ma50s[i - 1] >= ma200s[i - 1] && ma50s[i] < ma200s[i]) cross = 'Death cross within the last 20 sessions';
    }
    var recent = bars.slice(Math.max(0, last - 20), last);
    var support = recent.length ? Math.min.apply(null, recent.map(function (b) { return b.low; })) : NaN;
    var resistance = recent.length ? Math.max.apply(null, recent.map(function (b) { return b.high; })) : NaN;
    var dailyRsi = rsi(closes, 14), weeklyRsi = rsi(weeklyCloses(bars), 14);
    var twentyMove = closes.length > 20 ? price / closes[closes.length - 21] - 1 : NaN;
    return {
      symbol: data.symbol, name: data.name, currency: data.currency, price: price, time: data.time,
      bars: bars, ma20: ma20, ma50: ma50, ma200: ma200, alignment: alignment, cross: cross,
      dailyRsi: dailyRsi, weeklyRsi: weeklyRsi, support: support, resistance: resistance,
      patterns: candlePatterns(bars, support, resistance), twentyMove: twentyMove
    };
  }
  function screenerText(input) {
    var text = String(input || '');
    if (!/<[a-z][\s\S]*>/i.test(text)) return text;
    return text
      .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
      .replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article|\/ul|\/ol)\b[^>]*>/gi, '\n')
      .replace(/<(?:td|th)\b[^>]*>/gi, '|')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
  }
  function pipeCells(line) {
    var cells = line.split('|').map(function (v) { return v.trim(); });
    if (cells[0] === '') cells.shift();
    if (cells[cells.length - 1] === '') cells.pop();
    return cells;
  }
  function parseFundamentals(text) {
    text = screenerText(text);
    var lines = text.split(/\r?\n/), peMatch = text.match(/\bStock P\/E\s+([\d,]+(?:\.\d+)?)/i), eps = [];
    for (var i = 0; i < lines.length; i++) {
      if (!/\|\s*EPS in Rs\s*\|/i.test(lines[i])) continue;
      var row = pipeCells(lines[i]);
      for (var j = i - 1; j >= Math.max(0, i - 4); j--) {
        var dates = pipeCells(lines[j]);
        if (dates.length !== row.length || dates.filter(function (v) { return /^Mar \d{4}$/.test(v); }).length < 3 || dates.some(function (v) { return /^(Sep|Jun|Dec) \d{4}$/.test(v); })) continue;
        dates.forEach(function (label, k) {
          var m = label.match(/^Mar (\d{4})$/), v = number(row[k]);
          if (m && finite(v) && v > 0) eps.push({ year: +m[1], value: v });
        });
        break;
      }
      if (eps.length) break;
    }
    function lineValue(pattern) {
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].replace(/^\s*\|+|\|+\s*$/g, '').trim();
        if (!pattern.test(line)) continue;
        var parts = line.split('|').map(function (v) { return v.trim(); }).filter(Boolean);
        for (var j = parts.length - 1; j >= 0; j--) {
          var m = parts[j].match(/[-+]?(?:₹|Rs\.?)?\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:Cr|Crore|Lakh|%))?/i);
          if (m) return m[0].trim();
        }
        var rest = line.replace(pattern, '').trim();
        if (rest) {
          var mr = rest.match(/[-+]?(?:₹|Rs\.?)?\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:Cr|Crore|Lakh|%))?/i);
          if (mr) return mr[0].trim();
        }
      }
      return '';
    }
    function field(pattern) {
      var v = lineValue(pattern);
      return v ? v : '';
    }
    var epsGrowth = '';
    if (eps.length >= 2) {
      var first = eps[0].value, latest = eps[eps.length - 1].value;
      if (first > 0 && latest > 0) epsGrowth = ((Math.pow(latest / first, 1 / (eps.length - 1)) - 1) * 100).toFixed(1) + '%';
    }
    return {
      pe: peMatch ? number(peMatch[1]) : NaN, eps: eps,
      fields: {
        marketCap: field(/market cap/i), bookValue: field(/book value/i), highLow: field(/high\s*\/\s*low|52 week high|52 week low/i),
        dividendYield: field(/dividend yield/i), faceValue: field(/face value/i), roce: field(/\broce\b/i),
        roe: field(/\broe\b/i), epsLastYear: eps.length > 1 ? eps[eps.length - 2].value : '', epsGrowth5y: epsGrowth,
        grahamNumber: field(/graham number/i), debtEquity: field(/debt to equity|debt-equity/i),
        industryPe: field(/industry pe/i), promoterHolding: field(/promoter holding/i),
        fiiHolding: field(/(?:fii|fpi) holding/i), diiHolding: field(/dii holding/i)
      }
    };
  }
  function historicalPeAverage(fundamentals, bars, now) {
    var year = new Date(now || Date.now()).getUTCFullYear(), rows = [];
    (fundamentals.eps || []).forEach(function (e) {
      if (e.year < year - 4 || e.year > year) return;
      var target = Date.UTC(e.year, 2, 31), best = null, delta = Infinity;
      bars.forEach(function (b) {
        var d = Math.abs(b.time - target);
        if (d < delta) { delta = d; best = b; }
      });
      if (best && delta <= 8 * 86400000 && e.value > 0) rows.push({ year: e.year, pe: best.close / e.value });
    });
    return rows.length >= 3 ? { average: rows.reduce(function (s, r) { return s + r.pe; }, 0) / rows.length, years: rows } : null;
  }
  function hasHistoricalPeAverage(fundamentals) {
    return !!(fundamentals && fundamentals.peHistory && finite(fundamentals.peHistory.average));
  }
  function scoreLabel(score) {
    if (!finite(score) || score < 0 || score > 9 || Math.floor(score) !== score) return '';
    return score >= 7 ? 'Strong fundamentals' : (score >= 4 ? 'Average / stable' : 'Weak fundamentals');
  }

  var api = { parseChart: parseChart, analyzeChart: analyzeChart, parseFundamentals: parseFundamentals, historicalPeAverage: historicalPeAverage, hasHistoricalPeAverage: hasHistoricalPeAverage, scoreLabel: scoreLabel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.StockAnalysis = api;
})(typeof window !== 'undefined' ? window : null);
