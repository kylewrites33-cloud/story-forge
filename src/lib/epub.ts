// The Kindle file (Kyle, 2026-11-04: "Start on step 1" of the vault's Docs/Sparrow/17 Replacing Vellum.md): the book as
// an EPUB 3 made on the device, ready to upload to KDP, so Vellum is no longer needed for the ebook. Same reading order
// and italics as Export to Word (docx.ts). System screens (format C1) are left-aligned blocks with a margin each side and
// a bold title, the look of Kyle's Vellum file of Book 1 (Vellum's Alignment Block with Inset; Kyle, 2026-12-17). Front and back matter come from the book's `Book Matter.md`
// note; the cover is the newest full-size picture in the book's Cover/ folder. The vault tool's `sf compile --epub`
// makes the same file (Epub.build in sf.js); keep the two in step. Since 2026-11-14 (Docs/Sparrow/21 Kindle Plan.md,
// Build 1) the parts both need are one copy of sf's Kindle section (kindle.js): curly quotes made as the file is made,
// the stylesheet, the title page, the series' own pages, the cover size and the ready check.
import { exportName, isScreen, manuscript, pieces, zip } from './docx.ts';
import { Frontmatter } from './frontmatter.js';
import { Kindle } from './kindle.js';
import { Prose } from './prose.js';
import { chapterGroups } from './board.ts';
import type { BookLayout, BookMeta, BoxVolume, KindleLook, KindlePage, KindleSection, LeftOut, LookAsset } from './kindle.js';
import type { Manuscript } from './docx.ts';
import type { BookEntry, NoteRecord, Schema, VaultIndex, VaultSource } from './types.ts';

const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One page of front or back matter: a `## Front: <name>` or `## Back: <name>` section of Book Matter.md. */
export interface MatterPage { place: 'front' | 'back'; title: string; body: string }

/** The pages of a Book Matter note, in the order written. Text before the first heading is a note to the team and is left out. */
export function matterPages(body: string): MatterPage[] {
  return Kindle.matterSections(body).filter((p) => p.body);
}

/** A line's words as XHTML: italics and bold as the writing screen reads them, highlights kept as plain words (the ==
 * marks go; a highlight marks prose to come back to, and the ready check names a chapter that still has one), wiki links
 * as their words, and web links in back matter (`[the next book](https://...)`) kept as links. An address may hold one
 * pair of brackets (Gull audit, 2026-12-19). */
export function inlineHtml(text: string): string {
  // A store link to a book ([Get it here](book:Quest Declined 2), 2026-12-19) is given each store's address as the page goes in.
  if (/\]\((?:book|series):/.test(text)) return Kindle.withBookLinks(text, inlineHtml);
  const words = text.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
  const links: { label: string; url: string }[] = [];
  const marked = words.replace(/\[([^\]]+)\]\(((?:https?:|mailto:)(?:[^()\s]|\([^()\s]*\))+)\)/gi, (_, label, url) => { links.push({ label, url }); return '\u0000' + (links.length - 1) + '\u0000'; });
  // Bold and italics are found across the whole line, so **[a link](…)** is a bold link (2026-12-19, About the Author).
  return pieces(marked).map((p) => {
    let s = x(p.text).replace(/\u0000(\d+)\u0000/g, (_, n) => { const l = links[+n]; return '<a href="' + x(l.url) + '">' + inlineHtml(l.label) + '</a>'; });
    if (p.i) s = '<em>' + s + '</em>';
    if (p.b) s = '<strong>' + s + '</strong>';
    return s;
  }).join('');
}

/** A System screen as Vellum's inset block: one line per fact, a lone ">" a gap before the next line, an all-bold line its title. */
export function screenHtml(p: string): string {
  const lines = p.split('\n').map((l) => l.replace(/^\s*> ?/, ''));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const out: string[] = [];
  let gap = false;
  lines.forEach((l) => {
    if (!l.trim()) { gap = true; return; }
    const title = /^\*\*[^*].*\*\*$/.test(l.trim());
    const cls = [title ? 't' : '', gap && out.length ? 'sp' : ''].filter(Boolean).join(' ');
    out.push('<p' + (cls ? ' class="' + cls + '"' : '') + '>' + inlineHtml(title ? l.trim().slice(2, -2) : l.trim()) + '</p>');
    gap = false;
  });
  return '<div class="screen">' + out.join('') + '</div>';
}

