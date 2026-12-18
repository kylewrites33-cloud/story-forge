// @ts-nocheck
/* The Kindle file's shared parts, copied as is from author-business System/Tools/sf.js (the Kindle section): curly quotes,
 * the stylesheet, the title page, the series pages, the cover size and the ready check, so the app's Make the Kindle file
 * and `sf compile --epub` make the same pages. Do not edit it here: change sf.js, then copy again with
 * `npm run sync-parser`. tests/kindle.test.ts checks the copy when the vault is checked out beside this repository. */
export const Kindle = (() => {
  const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ------------------------------------------------------------------ typography
  // Curly quotes, long dashes and one-character ellipses, put in as the file is made: the words in the vault never
  // change. Works on finished markup (XHTML or Word XML): only the text between tags changes, a tag like <em> is
  // see-through, and a block tag (a paragraph, a line break) starts the text afresh.
  const BLOCK = /^<\/?(?:p|div|h[1-6]|li|ol|ul|section|nav|body|br|w:p|w:br|w:tab)\b/i;
  const SPACE = (c) => !c || /\s/.test(c);
  const OPEN = /[([{“‘]/;
  const DASH = /[—–-]/;
  const WORD = /[\p{L}\p{N}]/u;
  // Words that start with an apostrophe for a dropped letter: 'em, 'til, 'cause, rock 'n' roll.
  const ELIDE = /^(?:em|tis|twas|til|cause|cos|cuz|bout|n|nuff|kay)(?![\p{L}])/iu;

  function dashes(t) {
    return t.replace(/(^|[^-])--(?!-)/g, '$1—').replace(/\.\s?\.\s?\.(?!\s?\.)/g, '…');
  }

  function smart(markup) {
    const parts = String(markup).split(/(<[^>]*>)/);
    for (let i = 0; i < parts.length; i += 2) {
      parts[i] = dashes(parts[i].replace(/&quot;|&#34;/g, '"').replace(/&#39;|&apos;|&#x27;/gi, "'"));
    }
    // The next character of text after part i, character j: '' at a block tag or the end.
    const next = (i, j) => {
      for (;;) {
        if (j < parts[i].length) return parts[i][j];
        i++;
        if (i >= parts.length) return '';
        if (i % 2) { if (BLOCK.test(parts[i])) return ''; i++; j = 0; if (i >= parts.length) return ''; continue; }
        j = 0;
      }
    };
    const ahead = (i, j) => { let s = ''; for (let k = 0; k < 12; k++) { const c = next(i, j + k); if (!c) break; s += c; } return s; };
    let before = '';
    for (let i = 0; i < parts.length; i++) {
      if (i % 2) { if (BLOCK.test(parts[i])) before = ''; continue; }
      const t = parts[i];
      if (t.indexOf('"') < 0 && t.indexOf("'") < 0) { before = (before + t).slice(-12); continue; }
      let out = '';
      for (let j = 0; j < t.length; j++) {
        const c = t[j];
        if (c !== '"' && c !== "'") { out += c; before = (before + c).slice(-12); continue; }
        const p = before.slice(-1), n = next(i, j + 1);
        let q;
        if (c === '"') {
          if (/\d'\d{1,2}$/.test(before)) q = '"'; // 5'10": feet and inches stay straight
          else if (SPACE(p) || OPEN.test(p)) q = SPACE(n) && SPACE(p) ? '”' : '“';
          else if (DASH.test(p)) q = SPACE(n) || /[.,;:!?)\]]/.test(n) ? '”' : '“';
          else q = '”';
        } else if (/\d/.test(p) && (/\d/.test(n) || (/(?:^|\s)\d+$/.test(before) && (SPACE(n) || n === '"')))) {
          q = "'"; // 5'10, 6' tall
        } else if (WORD.test(p)) q = '’';
        else if ((SPACE(p) || OPEN.test(p) || DASH.test(p)) && WORD.test(n)) {
          const rest = ahead(i, j + 1);
          q = /^\d\d(?:s\b|\b)/.test(rest) || ELIDE.test(rest) ? '’' : '‘';
        } else q = '’';
        out += q;
        before = (before + q).slice(-12);
      }
      parts[i] = out;
    }
    return parts.join('');
  }

  // ------------------------------------------------------------------ the stylesheet
  // Checked against Amazon's Kindle Publishing Guidelines 2026.3 (read 2026-11-14): body text keeps the reader's own
  // font, size, colour and justification; headings say their alignment (11.3.1); side margins and padding are percents
  // (11.3.5); page breaks are page-break-before (11.3.7). System screens look as they did in Kyle's Vellum file of Book 1
  // (Kyle, 2026-12-17: "system screen should look how it does in the latest Book 1 Vellum epub"): Vellum's left
  // Alignment Block with Inset, read from its stylesheet. A margin of 1.5em each side (the paragraph indent), 1.4em
  // above and below, every line flush left, a gap between parts of 1.4em, the title plain bold. No line, no shading,
  // no small caps, and nothing holds a screen on one page, so a long one splits at a page turn as in Vellum.
  const CSS = [
    'p{margin:0;text-indent:1.5em;}',
    'p.first,p.noindent{text-indent:0;}',
    'p.break{text-align:center;text-indent:0;margin:1em 0;}',
    'h1.chapter{text-align:center;font-weight:normal;margin:2em 0 1.5em;page-break-before:always;}',
    'h1.chapter .num{display:block;font-size:0.75em;letter-spacing:0.12em;text-transform:uppercase;}',
    'h1.chapter .ctitle{display:block;font-size:1.3em;margin-top:0.4em;}',
    'div.screen{margin:1.4em 1.5em;}',
    'div.screen p{text-indent:0;text-align:left;margin:0;}',
    'div.screen p.t{font-weight:bold;}',
    'div.screen p.sp{margin-top:1.4em;}',
    'section.titlepage{text-align:center;margin-top:25%;}',
    'section.titlepage h1{text-align:center;font-weight:normal;font-size:1.8em;margin:0 0 0.6em;}',
    'section.titlepage p{text-align:center;text-indent:0;}',
    'section.titlepage p.subtitle{font-style:italic;margin-bottom:1.2em;}',
    'section.titlepage p.series{font-size:0.9em;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:2.5em;}',
    'section.titlepage p.author{font-size:1.2em;}',
    'section.titlepage p.publisher{font-size:0.85em;margin-top:4em;}',
    'section.matter h2{text-align:center;font-weight:normal;margin:2em 0 1em;}',
    'section.matter p{margin-bottom:0.6em;}',
    'section.matter p.series{text-align:center;font-style:italic;margin-top:1.2em;}',
    'section.copyright{font-size:0.85em;margin-top:2em;}',
    'section.copyright p{margin-bottom:0.5em;}',
    'section.dedication,section.epigraph{text-align:center;margin-top:30%;}',
    'section.dedication p,section.epigraph p{text-align:center;}',
    'nav h2{text-align:center;font-weight:normal;}',
    'nav ol{list-style-type:none;padding-left:0;}',
    'nav li{margin:0.3em 0;}'
  ].join('\n') + '\n';

  // Kept for older callers: since 2026-12-17 every screen may split across pages, as in Vellum.
  const LONG_SCREEN = 8;

  // ------------------------------------------------------------------ the title page
  const WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const numberWord = (n) => {
    if (n !== Math.floor(n) || n < 0 || n > 99) return String(n);
    if (n < 20) return WORDS[n];
    return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + WORDS[n % 10] : '');
  };

  // The subtitle: `subtitle` on Book.md, or what follows "<title>:" in `long_title`.
  function subtitleOf(title, data) {
    const s = String((data && data.subtitle) || '').trim();
    if (s) return s;
    const long = String((data && data.long_title) || '').trim();
    const pre = String(title || '').trim() + ':';
    return long.toLowerCase().indexOf(pre.toLowerCase()) === 0 ? long.slice(pre.length).trim() : '';
  }

  // info: { title, subtitle, series, number, author, publisher, logo (the look's logo file name, or '') }
  function titlePage(info) {
    const line = (cls, t) => (t ? '<p class="' + cls + '">' + x(t) + '</p>' : '');
    const series = info.series ? info.series + (info.number != null ? ', Book ' + numberWord(info.number) : '') : '';
    const logo = info.logo ? '<p class="logo"><img src="' + x(info.logo) + '" alt="' + x(info.publisher || 'Publisher') + ' logo"/></p>' : '';
    return '<section class="titlepage" epub:type="titlepage"><h1>' + x(info.title) + '</h1>' + line('subtitle', info.subtitle) +
      line('series', series) + line('author', info.author) + line('publisher', info.publisher) + logo + '</section>';
  }

  // ------------------------------------------------------------------ the book look (Build 2, then Gull's styles)
  // One look per series (Kyle, 2026-11-14, Kindle plan Build 2), kept in the series' `Book Look.md`; a book may have its
  // own `Book Look.md` beside its Book.md, which wins whole (Gull, phase 2, 2026-12-18; Kyle, 2026-12-17: "build the app
  // as planned"). Fewer choices than Vellum, on purpose; each is a few lines of CSS a Kindle is documented to show
  // (Kindle Publishing Guidelines 2026.3: drop caps 11.3.6, small caps and borders in the supported CSS table, embedded
  // fonts). The body keeps the reader's own font, size and justification; only headings get a font of their own.
  // The defaults are the look the file had before.
  const LOOK_OPTIONS = {
    chapter_number: [['numeral', 'Chapter 3'], ['word', 'Chapter Three'], ['roman', 'Chapter III'], ['bare', '3'], ['none', 'No number']],
    heading_align: [['center', 'Centred'], ['left', 'Left']],
    heading_style: [['classic', 'Classic'], ['caps', 'Spaced capitals'], ['rule', 'With a line'], ['bold', 'Bold title']],
    heading_size: [['medium', 'Medium'], ['small', 'Small'], ['large', 'Large']],
    heading_font: [['body', 'The book\'s own'], ['cinzel', 'Cinzel'], ['cormorant', 'Cormorant'], ['fell', 'IM Fell'], ['baskerville', 'Baskerville'],
      ['playfair', 'Playfair'], ['josefin', 'Josefin Sans'], ['oswald', 'Oswald'], ['courier', 'Courier Prime']],
    first_paragraph: [['plain', 'Plain'], ['dropcap', 'Drop cap'], ['smallcaps', 'First words in small caps']],
    after_break: [['plain', 'Plain'], ['dropcap', 'Drop cap'], ['smallcaps', 'First words in small caps']],
    scene_break: [['stars', '* * *'], ['dots', '\u00b7 \u00b7 \u00b7'], ['line', 'A short line'], ['space', 'A blank space'], ['ornament', 'An ornament']],
    ornament: [['fleuron', '\u2766'], ['leaf', '\u2767'], ['diamonds', '\u25c6 \u25c6 \u25c6'], ['star', '\u2726'], ['flower', '\u2741'], ['lozenge', '\u2756'], ['picture', 'My own picture']],
    paragraphs: [['indented', 'Indented'], ['spaced', 'Spaced, no indent']],
    hyphenation: [['reader', 'As the reader\'s device does'], ['auto', 'On'], ['off', 'Off']]
  };
  const LOOK_DEFAULT = { chapter_number: 'numeral', heading_align: 'center', heading_style: 'classic', heading_size: 'medium', heading_font: 'body',
    first_paragraph: 'plain', after_break: 'plain', scene_break: 'stars', ornament: 'fleuron', paragraphs: 'indented', hyphenation: 'reader' };
  // Pictures the look can carry, each a file in the `Look/` folder beside the look's note (a name, not a path).
  const LOOK_PICTURES = ['heading_image', 'logo', 'break_image'];

  // The heading fonts: free fonts under the SIL Open Font License, kept in the vault's System/Look/Fonts/ with their
  // licences (Decision Ledger, 2026-12-18). Only headings and the title page use them; a font that is missing falls
  // back to the book's own.
  const FONTS = {
    cinzel: { family: 'Cinzel', file: 'Cinzel.ttf', generic: 'serif' },
    cormorant: { family: 'Cormorant Garamond', file: 'CormorantGaramond.ttf', generic: 'serif' },
    fell: { family: 'IM Fell English', file: 'IMFellEnglish.ttf', generic: 'serif' },
    baskerville: { family: 'Libre Baskerville', file: 'LibreBaskerville.ttf', generic: 'serif' },
    playfair: { family: 'Playfair Display', file: 'PlayfairDisplay.ttf', generic: 'serif' },
    josefin: { family: 'Josefin Sans', file: 'JosefinSans.ttf', generic: 'sans-serif' },
    oswald: { family: 'Oswald', file: 'Oswald.ttf', generic: 'sans-serif' },
    courier: { family: 'Courier Prime', file: 'CourierPrime.ttf', generic: 'monospace' }
  };
  const FONT_DIR = 'System/Look/Fonts/';
  // The ornaments are letters of a font (Noto Sans Symbols 2, cut to these few), so they take the reader's text colour
  // in dark mode, where a black picture would vanish.
  const ORNAMENT_FONT = { family: 'Gull Ornaments', file: 'GullOrnaments.ttf' };
  const ORNAMENT_TEXT = { fleuron: '\u2766', leaf: '\u2767', diamonds: '\u25c6 \u25c6 \u25c6', star: '\u2726', flower: '\u2741', lozenge: '\u2756' };

  // Named looks: one press sets every choice (Vellum's styles, in our own words; any choice can change after).
  const STYLES = [
    ['classic', 'Classic', 'Quiet and bookish: a small number over the title.', {}],
    ['quest', 'Quest', 'Carved capitals, a drop cap and a fleuron. For fantasy.',
      { heading_font: 'cinzel', heading_style: 'caps', heading_size: 'large', chapter_number: 'word', first_paragraph: 'dropcap', after_break: 'smallcaps', scene_break: 'ornament', ornament: 'fleuron' }],
    ['storybook', 'Storybook', 'An old printer\'s type, first words in small caps, a leaf.',
      { heading_font: 'fell', heading_size: 'large', chapter_number: 'word', first_paragraph: 'smallcaps', after_break: 'smallcaps', scene_break: 'ornament', ornament: 'leaf' }],
    ['elegant', 'Elegant', 'Tall Garamond, Roman numerals, three dots.',
      { heading_font: 'cormorant', heading_size: 'large', chapter_number: 'roman', first_paragraph: 'dropcap', scene_break: 'dots' }],
    ['heirloom', 'Heirloom', 'Baskerville with a line over the title and a flower.',
      { heading_font: 'baskerville', heading_style: 'rule', chapter_number: 'word', first_paragraph: 'smallcaps', scene_break: 'ornament', ornament: 'flower' }],
    ['romance', 'Romance', 'Playfair titles, a drop cap and a lozenge.',
      { heading_font: 'playfair', heading_size: 'large', chapter_number: 'word', first_paragraph: 'dropcap', scene_break: 'ornament', ornament: 'lozenge' }],
    ['modern', 'Modern', 'Clean capitals on the left, a plain number, a short line.',
      { heading_font: 'josefin', heading_align: 'left', heading_style: 'caps', chapter_number: 'bare', scene_break: 'line' }],
    ['bold', 'Bold', 'Tall heavy capitals, for thrillers and LitRPG.',
      { heading_font: 'oswald', heading_style: 'caps', heading_size: 'large', first_paragraph: 'smallcaps', scene_break: 'ornament', ornament: 'diamonds' }],
    ['typewriter', 'Typewriter', 'A typewriter\'s letters on the left, a blank space between scenes.',
      { heading_font: 'courier', heading_align: 'left', heading_style: 'bold', scene_break: 'space' }],
    ['minimal', 'Minimal', 'No number, just the title, and a star.',
      { chapter_number: 'none', heading_size: 'large', scene_break: 'ornament', ornament: 'star' }]
  ].map(([key, name, about, values]) => ({ key, name, about, values: Object.assign({}, LOOK_DEFAULT, values) }));

  // A Book Look note's properties as a whole look: anything missing or unknown is the default. `style` names the named
  // look it started from (or 'custom'); the pictures are file names in the look's Look/ folder.
  function lookOf(data) {
    const out = {};
    Object.keys(LOOK_DEFAULT).forEach((k) => {
      const v = String((data && data[k]) || '').trim();
      out[k] = LOOK_OPTIONS[k].some((o) => o[0] === v) ? v : LOOK_DEFAULT[k];
    });
    const st = String((data && data.style) || '').trim();
    out.style = STYLES.some((s) => s.key === st) ? st : 'custom';
    LOOK_PICTURES.forEach((k) => {
      const v = String((data && data[k]) || '').trim();
      out[k] = /^[^/\\]+\.(png|jpe?g)$/i.test(v) ? v : '';
    });
    return out;
  }

  // The name a picture of the look takes in the book.
  const pictureName = (k, file) => 'look-' + k.replace('_image', '').replace('_', '-') + (/\.png$/i.test(file) ? '.png' : '.jpg');

  // The files a look needs, as vault paths, and the names they take in the book. `folder` is the folder of the look's
  // note (the series' or the book's). key: font, ornaments, heading_image, logo, break_image.
  function lookAssets(look, folder) {
    const l = Object.assign({}, LOOK_DEFAULT, look || {}), out = [];
    const f = FONTS[l.heading_font];
    if (f) out.push({ key: 'font', path: FONT_DIR + f.file, name: 'fonts/' + f.file, type: 'font/ttf' });
    if (l.scene_break === 'ornament' && l.ornament !== 'picture') out.push({ key: 'ornaments', path: FONT_DIR + ORNAMENT_FONT.file, name: 'fonts/' + ORNAMENT_FONT.file, type: 'font/ttf' });
    LOOK_PICTURES.forEach((k) => {
      if (!l[k] || (k === 'break_image' && !(l.scene_break === 'ornament' && l.ornament === 'picture'))) return;
      out.push({ key: k, path: (folder ? folder + '/' : '') + 'Look/' + l[k], name: pictureName(k, l[k]), type: /\.png$/i.test(l[k]) ? 'image/png' : 'image/jpeg' });
    });
    return out;
  }

  // The look as the book can be made with what was found: a missing font is the book's own, a missing picture is left
  // out, and a missing ornament picture is the fleuron. `found` lists the keys of lookAssets that were read.
  function lookReady(look, found) {
    const l = Object.assign({}, LOOK_DEFAULT, look || {}), has = (k) => (found || []).indexOf(k) >= 0;
    if (FONTS[l.heading_font] && !has('font')) l.heading_font = 'body';
    LOOK_PICTURES.forEach((k) => { if (l[k] && !has(k)) l[k] = ''; });
    if (l.scene_break === 'ornament' && l.ornament === 'picture' && !l.break_image) l.ornament = 'fleuron';
    l.ornamentsFont = l.scene_break === 'ornament' && l.ornament !== 'picture' && has('ornaments') ? 'yes' : '';
    return l;
  }

  // The files the look puts in the book, from what was read ([{ key, name, type, data }]): each file under OEBPS/ and
  // its line for the manifest.
  function lookFiles(read) {
    return (read || []).map((a, i) => ({ name: 'OEBPS/' + a.name, data: a.data,
      item: '<item id="look' + (i + 1) + '" href="' + a.name + '" media-type="' + a.type + '"/>' }));
  }

  function roman(n) {
    let r = '';
    [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
      .forEach(([v, s]) => { while (n >= v) { r += s; n -= v; } });
    return r;
  }

  // "Chapter 3" as the look says it; '' for no number. A number that is not a whole number stays as written.
  function chapterLabel(num, look) {
    const n = /^\d+$/.test(String(num)) ? +num : null;
    const how = (look || LOOK_DEFAULT).chapter_number;
    if (how === 'none') return '';
    if (how === 'bare') return String(num);
    if (n == null) return 'Chapter ' + num;
    return 'Chapter ' + (how === 'word' ? numberWord(n) : how === 'roman' ? roman(n) : String(n));
  }

  function breakHtml(look) {
    const l = Object.assign({}, LOOK_DEFAULT, look || {}), b = l.scene_break;
    if (b === 'line') return '<hr class="break"/>';
    if (b === 'space') return '<p class="break space">\u00a0</p>';
    if (b === 'ornament') {
      if (l.ornament === 'picture' && l.break_image) return '<p class="break"><img class="orn" src="' + pictureName('break_image', l.break_image) + '" alt=""/></p>';
      return '<p class="break"><span class="orn">' + (ORNAMENT_TEXT[l.ornament] || ORNAMENT_TEXT.fleuron) + '</span></p>';
    }
    return '<p class="break">' + (b === 'dots' ? '\u00b7 \u00b7 \u00b7' : '* * *') + '</p>';
  }

  // The look's own CSS, after the stylesheet.
  function lookCss(look) {
    const l = Object.assign({}, LOOK_DEFAULT, look || {});
    const out = [];
    const f = FONTS[l.heading_font];
    if (f) {
      out.push('@font-face{font-family:"' + f.family + '";src:url(fonts/' + f.file + ');}');
      out.push('h1.chapter,section.titlepage h1,section.matter h2,nav h2{font-family:"' + f.family + '",' + f.generic + ';}');
    }
    if (l.ornamentsFont) out.push('@font-face{font-family:"' + ORNAMENT_FONT.family + '";src:url(fonts/' + ORNAMENT_FONT.file + ');}');
    if (l.heading_align === 'left') out.push('h1.chapter{text-align:left;}');
    if (l.heading_size === 'small') out.push('h1.chapter .ctitle{font-size:1.1em;}');
    if (l.heading_size === 'large') out.push('h1.chapter{margin-top:3em;}', 'h1.chapter .num{font-size:0.8em;}', 'h1.chapter .ctitle{font-size:1.7em;}');
    if (l.heading_style === 'caps') out.push('h1.chapter .ctitle{text-transform:uppercase;letter-spacing:0.12em;' + (l.heading_size === 'large' ? '' : 'font-size:1.1em;') + '}');
    if (l.heading_style === 'rule') out.push('h1.chapter .ctitle{border-top:1px solid;padding-top:0.5em;' + (l.heading_align === 'left' ? 'margin-right:60%;' : 'margin-left:30%;margin-right:30%;') + '}');
    if (l.heading_style === 'bold') out.push('h1.chapter .ctitle{font-weight:bold;}');
    if (l.heading_image) out.push('div.hpic{text-align:center;margin:1.5em 0 0;page-break-before:always;}', 'div.hpic img{max-width:60%;max-height:8em;}', 'div.hpic + h1.chapter{page-break-before:avoid;margin-top:0.8em;}');
    if (l.logo) out.push('section.titlepage p.logo{margin-top:3em;}', 'section.titlepage p.logo img{max-width:30%;max-height:5em;}');
    if (l.first_paragraph === 'dropcap' || l.after_break === 'dropcap') {
      // Amazon's own drop cap (Kindle Publishing Guidelines 2026.3, 11.3.6).
      out.push('span.dropcap{font-weight:normal;font-size:320%;float:left;margin-top:-0.3225em;margin-bottom:-0.3245em;margin-right:0.03em;}');
      out.push('@media amzn-mobi{span.dropcap{font-size:3em;font-weight:bold;float:none;margin:0;}}');
    }
    if (l.first_paragraph === 'smallcaps' || l.after_break === 'smallcaps') out.push('span.lead{font-variant:small-caps;letter-spacing:0.05em;}');
    if (l.scene_break === 'line') out.push('hr.break{border:0;border-top:1px solid;width:25%;margin:1.2em auto;}');
    if (l.scene_break === 'space') out.push('p.break.space{margin:0.6em 0;}');
    if (l.scene_break === 'ornament') {
      out.push('p.break span.orn{font-size:1.4em;' + (l.ornamentsFont ? 'font-family:"' + ORNAMENT_FONT.family + '",serif;' : '') + '}');
      out.push('p.break img.orn{max-width:30%;max-height:2.5em;}');
    }
    if (l.paragraphs === 'spaced') out.push('p{text-indent:0;margin-bottom:0.8em;}', 'div.screen p{margin-bottom:0;}');
    if (l.hyphenation === 'auto') out.push('p{-webkit-hyphens:auto;hyphens:auto;adobe-hyphenate:auto;}');
    if (l.hyphenation === 'off') out.push('p{-webkit-hyphens:none;hyphens:none;adobe-hyphenate:none;}');
    return out.length ? out.join('\n') + '\n' : '';
  }

  // The first words of a paragraph dressed as the look says: a drop cap, or the first words in small caps.
  function opening(p, how) {
    const m = /^(<p class="first">)([^<]*)/.exec(p);
    if (!m || how === 'plain' || !m[2]) return p;
    const t = m[2], rest = p.slice(m[0].length);
    if (how === 'dropcap') {
      const d = /^(["'\u201c\u2018(]*[\p{L}\p{N}])/u.exec(t);
      return d ? m[1] + '<span class="dropcap">' + d[1] + '</span>' + t.slice(d[1].length) + rest : p;
    }
    const w = /^(\S+(?:\s+\S+){0,3})/.exec(t);
    return w ? m[1] + '<span class="lead">' + w[1] + '</span>' + t.slice(w[1].length) + rest : p;
  }

  // A chapter's page dressed in the look: its number, its first paragraphs, its scene breaks. Both builders make the
  // page in the plain look first; this is the one place the look changes it.
  function dress(html, look) {
    const l = look || LOOK_DEFAULT;
    let out = html.replace(/<span class="num">Chapter ([^<]+)<\/span> ?/, (m, n) => {
      const label = chapterLabel(n, l);
      return label ? '<span class="num">' + label + '</span> ' : '';
    });
    out = out.split('<p class="break">* * *</p>').join(breakHtml(l));
    if (l.heading_image) out = out.replace('<section epub:type="chapter">', '<section epub:type="chapter"><div class="hpic"><img src="' + pictureName('heading_image', l.heading_image) + '" alt=""/></div>');
    let k = 0;
    out = out.replace(/<p class="first">[^<]*/g, (p) => opening(p, k++ === 0 ? l.first_paragraph : l.after_break));
    return out;
  }

  // ------------------------------------------------------------------ front and back pages
  const key = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const ALSO = /^also by\b/i;

  // Every heading of a Book Matter note with its words, empty ones too: { place, title, body }.
  function matterSections(body) {
    const out = [];
    let cur = null;
    String(body || '').replace(/<!--[\s\S]*?-->/g, '').replace(/\r\n?/g, '\n').split('\n').forEach((line) => {
      const h = /^##\s+(front|back)\s*:\s*(.+?)\s*$/i.exec(line);
      if (h) { cur = { place: h[1].toLowerCase(), title: h[2], body: '' }; out.push(cur); return; }
      if (cur) cur.body += line + '\n';
    });
    out.forEach((p) => { p.body = p.body.trim(); });
    return out;
  }

  // The book's pages with the series' pages filling in any the book does not have (About the author, Also by, a
  // newsletter page written once for the series). A book page with no words takes the series page of the same name.
  function mergeMatter(bookSections, seriesSections) {
    const series = seriesSections || [];
    const out = [];
    const used = {};
    bookSections.forEach((p) => {
      const s = series.find((q) => q.place === p.place && key(q.title) === key(p.title));
      if (s) used[key(s.title) + '|' + s.place] = true;
      out.push(p.body || !s ? p : s);
    });
    ['front', 'back'].forEach((place) => {
      const extra = series.filter((q) => q.place === place && !used[key(q.title) + '|' + place]);
      const lastAt = out.map((p) => p.place).lastIndexOf(place);
      const at = lastAt >= 0 ? lastAt + 1 : place === 'front' ? 0 : out.length;
      out.splice(at, 0, ...extra);
    });
    return out;
  }

  // An "Also by" page: the series' other books with a store link, in order, then the page's own words (other series),
  // leaving out any line that names or links this book. books: [{ title, number, url }]; current: { title, url }.
  function alsoBy(page, seriesName, books, current) {
    const others = books.filter((b) => b.url && key(b.title) !== key(current.title)).sort((a, b) => (a.number || 0) - (b.number || 0));
    const list = others.map((b) => '[' + b.title + '](' + b.url + ')').join('\n\n');
    const own = String(page.body || '').split(/\n\s*\n/).filter((para) => {
      if (current.url && para.indexOf(current.url) >= 0) return false;
      const labels = []; para.replace(/\[([^\]]+)\]\(/g, (m, l) => { labels.push(key(l)); return m; });
      return labels.indexOf(key(current.title)) < 0;
    }).join('\n\n').trim();
    const body = (list ? '*' + seriesName + '*\n\n' + list : '') + (list && own ? '\n\n' : '') + own;
    return { place: page.place, title: page.title, body };
  }

  // The pages to print: series pages merged in, Also by filled from the series, empty pages left out.
  function bookMatter(bookBody, seriesBody, seriesName, books, current) {
    return mergeMatter(matterSections(bookBody), matterSections(seriesBody))
      .map((p) => (ALSO.test(p.title) ? alsoBy(p, seriesName, books || [], current || {}) : p))
      .filter((p) => p.body);
  }

  // ------------------------------------------------------------------ the cover
  // A JPEG's or PNG's size in pixels, or null.
  function imageSize(b) {
    if (!b || b.length < 24) return null;
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
      return { width: ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0, height: ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0 };
    }
    if (b[0] !== 0xff || b[1] !== 0xd8) return null;
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
      const len = (b[i + 2] << 8) | b[i + 3];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: (b[i + 7] << 8) | b[i + 8], height: (b[i + 5] << 8) | b[i + 6] };
      i += 2 + len;
    }
    return null;
  }

  // Plain sentences about the cover: [] when it is right. Amazon asks for 2,560 by 1,600 pixels, at least 2,500 tall for
  // high-definition screens, 5 MB or less (Kindle Publishing Guidelines 2026.3, 4.1).
  function coverProblems(bytes) {
    if (!bytes) return ['There is no cover in the file. Add the full-size front cover on Book details.'];
    const out = [];
    const s = imageSize(bytes);
    if (!s) return ['The cover picture could not be read. Use a JPG or PNG.'];
    const n = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (s.height < 2500 || s.width < 1560) out.push('The cover is ' + n(s.width) + ' wide by ' + n(s.height) + ' tall. Amazon asks for 1,600 wide by 2,560 tall, so it will look soft on big screens.');
    const ratio = s.height / s.width;
    if (ratio < 1.4 || ratio > 1.8) out.push('The cover is not the usual shape: Amazon\'s is 1.6 times as tall as it is wide, and this one is ' + ratio.toFixed(2) + '.');
    if (bytes.length > 5 * 1024 * 1024) out.push('The cover is ' + (bytes.length / 1048576).toFixed(1) + ' MB. Amazon asks for 5 MB or less; save it as a JPG.');
    return out;
  }

  // ------------------------------------------------------------------ the ready check
  const textOf = (html) => String(html).replace(/<p class="break">[\s\S]*?<\/p>/g, ' ').replace(/<[^>]*>/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  const around = (t, at) => '"' + t.slice(Math.max(0, at - 25), at + 25).trim() + '"';

  // Everything that would embarrass the book, as plain sentences, and what is right. pages: [{ label, html, kind:
  // 'chapter' | 'matter' }] as they go in the file (after the typography); matter: the Book Matter sections, empty ones
  // too; cover: its bytes or null; author.
  function check(input) {
    const problems = [], good = [];
    const chapters = input.pages.filter((p) => p.kind === 'chapter');
    const say = (list, max, one) => { list.slice(0, max).forEach((s) => problems.push(s)); if (list.length > max) problems.push(one(list.length - max)); };
    const notes = [], marks = [], quotes = [], titles = [], short = [], links = [];
    input.pages.forEach((p) => {
      const t = textOf(p.html);
      let m;
      const braces = /[{}]/g;
      if ((m = braces.exec(t))) notes.push(p.label + ' still has a { } note: ' + around(t, m.index) + '.');
      const stray = /\*|==|\[\[|\]\]|(?:^|\s)_|_(?:\s|$)|(?:^|\s)>\s/g;
      if ((m = stray.exec(t))) marks.push(p.label + ' has a stray writing mark: ' + around(t, m.index) + '.');
      const straight = /["']/g;
      if ((m = straight.exec(t)) && !/\d['"]/.test(t.slice(m.index - 1, m.index + 1))) quotes.push(p.label + ' has a straight quote mark: ' + around(t, m.index) + '.');
      const hrefs = /<a href="([^"]*)"/g;
      while ((m = hrefs.exec(p.html))) if (!/^(?:https?:\/\/[^\s/]+\.[^\s]+|mailto:\S+@\S+)$/i.test(m[1])) links.push(p.label + ' has a link that goes nowhere: ' + m[1] + '.');
      const fill = /\[(?:ISBN|link|url|tk|todo|placeholder)\]|\bTK\b|\bTODO\b|\bXXX\b/i;
      if ((m = fill.exec(t))) links.push(p.label + ' still has a blank to fill in: ' + around(t, m.index) + '.');
      if (p.kind === 'chapter') {
        if (!/^Chapter\s+\S+\s*:\s*\S/.test(p.label)) titles.push(p.label);
        const words = t.split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
        if (words < 100) short.push(p.label + ' has only ' + words + (words === 1 ? ' word.' : ' words.'));
      }
    });
    say(notes, 5, (n) => 'And ' + n + ' more { } notes.');
    say(marks, 5, (n) => 'And ' + n + ' more pages with stray marks.');
    say(quotes, 5, (n) => 'And ' + n + ' more straight quote marks.');
    if (titles.length) problems.push((titles.length === 1 ? titles[0] + ' has' : titles.slice(0, 5).join(', ') + (titles.length > 5 ? ' and ' + (titles.length - 5) + ' more' : '') + ' have') + ' no chapter title.');
    say(short, 5, (n) => 'And ' + n + ' more short chapters.');
    say(links, 5, (n) => 'And ' + n + ' more links or blanks.');
    coverProblems(input.cover).forEach((s) => problems.push(s));
    const matter = input.matter || [];
    if (!matter.some((p) => /^copyright$/i.test(p.title) && p.body)) problems.push('There is no copyright page. Add one under Front and back matter.');
    matter.filter((p) => !p.body && !ALSO.test(p.title)).forEach((p) => problems.push('The page "' + p.title + '" has no words, so it is left out.'));
    if (!input.author) problems.push('The book has no author. Add the author on Book details.');
    if (!notes.length && !marks.length) good.push('No { } notes or stray marks.');
    if (!quotes.length) good.push('Every quote mark is curly.');
    if (!titles.length && !short.length) good.push('All ' + chapters.length + ' chapters have a title and words.');
    if (input.cover && !coverProblems(input.cover).length) good.push('The cover is the right size.');
    if (matter.some((p) => /^copyright$/i.test(p.title) && p.body)) good.push('The copyright page is in.');
    if (!links.length) good.push('Every link has an address.');
    return { problems, good };
  }

  return { smart, CSS, LONG_SCREEN, numberWord, LOOK_OPTIONS, LOOK_DEFAULT, LOOK_PICTURES, FONTS, FONT_DIR, ORNAMENT_FONT, STYLES, lookOf, lookAssets, lookReady, lookFiles, pictureName, chapterLabel, breakHtml, lookCss, dress, subtitleOf, titlePage, matterSections, mergeMatter, alsoBy, bookMatter, imageSize, coverProblems, check };
})();
