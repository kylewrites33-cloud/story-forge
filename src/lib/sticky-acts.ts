// Acts on the sticky-notes board (Kyle, 2026-12-26: "is it correct that one mode doesnt show the contents of the other?
// and where is acts in the first?"). The Chart and the Wall draw the same sections (`boardSections`): an act with its
// chapters under it, or a column of loose ideas. The Chart puts them one under another, the Wall side by side, so what is
// in one is always in the other.
//
// The acts run in the book's order. Which chapter is in which act is read from the acts' headings; a chapter none of them
// names is in the act of the chapter before it, so a new chapter needs no writing here. On a board where no act names any
// chapter, the acts its scenes are planned in decide, and with none of those either they are all in the first act.
import { addColumn, isAct, type Board, type BoardChapter } from './stickies.ts';

/** A part of the board: an act or a column of ideas (`col`), and its chapters (their columns). `col` is null for the
 * chapters of a board with no acts. `act` is which act it is, counted from 0. */
export interface Section { col: number | null; act: number | null; rows: number[] }

const actCols = (b: Board): number[] => b.columns.map((c, i) => (isAct(c) ? i : -1)).filter((i) => i >= 0);

/** The places of the longest run of `list` that never steps back; the nulls are left out. */
function inOrder(list: (number | null)[]): Set<number> {
  const best: number[][] = [];
  let top: number[] = [];
  list.forEach((v, i) => {
    if (v == null) return;
    let run: number[] = [];
    for (let j = 0; j < i; j++) if (list[j] != null && (list[j] as number) <= v && best[j].length > run.length) run = best[j];
    best[i] = run.concat(i);
    if (best[i].length > top.length) top = best[i];
  });
  return new Set(top);
}

/** The act of each chapter, by its place among the board's acts. `b` has the book's chapters (`withChapters`). */
export function chapterActs(b: Board, chapters: BoardChapter[]): number[] {
  const acts = actCols(b).map((i) => b.columns[i]);
  if (!acts.length) return [];
  const named = (ch: BoardChapter): number => acts.findIndex((a) => (a.chapters || []).includes(ch.key));
  const planned = (ch: BoardChapter): number => (ch.act ? acts.findIndex((a) => a.name.toLowerCase().replace(/^act\s+/, '').split(/[\s:.,]/)[0] === (ch.act as string).toLowerCase().replace(/^act\s+/, '')) : -1);
  const any = chapters.some((ch) => named(ch) >= 0);
  const said = chapters.map((ch) => { const a = any ? named(ch) : planned(ch); return a >= 0 ? a : null; });
  // A chapter moved into the middle of another act is in that act now, whatever its old heading says.
  const keep = inOrder(said);
  const out: number[] = [];
  chapters.forEach((_, i) => {
    if (keep.has(i)) { out.push(said[i] as number); return; }
    const next = said.findIndex((v, j) => j > i && keep.has(j));
    out.push(i > 0 ? out[i - 1] : next >= 0 ? said[next] as number : 0);
  });
  return out;
}

/** Everything on the board, in order, for both views. */
export function boardSections(b: Board, chapters: BoardChapter[]): Section[] {
  const of = chapterActs(b, chapters);
  const out: Section[] = [];
  if (!of.length && chapters.length) out.push({ col: null, act: null, rows: chapters.map((_, i) => i) });
  // What a deleted chapter left behind goes last, so it does not push the acts down.
  const left: Section[] = [];
  let act = -1;
  b.columns.forEach((c, col) => {
    if (c.live != null) return;
    if (!isAct(c)) { (c.chapter ? left : out).push({ col, act: null, rows: [] }); return; }
    act += 1;
    out.push({ col, act, rows: of.flatMap((a, i) => (a === act ? [i] : [])) });
  });
  return out.concat(left);
}

/** A chapter put in an act. The acts keep the book's order, so a chapter put in a later act takes the ones after it
 * along, and one put in an earlier act the ones before it. */
export function setAct(b: Board, chapters: BoardChapter[], num: number, act: number): Board {
  const at = chapters.findIndex((c) => c.num === num);
  const cols = actCols(b);
  if (at < 0 || cols[act] == null) return b;
  const next = chapterActs(b, chapters).map((a, i) => (i === at ? act : i < at ? Math.min(a, act) : Math.max(a, act)));
  return { lanes: b.lanes, columns: b.columns.map((c, col) => {
    const mine = cols.indexOf(col);
    return mine < 0 ? c : { ...c, chapters: chapters.filter((_, i) => next[i] === mine).map((ch) => ch.key) };
  }) };
}

/** One more act after the last, or the first three on a board with none; before the ideas, whose place is at the end. */
export function addActs(b: Board): Board {
  const cols = actCols(b);
  if (cols.length) return addColumn(b, 'Act ' + (cols.length + 1), cols[cols.length - 1]);
  const after = b.columns.filter((c) => c.live != null).length - 1;
  return ['Act 1', 'Act 2', 'Act 3'].reduce((x, name, i) => addColumn(x, name, after + i), b);
}
