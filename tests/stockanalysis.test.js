'use strict';
var assert = require('assert');
var SA = require('../js/stockanalysis.js');

function chart(closes) {
  var timestamps = [], opens = [], highs = [], lows = [], values = [];
  closes.forEach(function (c, i) {
    timestamps.push(Math.floor((Date.UTC(2025, 0, 1) + i * 86400000) / 1000));
    opens.push(c - 1); highs.push(c + 2); lows.push(c - 2); values.push(c);
  });
  return { chart: { result: [{
    meta: { symbol: 'TEST.NS', longName: 'Test Ltd', currency: 'INR', regularMarketPrice: closes[closes.length - 1] },
    timestamp: timestamps, indicators: { quote: [{ open: opens, high: highs, low: lows, close: values }] }
  }] } };
}
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + ': ' + e.message); process.exitCode = 1; } }

check('daily averages, RSI and trend alignment', function () {
  var closes = Array.from({ length: 220 }, function (_, i) { return 100 + i; });
  var a = SA.analyzeChart(chart(closes));
  assert.strictEqual(a.name, 'Test Ltd');
  assert.strictEqual(a.alignment, 'Bullish');
  assert.strictEqual(a.ma20, 309.5);
  assert.strictEqual(a.ma50, 294.5);
  assert.strictEqual(a.ma200, 219.5);
  assert.strictEqual(a.dailyRsi, 100);
  assert.strictEqual(a.weeklyRsi, 100);
});
check('flat and falling RSI edge cases', function () {
  var flat = SA.analyzeChart(chart(Array(30).fill(10)));
  var down = SA.analyzeChart(chart(Array.from({ length: 30 }, function (_, i) { return 30 - i; })));
  assert.strictEqual(flat.dailyRsi, 50);
  assert.strictEqual(down.dailyRsi, 0);
});
check('engulfing and doji patterns include nearby levels', function () {
  var engulfing = chart(Array(30).fill(100));
  var q = engulfing.chart.result[0].indicators.quote[0];
  q.open[28] = 105; q.close[28] = 100; q.high[28] = 106; q.low[28] = 99;
  q.open[29] = 99; q.close[29] = 106; q.high[29] = 107; q.low[29] = 98;
  var pattern = SA.analyzeChart(engulfing).patterns[0];
  assert.strictEqual(pattern.name, 'Bullish engulfing');
  assert.strictEqual(pattern.level, 'support');

  var doji = chart(Array(30).fill(100));
  q = doji.chart.result[0].indicators.quote[0];
  q.open[29] = 100; q.close[29] = 100; q.high[29] = 101; q.low[29] = 99;
  pattern = SA.analyzeChart(doji).patterns[0];
  assert.strictEqual(pattern.name, 'Doji');
  assert.strictEqual(pattern.side, 'neutral');
});
check('missing or invalid chart data is rejected', function () {
  assert.throws(function () { SA.parseChart('{}'); }, /No chart data/);
  assert.throws(function () { SA.parseChart(chart(Array(2).fill(NaN))); }, /No complete daily candles/);
});
check('current P/E and fiscal-year EPS parse from Screener text', function () {
  var text = [
    '* Stock P/E 24.5',
    '|  | Mar 2022 | Mar 2023 | Mar 2024 | Mar 2025 | Mar 2026 | TTM |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    '| EPS in Rs | 2 | 3 | 4 | 5 | 6 | 7 |'
  ].join('\n');
  var f = SA.parseFundamentals(text);
  assert.strictEqual(f.pe, 24.5);
  assert.deepStrictEqual(f.eps, [
    { year: 2022, value: 2 }, { year: 2023, value: 3 }, { year: 2024, value: 4 },
    { year: 2025, value: 5 }, { year: 2026, value: 6 }
  ]);
});
check('current P/E and annual EPS parse from Screener HTML', function () {
  var html = '<ul><li>Stock P/E <span>24.5</span></li></ul>' +
    '<table><tr><th></th><th>Mar 2022</th><th>Mar 2023</th><th>Mar 2024</th></tr>' +
    '<tr><td>EPS in Rs</td><td>2</td><td>3</td><td>4</td></tr></table>';
  var f = SA.parseFundamentals(html);
  assert.strictEqual(f.pe, 24.5);
  assert.deepStrictEqual(f.eps, [
    { year: 2022, value: 2 }, { year: 2023, value: 3 }, { year: 2024, value: 4 }
  ]);
});
check('five-year P/E uses fiscal-year closing prices', function () {
  var eps = [2022, 2023, 2024, 2025, 2026].map(function (year) { return { year: year, value: 10 }; });
  var bars = eps.map(function (e) { return { time: Date.UTC(e.year, 2, 31), close: 200 }; });
  var average = SA.historicalPeAverage({ eps: eps }, bars, Date.UTC(2026, 11, 1));
  assert.strictEqual(average.years.length, 5);
  assert.strictEqual(average.average, 20);
});
check('missing historical P/E average is handled as unavailable', function () {
  assert.strictEqual(SA.historicalPeAverage({ eps: [] }, [], Date.UTC(2026, 11, 1)), null);
  assert.strictEqual(SA.hasHistoricalPeAverage({ pe: 24.5, peHistory: null }), false);
  assert.strictEqual(SA.hasHistoricalPeAverage({ pe: 24.5, peHistory: { average: 20 } }), true);
});
check('fundamental field labels are parsed without inventing values', function () {
  var text = [
    'Market Cap ₹ 12,345 Cr.',
    'Stock P/E 24.5',
    'Book Value 410',
    'High / Low ₹ 2,100 / ₹ 1,420',
    'Dividend Yield 1.2%',
    'Face Value 10',
    'ROCE 18%',
    'ROE 16%',
    'Graham Number 850',
    'Debt to equity 0.25',
    'Industry PE 22',
    'Promoter holding 55%',
    'FII holding 18%',
    'DII holding 12%'
  ].join('\n');
  var f = SA.parseFundamentals(text);
  assert.strictEqual(f.fields.marketCap, '₹ 12,345 Cr');
  assert.strictEqual(f.fields.roce, '18%');
  assert.strictEqual(f.fields.promoterHolding, '55%');
  assert.strictEqual(f.fields.industryPe, '22');
});
check('Piotroski score bands are bounded', function () {
  assert.strictEqual(SA.scoreLabel(9), 'Strong fundamentals');
  assert.strictEqual(SA.scoreLabel(4), 'Average / stable');
  assert.strictEqual(SA.scoreLabel(3), 'Weak fundamentals');
  assert.strictEqual(SA.scoreLabel(10), '');
});
if (!process.exitCode) console.log('all checks passed');
