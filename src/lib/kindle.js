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
  // font, size and colour, and its justification unless the look sets it (the vellum look justifies and hyphenates, as
  // Kyle's Vellum file does; Gull audit, 2026-12-19); headings say their alignment (11.3.1); side margins and padding are
  // percents (11.3.5); page breaks are page-break-before (11.3.7). Per Gemini's audit of 2026-12-19, not checked against
  // Amazon's page: pictures are sized by width (Kindle ignores max-width), top margins are in em (not percent), and the
  // stylesheet has no `+` or `:first-child` (classes are stamped in the pages instead). System screens look as they did in Kyle's Vellum file of Book 1
  // (Kyle, 2026-12-17: "system screen should look how it does in the latest Book 1 Vellum epub"): Vellum's left
  // Alignment Block with Inset, read from its stylesheet. A margin of 1.5em each side (the paragraph indent), 1.4em
  // above and below, every line flush left, a gap between parts of 1.4em, the title plain bold. No line, no shading,
  // no small caps, and nothing holds a screen on one page, so a long one splits at a page turn as in Vellum.
  const CSS = [
    'p{margin:0;text-indent:1.5em;}',
    'p.first,p.noindent{text-indent:0;}',
    'p.break{text-align:center;text-indent:0;margin:1em 0;clear:both;}',
    'h1.chapter{text-align:center;font-weight:normal;margin:2em 0 1.5em;page-break-before:always;}',
    'h1.chapter .num{display:block;font-size:0.75em;letter-spacing:0.12em;text-transform:uppercase;}',
    'h1.chapter .ctitle{display:block;font-size:1.3em;margin-top:0.4em;text-wrap:balance;}',
    'div.screen{margin:1.4em 1.5em;clear:both;}',
    'div.screen p{text-indent:0;text-align:left;margin:0;}',
    'div.screen p.t{font-weight:bold;}',
    'div.screen p.sp{margin-top:1.4em;}',
    'section.titlepage{text-align:center;margin-top:7em;}',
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
    'section.dedication,section.epigraph{text-align:center;margin-top:8em;}',
    'section.dedication p,section.epigraph p{text-align:center;}',
    'section.contents h2{text-align:center;font-weight:normal;}',
    'section.contents ol{list-style-type:none;padding-left:0;}',
    'section.contents li{margin:0.3em 0;}',
    'section.contents li ol{padding-left:1.2em;}',
    'h1.chapter .csub{display:block;font-size:0.9em;font-style:italic;margin-top:0.4em;}',
    'section.part{text-align:center;}',
    'h1.part{text-align:center;font-weight:normal;margin:8em 0 1.5em;page-break-before:always;}',
    'h1.part .num{display:block;font-size:1.4em;letter-spacing:0.12em;text-transform:uppercase;}',
    'h1.part .ctitle{display:block;font-size:1.1em;font-style:italic;margin-top:0.6em;}',
    'section.part p{text-align:center;text-indent:0;}',
    'h2.teaser{text-align:center;font-weight:normal;margin:2em 0 1em;page-break-before:always;}',
    'section.half-title{text-align:center;margin-top:8em;}',
    'section.half-title p{text-align:center;font-size:1.4em;}',
    'section.picture{text-align:center;}',
    'section.picture p.pic{text-align:center;text-indent:0;margin:0;}',
    'section.picture img{width:100%;height:auto;}',
    'section.volume{text-align:center;}',
    'h1.volume{text-align:center;font-weight:normal;margin:8em 0 1.5em;page-break-before:always;}',
    'h1.volume .num{display:block;font-size:0.8em;letter-spacing:0.12em;text-transform:uppercase;}',
    'h1.volume .ctitle{display:block;font-size:1.6em;margin-top:0.5em;}',
    'h1.volume .csub{display:block;font-size:0.95em;font-style:italic;margin-top:0.5em;}'
  ].join('\n') + '\n';

  // Kept for older callers: since 2026-12-17 every screen may split across pages, as in Vellum.
  const LONG_SCREEN = 8;

  // A scene break as Kyle writes it: "* * *", "#", or a line that is only a dash or a tilde, as in Book 1 ("-") and
  // Book 3 ("~"). Vellum made a break of Book 1's "-"; the Kindle file printed it (Gull audit build, 2026-12-19).
  const BREAK = /^(#|\*\s?\*\s?\*|[-\u2013\u2014~])$/;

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

  // ------------------------------------------------------------------ words in the book's language (2026-12-19)
  // The few words the file writes itself ("Chapter", "Contents"), in the language on Book.md (Kyle, 2026-12-19: "Build
  // everything missing", for Vellum 4.0's Dutch and Portuguese). Numbers in words are English only: other languages
  // get the numeral. A language not listed here keeps the English words.
  const LANG = {
    en: { chapter: 'Chapter', contents: 'Contents', book: 'Book', prologue: 'Prologue', epilogue: 'Epilogue', interlude: 'Interlude', start: 'Read the start of', titlePage: 'Title Page', copyright: 'Copyright', theEnd: 'The End' },
    nl: { chapter: 'Hoofdstuk', contents: 'Inhoud', book: 'Boek', prologue: 'Proloog', epilogue: 'Epiloog', interlude: 'Intermezzo', start: 'Lees het begin van', titlePage: 'Titelpagina', copyright: 'Copyright', theEnd: 'Einde' },
    pt: { chapter: 'Capítulo', contents: 'Sumário', book: 'Livro', prologue: 'Prólogo', epilogue: 'Epílogo', interlude: 'Interlúdio', start: 'Leia o início de', titlePage: 'Folha de rosto', copyright: 'Direitos autorais', theEnd: 'Fim' },
    de: { chapter: 'Kapitel', contents: 'Inhalt', book: 'Band', prologue: 'Prolog', epilogue: 'Epilog', interlude: 'Zwischenspiel', start: 'Lies den Anfang von', titlePage: 'Titelseite', copyright: 'Impressum', theEnd: 'Ende' },
    fr: { chapter: 'Chapitre', contents: 'Table des matières', book: 'Tome', prologue: 'Prologue', epilogue: 'Épilogue', interlude: 'Interlude', start: 'Lisez le début de', titlePage: 'Page de titre', copyright: 'Droits d\'auteur', theEnd: 'Fin' },
    es: { chapter: 'Capítulo', contents: 'Índice', book: 'Libro', prologue: 'Prólogo', epilogue: 'Epílogo', interlude: 'Interludio', start: 'Lee el comienzo de', titlePage: 'Portada', copyright: 'Derechos de autor', theEnd: 'Fin' },
    it: { chapter: 'Capitolo', contents: 'Indice', book: 'Libro', prologue: 'Prologo', epilogue: 'Epilogo', interlude: 'Interludio', start: 'Leggi l\'inizio di', titlePage: 'Frontespizio', copyright: 'Copyright', theEnd: 'Fine' }
  };
  // The words for a language code (en, pt-BR, nl); `en` is true when they are English.
  function langWords(lang) {
    const k = String(lang || 'en').toLowerCase().slice(0, 2);
    return Object.assign({ en: !LANG[k] || k === 'en' }, LANG[k] || LANG.en);
  }
  // A contents label as the builders write it ("Chapter 3: Tank", "Prologue", "Read the start of X") in the book's language.
  function tocLabel(label, lang) {
    const w = langWords(lang);
    if (w.en) return String(label);
    return String(label).replace(/^Chapter(?=\s)/, w.chapter).replace(/^Prologue\b/, w.prologue).replace(/^Epilogue\b/, w.epilogue)
      .replace(/^Interlude\b/, w.interlude).replace(/^Read the start of\b/, w.start);
  }

  // info: { title, subtitle, series, number, author, publisher, publisherUrl, logo (the look's logo file name, or ''), lang,
  // look }. The logo links to the publisher's website too.
  // In the vellum look (Gull audit, 2026-12-19) the page is Kyle's Vellum title page: title, subtitle, series name, "BOOK 1"
  // on its own line and the author all in capitals, the title over a thin line, and the publisher shown as its logo alone
  // when there is one (Vellum's title-page.xhtml in Book 1's file).
  function titlePage(info) {
    const line = (cls, t) => (t ? '<p class="' + cls + '">' + x(t) + '</p>' : '');
    const w = langWords(info.lang);
    const vellum = Boolean(info.look && info.look.heading_style === 'vellum');
    // The title page leaves off a bracketed genre tag at the subtitle's end, "(An OP MC Cozy Slice of Life LitRPG)":
    // that is for Amazon's search, and Kyle's Vellum title page has only "A Level 99 Healer Retires to Farm" (2026-12-21).
    info = Object.assign({}, info, { subtitle: String(info.subtitle || '').replace(/\s*[([][^()[\]]*[)\]]\s*$/, '').trim() });
    const series = info.series ? info.series + (info.number != null ? ', ' + w.book + ' ' + (w.en ? numberWord(info.number) : String(info.number)) : '') : '';
    // The publisher links to its website when Book.md has one (Kyle, 2026-12-19: "doesnt kyle writes get a url link").
    const site = /^https?:\/\//i.test(String(info.publisherUrl || '')) ? String(info.publisherUrl) : '';
    const img = info.logo ? '<img src="' + x(info.logo) + '" alt="' + x(info.publisher || 'Publisher') + (vellum ? '' : ' logo') + '"/>' : '';
    const linked = img && site ? '<a class="pic" href="' + x(site) + '">' + img + '</a>' : img;
    const logo = img ? '<p class="logo">' + (vellum ? '<span class="lw">' + linked + '</span>' : linked) + '</p>' : '';
    const pub = info.publisher && !(vellum && logo) ? '<p class="publisher">' + (site ? '<a href="' + x(site) + '">' + x(vellum ? info.publisher.toUpperCase() : info.publisher) + '</a>' : x(vellum ? info.publisher.toUpperCase() : info.publisher)) + '</p>' : '';
    if (vellum) {
      const up = (t) => String(t || '').toUpperCase();
      return '<section class="titlepage vellum" epub:type="titlepage"><div class="tblock"><h1>' + x(up(info.title)) + '</h1>' + line('subtitle', up(info.subtitle)) +
        (info.series ? line('series', up(info.series)) + (info.number != null ? line('position', up(w.book) + ' ' + info.number) : '') : '') + '</div>' +
        line('author', up(info.author)) + pub + logo + '</section>';
    }
    return '<section class="titlepage" epub:type="titlepage"><h1>' + x(info.title) + '</h1>' + line('subtitle', info.subtitle) +
      line('series', series) + line('author', info.author) + pub + logo + '</section>';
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
    heading_align: [['center', 'Centred'], ['left', 'Left'], ['right', 'Right']],
    heading_style: [['classic', 'Classic'], ['caps', 'Spaced capitals'], ['rule', 'With a line'], ['bold', 'Bold title'], ['vellum', 'Number over a short line']],
    heading_size: [['medium', 'Medium'], ['small', 'Small'], ['large', 'Large'], ['xlarge', 'Extra large']],
    heading_font: [['body', 'The book\'s own'], ['cinzel', 'Cinzel'], ['cormorant', 'Cormorant'], ['fell', 'IM Fell'], ['baskerville', 'Baskerville'],
      ['playfair', 'Playfair'], ['josefin', 'Josefin Sans'], ['oswald', 'Oswald'], ['courier', 'Courier Prime'], ['atkinson', 'Atkinson Hyperlegible']],
    first_paragraph: [['plain', 'Plain'], ['dropcap', 'Drop cap'], ['smallcaps', 'First words in small caps']],
    after_break: [['plain', 'Plain'], ['dropcap', 'Drop cap'], ['smallcaps', 'First words in small caps']],
    scene_break: [['stars', '* * *'], ['dots', '\u00b7 \u00b7 \u00b7'], ['line', 'A short line'], ['space', 'A blank space'], ['ornament', 'An ornament']],
    ornament: [['swirl', 'Vellum\'s swirl'], ['fleuron', '\u2766'], ['leaf', '\u2767'], ['diamonds', '\u25c6 \u25c6 \u25c6'], ['star', '\u2726'], ['flower', '\u2741'], ['lozenge', '\u2756'], ['picture', 'My own picture']],
    paragraphs: [['indented', 'Indented'], ['spaced', 'Spaced, no indent']],
    hyphenation: [['reader', 'As the reader\'s device does'], ['auto', 'On'], ['off', 'Off']],
    blocks: [['split', 'Split across pages'], ['keep', 'Kept on one page']],
    // Vellum's own look, as in Kyle's Book 1 file (Kyle, 2026-12-19: "proceed", for Docs/Sparrow/26 Gull Look Against
    // Vellum.md): the text in Palatino, links in dark red, a numbered contents, the back pages together on one page.
    body_font: [['reader', 'The reader\'s own'], ['palatino', 'Palatino'], ['legible', 'Atkinson Hyperlegible']],
    links: [['plain', 'The reader\'s own colour'], ['wine', 'Dark red']],
    contents: [['chapter', 'Chapter 1: Retired'], ['numbered', '1. Retired']],
    back_pages: [['apart', 'Each on its own page'], ['together', 'Together on one page']],
    // The book's last page (Kyle, 2026-12-20: "lets format our books like a1", after mockups of the next-book link right
    // under the story): The End in large italics, and the Read the Next Book page on the last chapter's own page, with no
    // page break, so a Kindle reader sees it before Amazon's Before You Go screen covers the back pages.
    the_end: [['none', 'No The End line'], ['italic', 'The End in large italics']],
    // Kyle, 2026-12-20: "also, cant the other headers and links follow on the same chapter": all puts every back page there.
    next_book: [['back', 'With the back pages'], ['end', 'Right under the story'], ['all', 'Every back page under the story']],
    // Vellum 4.0 and 4.1's newer settings (Kyle, 2026-12-19: "Build everything missing", for Docs/Sparrow/27 Vellum's
    // New Features Against Gull.md): the room round a chapter heading, the heading picture's size and place, subheads
    // (a title inside a chapter, four levels) and how many levels the contents lists.
    heading_space: [['normal', 'Normal'], ['tight', 'Close to the text'], ['roomy', 'More room'], ['low', 'Far down the page']],
    heading_image_size: [['medium', 'Medium'], ['small', 'Small'], ['large', 'Large'], ['full', 'Full width']],
    heading_image_place: [['above', 'Above the heading'], ['below', 'Under the heading']],
    subhead_align: [['center', 'Centred'], ['left', 'Left']],
    subhead_case: [['as', 'As written'], ['caps', 'Capitals'], ['smallcaps', 'Small capitals']],
    subhead_contents: [['none', 'Not in the contents'], ['1', 'Level 1'], ['2', 'Levels 1 and 2'], ['3', 'Levels 1 to 3'], ['4', 'All four levels']]
  };
  const LOOK_DEFAULT = { chapter_number: 'numeral', heading_align: 'center', heading_style: 'classic', heading_size: 'medium', heading_font: 'body',
    first_paragraph: 'plain', after_break: 'plain', scene_break: 'stars', ornament: 'fleuron', paragraphs: 'indented', hyphenation: 'reader', blocks: 'split',
    body_font: 'reader', links: 'plain', contents: 'chapter', back_pages: 'apart', the_end: 'none', next_book: 'back',
    heading_space: 'normal', heading_image_size: 'medium', heading_image_place: 'above', subhead_align: 'center', subhead_case: 'as', subhead_contents: 'none' };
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
    courier: { family: 'Courier Prime', file: 'CourierPrime.ttf', generic: 'monospace' },
    atkinson: { family: 'Atkinson Hyperlegible Next', file: 'AtkinsonHyperlegibleNext.ttf', generic: 'sans-serif' }
  };
  // The legible look's text font (2026-12-19; Vellum 4.0's Legible style moved to it): Atkinson Hyperlegible Next, made by
  // the Braille Institute for readers with low vision, in three faces so italics and bold stay true. The reader can still
  // choose their own font on a Kindle. Each face: [file, style, weight].
  const BODY_FONTS = {
    legible: { family: 'Atkinson Hyperlegible Next', generic: 'sans-serif',
      faces: [['AtkinsonHyperlegibleNext.ttf', 'normal', 'normal'], ['AtkinsonHyperlegibleNextBold.ttf', 'normal', 'bold'], ['AtkinsonHyperlegibleNextItalic.ttf', 'italic', 'normal']] }
  };
  const FONT_DIR = 'System/Look/Fonts/';
  // The ornaments are letters of a font (Noto Sans Symbols 2, cut to these few), so they take the reader's text colour
  // in dark mode, where a black picture would vanish.
  const ORNAMENT_FONT = { family: 'Gull Ornaments', file: 'GullOrnaments.ttf' };
  const ORNAMENT_TEXT = { swirl: '\u2053', fleuron: '\u2766', leaf: '\u2767', diamonds: '\u25c6 \u25c6 \u25c6', star: '\u2726', flower: '\u2741', lozenge: '\u2756' };
  // Since 2026-12-19 the ornaments go into the file as pictures, as Vellum 4.1.7 does after Amazon changed its Kindle
  // conversion and font ornaments went missing or wrong (read from Kyle's Book 1 Vellum file: a PNG of black ink with a
  // soft white edge, so it shows on a white page and a dark one). Drawn from the font by story-forge
  // scripts/make-ornaments.py; the font stays the fallback for a picture that is missing.
  const ORNAMENT_DIR = 'System/Look/Ornaments/';

  // Named looks: one press sets every choice (Vellum's styles, in our own words; any choice can change after).
  const STYLES = [
    // Kyle's Vellum books (Book 1's file, read 2026-12-19): the number alone over a thin dark-red line, the title in bold
    // capitals a little larger than the text, a drop cap, Palatino, a numbered contents, the back pages on one page.
    // Since the Gull audit (2026-12-19): small caps after a scene break, justified text with hyphens, as the file does.
    ['vellum', 'Vellum', 'As your Vellum books: a number over a short red line, the title in bold capitals, a drop cap.',
      { chapter_number: 'bare', heading_style: 'vellum', first_paragraph: 'dropcap', after_break: 'smallcaps', scene_break: 'ornament', ornament: 'swirl', hyphenation: 'auto', body_font: 'palatino', links: 'wine', contents: 'numbered', back_pages: 'together', the_end: 'italic', next_book: 'all' }],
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
      { chapter_number: 'none', heading_size: 'large', scene_break: 'ornament', ornament: 'star' }],
    // Vellum 4.0's Legible style, for readers with low vision.
    ['legible', 'Legible', 'For readers with low vision: Atkinson Hyperlegible, headings on the left, no split words.',
      { heading_font: 'atkinson', body_font: 'legible', heading_align: 'left', heading_style: 'bold', chapter_number: 'bare', subhead_align: 'left', scene_break: 'line', hyphenation: 'off' }]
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
    if (l.scene_break === 'ornament' && l.ornament !== 'picture') out.push({ key: 'ornament_image', path: ORNAMENT_DIR + (ORNAMENT_TEXT[l.ornament] ? l.ornament : 'fleuron') + '.png', name: 'look-ornament.png', type: 'image/png' });
    const b = BODY_FONTS[l.body_font];
    if (b) b.faces.forEach((face, i) => {
      if (!out.some((a) => a.name === 'fonts/' + face[0])) out.push({ key: 'bodyfont' + (i ? i + 1 : ''), path: FONT_DIR + face[0], name: 'fonts/' + face[0], type: 'font/ttf' });
    });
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
    l.ornamentImage = l.scene_break === 'ornament' && l.ornament !== 'picture' && has('ornament_image') ? 'yes' : '';
    // The text font's faces that were found, by number ('0 1 2'); its first face may be the heading font's file.
    const b = BODY_FONTS[l.body_font];
    if (b) {
      const same = FONTS[l.heading_font] && FONTS[l.heading_font].file === b.faces[0][0] && l.heading_font !== 'body';
      l.bodyFaces = b.faces.map((f, i) => (has('bodyfont' + (i ? i + 1 : '')) || (i === 0 && same && has('font')) ? String(i) : '')).filter(Boolean).join(' ');
      if (l.bodyFaces.split(' ')[0] !== '0') { l.body_font = 'reader'; l.bodyFaces = ''; }
    }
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
  function chapterLabel(num, look, lang) {
    const w = langWords(lang);
    const n = /^\d+$/.test(String(num)) ? +num : null;
    const how = (look || LOOK_DEFAULT).chapter_number;
    if (how === 'none') return '';
    if (how === 'bare') return String(num);
    if (n == null) return w.chapter + ' ' + num;
    return w.chapter + ' ' + (how === 'word' && w.en ? numberWord(n) : how === 'roman' ? roman(n) : String(n));
  }

  function breakHtml(look) {
    const l = Object.assign({}, LOOK_DEFAULT, look || {}), b = l.scene_break;
    if (b === 'line') return '<hr class="break"/>';
    if (b === 'space') return '<p class="break space">\u00a0</p>';
    if (b === 'ornament') {
      if (l.ornament === 'picture' && l.break_image) return '<p class="break"><img class="orn" src="' + pictureName('break_image', l.break_image) + '" alt=""/></p>';
      // Vellum's swirl goes in as Vellum writes it (Kyle, 2026-12-21: "make sure its the same ornament as vellum ... done
      // in code or whatever the same way vellum would do it"): the PNG from Book 1's Vellum file, byte for byte, in
      // Vellum's three boxes, 18.8% of an 11.2em block, so Amazon gets the same picture at the same size.
      if (l.ornamentImage && l.ornament === 'swirl') return '<div class="ornamental-break"><div class="ornamental-break-block"><div class="ornamental-break-size-container"><img class="ornamental-break-image" src="look-ornament.png" alt="" role="presentation"/></div></div></div>';
      if (l.ornamentImage) return '<p class="break"><img class="orn builtin o-' + (ORNAMENT_TEXT[l.ornament] ? l.ornament : 'fleuron') + '" src="look-ornament.png" alt=""/></p>';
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
      out.push('h1.chapter,h1.part,h2.teaser,section.titlepage h1,section.matter h2,section.contents h2{font-family:"' + f.family + '",' + f.generic + ';}');
    }
    const bf = BODY_FONTS[l.body_font];
    if (bf && l.bodyFaces) {
      l.bodyFaces.split(' ').forEach((i) => { const face = bf.faces[+i]; out.push('@font-face{font-family:"' + bf.family + '";font-style:' + face[1] + ';font-weight:' + face[2] + ';src:url(fonts/' + face[0] + ');}'); });
      out.push('body{font-family:"' + bf.family + '",' + bf.generic + ';}');
    }
    if (l.heading_align === 'left') out.push('h1.chapter{text-align:left;}');
    if (l.heading_align === 'right') out.push('h1.chapter{text-align:right;}');
    if (l.heading_size === 'small') out.push('h1.chapter .ctitle{font-size:1.1em;}');
    if (l.heading_size === 'large') out.push('h1.chapter{margin-top:3em;}', 'h1.chapter .num{font-size:0.8em;}', 'h1.chapter .ctitle{font-size:1.7em;}');
    if (l.heading_size === 'xlarge') out.push('h1.chapter{margin-top:3.5em;}', 'h1.chapter .num{font-size:0.9em;}', 'h1.chapter .ctitle{font-size:2.2em;}');
    if (l.heading_style === 'caps') out.push('h1.chapter .ctitle{text-transform:uppercase;letter-spacing:0.12em;' + (l.heading_size === 'large' || l.heading_size === 'xlarge' ? '' : 'font-size:1.1em;') + '}');
    if (l.heading_style === 'rule') out.push('h1.chapter .ctitle{border-top:1px solid;padding-top:0.5em;' + (l.heading_align === 'left' ? 'margin-right:60%;' : 'margin-left:30%;margin-right:30%;') + '}');
    if (l.heading_style === 'bold') out.push('h1.chapter .ctitle{font-weight:bold;}');
    // Vellum's heading (Book 1's file: .element-number with a 1px rgb(111,46,46) line, min-width 4em, padding 0.4em;
    // .element-title in capitals at 110%, bold; the heading block 12.5em tall). Light grey line in a dark reader.
    if (l.heading_style === 'vellum') {
      // Vellum's own numbers (Kyle, 2026-12-20: "match vellum exactly"): the heading block 12.5em tall with the number
      // 4.5em down (3.002em on a Kindle, Vellum's amzn-kf8 rule), the title 2em under the number, the text 2em under the
      // block; 1em down under a heading picture (0.667em on a Kindle). Measured against Book 1's Vellum file.
      // The room above the number is padding on a block inside the heading, and the 12.5em is the heading's own height,
      // as Vellum nests them (.heading > .heading-contents): Amazon's previewer ignored box-sizing and added the padding
      // to the 12.5em, so the text sat about three lines lower than Vellum's (Kyle's videos, 2026-12-21).
      out.push('h1.chapter{font-size:1em;min-height:12.5em;padding:0;margin:0 0 2em;font-weight:bold;}',
        'h1.chapter span.hc{display:block;padding-top:4.5em;}',
        'h1.chapter.after-pic{min-height:0;margin-top:0;}', 'h1.chapter.after-pic span.hc{padding-top:1em;}',
        '@media amzn-kf8{h1.chapter span.hc{padding-top:3.002em;}h1.chapter.after-pic span.hc{padding-top:0.667em;}}',
        'h1.chapter .num{display:inline-block;min-width:4em;padding-bottom:0.4em;border-bottom:1px solid rgb(111,46,46);font-size:1em;letter-spacing:0;text-transform:none;font-weight:bold;}',
        'h1.chapter span.nb{display:block;min-height:2em;}',
        'h1.chapter .ctitle{display:block;margin-top:0.3em;line-height:1.2;font-size:1.1em;font-weight:bold;text-transform:uppercase;}',
        'h1.chapter .csub{font-weight:normal;}',
        '@media (prefers-color-scheme: dark){h1.chapter .num{border-bottom-color:rgb(221,221,221);}}');
      // The rest of Kyle's Vellum file (Gull audit, 2026-12-19), read from Book 1's style.css and media.css: justified
      // text with Vellum's hyphenation limits and none in headings; the title page (title 150% bold Palatino over a thin
      // line, the logo about a fifth of the page wide); the copyright page at 90%; small caps after a scene break.
      out.push('p{text-align:justify;-webkit-hyphenate-limit-lines:2;-webkit-hyphenate-limit-after:4;-webkit-hyphenate-limit-before:4;}',
        'h1,h2,h3,h4,h5{-webkit-hyphens:none;hyphens:none;adobe-hyphenate:none;}',
        'section.titlepage{margin:0 2%;}',
        // Vellum sets the title block's place in pixels, with smaller steps for short screens (Book 1's style.css and
        // media.css); in ems it sat lower on Amazon's tablet preview (2026-12-21).
        'section.titlepage div.tblock{margin:140px 6% 2em;min-height:140px;}',
        '@media screen and (max-height: 640px){section.titlepage div.tblock{min-height:100px;margin-top:80px;}}',
        '@media screen and (max-height: 580px){section.titlepage div.tblock{min-height:80px;margin-top:80px;}}',
        '@media screen and (max-height: 420px){section.titlepage div.tblock{min-height:2em;margin-top:2em;}}',
        'section.titlepage h1{display:inline-block;font-family:Palatino,"Palatino Linotype","Book Antiqua",serif;font-weight:bold;font-size:150%;line-height:1.2;margin:0 0 0.5em;padding-bottom:0.4em;border-bottom:1px solid rgb(111,46,46);}',
        'section.titlepage p{line-height:1.2;}',
        'section.titlepage p.subtitle{font-style:normal;font-size:100%;margin:0.5em 0 1.5em;}',
        'section.titlepage p.series{font-size:100%;letter-spacing:0;text-transform:none;margin:0.35em 0 0;}',
        'section.titlepage p.position{font-size:90%;margin:0.25em 0 0;}',
        'section.titlepage p.author{font-size:120%;letter-spacing:0.03em;min-height:80px;margin:0 0 1.5em;}',
        '@media screen and (min-height: 720px){section.titlepage p.author{margin-bottom:3em;}}',
        '@media screen and (max-height: 580px){section.titlepage p.author{min-height:3em;}}',
        'section.titlepage p.publisher{font-size:80%;margin-top:0;}',
        'section.titlepage p.logo{margin:0;}',
        'section.titlepage span.lw{display:inline-block;width:18.25%;}',
        'section.titlepage span.lw img{width:100%;height:auto;vertical-align:middle;}',
        'section.titlepage a.pic{text-decoration:none;}',
        '@media (prefers-color-scheme: dark){section.titlepage h1{border-bottom-color:rgb(221,221,221);}}',
        'section.copyright{font-size:90%;margin-top:2.5em;}',
        'section.copyright p{text-align:left;margin:0.75em 0 0;}',
        'span.lead{font-variant:small-caps;letter-spacing:0.04em;}');
    }
    // The room round a heading, after the style's own (Vellum's heading settings, 4.0).
    if (l.heading_space === 'tight') out.push('h1.chapter{margin-top:1em;margin-bottom:1em;}');
    if (l.heading_space === 'roomy') out.push('h1.chapter{margin-top:5em;margin-bottom:3em;}');
    if (l.heading_space === 'low') out.push('h1.chapter{margin-top:8em;margin-bottom:3em;}');
    if (l.body_font === 'palatino') out.push('body{font-family:Palatino,"Palatino Linotype","Book Antiqua",serif;}');
    if (l.links === 'wine') out.push('a{color:rgb(93,31,52);}', '@media (prefers-color-scheme: dark){a{color:inherit;}}');
    // The number outside the link, as in Vellum's contents page.
    if (l.contents === 'numbered') out.push('section.contents h2{text-align:center;font-weight:bold;text-transform:uppercase;font-size:1em;margin:2em 0 1.5em;}',
      'section.contents ol{list-style-type:none;padding-left:0;margin-left:0;}', 'section.contents li{margin:0.1em 0 0.1em 1.5em;text-indent:-1.5em;font-size:90%;line-height:1.2;}', 'section.contents ol{padding-left:5%;padding-right:5%;}',
      'section.contents a{text-decoration:underline;}', 'section.contents span.tn{font-size:80%;}');
    // The back pages on one page, as Vellum made Book 1's: each page's name a small bold heading in capitals on the left.
    if (l.back_pages === 'together') out.push('div.together section.matter h2{text-align:left;font-weight:bold;text-transform:uppercase;font-size:90%;line-height:1.4;margin:1.4em 1em 0 0;padding:0.7em 0;page-break-after:avoid;}',
      'div.together section.top h2{margin-top:1em;}', 'div.together section.matter p{text-align:left;}');
    // The book's last page (2026-12-20): The End and the next book under the story, the next book's name a small bold heading.
    if (l.the_end === 'italic') out.push('p.theend{text-align:center;text-indent:0;font-style:italic;font-size:1.5em;margin:1.3em 0 0;page-break-before:avoid;}');
    if (l.next_book === 'end' || l.next_book === 'all') out.push('div.endnext section.matter h2{text-align:left;font-weight:bold;text-transform:uppercase;font-size:90%;line-height:1.4;margin:1.4em 1em 0 0;padding:0.7em 0;page-break-before:avoid;page-break-after:avoid;}',
      'div.endnext section.matter p{text-align:left;text-indent:0;}');
    if (l.heading_image) out.push('div.hpic{text-align:center;margin:1.5em 0 0;page-break-before:always;}', 'div.hpic img{width:50%;height:auto;}', 'h1.chapter.after-pic{page-break-before:avoid;margin-top:0.8em;}');
    // The heading picture's size and place (Vellum 4.1), for the look's picture and a chapter's own: a width each.
    const HPIC = { small: 'width:30%;height:auto;', large: 'width:75%;height:auto;', full: 'width:100%;height:auto;' };
    if (HPIC[l.heading_image_size]) out.push('div.hpic img,div.hpic.cpic img{' + HPIC[l.heading_image_size] + '}');
    if (l.heading_image_place === 'below') out.push('div.hpic.below{page-break-before:auto;margin:0 0 1.5em;}');
    if (l.subhead_align === 'left') out.push('.sub{text-align:left;}');
    if (l.subhead_case === 'caps') out.push('.sub{text-transform:uppercase;letter-spacing:0.08em;}');
    if (l.subhead_case === 'smallcaps') out.push('.sub{font-variant:small-caps;letter-spacing:0.04em;}');
    if (l.logo && l.heading_style !== 'vellum') out.push('section.titlepage p.logo{margin-top:3em;}', 'section.titlepage p.logo img{width:25%;height:auto;}', 'section.titlepage a.pic{text-decoration:none;}');
    if (l.first_paragraph === 'dropcap' || l.after_break === 'dropcap') {
      if (l.heading_style === 'vellum') {
        // Vellum's drop cap, read from Book 1's media.css (Gull audit, 2026-12-19): large and set in Baskerville on every
        // reader, smaller on a Kindle (amzn-kf8), and nudged by letter (the dc-<letter> class on the span).
        const wide = 'aefiklmprwx'.split('').map((c) => 'span.dropcap.dc-' + c).join(',');
        out.push('span.dropcap{float:left;font-size:550%;line-height:0.6;margin-top:0.07em;margin-right:0.05em;font-family:Baskerville,serif;text-transform:uppercase;font-weight:normal;font-style:normal;}',
          wide + '{margin-right:0.1em;}', 'span.dropcap.dc-j,span.dropcap.dc-q{line-height:0.8;margin-top:-0.02em;}', 'span.dropcap.dc-q{margin-right:0.2em;}', 'span.dropcap.dc-j{margin-left:0.15em;}',
          'p.first{-webkit-line-box-contain:block inline replaced;}',
          '@media amzn-kf8{span.dropcap{font-size:300%;margin-right:0.18em;margin-top:-0.24em;}' + wide + ',span.dropcap.dc-q{margin-right:0.18em;}span.dropcap.dc-j,span.dropcap.dc-q{margin-top:-0.24em;}}');
      } else {
        // Amazon's own drop cap (Kindle Publishing Guidelines 2026.3, 11.3.6), its negative margins for a Kindle only; other
        // readers get a plain small margin (Gull audit, 2026-12-19).
        out.push('span.dropcap{font-weight:normal;font-style:normal;font-size:320%;float:left;line-height:0.85;margin:0.05em 0.05em 0 0;}');
        out.push('@media amzn-kf8{span.dropcap{line-height:inherit;margin-top:-0.3225em;margin-bottom:-0.3245em;margin-right:0.03em;}}');
      }
      out.push('@media amzn-mobi{span.dropcap{font-size:3em;font-weight:bold;float:none;margin:0;line-height:inherit;}}');
    }
    if ((l.first_paragraph === 'smallcaps' || l.after_break === 'smallcaps') && l.heading_style !== 'vellum') out.push('span.lead{font-variant:small-caps;letter-spacing:0.05em;}');
    if (l.scene_break === 'line') out.push('hr.break{border:0;border-top:1px solid;width:25%;margin:1.2em auto;clear:both;}');
    if (l.scene_break === 'space') out.push('p.break.space{margin:0.6em 0;}');
    if (l.scene_break === 'ornament') {
      out.push('p.break span.orn{font-size:1.4em;}', 'p.break img.orn.builtin{width:2.2em;height:auto;}', 'p.break img.orn.o-diamonds{width:6.5em;}');
      out.push('p.break img.orn{width:11.2em;height:auto;}');
      // Vellum's own rules for its swirl (Book 1's style.css and media.css).
      out.push('div.ornamental-break{text-align:center;margin:1.4em 0;page-break-inside:avoid;clear:both;}',
        'div.ornamental-break-block,div.ornamental-break-size-container{display:inline-block;}', 'div.ornamental-break-block{width:11.2em;}',
        'div.ornamental-break-size-container{width:18.8%;}', 'img.ornamental-break-image{width:100%;height:auto;vertical-align:top;}');
    }
    if (l.paragraphs === 'spaced') out.push('p{text-indent:0;margin-bottom:0.8em;}', 'div.screen p{margin-bottom:0;}');
    if (l.hyphenation === 'auto') out.push('p{-webkit-hyphens:auto;hyphens:auto;adobe-hyphenate:auto;}');
    if (l.hyphenation === 'off') out.push('p{-webkit-hyphens:none;hyphens:none;adobe-hyphenate:none;}');
    // System screens, letters, quotes, verse, texts and pictures kept whole on one page (2026-12-19; Vellum splits them).
    if (l.blocks === 'keep') out.push('div.screen,div.letter,blockquote.quote,div.verse,div.center,div.texts,div.pic{page-break-inside:avoid;break-inside:avoid;}');
    return out.length ? out.join('\n') + '\n' : '';
  }

  // The first words of a paragraph dressed as the look says: a drop cap, or the first words in small caps.
  // A paragraph that opens in italics or bold (Book 1's "*Ding!*") gets its drop cap inside them, as Vellum's file does
  // (Kyle, 2026-12-19: "the text isnt big first letter like i thought it should be").
  // A quote mark (straight, curly, or as the page writes it, &quot;) before the first letter goes in the drop cap's span
  // with the letter, as Vellum does ("first-letter-with-punctuation"; Gull audit, 2026-12-19: chapters 8 and 17 of Book 1
  // opened with a quote and had none). The span names its letter (dc-t) for the vellum look's nudges.
  const LEAD_MARKS = /^((?:&quot;|&#34;|&#39;|&apos;|["'\u201c\u201d\u2018\u2019(])*)([\p{L}\p{N}])/u;
  // The words in small caps after a scene break in the vellum look, as Kyle's Vellum file chose them: up to the first
  // comma or sentence end when that comes within five words ("An hour later,", "The second problem was easier.",
  // "Chink!"), else the first two words ("Noon was"). Other looks keep the first four words.
  function leadWords(t, vellum) {
    if (!vellum) { const w = /^(\S+(?:\s+\S+){0,3})/.exec(t); return w ? w[1] : ''; }
    const words = t.split(/(\s+)/);
    let out = '', n = 0;
    for (let i = 0; i < words.length; i++) {
      out += words[i];
      if (/\S/.test(words[i])) {
        n++;
        if (/[,.!?;:\u2026](?:["'\u201d\u2019)]|&quot;|&#39;)*$/.test(words[i])) return out;
        if (n >= 5) break;
      }
    }
    const two = /^(\S+(?:\s+\S+)?)/.exec(t);
    return two ? two[1] : '';
  }
  function opening(p, how, vellum) {
    const m = /^(<p class="first">)((?:<(?:em|strong|i|b)>)*)([^<]*)/.exec(p);
    if (!m || how === 'plain' || !m[3]) return p;
    const head = m[1] + m[2], t = m[3], rest = p.slice(m[0].length);
    if (how === 'dropcap') {
      const d = LEAD_MARKS.exec(t);
      if (!d) return p;
      const cls = 'dropcap dc-' + d[2].toLowerCase() + (d[1] ? ' dc-mark' : '');
      return head + '<span class="' + cls + '">' + d[0] + '</span>' + t.slice(d[0].length) + rest;
    }
    const w = leadWords(t, vellum);
    return w ? head + '<span class="lead">' + w + '</span>' + t.slice(w.length) + rest : p;
  }

  // A chapter's page dressed in the look: its number, its first paragraphs, its scene breaks. Both builders make the
  // page in the plain look first; this is the one place the look changes it.
  function dress(html, look, lang) {
    const l = look || LOOK_DEFAULT;
    let out = html.replace(/<span class="num">Chapter ([^<]+)<\/span> ?/g, (m, n) => {
      const label = chapterLabel(n, l, lang);
      return label ? '<span class="num">' + label + '</span> ' : '';
    });
    const w = langWords(lang);
    if (!w.en) out = out.replace(/<span class="num">(Prologue|Epilogue|Interlude)<\/span>/g, (m, k) => '<span class="num">' + w[k.toLowerCase()] + '</span>');
    out = out.split('<p class="break">* * *</p>').join(breakHtml(l));
    // A chapter's own heading picture (its Book Layout) takes the place of the look's.
    if (l.heading_image && out.indexOf('<div class="hpic cpic">') < 0) out = out.replace(/<section epub:type="(?:chapter|prologue|epilogue)">/, (m) => m + '<div class="hpic"><img src="' + pictureName('heading_image', l.heading_image) + '" alt=""/></div>');
    // Under the heading (Vellum 4.1): the picture moves below the chapter's heading.
    if (l.heading_image_place === 'below') out = out.replace(/(<div class="hpic[^"]*">[\s\S]*?<\/div>)(<h1 class="chapter">[\s\S]*?<\/h1>)/g, (m, pic, h) => h + pic.replace('class="hpic', 'class="hpic below'));
    // A heading straight after its picture is marked, so the stylesheet needs no "+" (Gull audit, 2026-12-19).
    out = out.replace(/(<div class="hpic(?! below)[^"]*"><img [^>]*\/><\/div>)<h1 class="chapter">/g, '$1<h1 class="chapter after-pic">');
    // The first paragraph of each chapter gets the first paragraph's look, the rest after_break's. A teaser's chapters
    // share a page, so the count starts again at each chapter heading (Gull audit, 2026-12-19).
    let k = 0;
    const vellum = l.heading_style === 'vellum';
    // Vellum's number sits in a block of its own, 2em tall, so the title is 2em under it whatever the reader's line
    // spacing (Kyle, 2026-12-20: "match vellum exactly").
    if (vellum) out = out.replace(/(<h1 class="chapter[^"]*">)(<span class="num">[^<]*<\/span>) ?/g, '$1<span class="nb">$2 </span>');
    if (vellum) out = out.replace(/(<h1 class="chapter[^"]*">)([\s\S]*?)(<\/h1>)/g, '$1<span class="hc">$2</span>$3');
    out = out.replace(/<h1 class="chapter|<p class="first">(?:<(?:em|strong|i|b)>)*[^<]*/g, (p) => {
      if (p === '<h1 class="chapter') { k = 0; return p; }
      return opening(p, k++ === 0 ? l.first_paragraph : l.after_break, vellum);
    });
    return out;
  }

  // ------------------------------------------------------------------ front and back pages
  const key = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const ALSO = /^also by\b/i;
  const HALF = /^half[ -]?title$/i;
  // Pages that carry no heading of their own and stay out of the contents: they are read as what they are.
  const QUIET = /^(copyright|dedication|epigraph|half[ -]?title)$/i;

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
    // Only books that are out (Kyle, 2026-12-20: "quest declimed 3 shouldnt ahow up in also by kyle heath, as its not
    // published"): their stage done, or their publishing stage ended. One on pre-order is the next book's link instead.
    const others = books.filter((b) => b.url && isOut(b) && key(b.title) !== key(current.title)).sort((a, b) => (a.number || 0) - (b.number || 0));
    const list = others.map((b) => '[' + b.title + '](' + b.url + ')').join('\n\n');
    const own = String(page.body || '').split(/\n\s*\n/).filter((para) => {
      if (current.url && para.indexOf(current.url) >= 0) return false;
      const labels = []; para.replace(/\[([^\]]+)\]\(/g, (m, l) => { labels.push(key(l)); return m; });
      return labels.indexOf(key(current.title)) < 0;
    }).join('\n\n').trim();
    // One linked title a line, as Vellum's Also by (Kyle, 2026-12-19: "also by is weird" about the series' name over them).
    const body = list + (list && own ? '\n\n' : '') + own;
    return { place: page.place, title: page.title, body };
  }

  // Pages written once for every book Kyle publishes, whatever its series (Gull, 2026-12-19; Kyle, 2026-12-19: "build
  // them all"): About the Author with its follow-me links, a newsletter page. A note at the top of the vault. A series'
  // page of the same name wins over it, and a book's own page wins over both (Vellum's shared elements).
  const EVERY_MATTER = 'Book Matter.md';

  // Words in braces on a page of matter that each book fills in for itself (Kyle, 2026-12-19: "make it so gull
  // automatically creates these for each book"), so the copyright page and the back pages are written once for every
  // book. A paragraph whose fill-in has nothing for this book is left out (no next book: no "Read the next book").
  // A link to book:next goes to the series' next book, at this store's address.
  const FILL_INS = [
    ['title', 'the book\'s title'], ['full title', 'title and subtitle, as on Amazon'], ['series and number', '"Quest Declined, Book One"'],
    ['author', 'the author'], ['year', 'the year it came out'], ['month and year', '"November 2026", when it came out'],
    ['publisher', 'the publisher, linked to its website'], ['next book', '"Quest Declined, Book Two"'], ['next title', 'the next book\'s title, "Quest Declined 2"'], ['pre-order or buy', 'pre-order until the next book is out, then buy'],
    ['read or pre-order', 'Pre-order until the next book is out, then Read (Kyle, 2026-12-20: "qd3 is on preorder, should say that")']
  ];
  const ymd = (v) => { const m = /^(\d{4})-(\d{2})/.exec(String(v || '')); return m ? { y: +m[1], m: +m[2] } : null; };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const seriesAndNumber = (seriesName, number) => (seriesName && number != null && number !== '' ? seriesName + ', Book ' + numberWord(Number(number)) : '');
  // A book is out once Sparrow has it past publishing: its publishing stage ended, or its stage is done (Kyle,
  // 2026-12-20: "maybe if the book in sparrow is in the published stage?").
  const isOut = (b) => Boolean(b && b.data && (ymd(b.data.publishing_end) || String(b.data.stage || '').trim() === 'done'));
  // What each fill-in is for one book. current: { title, data, number }; books: the series' books ({ title, number, url, data }).
  function fillValues(seriesName, books, current, when) {
    const d = (current && current.data) || {};
    const box = boxOf(d).length > 0;
    const out = ymd(d.release) || ymd(d.publishing_end) || (when ? { y: when.getFullYear(), m: when.getMonth() + 1 } : null);
    const num = current && current.number != null ? Number(current.number) : null;
    const next = box || num == null ? null : (books || []).filter((b) => b.number != null && Number(b.number) > num && !(b.data && b.data.bonus === true) && b.url)
      .sort((a, b) => a.number - b.number)[0] || null;
    const pub = String(d.publisher || '').trim(), site = String(d.publisher_url || '').trim();
    const subtitle = subtitleOf(current.title, d);
    return {
      'title': current.title || '', 'full title': String(d.long_title || '').trim() || (current.title + (subtitle ? ': ' + subtitle : '')),
      'series and number': box ? '' : seriesAndNumber(seriesName, num), 'author': String(d.author || '').trim(),
      'year': out ? String(out.y) : '', 'month and year': out ? MONTHS[out.m - 1] + ' ' + out.y : '',
      'publisher': pub && /^https?:\/\//i.test(site) ? '[' + pub + '](' + site + ')' : pub,
      'next book': next ? seriesAndNumber(seriesName, next.number) || next.title : '',
      'next title': next ? next.title : '',
      'pre-order or buy': next ? (isOut(next) ? 'buy' : 'pre-order') : '',
      'read or pre-order': next ? (isOut(next) ? 'Read' : 'Pre-order') : '',
      _next: next ? next.title : ''
    };
  }
  function fillPage(page, v) {
    const names = FILL_INS.map((f) => f[0]);
    const body = String(page.body || '').split(/\n\s*\n/).filter((para) => {
      let empty = false;
      para.replace(/\{([a-z -]+)\}/gi, (m, n) => { if (names.indexOf(n.toLowerCase()) >= 0 && !v[n.toLowerCase()]) empty = true; return m; });
      if (/\]\(book:next\)/i.test(para) && !v._next) empty = true;
      return !empty;
    }).map((para) => para.replace(/\{([a-z -]+)\}/gi, (m, n) => (names.indexOf(n.toLowerCase()) >= 0 ? v[n.toLowerCase()] : m))
      .replace(/\]\(book:next\)/gi, '](book:' + v._next + ')')).join('\n\n').trim();
    return { place: page.place, title: page.title, body };
  }

  // The pages to print: series pages and every-book pages merged in, Also by filled from the series, fill-ins filled,
  // empty pages left out. A bonus chapter (a bonus book that is not a box set) has only its own pages (Kyle,
  // 2026-12-19: "bonus chapters will not need them").
  function bookMatter(bookBody, seriesBody, seriesName, books, current, everyBody, when) {
    current = current || {};
    const d = current.data || {};
    const bonus = d.bonus === true && !boxOf(d).length;
    const v = fillValues(seriesName, books, current, when || new Date());
    return (bonus ? matterSections(bookBody) : mergeMatter(mergeMatter(matterSections(bookBody), matterSections(seriesBody)), matterSections(everyBody)))
      .map((p) => (ALSO.test(p.title) ? alsoBy(p, seriesName, (books || []).filter((b) => !(b.data && b.data.bonus === true)), current) : HALF.test(p.title) ? { place: p.place, title: p.title, body: '**' + String(current.title || '').replace(/\*/g, '') + '**' } : p))
      .map((p) => fillPage(p, v))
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
  // ------------------------------------------------------------------ the stores (Gull, phase 4)
  // One EPUB per store, as Vellum makes them. Each book keeps a link per store on its Book.md; a file links only to its
  // own store: Amazon's rules forbid links to other ebook stores in a Kindle book, and Apple, Google, Kobo and Nook
  // reject books that link to Amazon. "Any store" is the file for an aggregator (Draft2Digital and the like): its link
  // is your website or a universal link (Books2Read), and it carries no store's links.
  const STORES = [
    { key: 'kindle', label: 'Kindle', field: 'amazon_url', host: /(^|\.)(amazon\.[a-z.]+|amzn\.(?:to|com|eu))$/i, suffix: '' },
    { key: 'apple', label: 'Apple Books', field: 'apple_url', host: /(^|\.)(books\.apple\.com|itunes\.apple\.com|apple\.co)$/i, suffix: ' (Apple Books)' },
    { key: 'kobo', label: 'Kobo', field: 'kobo_url', host: /(^|\.)kobo\.com$/i, suffix: ' (Kobo)' },
    { key: 'nook', label: 'Nook', field: 'nook_url', host: /(^|\.)barnesandnoble\.com$/i, suffix: ' (Nook)' },
    { key: 'google', label: 'Google Play', field: 'google_url', host: /(^|\.)(play\.google\.com|books\.google\.[a-z.]+)$/i, suffix: ' (Google Play)' },
    { key: 'any', label: 'Any store', field: 'other_url', host: null, suffix: ' (any store)' }
  ];
  function storeOf(k) { return STORES.find((s) => s.key === k) || STORES[0]; }
  // A book's link for this store, from its Book.md properties.
  function storeLink(data, k) { return String((data || {})[storeOf(k).field] || '').trim(); }
  // A page with its links to other stores taken out (their words stay), and the words of each link taken out. A store
  // link to a book (`[Get Book 2 here](book:Quest Declined 2)`, 2026-12-19) becomes that book's link for this store;
  // shelf: { <title, lower case>: its link for this store }. One with no link for this store keeps its words and is
  // named in `unlinked`. A follow-me icon for another store (Amazon in the Apple Books file) goes, as in Vellum.
  function storeLinks(html, k, shelf) {
    const me = storeOf(k), dropped = [], unlinked = [];
    const other = (href) => {
      const host = (/^https?:\/\/([^/:?#]+)/i.exec(href) || [])[1] || '';
      return host && STORES.some((s) => s.host && s !== me && s.host.test(host));
    };
    const out = String(html).replace(/<a href="([^"]*)"((?: [a-z-]+="[^"]*")*)>([\s\S]*?)<\/a>/g, (m, href, attrs, label) => {
      if (/^(?:book|series):/i.test(href)) {
        // A link to a series' page in the store (2026-12-19; Vellum 4.1 added Google Play's series pages).
        const series = /^series:/i.test(href);
        const title = decodeURIComponent(href.slice(series ? 7 : 5)).replace(/&amp;/g, '&').trim();
        const url = (shelf || {})[(series ? 'series:' : '') + title.toLowerCase()] || '';
        if (url && !other(url)) return '<a href="' + x(url) + '"' + attrs + '>' + label + '</a>';
        unlinked.push(series ? title + ' (the series)' : title);
        return label;
      }
      if (!other(href)) return m;
      if (/class="fl"/.test(attrs)) return '';
      dropped.push(label.replace(/<[^>]+>/g, ''));
      return label;
    });
    return { html: out.replace(/<p class="follow">\s*<\/p>/g, ''), dropped, unlinked };
  }

  // Words with their store links to books made into links to "book:<title>", the rest by inline. inline(text) → html.
  // A link to a whole series is the same with series: ([See the whole series](series:Quest Declined)).
  const BOOK_LINK = /\[([^\]]+)\]\((book|series):\s*([^)]+?)\s*\)/g;
  function withBookLinks(text, inline) {
    const parts = String(text).split(BOOK_LINK);
    if (parts.length === 1) return inline(text);
    let out = '';
    for (let i = 0; i < parts.length; i += 4) {
      if (parts[i]) out += inline(parts[i]);
      if (i + 3 < parts.length) out += '<a href="' + parts[i + 2] + ':' + encodeURIComponent(parts[i + 3]) + '">' + inline(parts[i + 1]) + '</a>';
    }
    return out;
  }
  // Every book's link for this store by its title, for storeLinks. books: [{ title, data (its Book.md properties) }].
  // series: [{ name, data (its Series.md properties) }], each kept as "series:<name>".
  function shelfOf(books, k, series) {
    const out = {};
    (books || []).forEach((b) => { const u = storeLink(b.data, k); if (u && b.title) out[String(b.title).toLowerCase()] = u; });
    (series || []).forEach((s) => { const u = storeLink(s.data, k); if (u && s.name) out['series:' + String(s.name).toLowerCase()] = u; });
    return out;
  }
  // What the package file needs for this store: Apple Books shows a book's own fonts only when it is told to.
  function storeMeta(k, hasFonts) {
    if (storeOf(k).key !== 'apple' || !hasFonts) return { prefix: '', meta: '' };
    return { prefix: ' prefix="ibooks: http://vocabulary.itunes.apple.com/rdf/ibooks/vocabulary-extensions-1.0/"', meta: '<meta property="ibooks:specified-fonts">true</meta>' };
  }
  // The series' books that are on sale (they have a Kindle link) but have no link for this store, so Also by leaves
  // them out. books: [{ title, url (this store's), kindle (the Amazon link) }].
  function storeGaps(books, current, k) {
    if (storeOf(k).key === 'kindle') return [];
    return (books || []).filter((b) => b.kindle && !b.url && key(b.title) !== key((current || {}).title || '')).map((b) => b.title);
  }

  // ------------------------------------------------------------------ blocks inside a chapter (Gull, phase 3b)
  // Vellum's letters, text conversations, quotations, verse, centred text, page breaks and pictures, written in the
  // scene as plain Markdown so Sparrow, Gull and sf read the same words:
  //   ::: letter | texts [who is on the right] | quote | verse | center      the block's words, then a line with ::: alone
  //   ::: page-break                                                            alone, needs no closing line
  //   ![words](Map.png)                                                         a paragraph alone: a picture from Pictures/
  //   ::: picture [small|half|large] [left|right]                               a picture with its size, wrap and caption
  //   ![words](Map.png)                                                         (2026-12-19): the picture line, then the
  //   The caption.                                                              caption's lines, then ::: alone
  //   :::
  // A ::: line whose kind is not one of these stays as written, and the ready check lists it.
  //   ::: subhead [1|2|3|4]                                                      a title inside a chapter (2026-12-19), its
  //   The words                                                                level (1 the largest, the default), then :::
  const BLOCK_KINDS = ['letter', 'texts', 'quote', 'verse', 'center', 'follow', 'picture', 'subhead'];
  const PICTURE_SIZES = [['full', 'Full width'], ['large', 'Large'], ['half', 'Half'], ['small', 'Small']];
  const PICTURE_WRAPS = [['none', 'On its own'], ['left', 'Text round it, on the left'], ['right', 'Text round it, on the right']];
  // A picture block's options and caption: { alt, file, size, wrap, caption }, or null when its first line is no picture.
  function pictureBlock(opt, text) {
    const lines = String(text || '').split('\n');
    const i = lines.findIndex((l) => l.trim());
    const pic = i >= 0 ? PICTURE_PARA.exec(lines[i].trim()) : null;
    if (!pic) return null;
    const words = String(opt || '').toLowerCase().split(/\s+/);
    const size = (PICTURE_SIZES.find((z) => words.indexOf(z[0]) >= 0) || ['full'])[0];
    let wrap = (PICTURE_WRAPS.find((w) => w[0] !== 'none' && words.indexOf(w[0]) >= 0) || ['none'])[0];
    // Text runs round a picture only beside it: a full-width picture leaves no room, so it stands on its own.
    if (size === 'full') wrap = 'none';
    return { alt: pic[1], file: pic[2], size, wrap, caption: lines.slice(i + 1).join('\n').trim() };
  }
  const FENCE_OPEN = /^\s*:::\s*([a-z-]+)\s*(.*?)\s*$/i;
  const FENCE_CLOSE = /^\s*:::\s*$/;
  const PICTURE_PARA = /^!\[([^\]]*)\]\(([^/\\)\s]+\.(?:png|jpe?g))\)$/i;

  // A scene's prose cut into runs of plain prose and blocks: [{ type: 'prose', text } | { type: 'block', kind, opt, text }
  // | { type: 'page-break' } | { type: 'picture', alt, file }].
  function segments(text) {
    const out = [];
    let prose = [], block = null;
    const flush = () => {
      const t = prose.join('\n');
      prose = [];
      t.split(/\n\s*\n/).forEach((para) => {
        const pic = PICTURE_PARA.exec(para.trim());
        if (pic) out.push({ type: 'picture', alt: pic[1], file: pic[2] });
        else if (para.trim()) {
          const last = out[out.length - 1];
          if (last && last.type === 'prose') last.text += '\n\n' + para; else out.push({ type: 'prose', text: para });
        }
      });
    };
    String(text || '').split('\n').forEach((line) => {
      if (block) {
        if (FENCE_CLOSE.test(line)) { out.push(block); block = null; } else block.lines.push(line);
        return;
      }
      const o = FENCE_OPEN.exec(line);
      if (o && o[1].toLowerCase() === 'page-break') { flush(); out.push({ type: 'page-break' }); return; }
      if (o && BLOCK_KINDS.indexOf(o[1].toLowerCase()) >= 0) { flush(); block = { type: 'block', kind: o[1].toLowerCase(), opt: o[2], open: line, lines: [] }; return; }
      prose.push(line);
    });
    // A block never closed stays as written, so the ready check shows its ::: line instead of losing the chapter's end.
    if (block) prose.push(block.open, ...block.lines);
    flush();
    out.forEach((s, i) => {
      if (s.type !== 'block') return;
      s.text = s.lines.join('\n').replace(/^\n+|\n+$/g, '');
      // A picture block is a picture with its settings; one with no picture line stays as written for the check.
      if (s.kind === 'picture') {
        const pb = pictureBlock(s.opt, s.text);
        out[i] = pb ? Object.assign({ type: 'picture' }, pb) : { type: 'prose', text: s.open + '\n' + s.lines.join('\n') + '\n:::' };
        return;
      }
      delete s.lines; delete s.open;
    });
    return out;
  }

  // Every picture file a run of text names on a paragraph of its own (for gathering them from the vault).
  function pictureFiles(text) {
    return segments(text).filter((s) => s.type === 'picture').map((s) => s.file);
  }
  // The chapters' own heading pictures in a layout, as picture lines, to be gathered with the chapters' words.
  function layoutPictureTexts(layout) {
    return Object.keys((layout && layout.chapters) || {}).map((id) => layout.chapters[id].picture).filter(Boolean).map((f) => '![](' + f + ')');
  }

  // ------------------------------------------------------------------ subheads (2026-12-19)
  // Vellum 4.0's four levels of subhead. A subhead's level from its ::: line: 1 to 4, 1 when none is given.
  function subheadLevel(opt) { return Math.max(1, Math.min(4, parseInt(opt, 10) || 1)); }
  // A chapter page's subheads, each given an id, and the contents entries for the levels the look lists
  // (subhead_contents): [{ anchor, label, level }], level 1 to 4 under the chapter.
  function subheads(html, look) {
    const most = parseInt((look || {}).subhead_contents, 10) || 0;
    const entries = [];
    let n = 0;
    const out = String(html).replace(/<h([2-5]) class="sub l([1-4])">([\s\S]*?)<\/h\1>/g, (m, h, lv, words) => {
      n++;
      const id = 'sub' + n;
      if (+lv <= most) entries.push({ anchor: id, level: +lv,
        label: words.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&') });
      return '<h' + h + ' class="sub l' + lv + '" id="' + id + '">' + words + '</h' + h + '>';
    // The paragraph straight after a subhead is marked, so the stylesheet needs no "+" (Gull audit, 2026-12-19).
    }).replace(/(<h([2-5]) class="sub l[1-4]" id="sub\d+">[\s\S]*?<\/h\2>)(\s*)<p>/g, '$1$3<p class="after-sub">');
    return { html: out, entries };
  }

  // ------------------------------------------------------------------ follow-me links (2026-12-19)
  // Vellum's row of icons under About the Author. Written on any page as a block, one service a line:
  //   ::: follow
  //   Instagram: kyleheath            (a user name, made into the address below)
  //   Amazon: https://www.amazon.com/author/kyleheath
  //   :::
  // Each icon is a letter of GullFollow.ttf (Simple Icons' shapes, CC0; a ring round a letter for the rest), so it takes
  // the reader's ink colour in dark mode. When the font is not in the file, the names show instead. The Amazon icon is
  // left out of the other stores' files by storeLinks, as Vellum does.
  const FOLLOW = [
    ['amazon', 'Amazon', ''], ['bluesky', 'Bluesky', 'https://bsky.app/profile/{}'], ['bookbub', 'BookBub', 'https://www.bookbub.com/authors/{}'],
    ['facebook', 'Facebook', 'https://www.facebook.com/{}'], ['goodreads', 'Goodreads', ''], ['instagram', 'Instagram', 'https://www.instagram.com/{}'],
    ['linkedin', 'LinkedIn', 'https://www.linkedin.com/in/{}'], ['mastodon', 'Mastodon', ''], ['patreon', 'Patreon', 'https://www.patreon.com/{}'],
    ['pinterest', 'Pinterest', 'https://www.pinterest.com/{}'], ['ream', 'Ream', 'https://reamstories.com/{}'], ['snapchat', 'Snapchat', 'https://www.snapchat.com/add/{}'],
    ['substack', 'Substack', 'https://{}.substack.com'], ['threads', 'Threads', 'https://www.threads.net/@{}'], ['tiktok', 'TikTok', 'https://www.tiktok.com/@{}'],
    ['x', 'X', 'https://x.com/{}'], ['youtube', 'YouTube', 'https://www.youtube.com/@{}'], ['website', 'Website', ''], ['email', 'Email', '']
  ].map(([key, label, from], i) => ({ key, label, from, glyph: String.fromCharCode(0xe001 + i) }));
  const FOLLOW_FONT = { family: 'Gull Follow', file: 'GullFollow.ttf' };
  const FOLLOW_ALIAS = { twitter: 'x', 'amazon author page': 'amazon', 'amazon author': 'amazon', web: 'website', site: 'website', 'web site': 'website', mail: 'email', 'e-mail': 'email', newsletter: 'website', youtube: 'youtube', bsky: 'bluesky' };
  function followService(name) {
    const k = String(name || '').toLowerCase().trim();
    return FOLLOW.find((f) => f.key === (FOLLOW_ALIAS[k] || k) || f.label.toLowerCase() === k) || null;
  }
  // A link or a user name made into the address. '' when it cannot be.
  function followUrl(service, value) {
    const v = String(value || '').trim();
    if (!v) return '';
    if (/^https?:\/\/\S+\.\S+$/i.test(v)) return v;
    if (service.key === 'email') return /^(mailto:)?[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(v) ? (/^mailto:/i.test(v) ? v : 'mailto:' + v) : '';
    if (service.key === 'mastodon') { const m = /^@?([^@\s]+)@([^@\s]+\.[^@\s]+)$/.exec(v); return m ? 'https://' + m[2] + '/@' + m[1] : ''; }
    if (service.key === 'website') return /^[^\s/]+\.[^\s]+$/.test(v) ? 'https://' + v : '';
    if (!service.from) return '';
    const u = v.replace(/^@/, '');
    return /^[\w.-]+$/.test(u) ? service.from.replace('{}', u) : '';
  }
  // The lines of a follow block: [{ service, value, url }] in order; a line that names no service has service null.
  function followItems(text) {
    return String(text || '').split('\n').map((l) => /^\s*([^:]+?)\s*:\s*(.+?)\s*$/.exec(l)).filter(Boolean).map((m) => {
      const service = followService(m[1]);
      return { name: m[1], service: service ? service.key : null, value: m[2], url: service ? followUrl(service, m[2]) : '' };
    });
  }
  function followHtml(text) {
    const links = followItems(text).filter((it) => it.service && it.url).map((it) => {
      const s = FOLLOW.find((f) => f.key === it.service);
      return '<a href="' + x(it.url) + '" class="fl" aria-label="' + x(s.label) + '"><span class="fi">' + s.glyph + '</span><span class="fn">' + x(s.label) + '</span></a>';
    });
    return links.length ? '<p class="follow">' + links.join(' ') + '</p>' : '';
  }
  // Whether any of these words holds a follow block, so the file needs the icon font.
  const hasFollow = (t) => /^\s*:::\s*follow\b/im.test(String(t || ''));

  // A block as XHTML. f: { inline(text) → html }.
  function blockHtml(seg, f) {
    if (seg.type === 'page-break') return '<hr class="pagebreak"/>';
    if (seg.kind === 'subhead') {
      const lv = subheadLevel(seg.opt), h = 'h' + (lv + 1);
      return '<' + h + ' class="sub l' + lv + '">' + f.inline(seg.text.replace(/\s*\n\s*/g, ' ').trim()) + '</' + h + '>';
    }
    if (seg.kind === 'follow') return followHtml(seg.text);
    if (seg.type === 'picture') {
      const cls = 'pic' + (seg.size && seg.size !== 'full' ? ' s-' + seg.size : '') + (seg.wrap && seg.wrap !== 'none' ? ' w-' + seg.wrap : '');
      return '<div class="' + cls + '"><img src="pictures/' + x(seg.file) + '" alt="' + x(seg.alt) + '"/>' +
        (seg.caption ? '<p class="caption">' + f.inline(seg.caption.replace(/\n/g, ' ')) + '</p>' : '') + '</div>';
    }
    const paras = seg.text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    const lines = seg.text.split('\n');
    const dash = /^(?:—|--|-)\s*/;
    if (seg.kind === 'letter') {
      return '<div class="letter">' + paras.map((p, i) => {
        const sign = i === paras.length - 1 && i > 0 && dash.test(p);
        return '<p' + (sign ? ' class="sign"' : '') + '>' + f.inline(p.replace(/\n/g, ' ')) + '</p>';
      }).join('') + '</div>';
    }
    if (seg.kind === 'quote') {
      return '<blockquote class="quote">' + paras.map((p, i) => {
        const cite = i === paras.length - 1 && i > 0 && dash.test(p);
        return '<p' + (cite ? ' class="cite"' : '') + '>' + f.inline(cite ? '— ' + p.replace(dash, '') : p.replace(/\n/g, ' ')) + '</p>';
      }).join('') + '</blockquote>';
    }
    if (seg.kind === 'verse' || seg.kind === 'center') {
      let gap = false;
      const out = [];
      lines.forEach((l) => {
        if (!l.trim()) { gap = out.length > 0; return; }
        out.push('<p' + (gap ? ' class="sp"' : '') + '>' + f.inline(l.trim()) + '</p>');
        gap = false;
      });
      return '<div class="' + seg.kind + '">' + out.join('') + '</div>';
    }
    // texts: one message a line, "Name: words". The right side is the name given after ::: texts, else whoever speaks first.
    const msgs = lines.map((l) => /^\s*([^:]{1,40}?):\s+(.+)$/.exec(l)).filter(Boolean).map((m) => ({ who: m[1].trim(), words: m[2] }));
    const me = (seg.opt || (msgs[0] ? msgs[0].who : '')).toLowerCase();
    let last = '';
    return '<div class="texts">' + msgs.map((m) => {
      const mine = m.who.toLowerCase() === me;
      const name = m.who !== last ? '<span class="who">' + f.inline(m.who) + '</span>' : '';
      last = m.who;
      return '<p class="msg ' + (mine ? 'me' : 'them') + '">' + name + f.inline(m.words) + '</p>';
    }).join('') + '</div>';
  }

  // How the blocks look in the ebook (Vellum's own look, as plain as a Kindle shows well).
  const BLOCK_CSS = [
    'div.letter{margin:1.2em 1.5em;font-style:italic;}',
    'div.letter p{text-indent:0;margin:0 0 0.6em;}',
    'div.letter p.sign{text-align:right;}',
    'blockquote.quote{margin:1.2em 1.5em;}',
    'blockquote.quote p{text-indent:0;margin:0 0 0.5em;}',
    'blockquote.quote p.cite{text-align:right;font-style:italic;}',
    'div.verse{margin:1.2em 1.5em;}',
    'div.verse p,div.center p{text-indent:0;margin:0;}',
    'div.verse p.sp,div.center p.sp{margin-top:0.8em;}',
    'div.center{margin:1.2em 0;}',
    'div.center p{text-align:center;}',
    'div.texts{margin:1.2em 0;}',
    'div.texts p.msg{text-indent:0;margin:0.3em 0;padding:0.35em 0.7em;border:1px solid;border-radius:0.8em;}',
    'div.texts p.them{margin-right:25%;}',
    'div.texts p.me{margin-left:25%;text-align:right;}',
    'div.texts span.who{display:block;font-size:0.75em;font-weight:bold;}',
    'div.texts p.me span.who{display:none;}',
    'div.pic{text-align:center;margin:1em 0;}',
    'div.pic img{width:100%;height:auto;}',
    'div.pic.s-large img{width:75%;}',
    'div.pic.s-half img{width:50%;}',
    'div.pic.s-small img{width:33%;}',
    'div.pic p.caption{text-indent:0;text-align:center;font-size:0.85em;font-style:italic;margin:0.4em 0 0;}',
    'div.pic.w-left,div.pic.w-right{margin:0.3em 0 0.6em;}',
    'div.pic.w-left{float:left;margin-right:1em;}',
    'div.pic.w-right{float:right;margin-left:1em;}',
    'div.pic.w-left.s-large,div.pic.w-right.s-large{width:60%;}',
    'div.pic.w-left.s-half,div.pic.w-right.s-half{width:50%;}',
    'div.pic.w-left.s-small,div.pic.w-right.s-small{width:33%;}',
    'div.pic.w-left img,div.pic.w-right img{width:100%;}',
    'div.hpic.cpic{text-align:center;margin:1.5em 0 0;}',
    'div.hpic.cpic img{width:50%;height:auto;}',
    'h1.chapter.after-pic{margin-top:0.8em;}',
    'hr.pagebreak{border:0;margin:0;page-break-after:always;}',
    '.sub{text-align:center;text-indent:0;font-weight:bold;margin:1.6em 0 0.8em;page-break-after:avoid;}',
    'h2.sub{font-size:1.2em;}',
    'h3.sub{font-size:1.05em;}',
    'h4.sub{font-size:1em;}',
    'h5.sub{font-size:1em;font-weight:normal;font-style:italic;}',
    'p.after-sub{text-indent:0;}',
    'p.follow{text-align:center;text-indent:0;margin:1.2em 0;}',
    'p.follow a{text-decoration:none;margin:0 0.25em;}',
    'p.follow span.fi{display:none;}'
  ].join('\n') + '\n';

  // CSS for the files that came with the pages rather than the look: the follow-me icon font, when it is in the file.
  function assetCss(assets) {
    if (!(assets || []).some((a) => a.key === 'follow')) return '';
    return '@font-face{font-family:"' + FOLLOW_FONT.family + '";src:url(fonts/' + FOLLOW_FONT.file + ');}\n' +
      'p.follow span.fi{display:inline;font-family:"' + FOLLOW_FONT.family + '",sans-serif;font-size:1.6em;}\np.follow span.fn{display:none;}\n';
  }

  // ------------------------------------------------------------------ the book's layout (Gull, phase 3)
  // A book's `Book Layout.md` (type book-layout; Gull, phase 3, 2026-12-18; Kyle, 2026-12-17: "build the app as planned")
  // says how its chapters sit in the book, as Vellum's chapter settings, parts and teasers did. Each section is a
  // heading, then `key: value` lines, then words:
  //   ## Chapter CH-001        kind: prologue | epilogue | interlude | unnumbered (default chapter), subtitle: ..., heading: hidden
  //   ## Part: Part One        starts: CH-001, subtitle: ...; the words go on the part's own page
  //   ## Teaser: <book title>  chapters: 1; the words go before the next book's first chapters
  // A chapter is named by its chapter_id, never its number, so moving chapters never moves the settings.
  const CHAPTER_KINDS = [['chapter', 'Chapter'], ['prologue', 'Prologue'], ['epilogue', 'Epilogue'], ['interlude', 'Interlude'], ['unnumbered', 'No number']];
  const LAYOUT_KEYS = { chapter: ['kind', 'subtitle', 'heading', 'picture'], part: ['starts', 'subtitle'], teaser: ['chapters'] };

  function layoutOf(body) {
    const out = { chapters: {}, parts: [], teasers: [] };
    let cur = null;
    const done = () => {
      if (!cur) return;
      const words = cur.lines.join('\n').trim();
      if (cur.type === 'chapter' && /^CH-\d+$/i.test(cur.name)) {
        const kind = CHAPTER_KINDS.some((k) => k[0] === cur.v.kind) ? cur.v.kind : 'chapter';
        out.chapters[cur.name.toUpperCase()] = { kind, subtitle: cur.v.subtitle || '', heading: cur.v.heading === 'hidden' ? 'hidden' : 'shown' };
        // A picture over this chapter's heading (2026-12-19), a file in the book's Pictures/ folder.
        const pic = /^[^/\\]+\.(?:png|jpe?g)$/i.test(cur.v.picture || '') ? cur.v.picture : '';
        if (pic) out.chapters[cur.name.toUpperCase()].picture = pic;
      }
      if (cur.type === 'part' && cur.name) out.parts.push({ name: cur.name, starts: String(cur.v.starts || '').toUpperCase(), subtitle: cur.v.subtitle || '', body: words });
      if (cur.type === 'teaser' && cur.name) out.teasers.push({ book: cur.name, chapters: Math.max(1, Math.min(5, parseInt(cur.v.chapters, 10) || 1)), body: words });
    };
    String(body || '').replace(/<!--[\s\S]*?-->/g, '').replace(/\r\n?/g, '\n').split('\n').forEach((line) => {
      const h = /^##\s+(chapter|part|teaser)\b\s*:?\s*(.*?)\s*$/i.exec(line);
      if (h) { done(); cur = { type: h[1].toLowerCase(), name: h[2], v: {}, lines: [], words: false }; return; }
      if (!cur) return;
      const kv = /^([a-z_]+)\s*:\s*(.*?)\s*$/.exec(line);
      if (!cur.words && kv && LAYOUT_KEYS[cur.type].indexOf(kv[1]) >= 0) { cur.v[kv[1]] = kv[2]; return; }
      if (line.trim()) cur.words = true;
      cur.lines.push(line);
    });
    done();
    return out;
  }

  // A layout's sections back as text, in the order given: what Gull saves. layout: as layoutOf gives it.
  function layoutText(layout) {
    const out = [];
    Object.keys(layout.chapters || {}).forEach((id) => {
      const c = layout.chapters[id];
      const lines = [];
      if (c.kind && c.kind !== 'chapter') lines.push('kind: ' + c.kind);
      if (c.subtitle) lines.push('subtitle: ' + c.subtitle);
      if (c.heading === 'hidden') lines.push('heading: hidden');
      if (c.picture) lines.push('picture: ' + c.picture);
      if (lines.length) out.push('## Chapter ' + id + '\n' + lines.join('\n'));
    });
    (layout.parts || []).forEach((p) => out.push('## Part: ' + p.name + '\nstarts: ' + p.starts + (p.subtitle ? '\nsubtitle: ' + p.subtitle : '') + (p.body ? '\n\n' + p.body : '')));
    (layout.teasers || []).forEach((t) => out.push('## Teaser: ' + t.book + '\nchapters: ' + t.chapters + (t.body ? '\n\n' + t.body : '')));
    return out.length ? out.join('\n\n') + '\n' : '';
  }

  // A chapter's heading as written: "Chapter 3: Tank" gives { num: '3', title: 'Tank' }.
  function headingParts(heading) {
    const m = /^Chapter\s+(\S+?)\s*:\s*(.+)$/.exec(String(heading || '')) || /^Chapter\s+(\S+)$/.exec(String(heading || ''));
    return m ? { num: m[1], title: m[2] || '' } : { num: '', title: String(heading || '') };
  }

  // The book's body pages in reading order: part pages, chapters (numbered past any prologue or unnumbered chapter),
  // then teasers. chs: [{ id (chapter_id), num, heading, parts }]; teasers: [{ book, body, chapters: [same] }];
  // f: { prose(text) → html, inline(text) → html }. Each page: { id, label, html, type, kind, level }, html undressed.
  function arrange(chs, layout, teasers, f) {
    layout = layout || { chapters: {}, parts: [], teasers: [] };
    const pages = [];
    let skipped = 0, inPart = false, partN = 0;
    const heading = (label, title, subtitle) => '<h1 class="chapter">' + (label ? '<span class="num">' + x(label) + '</span>' + (title || subtitle ? ' ' : '') : '') +
      (title ? '<span class="ctitle">' + f.inline(title) + '</span>' : '') + (subtitle ? (title ? ' ' : '') + '<span class="csub">' + f.inline(subtitle) + '</span>' : '') + '</h1>';
    const body = (c) => c.parts.map((part) => f.prose(part)).join('\n<p class="break">* * *</p>\n');
    chs.forEach((c, i) => {
      const set = (c.id && layout.chapters[String(c.id).toUpperCase()]) || { kind: 'chapter', subtitle: '', heading: 'shown' };
      layout.parts.filter((p) => p.starts && c.id && p.starts === String(c.id).toUpperCase()).forEach((p) => {
        partN++; inPart = true;
        pages.push({ id: 'part' + partN, label: p.name + (p.subtitle ? ': ' + p.subtitle : ''), kind: 'part', type: 'bodymatter', level: 0,
          html: '<section class="part" epub:type="part"><h1 class="part"><span class="num">' + f.inline(p.name) + '</span>' + (p.subtitle ? ' <span class="ctitle">' + f.inline(p.subtitle) + '</span>' : '') + '</h1>' +
            (p.body ? '\n' + f.prose(p.body, 'noindent', true) : '') + '</section>' });
      });
      const hp = headingParts(c.heading);
      const title = hp.title === 'Unnumbered' ? '' : hp.title;
      let label = '';
      if (set.kind === 'chapter') label = c.num != null && hp.num ? 'Chapter ' + (/^\d+$/.test(hp.num) ? +hp.num - skipped : hp.num) : '';
      else { skipped++; if (set.kind !== 'unnumbered') label = CHAPTER_KINDS.find((k) => k[0] === set.kind)[1]; }
      const toc = label ? label + (title ? ': ' + title : '') : title || 'Unnumbered';
      const type = set.kind === 'prologue' || set.kind === 'epilogue' ? set.kind : 'chapter';
      const h = set.heading === 'hidden' ? '' : heading(label, title || (label ? '' : 'Unnumbered'), set.subtitle);
      pages.push({ id: 'ch' + String(i + 1).padStart(3, '0'), label: toc, kind: 'chapter', type: 'bodymatter', level: inPart ? 1 : 0, chapterKind: set.kind,
        html: '<section epub:type="' + type + '">' + (set.picture ? '<div class="hpic cpic"><img src="pictures/' + x(set.picture) + '" alt=""/></div>' : '') + h + '\n' + body(c) + '</section>' });
    });
    // A teaser whose book is not found (null) or has no chapters yet is left out; the others keep their numbers.
    (teasers || []).forEach((t, i) => {
      if (!t || !t.chapters || !t.chapters.length) return;
      const chHtml = t.chapters.map((c) => { const hp = headingParts(c.heading); return heading(hp.num ? 'Chapter ' + hp.num : '', hp.title, '') + '\n' + body(c); }).join('\n');
      pages.push({ id: 'teaser' + (i + 1), label: 'Read the start of ' + t.book, kind: 'teaser', type: '', level: 0,
        html: '<section class="teaser" epub:type="chapter"><h2 class="teaser">' + f.inline(t.book) + '</h2>' + (t.body ? '\n' + f.prose(t.body, 'noindent', true) : '') + '\n' + chHtml + '</section>' });
    });
    return pages;
  }

  // The contents as a nested list: chapters inside their part. entries: [{ href, label, level }]; t makes text safe.
  // With the look's numbered contents (Vellum's), "Chapter 5: The Farmstead" is listed "5. The Farmstead".
  // Parts, their chapters, the chapters' subheads, but never more than two levels: anything deeper is folded into the
  // second (Amazon allows two; per Gemini's audit of 2026-12-19, not checked against Amazon's page). Labels in the book's
  // language (lang). visible: the contents page a reader turns to, where the number stands outside the link as in
  // Vellum's contents.xhtml; else the Go To list, where the whole label is the link ("1. Retired").
  function navLabel(label, look, lang) {
    const m = look && look.contents === 'numbered' ? /^Chapter\s+(\d+)(?:\s*:\s*(.+))?$/.exec(label) : null;
    return m ? { num: m[1] + '. ', words: m[2] || tocLabel('Chapter ' + m[1], lang) } : { num: '', words: tocLabel(label, lang) };
  }
  function navList(entries, t, look, lang, visible) {
    let html = '', cur = -1;
    entries.forEach((e) => {
      const nl = navLabel(e.label, look, lang);
      const a = visible && nl.num ? '<span class="tn">' + nl.num + '</span><a href="' + e.href + '">' + t(nl.words) + '</a>' : '<a href="' + e.href + '">' + t(nl.num + nl.words) + '</a>';
      const lv = Math.max(0, Math.min(+e.level || 0, cur + 1, 1));
      if (cur < 0) html += '<li>' + a;
      else if (lv > cur) html += '<ol><li>' + a;
      else { for (let k = cur; k > lv; k--) html += '</li></ol>'; html += '</li><li>' + a; }
      cur = lv;
    });
    for (let k = cur; k > 0; k--) html += '</li></ol>';
    return html + (cur >= 0 ? '</li>' : '');
  }

  // The contents as Vellum makes them (Gull audit, 2026-12-19): the Go To list in nav.xhtml, with the title page, the
  // copyright page and the contents page at its top (other front pages kept in their place, in the reading order); the contents page a reader turns to in
  // contents.xhtml, in the reading order; and toc.ncx with the same labels as the Go To list, from one helper.
  // toc: [{ href, label, level }]; t makes text safe; at: { copyright: its file name or '', first: the first chapter's
  // file name or '' }. Answers { nav, page, ncx } (the bodies of nav.xhtml and contents.xhtml, and the navMap's points).
  function contents(toc, t, look, lang, at) {
    const w = langWords(lang);
    at = at || {};
    // In the reading order, as EPUBCheck asks: the title page, the front pages (the copyright page among them, where
    // it sits), the contents page, then the rest.
    const num = (e) => +(/^front(\d+)\.xhtml$/.exec(e.href) || [])[1];
    const front = toc.filter((e) => num(e)).concat(at.copyright && !toc.some((e) => e.href === at.copyright) ? [{ href: at.copyright, label: w.copyright, level: 0 }] : [])
      .sort((a, b) => num(a) - num(b));
    const goTo = [{ href: 'title.xhtml', label: w.titlePage, level: 0 }].concat(front, [{ href: 'contents.xhtml', label: w.contents, level: 0 }], toc.filter((e) => !num(e)));
    const landmarks = '<nav epub:type="landmarks" hidden="hidden"><ol><li><a epub:type="titlepage" href="title.xhtml">' + t(w.titlePage) + '</a></li>' +
      (at.copyright ? '<li><a epub:type="copyright-page" href="' + at.copyright + '">' + t(w.copyright) + '</a></li>' : '') +
      '<li><a epub:type="toc" href="contents.xhtml">' + t(w.contents) + '</a></li>' +
      (at.first ? '<li><a epub:type="bodymatter" href="' + at.first + '">Start</a></li>' : '') + '</ol></nav>';
    const label = (e) => { const nl = navLabel(e.label, look, lang); return nl.num + nl.words; };
    return {
      nav: '<nav epub:type="toc" id="toc"><h1>' + t(w.contents) + '</h1><ol>' + navList(goTo, t, look, lang) + '</ol></nav>' + landmarks,
      page: '<section class="contents" epub:type="toc" id="contents"><h2>' + t(w.contents) + '</h2><ol>' + navList(toc, t, look, lang, true) + '</ol></section>',
      ncx: goTo.map((e, i) => '<navPoint id="n' + (i + 1) + '" playOrder="' + (i + 1) + '"><navLabel><text>' + t(label(e)) + '</text></navLabel><content src="' + e.href + '"/></navPoint>').join('')
    };
  }

  // The back pages together on one page: the first page's section marked "top", so the stylesheet needs no :first-child.
  function together(htmls) {
    return '<div class="together">' + htmls.map((h, i) => (i ? h : h.replace(/^<section class="matter/, '<section class="matter top'))).join('\n') + '</div>';
  }

  // The package file's lines for the book (Gull audit, 2026-12-19, from Vellum's content.opf): the title with its
  // subtitle as on the cover, the author with their role and sort name ("Heath, Kyle"), and what the book offers a
  // reader who uses assistive technology. t makes text safe.
  const fullTitle = (title, subtitle) => (subtitle ? title + ': ' + subtitle : title);
  function fileAs(author) {
    const a = String(author || '').trim();
    const m = /^(.+?)\s+(\S+)$/.exec(a);
    return m ? m[2] + ', ' + m[1] : a;
  }
  function creatorXml(author, t) {
    if (!author) return '';
    return '<dc:creator id="creator">' + t(author) + '</dc:creator><meta refines="#creator" property="role" scheme="marc:relators">aut</meta>' +
      '<meta refines="#creator" property="file-as">' + t(fileAs(author)) + '</meta>';
  }
  function a11yXml(pictures) {
    return '<meta property="schema:accessMode">textual</meta>' + (pictures ? '<meta property="schema:accessMode">visual</meta>' : '') +
      '<meta property="schema:accessModeSufficient">textual</meta>' +
      '<meta property="schema:accessibilityFeature">structuralNavigation</meta><meta property="schema:accessibilityFeature">tableOfContents</meta>' +
      '<meta property="schema:accessibilityFeature">readingOrder</meta><meta property="schema:accessibilityHazard">none</meta>' +
      '<meta property="schema:accessibilitySummary">The book has a table of contents, headings for its chapters and one reading order.</meta>';
  }
  // The package's prefix attribute: schema: for the lines above, and the store's own (storeMeta) when it has one.
  function packagePrefix(sm) {
    const own = /prefix="([^"]*)"/.exec((sm && sm.prefix) || '');
    return ' prefix="' + (own ? own[1] + ' ' : '') + 'schema: http://schema.org/"';
  }

  // The back pages as the file's pages: each its own, or (the look's back_pages: together, as Vellum made Book 1's)
  // every run of them on one page, a picture page still a page of its own. pages: [{ title, body }]; answers groups of
  // their indexes in order. A page together with others has no heading over the whole and stays out of the contents
  // (Kyle, 2026-12-19: Book 1's back page was untitled "to keep a header from appearing").
  function backGroups(pages, look) {
    const together = look && look.back_pages === 'together';
    const out = [];
    let run = null;
    (pages || []).forEach((p, i) => {
      if (!together || picturePage(p.body)) { run = null; out.push([i]); return; }
      if (!run) { run = []; out.push(run); }
      run.push(i);
    });
    return out;
  }

  // The book's last page (Kyle, 2026-12-20: "lets format our books like a1"). With the look's next_book: end, the back
  // page named Read the Next Book goes under the last chapter instead of with the back pages: its index in pages
  // ([{ title, body }]), or -1. A picture page stays a page of its own.
  // With next_book: all, every back page goes there too (a picture page stays a page of its own), Read the Next Book
  // first. Answers the indexes in pages ([{ title, body }]) that go under the story, in the order they show.
  const NEXT_PAGE = /^read the next book$/i;
  function endPages(pages, look) {
    const mode = look && look.next_book;
    if (mode !== 'end' && mode !== 'all') return [];
    const list = (pages || []).map((p, i) => ({ p, i })).filter((e) => !picturePage(e.p.body));
    const next = list.filter((e) => NEXT_PAGE.test(String(e.p.title || '').trim())).map((e) => e.i).slice(0, 1);
    return mode === 'end' ? next : next.concat(list.map((e) => e.i).filter((i) => next.indexOf(i) < 0));
  }
  // What follows the story's last line on its page: The End (the look's the_end) and the pages that go there (their
  // html, in order). Empty when there is neither.
  function endOfBook(look, lang, htmls) {
    let h = '';
    if (look && look.the_end === 'italic') h += '<p class="theend">' + x(langWords(lang).theEnd) + '</p>';
    if (htmls && htmls.length) h += '<div class="endnext">' + htmls.join('\n') + '</div>';
    return h;
  }
  // The last chapter among arrange's pages (teasers and parts are not chapters), or -1.
  function lastChapter(pages) {
    for (let i = (pages || []).length - 1; i >= 0; i--) if (pages[i].kind === 'chapter') return i;
    return -1;
  }

  // ------------------------------------------------------------------ box sets (2026-12-19)
  // A box set (Kyle, 2026-12-19: "build them all") is a book of its own whose Book.md names its books in reading order:
  //   box_set: Quest Declined | Quest Declined 2 | Quest Declined 3
  // It has no chapters of its own: each book is a volume, made from that book's chapters as they are now, so a fix in
  // Book 1 is in the set the next time it is made. A volume opens on its own title page ("Book One", its title and
  // subtitle), its chapters numbered afresh with its own layout (prologue, parts); the set's own front and back pages and
  // look go round them. box_contents: chapters (the default: each book's chapters under it) or books (the books alone).
  // The file's details (2026-12-19, Kyle: "build them all"; Vellum's ISBN, contributors and language): from Book.md's
  // isbn, language (a code: en, en-GB, de) and contributors ("Editor: Jane Doe | Cover: Sam Lee"). The file always has
  // its own id (bookId); an ISBN goes in beside it. A role Gull does not know is a contributor.
  const ROLES = { editor: 'edt', illustrator: 'ill', 'cover designer': 'cov', 'cover artist': 'cov', cover: 'cov', translator: 'trl', narrator: 'nrt',
    foreword: 'aui', introduction: 'aui', afterword: 'aft', designer: 'bkd', 'book designer': 'bkd', photographer: 'pht', maps: 'ctg', map: 'ctg', cartographer: 'ctg', proofreader: 'pfr', contributor: 'ctb' };
  function isbnOk(d) {
    if (/^\d{13}$/.test(d)) return d.split('').reduce((n, c, i) => n + (+c) * (i % 2 ? 3 : 1), 0) % 10 === 0;
    if (/^\d{9}[\dX]$/.test(d)) return d.split('').reduce((n, c, i) => n + (c === 'X' ? 10 : +c) * (10 - i), 0) % 11 === 0;
    return false;
  }
  function bookMeta(data) {
    data = data || {};
    const lang = String(data.language || '').trim();
    const raw = String(data.isbn || '').trim();
    const digits = raw.replace(/[^0-9Xx]/g, '').toUpperCase();
    const problems = [];
    const language = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang) ? lang : 'en';
    if (lang && language !== lang) problems.push('The language "' + lang + '" is not a language code. Use one like en, en-GB or de, on the Title page.');
    const isbn = digits && isbnOk(digits) ? digits : '';
    if (raw && !isbn) problems.push('The ISBN "' + raw + '" is not a whole ISBN (its last digit does not check). Copy it again from where you bought it, on the Title page.');
    const contributors = String(data.contributors || '').split('|').map((c) => c.trim()).filter(Boolean).map((c) => {
      const m = /^([^:]{1,40}):\s*(.+)$/.exec(c);
      return m ? { role: m[1].trim(), name: m[2].trim() } : { role: 'Contributor', name: c };
    });
    return { language, isbn, contributors, problems };
  }
  // The package file's lines for them (dc:language is written by the builders with the language).
  function metaXml(meta, t) {
    if (!meta) return '';
    return (meta.isbn ? '<dc:identifier id="isbn">urn:isbn:' + meta.isbn + '</dc:identifier>' : '') +
      (meta.contributors || []).map((c, i) => '<dc:contributor id="contrib' + (i + 1) + '">' + t(c.name) + '</dc:contributor><meta refines="#contrib' + (i + 1) + '" property="role" scheme="marc:relators">' + (ROLES[c.role.toLowerCase()] || 'ctb') + '</meta>').join('');
  }

  function boxOf(data) {
    return String((data && data.box_set) || '').split('|').map((t) => t.trim()).filter(Boolean);
  }
  // volumes: [{ title, subtitle, number, chapters, layout } | null (not found)]; f as arrange's.
  function arrangeSet(volumes, f, contents) {
    const pages = [];
    (volumes || []).forEach((v, i) => {
      if (!v || !v.chapters || !v.chapters.length) return;
      const pre = 'v' + (i + 1);
      const label = v.number != null && v.number !== '' ? 'Book ' + numberWord(+v.number) : '';
      pages.push({ id: pre + 'title', label: v.title, kind: 'volume', type: 'bodymatter', level: 0,
        html: '<section class="volume" epub:type="part"><h1 class="volume">' + (label ? '<span class="num">' + x(label) + '</span> ' : '') + '<span class="ctitle">' + f.inline(v.title) + '</span>' +
          (v.subtitle ? ' <span class="csub">' + f.inline(v.subtitle) + '</span>' : '') + '</h1></section>' });
      // Each page one level under its book, so a book's parts keep their place; the contents fold anything deeper.
      arrange(v.chapters, v.layout, [], f).forEach((pg) => pages.push(Object.assign({}, pg, { id: pre + pg.id, level: contents === 'books' ? -1 : pg.level + 1 })));
    });
    return pages;
  }
  // What the ready check says about a set's books: one not found, one with no chapters yet.
  function boxProblems(titles, volumes) {
    const out = [];
    (titles || []).forEach((t, i) => {
      const v = (volumes || [])[i];
      if (!v) out.push('The box set names "' + t + '", but there is no book with that title. Fix the name in the box set, or take it out.');
      else if (!v.chapters || !v.chapters.length) out.push(t + ' has no written chapters yet, so it is left out of the box set.');
    });
    if (!(titles || []).length) out.push('The box set has no books in it yet. Add them under Books.');
    return out;
  }

  // Pictures in front and back pages (a map, a full-page picture): `![words](Map.png)` alone on a page. The file lives in
  // the book's (or the series') Pictures/ folder and goes in the book as pictures/<name>.
  const PICTURE_LINE = /^!\[([^\]]*)\]\(([^/\\)]+\.(?:png|jpe?g))\)$/i;
  function picturePage(body) {
    const m = PICTURE_LINE.exec(String(body || '').trim());
    return m ? { alt: m[1], file: m[2] } : null;
  }
  function pictureAssets(matter, folders, texts) {
    const out = [], seen = {};
    if ((matter || []).some((p) => hasFollow(p.body)) || (texts || []).some(hasFollow)) {
      out.push({ key: 'follow', file: FOLLOW_FONT.file, paths: [FONT_DIR + FOLLOW_FONT.file], name: 'fonts/' + FOLLOW_FONT.file, type: 'font/ttf' });
    }
    const files = (matter || []).map((p) => picturePage(p.body)).filter(Boolean).map((p) => p.file);
    (texts || []).forEach((t) => pictureFiles(t).forEach((f) => files.push(f)));
    files.forEach((file) => {
      const pic = { file };
      if (seen[pic.file]) return;
      seen[pic.file] = true;
      out.push({ key: 'picture', file: pic.file, paths: (folders || []).filter(Boolean).map((f) => (f === '.' ? '' : f + '/') + 'Pictures/' + pic.file), name: 'pictures/' + pic.file, type: /\.png$/i.test(pic.file) ? 'image/png' : 'image/jpeg' });
    });
    return out;
  }
  function pictureHtml(pic) {
    return '<section class="matter picture"><p class="pic"><img src="pictures/' + x(pic.file) + '" alt="' + x(pic.alt) + '"/></p></section>';
  }

  // Words the book leaves out because of a writing mark (Gull audit, 2026-12-19), as plain sentences. left: [{ label (the
  // chapter, "Chapter 8"), why, mark, words, text }] from Prose.dropped. A mark that hides words on purpose (a note to
  // yourself) can stay; the sentence says so.
  const WHY = { fence: (m) => 'a ' + m.replace(/^\s*(```|~~~).*$/, '$1') + ' line', callout: () => 'a note box (a "> [!" line)', heading: (m) => 'a "' + m + '" heading line', comment: (m) => (m === '%%' ? '%% marks' : '<!-- --> marks') };
  function leftOutProblems(left) {
    return (left || []).slice(0, 8).map((d) => d.label + ' leaves ' + d.words + (d.words === 1 ? ' word' : ' words') + ' out of the book because of ' + (WHY[d.why] || WHY.comment)(d.mark || '') + ': "' + d.text +
      '". Take the mark out to keep them in, or leave it if they are notes to yourself.').concat((left || []).length > 8 ? ['And ' + ((left || []).length - 8) + ' more places where words are left out.'] : []);
  }
  // A chapter's words left out and whether it still has a highlight, for the check. chapters: [{ label, bodies (the
  // scenes' words as written) }]; dropped: Prose.dropped.
  function leftOut(chapters, dropped) {
    const left = [], marked = [];
    (chapters || []).forEach((c) => {
      (c.bodies || []).forEach((b) => dropped(b).forEach((d) => left.push(Object.assign({ label: c.label }, d))));
      if ((c.bodies || []).some((b) => /==[^=\n]+==/.test(b)) && marked.indexOf(c.label) < 0) marked.push(c.label);
    });
    return { left, marked };
  }

  function check(input) {
    const problems = [], good = [];
    (input.details || []).forEach((d) => problems.push(d));
    const chapters = input.pages.filter((p) => p.kind === 'chapter');
    const say = (list, max, one) => { list.slice(0, max).forEach((s) => problems.push(s)); if (list.length > max) problems.push(one(list.length - max)); };
    const notes = [], marks = [], quotes = [], titles = [], short = [], links = [];
    input.pages.forEach((p) => {
      const t = textOf(p.html);
      let m;
      const braces = /[{}]/g;
      if ((m = braces.exec(t))) notes.push(p.label + ' still has a { } note: ' + around(t, m.index) + '.');
      const stray = /\*|==|\[\[|\]\]|:::|~~~|```|(?:^|\s)_|_(?:\s|$)|(?:^|\s)>\s/g;
      if ((m = stray.exec(t))) marks.push(p.label + ' has a stray writing mark: ' + around(t, m.index) + '.');
      const straight = /["']/g;
      if ((m = straight.exec(t)) && !/\d['"]/.test(t.slice(m.index - 1, m.index + 1))) quotes.push(p.label + ' has a straight quote mark: ' + around(t, m.index) + '.');
      const hrefs = /<a href="([^"]*)"/g;
      while ((m = hrefs.exec(p.html))) if (!/^(?:https?:\/\/[^\s/]+\.[^\s]+|mailto:\S+@\S+)$/i.test(m[1])) links.push(p.label + ' has a link that goes nowhere: ' + m[1] + '.');
      const srcs = /src="pictures\/([^"]+)"/g;
      if (input.pictures) while ((m = srcs.exec(p.html))) if (input.pictures.indexOf('pictures/' + m[1]) < 0) links.push(p.label + ' shows a picture that is not in the Pictures folder: ' + m[1] + '.');
      const fill = /\[(?:ISBN|link|url|tk|todo|placeholder)\]|\bTK\b|\bTODO\b|\bXXX\b/i;
      if ((m = fill.exec(t))) links.push(p.label + ' still has a blank to fill in: ' + around(t, m.index) + '.');
      if (p.kind === 'chapter') {
        if (/^(Chapter\s+\S+|Unnumbered)$/.test(p.label)) titles.push(p.label);
        const words = t.split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
        if (words < 100) short.push(p.label + ' has only ' + words + (words === 1 ? ' word.' : ' words.'));
      }
    });
    const shop = storeOf(input.store);
    if (input.dropped && input.dropped.length) problems.push('The ' + shop.label + ' file leaves out ' + (input.dropped.length === 1 ? 'a link' : input.dropped.length + ' links') + ' to another store, which ' + (shop.key === 'kindle' ? 'Amazon does' : shop.key === 'any' ? 'stores may' : shop.label + ' does') + ' not allow: ' + input.dropped.slice(0, 3).map((d) => '"' + d + '"').join(', ') + (input.dropped.length > 3 ? ' and more' : '') + '. The words stay, without the link.');
    const unlinked = (input.unlinked || []).filter((t, i, a) => a.indexOf(t) === i);
    if (unlinked.length) problems.push('The ' + shop.label + ' file has a store link to ' + unlinked.join(', ') + ', which ' + (unlinked.length === 1 ? 'has' : 'have') + ' no ' + shop.label + ' link yet (or no such book), so the words stay without the link. Add the link on that book\'s Title page in Gull.');
    (input.box || []).forEach((p) => problems.push(p));
    leftOutProblems(input.left).forEach((p) => problems.push(p));
    if (input.marked && input.marked.length) problems.push((input.marked.length === 1 ? input.marked[0] + ' still has' : input.marked.slice(0, 5).join(', ') + (input.marked.length > 5 ? ' and ' + (input.marked.length - 5) + ' more' : '') + ' still have') +
      ' highlighted words (==like this==). They go in the book as plain words, without the highlight. Take the == marks out once you are done with them.');
    if (input.gaps && input.gaps.length && (input.matter || []).some((p) => ALSO.test(p.title))) problems.push('Also by leaves out ' + input.gaps.join(', ') + ': ' + (input.gaps.length === 1 ? 'it has' : 'they have') + ' no ' + shop.label + ' link yet. Add ' + (input.gaps.length === 1 ? 'it' : 'them') + ' on the Title page in Gull.');
    say(notes, 5, (n) => 'And ' + n + ' more { } notes.');
    say(marks, 5, (n) => 'And ' + n + ' more pages with stray marks.');
    say(quotes, 5, (n) => 'And ' + n + ' more straight quote marks.');
    if (titles.length) problems.push((titles.length === 1 ? titles[0] + ' has' : titles.slice(0, 5).join(', ') + (titles.length > 5 ? ' and ' + (titles.length - 5) + ' more' : '') + ' have') + ' no chapter title.');
    say(short, 5, (n) => 'And ' + n + ' more short chapters.');
    say(links, 5, (n) => 'And ' + n + ' more links or blanks.');
    coverProblems(input.cover).forEach((s) => problems.push(s));
    const matter = input.matter || [];
    if (!matter.some((p) => /^copyright$/i.test(p.title) && p.body)) problems.push('There is no copyright page. Add one under Front and back matter.');
    matter.filter((p) => !p.body && !ALSO.test(p.title) && !HALF.test(p.title)).forEach((p) => problems.push('The page "' + p.title + '" has no words, so it is left out.'));
    if (!input.author) problems.push('The book has no author. Add the author on Book details.');
    if (!notes.length && !marks.length) good.push('No { } notes or stray marks.');
    if (!(input.left || []).length) good.push('No words are left out by a writing mark.');
    if (!quotes.length) good.push('Every quote mark is curly.');
    if (!titles.length && !short.length) good.push('All ' + chapters.length + ' chapters have a title and words.');
    if (input.cover && !coverProblems(input.cover).length) good.push('The cover is the right size.');
    if (matter.some((p) => /^copyright$/i.test(p.title) && p.body)) good.push('The copyright page is in.');
    if (!links.length) good.push('Every link has an address.');
    return { problems, good };
  }

  return { BREAK, contents, together, fullTitle, fileAs, creatorXml, a11yXml, packagePrefix, navLabel, leftOut, leftOutProblems, PICTURE_SIZES, PICTURE_WRAPS, pictureBlock, layoutPictureTexts, bookMeta, metaXml, isbnOk, boxOf, arrangeSet, boxProblems, EVERY_MATTER, FOLLOW, FOLLOW_FONT, followService, followUrl, followItems, assetCss, withBookLinks, shelfOf, STORES, storeOf, storeLink, storeLinks, storeMeta, storeGaps, smart, CSS: CSS + BLOCK_CSS, LONG_SCREEN, BLOCK_KINDS, segments, pictureFiles, blockHtml, numberWord, LOOK_OPTIONS, LOOK_DEFAULT, LOOK_PICTURES, FONTS, BODY_FONTS, FONT_DIR, ORNAMENT_FONT, ORNAMENT_DIR, STYLES, LANG, langWords, tocLabel, subheadLevel, subheads, lookOf, lookAssets, lookReady, lookFiles, pictureName, chapterLabel, breakHtml, lookCss, dress, subtitleOf, titlePage, QUIET, CHAPTER_KINDS, layoutOf, layoutText, headingParts, arrange, navList, backGroups, endPages, endOfBook, lastChapter, picturePage, pictureAssets, pictureHtml, matterSections, mergeMatter, alsoBy, FILL_INS, fillValues, fillPage, bookMatter, imageSize, coverProblems, check };
})();
