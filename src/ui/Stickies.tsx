// The sticky-notes board (Kyle, 2026-12-25; src/lib/stickies.ts). One set of stickies, two views of it, and both always
// show all of it (Kyle, 2026-12-26: "is it correct that one mode doesnt show the contents of the other?"): acts with
// their chapters, then loose ideas (`boardSections`). The Chart is Rowling's: acts one under another, a row for each of
// the book's real chapters, a column for each subplot. The Wall puts the acts side by side, like a screenwriter's
// corkboard. A chapter is a thin strip with its number: press it for its beats as stickies (StickyBeats.tsx), where its
// name, act and place are too. Press a sticky to change it; drag it by its handle (or, with a mouse, from anywhere on
// it). Saved a moment after each change, and kept on the device until then.
import { Fragment, type ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { beatsNoteFor, parseBeats, renameSubplot } from '../lib/beats.ts';
import { isUnsaved, loadDrafts, openDraft, putDraft, type Draft } from '../lib/drafts.ts';
import { boardChapters, boardGroups } from '../lib/phone-stickies.ts';
import { PREF, readPref, writePref } from '../lib/prefs.ts';
import {
  addColumn, addLane, addSticky, beatLane, boardText, cell, cellSpot, editLane, editSticky, firstLane, isAct, laneColour, looseColumn, moveSticky,
  newLaneColour, parseBoard, removeColumn, removeLane, removeSticky, renameColumn, shiftColumn, STICKY_COLOURS, stickyCount,
  stickyHead, stickyNoteFor, stickyPath, withChapters, type Board, type Column, type Spot, type StickyColour
} from '../lib/stickies.ts';
import { addActs, boardSections, chapterActs, setAct, type Section } from '../lib/sticky-acts.ts';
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
/** Where a sticky being dragged would land. */
interface Drop { col: number; lane: string | null; before: number | null }

const COLOUR_NAMES: Record<StickyColour, string> = { yellow: 'Yellow', pink: 'Pink', blue: 'Blue', green: 'Green', orange: 'Orange', purple: 'Purple', grey: 'Grey' };
const NO_LANE = 'No subplot';
/** A column's name as the page shows it: one whose chapter has left the book says so. */
const shownName = (c: Column) => (c.chapter && c.live == null && !/^From /.test(c.name) ? 'From ' + c.name : c.name);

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
    const late = (k: string) => /^\d+$/.test(k) && chapters.some((ch) => String(ch.num) === k && ch.key !== k);
    const behind = parseBoard(ref.current.body).columns.some((c) => late(c.chapter || '') || (c.chapters || []).some(late));
    if (behind) change(read());
  }, [chapters.map((c) => c.key).join(), d.body]);
  // Where a chapter is being put in the middle of the book: after this number (0: before the first), and in which
  // act. `end`: it was asked for at the end of that act, not beside a chapter.
  const [inserting, setInserting] = useState<{ after: number; act: number | null; end: boolean } | null>(null);
  // A chapter to put in an act once the book shows it where it now is.
  const [toAct, setToAct] = useState<{ num: number; act: number; count: number } | null>(null);
  useEffect(() => {
    if (!toAct || chapters.length < toAct.count) return;
    setToAct(null);
    change(setAct(read(), chapters, toAct.num, toAct.act));
  }, [toAct, chapters.map((c) => c.key + ':' + c.num).join()]);

  // ---- Moving a sticky by hand.
  const find = (x: number, y: number): Drop | null => {
    const el = document.elementFromPoint(x, y);
    const zone = el && (el as Element).closest('[data-drop-col]') as HTMLElement | null;
    if (!zone) return null;
    const col = Number(zone.dataset.dropCol);
    const lane = zone.dataset.dropLane != null ? zone.dataset.dropLane : null;
    // Stickies one under another are split by their middle; ones side by side by theirs, a line at a time.
    const flow = zone.dataset.flow != null;
    let before: number | null = null;
    for (const s of Array.from(zone.querySelectorAll<HTMLElement>('.sk-note[data-i]'))) {
      const r = s.getBoundingClientRect();
      if (flow ? y < r.top || (y <= r.bottom && x < r.left + r.width / 2) : y < r.top + r.height / 2) { before = Number(s.dataset.i); break; }
    }
    return { col, lane, before };
  };
  const { drag, drop, down } = useStickyDrag<Spot, Drop>(find, (from, to) => {
    const b = read();
    if (to.lane == null) {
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
  const colHead = (col: number) => (
    <button type="button" class="sk-col-name" disabled={!canSave} onClick={() => setSheet({ kind: 'column', col, name: board.columns[col].name })}
      title={isAct(board.columns[col]) ? 'Rename or move this act' : 'Rename or move this column'}>{shownName(board.columns[col])}</button>
  );
  /** One place stickies go: its stickies and a small plus beside them, which takes no line of its own. */
  const plus = (col: number, lane: string, where: string) => canSave && (
    <button type="button" class="sk-plus" aria-label={'Add a sticky to ' + where} onClick={() => setSheet({ kind: 'sticky', at: null, col, lane, text: '', notes: '' })}>+</button>
  );
  const place = (spots: Spot[], col: number, lane: string, where: string, top?: ComponentChildren) => (
    <div class={'sk-place' + (spots.length || top ? '' : ' bare')}>
      {(spots.length > 0 || top) && <div class="sk-stack">{top}{spots.map(sticky)}</div>}
      {plus(col, lane, where)}
    </div>
  );
  const allOf = (col: number): Spot[] => board.columns[col].notes.map((_, i) => ({ col, i }));

  // ---- A chapter's beats, opened from its row.
  const at = open ? chapters.findIndex((c) => c.key === open || String(c.num) === open) : -1;
  const acts = board.columns.filter(isAct);
  const actOf = chapterActs(board, chapters);
  const chapterBox = sheet && sheet.kind === 'chapter' && (() => {
    const i = chapters.findIndex((c) => c.key === sheet.key || String(c.num) === sheet.key);
    if (i < 0) return null;
    const num = chapters[i].num;
    return <ChapterSheet key={sheet.key} group={groups[i]} groups={groups} stickies={board.columns[i].notes.length} acts={acts.map((a) => a.name)} act={actOf[i]}
      close={() => setSheet(null)} rename={(t) => onRenameChapter(groups[i].scenes, t)}
      // The beats page belongs to the chapter's old place, so a move goes back to the board.
      move={async (to) => { const err = await onMoveChapter(num, to); if (!err) setOpen(''); return err; }} toAct={(n, act) => setToAct({ num: n, act, count: chapters.length })}
      remove={() => onDeleteScenes(groups[i].scenes.map((n) => n.path))}
      insert={(after) => { setSheet(null); setOpen(''); setView('grid'); setInserting({ after, act: acts.length ? actOf[i] : null, end: false }); }} />;
  })();
  if (at >= 0) {
    return <><StickyBeats key={open} source={source} group={groups[at]} book={book} board={board} col={board.columns[at]} canSave={canSave}
      beatsNote={beatsNoteFor(index.notes, book.folder, chapters[at].num)} onSaved={onSaved} onFiles={onFiles}
      prev={at > 0 ? () => setOpen(chapters[at - 1].key) : null} next={at < chapters.length - 1 ? () => setOpen(chapters[at + 1].key) : null}
      back={() => {
        const key = open;
        setOpen('');
        setTimeout(() => { const row = document.querySelector('[data-chapter="' + CSS.escape(key) + '"]'); if (row) row.scrollIntoView({ block: 'center' }); }, 0);
      }} more={() => setSheet({ kind: 'chapter', key: chapters[at].key })} />{chapterBox}</>;
  }

  /** A chapter's strip: its number, and its beats as dots in their colours. Press it for the beats and the chapter's box. */
  const strip = (col: number) => {
    const n = beatsNoteFor(index.notes, book.folder, chapters[col].num);
    const beats = n ? parseBeats(n.body) : [];
    return (
      <button type="button" class="sk-chapter" data-chapter={chapters[col].key} onClick={() => setOpen(chapters[col].key)} title={board.columns[col].name}
        aria-label={board.columns[col].name + (beats.length ? ', ' + (beats.length === 1 ? '1 beat' : beats.length + ' beats') : '') + ': open it'}>
        <b>{chapters[col].num}</b>
        {beats.length > 0 && <span class="sk-dots" aria-hidden="true">{beats.map((b) => <i class={'sk-' + laneColour(board, beatLane(board, board.columns[col], b.subplot))} />)}</span>}
      </button>
    );
  };
  const title = (col: number) => (groups[col].title ? <span class="sk-title">{groups[col].title}</span> : null);
  const sections = boardSections(board, chapters);
  const rows = chapters.map((_, col) => ({ c: board.columns[col], col }));
  const addIdea = () => { const l = looseColumn(board); if (l.board !== board) change(l.board); setSheet({ kind: 'sticky', at: null, col: l.col, lane: lastLane, text: '', notes: '' }); };

  const gridLanes = board.lanes.map((l) => l.name);
  const laneless = rows.some((x) => x.c.notes.some((n) => !n.lane));
  if (laneless || !gridLanes.length) gridLanes.push(NO_LANE);
  // One column of stickies needs no heading, and its stickies run across the page.
  const flat = gridLanes.length === 1;

  // The line for the next chapter is at the end of the act the book has got to; a book with no chapters starts in its first act.
  const lineAt = sections.reduce((n, s, i) => (s.rows.length ? i : n), sections.findIndex((s) => s.act != null));
  const nextLine = canSave && <NewChapters next={last + 1} first={!rows.length && lineAt < 0} add={(names) => onPlanChapters(null, names)} />;
  const lineRow = (line: ComponentChildren) => <tr class="sk-insert"><td colSpan={gridLanes.length + 1}>{line}</td></tr>;
  const insertRow = inserting != null && canSave && lineRow(
    <NewChapters key={inserting.act + ':' + inserting.end} next={inserting.after + 1} between shifts={inserting.after < last} add={async (names) => {
      const { after, act, end } = inserting;
      const err = await onPlanChapters(after >= last ? null : after, names);
      if (err) return err;
      if (act != null) setToAct({ num: after + 1, act, count: chapters.length + names.length });
      setInserting({ after: after + names.length, act, end });
      return null;
    }} done={() => setInserting(null)} />
  );
  /** Add a chapter at the end of an act: after the last chapter of it, or of the acts before it. */
  const addToAct = (act: number) => setInserting({ after: actOf.reduce((n, a, i) => (a <= act ? chapters[i].num : n), 0), act, end: true });

  /** An act's own line on the Chart (or a column of ideas'): its name, the stickies on it that have no chapter, and a way
   * to add a chapter to it. */
  const band = (s: Section, i: number) => s.col != null && (
    <tr class="sk-band" key={'b' + s.col}>
      <td colSpan={gridLanes.length + 1} class={drop && drop.col === s.col ? 'drop-here' : ''} data-drop-col={s.col} data-flow="">
        <div class="sk-band-in">
          {colHead(s.col)}
          {place(allOf(s.col), s.col, '', shownName(board.columns[s.col]))}
          {canSave && s.act != null && i !== lineAt && <button type="button" class="sk-chip-add" onClick={() => addToAct(s.act as number)}>+ Chapter</button>}
        </div>
      </td>
    </tr>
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
        {board.lanes.map((l) => (
          <button type="button" class={'sk-chip sk-' + l.colour} disabled={!canSave} title="Change this subplot" onClick={() => setSheet({ kind: 'lane', name: l.name, to: l.name, colour: l.colour })}>{l.name}</button>
        ))}
        {canSave && <button type="button" class="sk-chip-add" onClick={() => setSheet({ kind: 'lane', name: null, to: '', colour: newLaneColour(board) })}>+ Subplot</button>}
        {canSave && <button type="button" class="sk-chip-add" onClick={() => change(addActs(board))}>{acts.length ? '+ Act' : '+ Acts'}</button>}
        {canSave && view === 'grid' && rows.length > 0 && <button type="button" class="sk-chip-add" onClick={() => { const i = document.querySelector<HTMLInputElement>('.sk-new.at-end input'); if (i) i.focus(); }}>+ Chapter</button>}
        {canSave && <button type="button" class="sk-chip-add" onClick={addIdea}>+ Idea</button>}
      </div>
      {(error || problem) && <p class="error">{error || problem}</p>}

      {view === 'wall' ? (
        <div class="sk-scroll">
          <div class="sk-wall">
            {sections.map((s) => (
              <div class="sk-col" key={s.col == null ? 'all' : 'c' + s.col}>
                {s.col != null && (
                  <div class={'sk-col-own' + (drop && drop.col === s.col ? ' drop-here' : '')} data-drop-col={s.col}>
                    {colHead(s.col)}
                    {plus(s.col, lastLane, shownName(board.columns[s.col]))}
                    {board.columns[s.col].notes.length > 0 && <div class="sk-stack">{allOf(s.col).map(sticky)}</div>}
                  </div>
                )}
                {s.rows.map((col) => (
                  <div class={'sk-wall-row' + (drop && drop.col === col ? ' drop-here' : '')} data-drop-col={col} key={chapters[col].key}>
                    {strip(col)}
                    {place(allOf(col), col, lastLane, board.columns[col].name, title(col))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
        {sections.length > 0 && <div class="sk-scroll">
          <table class={'sk-grid' + (flat ? ' flat' : '')}>
            {!flat && <thead>
              <tr><th class="sk-corner" />{gridLanes.map((l) => <th class={'sk-lane-head' + (l === NO_LANE ? ' sk-none' : ' sk-' + laneColour(board, l))}>{l}</th>)}</tr>
            </thead>}
            <tbody>
              {inserting && !inserting.end && inserting.after === 0 && insertRow}
              {sections.map((s, i) => (
                <Fragment key={s.col == null ? 'all' : 'c' + s.col}>
                  {band(s, i)}
                  {s.rows.map((col) => (
                    <Fragment key={chapters[col].key}>
                      <tr>
                        <th class={'sk-row-head' + (drop && drop.col === col && drop.lane == null ? ' drop-here' : '')} data-drop-col={col}>{strip(col)}</th>
                        {gridLanes.map((l, n) => {
                          const lane = l === NO_LANE ? '' : l;
                          return (
                            <td class={drop && drop.col === col && drop.lane === l ? 'drop-here' : ''} data-drop-col={col} data-drop-lane={l} {...(flat ? { 'data-flow': '' } : {})}>
                              {place(cell(board, col, lane).map((x) => x.at), col, lane, board.columns[col].name + (flat ? '' : ', ' + l), n === 0 ? title(col) : null)}
                            </td>
                          );
                        })}
                      </tr>
                      {inserting && !inserting.end && inserting.after === chapters[col].num && insertRow}
                    </Fragment>
                  ))}
                  {inserting && inserting.end && inserting.act === s.act && insertRow}
                  {i === lineAt && nextLine && !inserting && lineRow(nextLine)}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>}
        {lineAt < 0 && (nextLine || <p class="hint">This book has no chapters yet. Connect the vault in Settings to add them here.</p>)}
        </>
      )}

      {drag && (
        <div class={'sk-note sk-ghost sk-' + drag.colour} style={{ left: drag.x - 70 + 'px', top: drag.y - 30 + 'px' }} aria-hidden="true">
          <span class="sk-text">{drag.text}</span>
        </div>
      )}
      {chapterBox}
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
          {board.columns.map((c, i) => <option value={String(i)}>{c.live == null ? shownName(c) + ' (no chapter yet)' : c.name}</option>)}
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
    const act = isAct(board.columns[s.col]);
    body = (
      <>
        <h2>{act ? 'This act' : 'This column'}</h2>
        <input type="text" value={s.name} autoFocus onInput={(e) => setSheet({ ...s, name: (e.currentTarget as HTMLInputElement).value })} />
        <div class="sk-actions">
          <button type="button" class="primary" onClick={() => done(renameColumn(board, s.col, s.name))}>Done</button>
          <button type="button" onClick={close}>Cancel</button>
          <button type="button" disabled={!board.columns[s.col - 1] || board.columns[s.col - 1].live != null} onClick={() => done(shiftColumn(renameColumn(board, s.col, s.name), s.col, -1))}>Move earlier</button>
          <button type="button" disabled={s.col >= board.columns.length - 1} onClick={() => done(shiftColumn(renameColumn(board, s.col, s.name), s.col, 1))}>Move later</button>
          <button type="button" onClick={() => done(addColumn(renameColumn(board, s.col, s.name), 'New column', s.col))}>Add a column after</button>
          <button type="button" disabled={!empty} onClick={() => done(removeColumn(board, s.col))}>Take it off</button>
        </div>
        {!empty ? <p class="hint">It can be taken off once no sticky sits right under its name. Move or delete those first.</p>
          : act && <p class="hint">Taking an act off keeps its chapters. They join the act beside it.</p>}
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

