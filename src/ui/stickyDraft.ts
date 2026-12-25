// The saving both sticky pages share (the board, and a chapter's beats as stickies): what changes is kept on the device
// at once and goes to the vault a moment later, merged with what changed elsewhere, like the chapter plan.
import { useEffect, useRef, useState } from 'preact/hooks';
import { holdOpen, isUnsaved, loadDrafts, putDraft, type Draft } from '../lib/drafts.ts';
import type { NoteRecord, VaultSource } from '../lib/types.ts';
import { saveDraft } from '../vault/words.ts';

const QUIET_MS = 1500;

export function useStickyDraft({ source, canSave, first, onSaved }: {
  source: VaultSource; canSave: boolean; first: () => Draft; onSaved: (n: NoteRecord) => void;
}) {
  const [d, setD] = useState<Draft>(first);
  const ref = useRef(d);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState('');
  const quiet = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  const gone = useRef(false);

  const put = (n: Draft) => { ref.current = n; setD(n); putDraft(source.key, n.path, isUnsaved(n) || n.pending ? n : null); };
  const later = () => {
    if (quiet.current) clearTimeout(quiet.current);
    quiet.current = setTimeout(() => { quiet.current = null; save(); }, QUIET_MS);
  };
  const save = async () => {
    const cur = ref.current;
    if (!isUnsaved(cur) || !canSave) return;
    if (busy.current) { later(); return; }
    if (!navigator.onLine) { put({ ...cur, pending: true }); return; }
    busy.current = true;
    setState('saving');
    try {
      const r = await saveDraft(source, cur, new Date());
      if (gone.current) {
        // The page was left while this went up: forget the device's copy only if nothing newer was typed elsewhere.
        const still = loadDrafts(source.key)[cur.path];
        if (still && still.body === cur.body) putDraft(source.key, cur.path, null);
        onSaved(r.note);
        return;
      }
      const now = ref.current;
      // A save that merged in someone else's change holds more than this page shows: with no sha to match, the page
      // reads the note again as soon as nothing here waits.
      put({ ...now, baseSha: r.merged ? '' : r.note.sha, baseBody: cur.body, pending: false, error: undefined, create: undefined });
      setState('saved');
      setError('');
      onSaved(r.note);
    } catch (e) {
      if (gone.current) return; // Kept on the device as waiting; the next sync sends it.
      if ((e as { status?: number }).status === 0) { put({ ...ref.current, pending: true }); setState('idle'); }
      else { setState('error'); setError((e as Error).message); }
    } finally { busy.current = false; }
  };
  const change = (body: string) => {
    if (body === ref.current.body) return;
    put({ ...ref.current, body, updatedAt: new Date().toISOString() });
    setState('idle');
    later();
  };
  // While the page is open the app's own sending of waiting words leaves this note to it; on the way out what is not
  // saved yet is handed over, and sent on the next sync.
  useEffect(() => {
    const letGo = holdOpen(ref.current.path);
    return () => {
      if (quiet.current) clearTimeout(quiet.current);
      const cur = ref.current;
      letGo();
      gone.current = true;
      if (isUnsaved(cur)) { putDraft(source.key, cur.path, { ...cur, pending: true }); if (!busy.current) save(); }
    };
  }, []);
  const said = state === 'saving' ? 'Saving…' : state === 'error' ? '' : isUnsaved(d) ? (d.pending ? 'Waiting for the connection' : 'Not saved yet') : state === 'saved' ? 'Saved' : '';
  return { d, ref, put, save, change, said, error };
}
