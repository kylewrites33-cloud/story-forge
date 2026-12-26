// Gull's frame (2026-12-17): which vault, the books, and the vault read again every half minute so what Kyle writes in
// Sparrow shows here too. Gull keeps no copy of the book: it reads the same vault with the same key (the same site, so
// the key Kyle pasted in Sparrow is already here) and saves through Sparrow's own saving system (src/vault). What waits
// to save waits in the app's own outbox and drafts, so whichever app is open next sends it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { readSnapshot } from '../lib/cache.ts';
import { DemoSource } from '../lib/demo-source.ts';
import { GitHubSource } from '../lib/github.ts';
import { parseSchema } from '../lib/schema.ts';
import { isConnected, loadSettings, replacesKey, saveSettings, type Settings } from '../lib/settings.ts';
import { sync } from '../lib/sync.ts';
import type { BookEntry, DeviceFile, NoteRecord, Snapshot, VaultSource } from '../lib/types.ts';
import { foldSaved, overlayActions } from '../vault/apply.ts';
import { add, alone, loadOutbox, saveOutbox, settle } from '../vault/outbox.ts';
import { filesAction, newId, textAction, wordsAction, type Action } from '../vault/ops.ts';
import { pushAll } from '../vault/push.ts';
import type { TextChange } from '../vault/text.ts';
import { readJson, writeJson, PREF } from '../lib/prefs.ts';
import { BookScreen } from './BookScreen.tsx';
import { GullMark } from './Mark.tsx';
import { readPlace, placeHref, type Place } from './place.ts';
import { boxCandidates, boxName, boxSetNote, boxSetPath } from './data.ts';
import { isBoxSet } from '../lib/epub.ts';
import type { VaultIndex } from '../lib/types.ts';

function makeSource(s: Settings): VaultSource {
  return isConnected(s) ? new GitHubSource(s) : new DemoSource();
}

/** Saves Gull made itself and has not sent: it sends only these, so it never sends one of Sparrow's twice. */
const mine = (key: string): string[] => { const v = readJson(PREF.gullMine + key); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; };
const setMine = (key: string, ids: string[]) => writeJson(PREF.gullMine + key, ids.length ? ids : null);

