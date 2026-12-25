// A change to a book's chapter numbers as one save: a chapter moved, or room made for a new one. Every note that
// carries a chapter number follows (scenes, to-dos, scene notes, beats, plan, scrap, the Edit room's change list), the
// ones named after their chapter get their new file name, and the two lists kept by number follow too (the chapters
// Kyle is through in the Rewrite tab, and the Chapter Titles note). All of it lands together or not at all, so a
// chapter can no longer be left half moved, and no file needs a passing name on the way.
// Scenes deleted from the book are one save too (planDelete): each goes to the book's Archive, and a chapter left with
// no scene takes its notes there and the chapters after it close up, in the same save.
import { bookOf, CHAPTER_NOTE_TYPES, idOf, planChapterIds, withChapterId, type IdNote } from '../lib/chapterids.ts';
import { chapterCloseUp, chapterMove, chapterNotes, chapterShifts, closeMap, moveMap, roomMap, shiftedText, type ChapterMap, type Shift } from '../lib/chapters.ts';
import { Frontmatter } from '../lib/frontmatter.js';
import { toNumber } from '../lib/links.ts';
import { rewriteDone, withRewriteList } from '../lib/rewrite.ts';
import { archivedText, archivePath, today } from '../lib/scenes.ts';
import { renumberBoard, stickyPath } from '../lib/stickies.ts';
import { renumberTitles, TITLES_FILE } from '../lib/titles.ts';
import { compareScenes, makeNote } from '../lib/vault-index.ts';
import type { FileEntry, NoteRecord } from '../lib/types.ts';
import type { ChapterChange } from './ops.ts';
import type { Tree } from './tree.ts';

/** Where a book's notes with a chapter number live, when the device knows of none elsewhere. */
const FOLDERS = ['Scenes', 'Tasks', 'Scene Notes', 'Chapter Beats', 'Chapter Plans', 'Chapter Scraps', 'Changes'];
const SKIP = /\/(Archive|Snapshots|Exports)\//;
const TYPES = ['scene', 'task', 'scene-notes', 'chapter-beats', 'chapter-plan', 'chapter-scrap', 'chapter-changes'];

/** What was done, for the vault's history and for anything that must follow. */
export interface ChaptersDone {
  message: string;
  /** The title options of a chapter that is gone ('' when none), so they can be kept in the Archive. */
  goneTitles: string;
  /** How many notes got a new chapter number. */
  moved: number;
}

const name = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '');

/** The book's notes that carry a chapter number, as the save sees them now. `known` is the vault as the device has it:
 * a note whose file has not changed since is not read again. */
export async function bookNotes(tree: Tree, book: string, known: Record<string, NoteRecord>): Promise<{ files: FileEntry[]; notes: Record<string, NoteRecord>; scenes: NoteRecord[] }> {
  const files = await tree.files();
  // The folders to look in: the usual ones, and any other where the device has seen such a note.
  const folders = new Set(FOLDERS.map((f) => book + '/' + f + '/'));
  Object.keys(known).forEach((p) => { if (p.startsWith(book + '/') && TYPES.indexOf(known[p].type) >= 0) folders.add(p.slice(0, p.lastIndexOf('/') + 1)); });
  const candidates = files.filter((f) => f.path.endsWith('.md') && !SKIP.test(f.path.slice(book.length)) && folders.has(f.path.slice(0, f.path.lastIndexOf('/') + 1)));
  const notes: Record<string, NoteRecord> = {};
  const unread = candidates.filter((f) => {
    const k = known[f.path];
    if (k && f.sha && k.sha === f.sha && !tree.touched(f.path)) { notes[f.path] = k; return false; }
    return true;
  }).map((f) => f.path);
  await tree.readMany(unread);
  for (const p of unread) {
    const text = await tree.read(p);
    if (text != null) notes[p] = makeNote(p, '', text);
  }
  return { files, notes, scenes: Object.values(notes).filter((n) => n.type === 'scene').sort(compareScenes) };
}

/** Make the change on the vault as the save sees it. `known` is the vault as the device has it: a note whose file has
 * not changed since is not read again, only the ones that move. Throws a plain sentence when the change cannot be
 * made; nothing is saved then. */
