// What Gull's Insert row puts in a scene (phase 3b): Vellum's letters, text messages, quotes, verse, centred lines, page
// breaks and pictures, written as the plain Markdown the shared Kindle section reads (`::: letter` ... `:::`). No DOM
// here, so the tests can check it.
import { Kindle } from '../lib/kindle.js';

export type InsertKind = 'letter' | 'texts' | 'quote' | 'verse' | 'center' | 'page-break' | 'picture' | 'subhead' | 'subhead2' | 'subhead3' | 'subhead4';

export const INSERTS: { kind: InsertKind; label: string; hint: string }[] = [
  { kind: 'letter', label: 'Letter', hint: 'A letter or note, set in from both sides in italics; a last line that starts with a dash is the signature.' },
  { kind: 'texts', label: 'Text messages', hint: 'One message a line, "Name: words". The name after "::: texts" sits on the right.' },
  { kind: 'quote', label: 'Quote', hint: 'Quoted words, set in; a last line that starts with a dash says who said it.' },
  { kind: 'verse', label: 'Verse', hint: 'A poem or song: every line stays its own line.' },
  { kind: 'center', label: 'Centered', hint: 'Lines in the middle of the page, like a sign or a carving.' },
  { kind: 'page-break', label: 'Page break', hint: 'What comes next starts on a new page.' },
  { kind: 'picture', label: 'Picture', hint: 'A picture in the chapter, from the book\'s Pictures folder.' },
  // Subheads (2026-12-19, Vellum 4.0's four levels): a title inside the chapter; Look sets their place and the contents.
  { kind: 'subhead', label: 'Subhead', hint: 'A title inside the chapter, the largest of four sizes. Look says if the contents lists it.' },
  { kind: 'subhead2', label: 'Subhead 2', hint: 'A smaller subhead, under a Subhead.' },
  { kind: 'subhead3', label: 'Subhead 3', hint: 'Smaller again.' },
  { kind: 'subhead4', label: 'Subhead 4', hint: 'The smallest subhead, in italics.' }
];

/** The words each block starts with, the first line Kyle types over. */
const SAMPLE: Record<Exclude<InsertKind, 'page-break' | 'picture'>, { open: string; body: string }> = {
  letter: { open: '::: letter', body: 'Dear name,\n\nThe letter\'s words.\n\n— Who wrote it' },
  texts: { open: '::: texts Me', body: 'Me: My message.\nThem: Their answer.' },
  quote: { open: '::: quote', body: 'The words quoted.\n\n— Who said them' },
  verse: { open: '::: verse', body: 'The first line,\nthe second line.' },
  center: { open: '::: center', body: 'Words in the middle' },
  subhead: { open: '::: subhead', body: 'The subhead' },
  subhead2: { open: '::: subhead 2', body: 'The subhead' },
  subhead3: { open: '::: subhead 3', body: 'The subhead' },
  subhead4: { open: '::: subhead 4', body: 'The subhead' }
};

export interface Insertion {
  /** Replace these characters of the scene's text... */
  start: number; end: number;
  /** ...with this. */
  text: string;
  /** Then select this stretch (the first words to type over). */
  select: [number, number];
}

const FENCE = /^\s*:::\s*(letter|texts|quote|verse|center|picture|follow|subhead)\b/i;
const CLOSE = /^\s*:::\s*$/;

/** Where a block goes when no words are selected: after the paragraph the cursor is in, or after the whole block when
 * the cursor is inside a letter or the like, so a block never splits a sentence or lands inside another block. */
export function placeAfter(text: string, at: number): number {
  let pos = 0, open = -1;
  for (const line of text.split('\n')) {
    const end = pos + line.length;
    if (open < 0 && FENCE.test(line)) open = pos;
    else if (open >= 0 && CLOSE.test(line)) {
      if (at >= open && at <= end) return end;
      open = -1;
    }
    pos = end + 1;
  }
  const lineStart = text.lastIndexOf('\n', at - 1) + 1;
  const lineEnd = text.indexOf('\n', at) < 0 ? text.length : text.indexOf('\n', at);
  if (!text.slice(lineStart, lineEnd).trim()) return at;
  const gap = /\n[ \t]*\n/g;
  gap.lastIndex = at;
  const m = gap.exec(text);
  return m ? m.index : text.length;
}

/** What to put in a scene whose text is `text`, with the selection at start..end: a block of its own, with a blank line
 * on each side, after the paragraph the cursor is in. Selected words go inside the block instead of the sample words.
 * `file` names a picture. */
