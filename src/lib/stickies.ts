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
// A sticky is one line. Kyle's have no `by:`; one the team adds names its agent, so he can tell them apart.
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
export interface Sticky { text: string; lane: string; by: string }
export interface Column { name: string; notes: Sticky[] }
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
  for (const raw of (body || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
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
    if (hm) { col = { name: hm[1].trim(), notes: [] }; columns.push(col); continue; }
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
    col.notes.push({ text, lane, by });
  }
  return { lanes, columns };
}

/** The body for a board. */
export function boardText(b: Board): string {
  const out: string[] = [];
  if (b.lanes.length) out.push('Lanes: ' + b.lanes.map((l) => l.name + ' = ' + l.colour).join(SEP), '');
  b.columns.forEach((c) => {
    out.push('## ' + (oneLine(c.name) || 'Untitled'));
    c.notes.forEach((n) => out.push('- ' + oneLine(n.text) + (n.lane ? SEP + 'lane: ' + n.lane : '') + (n.by ? SEP + 'by: ' + n.by : '')));
    out.push('');
  });
  return '\n' + out.join('\n').replace(/\n+$/, '') + '\n';
}

const copy = (b: Board): Board => ({ lanes: b.lanes.map((l) => ({ ...l })), columns: b.columns.map((c) => ({ name: c.name, notes: c.notes.map((n) => ({ ...n })) })) });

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
  if (out.columns[col] && oneLine(name)) out.columns[col].name = oneLine(name);
  return out;
}

/** A column moved one place left (-1) or right (+1), its stickies with it. */
export function shiftColumn(b: Board, col: number, by: -1 | 1): Board {
  const to = col + by;
  if (!b.columns[col] || to < 0 || to >= b.columns.length) return b;
  const out = copy(b);
  const [c] = out.columns.splice(col, 1);
  out.columns.splice(to, 0, c);
  return out;
}

/** A column taken off. Only an empty one: Kyle moves or deletes its stickies first, so none goes by surprise. */
export function removeColumn(b: Board, col: number): Board {
  if (!b.columns[col] || b.columns[col].notes.length) return b;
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

/** A lane taken off; its stickies stay where they are, with no lane. */
export function removeLane(b: Board, name: string): Board {
  const out = copy(b);
  out.lanes = out.lanes.filter((l) => l.name !== name);
  out.columns.forEach((c) => c.notes.forEach((s) => { if (s.lane === name) s.lane = ''; }));
  return out;
}

/** A new sticky at the end of a column (in a lane, for the grid). */
export function addSticky(b: Board, col: number, text: string, lane = '', by = ''): Board {
  const t = oneLine(text);
  if (!t || !b.columns[col]) return b;
  const out = copy(b);
  out.columns[col].notes.push({ text: t, lane: out.lanes.some((l) => l.name === lane) ? lane : '', by });
  return out;
}

/** A sticky's words or lane changed. Kyle's change makes it his: the team's name comes off. */
export function editSticky(b: Board, at: Spot, to: { text?: string; lane?: string }): Board {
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
