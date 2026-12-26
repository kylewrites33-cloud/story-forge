// The sticky-notes board on the phone (2026-12-25; Kyle: "Also can something like this fit in sparrow pocket?"). A
// table of chapters by subplots is too wide for a phone, and his is black and white, so Pocket shows the same board as
// a list of chapters, each sticky with its subplot's name. It records two choices, a sticky added and a sticky changed
// (its words, notes, subplot or chapter), and Sparrow on the iPad puts them into the board.
//
// Shared by both ends and by neither alone, like src/lib/phone-beats.ts (the wall, tests/pocket-wall.test.ts): the phone
// shows the board with its own choices in, and the iPad puts the same choices in, each with this one step. It saves
// nothing.
//
// A sticky has no ID in the file, so a choice carries the sticky as the phone showed it (`was`) and as he left it
// (`now`), each as its line and its notes under it. Where it is and where it goes are chapter IDs, or "none".
import { chapterGroups, chapterHeading, type ChapterGroup } from './board.ts';
import { tidyNotes } from './beats.ts';
import { idOf } from './chapterids.ts';
import { merge3 } from './live.ts';
import { FROM_PHONE } from './phone-beats.ts';
import type { PhoneChoice } from './phone-choices.ts';
import { propText } from './props.ts';
import {
  addSticky, boardText, editSticky, looseColumn, moveSticky, parseBoard, withChapters, type Board, type BoardChapter, type Spot, type Sticky
} from './stickies.ts';
import type { BookEntry, Schema, VaultIndex } from './types.ts';

/** The place of a sticky with no chapter yet. */
export const LOOSE = 'none';

/** The book's chapters in order, as the chart has its rows. */
export function boardGroups(schema: Schema | null, index: VaultIndex, book: BookEntry): ChapterGroup[] {
  const scenes = (book.scenes || []).map((p) => index.notes[p]).filter((n) => n && n.data.kind !== 'test');
  return chapterGroups(schema || ({ boards: {} } as unknown as Schema), scenes).filter((g) => g.num != null);
}
const actOf = (g: ChapterGroup): { act?: string } => { const act = g.scenes.map((n) => propText(n, 'act')).find(Boolean); return act ? { act } : {}; };
export const boardChapters = (groups: ChapterGroup[]): BoardChapter[] =>
  groups.map((g) => ({ key: g.scenes.map(idOf).find(Boolean) || String(g.num), num: g.num as number, label: chapterHeading(g), ...actOf(g) }));

/** A sticky as a choice carries it: its words and subplot on the first line, its notes under it. */
export function stickyWords(s: Pick<Sticky, 'text' | 'lane' | 'notes'>): string {
  const body = boardText({ lanes: [], columns: [{ name: 'x', notes: [{ text: s.text, lane: s.lane, by: '', notes: tidyNotes(s.notes || '') || undefined }] }] });
  return body.split('\n').slice(2, -1).map((l) => l.replace(/^(- |  > ?)/, '')).join('\n');
}
export function readStickyWords(words: string): Sticky | null {
  const [first, ...rest] = words.split('\n');
  const c = parseBoard(['## x', '- ' + first].concat(rest.map((l) => '  > ' + l)).join('\n')).columns[0];
  return (c && c.notes[0]) || null;
}

const colOf = (b: Board, key: string): number => (key === LOOSE ? -1 : b.columns.findIndex((c) => c.live != null && (c.chapter === key || String(c.live) === key)));

/** The stickies of a chapter, or the ones with no chapter yet. */
export function stickiesAt(b: Board, key: string): Sticky[] {
  if (key === LOOSE) return b.columns.filter((c) => c.live == null).flatMap((c) => c.notes);
  const col = colOf(b, key);
  return col < 0 ? [] : b.columns[col].notes;
}

/** Where a choice says its sticky is. */
const fromOf = (c: PhoneChoice) => c.chapterId || (c.chapter ? String(c.chapter) : LOOSE);

/** The chapter fields of a choice whose sticky is at `key`. */
export const placeOf = (key: string): { chapter: number; chapterId: string } =>
  (key === LOOSE || !key ? { chapter: 0, chapterId: '' } : /^\d+$/.test(key) ? { chapter: Number(key), chapterId: '' } : { chapter: 0, chapterId: key });