export function GullApp({ fromLink }: { fromLink: Settings | null }) {
  // A link's key is taken at once on a device with no key, or when it is the key the device already has. A different
  // one is only taken when Kyle says so (2026-12-26), so no link can swap his vault for another without asking.
  const [asked] = useState<Settings | null>(() => (fromLink && replacesKey(loadSettings(), fromLink) ? fromLink : null));
  const [askOpen, setAskOpen] = useState(Boolean(asked));
  const [settings] = useState<Settings>(() => (fromLink && !asked ? saveSettings(fromLink) : loadSettings()));
  const source = useMemo(() => makeSource(settings), [settings]);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const snapRef = useRef<Snapshot | null>(null);
  snapRef.current = snap;
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [outbox, setOutboxState] = useState<Action[]>(() => loadOutbox(source.key));
  const [place, setPlace] = useState<Place>(() => readPlace(location.hash));
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const on = () => setPlace(readPlace(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const running = useRef<Promise<void> | null>(null);
  const runSync = useCallback(async () => {
    if (running.current) return running.current;
    const run = (async () => {
      setSyncing(true);
      try {
        const cur = snapRef.current && snapRef.current.key === source.key ? snapRef.current : await readSnapshot(source.key).catch(() => null);
        if (cur && !snapRef.current) { snapRef.current = cur; setSnap(cur); }
        const next = await sync(source, cur);
        snapRef.current = next;
        setSnap(next);
        setOutboxState(loadOutbox(source.key));
        setError(null);
      } catch (e) {
        setError(navigator.onLine ? (e as Error).message : null);
      } finally {
        setSyncing(false);
        running.current = null;
      }
    })();
    running.current = run;
    return run;
  }, [source]);

  /** Send the saves Gull made that still wait (after time offline), oldest first. */
  const sendMine = useCallback(() => alone(source.key, async () => {
    // One tab sends at a time (2026-12-26): Sparrow, open beside Gull, may be sending the same waiting list.
    const ids = mine(source.key);
    if (!ids.length || !navigator.onLine || !source.commit) return;
    const list = loadOutbox(source.key).filter((a) => ids.indexOf(a.id) >= 0);
    if (!list.length) { setMine(source.key, []); return; }
    const cur = snapRef.current;
    const res = await pushAll(source, list, { known: cur ? cur.index.notes : undefined });
    saveOutbox(source.key, settle(loadOutbox(source.key), res.done, res.failed, res.renames));
    setMine(source.key, mine(source.key).filter((id) => res.done.indexOf(id) < 0 && !res.failed[id]));
    setOutboxState(loadOutbox(source.key));
    if (cur && (res.saved.length || res.removed.length)) {
      const next = { ...cur, index: foldSaved(cur.index, res.saved, parseSchema(cur.schemaText), res.removed, res.texts) };
      snapRef.current = next;
      setSnap(next);
    }
    if (res.error) setError('Something did not save: ' + res.error);
  }), [source]);
  // A change Sparrow made in another tab shows here at once.
  useEffect(() => {
    const changed = (e: StorageEvent) => { if (!e.key || e.key.indexOf('outbox') >= 0) setOutboxState(loadOutbox(source.key)); };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [source]);

  useEffect(() => {
    void runSync().then(sendMine);
    // What Kyle writes in Sparrow shows here within half a minute while Gull is open.
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) void runSync(); }, 30000);
    const back = () => { setOnline(true); void sendMine().then(runSync); };
    const gone = () => setOnline(false);
    const seen = () => { if (document.visibilityState === 'visible' && navigator.onLine) void runSync(); };
    window.addEventListener('online', back);
    window.addEventListener('offline', gone);
    document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(timer); window.removeEventListener('online', back); window.removeEventListener('offline', gone); document.removeEventListener('visibilitychange', seen); };
  }, [runSync, sendMine]);

  const schema = useMemo(() => (snap ? parseSchema(snap.schemaText) : null), [snap && snap.schemaText]);
  // The vault as Kyle should see it: with every change still waiting to save, Sparrow's and Gull's.
  const index = useMemo(() => (snap && schema ? overlayActions(snap.index, outbox, schema) : null), [snap, outbox, schema]);

  /** Changes to notes' words (a page of matter, the look, the book's details): they show at once, wait in the app's own
   * outbox, and go up straight away when the connection is there. Answers a plain sentence when they did not save. */
  const sendAction = useCallback(async (action: Action): Promise<string | null> => {
    saveOutbox(source.key, add(loadOutbox(source.key), action));
    setOutboxState(loadOutbox(source.key));
    if (!source.commit) return null;
    setMine(source.key, mine(source.key).concat(action.id));
    if (!navigator.onLine) return null;
    await sendMine();
    const left = loadOutbox(source.key).find((a) => a.id === action.id);
    return left ? (left.error || 'It is kept on this device and saves when the connection is back.') : null;
  }, [source, sendMine]);
  const sendText = useCallback((changes: { path: string; change: TextChange }[]) => sendAction(textAction(changes)), [sendAction]);
  /** New words for several scenes at once (Find and replace, 2026-12-19), as one save: each merged line by line with
   * what changed elsewhere since, as the writing box saves. */
  // Scene words never wait in the outbox (a scene's words wait as the writing box's drafts), so this needs the
  // connection, as a picture does.
  const sendScenes = useCallback(async (changes: { path: string; was: string; body: string }[]): Promise<string | null> => {
    if (!source.commit) return 'Replacing works once Gull is connected to your vault.';
    if (!navigator.onLine) return 'Replacing needs the connection. Try again when you are back online.';
    const now = new Date();
    const id = newId(now);
    const ops = changes.flatMap((c) => wordsAction(c.path, { baseBody: c.was, body: c.body, target: null }, [], now).ops);
    const cur = snapRef.current;
    const res = await pushAll(source, [{ id, at: now.toISOString(), ops }], { known: cur ? cur.index.notes : undefined });
    if (res.failed[id] || res.error) return 'The replace did not save: ' + (res.failed[id] || res.error);
    const after = snapRef.current;
    if (after && (res.saved.length || res.removed.length)) {
      const next = { ...after, index: foldSaved(after.index, res.saved, parseSchema(after.schemaText), res.removed, res.texts) };
      snapRef.current = next;
      setSnap(next);
    }
    return null;
  }, [source]);

  /** Pictures for the look (a heading picture, a logo, an ornament): saved at once, as Sparrow saves a cover. A picture
   * never waits on the device (too big for the small store the waiting saves live in), so it needs the connection.
   * Answers a plain sentence when it did not save. */
  const sendFiles = useCallback(async (files: DeviceFile[]): Promise<string | null> => {
    if (!source.commit) return 'Pictures can be added once Gull is connected to your vault.';
    if (!navigator.onLine) return 'Adding a picture needs the connection. Try again when you are back online.';
    const action = filesAction(files);
    const res = await pushAll(source, [action], { known: snapRef.current ? snapRef.current.index.notes : undefined });
    if (res.failed[action.id] || res.error) return 'The picture did not save: ' + (res.failed[action.id] || res.error);
    await runSync();
    return null;
  }, [source, runSync]);

  /** A scene the writing box just saved: into the copy on screen at once. */
  const onSaved = useCallback((note: NoteRecord) => {
    const cur = snapRef.current;
    if (!cur) return;
    const next = { ...cur, index: foldSaved(cur.index, [note], parseSchema(cur.schemaText)) };
    snapRef.current = next;
    setSnap(next);
  }, []);

  const book: BookEntry | null = index && place ? index.books.find((b) => b.folder === place.book) || null : null;
  useEffect(() => { document.title = book ? book.title + ' · Gull' : 'Gull'; }, [book && book.title]);

  return (
    <div class="gull">
      {!isConnected(settings) && <KeyForm />}
      {error && <p class="gull-banner error" role="alert">{error} <button type="button" class="link" onClick={() => { setError(null); void runSync(); }}>Try again</button></p>}
      {asked && askOpen && <p class="gull-banner" role="alert">This link carries a different key from the one on this device.{' '}
        <button type="button" class="link" onClick={() => { saveSettings(asked); location.reload(); }}>Use the new key</button>{' '}
        <button type="button" class="link" onClick={() => setAskOpen(false)}>Keep mine</button></p>}
      {!index || !schema ? (
        <div class="gull-loading"><GullMark size={56} /><p>{syncing ? 'Opening your books…' : 'Gull could not read the vault yet.'}</p></div>
      ) : book ? (
        <BookScreen key={book.folder} source={source} schema={schema} index={index} book={book} part={place ? place.part : ''}
          online={online} syncing={syncing} onSync={runSync} sendText={sendText} sendScenes={sendScenes} sendFiles={sendFiles} onSaved={onSaved} />
      ) : (
        <Books index={index} books={index.books} syncing={syncing} missing={Boolean(place)} sendText={sendText} />
      )}
    </div>
  );
}

