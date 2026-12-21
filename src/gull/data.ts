// Gull's book (Kyle, 2026-12-17: "build the app as planned"; vault Docs/Sparrow/24 Gull Plan.md): the parts of a book in
// reading order, read from the same notes Sparrow writes to. Gull keeps no copy of the book. A chapter is the scenes
// that share a chapter number; a page of front or back matter is a section of the book's (or the series') Book Matter
// note; the title page and the contents are made from the book. No DOM here: tested with Node.
import { chapterGroups, chapterHeading } from '../lib/board.ts';
import { Prose, wordCount } from '../lib/prose.js';
import { Kindle } from '../lib/kindle.js';
import type { BoxVolume, KindleSection, LayoutPart, LayoutTeaser } from '../lib/kindle.js';
import type { Manuscript } from '../lib/docx.ts';
import type { BookEntry, NoteRecord, Schema, VaultIndex } from '../lib/types.ts';
import { bookLayout, boxVolumes, everyMatterPath, isBoxSet, matterPath, seriesMatterPath, storeBooks, teasersOf } from '../lib/epub.ts';

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** One chapter as Gull shows it: its scenes (prose ones only go in the book), its words, and the page it makes. */
export interface GullChapter {
  /** The chapter's own ID (CH-007) when its scenes carry one, else its number. Stable while chapters move. */
  key: string;
  num: number | null;
  title: string;
  heading: string;
  /** Every scene of the chapter in order, test drives left out. */
  scenes: string[];
  /** The scenes whose prose goes in the book, in order (one book part each). */
  parts: { path: string; prose: string }[];
  words: number;
}

/** The book's chapters in reading order, with which scene each part of a chapter came from. Same order and the same
 * words as Export to Word and the Kindle file (docx.ts `manuscript`). */
export function gullChapters(schema: Schema, index: VaultIndex, book: BookEntry, bodies: Record<string, string> = {}): GullChapter[] {
  const notes = book.scenes.map((p) => index.notes[p]).filter(Boolean) as NoteRecord[];
  return chapterGroups(schema, notes).map((g) => {
    const scenes = g.scenes.filter((s) => s.data.kind !== 'test');
    const parts: GullChapter['parts'] = [];
    let words = 0;
    scenes.forEach((s) => {
      const body = bodies[s.path] != null ? bodies[s.path] : s.body;
      const prose = Prose.cleanProse(body) as string;
      if (!prose) return;
      parts.push({ path: s.path, prose });
      words += wordCount(Prose.proseText(prose));
    });
    const id = scenes.map((s) => str(s.data.chapter_id)).find(Boolean);
    return {
      key: id || (g.num == null ? 'none' : 'n' + g.num), num: g.num, title: g.title,
      heading: g.num == null ? 'Unnumbered' : chapterHeading(g), scenes: scenes.map((s) => s.path), parts, words
    };
  });
}

/** The chapters as the Kindle builder takes them. */
export function asManuscript(chapters: GullChapter[]): Manuscript {
  const withProse = chapters.filter((c) => c.parts.length);
  return {
    chapters: withProse.map((c) => ({ id: /^CH-\d+$/i.test(c.key) ? c.key : '', num: c.num, heading: c.heading, parts: c.parts.map((p) => p.prose) })),
    words: withProse.reduce((n, c) => n + c.words, 0),
    scenes: withProse.reduce((n, c) => n + c.parts.length, 0)
  };
}

/** A page of front or back matter as Gull lists it: where it is written (the book's note or the series'), and whether
 * it goes in the book (a page with no words is left out). */
export interface GullMatter {
  place: 'front' | 'back';
  title: string;
  body: string;
  /** 'book': the book's own Book Matter note; 'series': the series' note, shared by every book in it; 'every': the
   * note at the top of the vault, shared by every book of every series (2026-12-19). */
  from: MatterScope;
  /** Its place among the sections of the note it is written in, counting from 0. */
  at: number;
  /** An Also by page fills itself from the series' books, so it goes in even with no words of its own. */
  auto: boolean;
}

/** Which note a page of matter is written in. */
export type MatterScope = 'book' | 'series' | 'every';
/** The note each scope writes to. */
export function matterNotePath(book: BookEntry, from: MatterScope): string {
  return from === 'book' ? matterPath(book) : from === 'series' ? seriesMatterPath(book) : everyMatterPath;
}

