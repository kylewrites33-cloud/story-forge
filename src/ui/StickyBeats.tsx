// One chapter's beats as stickies, opened from its row on the sticky-notes chart (Kyle, 2026-12-25: "we need a way to
// do each chapters beat sheet in stickies (prob also auto colored by te wider context?)"). They are the beats of Beats
// mode, from the same note, never a second copy. A beat takes its chapter's subplot colour from the chart by itself;
// one press on its colour gives it another of them, which is then written on the beat (`Subplot:`, src/lib/beats.ts).
import { useEffect, useState } from 'preact/hooks';
import { addPlanBeat, beatsBody, deletedBeatPath, deletedBeatText, deletePlanBeat, movePlanBeat, planDefs, tidyNotes, type PlanBeat } from '../lib/beats.ts';
import { chapterHeading, type ChapterGroup } from '../lib/board.ts';
import { isUnsaved } from '../lib/drafts.ts';
import { beatLane, laneColour, lanesIn, nextBeatLane, type Board, type Column } from '../lib/stickies.ts';
import type { BookEntry, DeviceFile, NoteRecord, VaultSource } from '../lib/types.ts';
import { href } from '../app/route.ts';
import { lastSceneId, startBeats } from './BeatsPage.tsx';
import { Icon } from './Icon.tsx';
import { useStickyDraft } from './stickyDraft.ts';
import { useStickyDrag } from './stickyDrag.ts';

interface Sheet { key: string | null; title: string; summary: string; notes: string; subplot: string; sure?: boolean }

/** The small mark in a sticky's corner that says there are notes behind it. */
export const NotesMark = () => (
  <svg class="sk-mark" viewBox="0 0 16 12" width="16" height="12" role="img" aria-label="Has notes"><path d="M1 2h14M1 6h14M1 10h8" /></svg>
);

