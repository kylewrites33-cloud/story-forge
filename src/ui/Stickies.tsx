// The sticky-notes board (Kyle, 2026-12-25; src/lib/stickies.ts). Two views of the same stickies: the Wall, columns
// of coloured notes like a screenwriter's corkboard, and the Grid, Rowling's chart, with the columns down the side and
// a column for each lane (subplot). Press a sticky to change it; drag its handle (or the sticky, with a mouse) to move it to
// another column or square. Saved a moment after each change, like the chapter plan; kept on the device until then.
import { useEffect, useRef, useState } from 'preact/hooks';
import { chapterGroups } from '../lib/board.ts';
import { isUnsaved, loadDrafts, openDraft, putDraft, type Draft } from '../lib/drafts.ts';
import { PREF, readPref, writePref } from '../lib/prefs.ts';
import {
  addColumn, addLane, addSticky, boardText, cell, cellSpot, editLane, editSticky, laneColour, moveSticky, newLaneColour, parseBoard,
  removeColumn, removeLane, removeSticky, renameColumn, shiftColumn, startBoard, STICKY_COLOURS, stickyCount, stickyHead,
  stickyNoteFor, stickyPath, type Board, type Spot, type StickyColour
} from '../lib/stickies.ts';
import type { BookEntry, Schema, VaultIndex, VaultSource } from '../lib/types.ts';
import { saveDraft } from '../vault/words.ts';
import { Icon } from './Icon.tsx';
import { SeeingHead } from './SeeingParts.tsx';

type View = 'wall' | 'grid';
type Sheet =
  | { kind: 'sticky'; at: Spot | null; col: number; lane: string; text: string; sure?: boolean }
  | { kind: 'column'; col: number; name: string }
  | { kind: 'lane'; name: string | null; to: string; colour: StickyColour };
/** Where a sticky being dragged would land. */
interface Drop { col: number; lane: string | null; before: number | null }

const COLOUR_NAMES: Record<StickyColour, string> = { yellow: 'Yellow', pink: 'Pink', blue: 'Blue', green: 'Green', orange: 'Orange', purple: 'Purple', grey: 'Grey' };
const NO_LANE = 'No subplot';

