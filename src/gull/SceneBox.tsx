// One scene's words in Gull, in Sparrow's own writing box (src/write), saved into the same scene note by Sparrow's own
// saving system (src/vault/words.ts): what changed elsewhere is merged in, and where both changed the same lines Kyle's
// newest typing wins and the other version is kept as a copy. Kept on the device as he types (the app's drafts), so
// nothing is lost offline, and Sparrow sends it if it is opened first.
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { isUnsaved, loadDrafts, openDraft, putDraft, type Draft } from '../lib/drafts.ts';
import { splitLead } from '../lib/lead.ts';
import type { NoteRecord, VaultSource } from '../lib/types.ts';
import { saveDraft } from '../vault/words.ts';
import type { EditorCommands } from '../write/prose.ts';
import { ProseEditor } from '../write/ProseEditor.tsx';

const offline = (e: unknown) => !navigator.onLine || (e as { status?: number }).status === 0;

export type SaveState = 'saved' | 'typing' | 'saving' | 'device' | 'error';

export function SceneBox({ source, note, label, onLive, onCaret, onSaved, onState, commands }: {
  source: VaultSource;
  note: NoteRecord;
  label: string;
  /** The scene's words as they are now, for the preview. */
  onLive: (path: string, body: string) => void;
  /** Where the cursor is, in characters of the scene's words. */
  onCaret: (path: string, body: string, offset: number) => void;
  onSaved: (note: NoteRecord) => void;
  onState: (path: string, state: SaveState, message?: string) => void;
  /** Filled in with the box's commands, for the jump from the preview. */
  commands: (path: string, c: { current: EditorCommands | null }, lead: number) => void;
}) {
  const [draft, setDraftState] = useState<Draft>(() => openDraft(note, loadDrafts(source.key)[note.path], new Date()));
  const ref = useRef(draft);
  // Remounts the box with other words: a newer version from elsewhere while Kyle had not typed, or lines merged in.
  const [gen, setGen] = useState(0);
  const cmds = useRef<EditorCommands | null>(null);
  const timer = useRef(0);
  const saving = useRef(false);
  const setDraft = useCallback((d: Draft) => { ref.current = d; setDraftState(d); putDraft(source.key, d.path, d); }, [source]);

  const save = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current);
    const d = ref.current;
    if (!isUnsaved(d)) return;
    if (!source.commit) { onState(d.path, 'device', 'The demo book keeps your words until the page reloads.'); return; }
    if (!navigator.onLine) { setDraft({ ...d, pending: true }); onState(d.path, 'device'); return; }
    if (saving.current) { timer.current = window.setTimeout(() => void save(), 1500); return; }
    saving.current = true;
    onState(d.path, 'saving');
    try {
      const r = await saveDraft(source, d, new Date());
      onSaved(r.note);
      const now = ref.current;
      const typed = now.body !== d.body;
      const next: Draft = { ...now, baseSha: r.note.sha, baseBody: r.merged && !typed ? r.note.body : d.body, body: r.merged && !typed ? r.note.body : now.body, pending: false, error: undefined, freshHeadline: undefined };
      if (r.merged && !typed) setGen((g) => g + 1);
      if (isUnsaved(next)) setDraft(next); else { ref.current = next; setDraftState(next); putDraft(source.key, d.path, null); }
      onState(d.path, isUnsaved(next) ? 'typing' : 'saved', r.clash ? 'This scene had also changed somewhere else, on lines you changed too. Your lines are saved; the other version is kept as a copy.'
        : r.merged ? 'This scene had also changed somewhere else. Both sets of changes are saved.' : undefined);
    } catch (e) {
      if (offline(e)) { setDraft({ ...ref.current, pending: true }); onState(d.path, 'device'); }
      else { setDraft({ ...ref.current, error: (e as Error).message }); onState(d.path, 'error', (e as Error).message); }
    } finally {
      saving.current = false;
    }
  }, [source, onSaved, onState, setDraft]);

  // A newer version of the scene arrived (Sparrow, another device, the team) while Kyle has nothing unsaved here: show it.
  useEffect(() => {
    const d = ref.current;
    if (note.sha === d.baseSha || isUnsaved(d) || saving.current) return;
    const fresh = openDraft(note, undefined, new Date());
    ref.current = fresh;
    setDraftState(fresh);
    setGen((g) => g + 1);
    onLive(note.path, note.body);
  }, [note.sha]);

  // Saved when Kyle leaves the chapter, puts the app away or closes it.
  useEffect(() => {
    const away = () => { if (document.visibilityState === 'hidden') void save(); };
    document.addEventListener('visibilitychange', away);
    window.addEventListener('pagehide', away);
    return () => { document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', away); void save(); };
  }, [save]);

  const { lead, text } = splitLead(draft.body);
  useEffect(() => { commands(note.path, cmds, lead.length); });
  return (
    <ProseEditor key={gen} value={text} label={label} commands={cmds}
      onChange={(t) => {
        const d = { ...ref.current, body: lead + t, updatedAt: new Date().toISOString() };
        setDraft(d);
        onLive(d.path, d.body);
        onState(d.path, 'typing');
        clearTimeout(timer.current);
        // Saved after a short pause in the typing, as Sparrow saves.
        timer.current = window.setTimeout(() => void save(), 2500);
      }}
      onCaret={(n) => onCaret(note.path, ref.current.body, n + lead.length)} />
  );
}