/** Every part of a book, in reading order, as Gull's list on the left shows it. */
export type GullPart =
  | { kind: 'title'; id: 'title'; label: string }
  | { kind: 'matter'; id: string; label: string; page: GullMatter; inBook: boolean }
  | { kind: 'contents'; id: 'contents'; label: string }
  | { kind: 'chapter'; id: string; label: string; chapter: GullChapter }
  /** A part page ("Part One"), before the chapter it starts (Gull, phase 3). `n` is its place in the layout. */
  | { kind: 'part'; id: string; label: string; part: LayoutPart; n: number; inBook: boolean }
  /** A teaser: another book's first chapters, after the last chapter. */
  | { kind: 'teaser'; id: string; label: string; teaser: LayoutTeaser; n: number; inBook: boolean }
  /** A box set's book (2026-12-19): `title` as the box set names it, `volume` that book now (null: no book has the
   * title), `n` its place in the set. */
  | { kind: 'volume'; id: string; label: string; title: string; volume: BoxVolume | null; n: number; inBook: boolean };

const body = (index: VaultIndex, path: string) => { const n = index.notes[path]; return n ? n.body : ''; };
const ALSO = /^also by\b/i;

/** The book's pages of matter merged as the Kindle file merges them: the book's own pages, then the series' pages it
 * does not have; a book page with no words takes the series page of the same name. */
export function matterOf(index: VaultIndex, book: BookEntry): GullMatter[] {
  const own: KindleSection[] = Kindle.matterSections(body(index, matterPath(book)));
  // A bonus chapter has only its own pages (Kyle, 2026-12-19: "bonus chapters will not need them"); a box set is not one.
  const data = index.notes[book.path] ? index.notes[book.path].data : {};
  const bonus = data.bonus === true && !Kindle.boxOf(data).length;
  const series: KindleSection[] = bonus ? [] : Kindle.matterSections(body(index, seriesMatterPath(book)));
  const every: KindleSection[] = bonus ? [] : Kindle.matterSections(body(index, everyMatterPath));
  const merged: KindleSection[] = Kindle.mergeMatter(Kindle.mergeMatter(own, series), every);
  return merged.map((p) => {
    const si = series.indexOf(p), ei = every.indexOf(p);
    const from: MatterScope = si >= 0 ? 'series' : ei >= 0 ? 'every' : 'book';
    const at = from === 'series' ? si : from === 'every' ? ei : own.indexOf(p);
    return { place: p.place as 'front' | 'back', title: p.title, body: p.body, from, at, auto: ALSO.test(p.title) };
  });
}

/** The pages of matter that go in the file, made exactly as the Kindle file makes them: an Also by page lists the
 * series' other books that have a store link, and a page that ends up with no words is left out. */
export function builtMatter(index: VaultIndex, book: BookEntry, store = 'kindle'): KindleSection[] {
  const { books, current } = storeBooks(index, book, store);
  return Kindle.bookMatter(body(index, matterPath(book)), body(index, seriesMatterPath(book)), book.seriesName, books, current, body(index, everyMatterPath));
}

/** Every part of the book in reading order. A chapter with no prose yet, or a page of matter that makes no page, is
 * listed (so Kyle can see it is missing) but left out of the book. */
