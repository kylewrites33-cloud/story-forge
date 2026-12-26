// The sticky-notes board (Kyle, 2026-12-25: "im wanting sparrow to have some kind of sticky notes section for planning.
// similar to how movie script writers use sticky notes, or perhaps similar to how jk rowling plots"). One note per book,
// `<book>/Sticky Notes.md`, holds every sticky. Its columns are the wall's columns (a chapter, an act, anything Kyle
// names) and the grid's rows; its lanes (a subplot, a character) give a sticky its colour on the wall and its column on
// the grid, the way Rowling's chart puts a subplot in each column. The same stickies, two ways to look at them.
//
// The body, plain Markdown the team can read and add to:
//
//   Lanes: Main plot = yellow · Romance = pink
//
//   ## Act 1
//   - Basil turns the quest down · lane: Main plot
//   - Rue's first visit · lane: Romance · by: Story Specialist
//
// Since the same day a column can be one of the book's chapters: `## Chapter 7: Ding · chapter: CH-007` (Kyle: "it needs
// rowlings chapter thing"). The chart's rows are the book's real chapters, so the heading's words are only a label, the
// ID says which chapter it is, and a chapter with no stickies has no heading at all. The other columns are acts and
// loose ideas. An act (`isAct`) names its chapters: `## Act 2 · chapters: CH-004 CH-005`; which chapter is in which act,
// and the sections both views draw, are worked out in src/lib/sticky-acts.ts. A beat's colour is worked out here too (`beatLane`): its own subplot, else its chapter's.
//
// A sticky is one line. Kyle's have no `by:`; one the team adds names its agent, so he can tell them apart. Its notes
// (Kyle, 2026-12-25: "Is there an unobtrusive way to put in notes on each one") sit under it as quoted lines, so nothing
// he writes in them can be read as another sticky or a heading:
//
//   - Rue's first visit · lane: Romance
//     > She already knows about the quest.
//     >
//     > Maybe the teapot is hers?
import { tidyNotes } from './beats.ts';
import { Frontmatter } from './frontmatter.js';
import type { NoteRecord } from './types.ts';

export const STICKY_TYPE = 'sticky-board';
export const STICKY_FILE = 'Sticky Notes';

/** The colours a lane can take. A sticky with no lane is yellow, the classic sticky, so a new lane is given the others
 * first, in this order after yellow. */
export const STICKY_COLOURS = ['yellow', 'pink', 'blue', 'green', 'orange', 'purple', 'grey'] as const;
const LANE_ORDER: StickyColour[] = ['pink', 'blue', 'green', 'orange', 'purple', 'grey', 'yellow'];
const nextColour = (lanes: Lane[]): StickyColour => {
  const used = new Set(lanes.map((l) => l.colour));
  return LANE_ORDER.find((c) => !used.has(c)) || LANE_ORDER[lanes.length % LANE_ORDER.length];
};
export type StickyColour = typeof STICKY_COLOURS[number];

export interface Lane { name: string; colour: StickyColour }
export interface Sticky {
  text: string; lane: string; by: string;
  /** What is written behind the sticky, lines kept; left out when there is nothing. */
  notes?: string;
}
export interface Column {
  name: string;
  notes: Sticky[];
  /** The chapter this column is (its CH-007, or its number in a book with no IDs yet); left out for a loose column. */
  chapter?: string;
  /** Set by `withChapters` when the book has that chapter now: its number. Never saved. */
  live?: number;
  /** An act's chapters, by the same names as `chapter`; left out until one has been put in it. */
  chapters?: string[];
}
/** A chapter of the book, as the chart needs it. */
export interface BoardChapter {
  key: string; num: number; label: string;
  /** The act its scenes are planned in, when they say. */
  act?: string;
}
export interface Board { lanes: Lane[]; columns: Column[] }
/** Where a sticky is: its column and its place in it. */
export interface Spot { col: number; i: number }

export function stickyPath(bookFolder: string): string {
  return bookFolder + '/' + STICKY_FILE + '.md';
}