function Books({ index, books, syncing, missing, sendText }: { index: VaultIndex; books: BookEntry[]; syncing: boolean; missing: boolean; sendText: (changes: { path: string; change: TextChange }[]) => Promise<string | null> }) {
  const series = useMemo(() => {
    const out: { name: string; folder: string; books: BookEntry[] }[] = [];
    books.forEach((b) => {
      let s = out.find((x) => x.name === b.seriesName);
      if (!s) { s = { name: b.seriesName, folder: b.seriesFolder, books: [] }; out.push(s); }
      s.books.push(b);
    });
    out.forEach((s) => s.books.sort((a, b) => (a.number ?? 999) - (b.number ?? 999)));
    return out;
  }, [books]);
  return (
    <main class="gull-books">
      <header class="gull-books-head"><GullMark size={44} /><div><h1>Gull</h1><p class="hint">Make the book: its pages, its look and its files. The words are the same ones you write in Sparrow.</p></div></header>
      {missing && <p class="error">That book is not in the vault any more. Pick one below.</p>}
      {series.map((s) => (
        <section key={s.name}>
          <h2>{s.name}</h2>
          <ul class="gull-book-list">
            {s.books.map((b) => (
              <li key={b.folder}>
                <a href={placeHref(b.folder)}>
                  <span class="t">{b.title}</span>
                  <span class="hint">{isBoxSet(index, b) ? 'Box set · ' : b.number != null ? 'Book ' + b.number + ' · ' : ''}{b.stage}</span>
                </a>
              </li>
            ))}
          </ul>
          <NewBoxSet index={index} seriesName={s.name} seriesFolder={s.folder} sendText={sendText} />
        </section>
      ))}
      {!books.length && <p class="hint">{syncing ? 'Reading the vault…' : 'There are no books in this vault yet.'}</p>}
      <p class="hint"><a href="../">Back to Sparrow</a></p>
    </main>
  );
}