export function StickyBoard({ source, schema, index, book, canSave }: {
  source: VaultSource; schema: Schema; index: VaultIndex; book: BookEntry; canSave: boolean;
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
  const [d, setD] = useState<Draft>(fresh);
  const ref = useRef(d);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState('');
  const [view, setViewState] = useState<View>(() => (readPref(PREF.stickyView) === 'grid' ? 'grid' : 'wall'));
  const setView = (v: View) => { setViewState(v); writePref(PREF.stickyView, v); };
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [lastLane, setLastLane] = useState('');
  const quiet = useRef<ReturnType<typeof setTimeout> | null>(null);

  const put = (n: Draft) => { ref.current = n; setD(n); putDraft(source.key, n.path, isUnsaved(n) || n.pending ? n : null); };
  const save = async () => {
    const cur = ref.current;
    if (!isUnsaved(cur) || !canSave) return;
    if (!navigator.onLine) { put({ ...cur, pending: true }); return; }
    setState('saving');
    try {
      const r = await saveDraft(source, cur, new Date());
      const now = ref.current;
      put({ ...now, baseSha: r.note.sha, baseBody: cur.body, pending: false, error: undefined, create: undefined });
      setState('saved');
      setError('');
    } catch (e) {
      if ((e as { status?: number }).status === 0) { put({ ...ref.current, pending: true }); setState('idle'); return; }
      setState('error');
      setError((e as Error).message);
    }
  };
  // The board changed somewhere else (the team, another device) and nothing waits here: show the new one.
  useEffect(() => {
    const cur = ref.current;
    if (note && !isUnsaved(cur) && note.sha !== cur.baseSha) put(openDraft(note, undefined, new Date()));
  }, [note && note.sha]);
  useEffect(() => () => {
    if (quiet.current) clearTimeout(quiet.current);
    const cur = ref.current;
    if (isUnsaved(cur)) { putDraft(source.key, cur.path, { ...cur, pending: true }); save(); }
  }, []);

  const board = parseBoard(d.body);
  const change = (b: Board) => {
    put({ ...ref.current, body: boardText(b), updatedAt: new Date().toISOString() });
    setState('idle');
    if (quiet.current) clearTimeout(quiet.current);
    quiet.current = setTimeout(() => { save(); }, 1500);
  };

  // ---- Moving a sticky by hand: drag its handle (or the sticky, with a mouse) and drop it on a column or a square.
  const [drag, setDrag] = useState<{ from: Spot; x: number; y: number; text: string; colour: StickyColour } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const dragRef = useRef<{ from: Spot; started: boolean; sx: number; sy: number; id: number } | null>(null);
  const dropRef = useRef<Drop | null>(null);
  const swallow = useRef(0);
  const boardRef = useRef(board);
  boardRef.current = board;

  const findDrop = (x: number, y: number): Drop | null => {
    const el = document.elementFromPoint(x, y);
    const zone = el && (el as Element).closest('[data-drop-col]') as HTMLElement | null;
    if (!zone) return null;
    const col = Number(zone.dataset.dropCol);
    const lane = zone.dataset.dropLane != null ? zone.dataset.dropLane : null;
    const stickies = Array.from(zone.querySelectorAll<HTMLElement>('.sk-note[data-i]'));
    let before: number | null = null;
    for (const s of stickies) {
      const r = s.getBoundingClientRect();
      if (y < r.top + r.height / 2) { before = Number(s.dataset.i); break; }
    }
    return { col, lane, before };
  };
  const startDrag = (from: Spot, x: number, y: number) => {
    const b = boardRef.current;
    const s = b.columns[from.col] && b.columns[from.col].notes[from.i];
    if (!s) return;
    setDrag({ from, x, y, text: s.text, colour: laneColour(b, s.lane) });
  };
  const endDrag = (place: boolean) => {
    const g = dragRef.current;
    dragRef.current = null;
    const to = dropRef.current;
    dropRef.current = null;
    setDrop(null);
    if (!g || !g.started) { setDrag(null); return; }
    swallow.current = Date.now() + 400;
    setDrag(null);
    if (!place || !to) return;
    const b = boardRef.current;
    if (to.lane == null) {
      change(moveSticky(b, g.from, { col: to.col, i: to.before != null ? to.before : (b.columns[to.col] ? b.columns[to.col].notes.length : 0) }));
    } else {
      const lane = to.lane === NO_LANE ? '' : to.lane;
      change(moveSticky(b, g.from, cellSpot(b, to.col, lane, to.before), lane));
    }
  };
  useEffect(() => {
    // Where the finger or mouse is now, for a drag under way: the ghost follows, the drop place lights, and the page
    // or the board scrolls when it nears an edge.
    const moveTo = (x: number, y: number) => {
      setDrag((cur) => (cur ? { ...cur, x, y } : cur));
      const to = findDrop(x, y);
      dropRef.current = to;
      setDrop(to);
      const edge = 48;
      if (y < edge) window.scrollBy(0, -14); else if (y > window.innerHeight - edge) window.scrollBy(0, 14);
      const wrap = document.querySelector('.sk-scroll') as HTMLElement | null;
      if (wrap) {
        const r = wrap.getBoundingClientRect();
        if (x < r.left + edge) wrap.scrollLeft -= 14; else if (x > r.right - edge) wrap.scrollLeft += 14;
      }
    };
    // The drag starts once the pointer has moved a little. A finger starts it from the sticky's Move handle, which
    // the page never scrolls from (as on the Chapter Grid); a mouse from anywhere on the sticky.
    const move = (e: PointerEvent) => {
      const g = dragRef.current;
      if (!g || e.pointerId !== g.id) return;
      if (!g.started) {
        if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) <= 6) return;
        g.started = true;
        startDrag(g.from, e.clientX, e.clientY);
      }
      moveTo(e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => { const g = dragRef.current; if (g && e.pointerId === g.id) endDrag(true); };
    const cancel = (e: PointerEvent) => { const g = dragRef.current; if (g && e.pointerId === g.id) endDrag(false); };
    const click = (e: MouseEvent) => { if (Date.now() < swallow.current) { swallow.current = 0; e.preventDefault(); e.stopPropagation(); } };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('click', click, true);
    return () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('click', click, true);
    };
  }, []);
  const onDown = (at: Spot, handle: boolean) => (e: PointerEvent) => {
    if (!canSave || e.button > 0) return;
    if (!handle && e.pointerType !== 'mouse') return;
    if (handle) e.preventDefault();
    dragRef.current = { from: at, started: false, sx: e.clientX, sy: e.clientY, id: e.pointerId };
  };

  // ---- The stickies themselves.
  const Sticky = ({ at, showLane }: { at: Spot; showLane: boolean }) => {
    const s = board.columns[at.col].notes[at.i];
    const moving = drag && drag.from.col === at.col && drag.from.i === at.i;
    const lit = drop && drop.before === at.i && drop.col === at.col;
    return (
      <div class={'sk-note sk-' + laneColour(board, s.lane) + (moving ? ' moving' : '') + (lit ? ' drop-before' : '')} data-i={at.i}>
        <button type="button" class="sk-open" onPointerDown={onDown(at, false)} onContextMenu={(e) => e.preventDefault()}
          onClick={() => setSheet({ kind: 'sticky', at, col: at.col, lane: s.lane, text: s.text })}>
          <span class="sk-text">{s.text}</span>
          {(s.by || (showLane && s.lane)) && <span class="sk-foot">{showLane && s.lane ? s.lane : ''}{s.by ? (showLane && s.lane ? ' · ' : '') + s.by : ''}</span>}
        </button>
        {canSave && <button type="button" class="sk-grip" aria-label="Move this sticky: hold and drag" onPointerDown={onDown(at, true)}><Icon name="move" /></button>}
      </div>
    );
  };
  const addHere = (col: number, lane: string) => canSave && (
    <button type="button" class="sk-add" onClick={() => setSheet({ kind: 'sticky', at: null, col, lane, text: '' })}>+ Add a sticky</button>
  );
  const colHead = (col: number) => (
    <button type="button" class="sk-col-name" disabled={!canSave} onClick={() => setSheet({ kind: 'column', col, name: board.columns[col].name })}
      title="Rename or move this column">{board.columns[col].name}</button>
  );

  // ---- Starting a board.
  const chapters = chapterGroups(schema, (book.scenes || []).map((p) => index.notes[p]).filter((n) => n && n.data.kind !== 'test'))
    .filter((g) => g.num != null).map((g) => 'Chapter ' + g.num + (g.title ? ': ' + g.title : ''));
  if (!board.columns.length) {
    return (
      <section class="seeing stickies">
        <SeeingHead book={book} title="Sticky notes" heading="Sticky notes" />
        <div class="empty-box">
          <h2>Start your board</h2>
          <p>Write an idea on a sticky, give it a colour for its subplot, and move it around until the story's shape feels right. The Wall shows columns of stickies; the Grid shows the same stickies as a chart, the columns down the side and a column for each subplot.</p>
          {canSave ? (
            <div class="sk-starts">
              {chapters.length > 0 && <button type="button" class="primary" onClick={() => change(startBoard(chapters))}>A column for each chapter ({chapters.length})</button>}
              <button type="button" class={chapters.length ? '' : 'primary'} onClick={() => change(startBoard(['Act 1', 'Act 2', 'Act 3']))}>Three acts</button>
              <button type="button" onClick={() => change(startBoard(['Ideas']))}>One column to start</button>
            </div>
          ) : <p class="hint">Connect the vault in Settings to make a board.</p>}
        </div>
      </section>
    );
  }

  const gridLanes = board.lanes.map((l) => l.name);
  const laneless = board.columns.some((c) => c.notes.some((n) => !n.lane));
  if (laneless || !gridLanes.length) gridLanes.push(NO_LANE);
  const saved = state === 'saving' ? 'Saving…' : state === 'error' ? '' : isUnsaved(d) ? (d.pending ? 'Waiting for the connection' : 'Not saved yet') : state === 'saved' ? 'Saved' : '';

  return (
    <section class={'seeing stickies' + (drag ? ' dragging' : '')}>
      <SeeingHead book={book} title="Sticky notes" heading="Sticky notes" />
      <div class="sk-bar">
        <div class="seg small" role="group" aria-label="Show">
          <button type="button" aria-pressed={view === 'wall'} onClick={() => setView('wall')}>Wall</button>
          <button type="button" aria-pressed={view === 'grid'} onClick={() => setView('grid')}>Grid</button>
        </div>
        <span class="meta">{stickyCount(board)} {stickyCount(board) === 1 ? 'sticky' : 'stickies'}{saved ? ' · ' + saved : ''}</span>
      </div>
      {error && <p class="error">{error}</p>}
      <div class="sk-lanes" aria-label="Subplots">
        <span class="meta">Subplots:</span>
        {board.lanes.map((l) => (
          <button type="button" class={'sk-chip sk-' + l.colour} disabled={!canSave} onClick={() => setSheet({ kind: 'lane', name: l.name, to: l.name, colour: l.colour })}>{l.name}</button>
        ))}
        {canSave && <button type="button" class="sk-chip-add" onClick={() => setSheet({ kind: 'lane', name: null, to: '', colour: newLaneColour(board) })}>+ Subplot</button>}
      </div>
      <p class="meta sk-how">{canSave ? 'Press a sticky to change it. Drag it by its corner handle to put it somewhere else (with a mouse, drag it from anywhere).' : ''}</p>

      {view === 'wall' ? (
        <div class="sk-scroll">
          <div class="sk-wall">
            {board.columns.map((c, col) => (
              <div class={'sk-col' + (drop && drop.col === col && drop.lane == null ? ' drop-here' : '')} data-drop-col={col}>
                <div class="sk-col-head">{colHead(col)}<span class="meta">{c.notes.length || ''}</span></div>
                {c.notes.map((_, i) => <Sticky at={{ col, i }} showLane={false} />)}
                {drop && drop.col === col && drop.lane == null && drop.before == null && <div class="sk-slot" />}
                {addHere(col, lastLane)}
              </div>
            ))}
            {canSave && <button type="button" class="sk-col-add" onClick={() => change(addColumn(board, 'Column ' + (board.columns.length + 1)))}>+ Column</button>}
          </div>
        </div>
      ) : (
        <div class="sk-scroll">
          <table class="sk-grid">
            <thead>
              <tr><th class="sk-corner" />{gridLanes.map((l) => <th class={'sk-lane-head' + (l === NO_LANE ? ' sk-none' : ' sk-' + laneColour(board, l))}>{l}</th>)}</tr>
            </thead>
            <tbody>
              {board.columns.map((c, col) => (
                <tr>
                  <th class="sk-row-head">{colHead(col)}</th>
                  {gridLanes.map((l) => {
                    const lane = l === NO_LANE ? '' : l;
                    const here = cell(board, col, lane);
                    const lit = drop && drop.col === col && drop.lane === l;
                    return (
                      <td class={lit ? 'drop-here' : ''} data-drop-col={col} data-drop-lane={l}>
                        {here.map((x) => <Sticky at={x.at} showLane={false} />)}
                        {canSave && <button type="button" class="sk-add small" aria-label={'Add a sticky to ' + c.name + ', ' + l}
                          onClick={() => setSheet({ kind: 'sticky', at: null, col, lane, text: '' })}>+</button>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {canSave && <button type="button" class="sk-row-add" onClick={() => change(addColumn(board, 'Row ' + (board.columns.length + 1)))}>+ Row</button>}
        </div>
      )}

      {drag && (
        <div class={'sk-note sk-ghost sk-' + drag.colour} style={{ left: drag.x - 70 + 'px', top: drag.y - 30 + 'px' }} aria-hidden="true">
          <span class="sk-text">{drag.text}</span>
        </div>
      )}
      {sheet && <SheetBox board={board} sheet={sheet} view={view} setSheet={setSheet}
        done={(b, lane) => { change(b); if (lane != null) setLastLane(lane); setSheet(null); }} />}
    </section>
  );
}

function SheetBox({ board, sheet, view, setSheet, done }: {
  board: Board; sheet: Sheet; view: View; setSheet: (s: Sheet | null) => void; done: (b: Board, lane?: string) => void;
}) {
  const close = () => setSheet(null);
  const rowWord = view === 'grid' ? 'row' : 'column';
  let body;
  if (sheet.kind === 'sticky') {
    const s = sheet;
    const ok = () => {
      if (!s.text.trim()) { close(); return; }
      if (!s.at) { done(addSticky(board, s.col, s.text, s.lane), s.lane); return; }
      let b = editSticky(board, s.at, { text: s.text, lane: s.lane });
      if (s.col !== s.at.col) b = moveSticky(b, s.at, { col: s.col, i: b.columns[s.col].notes.length });
      done(b, s.lane);
    };
    const nudge = (by: -1 | 1) => {
      if (!s.at) return;
      const to = s.at.i + by;
      if (to < 0 || to >= board.columns[s.at.col].notes.length) return;
      const b = moveSticky(s.text.trim() ? editSticky(board, s.at, { text: s.text, lane: s.lane }) : board, s.at, { col: s.at.col, i: by > 0 ? to + 1 : to });
      done(b);
    };
    body = (
      <>
        <h2>{s.at ? 'Change the sticky' : 'New sticky'}</h2>
        <textarea class={'sk-edit sk-' + laneColour(board, s.lane)} rows={4} value={s.text} autoFocus
          onInput={(e) => setSheet({ ...s, text: (e.currentTarget as HTMLTextAreaElement).value })} placeholder="What happens, or an idea to place" />
        <p class="sk-label">Subplot</p>
        <div class="sk-pick">
          <button type="button" class="sk-chip sk-none" aria-pressed={!s.lane} onClick={() => setSheet({ ...s, lane: '' })}>None</button>
          {board.lanes.map((l) => <button type="button" class={'sk-chip sk-' + l.colour} aria-pressed={s.lane === l.name} onClick={() => setSheet({ ...s, lane: l.name })}>{l.name}</button>)}
        </div>
        <p class="sk-label">{view === 'grid' ? 'Row' : 'Column'}</p>
        <select value={String(s.col)} onChange={(e) => setSheet({ ...s, col: Number((e.currentTarget as HTMLSelectElement).value) })}>
          {board.columns.map((c, i) => <option value={String(i)}>{c.name}</option>)}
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
        <h2>This {rowWord}</h2>
        <input type="text" value={s.name} autoFocus onInput={(e) => setSheet({ ...s, name: (e.currentTarget as HTMLInputElement).value })} />
        <div class="sk-actions">
          <button type="button" class="primary" onClick={() => done(renameColumn(board, s.col, s.name))}>Done</button>
          <button type="button" onClick={close}>Cancel</button>
          <button type="button" disabled={s.col === 0} onClick={() => done(shiftColumn(renameColumn(board, s.col, s.name), s.col, -1))}>{view === 'grid' ? 'Move up' : 'Move left'}</button>
          <button type="button" disabled={s.col >= board.columns.length - 1} onClick={() => done(shiftColumn(renameColumn(board, s.col, s.name), s.col, 1))}>{view === 'grid' ? 'Move down' : 'Move right'}</button>
          <button type="button" onClick={() => done(addColumn(renameColumn(board, s.col, s.name), 'New ' + rowWord, s.col))}>Add a {rowWord} after</button>
          <button type="button" disabled={!empty} onClick={() => done(removeColumn(board, s.col))}>Take it off</button>
        </div>
        {!empty && <p class="hint">Only an empty {rowWord} can be taken off. Move or delete its stickies first.</p>}
      </>
    );
  } else {
    const s = sheet;
    const ok = () => {
      if (!s.to.trim()) { close(); return; }
      done(s.name == null ? addLane(board, s.to, s.colour) : editLane(board, s.name, { name: s.to, colour: s.colour }));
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
          {s.name != null && <button type="button" onClick={() => done(removeLane(board, s.name as string))}>Take it off</button>}
        </div>
        {s.name != null && <p class="hint">Taking a subplot off keeps its stickies; they just lose its colour.</p>}
      </>
    );
  }
  return (
    <>
      <button type="button" class="sk-backdrop" aria-label="Close" onClick={close} />
      <div class="sk-sheet" role="dialog" aria-modal="true">{body}</div>
    </>
  );
}

