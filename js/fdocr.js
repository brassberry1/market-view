/* Dugar Portfolio - image preparation for the FD receipt scanner (pure pixel functions, no DOM).
 * Works in the browser (window.FdOcr) and in node (module.exports).
 * 2.9.0: phone screenshots of bank advices are small and the values are light grey italic, which tesseract
 * skips on the raw image. Before OCR the picture is upscaled (2-3x), turned to grey, its contrast stretched and
 * then either darkened (light grey -> black) or thresholded to black / white. */
(function (root) {
  'use strict';
  // how much to scale an image before OCR: small screenshots up to 3x, big photos down; long side <= 4800 px
  function scaleFor(w, h) {
    var short = Math.min(w, h) || 1, long = Math.max(w, h) || 1;
    var s = 2200 / short;
    if (s > 3) s = 3; if (s < 0.4) s = 0.4;
    if (long * s > 4800) s = 4800 / long;
    return s;
  }
  // rgba: Uint8ClampedArray / Buffer (ImageData.data), changed in place to grey.
  // opts.mode: 'stretch' (grey + contrast stretch + darken light grey) or 'binary' (threshold opts.thr, default 215)
  function prep(rgba, w, h, opts) {
    opts = opts || {};
    var n = w * h, g = new Uint8Array(n), hist = new Array(256), i, v;
    for (i = 0; i < 256; i++) hist[i] = 0;
    for (i = 0; i < n; i++) { v = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) | 0; if (rgba[i * 4 + 3] < 128) v = 255; g[i] = v; hist[v]++; }
    // contrast stretch between the 1st and 99.5th percentile
    var lo = 0, hi = 255, acc = 0;
    for (i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.01) { lo = i; break; } }
    acc = 0;
    for (i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.005) { hi = i; break; } }
    if (hi - lo < 40) { lo = Math.max(0, hi - 40); }
    var span = Math.max(1, hi - lo), thr = opts.thr || 215, mode = opts.mode || 'stretch', gamma = opts.gamma || 2.2;
    var lut = new Uint8Array(256);
    for (i = 0; i < 256; i++) {
      var s = (i - lo) * 255 / span; if (s < 0) s = 0; if (s > 255) s = 255;
      if (mode === 'binary') s = s < thr ? 0 : 255;
      else s = s >= 245 ? 255 : 255 * Math.pow(s / 255, gamma);   // light grey (180-230) -> mid / dark grey
      lut[i] = s | 0;
    }
    for (i = 0; i < n; i++) { v = lut[g[i]]; rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255; }
    return rgba;
  }
  // count of the main FD fields a parse result has (used to decide whether another OCR pass is worth it)
  function fieldScore(r) {
    if (!r) return 0;
    var k = 0;
    ['bank', 'holder', 'fdNo', 'rate', 'startDate', 'maturityDate'].forEach(function (f) { if (r[f]) k++; });
    if (r.principal > 0 && !r.principalDerived) k++;
    if (r.maturityAmount > 0) k++;
    return k;
  }
  // FD table on the receipt: find the header words (TDR / FD a/c no, Tenure, Interest Rate, Principal, Value Date,
  // Maturity Date, Maturity Value) in tesseract's word boxes and return the box of the value row below it, with
  // one box per column (cut half-way between header words), so each cell can be read on its own.
  // words: [{text, bbox:{x0,y0,x1,y1}}]
  var HEAD = [/^(tdr|fdr?|a\/?c|acc|account)/i, /^tenure|^period/i, /^interest|^rate|^roi/i, /^principal|^deposit|^amount/i, /^value|^start|^issue/i, /^maturity|^due/i];
  function tableRowBoxes(words, imgW, imgH) {
    var hs = (words || []).filter(function (w) { return w && w.bbox && HEAD.some(function (re) { return re.test(String(w.text || '').replace(/[^a-z\/]/ig, '')); }); });
    if (hs.length < 3) return null;
    // the header line: the y band holding the most header words
    var best = null;
    hs.forEach(function (a) {
      var hgt = a.bbox.y1 - a.bbox.y0, band = hs.filter(function (b) { return Math.abs((b.bbox.y0 + b.bbox.y1) / 2 - (a.bbox.y0 + a.bbox.y1) / 2) <= hgt * 1.6; });
      var kinds = {}; band.forEach(function (b) { HEAD.forEach(function (re, k) { if (re.test(String(b.text).replace(/[^a-z\/]/ig, ''))) kinds[k] = 1; }); });
      var nk = Object.keys(kinds).length;
      if (!best || nk > best.nk) best = { nk: nk, band: band, h: hgt };
    });
    if (!best || best.nk < 3) return null;
    var band = best.band.slice().sort(function (a, b) { return a.bbox.x0 - b.bbox.x0; });
    // merge words that belong to the same column header (e.g. "Interest" "Rate"; "Maturity" over "Date")
    var cols = [];
    band.forEach(function (w) { var last = cols[cols.length - 1]; if (last && w.bbox.x0 - last.x1 < best.h * 0.8 && !(/^maturity/i.test(w.text) && /^maturity/i.test(last.text))) { last.x1 = Math.max(last.x1, w.bbox.x1); } else cols.push({ x0: w.bbox.x0, x1: w.bbox.x1, text: w.text }); });
    var bottom = Math.max.apply(null, band.map(function (w) { return w.bbox.y1; }));
    var top = bottom + best.h * 0.9, hgtRow = best.h * 2.4;
    // the header of a two-line cell ("Principal / Amt") ends lower: start the row under the lowest header word near the band
    (words || []).forEach(function (w) { if (w.bbox && w.bbox.y0 > bottom && w.bbox.y0 < bottom + best.h * 0.8 && /^(amt|date|value|no\.?)$/i.test(String(w.text).trim())) top = Math.max(top, w.bbox.y1 + best.h * 0.3); });
    var boxes = cols.map(function (c, i) {
      var x0 = i ? (cols[i - 1].x1 + c.x0) / 2 : Math.max(0, c.x0 - best.h * 2);
      var x1 = i < cols.length - 1 ? (c.x1 + cols[i + 1].x0) / 2 : Math.min(imgW || 1e9, c.x1 + best.h * 3);
      return { x: Math.round(x0), y: Math.round(top), w: Math.round(x1 - x0), h: Math.round(Math.min(hgtRow, (imgH || 1e9) - top)), head: c.text };
    });
    var x0 = boxes[0].x, x1 = boxes[boxes.length - 1].x + boxes[boxes.length - 1].w;
    return { row: { x: x0, y: Math.round(top), w: x1 - x0, h: Math.round(hgtRow) }, cells: boxes };
  }


  // copy of a rectangle of an RGBA buffer (optionally scaled up by an integer factor, nearest-free bilinear)
  function crop(rgba, w, h, box, k) {
    k = k || 1;
    var x0 = Math.max(0, box.x | 0), y0 = Math.max(0, box.y | 0), x1 = Math.min(w, (box.x + box.w) | 0), y1 = Math.min(h, (box.y + box.h) | 0);
    var cw = Math.max(1, x1 - x0), ch = Math.max(1, y1 - y0), ow = cw * k, oh = ch * k, out = new Uint8ClampedArray(ow * oh * 4);
    for (var y = 0; y < oh; y++) {
      var sy = y0 + Math.min(ch - 1, (y + 0.5) / k - 0.5), fy = Math.max(0, sy - Math.floor(sy)), ya = Math.max(y0, Math.floor(sy)), yb = Math.min(y1 - 1, ya + 1);
      for (var x = 0; x < ow; x++) {
        var sx = x0 + Math.min(cw - 1, (x + 0.5) / k - 0.5), fx = Math.max(0, sx - Math.floor(sx)), xa = Math.max(x0, Math.floor(sx)), xb = Math.min(x1 - 1, xa + 1);
        for (var c = 0; c < 4; c++) {
          var a = rgba[(ya * w + xa) * 4 + c], b = rgba[(ya * w + xb) * 4 + c], d = rgba[(yb * w + xa) * 4 + c], e = rgba[(yb * w + xb) * 4 + c];
          out[(y * ow + x) * 4 + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy;
        }
      }
    }
    return { data: out, w: ow, h: oh };
  }
  // vertical table borders inside a horizontal band (y0..y1): x positions where nearly the whole band is dark.
  // Returns the cells between borders (each at least minW wide) as boxes.
  function bandCells(rgba, w, h, y0, y1, minW) {
    y0 = Math.max(0, y0 | 0); y1 = Math.min(h, y1 | 0);
    var bh = y1 - y0, dark = [], x, y;
    if (bh < 4) return [];
    for (x = 0; x < w; x++) {
      var n = 0;
      for (y = y0; y < y1; y++) { var i = (y * w + x) * 4; if (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2] < 140) n++; }
      dark.push(n >= bh * 0.75);
    }
    var lines = [], run = -1;
    for (x = 0; x <= w; x++) { if (x < w && dark[x]) { if (run < 0) run = x; } else if (run >= 0) { lines.push((run + x - 1) / 2); run = -1; } }
    var cells = [];
    minW = minW || 12;
    for (var k = 1; k < lines.length; k++) if (lines[k] - lines[k - 1] >= minW) cells.push({ x: Math.round(lines[k - 1] + 3), y: y0, w: Math.round(lines[k] - lines[k - 1] - 6), h: bh });
    return cells;
  }
  // the value row of the FD table in tesseract's lines: a line with a tenure (456 days / 12 months / 1 year)
  // or two dates or a long account number followed by more values. Returns its box widened to the page.
  function valueRowLine(lines) {
    var best = null;
    (lines || []).forEach(function (l) {
      var t = String(l.text || ''), sc = 0;
      if (/\b\d{1,4}\s*(d[a-z]{1,3}s?|months?|years?|yrs?)\b/i.test(t)) sc += 2;
      if ((t.match(/\b(19|20)\d\d[-\/.]?\d\d[-\/.]?\d\d\b|\b\d\d[-\/.]\d\d[-\/.](19|20)\d\d\b/g) || []).length >= 2) sc += 2;
      if (/^\W*\d[\d ]{9,18}\d/.test(t)) sc += 1;
      if (/(terms|conditions|deposit\s*will|interest\s*on)/i.test(t)) sc = 0;
      if (sc >= 2 && (!best || sc > best.sc)) best = { sc: sc, bbox: l.bbox, text: t };
    });
    return best;
  }

  var FdOcr = { crop: crop, bandCells: bandCells, valueRowLine: valueRowLine, scaleFor: scaleFor, prep: prep, fieldScore: fieldScore, tableRowBoxes: tableRowBoxes };
  if (typeof module !== 'undefined' && module.exports) module.exports = FdOcr;
  else root.FdOcr = FdOcr;
})(typeof window !== 'undefined' ? window : this);
