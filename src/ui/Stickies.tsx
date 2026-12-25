// The sticky-notes board (Kyle, 2026-12-25; src/lib/stickies.ts). The Chart is Rowling's: a row for each of the book's
// real chapters and a column for each subplot, with the stickies that have no chapter yet in a tray above it. The Wall
// is the loose pile, in columns like a screenwriter's corkboard. Press a chapter's name for its beats as stickies
// (StickyBeats.tsx). Press a sticky to change it; drag it by its handle (or, with a mouse, from anywhere on it). Saved
// a moment after each change, and kept on the device until then.
import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { beatsNoteFor, parseBeats, renameSubplot } from '../lib/beats.ts';
import { isUnsaved, loadDrafts, openDraft, putDraft, type Draft } from '../lib/drafts.ts';
import { boardChapters, boardGroups } from '../lib/phone-stickies.ts';
import { PREF, readPref, writePref } from '../lib/prefs.ts';
import {
  addColumn, addLane, addSticky, beatLane, boardText, cell, cellSpot, editLane, editSticky, firstLane, laneColour, looseColumn, moveSticky,
  newLaneColour, parseBoard, removeColumn, removeLane, removeSticky, renameColumn, shiftColumn, STICKY_COLOURS, stickyCount,
  stickyHead, stickyNoteFor, stickyPath, withChapters, type Board, type Spot, type StickyColour
} from '../lib/stickies.ts';
import type { BookEntry, DeviceFile, NoteRecord, Schema, VaultIndex, VaultSource } from '../lib/types.ts';
import { saveDraft } from '../vault/words.ts';
import { Icon } from './Icon.tsx';
import { SeeingHead } from './SeeingParts.tsx';
import { NotesMark, StickyBeats } from './StickyBeats.tsx';
import { ChapterSheet, NewChapters } from './StickyChapters.tsx';
import { useStickyDraft } from './stickyDraft.ts';
import { useStickyDrag } from './stickyDrag.ts';

type View = 'wall' | 'grid';
type Sheet =
  | { kind: 'sticky'; at: Spot | null; col: number; lane: string; text: string; notes: string; sure?: boolean }
  | { kind: 'chapter'; key: string }
  | { kind: 'column'; col: number; name: string }
  | { kind: 'lane'; name: string | null; to: string; colour: StickyColour };
/** Where a sticky being dragged would land. `col` is TRAY for the tray of stickies with no chapter. */
const TRAY = -1;
interface Drop { col: number; lane: string | null; before: number | null }

const COLOUR_NAMES: Record<StickyColour, string> = { yellow: 'Yellow', pink: 'Pink', blue: 'Blue', green: 'Green', orange: 'Orange', purple: 'Purple', grey: 'Grey' };
const NO_LANE = 'No subplot';

/** Beats that carry a renamed subplot take its new name: each chapter's beats note, kept on the device first. */
async function renameInBeats(source: VaultSource, index: VaultIndex, folder: string, from: string, to: string, onSaved: (n: NoteRecord) => void) {
  const kept = loadDrafts(source.key);
  const todo: Draft[] = [];
  Object.values(index.notes).filter((n) => n.type === 'chapter-beats' && n.path.startsWith(folder + '/')).forEach((n) => {
    const d = openDraft(n, kept[n.path], new Date());
    const body = renameSubplot(d.body, from, to);
    if (body == null) return;
    const next = { ...d, body, updatedAt: new Date().toISOString(), pending: true };
    putDraft(source.key, n.path, next);
    todo.push(next);
  });
  if (!navigator.onLine) return;
  for (const d of todo) {
    const r = await saveDraft(source, d, new Date());
    const still = loadDrafts(source.key)[d.path];
    if (still && still.body === d.body) putDraft(source.key, d.path, null);
    onSaved(r.note);
  }
}