/** Put one of the phone's sticky choices into the board (one that has the book's chapters, `withChapters`). Pure. */
export function stickyStep(b: Board, c: PhoneChoice): { board: Board; result: string } {
  const now = readStickyWords(c.now);
  const to = c.place || fromOf(c);
  const mine = now ? stickyWords(now) : '';
  const same = { board: b, result: 'applied (it was already so)' };
  if (!now) return { board: b, result: 'skipped. The sticky has no words.' };
  const goneChapter = to !== LOOSE && colOf(b, to) < 0;
  const said = (result: string) => result + (goneChapter ? '. Its chapter is not in the book any more, so it is with the ones that have no chapter yet' : '');
  const dest = (x: Board) => { const col = colOf(x, to); return col >= 0 ? { board: x, col } : looseColumn(x); };
  const has = stickiesAt(b, goneChapter ? LOOSE : to).some((s) => stickyWords(s) === mine);
  const add = (result: string) => { const d = dest(b); return { board: addSticky(d.board, d.col, now.text, now.lane, '', now.notes), result: said(result) }; };
  if (c.kind === 'sticky-add') return has ? same : add('applied');

  const was = readStickyWords(c.was);
  if (!was) return { board: b, result: 'skipped. Sparrow cannot read this choice.' };
  const from = fromOf(c);
  const spots: Spot[] = b.columns.flatMap((col, i) => col.notes.map((_, k) => ({ col: i, i: k })));
  const at = (s: Spot) => b.columns[s.col].notes[s.i];
  const inFrom = (s: Spot) => (from === LOOSE ? b.columns[s.col].live == null : s.col === colOf(b, from));
  const named = spots.filter((s) => at(s).text === was.text);
  const spot = named.find((s) => inFrom(s) && stickyWords(at(s)) === stickyWords(was)) || named.find(inFrom) || (named.length === 1 ? named[0] : null);
  if (!spot) {
    if (has) return same;
    // Its words changed here, or it was deleted: what he typed on the phone is never dropped.
    if (now.text !== was.text || (now.notes || '') !== (was.notes || '')) return add('applied, both kept. The sticky is not as your phone saw it any more, so your phone\'s is there as its own');
    return { board: b, result: 'skipped. The sticky “' + was.text + '” is not on the board as your phone saw it any more.' };
  }
  const cur = at(spot);
  const edit: { text?: string; lane?: string; notes?: string } = {};
  let result = 'applied';
  if (now.text !== was.text) edit.text = now.text;
  if (now.lane !== was.lane && (!now.lane || b.lanes.some((l) => l.name === now.lane))) edit.lane = now.lane;
  const theirs = cur.notes || '', before = was.notes || '', after = now.notes || '';
  if (after !== before && after !== theirs && !theirs.endsWith(FROM_PHONE + '\n' + after)) {
    const m = theirs === before ? { text: after, clash: false } : merge3(before, after, theirs);
    edit.notes = m.clash ? theirs + '\n\n' + FROM_PHONE + '\n' + after : m.text;
    if (m.clash) result = 'applied, both kept. The sticky\'s notes were changed on the same lines here too, so your phone\'s are under them, after “' + FROM_PHONE + '”';
  }
  let out = Object.keys(edit).length ? editSticky(b, spot, edit) : b;
  const there = to === LOOSE || goneChapter ? b.columns[spot.col].live == null : spot.col === colOf(b, to);
  if (to !== from && !there) { const d = dest(out); out = moveSticky(d.board, spot, { col: d.col, i: d.board.columns[d.col].notes.length }); }
  return boardText(out) === boardText(b) ? same : { board: out, result: said(result) };
}

/** The board as it will be once the iPad has put the phone's choices in. */
export function replayBoard(body: string, chapters: BoardChapter[], choices: PhoneChoice[]): Board {
  return choices.filter((c) => c.kind === 'sticky-add' || c.kind === 'sticky-change').reduce((b, c) => stickyStep(b, c).board, withChapters(parseBoard(body), chapters));
}