/** A run of prose (a scene, or a page of matter) as paragraphs; the first has no indent. */
function proseHtml(text: string, firstClass = 'first', flat = false): string {
  let first = true;
  // Letters, text messages, quotes, verse, centred lines, page breaks and pictures (Gull, phase 3b) are made by the
  // shared Kindle section; the paragraphs between them as before.
  return Kindle.segments(text).map((seg) => (seg.type !== 'prose' ? Kindle.blockHtml(seg, { inline: inlineHtml }) : seg.text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => {
    if (Kindle.BREAK.test(p)) { first = true; return '<p class="break">* * *</p>'; }
    if (isScreen(p)) return screenHtml(p);
    const html = '<p' + (first || flat ? ' class="' + firstClass + '"' : '') + '>' + inlineHtml(p.replace(/\n/g, ' ')) + '</p>';
    first = false;
    return html;
  }).join('\n'))).join('\n');
}

/** "Chapter 3: The Water Tank" shows as a small "Chapter 3" over the title. */
export function headingHtml(heading: string): string {
  const m = /^Chapter\s+(\S+)\s*:\s*(.+)$/.exec(heading);
  if (!m) return '<h1 class="chapter"><span class="ctitle">' + x(heading) + '</span></h1>';
  return '<h1 class="chapter"><span class="num">Chapter ' + x(m[1]) + '</span> <span class="ctitle">' + inlineHtml(m[2]) + '</span></h1>';
}

/** Pages that carry no heading of their own: they are read as what they are. */
const QUIET: RegExp = Kindle.QUIET;

function matterHtml(p: MatterPage): string {
  // A page that is only a picture (a map): the picture, the page's width (Gull, phase 3).
  const pic = Kindle.picturePage(p.body);
  if (pic) return Kindle.pictureHtml(pic);
  const kind = p.title.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
  // Matter pages are short blocks, so no paragraph is indented.
  if (QUIET.test(p.title)) return '<section class="matter ' + kind + '">' + proseHtml(p.body, 'noindent', true) + '</section>';
  return '<section class="matter"><h2>' + inlineHtml(p.title) + '</h2>' + proseHtml(p.body, 'noindent', true) + '</section>';
}

/** A stable book id from its title and author, so a new file of the same book keeps its id. */
export function bookId(title: string, author: string): string {
  const h = (seed: number) => {
    let v = seed >>> 0;
    for (const c of 'sparrow:' + title + ':' + author) { v ^= c.charCodeAt(0); v = Math.imul(v, 16777619) >>> 0; }
    return v.toString(16).padStart(8, '0');
  };
  const a = h(2166136261) + h(1) + h(2) + h(3);
  return [a.slice(0, 8), a.slice(8, 12), '5' + a.slice(13, 16), '8' + a.slice(17, 20), a.slice(20, 32)].join('-');
}

/** The stylesheet, checked against Amazon's Kindle Publishing Guidelines 2026.3 (kindle.js has the reasons). */
export const CSS: string = Kindle.CSS;

export interface EpubInput {
  title: string;
  author: string;
  manuscript: Manuscript;
  matter?: MatterPage[];
  cover?: { bytes: Uint8Array; type: 'image/jpeg' | 'image/png' };
  series?: { name: string; number: number | null };
  subtitle?: string;
  publisher?: string;
  /** The publisher's website: its name links there on the title page (2026-12-19). */
  publisherUrl?: string;
  /** The look (Kindle.lookOf, then Kindle.lookReady for what was found): chapter headings, first paragraphs, scene
   * breaks, fonts and pictures. */
  look?: BookLook;
  /** The look's fonts and pictures as read from the vault (Kindle.lookAssets with their bytes; Gull, phase 2), and the
   * pictures on front and back pages (phase 3). */
  assets?: (LookAsset & { data: Uint8Array })[];
  /** The book's Book Layout (Gull, phase 3): prologue and epilogue, subtitles, hidden headings, parts, teasers. */
  layout?: BookLayout;
  /** Each teaser's book and its first chapters, gathered from the vault. */
  teasers?: (Teaser | null)[];
  /** Which store's file (Gull, phase 4): kindle (the default), apple, kobo, nook, google or any. Links to other stores
   * are taken out of its pages. */
  store?: string;
  /** Every book's link for this store by its title in lower case (Kindle.shelfOf), for store links in the text. */
  shelf?: Record<string, string>;
  /** A box set's books (2026-12-19), each a volume in place of chapters of the book's own; null where not found. */
  volumes?: (BoxVolume | null)[];
  /** A box set's contents: 'chapters' (the default) or 'books'. */
  boxContents?: string;
  /** The file's details from Book.md (2026-12-19): ISBN, language, contributors (Kindle.bookMeta). */
  meta?: BookMeta;
}

/** A teaser as the builder takes it: another book's title, the words before it, its first chapters. */
export interface Teaser { book: string; body: string; chapters: Manuscript['chapters'] }