export function bookParts(schema: Schema, index: VaultIndex, book: BookEntry, bodies: Record<string, string> = {}): GullPart[] {
  const matter = matterOf(index, book);
  const made = builtMatter(index, book);
  const goesIn = (m: GullMatter) => made.some((x) => x.place === m.place && x.title.toLowerCase() === m.title.toLowerCase());
  const page = (m: GullMatter, i: number): GullPart => ({ kind: 'matter', id: m.place + ':' + i + ':' + m.title, label: m.title, page: m, inBook: goesIn(m) });
  const front = matter.filter((m) => m.place === 'front'), back = matter.filter((m) => m.place === 'back');
  // The layout (phase 3): each chapter's name as the book gives it (Prologue, Chapter 1 after it), the parts before
  // their first chapter, the teasers after the last.
  if (isBoxSet(index, book)) {
    // A box set: its books in place of chapters, each one that book's chapters as they are now.
    const titles = boxTitles(index, book);
    const vols = boxVolumes(schema, index, book) || [];
    const volumes = titles.map((t, n): GullPart => {
      const v = vols[n] || null;
      return { kind: 'volume', id: 'vol:' + n, label: v ? v.title : t, title: t, volume: v, n, inBook: Boolean(v && v.chapters.length) };
    });
    return [{ kind: 'title', id: 'title', label: 'Title page' } as GullPart, ...front.map(page), { kind: 'contents', id: 'contents', label: 'Contents' } as GullPart, ...volumes, ...back.map(page)];
  }
  const layout = bookLayout(index, book);
  const chapters = gullChapters(schema, index, book, bodies);
  const inBook = asManuscript(chapters);
  const named: string[] = [];
  Kindle.arrange(inBook.chapters, layout, [], { prose: () => '', inline: (t: string) => t }).forEach((pg) => { if (pg.kind === 'chapter') named.push(pg.label); });
  let k = 0;
  const body: GullPart[] = [];
  chapters.forEach((c) => {
    const has = c.parts.length > 0;
    layout.parts.forEach((p, n) => { if (p.starts && p.starts === c.key.toUpperCase()) body.push({ kind: 'part', id: 'part:' + n, label: p.name, part: p, n, inBook: has }); });
    body.push({ kind: 'chapter', id: 'ch:' + c.key, label: has ? named[k++] || c.heading : c.heading, chapter: c });
  });
  const found = teasersOf(schema, index, layout);
  const teasers = layout.teasers.map((t, n): GullPart => ({ kind: 'teaser', id: 'teaser:' + n, label: t.book, teaser: t, n, inBook: Boolean(found[n] && found[n]!.chapters.length) }));
  return [
    { kind: 'title', id: 'title', label: 'Title page' } as GullPart,
    ...front.map(page),
    { kind: 'contents', id: 'contents', label: 'Contents' } as GullPart,
    ...body,
    ...teasers,
    ...back.map(page)
  ];
}

/** Which page of the built file a part is (title, front2, nav, ch007, back1), or '' when it makes none. The file's page
 * names come from the builder (epub.ts): pages with no words are left out, so the count skips them. */
/** Where a back page sits on a page it shares (under the last chapter, or with the other back pages): a selector for
 *  its own block on that page, so the preview turns to it (Kyle, 2026-12-21: "when I tap here, it does not take me to
 *  the section"). '' when the page is its own. */
export function spotOf(parts: GullPart[], id: string, look?: Record<string, string> | null): string {
  const part = parts.find((p) => p.id === id);
  if (!part || part.kind !== 'matter' || part.page.place !== 'back' || !part.inBook) return '';
  const same = parts.filter((p) => p.kind === 'matter' && p.page.place === 'back' && p.inBook) as Extract<GullPart, { kind: 'matter' }>[];
  const boxed = parts.some((p) => p.kind === 'volume');
  const under = boxed ? [] : Kindle.endPages(same.map((p) => ({ title: p.page.title, body: p.page.body })), look);
  const k = under.indexOf(same.indexOf(part));
  if (k >= 0) return '.endnext > section:nth-of-type(' + (k + 1) + ')';
  const rest = same.filter((_p, i) => under.indexOf(i) < 0);
  const at = rest.indexOf(part);
  const groups = Kindle.backGroups(rest.map((p) => ({ title: p.page.title, body: p.page.body })), look);
  const g = groups.find((x) => x.indexOf(at) >= 0);
  if (!g || g.length < 2) return '';
  return '.together > section:nth-of-type(' + (g.indexOf(at) + 1) + ')';
}

