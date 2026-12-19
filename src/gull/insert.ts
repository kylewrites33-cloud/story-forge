// What Gull's Insert row puts in a scene (phase 3b): Vellum's letters, text messages, quotes, verse, centred lines, page
// breaks and pictures, written as the plain Markdown the shared Kindle section reads (`::: letter` ... `:::`). No DOM
// here, so the tests can check it.

export type InsertKind = 'letter' | 'texts' | 'quote' | 'verse' | 'center' | 'page-break' | 'picture';

export const INSERTS: { kind: InsertKind; label: string; hint: string }[] = [
  { kind: 'letter', label: 'Letter', hint: 'A letter or note, set in from both sides in italics; a last line that starts with a dash is the signature.' },
  { kind: 'texts', label: 'Text messages', hint: 'One message a line, "Name: words". The name after "::: texts" sits on the right.' },
  { kind: 'quote', label: 'Quote', hint: 'Quoted words, set in; a last line that starts with a dash says who said it.' },
  { kind: 'verse', label: 'Verse', hint: 'A poem or song: every line stays its own line.' },
  { kind: 'center', label: 'Centered', hint: 'Lines in the middle of the page, like a sign or a carving.' },
  { kind: 'page-break', label: 'Page break', hint: 'What comes next starts on a new page.' },
  { kind: 'picture', label: 'Picture', hint: 'A picture in the chapter, from the book\'s Pictures folder.' }
];

/** The words each block starts with, the first line Kyle types over. */
const SAMPLE: Record<Exclude<InsertKind, 'page-break' | 'picture'>, { open: string; body: string }> = {
  letter: { open: '::: letter', body: 'Dear name,\n\nThe letter\'s words.\n\n— Who wrote it' },
  texts: { open: '::: texts Me', body: 'Me: My message.\nThem: Their answer.' },
  quote: { open: '::: quote', body: 'The words quoted.\n\n— Who said them' },
  verse: { open: '::: verse', body: 'The first line,\nthe second line.' },
  center: { open: '::: center', body: 'Words in the middle' }
};

export interface Insertion {
  /** Replace these characters of the scene's text... */
  start: number; end: number;
  /** ...with this. */
  text: string;
  /** Then select this stretch (the first words to type over). */
  select: [number, number];
}

const FENCE = /^\s*:::\s*(letter|texts|quote|verse|center)\b/i;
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
export function storeLinkInsertion(text: string, start: number, end: number, title: string): Insertion {
  const chosen = text.slice(start, end).replace(/[[\]\n]/g, ' ').trim();
  const words = chosen || 'Get ' + title + ' here';
  const link = '[' + words + '](book:' + title.replace(/[()]/g, '') + ')';
  return { start, end, text: link, select: [start + 1, start + 1 + words.length] };
}