export function StickyBoard({ source, schema, index, book, canSave, onSaved, onFiles, onPlanChapters, onRenameChapter, onMoveChapter, onDeleteScenes }: {
  source: VaultSource; schema: Schema; index: VaultIndex; book: BookEntry; canSave: boolean;
  onSaved: (n: NoteRecord) => void; onFiles: (files: DeviceFile[]) => Promise<void>;
  onPlanChapters: (after: number | null, names: string[]) => Promise<string | null>; onRenameChapter: (scenes: NoteRecord[], title: string) => void;
  onMoveChapter: (from: number, to: number) => Promise<string | null>; onDeleteScenes: (paths: string[]) => Promise<string | null>;
}) {
  const note = stickyNoteFor(index.notes, book.folder);
  const fresh = (): Draft => {
    const now = new Date();
    const path = note ? note.path : stickyPath(book.folder);
    const kept = loadDrafts(source.key)[path];
    if (note) return openDraft(note, kept, now);
    return kept && kept.create && isUnsaved(kept) ? kept
      : { path, baseSha: '', baseBody: '', body: '', target: null, startWords: 0, updatedAt: now.toISOString(), pending: false, create: stickyHead() };
  };
  const { d, ref, put, change: write, said, error } = useStickyDraft({ source, canSave, first: fresh, onSaved });
  const [view, setViewState] = useState<View>(() => (readPref(PREF.stickyView) === 'wall' ? 'wall' : 'grid'));
  const setView = (v: View) => { setViewState(v); writePref(PREF.stickyView, v); };
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [lastLane, setLastLane] = useState('');
  const [open, setOpen] = useState('');
  const [problem, setProblem] = useState('');
  // The board changed somewhere else (the team, another device) and nothing waits here: show the new one. Not while a
  // box is open, because its sticky is known by its place; what he typed is merged with the change when it saves.
  useEffect(() => {
    const cur = ref.current;
    if (note && !isUnsaved(cur) && note.sha !== cur.baseSha && !sheet) put(openDraft(note, undefined, new Date()));
  }, [note && note.sha, !sheet]);

  const groups = boardGroups(schema, index, book);
  const chapters = boardChapters(groups);
  const read = () => withChapters(parseBoard(ref.current.body), chapters);
  const board = withChapters(parseBoard(d.body), chapters);
  const change = (b: Board) => write(boardText(b));
  // A chapter made a moment ago is known by its number until its ID comes back from the save. Its stickies' heading takes
  // the ID as soon as there is one, so a chapter put in before it later cannot leave them on the wrong one.
  const last = chapters.length ? chapters[chapters.length - 1].num : 0;
  useEffect(() => {
    if (!canSave) return;
    const behind = parseBoard(ref.current.body).columns.some((c) => /^\d+$/.test(c.chapter || '') && chapters.some((ch) => String(ch.num) === c.chapter && ch.key !== c.chapter));
    if (behind) change(read());
  }, [chapters.map((c) => c.key).join(), d.body]);
  // Where a chapter is being put in the middle of the book: after this number (0: before the first).
  const [inserting, setInserting] = useState<number | null>(null);

  // ---- Moving a sticky by hand.
  const find = (x: number, y: number): Drop | null => {
    const el = document.elementFromPoint(x, y);
    const zone = el && (el as Element).closest('[data-drop-col]') as HTMLElement | null;
    if (!zone) return null;
    const col = Number(zone.dataset.dropCol);
    const lane = zone.dataset.dropLane != null ? zone.dataset.dropLane : null;
    let before: number | null = null;
    if (col !== TRAY) {
      for (const s of Array.from(zone.querySelectorAll<HTMLElement>('.sk-note[data-i]'))) {
        const r = s.getBoundingClientRect();
        if (y < r.top + r.height / 2) { before = Number(s.dataset.i); break; }
      }
    }
    return { col, lane, before };
  };
  const { drag, drop, down } = useStickyDrag<Spot, Drop>(find, (from, to) => {
    const b = read();
    if (to.col === TRAY) {
      if (b.columns[from.col].live == null) return;
      const l = looseColumn(b);
      change(moveSticky(l.board, from, { col: l.col, i: l.board.columns[l.col].notes.length }));
    } else if (to.lane == null) {
      change(moveSticky(b, from, { col: to.col, i: to.before != null ? to.before : (b.columns[to.col] ? b.columns[to.col].notes.length : 0) }));
    } else {
      const lane = to.lane === NO_LANE ? '' : to.lane;
      change(moveSticky(b, from, cellSpot(b, to.col, lane, to.before), lane));
    }
  });

  // ---- The stickies themselves.
  // Drawn by a plain call, not as a component of its own, so a sticky under a finger is never replaced mid-drag.
  const sticky = (at: Spot) => {
    const s = board.columns[at.col].notes[at.i];
    const moving = drag && drag.from.col === at.col && drag.from.i === at.i;
    const lit = drop && drop.before === at.i && drop.col === at.col;
    return (
      <div key={at.col + '-' + at.i} class={'sk-note sk-' + laneColour(board, s.lane) + (moving ? ' moving' : '') + (lit ? ' drop-before' : '')} data-i={at.i}>
        <button type="button" class="sk-open" disabled={!canSave} onPointerDown={canSave ? down(at, s.text, laneColour(board, s.lane), false) : undefined} onContextMenu={(e) => e.preventDefault()}
          onClick={() => setSheet({ kind: 'sticky', at, col: at.col, lane: s.lane, text: s.text, notes: s.notes || '' })}>
          <span class="sk-text">{s.text}</span>
          {s.by && <span class="sk-foot">{s.by}</span>}
          {s.notes && <NotesMark />}
        </button>
        {canSave && <button type="button" class="sk-grip" aria-label="Move this sticky: hold and drag" onPointerDown={down(at, s.text, laneColour(board, s.lane), true)}><Icon name="move" /></button>}
      </div>
    );
  };
  const addHere = (col: number, lane: string) => canSave && (
    <button type="button" class="sk-add" onClick={() => setSheet({ kind: 'sticky', at: null, col, lane, text: '', notes: '' })}>+ Add a sticky</button>
  );
  const colHead = (col: number) => (
    <button type="button" class="sk-col-name" disabled={!canSave} onClick={() => setSheet({ kind: 'column', col, name: board.columns[col].name })}
      title="Rename or move this column">{board.columns[col].name}</button>
  );

  // ---- A chapter's beats, opened from its row.
  const at = open ? chapters.findIndex((c) => c.key === open || String(c.num) === open) : -1;
  if (at >= 0) {
    return <StickyBeats key={open} source={source} group={groups[at]} book={book} board={board} col={board.columns[at]} canSave={canSave}
      beatsNote={beatsNoteFor(index.notes, book.folder, chapters[at].num)} onSaved={onSaved} onFiles={onFiles}
      prev={at > 0 ? () => setOpen(chapters[at - 1].key) : null} next={at < chapters.length - 1 ? () => setOpen(chapters[at + 1].key) : null}
      back={() => {
        const key = open;
        setOpen('');
        setTimeout(() => { const row = document.querySelector('[data-chapter="' + CSS.escape(key) + '"]'); if (row) row.scrollIntoView({ block: 'center' }); }, 0);
      }} />;
  }

  /** A chapter's name on the chart: press it for its beats. The dots are its beats, in order, in their colours. */
  const chapterHead = (col: number) => {
    const n = beatsNoteFor(index.notes, book.folder, chapters[col].num);
    const beats = n ? parseBeats(n.body) : [];
    return (
      <div class="sk-row-in">
      <button type="button" class="sk-col-name sk-chapter" data-chapter={chapters[col].key} onClick={() => setOpen(chapters[col].key)}
        aria-label={board.columns[col].name + ': open its beats'}>
        <span>{board.columns[col].name}</span>
        {beats.length > 0 && <span class="sk-dots" aria-hidden="true">{beats.map((b) => <i class={'sk-' + laneColour(board, beatLane(board, board.columns[col], b.subplot))} />)}</span>}
        <span class="meta">{beats.length ? (beats.length === 1 ? '1 beat' : beats.length + ' beats') : 'No beats yet'} ›</span>
      </button>
      {canSave && <button type="button" class="sk-row-more" aria-label={'Change ' + board.columns[col].name} onClick={() => setSheet({ kind: 'chapter', key: chapters[col].key })}><Icon name="more" /></button>}
      </div>
    );
  };
  const loose = board.columns.map((c, col) => ({ c, col })).filter((x) => x.c.live == null);
  const trayed = loose.reduce((n, x) => n + x.c.notes.length, 0);
  const rows = board.columns.map((c, col) => ({ c, col })).filter((x) => x.c.live != null);
  const addColumnHere = () => change(addColumn(board, loose.length ? 'Column ' + (loose.length + 1) : 'Ideas'));
  // A start for an empty Wall: columns added to the board, whatever else it holds.
  const startWall = (names: string[]) => change(names.reduce((b, n) => addColumn(b, n), read()));
  const addLoose = () => { const l = looseColumn(board); if (l.board !== board) change(l.board); setSheet({ kind: 'sticky', at: null, col: l.col, lane: lastLane, text: '', notes: '' }); };

  const gridLanes = board.lanes.map((l) => l.name);
  const laneless = rows.some((x) => x.c.notes.some((n) => !n.lane));
  if (laneless || !gridLanes.length) gridLanes.push(NO_LANE);

  const insertRow = inserting != null && canSave && (
    <tr class="sk-insert"><td colSpan={gridLanes.length + 1}>
      <NewChapters next={inserting + 1} between add={async (names) => {
        const err = await onPlanChapters(inserting, names);
        if (!err) setInserting(inserting + names.length);
        return err;
      }} done={() => setInserting(null)} />
    </td></tr>
  );

  return (
    <section class={'seeing stickies' + (drag ? ' dragging' : '')}>
      <SeeingHead book={book} title="Sticky notes" heading="Sticky notes" />
      <div class="sk-bar">
        <div class="seg small" role="group" aria-label="Show">
          <button type="button" aria-pressed={view === 'grid'} onClick={() => setView('grid')}>Chart</button>
          <button type="button" aria-pressed={view === 'wall'} onClick={() => setView('wall')}>Wall</button>
        </div>
        <span class="meta">{stickyCount(board)} {stickyCount(board) === 1 ? 'sticky' : 'stickies'}{said ? ' · ' + said : ''}</span>
        {canSave && view === 'grid' && rows.length > 0 && <button type="button" class="sk-chip-add" onClick={() => { const i = document.querySelector<HTMLInputElement>('.sk-new.at-end input'); if (i) i.focus(); }}>+ Chapter</button>}
      </div>
      {(error || problem) && <p class="error">{error || problem}</p>}
      <div class="sk-lanes" aria-label="Subplots">
        <span class="meta">Subplots:</span>
        {board.lanes.map((l) => (
          <button type="button" class={'sk-chip sk-' + l.colour} disabled={!canSave} onClick={() => setSheet({ kind: 'lane', name: l.name, to: l.name, colour: l.colour })}>{l.name}</button>
        ))}
        {canSave && <button type="button" class="sk-chip-add" onClick={() => setSheet({ kind: 'lane', name: null, to: '', colour: newLaneColour(board) })}>+ Subplot</button>}
      </div>
      <p class="meta sk-how">{!canSave ? '' : !rows.length && view === 'grid' ? ''
        : view === 'grid' && !board.lanes.length ? 'Start with your subplots, the main plot first. Each one gets a colour and a column here.'
        : view === 'grid' ? 'Press a chapter for its beats. Press a sticky to change it, or drag it by its corner handle (with a mouse, from anywhere).'
        : 'Ideas with no chapter yet. Press one to put it on a chapter, or drag it there on the Chart.'}</p>

      {view === 'wall' ? (
        <div class="sk-scroll">
          <div class="sk-wall">
            {loose.map(({ c, col }) => (
              <div class={'sk-col' + (drop && drop.col === col && drop.lane == null ? ' drop-here' : '')} data-drop-col={col}>
                <div class="sk-col-head">{colHead(col)}<span class="meta">{c.notes.length || ''}</span></div>
                {c.notes.map((_, i) => sticky({ col, i }))}
                {drop && drop.col === col && drop.lane == null && drop.before == null && <div class="sk-slot" />}
                {addHere(col, lastLane)}
              </div>
            ))}
            {canSave && <button type="button" class="sk-col-add" onClick={addColumnHere}>+ Column</button>}
            {canSave && !loose.length && <button type="button" class="sk-col-add" onClick={() => startWall(['Act 1', 'Act 2', 'Act 3'])}>Start with three acts</button>}
          </div>
        </div>
      ) : (
        <>
          <div class={'sk-tray' + (drop && drop.col === TRAY ? ' drop-here' : '')} data-drop-col={TRAY}>
            <span class="sk-tray-name">No chapter yet</span>
            <div class="sk-tray-notes">
              {loose.flatMap(({ c, col }) => c.notes.map((_, i) => sticky({ col, i })))}
              {canSave && <button type="button" class="sk-add" onClick={addLoose}>{trayed ? '+' : '+ An idea with no chapter'}</button>}
            </div>
          </div>
        {rows.length > 0 && <div class="sk-scroll">
          <table class="sk-grid">
            <thead>
              <tr><th class="sk-corner" />{gridLanes.map((l) => <th class={'sk-lane-head' + (l === NO_LANE ? ' sk-none' : ' sk-' + laneColour(board, l))}>{l}</th>)}</tr>
            </thead>
            <tbody>
              {inserting === 0 && insertRow}
              {rows.map(({ c, col }) => (
                <Fragment key={c.chapter}>
                <tr>
                  <th class={'sk-row-head' + (drop && drop.col === col && drop.lane == null ? ' drop-here' : '')} data-drop-col={col}>{chapterHead(col)}</th>
                  {gridLanes.map((l) => {
                    const lane = l === NO_LANE ? '' : l;
                    const here = cell(board, col, lane);
                    const lit = drop && drop.col === col && drop.lane === l;
                    return (
                      <td class={lit ? 'drop-here' : ''} data-drop-col={col} data-drop-lane={l}>
                        {here.map((x) => sticky(x.at))}
                        {canSave && <button type="button" class="sk-add small" aria-label={'Add a sticky to ' + c.name + ', ' + l}
                          onClick={() => setSheet({ kind: 'sticky', at: null, col, lane, text: '', notes: '' })}>+</button>}
                      </td>
                    );
                  })}
                </tr>
                {inserting != null && inserting === c.live && insertRow}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>}
        {canSave ? <NewChapters next={last + 1} first={!rows.length} add={(names) => onPlanChapters(null, names)} />
          : !rows.length && <p class="hint">This book has no chapters yet. Connect the vault in Settings to add them here.</p>}
        </>
      )}

      {drag && (
        <div class={'sk-note sk-ghost sk-' + drag.colour} style={{ left: drag.x - 70 + 'px', top: drag.y - 30 + 'px' }} aria-hidden="true">
          <span class="sk-text">{drag.text}</span>
        </div>
      )}
      {sheet && sheet.kind === 'chapter' && (() => {
        const i = chapters.findIndex((c) => c.key === sheet.key || String(c.num) === sheet.key);
        return i >= 0 && <ChapterSheet key={sheet.key} group={groups[i]} groups={groups} stickies={board.columns[i].notes.length} close={() => setSheet(null)}
          rename={(t) => onRenameChapter(groups[i].scenes, t)} move={(to) => onMoveChapter(chapters[i].num, to)} remove={() => onDeleteScenes(groups[i].scenes.map((n) => n.path))}
          insert={(after) => { setSheet(null); setInserting(after); }} />;
      })()}
      {sheet && sheet.kind !== 'chapter' && <SheetBox board={board} sheet={sheet} setSheet={setSheet}
        done={(b, lane) => { change(b); if (lane != null) setLastLane(lane); setSheet(null); }}
        renamed={(from, to) => { setProblem(''); renameInBeats(source, index, book.folder, from, to, onSaved).catch((e) => setProblem('The new name is on the board, but some beats still wait to take it: ' + (e as Error).message)); }} />}
    </section>
  );
}

function SheetBox({ board, sheet, setSheet, done, renamed }: {
  board: Board; sheet: Exclude<Sheet, { kind: 'chapter' }>; setSheet: (s: Sheet | null) => void; done: (b: Board, lane?: string) => void;
  renamed: (from: string, to: string) => void;
}) {
  const close = () => setSheet(null);
  // A press outside a sticky's box keeps what was typed in it, so a long note is never lost to a stray finger.
  let outside = close;
  let body;
  if (sheet.kind === 'sticky') {
    const s = sheet;
    const ok = () => {
      if (!s.text.trim()) { close(); return; }
      if (!s.at) { done(addSticky(board, s.col, s.text, s.lane, '', s.notes), s.lane); return; }
      let b = editSticky(board, s.at, { text: s.text, lane: s.lane, notes: s.notes });
      if (s.col !== s.at.col) b = moveSticky(b, s.at, { col: s.col, i: b.columns[s.col].notes.length });
      done(b, s.lane);
    };
    outside = ok;
    const nudge = (by: -1 | 1) => {
      if (!s.at) return;
      const to = s.at.i + by;
      if (to < 0 || to >= board.columns[s.at.col].notes.length) return;
      const b = moveSticky(s.text.trim() ? editSticky(board, s.at, { text: s.text, lane: s.lane, notes: s.notes }) : board, s.at, { col: s.at.col, i: by > 0 ? to + 1 : to });
      done(b);
    };
    body = (
      <>
        <h2>{s.at ? 'Change the sticky' : 'New sticky'}</h2>
        <textarea class={'sk-edit sk-' + laneColour(board, s.lane)} rows={2} value={s.text} autoFocus={!s.at} aria-label="The sticky"
          onInput={(e) => setSheet({ ...s, text: (e.currentTarget as HTMLTextAreaElement).value })} placeholder="What happens, or an idea to place" />
        <p class="sk-label">Notes</p>
        <textarea class="sk-edit sk-notes" rows={5} value={s.notes} aria-label="Notes" placeholder="Anything longer. It stays behind the sticky."
          onInput={(e) => setSheet({ ...s, notes: (e.currentTarget as HTMLTextAreaElement).value })} />
        <p class="sk-label">Subplot</p>
        <div class="sk-pick">
          <button type="button" class="sk-chip sk-none" aria-pressed={!s.lane} onClick={() => setSheet({ ...s, lane: '' })}>None</button>
          {board.lanes.map((l) => <button type="button" class={'sk-chip sk-' + l.colour} aria-pressed={s.lane === l.name} onClick={() => setSheet({ ...s, lane: l.name })}>{l.name}</button>)}
        </div>
        <p class="sk-label">Where</p>
        <select value={String(s.col)} onChange={(e) => setSheet({ ...s, col: Number((e.currentTarget as HTMLSelectElement).value) })}>
          {board.columns.map((c, i) => <option value={String(i)}>{c.live == null ? 'No chapter yet: ' + c.name : c.name}</option>)}
        </select>
        <div class="sk-actions">
          <button type="button" class="primary" onClick={ok}>Done</button>
          <button type="button" onClick={close}>Cancel</button>
          {s.at && <button type="button" onClick={() => nudge(-1)} disabled={s.at.i === 0}>Earlier</button>}
          {s.at && <button type="button" onClick={() => nudge(1)} disabled={s.at.i >= board.columns[s.at.col].notes.length - 1}>Later</button>}
          {s.at && (s.sure
            ? <button type="button" class="danger" onClick={() => done(removeSticky(board, s.at as Spot))}>Yes, delete it</button>
            : <button type="button" onClick={() => setSheet({ ...s, sure: true })}>Delete</button>)}
        </div>
      </>
    );
  } else if (sheet.kind === 'column') {
    const s = sheet;
    const empty = !board.columns[s.col].notes.length;
    body = (
      <>
        <h2>This column</h2>
        <input type="text" value={s.name} autoFocus onInput={(e) => setSheet({ ...s, name: (e.currentTarget as HTMLInputElement).value })} />
        <div class="sk-actions">
          <button type="button" class="primary" onClick={() => done(renameColumn(board, s.col, s.name))}>Done</button>
          <button type="button" onClick={close}>Cancel</button>
          <button type="button" disabled={!board.columns[s.col - 1] || board.columns[s.col - 1].live != null} onClick={() => done(shiftColumn(renameColumn(board, s.col, s.name), s.col, -1))}>Move left</button>
          <button type="button" disabled={s.col >= board.columns.length - 1} onClick={() => done(shiftColumn(renameColumn(board, s.col, s.name), s.col, 1))}>Move right</button>
          <button type="button" onClick={() => done(addColumn(renameColumn(board, s.col, s.name), 'New column', s.col))}>Add a column after</button>
          <button type="button" disabled={!empty} onClick={() => done(removeColumn(board, s.col))}>Take it off</button>
        </div>
        {!empty && <p class="hint">Only an empty column can be taken off. Move or delete its stickies first.</p>}
      </>
    );
  } else {
    const s = sheet;
    const ok = () => {
      if (!s.to.trim()) { close(); return; }
      if (s.name == null) { done(addLane(board, s.to, s.colour)); return; }
      const b = editLane(board, s.name, { name: s.to, colour: s.colour });
      done(b);
      const to = b.lanes[board.lanes.findIndex((l) => l.name === s.name)].name;
      if (to !== s.name) renamed(s.name, to);
    };
    body = (
      <>
        <h2>{s.name == null ? 'New subplot' : 'This subplot'}</h2>
        <input type="text" value={s.to} autoFocus placeholder="Main plot, Romance, Rue…" onInput={(e) => setSheet({ ...s, to: (e.currentTarget as HTMLInputElement).value })} />
        <p class="sk-label">Colour</p>
        <div class="sk-pick">
          {STICKY_COLOURS.map((c) => <button type="button" class={'sk-chip sk-' + c} aria-pressed={s.colour === c} onClick={() => setSheet({ ...s, colour: c })}>{COLOUR_NAMES[c]}</button>)}
        </div>
        <div class="sk-actions">
          <button type="button" class="primary" onClick={ok}>Done</button>
          <button type="button" onClick={close}>Cancel</button>
          {s.name != null && <button type="button" disabled={board.lanes[0].name === s.name} onClick={() => done(firstLane(board, s.name as string))}>Put it first</button>}
          {s.name != null && <button type="button" onClick={() => done(removeLane(board, s.name as string))}>Take it off</button>}
        </div>
        {s.name != null && <p class="hint">Taking a subplot off keeps its stickies; they just lose its colour. The first subplot is the main one: it colours the beats of a chapter that has it and others.</p>}
      </>
    );
  }
  return (
    <>
      <button type="button" class="sk-backdrop" aria-label="Close" onClick={outside} />
      <div class="sk-sheet" role="dialog" aria-modal="true">{body}</div>
    </>
  );
}