/** "+ Box set" under a series (2026-12-19): pick its books, name it, and Gull makes it a Book.md of its own. */
function NewBoxSet({ index, seriesName, seriesFolder, sendText }: { index: VaultIndex; seriesName: string; seriesFolder: string; sendText: (changes: { path: string; change: TextChange }[]) => Promise<string | null> }) {
  const all = boxCandidates(index, seriesFolder);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [named, setNamed] = useState(false);
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  if (all.length < 2) return null;
  const chosen = all.filter((b) => picked.indexOf(b.path) >= 0);
  const title = named ? name : boxName(seriesName, chosen);
  const start = () => { const main = all.filter((b) => !index.notes[b.path] || !index.notes[b.path].data.bonus); setPicked((main.length > 1 ? main : all).map((b) => b.path)); setNamed(false); setSaid(null); setOpen(true); };
  const make = async () => {
    const t = title.trim();
    if (!t || chosen.length < 1) return;
    const path = boxSetPath(seriesFolder, t);
    if (index.notes[path]) { setSaid({ error: true, text: 'There is already a box set called ' + t + '. Give this one another name.' }); return; }
    const first = index.notes[chosen[0].path];
    const author = first && typeof first.data.author === 'string' ? first.data.author : '';
    const problem = await sendText([{ path, change: { what: 'boxset', values: {}, start: boxSetNote(seriesName, t, chosen, author), name: t } }]);
    if (problem) { setSaid({ error: true, text: problem }); return; }
    setOpen(false);
    location.hash = placeHref(path.replace(/\/Book\.md$/, ''));
  };
  if (!open) return <button type="button" class="link gull-add-link" onClick={start}>+ Box set</button>;
  return (
    <form class="gull-boxset" onSubmit={(e) => { e.preventDefault(); void make(); }}>
      <p class="hint">A box set is one file with several books in it. Each book in it is made from its own chapters, so it is never out of date.</p>
      <fieldset>
        <legend>Books in it</legend>
        {all.map((b) => (
          <label key={b.path} class="gull-check-row">
            <input type="checkbox" checked={picked.indexOf(b.path) >= 0} onChange={(e) => { const on = (e.target as HTMLInputElement).checked; setPicked(on ? picked.concat(b.path) : picked.filter((p) => p !== b.path)); }} />
            <span>{(b.number != null ? 'Book ' + b.number + ': ' : '') + b.title}</span>
          </label>
        ))}
      </fieldset>
      <label class="gull-field"><span>Its title</span><input value={title} onInput={(e) => { setName((e.target as HTMLInputElement).value); setNamed(true); }} /></label>
      <p class="buttons">
        <button type="submit" class="primary" disabled={!chosen.length || !title.trim()}>Make the box set</button>
        <button type="button" class="link" onClick={() => setOpen(false)}>Cancel</button>
      </p>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
    </form>
  );
}

/** Where Gull has no key (its own home-screen icon keeps its own storage on an iPad): the key Kyle uses in Sparrow,
 * pasted once, as in Sparrow's Settings. Opened from Sparrow, Gull already has it. */
function KeyForm() {
  const [key, setKey] = useState('');
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const save = async () => {
    const s = { ...loadSettings(), token: key.trim() };
    if (!s.token) return;
    setSaid({ error: false, text: 'Checking your key with GitHub…' });
    try {
      await new GitHubSource(s).test();
    } catch (e) {
      if (navigator.onLine) { setSaid({ error: true, text: (e as Error).message }); return; }
    }
    saveSettings(s);
    location.reload();
  };
  return (
    <form class="gull-banner gull-key" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <span>This is the demo book. To open your own books here, paste the key you use in Sparrow (or open Gull from Sparrow's Book details).</span>
      <input type="password" value={key} placeholder="Your GitHub key" aria-label="Your GitHub key" autocomplete="off" onInput={(e) => setKey((e.target as HTMLInputElement).value)} />
      <button type="submit" class="primary" disabled={!key.trim()}>Use this key</button>
      {said && <span class={said.error ? 'error' : 'hint'} role="status">{said.text}</span>}
    </form>
  );
}