/** A book's look for its Kindle files (Build 2, 2026-11-14; Gull's styles, 2026-12-18): one value per choice in
 * Kindle.LOOK_OPTIONS, the style it started from and its pictures' file names. */
export type BookLook = KindleLook;

/** The files of the .epub in order, and its pages as a reader meets them (for the ready check and Look inside). Quotes,
 * dashes and ellipses are made curly and long here, as the pages are made; the vault keeps its own marks. */
export function epubFiles(input: EpubInput, when: Date = new Date()): { files: { name: string; data: string | Uint8Array }[]; pages: KindlePage[]; dropped: string[]; unlinked: string[] } {
  const { title, author, manuscript: m } = input;
  const matter = input.matter || [];
  const modified = when.toISOString().replace(/\.\d+Z$/, 'Z');
  const t = (s: string) => Kindle.smart(x(s));
  const lang = input.meta && input.meta.language ? input.meta.language : 'en';
  const page = (label: string, body: string, type = '') => '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n' +
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="' + lang + '" lang="' + lang + '"><head><meta charset="utf-8"/><title>' + t(label) +
    '</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body' + (type ? ' epub:type="' + type + '"' : '') + '>' + body + '</body></html>\n';
  const files: { name: string; data: string | Uint8Array }[] = [
    { name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n' },
    { name: 'OEBPS/style.css', data: CSS + Kindle.lookCss(input.look) + Kindle.assetCss(input.assets) }
  ];
  // The Go To list (nav.xhtml) stays out of the reading order; the contents page (contents.xhtml) is in it, as in Vellum.
  const items: string[] = ['<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>', '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>', '<item id="css" href="style.css" media-type="text/css"/>',
    '<item id="contents" href="contents.xhtml" media-type="application/xhtml+xml"/>'];
  const spine: string[] = [];
  const toc: { href: string; label: string; level: number }[] = [];
  const pages: KindlePage[] = [];
  const dropped: string[] = [];
  const unlinked: string[] = [];
  const add = (id: string, label: string, html: string, inToc: boolean, type: string, kind: KindlePage['kind'], level = 0) => {
    // A chapter's subheads get an id each, and the levels the look lists go in the contents (2026-12-19).
    const sh = kind === 'chapter' ? Kindle.subheads(html, input.look) : null;
    if (sh) html = sh.html;
    // Links to another store's site are taken out for this file's store (Gull, phase 4); store links to books get this
    // store's address (2026-12-19).
    const sl = Kindle.storeLinks(html, input.store, input.shelf);
    sl.dropped.forEach((d) => dropped.push(d));
    sl.unlinked.forEach((d) => unlinked.push(d));
    const body = Kindle.smart(sl.html);
    files.push({ name: 'OEBPS/' + id + '.xhtml', data: page(label, body, type) });
    items.push('<item id="' + id + '" href="' + id + '.xhtml" media-type="application/xhtml+xml"/>');
    spine.push('<itemref idref="' + id + '"/>');
    if (inToc) toc.push({ href: id + '.xhtml', label, level });
    if (inToc && sh) sh.entries.forEach((e) => toc.push({ href: id + '.xhtml#' + e.anchor, label: e.label, level: level + e.level }));
    pages.push({ id, label, html: body, kind });
  };
  // Kindle wants the cover as an image marked cover-image and no cover page of its own (KDP help G6GTK3T3NUHKLEFX).
  if (input.cover) {
    const ext = input.cover.type === 'image/png' ? 'png' : 'jpg';
    files.push({ name: 'OEBPS/cover.' + ext, data: input.cover.bytes });
    items.push('<item id="cover" href="cover.' + ext + '" media-type="' + input.cover.type + '" properties="cover-image"/>');
  }
  // The look's fonts and pictures (Gull, phase 2).
  Kindle.lookFiles(input.assets).forEach((f) => { files.push({ name: f.name, data: f.data }); items.push(f.item); });
  const s = input.series;
  const logo = input.look && input.look.logo ? Kindle.pictureName('logo', input.look.logo) : '';
  // A box set's title page names its series but no book number.
  add('title', title, Kindle.titlePage({ title, subtitle: input.subtitle, series: s && s.name, number: s && !input.volumes ? s.number : null, author, publisher: input.publisher, publisherUrl: input.publisherUrl, logo, lang, look: input.look }), false, '', 'title');
  let copyright = '';
  matter.filter((p) => p.place === 'front').forEach((p, i) => {
    if (!copyright && /^copyright$/i.test(p.title)) copyright = 'front' + (i + 1) + '.xhtml';
    add('front' + (i + 1), p.title, matterHtml(p), !QUIET.test(p.title), '', 'matter');
  });
  spine.push('<itemref idref="contents"/>');
  let firstChapter = '';
  // Parts, chapters (prologue, epilogue, subtitles: the book's Book Layout) and teasers (Gull, phase 3), made by the
  // shared builder so sf compile --epub makes the same pages.
  // A box set (2026-12-19): each of its books a volume, in place of chapters of its own.
  const body = input.volumes ? Kindle.arrangeSet(input.volumes, { prose: proseHtml, inline: inlineHtml }, input.boxContents)
    : Kindle.arrange(m.chapters, input.layout, input.teasers, { prose: proseHtml, inline: inlineHtml });
  // The book's last page (Kyle, 2026-12-20: "lets format our books like a1"): The End and the Read the Next Book page
  // under the last chapter, as the look's the_end and next_book say.
  const allBack = matter.filter((p) => p.place === 'back');
  const under = input.volumes ? [] : Kindle.endPages(allBack, input.look);
  const ending = input.volumes ? '' : Kindle.endOfBook(input.look, lang, under.map((k) => matterHtml(allBack[k])));
  const last = Kindle.lastChapter(body);
  body.forEach((pg, i) => {
    if (!firstChapter && pg.type === 'bodymatter') firstChapter = pg.id + '.xhtml';
    add(pg.id, pg.label, (pg.kind === 'part' || pg.kind === 'volume' ? pg.html : Kindle.dress(pg.html, input.look, lang)) + (i === last ? ending : ''), pg.level >= 0, pg.type, pg.kind, pg.level);
  });
  // The back pages each on a page, or together on one as Vellum made Book 1's (the look's back_pages, 2026-12-19).
  const back = allBack.filter((_p, i) => under.indexOf(i) < 0);
  Kindle.backGroups(back, input.look).forEach((g, i) => {
    const together = Boolean(input.look && input.look.back_pages === 'together' && !Kindle.picturePage(back[g[0]].body));
    add('back' + (i + 1), back[g[0]].title, together ? Kindle.together(g.map((k) => matterHtml(back[k]))) : matterHtml(back[g[0]]), !together, '', 'matter');
  });
  // The Go To list, the contents page and toc.ncx from one helper (Gull audit, 2026-12-19).
  const words = Kindle.langWords(lang);
  const nav = Kindle.contents(toc, t, input.look, lang, { copyright, first: firstChapter });
  files.push({ name: 'OEBPS/nav.xhtml', data: page(words.contents, nav.nav) });
  files.push({ name: 'OEBPS/contents.xhtml', data: page(words.contents, nav.page) });
  const id = bookId(title, author);
  files.push({ name: 'OEBPS/toc.ncx', data: '<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="urn:uuid:' + id + '"/></head><docTitle><text>' + t(title) + '</text></docTitle><navMap>' +
    nav.ncx + '</navMap></ncx>\n' });
  const series = s && s.name
    ? '<meta property="belongs-to-collection" id="series">' + t(s.name) + '</meta><meta refines="#series" property="collection-type">series</meta>' +
      (s.number != null ? '<meta refines="#series" property="group-position">' + s.number + '</meta>' : '')
    : '';
  const sm = Kindle.storeMeta(input.store, (input.assets || []).some((a) => /^(font|bodyfont)/.test(a.key)));
  // The title with its subtitle, the author's role and sort name, and the accessibility lines, as Vellum writes them.
  const pictures = (input.assets || []).some((a) => a.key === 'picture');
  files.push({ name: 'OEBPS/content.opf', data: '<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="' + lang + '"' + Kindle.packagePrefix(sm) + '><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    '<dc:identifier id="bookid">urn:uuid:' + id + '</dc:identifier><dc:title>' + t(Kindle.fullTitle(title, input.subtitle)) + '</dc:title><dc:language>' + lang + '</dc:language>' + Kindle.creatorXml(author, t) +
    (input.publisher ? '<dc:publisher>' + t(input.publisher) + '</dc:publisher>' : '') + Kindle.metaXml(input.meta, t) +
    series + '<meta property="dcterms:modified">' + modified + '</meta>' + sm.meta + Kindle.a11yXml(pictures) + (input.cover ? '<meta name="cover" content="cover"/>' : '') + '</metadata><manifest>' + items.join('') +
    '</manifest><spine toc="ncx">' + spine.join('') + '</spine></package>\n' });
  return { files, pages, dropped, unlinked };
}

/** The .epub itself. */
export function buildEpub(input: EpubInput, when: Date = new Date()): Uint8Array {
  return zip(epubFiles(input, when).files, when);
}

/** The newest full-size cover in the book's Cover/ folder ("Original cover <time>.jpg", covers.ts), or null. */
export function coverFile(paths: { path: string; sha: string }[], bookFolder: string): { path: string; sha: string; type: 'image/jpeg' | 'image/png' } | null {
  const pre = bookFolder + '/Cover/';
  const found = paths.filter((f) => f.path.startsWith(pre) && /^Original cover .*\.(jpe?g|png)$/i.test(f.path.slice(pre.length)))
    .sort((a, b) => a.path < b.path ? 1 : -1)[0];
  return found ? { path: found.path, sha: found.sha, type: /\.png$/i.test(found.path) ? 'image/png' : 'image/jpeg' } : null;
}

/** Where a book's front and back matter live. */
export const matterPath = (book: BookEntry) => book.folder + '/Book Matter.md';

/** A first Book Matter note: the copyright line filled from the book, the other pages as empty headings (an empty page
 * is left out of the book, so nothing unfinished ever reaches a reader). */
export function starterMatter(author: string, when: Date = new Date()): string {
  const y = when.getFullYear();
  const day = y + '-' + String(when.getMonth() + 1).padStart(2, '0') + '-' + String(when.getDate()).padStart(2, '0');
  return '---\ntype: book-matter\ntitle: "Book matter"\nsource: Sparrow app\ncreated: ' + day + '\n---\n' +
    'The pages before chapter 1 and after the last chapter, in reading order. A page with no words under its heading is left out. ' +
    'The title page and contents are made from the book.\n\n' +
    '## Front: Copyright\nCopyright © ' + y + (author ? ' ' + author : '') + '. All rights reserved.\n\n' +
    'This is a work of fiction. Names, characters, places and incidents are the product of the author\'s imagination or are used fictitiously.\n\n' +
    '## Front: Dedication\n\n' +
    '## Back: Next in the series\n\n' +
    '## Back: About the Author\n';
}

/** What a Kindle file is, made: the download, its pages for Look inside, and the ready check. */
export interface KindleMade {
  bytes: Uint8Array;
  name: string;
  chapters: number;
  words: number;
  /** Plain words for what is not in it yet (the cover, the copyright page). */
  missing: string[];
  /** The ready check: anything that would embarrass the book, and what is right. */
  check: { problems: string[]; good: string[] };
  files: { name: string; data: string | Uint8Array }[];
  pages: KindlePage[];
  /** What it was made from, so Book look can show the same book in another look without fetching it again. */
  input: EpubInput;
}

/** The series folder a book sits in ("Series/Quest Declined"). */
export const seriesFolder = (book: BookEntry) => book.folder.replace(/\/Books\/[^/]+$/, '');
/** Where the series' own pages live: About the author, Also by, written once for every book (Kyle, 2026-11-14). */
export const seriesMatterPath = (book: BookEntry) => seriesFolder(book) + '/Book Matter.md';
/** Where the pages for every book live (2026-12-19): About the Author with its follow-me links, written once for every
 * series. A series' page of the same name wins over it, and a book's own over both. */
export const everyMatterPath: string = Kindle.EVERY_MATTER;
/** Every book's link for one store by its title, for store links in the text ([Get it here](book:<title>)). */
export function shelfFor(index: VaultIndex, store = 'kindle'): Record<string, string> {
  return Kindle.shelfOf(index.books.map((b) => ({ title: b.title, data: index.notes[b.path] ? index.notes[b.path].data : {} })), store,
    index.series.map((s) => ({ name: s.name, data: index.notes[s.path] ? index.notes[s.path].data : {} })));
}
/** Where the series' look lives (Build 2): its chapter headings, first paragraphs and scene breaks. */
export const lookPath = (book: BookEntry) => seriesFolder(book) + '/Book Look.md';
/** Where a book's own look lives (Gull, phase 2): when it is there it wins whole over the series'. */
export const bookLookPath = (book: BookEntry) => book.folder + '/Book Look.md';
/** The note the book's look comes from: its own when it has one, else the series'. */
export function lookNotePath(index: VaultIndex, book: BookEntry): string {
  const own = index.notes[bookLookPath(book)];
  return own && own.data.use !== 'series' ? bookLookPath(book) : lookPath(book);
}

/** The book's look as the vault (or this device) has it now: its own, else the series'. */
export function bookLook(index: VaultIndex, book: BookEntry): BookLook {
  const n = index.notes[lookNotePath(index, book)];
  return Kindle.lookOf(n ? n.data : {});
}

/** The folder whose Look/ holds a look's pictures: the folder of the note it comes from. */
export const lookFolder = (notePath: string) => notePath.replace(/\/[^/]+$/, '');

/** Where a book's layout lives (Gull, phase 3): its parts, prologue and epilogue, chapter subtitles, teasers. */
export const layoutPath = (book: BookEntry) => book.folder + '/Book Layout.md';
/** The book's layout as the vault (or this device) has it now. */
export function bookLayout(index: VaultIndex, book: BookEntry): BookLayout {
  const n = index.notes[layoutPath(book)];
  return Kindle.layoutOf(n ? n.body : '');
}
/** Each teaser's book found by its title (null when there is no such book), with its first chapters. */
export function teasersOf(schema: Schema, index: VaultIndex, layout: BookLayout): (Teaser | null)[] {
  return layout.teasers.map((t) => {
    const b = index.books.find((x) => x.title.toLowerCase() === t.book.toLowerCase());
    return b ? { book: t.book, body: t.body, chapters: manuscript(schema, index, b).chapters.slice(0, t.chapters) } : null;
  });
}
/** A box set's books (2026-12-19), by the titles on its Book.md, each as it is now: its chapters and its own layout;
 * null for a title no book has. null when the book is not a box set. */
export function boxVolumes(schema: Schema, index: VaultIndex, book: BookEntry): (BoxVolume | null)[] | null {
  const data = index.notes[book.path] ? index.notes[book.path].data : {};
  const titles = Kindle.boxOf(data);
  if (!titles.length && !('box_set' in data)) return null;
  return titles.map((t) => {
    const b = index.books.find((x) => x.title.toLowerCase() === t.toLowerCase() && x.path !== book.path);
    if (!b) return null;
    const d = index.notes[b.path] ? index.notes[b.path].data : {};
    return { title: b.title, subtitle: Kindle.subtitleOf(b.title, d), number: b.number, folder: b.folder, chapters: manuscript(schema, index, b).chapters, layout: bookLayout(index, b) };
  });
}
/** Whether a book is a box set: its Book.md has a box_set line. */
export function isBoxSet(index: VaultIndex, book: BookEntry): boolean {
  const n = index.notes[book.path];
  return Boolean(n && 'box_set' in n.data);
}

/** The words of the book's chapters and its teasers' chapters, where pictures inside chapters are found; a box set's
 * books' chapters too. */
export function chapterTexts(m: Manuscript, teasers: (Teaser | null)[] = [], volumes: (BoxVolume | null)[] | null = null, layout: BookLayout | null = null): string[] {
  const all = m.chapters.slice();
  teasers.forEach((t) => { if (t) t.chapters.forEach((c) => all.push(c)); });
  (volumes || []).forEach((v) => { if (v) v.chapters.forEach((c) => all.push(c)); });
  // The chapters' own heading pictures (2026-12-19), as picture lines.
  const pics: string[] = Kindle.layoutPictureTexts(layout);
  (volumes || []).forEach((v) => { if (v) Kindle.layoutPictureTexts(v.layout).forEach((t: string) => pics.push(t)); });
  return all.map((c) => c.parts.join('\n\n')).concat(pics);
}

/** The pictures on front and back pages (a map) and inside chapters, found in the book's Pictures/ folder, else the
 * series'. One that is not there is left out, and the ready check names it. */
export function matterPictures(files: { path: string; sha: string }[], matter: MatterPage[], book: BookEntry, texts: string[] = [], more: string[] = []): (LookAsset & { sha: string })[] {
  const out: (LookAsset & { sha: string })[] = [];
  Kindle.pictureAssets(matter, [book.folder, seriesFolder(book), '.'].concat(more), texts).forEach((a) => {
    const f = a.paths.map((p) => files.find((x) => x.path === p)).find(Boolean);
    if (f) out.push({ key: a.key, path: f.path, name: a.name, type: a.type, sha: f.sha });
  });
  return out;
}

/** A look's fonts and pictures read from the vault (by blob sha, so each is fetched once). What is missing or cannot be
 * read is left out, and Kindle.lookReady takes the look back to what was found. */
export async function loadLookAssets(source: VaultSource, look: BookLook, folder: string, files?: { path: string; sha: string }[]): Promise<(LookAsset & { data: Uint8Array })[]> {
  if (!source.readBytes) return [];
  const want = Kindle.lookAssets(look, folder);
  if (!want.length) return [];
  const tree = files || (await source.tree()).files;
  const out: (LookAsset & { data: Uint8Array })[] = [];
  for (const a of want) {
    const f = tree.find((x) => x.path === a.path);
    if (!f) continue;
    try { out.push({ ...a, data: new Uint8Array(await (await source.readBytes(f.path, f.sha)).arrayBuffer()) }); } catch { /* offline: made without it */ }
  }
  return out;
}

/** The look ready to build with, and what it needs, read from the vault. */
export async function readyLook(source: VaultSource, index: VaultIndex, book: BookEntry, look?: BookLook): Promise<{ look: BookLook; assets: (LookAsset & { data: Uint8Array })[] }> {
  const wanted = look || bookLook(index, book);
  const assets = await loadLookAssets(source, wanted, lookFolder(lookNotePath(index, book)));
  return { look: Kindle.lookReady(wanted, assets.map((a) => a.key)), assets };
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** A first series Book Matter note: the pages written once for every book in the series, as empty headings. */
export function starterSeriesMatter(author: string, when: Date = new Date()): string {
  const day = when.getFullYear() + '-' + String(when.getMonth() + 1).padStart(2, '0') + '-' + String(when.getDate()).padStart(2, '0');
  return '---\ntype: book-matter\ntitle: "Book matter"\nsource: Sparrow app\ncreated: ' + day + '\n---\n' +
    'Pages written once for every book in the series. A book\'s own page of the same name wins; Also by lists the series\' other books that have a store link, then these words.\n\n' +
    '## Back: About the Author\n\n' +
    '## Back: Also by ' + (author || 'the Author') + '\n';
}

/** A first note of pages for every book: About the Author, written once for every series. */
export function starterEveryMatter(author: string, when: Date = new Date()): string {
  const day = when.getFullYear() + '-' + String(when.getMonth() + 1).padStart(2, '0') + '-' + String(when.getDate()).padStart(2, '0');
  return '---\ntype: book-matter\ntitle: "Book matter"\nsource: Sparrow app\ncreated: ' + day + '\n---\n' +
    'Pages written once for every book' + (author ? ' by ' + author : '') + ', whatever its series. A series\' page of the same name wins, and a book\'s own page wins over both.\n\n' +
    '## Back: About the Author\n';
}

/** The series' books with their link for one store (Gull, phase 4), for Also by, and the book's own. */
export function storeBooks(index: VaultIndex, book: BookEntry, store = 'kindle'): { books: { title: string; number: number | null; url: string; kindle: string; data: Record<string, unknown> }[]; current: { title: string; url: string; number: number | null; data: Record<string, unknown> } } {
  const sf = seriesFolder(book);
  const dataOf = (p: string) => (index.notes[p] ? index.notes[p].data : {});
  const books = index.books.filter((b) => b.folder.indexOf(sf + '/Books/') === 0)
    .map((b) => ({ title: b.title, number: b.number, url: Kindle.storeLink(dataOf(b.path), store), kindle: str(dataOf(b.path).amazon_url), data: dataOf(b.path) }));
  return { books, current: { title: book.title, url: Kindle.storeLink(dataOf(book.path), store), number: book.number, data: dataOf(book.path) } };
}

/** Everything the Kindle button needs, gathered from the vault: the book, its matter and the series', its cover. With a
 * store (Gull, phase 4) it is that store's file instead: its own links, named "<book> (Apple Books)". */
export async function kindleFile(source: VaultSource, schema: Schema, index: VaultIndex, book: BookEntry, when: Date = new Date(), look?: BookLook, store = 'kindle'): Promise<KindleMade> {
  const shop = Kindle.storeOf(store);
  const m = manuscript(schema, index, book);
  const volumes = boxVolumes(schema, index, book);
  if (!m.scenes && !volumes) throw new Error('This book has no written scenes yet, so there is nothing to put in a Kindle file.');
  const data = index.notes[book.path] ? index.notes[book.path].data : {};
  const author = str(data.author);
  const fresh = await loadMatter(source, index, book);
  const seriesNote = await loadNote(source, index, seriesMatterPath(book));
  const everyNote = await loadNote(source, index, everyMatterPath);
  const bookBody = fresh ? splitNote(fresh.text).body : '', seriesBody = seriesNote ? splitNote(seriesNote.text).body : '', everyBody = everyNote ? splitNote(everyNote.text).body : '';
  const { books, current } = storeBooks(index, book, shop.key);
  const matter = Kindle.bookMatter(bookBody, seriesBody, book.seriesName, books, current, everyBody, when) as MatterPage[];
  const sections: KindleSection[] = Kindle.mergeMatter(Kindle.mergeMatter(Kindle.matterSections(bookBody), Kindle.matterSections(seriesBody)), Kindle.matterSections(everyBody));
  const missing: string[] = [];
  if (!matter.some((p) => /^copyright$/i.test(p.title))) missing.push('the copyright page');
  let cover: EpubInput['cover'];
  if (source.readBytes) {
    try {
      const f = coverFile((await source.tree()).files, book.folder);
      if (f) cover = { bytes: new Uint8Array(await (await source.readBytes(f.path, f.sha)).arrayBuffer()), type: f.type };
    } catch { /* offline: made without the cover, and said so */ }
  }
  if (!cover) missing.push('the cover');
  const ready = await readyLook(source, index, book, look);
  const assets = ready.assets.slice();
  const layout = bookLayout(index, book);
  const teasers = teasersOf(schema, index, layout);
  if (source.readBytes) {
    try {
      for (const p of matterPictures((await source.tree()).files, matter, book, chapterTexts(m, teasers, volumes, layout), (volumes || []).filter(Boolean).map((v) => v!.folder || ''))) assets.push({ key: p.key, path: p.path, name: p.name, type: p.type, data: new Uint8Array(await (await source.readBytes(p.path, p.sha)).arrayBuffer()) });
    } catch { /* offline: made without the picture */ }
  }
  const input: EpubInput = { title: book.title, author, manuscript: m, matter, cover, series: { name: book.seriesName, number: book.number },
    subtitle: Kindle.subtitleOf(book.title, data), publisher: str(data.publisher), publisherUrl: str(data.publisher_url), look: ready.look, assets, layout, teasers, store: shop.key, shelf: shelfFor(index, shop.key),
    volumes: volumes || undefined, boxContents: str(data.box_contents), meta: Kindle.bookMeta(data) };
  const made = epubFiles(input, when);
  const lo = leftOutOf(schema, index, book);
  const check = Kindle.check({ pages: made.pages, matter: sections, cover: cover ? cover.bytes : null, author, pictures: assets.filter((a) => a.key === 'picture').map((a) => a.name),
    store: shop.key, dropped: made.dropped, unlinked: made.unlinked, gaps: Kindle.storeGaps(books, current, shop.key), box: volumes ? Kindle.boxProblems(Kindle.boxOf(data), volumes) : [], details: input.meta ? input.meta.problems : [],
    left: lo.left, marked: lo.marked });
  const chapters = volumes ? volumes.reduce((n, v) => n + (v ? v.chapters.length : 0), 0) : m.chapters.length;
  const words = volumes ? made.pages.filter((p) => p.kind === 'chapter').reduce((n, p) => n + p.html.replace(/<[^>]*>/g, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length, 0) : m.words;
  return { bytes: zip(made.files, when), name: exportName(book, when).replace(/\.docx$/, shop.suffix + '.epub'), chapters, words, missing, check, files: made.files, pages: made.pages, input };
}

/** Words a writing mark (a ~~~ line, a note box, a heading line, %% marks) leaves out of the book's chapters, and the
 * chapters that still have a highlight (Gull audit, 2026-12-19), for the ready check: the same scenes Export to Word and
 * the Kindle file take (test drives left out). bodies: words still waiting to save, by scene path. */
export function leftOutOf(schema: Schema, index: VaultIndex, book: BookEntry, bodies: Record<string, string> = {}): { left: LeftOut[]; marked: string[] } {
  const notes = book.scenes.map((p) => index.notes[p]).filter(Boolean) as NoteRecord[];
  return Kindle.leftOut(chapterGroups(schema, notes).map((g) => ({ label: g.num == null ? 'Unnumbered' : 'Chapter ' + g.num,
    bodies: g.scenes.filter((sc) => sc.data.kind !== 'test').map((sc) => (bodies[sc.path] != null ? bodies[sc.path] : sc.body)) })), Prose.dropped);
}

/** A note as the vault has it now (fresh when the source can), or as the app shows it, or null. */
async function loadNote(source: VaultSource, index: VaultIndex, p: string): Promise<{ text: string; sha: string } | null> {
  if (source.readFresh) {
    try { return await source.readFresh(p); } catch { /* not there yet, or offline */ }
  }
  const n = index.notes[p];
  return n ? { text: Frontmatter.join(n.data, n.body), sha: n.sha } : null;
}

/** The Book Matter note as the vault has it now (fresh when the source can, so a save made a moment ago counts), or null. */
export async function loadMatter(source: VaultSource, index: VaultIndex, book: BookEntry): Promise<{ text: string; sha: string } | null> {
  const p = matterPath(book);
  if (source.readFresh) {
    try { return await source.readFresh(p); } catch { /* not there yet, or offline: fall back to the saved copy */ }
  }
  // The note as the app shows it, which has words that are still waiting to save.
  const n = index.notes[p];
  return n ? { text: Frontmatter.join(n.data, n.body), sha: n.sha } : null;
}

/** A note's text split at the end of its properties block. */
export function splitNote(text: string): { head: string; body: string } {
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(text);
  return m ? { head: m[0].endsWith('\n') ? m[0] : m[0] + '\n', body: text.slice(m[0].length) } : { head: '', body: text };
}