export async function planChapters(tree: Tree, book: string, change: ChapterChange, why: string, known: Record<string, NoteRecord> = {}): Promise<ChaptersDone> {
  const { files, notes, scenes } = await bookNotes(tree, book, known);
  const chapters = scenes.map((n) => toNumber(n.data.chapter)).filter((n): n is number => n != null);
  const last = chapters.length ? Math.max(...chapters) : 0;

  let shifts: Shift[], map: ChapterMap, subject: string;
  if (change.type === 'move') {
    if (chapters.indexOf(change.from) < 0) throw new Error('Chapter ' + change.from + ' is not in the book as the vault has it now. Press Sync and look at the chapter list.');
    if (!Number.isInteger(change.to) || change.to < 1 || change.to > last) throw new Error('Choose a chapter number from 1 to ' + last + '.');
    shifts = chapterMove(notes, book, scenes, change.from, change.to);
    map = moveMap(change.from, change.to);
    subject = 'chapters: chapter ' + change.from + ' is now chapter ' + change.to;
  } else if (change.type === 'room') {
    shifts = chapterShifts(notes, book, change.after);
    map = roomMap(change.after);
    subject = 'chapters: room for a new chapter ' + (change.after + 1);
  } else {
    shifts = chapterCloseUp(notes, book, change.gone);
    map = closeMap(change.gone);
    subject = 'chapters: chapter ' + change.gone + ' is gone, the chapters after it close up';
  }

  // Every note that moves, with its new text; then old names out and new names in, so no two files ever clash.
  await tree.readMany(shifts.map((s) => s.path));
  const moved: { s: Shift; text: string }[] = [];
  for (const s of shifts) {
    const text = await tree.read(s.path);
    if (text != null) moved.push({ s, text: shiftedText(text, s) });
  }
  moved.forEach(({ s }) => { if (s.newPath !== s.path) tree.remove(s.path); });
  const taken = new Set((await tree.files()).map((f) => f.path));
  for (const { s, text } of moved) {
    if (s.newPath !== s.path && taken.has(s.newPath)) throw new Error('The book already has a note called ' + name(s.newPath) + ' that is not chapter ' + s.to + '\'s. Ask the team to look at it; nothing was changed.');
    taken.add(s.newPath);
    tree.write(s.newPath, text);
  }

  // The two lists kept by chapter number.
  const bookPath = book + '/Book.md';
  const bookText = files.some((f) => f.path === bookPath) ? await tree.read(bookPath) : null;
  if (bookText != null) {
    const was = rewriteDone({ data: (Frontmatter.parse(bookText).data || {}) as Record<string, unknown> });
    const next = was.map(map).filter((n): n is number => n != null);
    if (was.length && next.join() !== was.join()) tree.write(bookPath, withRewriteList(bookText, next));
  }
  let goneTitles = '';
  const titlesPath = book + '/' + TITLES_FILE;
  const titlesText = files.some((f) => f.path === titlesPath) ? await tree.read(titlesPath) : null;
  if (titlesText != null) {
    const r = renumberTitles(titlesText, map);
    goneTitles = r.gone;
    if (r.text !== titlesText) tree.write(titlesPath, r.text);
  }
  // The sticky-notes board ties a chapter's stickies to its ID; only a book with no IDs yet keeps them by number.
  const boardPath = stickyPath(book);
  const boardNote = files.some((f) => f.path === boardPath) ? await tree.read(boardPath) : null;
  if (boardNote != null) {
    const at = boardNote.length - Frontmatter.parse(boardNote).body.length;
    const next = renumberBoard(boardNote.slice(at), map);
    if (next != null) tree.write(boardPath, boardNote.slice(0, at) + next);
  }
  const n = moved.length;
  return { message: subject + '\n\n' + why + ' ' + n + ' note' + (n === 1 ? '' : 's') + ' followed, in one save.', goneTitles, moved: n };
}

/** Delete scenes from the book as the save sees it (Kyle, 2026-10-27: "hard press it and delete it"). Nothing is
 * destroyed: each scene as the vault has it now goes to the book's Archive with a line saying why (Restore brings it
 * back), under a name no older archived copy has. A chapter left with no scene takes its beats, plan, scrap, to-dos,
 * scene notes and change list to `Archive/Deleted chapter N <day>/`, with its title options, and the chapters after it
 * close up by one. All of it is one save. Throws a plain sentence when none of the scenes is in the book any more. */