export function pageIdOf(parts: GullPart[], id: string, look?: Record<string, string> | null): string {
  const part = parts.find((p) => p.id === id);
  if (!part) return '';
  if (part.kind === 'title') return 'title';
  if (part.kind === 'contents') return 'nav';
  if (part.kind === 'chapter') {
    if (!part.chapter.parts.length) return '';
    const n = parts.filter((p) => p.kind === 'chapter' && p.chapter.parts.length).indexOf(part) + 1;
    return 'ch' + String(n).padStart(3, '0');
  }
  if (!part.inBook) return '';
  if (part.kind === 'volume') return 'v' + (part.n + 1) + 'title';
  if (part.kind === 'part') return 'part' + (parts.filter((p) => p.kind === 'part' && p.inBook).indexOf(part) + 1);
  if (part.kind === 'teaser') return 'teaser' + (part.n + 1);
  const same = parts.filter((p) => p.kind === 'matter' && p.page.place === part.page.place && p.inBook) as Extract<GullPart, { kind: 'matter' }>[];
  if (part.page.place === 'back') {
    // Back pages may sit under the last chapter (the look's next_book: end or all, 2026-12-20).
    const boxed = parts.some((p) => p.kind === 'volume');
    const under = boxed ? [] : Kindle.endPages(same.map((p) => ({ title: p.page.title, body: p.page.body })), look);
    if (under.indexOf(same.indexOf(part)) >= 0) {
      const n = parts.filter((p) => p.kind === 'chapter' && p.chapter.parts.length).length;
      return n ? 'ch' + String(n).padStart(3, '0') : '';
    }
    const rest = same.filter((_p, i) => under.indexOf(i) < 0);
    // The back pages may share one page (the look's back_pages: together, as Vellum made Book 1's).
    const at = rest.indexOf(part);
    const groups = Kindle.backGroups(rest.map((p) => ({ title: p.page.title, body: p.page.body })), look);
    return 'back' + (groups.findIndex((g) => g.indexOf(at) >= 0) + 1);
  }
  return part.page.place + (same.indexOf(part) + 1);
}

// ---------------------------------------------------------------------------------------------------- the jump
// Between the text and the preview (Vellum's jump from the text to its place in the preview and back). The builder
// makes one block (a paragraph, or a System screen) of every run of lines between blank lines, with scene breaks as
// their own blocks; the preview's blocks in a chapter page are those, in order, with the breaks left out.

/** A chapter's blocks in the order its page shows them: the scene each came from and where it starts in that scene's
 * prose, for finding it again in the scene's own words. */
export function chapterBlocks(chapter: GullChapter): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  chapter.parts.forEach((p) => {
    // A letter, text messages and the other blocks (phase 3b) are one block of the page each; a page break is none.
    Kindle.segments(p.prose).forEach((seg) => {
      if (seg.type === 'block') { out.push({ path: p.path, text: seg.text }); return; }
      if (seg.type === 'picture') { out.push({ path: p.path, text: '![' + seg.alt + '](' + seg.file + ')' }); return; }
      if (seg.type !== 'prose') return;
      seg.text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).forEach((b) => {
        if (Kindle.BREAK.test(b)) return;
        out.push({ path: p.path, text: b });
      });
    });
  });
  return out;
}

/** Where a block of the page starts in its scene's words (the note body as Kyle types it), or -1. Its first line is
 * looked for, then its first words, so a block whose marks differ a little is still found. */
export function blockOffset(sceneBody: string, block: string): number {
  const first = block.split('\n')[0].trim();
  let at = sceneBody.indexOf(first);
  if (at >= 0) return at;
  const words = first.replace(/^>\s*/, '').slice(0, 40);
  at = words ? sceneBody.indexOf(words) : -1;
  return at;
}

/** Which block of the page holds the cursor at `offset` in a scene's words, or -1. */
export function blockAt(blocks: { path: string; text: string }[], path: string, sceneBody: string, offset: number): number {
  // The line the cursor is on, as the builder cleans it.
  const start = sceneBody.lastIndexOf('\n', Math.max(0, offset - 1)) + 1;
  const endAt = sceneBody.indexOf('\n', offset);
  const line = sceneBody.slice(start, endAt < 0 ? sceneBody.length : endAt).trim();
  if (!line) return -1;
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].path !== path) continue;
    if (blocks[i].text.split('\n').some((l) => l.trim() === line)) return i;
  }
  const head = line.slice(0, 40);
  return blocks.findIndex((b) => b.path === path && b.text.indexOf(head) >= 0);
}

// ---------------------------------------------------------------------------------------------------- matter edits
// Gull edits one page of a Book Matter note at a time; the note is saved whole (the `words` change, which merges with
// what changed elsewhere since the page was opened), so the other pages and the text above the first heading stay.