export function insertion(kind: InsertKind, text: string, start: number, end: number, file = ''): Insertion {
  let a = Math.max(0, Math.min(start, text.length)), b = Math.max(a, Math.min(end, text.length));
  if (a === b || kind === 'page-break' || kind === 'picture') a = b = placeAfter(text, b);
  const chosen = text.slice(a, b).replace(/^\n+|\n+$/g, '');
  const before = text.slice(0, a), after = text.slice(b);
  const lead = !before.length || /\n\n$/.test(before) ? '' : /\n$/.test(before) ? '\n' : '\n\n';
  const tail = !after.length ? '' : /^\n\n/.test(after) ? '' : /^\n/.test(after) ? '\n' : '\n\n';
  let block: string, from: number, to: number;
  if (kind === 'page-break') {
    block = '::: page-break';
    from = to = block.length;
  } else if (kind === 'picture') {
    block = '![](' + file + ')';
    from = to = block.length;
  } else {
    const s = SAMPLE[kind];
    const body = chosen || s.body;
    block = s.open + '\n' + body + '\n:::';
    from = s.open.length + 1;
    to = chosen ? from + body.length : from + body.split('\n')[0].length;
  }
  const out = lead + block + tail;
  return { start: a, end: b, text: out, select: [a + lead.length + from, a + lead.length + to] };
}

/** A picture's file name from what Kyle chose: letters, digits and dashes (a space would end the picture's line), with
 * the right ending. */
export function pictureName(name: string, type: string): string {
  const stem = name.replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'Picture';
  return stem + (type === 'image/png' ? '.png' : '.jpg');
}

/** A store link to a book (2026-12-19): `[words](book:<title>)`, which each store's file makes into that book's link
 * for that store. Selected words become the link's words; else "Get <title> here", selected to type over. */
export function storeLinkInsertion(text: string, start: number, end: number, title: string, series = false): Insertion {
  const chosen = text.slice(start, end).replace(/[[\]\n]/g, ' ').trim();
  // A link to a whole series (2026-12-19): `[words](series:<name>)`, the series' own page in each store.
  const words = chosen || (series ? 'See the whole ' + title + ' series' : 'Get ' + title + ' here');
  const link = '[' + words + '](' + (series ? 'series:' : 'book:') + title.replace(/[()]/g, '') + ')';
  return { start, end, text: link, select: [start + 1, start + 1 + words.length] };
}

// ---------------------------------------------------------------------------------------------------- picture settings
// A picture's size, wrap and caption (2026-12-19, Vellum's picture settings): a plain picture line when it has none, a
// `::: picture half left` block around the picture line and its caption when it has any (Kindle.pictureBlock reads it).

const PIC_LINE = /^!\[([^\]]*)\]\(([^/\\)\s]+\.(?:png|jpe?g))\)$/i;
const PIC_OPEN = /^\s*:::\s*picture\b\s*(.*?)\s*$/i;

export interface PictureSpot { start: number; end: number; alt: string; file: string; size: string; wrap: string; caption: string }

/** The pictures in a scene's text, in order, with the stretch each is written in. */
export function picturesIn(text: string): PictureSpot[] {
  const out: PictureSpot[] = [];
  const lines = text.split('\n');
  const at: number[] = [];
  let pos = 0;
  lines.forEach((l) => { at.push(pos); pos += l.length + 1; });
  const blank = (i: number) => i < 0 || i >= lines.length || !lines[i].trim();
  for (let i = 0; i < lines.length; i++) {
    const o = PIC_OPEN.exec(lines[i]);
    if (o) {
      let j = i + 1;
      while (j < lines.length && !CLOSE.test(lines[j])) j++;
      if (j >= lines.length) break;
      const pb = Kindle.pictureBlock(o[1], lines.slice(i + 1, j).join('\n'));
      if (pb) out.push({ start: at[i], end: at[j] + lines[j].length, ...pb });
      i = j;
      continue;
    }
    if (FENCE.test(lines[i])) { let j = i + 1; while (j < lines.length && !CLOSE.test(lines[j])) j++; i = j; continue; }
    const m = PIC_LINE.exec(lines[i].trim());
    if (m && blank(i - 1) && blank(i + 1)) out.push({ start: at[i], end: at[i] + lines[i].length, alt: m[1], file: m[2], size: 'full', wrap: 'none', caption: '' });
  }
  return out;
}

/** A picture written back with its settings. */
export function pictureText(p: { alt: string; file: string; size: string; wrap: string; caption: string }): string {
  const line = '![' + p.alt.replace(/[[\]\n]/g, ' ').trim() + '](' + p.file + ')';
  const size = p.size && p.size !== 'full' ? p.size : '';
  const wrap = size && p.wrap && p.wrap !== 'none' ? p.wrap : '';
  const caption = p.caption.replace(/\n+/g, ' ').trim();
  if (!size && !caption) return line;
  return ['::: picture' + (size ? ' ' + size : '') + (wrap ? ' ' + wrap : ''), line].concat(caption ? [caption] : []).concat([':::']).join('\n');
}
