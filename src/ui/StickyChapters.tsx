// Making and changing the book's chapters from the sticky-notes Chart (Kyle, 2026-12-25: "it should be extremely easy to
// make chapters in that section"). They are the book's real chapters, the ones the Write screen lists, made and changed
// by the same actions. The line at the foot of the Chart is always open: a name, return, and it is ready for the next.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { chapterHeading, type ChapterGroup } from '../lib/board.ts';
import { chapterNames } from '../lib/chapters.ts';
import { DeleteAsk } from './EditorPanels.tsx';

const many = (n: number) => (n === 1 ? '1 chapter' : n + ' chapters');

/** The line that adds chapters. `next` is the number the next one gets; `between` when it was asked
 * for at a place, `shifts` when chapters come after it. */
export function NewChapters({ next, first, between, shifts, add, done }: {
  next: number; first?: boolean; between?: boolean; shifts?: boolean; add: (names: string[]) => Promise<string | null>; done?: () => void;
}) {
  const [name, setName] = useState('');
  // A list he pasted, shown before anything is made.
  const [list, setList] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const line = useRef<HTMLFormElement>(null);
  // A line he asked for takes the keyboard at once.
  useLayoutEffect(() => { if (between && box.current) box.current.focus(); }, []);
  const show = () => setTimeout(() => { if (line.current) line.current.scrollIntoView({ block: 'nearest' }); }, 60);
  const send = async (names: string[]) => {
    // The keyboard stays up, so the next name can be typed straight away.
    if (box.current) box.current.focus();
    setBusy(true);
    setError(null);
    const err = await add(names);
    setBusy(false);
    setError(err);
    if (err) return;
    setList(null);
    setName((n) => (chapterNames(n)[0] || '') === names[0] || names.length > 1 ? '' : n);
    show();
  };
  return (
    <form ref={line} class={'sk-new' + (first ? ' first' : '') + (between ? '' : ' at-end')} onSubmit={(e) => { e.preventDefault(); if (!busy) send(list || [chapterNames(name)[0] || '']); }}>
      {first && <><h2>Add your chapters</h2><p>Type a name and press return, then type the next. No name yet? Just press Add. You can paste a whole list too.</p></>}
      {list ? (
        <div class="sk-pasted">
          <p><b>{many(list.length)}</b>, starting at chapter {next}:</p>
          <ol start={next}>{list.map((n) => <li>{n || 'No name yet'}</li>)}</ol>
        </div>
      ) : (
        <label class="sk-new-line">
          <span aria-hidden="true">{next}</span>
          <input ref={box} aria-label={'Name of chapter ' + next + ', or leave it empty'} type="text" value={name} enterKeyHint="done" autoComplete="off" placeholder="Next chapter"
            onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)}
            onPaste={(e) => {
              const names = chapterNames((e.clipboardData && e.clipboardData.getData('text')) || '');
              if (names.length > 1) { e.preventDefault(); setList(names); show(); }
            }} />
        </label>
      )}
      <div class="buttons">
        <button type="submit" class="primary" disabled={busy}>{busy ? 'Adding…' : list ? 'Add ' + many(list.length) : 'Add'}</button>
        {list ? <button type="button" disabled={busy} onClick={() => setList(null)}>Cancel</button>
          : done && <button type="button" disabled={busy} onClick={done}>Done</button>}
      </div>
      {shifts && !list && <p class="hint">The chapters after it move down one, stickies and all.</p>}
      {error && <p class="error">{error}</p>}
    </form>
  );
}

/** A chapter's box, from its beats page: its name, its act, its place in the book, one more above or below, delete. */
export function ChapterSheet({ group, groups, stickies, acts, act, close, rename, move, toAct, remove, insert }: {
  group: ChapterGroup; groups: ChapterGroup[]; stickies: number;
  /** The board's acts by name, and which one the chapter is in. */
  acts: string[]; act: number | undefined; toAct: (num: number, act: number) => void; close: () => void; rename: (title: string) => void;
  move: (to: number) => Promise<string | null>; remove: () => Promise<string | null>; insert: (after: number) => void;
}) {
  const num = group.num as number;
  const [name, setName] = useState(group.title);
  const [to, setTo] = useState(num);
  const [inAct, setInAct] = useState(act);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = async () => {
    if (busy) return;
    if (name.trim() !== group.title) rename(name);
    if (to !== num) {
      setBusy(true);
      setError(null);
      const err = await move(to);
      setBusy(false);
      if (err) { setError(err); return; }
    }
    if (inAct != null && inAct !== act) toAct(to, inAct);
    close();
  };
  return (
    <>
      <button type="button" class="sk-backdrop" aria-label="Close" onClick={ok} />
      <div class="sk-sheet" role="dialog" aria-modal="true" aria-label={'Chapter ' + num}>
        <h2>Chapter {num}</h2>
        <form onSubmit={(e) => { e.preventDefault(); ok(); }}>
          <label><span class="sk-label">Name</span>
            <input type="text" value={name} enterKeyHint="done" autoComplete="off" onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} /></label>
          {acts.length > 0 && (
            <>
              <p class="sk-label">Act</p>
              <div class="sk-pick">{acts.map((a, i) => <button type="button" class="sk-chip sk-none" aria-pressed={inAct === i} onClick={() => setInAct(i)}>{a}</button>)}</div>
              {inAct != null && act != null && inAct !== act && groups.length > 1 && <p class="hint">{inAct > act ? 'Any chapters after it in ' + acts[act] + ' go with it' : 'Any chapters before it in ' + acts[act] + ' go with it'}, so the book stays in order.</p>}
            </>
          )}
          {groups.length > 1 && (
            <label><span class="sk-label">Place in the book</span>
              <select value={String(to)} onChange={(e) => setTo(Number((e.currentTarget as HTMLSelectElement).value))}>
                {groups.map((g) => <option value={String(g.num)}>{g.num === num ? num + ' (where it is now)' : g.num + ', ' + ((g.num as number) < num ? 'before ' : 'after ') + chapterHeading(g)}</option>)}
              </select></label>
          )}
          <div class="sk-actions">
            <button type="submit" class="primary" disabled={busy}>{busy ? 'Moving…' : 'Done'}</button>
            <button type="button" disabled={busy} onClick={close}>Cancel</button>
            <button type="button" disabled={busy} onClick={() => insert(num - 1)}>Add a chapter above</button>
            <button type="button" disabled={busy} onClick={() => insert(num)}>Add a chapter below</button>
            {!sure && <button type="button" disabled={busy} onClick={() => setSure(true)}>Delete</button>}
          </div>
        </form>
        {sure && (
          <>
            {stickies > 0 && <p class="hint">Its {stickies === 1 ? 'sticky stays' : stickies + ' stickies stay'} on your board, under its old name.</p>}
            <DeleteAsk what={'chapter ' + num + (group.title ? ', ' + group.title + ',' : '')} words={group.words} later={num < (groups[groups.length - 1].num as number)}
              onCancel={() => setSure(false)} onDelete={async () => { const err = await remove(); if (!err) close(); return err; }} />
          </>
        )}
        {error && <p class="error">{error}</p>}
      </div>
    </>
  );
}