interface Section { head: string; title: string; place: 'front' | 'back'; text: string }

/** A Book Matter note's body cut at its page headings: what comes before the first, then each page with its heading line. */
function cut(noteBody: string): { lead: string; pages: Section[] } {
  const lines = noteBody.replace(/\r\n?/g, '\n').split('\n');
  const pages: Section[] = [];
  const lead: string[] = [];
  let cur: Section | null = null;
  let inComment = false;
  lines.forEach((line) => {
    const h = !inComment ? /^##\s+(front|back)\s*:\s*(.+?)\s*$/i.exec(line) : null;
    if (/<!--/.test(line) && !/-->/.test(line)) inComment = true;
    else if (/-->/.test(line)) inComment = false;
    if (h) { cur = { head: line, title: h[2], place: h[1].toLowerCase() as 'front' | 'back', text: '' }; pages.push(cur); return; }
    if (cur) cur.text += (cur.text ? '\n' : '') + line;
    else lead.push(line);
  });
  return { lead: lead.join('\n'), pages };
}

function join(lead: string, pages: Section[]): string {
  const parts = [lead.replace(/\s+$/, '')].filter(Boolean);
  pages.forEach((p) => parts.push(p.head + (p.text.trim() ? '\n' + p.text.replace(/^\n+/, '').replace(/\s+$/, '') : '')));
  return parts.join('\n\n') + '\n';
}

/** The note's body with page `at` given new words (a page's words, as Kyle typed them). */
export function withPageWords(noteBody: string, at: number, words: string): string {
  const c = cut(noteBody);
  if (!c.pages[at]) return noteBody;
  c.pages[at].text = words.trim();
  return join(c.lead, c.pages);
}

/** The note's body with a new empty page, after the last page of its place (front pages before back ones). */
export function withNewPage(noteBody: string, place: 'front' | 'back', title: string): string {
  const c = cut(noteBody);
  const page: Section = { head: '## ' + (place === 'front' ? 'Front' : 'Back') + ': ' + title.trim(), title: title.trim(), place, text: '' };
  const last = c.pages.map((p) => p.place).lastIndexOf(place);
  const at = last >= 0 ? last + 1 : place === 'front' ? 0 : c.pages.length;
  c.pages.splice(at, 0, page);
  return join(c.lead, c.pages);
}

/** The note's body with page `at` renamed. */
export function withPageTitle(noteBody: string, at: number, title: string): string {
  const c = cut(noteBody);
  const p = c.pages[at];
  if (!p || !title.trim()) return noteBody;
  p.title = title.trim();
  p.head = '## ' + (p.place === 'front' ? 'Front' : 'Back') + ': ' + p.title;
  return join(c.lead, c.pages);
}

/** The note's body with page `at` moved one place earlier (-1) or later (+1) among the pages of its place. */
export function withPageMoved(noteBody: string, at: number, by: -1 | 1): string {
  const c = cut(noteBody);
  const p = c.pages[at];
  if (!p) return noteBody;
  let to = at + by;
  while (to >= 0 && to < c.pages.length && c.pages[to].place !== p.place) to += by;
  if (to < 0 || to >= c.pages.length) return noteBody;
  c.pages.splice(at, 1);
  c.pages.splice(to, 0, p);
  return join(c.lead, c.pages);
}

/** The note's body with page `at` taken out of the book. Its words are kept in the note as a comment Kyle can see in
 * the vault, never deleted (house rule 9: never delete Kyle's content). */
export function withPageOut(noteBody: string, at: number): string {
  const c = cut(noteBody);
  const p = c.pages[at];
  if (!p) return noteBody;
  c.pages.splice(at, 1);
  const kept = p.text.trim() ? '<!-- Taken out of the book in Gull: "' + p.title + '"\n' + p.text.trim().replace(/-->/g, '-- >') + '\n-->' : '';
  return join([c.lead.replace(/\s+$/, ''), kept].filter(Boolean).join('\n\n'), c.pages);
}

/** The words of page `at` as they are written in the note. */
export function pageWords(noteBody: string, at: number): string {
  const p = cut(noteBody).pages[at];
  return p ? p.text.trim() : '';
}