export function StickyBeats({ source, group, book, board, col, beatsNote, canSave, onSaved, onFiles, back, prev, next, more }: {
  source: VaultSource; group: ChapterGroup; book: BookEntry; board: Board;
  /** The chapter's row on the chart. */
  col: Column;
  beatsNote: NoteRecord | null; canSave: boolean;
  onSaved: (n: NoteRecord) => void; onFiles: (files: DeviceFile[]) => Promise<void>;
  back: () => void; prev: (() => void) | null; next: (() => void) | null;
  /** Opens the chapter's own box. */
  more: () => void;
}) {
  const [first] = useState(() => startBeats(source, group, book.folder, beatsNote));
  const { ref, put, change, said, error } = useStickyDraft({ source, canSave, first: () => first.beatsDraft, onSaved });
  const [st, setSt] = useState({ intro: first.intro, beats: first.beats });
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [message, setMessage] = useState('');
  const chapter = group.num as number;

  // The beats changed somewhere else (the team, Beats mode on another device) and nothing waits here: show them, once no
  // box is open, so notes being typed are not taken away.
  useEffect(() => {
    const cur = ref.current;
    if (!beatsNote || sheet || isUnsaved(cur) || beatsNote.sha === cur.baseSha) return;
    const now = startBeats(source, group, book.folder, beatsNote);
    put(now.beatsDraft);
    setSt({ intro: now.intro, beats: now.beats });
  }, [beatsNote && beatsNote.sha, !sheet]);
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const apply = (beats: PlanBeat[]) => {
    if (beats === st.beats) return;
    setSt({ ...st, beats });
    setMessage('');
    change((st.intro ? '\n' + st.intro + '\n' : '') + beatsBody(planDefs(beats)));
  };
  const laneOf = (b: { subplot?: string }) => beatLane(board, col, b.subplot);
  const recolour = (b: PlanBeat) => {
    const lane = nextBeatLane(board, col, laneOf(b));
    if (lane) apply(st.beats.map((x) => (x.key === b.key ? { ...x, subplot: lane } : x)));
  };

  // Where a beat held at x, y would land: before the beat it is over (its left half), or after it (its right half).
  const find = (x: number, y: number): { before: string | null } | null => {
    const el = document.elementFromPoint(x, y);
    const on = el && (el as Element).closest('[data-beat]') as HTMLElement | null;
    if (!on) return el && (el as Element).closest('.sk-beats .sk-add') ? { before: null } : null;
    const r = on.getBoundingClientRect();
    if (x < r.left + r.width / 2) return { before: on.dataset.beat as string };
    const after = st.beats[st.beats.findIndex((b) => b.key === on.dataset.beat) + 1];
    return { before: after ? after.key : null };
  };
  const { drag, drop, down } = useStickyDrag<string, { before: string | null }>(find, (from, to) => apply(movePlanBeat(st.beats, from, to.before)));

  const remove = async (b: PlanBeat, at: number) => {
    setSheet(null);
    if (b.notes || b.summary.trim()) {
      // Its words go to the book's Archive first, as Beats mode sends them, so nothing of Kyle's is lost.
      if (!navigator.onLine) { setMessage('Deleting a beat needs the internet, so its words can go to the Archive first. Try again when you are online.'); return; }
      const now = new Date();
      try {
        await onFiles([{ path: deletedBeatPath(book.folder, chapter, at, b.title, now), taken: 'next', text: deletedBeatText(b, chapter, at, now),
          message: 'beats: archive chapter ' + chapter + ' beat ' + at + '\n\nDeleted on the sticky notes in the Sparrow app; the beat as it stood is kept here.' }]);
      } catch (e) {
        setMessage('The beat was not deleted, because its words could not be copied to the Archive: ' + (e as Error).message);
        return;
      }
    }
    apply(deletePlanBeat(st.beats, b.key));
    setMessage('Beat ' + at + ' is deleted.' + (b.notes || b.summary.trim() ? ' A copy is in the book\'s Archive, in Deleted beats.' : ''));
  };
  const done = (s: Sheet) => {
    setSheet(null);
    const words = { title: s.title.trim(), summary: s.summary.replace(/\s+/g, ' ').trim(), notes: tidyNotes(s.notes), subplot: s.subplot || undefined };
    if (s.key) { apply(st.beats.map((b) => (b.key === s.key ? { ...b, ...words } : b))); return; }
    if (!words.title && !words.summary && !words.notes) return;
    const more = addPlanBeat(st.beats, null, words.title, lastSceneId(group));
    apply(more.map((b, i) => (i === more.length - 1 ? { ...b, ...words } : b)));
  };

  const own = lanesIn(board, col);
  const beatsHref = group.scenes[0] ? href.beats(group.scenes[0].path) : '';
  const sheetAt = sheet && sheet.key ? st.beats.findIndex((b) => b.key === sheet.key) : -1;
  return (
    <section class={'seeing stickies' + (drag ? ' dragging' : '')}>
      <p class="crumb"><a href={href.book(book.folder)}>← {book.title}</a> · Sticky notes</p>
      <h1>{chapterHeading(group)}</h1>
      <div class="sk-bar">
        <button type="button" onClick={back}>‹ Back</button>
        <button type="button" disabled={!prev} onClick={prev || undefined}>Chapter before</button>
        <button type="button" disabled={!next} onClick={next || undefined}>Next chapter</button>
        {canSave && <button type="button" onClick={more}>Name, move, delete</button>}
        {beatsHref && <a class="button" href={beatsHref}>Open in Beats mode</a>}
        <span class="meta">{st.beats.length === 1 ? '1 beat' : st.beats.length + ' beats'}{said ? ' · ' + said : ''}</span>
      </div>
      {error && <p class="error">{error}</p>}
      {message && <p class="note-line" role="status">{message}</p>}
      {col.notes.length > 0 && (
        <div class="sk-lanes" aria-label="This chapter on the chart">
          <span class="meta">On the chart:</span>
          {col.notes.map((n) => <span class={'sk-chip sk-row-note sk-' + laneColour(board, n.lane)}>{n.text}</span>)}
        </div>
      )}
      {canSave && <p class="meta sk-how">{!board.lanes.length ? 'Add subplots on the chart and the beats take their colours.'
        : own.length > 1 ? 'Beats start in ' + own[0] + '\'s colour. Press the dot on a beat to give it another of this chapter\'s subplots.'
        : own.length ? 'Beats take ' + own[0] + '\'s colour, this chapter\'s one subplot. Press the dot on a beat to change it.'
        : 'This chapter has no subplot on the chart yet, so its beats are plain. Press the dot on a beat to give it one.'}</p>}

      <div class={'sk-beats' + (drop && drop.before === null ? ' drop-end' : '')}>
        {st.beats.map((b, i) => {
          const lane = laneOf(b);
          const colour = laneColour(board, lane);
          const name = b.title || 'Beat ' + (i + 1);
          return (
            <div key={b.key} data-beat={b.key} class={'sk-note sk-' + colour + (drag && drag.from === b.key ? ' moving' : '') + (drop && drop.before === b.key ? ' drop-before' : '')}>
              <button type="button" class="sk-open" disabled={!canSave} onPointerDown={canSave ? down(b.key, name, colour, false) : undefined} onContextMenu={(e) => e.preventDefault()}
                onClick={() => setSheet({ key: b.key, title: b.title, summary: b.summary, notes: b.notes, subplot: lane && b.subplot === lane ? lane : '' })}>
                <span class="sk-text"><b>{i + 1}. {b.title || 'No name yet'}</b>{b.summary}</span>
                {b.notes && <NotesMark />}
              </button>
              {canSave && <button type="button" class="sk-grip" aria-label={'Move beat ' + (i + 1) + ': hold and drag'} onPointerDown={down(b.key, name, colour, true)}><Icon name="move" /></button>}
              {board.lanes.length > 0 && (
                <button type="button" class="sk-tag" disabled={!canSave} onClick={() => recolour(b)} aria-label={'Beat ' + (i + 1) + ' is ' + (lane || 'no subplot') + '. Press for the next subplot.'}>
                  <i class={'sk-' + colour} /><span>{lane || 'No subplot'}</span>
                </button>
              )}
            </div>
          );
        })}
        {canSave && group.scenes.length > 0 && <button type="button" class="sk-add" onClick={() => setSheet({ key: null, title: '', summary: '', notes: '', subplot: '' })}>+ Add a beat</button>}
      </div>

      {drag && (
        <div class={'sk-note sk-ghost sk-' + drag.colour} style={{ left: drag.x - 70 + 'px', top: drag.y - 30 + 'px' }} aria-hidden="true"><span class="sk-text">{drag.text}</span></div>
      )}
      {sheet && (
        <>
          <button type="button" class="sk-backdrop" aria-label="Close" onClick={() => done(sheet)} />
          <div class="sk-sheet" role="dialog" aria-modal="true">
            <h2>{sheet.key ? 'Beat ' + (sheetAt + 1) : 'New beat'}</h2>
            <input type="text" value={sheet.title} autoFocus={!sheet.key} placeholder="Name this beat" aria-label="Name" onInput={(e) => setSheet({ ...sheet, title: (e.currentTarget as HTMLInputElement).value })} />
            <p class="sk-label">What happens</p>
            <textarea class={'sk-edit sk-' + laneColour(board, laneOf(sheet))} rows={2} value={sheet.summary} aria-label="What happens"
              onInput={(e) => setSheet({ ...sheet, summary: (e.currentTarget as HTMLTextAreaElement).value })} />
            <p class="sk-label">Notes</p>
            <textarea class="sk-edit sk-notes" rows={5} value={sheet.notes} aria-label="Notes" placeholder="Your planning notes, the same ones as in Beats mode."
              onInput={(e) => setSheet({ ...sheet, notes: (e.currentTarget as HTMLTextAreaElement).value })} />
            {board.lanes.length > 0 && (
              <>
                <p class="sk-label">Subplot</p>
                <div class="sk-pick">
                  <button type="button" class="sk-chip sk-none" aria-pressed={!sheet.subplot} onClick={() => setSheet({ ...sheet, subplot: '' })}>Same as the chapter</button>
                  {board.lanes.map((l) => <button type="button" class={'sk-chip sk-' + l.colour} aria-pressed={sheet.subplot === l.name} onClick={() => setSheet({ ...sheet, subplot: l.name })}>{l.name}</button>)}
                </div>
              </>
            )}
            <div class="sk-actions">
              <button type="button" class="primary" onClick={() => done(sheet)}>Done</button>
              <button type="button" onClick={() => setSheet(null)}>Cancel</button>
              {sheet.key && (sheet.sure
                ? <button type="button" class="danger" onClick={() => remove(st.beats[sheetAt], sheetAt + 1)}>Yes, delete it</button>
                : <button type="button" onClick={() => setSheet({ ...sheet, sure: true })}>Delete</button>)}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