export function stickyNoteFor(notes: Record<string, NoteRecord>, bookFolder: string): NoteRecord | null {
  return notes[stickyPath(bookFolder)] || Object.values(notes).find((n) => n.type === STICKY_TYPE && n.path.startsWith(bookFolder + '/')) || null;
}

/** The property block a new board starts with. */
export function stickyHead(): string {
  return Frontmatter.join({ type: STICKY_TYPE, title: STICKY_FILE }, '');
}

const SEP = ' · ';
const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, ' ').replace(/\s+/g, ' ').trim();
const isColour = (c: string): c is StickyColour => (STICKY_COLOURS as readonly string[]).includes(c);

/** The board a note's body holds. Lines it does not know are left out (the board is rewritten whole on a change). */
export function parseBoard(body: string): Board {
  const lanes: Lane[] = [];
  const columns: Column[] = [];
  let col: Column | null = null;
  let last: Sticky | null = null;
  for (const raw of (body || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const qm = /^\s+>(?: (.*))?$/.exec(raw);
    if (qm && last) { last.notes = (last.notes == null ? '' : last.notes + '\n') + (qm[1] || ''); continue; }
    last = null;
    const lm = /^Lanes:\s*(.*)$/i.exec(line);
    if (lm && !col) {
      lm[1].split(/\s+·\s+/).forEach((part) => {
        const m = /^(.*?)\s*=\s*([a-z]+)\s*$/i.exec(part.trim());
        const name = oneLine(m ? m[1] : part);
        if (!name || lanes.some((l) => l.name === name)) return;
        const c = m ? m[2].toLowerCase() : '';
        lanes.push({ name, colour: isColour(c) ? c : nextColour(lanes) });
      });
      continue;
    }
    const hm = /^##\s+(.*)$/.exec(line);
    if (hm) {
      const cm = /^(.*?)\s+·\s+chapter:\s*(\S+)$/i.exec(hm[1].trim());
      const am = cm ? null : /^(.*?)\s+·\s+chapters:\s*(.*)$/i.exec(hm[1].trim());
      col = cm ? { name: cm[1].trim(), notes: [], chapter: cm[2] }
        : am ? { name: am[1].trim(), notes: [], chapters: am[2].split(/[\s,]+/).filter((k) => /^(CH-)?\d+$/i.test(k)) }
        : { name: hm[1].trim(), notes: [] };
      columns.push(col);
      continue;
    }
    const nm = /^[-*]\s+(.*)$/.exec(line);
    if (!nm) continue;
    if (!col) { col = { name: 'Notes', notes: [] }; columns.push(col); }
    const parts = nm[1].split(SEP);
    let lane = '', by = '';
    while (parts.length > 1) {
      const f = /^(lane|by):\s*(.*)$/i.exec(parts[parts.length - 1].trim());
      if (!f) break;
      if (f[1].toLowerCase() === 'lane') lane = f[2].trim(); else by = f[2].trim();
      parts.pop();
    }
    const text = parts.join(SEP).trim();
    if (!text) continue;
    if (lane && !lanes.some((l) => l.name === lane)) lanes.push({ name: lane, colour: nextColour(lanes) });
    last = { text, lane, by };
    col.notes.push(last);
  }
  columns.forEach((c) => c.notes.forEach((n) => {
    if (n.notes == null) return;
    n.notes = tidyNotes(n.notes);
    if (!n.notes) delete n.notes;
  }));
  return { lanes, columns };
}

const ACT_NAME = /^act\b/i;
/** Is this column an act, with chapters under it? One named Act something, or one that lists its chapters. */
export const isAct = (c: Column): boolean => !c.chapter && (c.chapters != null || ACT_NAME.test(c.name));
/** What an act's heading says after its name: its chapters, or "none" when only that says it is an act. */
const actMark = (c: Column): string =>
  (c.chapters && c.chapters.length ? SEP + 'chapters: ' + c.chapters.join(' ') : c.chapters && !ACT_NAME.test(c.name) ? SEP + 'chapters: none' : '');

/** The body for a board. */
export function boardText(b: Board): string {
  const out: string[] = [];
  if (b.lanes.length) out.push('Lanes: ' + b.lanes.map((l) => l.name + ' = ' + l.colour).join(SEP), '');
  b.columns.forEach((c) => {
    if (c.chapter && !c.notes.length) return;
    out.push('## ' + (oneLine(c.name) || 'Untitled') + (c.chapter ? SEP + 'chapter: ' + c.chapter : actMark(c)));
    c.notes.forEach((n) => {
      out.push('- ' + oneLine(n.text) + (n.lane ? SEP + 'lane: ' + n.lane : '') + (n.by ? SEP + 'by: ' + n.by : ''));
      if (n.notes) n.notes.split('\n').forEach((l) => out.push('  >' + (l ? ' ' + l : '')));
    });
    out.push('');
  });
  return '\n' + out.join('\n').replace(/\n+$/, '') + '\n';
}

const copy = (b: Board): Board => ({ lanes: b.lanes.map((l) => ({ ...l })), columns: b.columns.map((c) => ({ ...c, ...(c.chapters ? { chapters: c.chapters.slice() } : {}), notes: c.notes.map((n) => ({ ...n })) })) });

/** The board with a column for every chapter the book has now, in the book's order and under its present name, then the
 * loose columns. A column headed "Chapter 7: ..." from before chapters were tied to the book is that chapter. A column
 * whose chapter the book no longer has stays with the loose ones, so its stickies are never out of sight. */
export function withChapters(b: Board, chapters: BoardChapter[]): Board {
  const out = copy(b);
  out.columns.forEach((c) => { delete c.live; });
  if (!chapters.length) return out;
  // A chapter listed by its number is listed by its ID once it has one.
  out.columns.forEach((c) => { if (c.chapters) c.chapters = c.chapters.map((k) => { const ch = chapters.find((x) => String(x.num) === k); return ch ? ch.key : k; }); });
  const taken = new Set<Column>();
  const rows = chapters.map((ch): Column => {
    const mine = out.columns.filter((c) => {
      if (taken.has(c)) return false;
      if (c.chapter) return c.chapter === ch.key || c.chapter === String(ch.num);
      const m = /^Chapter (\d+)(?::|$)/.exec(c.name);
      return Boolean(m && Number(m[1]) === ch.num);
    });
    mine.forEach((c) => taken.add(c));
    return { name: ch.label, notes: mine.flatMap((c) => c.notes), chapter: ch.key, live: ch.num };
  });
  return { lanes: out.lanes, columns: rows.concat(out.columns.filter((c) => !taken.has(c))) };
}

/** A board's text after the book's chapters get new numbers, for headings still kept by number (a book with no chapter
 * IDs yet). A chapter that is gone leaves its stickies in a loose column. Null when nothing changes. */
export function renumberBoard(body: string, map: (ch: number) => number | null): string | null {
  const b = parseBoard(body);
  let changed = false;
  b.columns.forEach((c) => {
    if (c.chapters) {
      const next = c.chapters.map((k) => (/^\d+$/.test(k) ? map(Number(k)) : k)).filter((k) => k != null).map(String);
      if (next.join() !== c.chapters.join()) { c.chapters = next; changed = true; }
    }
    if (!c.chapter || !/^\d+$/.test(c.chapter)) return;
    const was = Number(c.chapter), to = map(was);
    if (to === was) return;
    changed = true;
    if (to == null) { delete c.chapter; c.name = 'From ' + c.name; } else { c.chapter = String(to); c.name = c.name.replace(/^Chapter \d+/, 'Chapter ' + to); }
  });
  return changed ? boardText(b) : null;
}

/** The subplots a column's stickies have, in the board's order. */
export function lanesIn(b: Board, col: Column | undefined): string[] {
  return b.lanes.map((l) => l.name).filter((n) => Boolean(col && col.notes.some((s) => s.lane === n)));
}

/** The subplot that colours a beat: its own when the board has it, else the first of its chapter's subplots in the
 * board's order (the main plot, when it is listed first and the chapter has it), else none. */
export function beatLane(b: Board, col: Column | undefined, subplot: string | undefined): string {
  if (subplot && b.lanes.some((l) => l.name === subplot)) return subplot;
  return lanesIn(b, col)[0] || '';
}

/** The subplot one press gives a beat: the next of its chapter's subplots, or of all the board's when the chapter has
 * fewer than two. '' when the board has none. */
export function nextBeatLane(b: Board, col: Column | undefined, now: string): string {
  const own = lanesIn(b, col);
  const list = own.length > 1 ? own : b.lanes.map((l) => l.name);
  return list.length ? list[(list.indexOf(now) + 1) % list.length] : '';
}

/** Where a sticky with no chapter goes: the last column of ideas (never an act), or a new one named Ideas. */
export function looseColumn(b: Board): { board: Board; col: number } {
  for (let i = b.columns.length - 1; i >= 0; i--) if (b.columns[i].live == null && !isAct(b.columns[i])) return { board: b, col: i };
  const board = addColumn(b, 'Ideas');
  return { board, col: board.columns.length - 1 };
}

/** A board to start from: one column for each name given (the book's chapters, or three acts). */
export function startBoard(names: string[]): Board {
  return { lanes: [], columns: names.map((name) => ({ name, notes: [] })) };
}

export function addColumn(b: Board, name: string, after = b.columns.length - 1): Board {
  const out = copy(b);
  out.columns.splice(after + 1, 0, { name: oneLine(name) || 'Untitled', notes: [] });
  return out;
}

export function renameColumn(b: Board, col: number, name: string): Board {
  const out = copy(b);
  const c = out.columns[col];
  if (!c || !oneLine(name)) return out;
  // An act given another name is still an act.
  if (isAct(c) && !c.chapters) c.chapters = [];
  c.name = oneLine(name);
  return out;
}

/** A column moved one place left (-1) or right (+1), its stickies with it. Two acts that change places leave the chapters
 * where they are: the book's order does not change. */
export function shiftColumn(b: Board, col: number, by: -1 | 1): Board {
  const to = col + by;
  if (!b.columns[col] || !b.columns[to] || b.columns[col].live != null || b.columns[to].live != null) return b;
  const out = copy(b);
  const x = out.columns[col], y = out.columns[to];
  if (isAct(x) && isAct(y)) [x.chapters, y.chapters] = [y.chapters || [], x.chapters || []];
  const [c] = out.columns.splice(col, 1);
  out.columns.splice(to, 0, c);
  return out;
}

/** A column taken off. Only an empty one: Kyle moves or deletes its stickies first, so none goes by surprise. */
export function removeColumn(b: Board, col: number): Board {
  if (!b.columns[col] || b.columns[col].live != null || b.columns[col].notes.length) return b;
  const out = copy(b);
  out.columns.splice(col, 1);
  return out;
}

export function addLane(b: Board, name: string, colour?: StickyColour): Board {
  const n = oneLine(name);
  if (!n || b.lanes.some((l) => l.name === n)) return b;
  const out = copy(b);
  out.lanes.push({ name: n, colour: colour || nextColour(b.lanes) });
  return out;
}

/** A lane renamed, its colour changed, or both; its stickies follow the new name. */
export function editLane(b: Board, name: string, to: { name?: string; colour?: StickyColour }): Board {
  const lane = b.lanes.find((l) => l.name === name);
  if (!lane) return b;
  const next = to.name != null ? oneLine(to.name) : name;
  if (!next || (next !== name && b.lanes.some((l) => l.name === next))) return b;
  const out = copy(b);
  out.lanes = out.lanes.map((l) => (l.name === name ? { name: next, colour: to.colour || l.colour } : l));
  out.columns.forEach((c) => c.notes.forEach((s) => { if (s.lane === name) s.lane = next; }));
  return out;
}

/** A lane put first: the main plot, which colours a chapter's beats when the chapter has more than one subplot. */
export function firstLane(b: Board, name: string): Board {
  const lane = b.lanes.find((l) => l.name === name);
  if (!lane || b.lanes[0] === lane) return b;
  const out = copy(b);
  out.lanes = [{ ...lane }].concat(out.lanes.filter((l) => l.name !== name));
  return out;
}

/** A lane taken off; its stickies stay where they are, with no lane. */
export function removeLane(b: Board, name: string): Board {
  const out = copy(b);
  out.lanes = out.lanes.filter((l) => l.name !== name);
  out.columns.forEach((c) => c.notes.forEach((s) => { if (s.lane === name) s.lane = ''; }));
  return out;
}

/** A new sticky at the end of a column (in a lane, for the grid). */
export function addSticky(b: Board, col: number, text: string, lane = '', by = '', notes = ''): Board {
  const t = oneLine(text);
  if (!t || !b.columns[col]) return b;
  const out = copy(b);
  const kept = tidyNotes(notes);
  out.columns[col].notes.push({ text: t, lane: out.lanes.some((l) => l.name === lane) ? lane : '', by, ...(kept ? { notes: kept } : {}) });
  return out;
}

/** A sticky's words, lane or notes changed. Kyle's change to its words makes it his: the team's name comes off. */
export function editSticky(b: Board, at: Spot, to: { text?: string; lane?: string; notes?: string }): Board {
  const s = b.columns[at.col] && b.columns[at.col].notes[at.i];
  if (!s) return b;
  const out = copy(b);
  const n = out.columns[at.col].notes[at.i];
  if (to.text != null) {
    const t = oneLine(to.text);
    if (!t) return b;
    if (t !== n.text) n.by = '';
    n.text = t;
  }
  if (to.lane != null) n.lane = out.lanes.some((l) => l.name === to.lane) ? to.lane : '';
  if (to.notes != null) {
    n.notes = tidyNotes(to.notes);
    if (!n.notes) delete n.notes;
  }
  return out;
}

export function removeSticky(b: Board, at: Spot): Board {
  if (!b.columns[at.col] || !b.columns[at.col].notes[at.i]) return b;
  const out = copy(b);
  out.columns[at.col].notes.splice(at.i, 1);
  return out;
}

/** A sticky moved to column `to.col`, before the sticky now at `to.i` there (past the end: last), and into `lane`
 * when given (a drop on the grid). */
export function moveSticky(b: Board, from: Spot, to: Spot, lane?: string): Board {
  const s = b.columns[from.col] && b.columns[from.col].notes[from.i];
  if (!s || !b.columns[to.col]) return b;
  const out = copy(b);
  const [n] = out.columns[from.col].notes.splice(from.i, 1);
  let i = to.i;
  if (from.col === to.col && from.i < to.i) i -= 1;
  const list = out.columns[to.col].notes;
  i = Math.max(0, Math.min(list.length, i));
  if (lane != null) n.lane = out.lanes.some((l) => l.name === lane) ? lane : '';
  list.splice(i, 0, n);
  return out;
}

/** The stickies of one grid square: a column's stickies in one lane ('' for no lane), each with its spot. */
export function cell(b: Board, col: number, lane: string): { note: Sticky; at: Spot }[] {
  const c = b.columns[col];
  if (!c) return [];
  return c.notes.map((note, i) => ({ note, at: { col, i } })).filter((x) => x.note.lane === lane);
}

/** Where a sticky dropped in a grid square goes in its column's list: before `before` (a sticky of that square), or
 * after the square's last sticky, or at the end of the column when the square is empty. */
export function cellSpot(b: Board, col: number, lane: string, before: number | null): Spot {
  if (before != null) return { col, i: before };
  const here = cell(b, col, lane);
  return { col, i: here.length ? here[here.length - 1].at.i + 1 : (b.columns[col] ? b.columns[col].notes.length : 0) };
}

/** The colour a new lane would be given. */
export function newLaneColour(b: Board): StickyColour {
  return nextColour(b.lanes);
}

export function laneColour(b: Board, lane: string): StickyColour {
  const l = b.lanes.find((x) => x.name === lane);
  return l ? l.colour : 'yellow';
}

export function stickyCount(b: Board): number {
  return b.columns.reduce((n, c) => n + c.notes.length, 0);
}