/** The note's body with page `at` taken out whole, for moving it to another note (its words go with it). */
export function withPageRemoved(noteBody: string, at: number): string {
  const c = cut(noteBody);
  if (!c.pages[at]) return noteBody;
  c.pages.splice(at, 1);
  return join(c.lead, c.pages);
}

/** The note's body with a page added with its words, after the last page of its place. */
export function withPageAdded(noteBody: string, place: 'front' | 'back', title: string, words: string): string {
  const added = withNewPage(noteBody, place, title);
  const at = cut(added).pages.findIndex((p) => p.place === place && p.title === title.trim() && !p.text.trim());
  return at >= 0 ? withPageWords(added, at, words) : added;
}

/** Whether a note already has a page of this name and place with words (so moving a page there would hide it). */
export function hasPageWords(noteBody: string, place: 'front' | 'back', title: string): boolean {
  const k = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return cut(noteBody).pages.some((p) => p.place === place && k(p.title) === k(title) && p.text.trim() !== '');
}

// ---------------------------------------------------------------------------------------------------- follow-me links
// The follow-me icons (2026-12-19) are a `::: follow` block in a page's words, one "Service: link or user name" a line.
// Gull shows them as rows; the block is written back where it was, or at the end of the page.

export interface FollowRow { service: string; value: string }

const FOLLOW_BLOCK = /(^|\n)[ \t]*:::[ \t]*follow\b[^\n]*\n([\s\S]*?)\n[ \t]*:::[ \t]*(?=\n|$)/i;

/** The page's follow-me rows, in order. */
export function followRows(words: string): FollowRow[] {
  const m = FOLLOW_BLOCK.exec(words);
  if (!m) return [];
  return Kindle.followItems(m[2]).map((it) => ({ service: it.service || it.name, value: it.value }));
}

/** The page's words with its follow-me rows written in (rows with no link are kept, so nothing typed is lost; no rows
 * takes the block out). */
export function withFollowRows(words: string, rows: FollowRow[]): string {
  const keep = rows.filter((r) => r.value.trim());
  const label = (k: string) => { const f = Kindle.FOLLOW.find((x) => x.key === k); return f ? f.label : k; };
  const block = keep.length ? '::: follow\n' + keep.map((r) => label(r.service) + ': ' + r.value.trim()).join('\n') + '\n:::' : '';
  const m = FOLLOW_BLOCK.exec(words);
  if (m) {
    const start = m.index + m[1].length;
    const out = words.slice(0, start) + block + words.slice(m.index + m[0].length);
    return out.replace(/\n{3,}/g, '\n\n').trim();
  }
  if (!block) return words;
  return (words.trim() ? words.replace(/\s+$/, '') + '\n\n' : '') + block;
}

// ---------------------------------------------------------------------------------------------------- box sets
// A box set (Vellum's box sets, 2026-12-19) is a book of its own, a Book.md with a box_set line naming its books in
// order. It keeps no copy of them: each book in it is made from that book's chapters as they are when the file is made.

/** The books a box set names, in order. */
export function boxTitles(index: VaultIndex, book: BookEntry): string[] {
  return Kindle.boxOf(index.notes[book.path] ? index.notes[book.path].data : {});
}
/** The box_set line for these titles. */
export const boxLine = (titles: string[]) => titles.map((t) => t.replace(/\|/g, '/').trim()).filter(Boolean).join(' | ');
/** The titles with the one at `n` moved one place up (-1) or down (1). */
export function withVolumeMoved(titles: string[], n: number, by: -1 | 1): string[] {
  const to = n + by;
  if (n < 0 || n >= titles.length || to < 0 || to >= titles.length) return titles;
  const out = titles.slice();
  out.splice(n, 1);
  out.splice(to, 0, titles[n]);
  return out;
}
/** The books that can go in a box set of this series: its own books, not box sets themselves, in number order. */
export function boxCandidates(index: VaultIndex, seriesFolder: string, except = ''): BookEntry[] {
  return index.books.filter((b) => b.seriesFolder === seriesFolder && b.path !== except && !isBoxSet(index, b))
    .sort((a, b) => (a.number ?? 999) - (b.number ?? 999) || a.title.localeCompare(b.title));
}
/** A new box set's name from its books: "Quest Declined Books 1-3" when they are numbered, else the series' name and
 * "Box Set". */