export async function planDelete(tree: Tree, book: string, paths: string[], at: Date, known: Record<string, NoteRecord> = {}): Promise<{ message: string }> {
  const first = await bookNotes(tree, book, known);
  const going = first.scenes.filter((n) => paths.indexOf(n.path) >= 0);
  if (!going.length) throw new Error((paths.length === 1 ? 'That scene is' : 'Those scenes are') + ' not in the book as the vault has it now. Press Sync and look at the chapter list.');
  const taken = new Set(first.files.map((f) => f.path));
  /** The note as it stands goes to the Archive, then leaves its folder. */
  const archive = async (path: string, dest: string, why: string) => {
    const text = await tree.read(path);
    if (text == null) return;
    let to = dest;
    for (let n = 2; taken.has(to); n++) to = dest.replace(/\.md$/, ' (' + n + ').md');
    taken.add(to);
    tree.write(to, archivedText(text, why + ' on ' + today(at) + '.'));
    tree.remove(path);
  };
  await tree.readMany(going.map((n) => n.path));
  for (const n of going) await archive(n.path, archivePath(n.path), 'Deleted in the Sparrow app');
  // Chapters that have no scene left, the last first, so closing one up does not move another that is about to go.
  const emptied = Array.from(new Set(going.map((n) => toNumber(n.data.chapter)).filter((c): c is number => c != null)))
    .filter((c) => !first.scenes.some((n) => paths.indexOf(n.path) < 0 && toNumber(n.data.chapter) === c))
    .sort((a, b) => b - a);
  const day = at.toISOString().slice(0, 10);
  const lines: string[] = [];
  for (const ch of emptied) {
    const { notes } = await bookNotes(tree, book, known);
    const dir = book + '/Archive/Deleted chapter ' + ch + ' ' + day + '/';
    const extra = chapterNotes(notes, book, ch);
    await tree.readMany(extra.map((n) => n.path));
    for (const n of extra) await archive(n.path, dir + n.path.slice(n.path.lastIndexOf('/') + 1), 'Its chapter ' + ch + ' was deleted in the Sparrow app');
    const done = await planChapters(tree, book, { type: 'close', gone: ch }, '', known);
    if (done.goneTitles) {
      let to = dir + 'Chapter ' + ch + ' title options.md';
      for (let n = 2; taken.has(to); n++) to = dir + 'Chapter ' + ch + ' title options (' + n + ').md';
      taken.add(to);
      tree.write(to, '> [!note] Archived\n> The title options of chapter ' + ch + ', deleted in the Sparrow app on ' + day + '.\n\n' + done.goneTitles + '\n');
    }
    lines.push('Chapter ' + ch + ' had no scene left, so it is gone: its ' + (extra.length ? extra.length + ' other note' + (extra.length === 1 ? ' is' : 's are') : 'title options, if it had any, are') +
      ' in Archive/Deleted chapter ' + ch + ' ' + day + '/, and the chapters after it close up by one (' + done.moved + ' note' + (done.moved === 1 ? '' : 's') + ' followed).');
  }
  const label = (n: NoteRecord) => [n.data.id, n.data.title].filter(Boolean).join(' ') || name(n.path);
  const subject = 'delete: ' + label(going[0]) + (going.length > 1 ? ' and ' + (going.length - 1) + ' more' : '');
  return {
    message: subject + '\n\nDeleted in the Sparrow app on ' + today(at) + '. ' + (going.length === 1 ? 'The scene as it was is' : 'The scenes as they were are') +
      ' in the book\'s Archive.' + (lines.length ? '\n\n' + lines.join('\n') : '') + '\n\nOne save.'
  };
}

const HOLDS = /\/(Archive|Snapshots|Exports|Drafts)\//;

/** The last thing a save does: chapter IDs (src/lib/chapterids.ts). A new scene takes its chapter's ID, or a new one
 * when it starts a chapter; a scene moved into another chapter takes that chapter's; a chapter note the save adds
 * (beats, a plan, a to-do) takes its chapter's. It looks only when the save adds a chapter-carrying note or changes one's
 * chapter, so typing never pays for it, and it does nothing in a book that has no chapter IDs yet. `known` is the vault
 * as the device has it: the book's other scenes are taken from there and not read again. */
export async function stampChapterIds(tree: Tree, known?: Record<string, NoteRecord>): Promise<void> {
  const carries = (type: string) => type === 'scene' || CHAPTER_NOTE_TYPES.indexOf(type) >= 0;
  const touched = new Map<string, NoteRecord[]>();
  let asked = false;
  const older = new Set<string>();
  for (const p of tree.touchedPaths()) {
    const book = bookOf(p);
    if (!book || !p.endsWith('.md') || HOLDS.test(p.slice(book.length))) continue;
    const text = await tree.read(p);
    if (text == null) continue;
    const n = makeNote(p, '', text);
    if (!carries(n.type)) continue;
    if (!touched.has(book)) touched.set(book, []);
    touched.get(book)!.push(n);
    const was = tree.before(p);
    const old = was == null ? null : makeNote(p, '', was);
    if (old && old.type === 'scene') older.add(book);
    if (!old || toNumber(old.data.chapter) !== toNumber(n.data.chapter) || idOf(old) !== idOf(n)) asked = true;
  }
  if (!asked) return;
  const idNote = (n: NoteRecord, t: boolean): IdNote => ({ path: n.path, type: n.type, chapter: toNumber(n.data.chapter), id: idOf(n), touched: t });
  for (const [book, list] of touched) {
    const mine = new Set(list.map((n) => n.path));
    // Without the device's copy (a save made outside the app's own lists), the book is read from the vault.
    const have = known || (await bookNotes(tree, book, {})).notes;
    const rest = Object.values(have).filter((n) => n.path.startsWith(book + '/') && !mine.has(n.path) && !tree.gone(n.path) && !HOLDS.test(n.path.slice(book.length)));
    const scenes = rest.filter((n) => n.type === 'scene').map((n) => idNote(n, false)).concat(list.filter((n) => n.type === 'scene').map((n) => idNote(n, true)));
    const others = list.filter((n) => n.type !== 'scene').map((n) => idNote(n, true));
    const used = rest.filter((n) => n.type !== 'scene' && carries(n.type)).map(idOf).filter(Boolean);
    const plan = planChapterIds(scenes, others, used, !older.has(book) && !rest.some((n) => n.type === 'scene') && scenes.length > 0);
    for (const [path, id] of plan) {
      const text = await tree.read(path);
      if (text != null) tree.write(path, withChapterId(text, id));
    }
  }
}
