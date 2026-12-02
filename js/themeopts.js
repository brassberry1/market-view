/* Dugar MarketView - 2.13.0 (+2.13.1 fonts) appearance options shown in Settings > Theme (font, pattern, card style, corners,
 * desktop sidebar). Pure data + helpers, browser (window.ThemeOpts) and Node (module.exports) compatible.
 * Every option is stored in S.settings; '' always means "what the colour theme does". */
(function (root) {
  'use strict';
  // [id, label, short description, CSS font-family stack or null for the theme's own font]
  var FONTS = [
    ['', 'Theme default', 'The font that comes with the colour theme', null],
    ['system', 'System', 'Your phone or computer font', 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif'],
    ['poppins', 'Poppins', 'Round geometric (Atom, Blossom)', '"DP Poppins", "Poppins", system-ui, sans-serif'],
    ['montserrat', 'Montserrat', 'Bold geometric (Gadget, Cobalt)', '"DP Montserrat", "Montserrat", system-ui, sans-serif'],
    ['inter', 'Inter', 'Recommended · crisp, even-width numbers', '"DP Inter", "Inter", system-ui, sans-serif'],
    ['roboto', 'Roboto', 'Android standard, tidy tabular numbers', '"DP Roboto", "Roboto", system-ui, sans-serif'],
    ['plex', 'IBM Plex Sans', 'Banking-style, numbers line up', '"DP IBM Plex Sans", "IBM Plex Sans", system-ui, sans-serif'],
    ['jakarta', 'Plus Jakarta Sans', 'Modern fintech, clear digits', '"DP Plus Jakarta Sans", "Plus Jakarta Sans", system-ui, sans-serif'],
    ['sourcesans', 'Source Sans 3', 'Calm and compact for long tables', '"DP Source Sans 3", "Source Sans 3", system-ui, sans-serif'],
    ['mukta', 'Mukta', 'Hindi + English, friendly numbers', '"DP Mukta", "Mukta", "Noto Sans Devanagari", system-ui, sans-serif'],
    ['notodeva', 'Noto Sans Devanagari', 'Hindi + English, very clear', '"DP Noto Sans Devanagari", "Noto Sans Devanagari", system-ui, sans-serif'],
    ['nunito', 'Nunito', 'Soft rounded letters', '"DP Nunito", "Nunito", system-ui, sans-serif'],
    ['dmsans', 'DM Sans', 'Clean modern fintech', '"DP DM Sans", "DM Sans", system-ui, sans-serif'],
    ['outfit', 'Outfit', 'Friendly display type', '"DP Outfit", "Outfit", system-ui, sans-serif'],
    ['manrope', 'Manrope', 'Compact modern grotesk', '"DP Manrope", "Manrope", system-ui, sans-serif'],
    ['lora', 'Lora', 'Elegant serif', '"DP Lora", "Lora", Georgia, "Times New Roman", serif'],
    ['mono', 'JetBrains Mono', 'Monospace, numbers line up', '"DP JetBrains Mono", "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace'],
    ['serif', 'Classic serif', 'Georgia / Times style', 'Georgia, "Times New Roman", "Noto Serif", serif'],
    ['rounded', 'Rounded system', 'Apple / Android rounded UI font', 'ui-rounded, "SF Pro Rounded", "DP Nunito", system-ui, sans-serif']
  ];
  var PATTERNS = [
    ['', 'None', 'Plain theme background'],
    ['dots', 'Dots', 'Fine dot grid'],
    ['grid', 'Grid', 'Graph-paper lines'],
    ['lines', 'Lines', 'Diagonal pin-stripes'],
    ['waves', 'Waves', 'Soft scallops'],
    ['checks', 'Checks', 'Small diamonds'],
    ['glow', 'Glow', 'Accent-colour light spots']
  ];
  var STYLES = [
    ['', 'Theme default', 'Cards as the theme draws them'],
    ['flat', 'Flat', 'No shadows, clean blocks'],
    ['outline', 'Outlined', 'Thin border, no shadow'],
    ['raised', 'Raised', 'Deeper shadow, floating cards'],
    ['glass', 'Glass', 'Frosted, see-through cards'],
    ['soft', 'Soft 3D', 'Pillowy light-and-shadow edges']
  ];
  var CORNERS = [
    ['', 'Theme default'],
    ['sharp', 'Square'],
    ['round', 'Rounded'],
    ['pill', 'Extra round']
  ];
  var SIDE_TONES = [['', 'Follow theme'], ['light', 'Light'], ['dark', 'Dark']];
  var SIDEBARS = [['full', 'Expanded', 'Icons with labels'], ['rail', 'Icon rail', 'Slim icons only, labels on hover']];

  function find(list, v) { for (var i = 0; i < list.length; i++) if (list[i][0] === v) return list[i]; return list[0]; }
  function valid(list, v) { return find(list, v || '')[0]; }
  // keep only known values (imported / restored / older state); returns true when something changed
  function sanitize(st) {
    if (!st || typeof st !== 'object') return false;
    var changed = false;
    [['font', FONTS], ['pattern', PATTERNS], ['cardStyle', STYLES], ['corners', CORNERS], ['sideTone', SIDE_TONES]].forEach(function (k) {
      if (st[k[0]] === undefined) return;
      var v = valid(k[1], typeof st[k[0]] === 'string' ? st[k[0]] : '');
      if (v !== st[k[0]]) { st[k[0]] = v; changed = true; }
    });
    if (st.sidebar !== undefined && st.sidebar !== 'full' && st.sidebar !== 'rail') { st.sidebar = 'full'; changed = true; }
    return changed;
  }
  // what to put on <html>: font stack ('' = theme) and the data-* attributes
  function appearance(st) {
    st = st || {};
    return {
      font: find(FONTS, st.font || '')[3] || '',
      pattern: valid(PATTERNS, st.pattern),
      cardStyle: valid(STYLES, st.cardStyle),
      corners: valid(CORNERS, st.corners),
      sideTone: valid(SIDE_TONES, st.sideTone),
      sidebar: st.sidebar === 'rail' ? 'rail' : 'full'
    };
  }
  var api = { FONTS: FONTS, PATTERNS: PATTERNS, STYLES: STYLES, CORNERS: CORNERS, SIDE_TONES: SIDE_TONES, SIDEBARS: SIDEBARS, find: find, sanitize: sanitize, appearance: appearance };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ThemeOpts = api;
})(typeof window !== 'undefined' ? window : null);
