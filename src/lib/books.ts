// New series and books from the home page: the app writes Series.md or Book.md with the properties the schema requires,
// in the folders sf reads (Series/<Name>/Series.md, Series/<Name>/Books/<N> <Title>/Book.md), as Kyle's commits.
import { Frontmatter } from './frontmatter.js';
import { safeTitle } from './scenes.ts';
import type { FileEntry, Made } from './types.ts';

function today(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

export function seriesText(name: string, genre: string, now: Date): string {
  const data: Record<string, unknown> = { type: 'series', name, genre: genre.trim(), status: 'active', created: today(now) };
  return Frontmatter.join(data, '\n' + name + ' was started in the Sparrow app.\n');
}

/** A new series as the one saving system makes it: the series note, and an empty backup folder so the vault shows
 * where its Word backups will go. Throws a plain sentence when the name is missing or taken. */
export function planSeries(files: FileEntry[], name: string, genre: string, now: Date): Made {
  const clean = safeTitle(name);
  if (!clean) throw new Error('Give the series a name first.');
  const path = 'Series/' + clean + '/Series.md';
  if (files.some((f) => f.path.toLowerCase() === path.toLowerCase())) throw new Error('A series called ' + clean + ' is already in the vault. Choose another name.');
  return { id: path, path, text: seriesText(clean, genre, now), message: 'vault: new series ' + clean + '\n\nStarted in the Sparrow app.', also: [{ path: backupKeep(clean), text: KEEP_TEXT }] };
}

const KEEP_TEXT = 'Word backups from Export to Word on Book details.\n';
/** The file that holds a new series' or book's backup folder open (the folder is named as Export to Word names it). */
function backupKeep(seriesName: string, bookTitle?: string): string {
  const safe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim();
  return 'Book Backups/' + safe(seriesName) + (bookTitle ? '/' + safe(bookTitle) : '') + '/.gitkeep';
}

/** The word target every new book starts with (Kyle, 2026-10-27); he changes it on the book's Overview. */
export const NEW_BOOK_WORDS = 60000;

export function bookText(title: string, seriesName: string, number: number, now: Date, author = ''): string {
  const data: Record<string, unknown> = { type: 'book', title, series: '[[' + seriesName + ']]', number, stage: 'spark', target_words: NEW_BOOK_WORDS, created: today(now) };
  if (author.trim()) data.author = author.trim();
  return Frontmatter.join(data, '\n' + title + ' was started in the Sparrow app.\n');
}

/** The next book number in a series, from its books' folders. */
export function nextBookNumber(numbers: (number | null)[]): number {
  return numbers.reduce<number>((m, n) => Math.max(m, n || 0), 0) + 1;
}

/** A new book as the one saving system makes it: the book note and its empty backup folder. */
/** The author a new book starts with (2026-12-19, Vellum 4.1's default author): System/Config.md's `default_author`,
 * else the author of the series' highest-numbered book that has one, else the author most books have. */
export function defaultAuthor(configAuthor: unknown, books: { seriesName: string; number: number | null; author: unknown }[], seriesName: string): string {
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  if (s(configAuthor)) return s(configAuthor);
  const own = books.filter((b) => b.seriesName === seriesName && s(b.author)).sort((a, b) => (b.number || 0) - (a.number || 0));
  if (own.length) return s(own[0].author);
  const count: Record<string, number> = {};
  books.forEach((b) => { if (s(b.author)) count[s(b.author)] = (count[s(b.author)] || 0) + 1; });
  return Object.keys(count).sort((a, b) => count[b] - count[a])[0] || '';
}

export function planBook(files: FileEntry[], seriesFolder: string, seriesName: string, title: string, number: number, now: Date, author = ''): Made {
  const clean = safeTitle(title);
  if (!clean) throw new Error('Give the book a title first.');
  if (!(number > 0)) throw new Error('Give the book a number, such as 1.');
  const path = seriesFolder + '/Books/' + number + ' ' + clean + '/Book.md';
  if (files.some((f) => f.path.toLowerCase() === path.toLowerCase())) throw new Error('A book called ' + number + ' ' + clean + ' is already in the vault. Choose another name.');
  return { id: path, path, text: bookText(clean, seriesName, number, now, author), message: 'vault: new book ' + clean + '\n\nStarted in the Sparrow app.', also: [{ path: backupKeep(seriesName, clean), text: KEEP_TEXT }] };
}

/** Manuscript files the app can bring in: Word, plain text and Markdown, up to 20 MB. */
export function manuscriptProblem(name: string, size: number): string | null {
  if (!/\.(docx|txt|md)$/i.test(name)) return 'Choose a Word file (.docx), a text file (.txt) or a Markdown file (.md).';
  if (size > 20 * 1024 * 1024) return 'That file is bigger than 20 MB. Save it without pictures and try again.';
  return null;
}

/** Where a manuscript goes: the book's Research folder, under a safe name that is not taken. */
export function manuscriptPath(bookFolder: string, name: string, taken: string[]): string {
  const m = /^(.*?)(\.[^.]+)$/.exec(name);
  const stem = safeTitle(m ? m[1] : name) || 'Manuscript';
  const ext = m ? m[2].toLowerCase() : '.txt';
  let path = bookFolder + '/Research/' + stem + ext;
  for (let i = 2; taken.indexOf(path) >= 0; i++) path = bookFolder + '/Research/' + stem + ' (' + i + ')' + ext;
  return path;
}

/** A file's bytes as base64, for saving a Word file unchanged. */
export async function fileBase64(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