export function boxName(seriesName: string, books: BookEntry[]): string {
  const nums = books.map((b) => b.number).filter((n): n is number => n != null);
  if (nums.length === books.length && nums.length > 1) return seriesName + ' Books ' + Math.min(...nums) + '-' + Math.max(...nums);
  return seriesName + ' Box Set';
}
/** Where a new box set's Book.md goes: a folder of its own under the series' Books. */
export function boxSetPath(seriesFolder: string, title: string): string {
  return seriesFolder + '/Books/Box ' + title.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim() + '/Book.md';
}
/** A new box set's Book.md: a book of the series, after the last book in it, set apart as a bonus (so "Book 2" still
 * means the second book), at the publish stage, by the first book's author. */
export function boxSetNote(seriesName: string, title: string, books: BookEntry[], author: string): string {
  const nums = books.map((b) => b.number).filter((n): n is number => n != null);
  const q = (v: string) => JSON.stringify(v);
  return ['---', 'type: book', 'title: ' + q(title), 'series: ' + q('[[' + seriesName + ']]'), 'number: ' + (nums.length ? Math.max(...nums) : 1), 'bonus: true',
    'stage: publish', 'author: ' + q(author), 'box_set: ' + q(boxLine(books.map((b) => b.title))), 'box_contents: chapters', '---', '',
    'A box set, made in Gull. Its books are made from their own chapters each time its file is made, so it never needs updating by hand.', ''].join('\n');
}

// ---------------------------------------------------------------------------------------------------- find and replace
// Vellum's Find and Replace (2026-12-19): in the chapters' words, the scenes Sparrow writes to.

export interface FindOptions { matchCase: boolean; wholeWords: boolean }
/** One place a search finds: its scene, its chapter (the part to open), and the words round it. */
export interface FindHit { path: string; partId: string; chapter: string; at: number; before: string; match: string; after: string }

/** The search as a pattern, or null when there is nothing to look for. */
export function findPattern(query: string, o: FindOptions): RegExp | null {
  if (!query) return null;
  const esc = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Straight and curly quotes find each other, as Kyle types straight ones and the book shows curly ones.
  const quotes = esc.replace(/['\u2018\u2019]/g, '[\'\u2018\u2019]').replace(/["\u201c\u201d]/g, '["\u201c\u201d]');
  const body = o.wholeWords ? '(?<![\\p{L}\\p{N}_])' + quotes + '(?![\\p{L}\\p{N}_])' : quotes;
  return new RegExp(body, 'gu' + (o.matchCase ? '' : 'i'));
}

/** Every place the words are found in the book's chapters, in reading order. `bodies` are words typed on this device. */
export function findIn(parts: GullPart[], index: VaultIndex, query: string, o: FindOptions, bodies: Record<string, string> = {}): FindHit[] {
  const re = findPattern(query, o);
  if (!re) return [];
  const out: FindHit[] = [];
  parts.forEach((p) => {
    if (p.kind !== 'chapter') return;
    p.chapter.scenes.forEach((path) => {
      const n = index.notes[path];
      if (!n) return;
      const text = bodies[path] != null ? bodies[path] : n.body;
      re.lastIndex = 0;
      for (let m = re.exec(text); m; m = re.exec(text)) {
        if (!m[0]) { re.lastIndex++; continue; }
        out.push({ path, partId: p.id, chapter: p.label, at: m.index, match: m[0],
          before: text.slice(Math.max(0, m.index - 40), m.index).replace(/^\S*\s/, '').replace(/\s+/g, ' '),
          after: text.slice(m.index + m[0].length, m.index + m[0].length + 40).replace(/\s\S*$/, '').replace(/\s+/g, ' ') });
      }
    });
  });
  return out;
}

/** A scene's words with every place found replaced (or only the one at `only`): the new words and how many changed. */
export function replaceIn(text: string, query: string, o: FindOptions, by: string, only = -1): { text: string; count: number } {
  const re = findPattern(query, o);
  if (!re) return { text, count: 0 };
  let count = 0;
  const out = text.replace(re, (m, ...rest) => {
    const at = rest[rest.length - 2] as number;
    if (only >= 0 && at !== only) return m;
    count++;
    return by;
  });
  return { text: out, count };
}
