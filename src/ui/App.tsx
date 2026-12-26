import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { readSnapshot, writeSnapshot, clearSnapshots } from '../lib/cache.ts';
import { builtInSchemaText, DemoSource } from '../lib/demo-source.ts';
import { timeAgo } from '../lib/format.ts';
import { GitHubSource } from '../lib/github.ts';
import { CONFIG_PATH, parseSchema } from '../lib/schema.ts';
import { isConnected, loadSettings, saveSettings, type Settings } from '../lib/settings.ts';
import { sync } from '../lib/sync.ts';
import type { Decision } from '../lib/ideas.ts';
import { rocketFile, rocketProblem } from '../lib/market.ts';
import type { NewTask } from '../lib/tasks.ts';
import { type NewTodo } from '../lib/todos.ts';
import { kindsFrom } from '../team/kinds.ts';
import { NO_WATCH, openAsk, watchStep, type Take } from '../team/asks.ts';
import { defaultJobTitle, jobLabel, jobNotes, type NewJob } from '../lib/jobs.ts';
import { orderBetween, safeTitle } from '../lib/scenes.ts';
import { chapterTitleEdits } from '../lib/chapters.ts';
import { defaultAuthor, fileBase64, manuscriptPath, manuscriptProblem } from '../lib/books.ts';
import { jobAsk } from '../lib/jobs.ts';
import { moveDrafts, putDraft } from '../lib/drafts.ts';
import type { BookEntry, DeviceFile, NoteRecord, Schema, Snapshot, VaultIndex, VaultSource } from '../lib/types.ts';
import { activeBook } from '../lib/vault-index.ts';
import { flushDrafts, loadNotice, pendingCount, saveNotice } from '../lib/drafts.ts';
import { saveDraft as saveWritten } from '../vault/words.ts';
import type { Choice } from '../vault/choice.ts';
import { foldSaved, overlayActions } from '../vault/apply.ts';
import type { MakerName, Payloads } from '../vault/makers.ts';
import { chaptersAction, deleteAction, choiceAction, createAction, draftAction, filesAction, knownFiles, marksAction, newId, restoreAction, textAction, type Action } from '../vault/ops.ts';
import { changeRecord, type TextChange } from '../vault/text.ts';
import { logPath, type LogItem } from '../lib/pomodoro.ts';
import { add, alone, landedOf, loadLanded, loadOutbox, mergeSeen, rawOutbox, saveLanded, saveOutbox, settle, waitingCount, waitingOf } from '../vault/outbox.ts';
import { pushAction, pushAll, type Pushed } from '../vault/push.ts';
import { replyAction } from '../team/reply.ts';
import { Shell } from './Shell.tsx';
import { rewriteDone, rewriteProgress } from '../lib/rewrite.ts';
import { barTitle, folderOf, pageOf, tellingOf } from '../app/pages.ts';
import { APP_SCREENS, BOOK_SCREENS, WRITE_SCREENS, type Actions, type AppBase, type AppCtx } from '../app/screens.tsx';
import { href, useRoute } from '../app/route.ts';
import { coverFiles, coverProblem } from '../lib/covers.ts';
import { noteRecent } from '../lib/home.ts';
import { PomodoroTimer } from './Pomodoro.tsx';
import { loadPhoneReport, PhoneNotice, savePhoneReport } from './PhoneNotice.tsx';
import { applyPhoneNotes, phoneWritingFor, waitingPhoneNotes, type PhoneResult } from '../vault/phone.ts';
import { type ChangeStatus } from '../lib/changes.ts';
import { chatJob, isThread, nextChatThread } from '../lib/chat.ts';
import { pageContext } from '../lib/context.ts';
import { TeamSide } from './Chat.tsx';
import type { NewNote } from '../lib/notes.ts';
import { recipeName, type RecipeFields } from '../lib/recipes.ts';
import { WORKFLOW_PATH } from '../lib/workflow.ts';
import { type NewResult } from '../lib/flow.ts';
import { toNumber } from '../lib/links.ts';
import { propText } from '../lib/props.ts';

function makeSource(s: Settings): VaultSource {
  return isConnected(s) ? new GitHubSource(s) : new DemoSource();
}

export function App() {
  const route = useRoute();
  const routeRef = useRef(route);
  routeRef.current = route;
  const [settings, setSettings] = useState(loadSettings);
  const source = useMemo(() => makeSource(settings), [settings]);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What happened when writing that waited on this device met changes made elsewhere. It stays until Kyle closes it,
  // even across a reload, because it may come while he is on a writing screen.
  const [notice, setNoticeState] = useState<string | null>(() => loadNotice(source.key));
  const setNotice = useCallback((n: string | null) => { setNoticeState(n); saveNotice(source.key, n); }, [source]);
  // What was done with Kyle's choices from his phone (src/vault/phone.ts): it stays until he presses OK, like the notice.
  const [phoneReport, setPhoneReportState] = useState<PhoneResult[] | null>(() => loadPhoneReport(source.key));
  const setPhoneReport = useCallback((r: PhoneResult[] | null) => { setPhoneReportState(r); savePhoneReport(source.key, r); }, [source]);
  useEffect(() => { setPhoneReportState(loadPhoneReport(source.key)); }, [source]);
  const [online, setOnline] = useState(navigator.onLine);
  const [, tick] = useState(0);
  const snapRef = useRef<Snapshot | null>(null);
  snapRef.current = snap;
  // The outbox: what Kyle has done that the vault does not have yet (src/vault).
  const [outbox, setOutboxState] = useState<Action[]>(() => loadOutbox(source.key));
  const outboxRef = useRef<Action[]>(outbox);
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const schemaRef = useRef<Schema | null>(null);
  const lastOpened = useRef('');

  // What this tab last knew the device to hold. Gull, or a second Sparrow tab, keeps its waiting changes in the same
  // list, so before the list is read here it is checked against the device and the other tab's changes are taken in
  // (2026-12-26; before, a choice made here wrote this tab's older list over a change Gull had waiting).
  const seenRaw = useRef('');
  const seenIds = useRef<string[]>([]);
  const noteSeen = (key: string, list: Action[]) => {
    const raw = rawOutbox(key);
    // Only what the device really took counts as seen: when it would not store the list, the IDs stay as they were.
    if (raw === (list.length ? JSON.stringify(list) : '')) seenIds.current = list.map((a) => a.id);
    seenRaw.current = raw;
  };
  /** The waiting list, with whatever another open tab has added or sent since this one last looked. */
  const box = useCallback((): Action[] => {
    const key = sourceRef.current.key;
    if (rawOutbox(key) === seenRaw.current) return outboxRef.current;
    const stored = loadOutbox(key);
    const merged = mergeSeen(outboxRef.current, seenIds.current, stored);
    outboxRef.current = merged;
    seenRaw.current = rawOutbox(key);
    seenIds.current = stored.map((a) => a.id);
    setOutboxState(merged);
    return merged;
  }, []);
  const setOutbox = useCallback((list: Action[]) => {
    outboxRef.current = list;
    setOutboxState(list);
    saveOutbox(source.key, list);
    noteSeen(source.key, list);
  }, [source]);
  // Another tab changed the list: show it here at once, and again when this tab comes back to the front.
  useEffect(() => {
    const changed = (e: StorageEvent) => { if (!e.key || e.key.indexOf('outbox') >= 0) box(); };
    const front = () => { if (document.visibilityState === 'visible') box(); };
    window.addEventListener('storage', changed);
    document.addEventListener('visibilitychange', front);
    return () => { window.removeEventListener('storage', changed); document.removeEventListener('visibilitychange', front); };
  }, [box]);
  /** Put choices that belong together in the outbox as one action: they go up as one save. */
  const act = useCallback((choices: Choice[]) => {
    if (choices.length) setOutbox(add(box(), choiceAction(choices)));
  }, [setOutbox]);

  useEffect(() => { setOutbox(loadOutbox(source.key)); }, [source, setOutbox]);

  /** A new note (or several of one kind) as an action, with the ID it will most likely get. Throws a plain sentence
   * when what Kyle typed cannot make a note. */
  const planned = useCallback(<K extends MakerName>(name: K, payload: Payloads[K] | Payloads[K][]): Action => {
    const cur = snapRef.current;
    if (!cur) throw new Error('Press Sync first.');
    return createAction(name, payload, knownFiles(cur.index, box()));
  }, []);
  /** Put a new note in the outbox: it shows at once and is saved when the connection allows. */
  const create = useCallback(<K extends MakerName>(name: K, payload: Payloads[K] | Payloads[K][]): Action => {
    const action = planned(name, payload);
    setOutbox(add(box(), action));
    return action;
  }, [planned, setOutbox]);

  /** Write the saved copy to the device. What went up before this is in it now, so it leaves the list kept for the
   * moment between a save and this write (outbox.ts, loadLanded). */
  const persist = useCallback(async (s: Snapshot) => {
    const ids = loadLanded(s.key).map((a) => a.id);
    await writeSnapshot(s);
    if (ids.length) saveLanded(s.key, loadLanded(s.key).filter((a) => ids.indexOf(a.id) < 0));
  }, []);
  // Writing the saved copy copies the whole vault, so after the outbox goes up it is written once things go quiet, not
  // once for each save (Keep after Keep in the Edit room), and at once when the app is put away.
  const snapTimer = useRef(0);
  const writeSnapNow = useCallback(() => {
    if (!snapTimer.current) return;
    clearTimeout(snapTimer.current);
    snapTimer.current = 0;
    if (snapRef.current) void persist(snapRef.current);
  }, [persist]);
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') writeSnapNow(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', writeSnapNow);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', writeSnapNow); writeSnapNow(); };
  }, [writeSnapNow]);

  /** Put notes the app just saved into the saved copy, so every screen shows them before the next sync. `soon` is for
   * the outbox: the copy on the device is written once things go quiet. Anything else (writing) is written at once. */
  const foldNotes = useCallback(async (saved: NoteRecord[], soon = false, removed: string[] = [], texts: Record<string, { sha: string; text: string }> = {}) => {
    const cur = snapRef.current;
    if ((!saved.length && !removed.length && !Object.keys(texts).length) || !cur || cur.key !== source.key) return;
    const next = { ...cur, index: foldSaved(cur.index, saved, schemaRef.current, removed, texts) };
    snapRef.current = next;
    setSnap(next);
    clearTimeout(snapTimer.current);
    snapTimer.current = 0;
    if (soon) snapTimer.current = window.setTimeout(writeSnapNow, 1500);
    else await persist(next);
  }, [source, writeSnapNow, persist]);

  // One lane for sending the outbox up and for reading the vault down, so the two never cross: a sync that started
  // before a save landed could otherwise finish after it and put the older note back on the screen until the next sync.
  // A call while one of its kind waits to start joins it; nothing waits more than 25 seconds on a call that hangs.
  const lane = useRef<Promise<unknown>>(Promise.resolve());
  const waitingRuns = useRef<{ [kind: string]: Promise<unknown> | undefined }>({});
  const inLane = useCallback(<T,>(kind: string, job: () => Promise<T>): Promise<T> => {
    const joined = waitingRuns.current[kind] as Promise<T> | undefined;
    if (joined) return joined;
    let timer = 0;
    const before = Promise.race([lane.current, new Promise((r) => { timer = window.setTimeout(r, 25000); })]);
    const run = before.then(() => { clearTimeout(timer); waitingRuns.current[kind] = undefined; return job(); });
    waitingRuns.current[kind] = run;
    lane.current = run.catch(() => undefined);
    return run;
  }, []);
  // Another vault: a call for it must not join a run that was waiting for the old one. The lane itself carries on, so
  // what is still running for the old vault finishes before the new vault's first run starts. (Not at the app's start:
  // a part of the page may already have asked for a push by then, and the lane must keep it in line.)
  const laneSource = useRef(source);
  useEffect(() => { if (laneSource.current !== source) { laneSource.current = source; waitingRuns.current = {}; } }, [source]);

  /** The actions a push has taken and not finished with, by id, and the push that is running. An action must never be in
   * two pushes at once: the second would be made again on top of the first's save, and a change that adds (a note on the
   * workflow, words typed) would land twice. */
  const sending = useRef(new Set<string>());
  const pushing = useRef<Promise<unknown> | null>(null);
  /** Send the outbox to GitHub, one save for each action, then fold the saved notes into the saved copy. */
  const pushNow = useCallback(async (): Promise<string | null> => {
    if (!box().length || !navigator.onLine) return null;
    // One push at a time. A push that hangs holds the next one for 25 seconds at most, and what it took stays its own.
    if (pushing.current) await Promise.race([pushing.current.catch(() => undefined), new Promise((r) => { window.setTimeout(r, 25000); })]);
    const taken: Action[] = [];
    const run = alone(source.key, async (): Promise<string | null> => {
      // Read again now that no other tab is sending: what Gull has just sent is no longer waiting.
      const sent = box().filter((a) => !sending.current.has(a.id));
      if (!sent.length) return null;
      sent.forEach((a) => { sending.current.add(a.id); taken.push(a); });
      const cur = snapRef.current;
      const res = await pushAll(source, sent, { known: cur && cur.key === source.key ? cur.index.notes : undefined });
      if (sourceRef.current !== source) {
        // Kyle pointed the app at another vault while this was saving: settle this vault's own list where it is kept.
        saveOutbox(source.key, settle(loadOutbox(source.key), res.done, res.failed, res.renames));
        return res.error;
      }
      // Only the actions this push handled leave or take a failure; ones Kyle added while it ran wait for the next push.
      const left = settle(box(), res.done, res.failed, res.renames);
      // What went up stays on the device, in its own list, until the saved copy with it in has been written.
      const landed = landedOf(sent, res.done, res.renames);
      if (landed.length) saveLanded(source.key, loadLanded(source.key).concat(landed));
      setOutbox(left);
      if (res.error) setError(res.error);
      // A new note saved under another ID than it was shown with: what Kyle wrote in it follows, and so does the page.
      if (Object.keys(res.renames).length) {
        moveDrafts(source.key, res.renames);
        const at = routeRef.current;
        if ('path' in at && res.renames[at.path]) location.replace(location.hash.replace(encodeURIComponent(at.path), encodeURIComponent(res.renames[at.path])));
      }
      await foldNotes(res.saved, true, res.removed, res.texts);
      if (left.some((a) => !sent.some((x) => x.id === a.id))) setTimeout(() => runFlushRef.current(), 0);
      return res.error;
    });
    pushing.current = run;
    try { return await run; } finally {
      taken.forEach((a) => sending.current.delete(a.id));
      if (pushing.current === run) pushing.current = null;
    }
  }, [source, setOutbox, foldNotes]);
  const runFlush = useCallback((): Promise<string | null> => inLane('push', pushNow).catch((e: Error) => { setError(e.message); return e.message; }), [inLane, pushNow]);
  const runFlushRef = useRef(runFlush);
  runFlushRef.current = runFlush;
  /** Send one action now, without it waiting in the outbox: all of it lands or nothing does, and the answer is known
   * before the page moves on. For a change to chapter numbers (ops.ts says why that never waits). Throws a plain sentence. */
  const sendNow = useCallback((action: Action): Promise<Pushed> => inLane('now ' + action.id, async () => {
    const cur = snapRef.current;
    const res = await pushAction(source, action, { known: cur && cur.key === source.key ? cur.index.notes : undefined });
    await foldNotes(res.saved, false, res.removed, res.texts);
    return res;
  }), [source, inLane, foldNotes]);
  /** Before a chapter is added in the middle, moved or deleted: what waits for this book goes up first. Answers on the
   * team's changes wait by their note's file name, and a new scene or a moved card by its chapter number; those are
   * about to change, so they must be in the vault before that. */
  const beforeRenames = useCallback(async (bookFolder: string) => {
    const inBook = (op: Action['ops'][number]) => op.path.startsWith(bookFolder + '/');
    if (!box().some((a) => a.ops.some(inBook))) return;
    await runFlush();
    const left = box().flatMap((a) => a.ops).filter(inBook);
    if (left.some((op) => op.path.startsWith(bookFolder + '/Changes/'))) throw new Error('Your answers on the team\'s changes have not saved yet. Press Sync, then try again.');
    if (left.some((op) => op.kind === 'create' || (op.kind === 'edit' && op.edit.type === 'choice' && op.edit.choice.decision === 'move'))) {
      throw new Error('Something you added or moved in this book has not saved yet. Press Sync, then try again.');
    }
  }, [runFlush]);

  /** Kyle's choices from his phone (Sparrow Pocket, 2026-11-21; Kyle: "let the phone record my choices, and the ipad
   * apply it when i next open it"; "no send button necessary if its automatic"): with a book's page open, its waiting
   * phone notes are put in through the Edit room's own actions after each sync (src/vault/phone.ts). Runs inside the
   * sync's turn of the lane, so it never crosses a save or a read. */
  // The writing screen's "Put it in" names its book here: phone writing goes in on a writing screen only when Kyle asks.
  const phoneFolder = useRef('');
  const putInPhone = useCallback(async (): Promise<void> => {
    const cur = snapRef.current;
    const folder = folderOf(routeRef.current) || phoneFolder.current;
    const book = cur && folder ? cur.index.books.find((b) => b.folder === folder) : null;
    if (!cur || !book || !source.commit || !waitingPhoneNotes(cur.index, book.folder).length) return;
    const rep = await applyPhoneNotes({
      source, sourceKey: source.key, schema: schemaRef.current, book,
      index: () => (snapRef.current || cur).index,
      waiting: () => box(),
      send: async (actions) => { setOutbox(actions.reduce((list, a) => add(list, a), box())); await pushNow(); },
      fold: (saved) => foldNotes(saved)
    });
    if (!rep) return;
    if (rep.notice) setNotice(rep.notice);
    if (rep.results.length) setPhoneReport((loadPhoneReport(source.key) || []).concat(rep.results));
  }, [source, setOutbox, pushNow, foldNotes, setNotice, setPhoneReport]);

  const runSync = useCallback((): Promise<void> => inLane('sync', async () => {
    if (!navigator.onLine) return;
    setSyncing(true);
    try {
      // The outbox first: a new scene must be in the vault before the words Kyle wrote in it can be saved to it.
      const pushError = await pushNow();
      const written = await flushDrafts(source, source.key, new Date(), undefined, saveWritten);
      await foldNotes(written.saved);
      if (written.notice) setNotice(written.notice);
      const saveError = pushError || written.error;
      const next = await sync(source, snapRef.current && snapRef.current.key === source.key ? snapRef.current : null);
      snapRef.current = next;
      setSnap(next);
      setError(saveError);
      clearTimeout(snapTimer.current);
      snapTimer.current = 0;
      await persist(next);
      await putInPhone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSyncing(false);
    }
  }), [source, inLane, pushNow, foldNotes, setNotice, putInPhone]);

  /** The book's scenes in reading order as Kyle sees them, new ones that still wait included. */
  const scenesShown = useCallback((book: BookEntry): NoteRecord[] => {
    const cur = snapRef.current;
    if (!cur) return [];
    const shown = overlayActions(cur.index, box(), schemaRef.current);
    const b = shown.books.find((x) => x.folder === book.folder) || book;
    return b.scenes.map((p) => shown.notes[p]).filter(Boolean);
  }, []);

  /** Add a scene to a book and open it for writing. It shows at once and is saved when the connection allows
   * (2026-11-11; before, it needed the connection). */
  const onAddScene = useCallback(async (book: BookEntry, chapter: number | null, chapterTitle: string, title: string): Promise<string | null> => {
    const cur = snapRef.current;
    if (!cur) return 'Press Sync first.';
    const scenes = scenesShown(book);
    // After the chapter's last scene, or after the book's last scene for a new chapter.
    const inCh = scenes.filter((n) => chapter != null && n.data.chapter === chapter);
    const prev = inCh.length ? inCh[inCh.length - 1] : chapter == null || !scenes.some((n) => typeof n.data.chapter === 'number' && n.data.chapter > chapter) ? scenes[scenes.length - 1] || null : null;
    const next = prev ? scenes[scenes.indexOf(prev) + 1] || null : scenes[0] || null;
    const s = { bookFolder: book.folder, title, chapter, chapterTitle, order: orderBetween(prev, next), status: 'drafted', body: '' };
    try {
      const made = create('scene', { s, at: new Date().toISOString() });
      runFlush();
      location.hash = href.write(made.ops[0].path);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [runFlush, create, scenesShown]);

  /** New chapters of one scene each after chapter `after` (null: after the book's last chapter; 0: before the first).
   * In the middle of the book, the later chapters move up (Kyle, 2026-10-22). New last chapters show at once and work
   * offline, all in one save; one in the middle needs the connection and is one save with the renumbering (2026-11-11).
   * Answers the first new scene's file. */
  const putChapters = useCallback(async (book: BookEntry, after: number | null, names: string[], status: string): Promise<string> => {
    if (!snapRef.current) throw new Error('Press Sync first.');
    let first = '';
    const at = new Date().toISOString();
    for (let i = 0; i < names.length; i++) {
      const scenes = scenesShown(book);
      const nums = scenes.map((n) => toNumber(n.data.chapter)).filter((n): n is number => n != null);
      const last = nums.length ? Math.max(...nums) : 0;
      const start = after == null || after >= last ? last + 1 : after + 1 + i;
      const one = (chapter: number, name: string, prev: NoteRecord | null, next: NoteRecord | null) =>
        ({ bookFolder: book.folder, title: name.trim() || 'Chapter ' + chapter, chapter, chapterTitle: name.trim(), order: orderBetween(prev, next), status, body: '' });
      if (start > last) {
        let prev: NoteRecord | null = scenes[scenes.length - 1] || null;
        const made = create('scene', names.slice(i).map((name, k) => {
          const s = one(start + k, name, prev, null);
          prev = { path: '', sha: '', type: 'scene', data: { order: s.order }, body: '', error: null };
          return { s, at };
        }));
        runFlush();
        return first || made.ops[0].path;
      }
      if (!navigator.onLine) throw new Error('Connect to the internet to add a chapter in the middle of the book: the chapters after it get new numbers.');
      const before = scenes.filter((n) => { const c = toNumber(n.data.chapter); return c != null && c < start; });
      const prev = before[before.length - 1] || null;
      const next = prev ? scenes[scenes.indexOf(prev) + 1] || null : scenes[0] || null;
      // What waits for this book is addressed by file names that are about to change, so it goes up first.
      await beforeRenames(book.folder);
      const scene = planned('scene', { s: one(start, names[i], prev, next), at }).ops[0];
      const res = await sendNow(chaptersAction(book.folder, { type: 'room', after: start - 1 }, 'A new chapter ' + start + ' was added in the Sparrow app.', [scene]));
      first = first || res.renames[scene.path] || scene.path;
    }
    return first;
  }, [runFlush, beforeRenames, create, planned, sendNow, scenesShown]);

  /** Add a chapter from the writing screen's list and open it for writing. */
  const onAddChapter = useCallback(async (book: BookEntry, after: number | null, chapterTitle: string): Promise<string | null> => {
    try {
      location.hash = href.write(await putChapters(book, after, [chapterTitle], 'drafted'));
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [putChapters]);

  /** Add planned chapters from the sticky-notes Chart, staying on it (Kyle, 2026-12-25: "it should be extremely easy to
   * make chapters in that section"). */
  const onPlanChapters = useCallback(async (book: BookEntry, after: number | null, names: string[]): Promise<string | null> => {
    try {
      await putChapters(book, after, names, 'planned');
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [putChapters]);

  /** A card dragged to a new place on the Chapter Grid: give it an order between its new neighbours (and the chapter it went into). */
  const onMove = useCallback((book: BookEntry, path: string, chapter: number | null, chapterTitle: string, before: string | null) => {
    const cur = snapRef.current;
    if (!cur) return;
    const shown = overlayActions(cur.index, box());
    const b = shown.books.find((x) => x.folder === book.folder);
    if (!b) return;
    const rest = b.scenes.filter((p) => p !== path).map((p) => shown.notes[p]).filter(Boolean);
    let prev: NoteRecord | null, next: NoteRecord | null;
    if (before) {
      const at = rest.findIndex((n) => n.path === before);
      next = at >= 0 ? rest[at] : null;
      prev = at > 0 ? rest[at - 1] : null;
    } else {
      const same = (n: NoteRecord) => (chapter == null ? typeof n.data.chapter !== 'number' : n.data.chapter === chapter);
      const inCh = rest.filter(same);
      prev = inCh.length ? inCh[inCh.length - 1] : null;
      next = prev ? rest[rest.indexOf(prev) + 1] || null : null;
    }
    const at = new Date().toISOString();
    const moves: Choice[] = [{ path, decision: 'move', reason: '', at, move: { order: orderBetween(prev, next), chapter, chapterTitle } }];
    // A chapter's title lives on its scenes. If the card that carried it leaves, the next scene in that chapter takes it on.
    const moved = shown.notes[path];
    const oldTitle = moved && typeof moved.data.chapter_title === 'string' ? moved.data.chapter_title : '';
    const oldCh = moved && typeof moved.data.chapter === 'number' ? moved.data.chapter : null;
    if (oldTitle && oldCh != null && oldCh !== chapter) {
      const left = rest.filter((n) => n.data.chapter === oldCh);
      if (left.length && !left.some((n) => n.data.chapter_title)) {
        const heir = left[0];
        const order = typeof heir.data.order === 'number' ? heir.data.order : orderBetween(rest[rest.indexOf(heir) - 1] || null, rest[rest.indexOf(heir) + 1] || null);
        moves.push({ path: heir.path, decision: 'move', reason: '', at, move: { order, chapter: oldCh, chapterTitle: oldTitle } });
      }
    }
    // The move and the name handed on are one action: they save together or not at all.
    act(moves);
    runFlush();
  }, [act, runFlush]);

  /** Save a Publisher Rocket export into the series' Market folder, then sync so the board lists it. */
  const onAddRocket = useCallback(async (book: BookEntry, file: File): Promise<{ error: boolean; text: string }> => {
    const problem = rocketProblem(file.name, file.size);
    if (problem) return { error: true, text: problem };
    if (!navigator.onLine) return { error: true, text: 'Connect to the internet to add a Rocket file.' };
    // One save through the one saving system; a name that is taken gets the next free one at the save.
    try {
      const f = rocketFile(book.seriesFolder, file.name, await file.text());
      const res = await sendNow(filesAction([f]));
      const path = res.renames[f.path] || f.path;
      await runSync();
      return { error: false, text: 'Saved ' + path.slice(path.lastIndexOf('/') + 1) + ' in the vault. Ask the team in the project chat to read it.' };
    } catch (e) {
      return { error: true, text: (e as Error).message };
    }
  }, [runSync, sendNow]);

  /** Add a to-do to the vault's Tasks folder. It shows at once and is saved when the connection allows (2026-11-11). */
  const onAddTask = useCallback(async (t: NewTask): Promise<string | null> => {
    try {
      create('task', { t, at: new Date().toISOString() });
      runFlush();
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [create, runFlush]);

  /** Add a to-do beside the page: a task note in the book's own Tasks folder. It shows at once, offline too. */
  const onAddTodo = useCallback(async (bookFolder: string, t: NewTodo): Promise<string | null> => {
    try {
      create('todo', { book: bookFolder, t, at: new Date().toISOString() });
      runFlush();
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [create, runFlush]);

  /** Ask the team for one piece of work: write a job note into the vault's Jobs folder, then sync so the Jobs screen shows it.
   * A job of the same kind and target that the team has not finished yet is reported instead of made twice. */
  const onJob = useCallback(async (j: NewJob): Promise<{ error: boolean; text: string }> => {
    const cur = snapRef.current;
    // Fill braces may run again while one is waiting: the page only sends asks the team does not have yet.
    const open = cur && j.kind !== 'fill' ? openAsk(jobNotes(overlayActions(cur.index, box(), schemaRef.current)), { kind: j.kind, target: j.target || '', book: j.book || '' }) : null;
    if (open) {
      const s = String(open.data.status || 'requested');
      return { error: false, text: String(open.data.id || 'A job') + ' (' + jobLabel(j.kind).toLowerCase() + (j.target ? ', ' + j.target : '') + ') is already ' + (s === 'running' ? 'being worked on' : 'waiting for the team') + '. See Jobs.' };
    }
    try {
      // The ask is a job note in the outbox (2026-11-11): it shows in Jobs at once and goes up when the connection allows.
      create('job', { j, at: new Date().toISOString() });
      runFlush();
      return { error: false, text: navigator.onLine ? 'Sent to the team. The team picks it up within a few minutes; see Jobs.' : 'Saved on this device. It goes to the team when you are back online; see Jobs.' };
    } catch (e) {
      return { error: true, text: (e as Error).message };
    }
  }, [create, runFlush]);

  /** Send a message in a conversation with the team: one chat job note, shown at once, then a sync in the background.
   * A conversation not started yet ('new') gets the next free chat-NNN. A message may follow one still waiting for a reply. */
  const onChat = useCallback(async (thread: string, words: string, book: string, page = ''): Promise<{ thread: string; book: string } | { error: string }> => {
    const cur = snapRef.current;
    if (!cur) return { error: 'Press Sync first.' };
    // Messages still waiting on the device count, so two new conversations started offline get two names.
    const shown = overlayActions(cur.index, box(), schemaRef.current);
    const t = thread === 'new' ? nextChatThread(shown) : thread;
    if (!isThread(t)) return { error: 'That conversation has no name the team knows. Start a new conversation instead.' };
    const folder = book || (activeBook(shown) || shown.books[0] || { folder: '' }).folder;
    try {
      create('job', { j: chatJob(t, words, folder, page), at: new Date().toISOString() });
      runFlush();
      return { thread: t, book: folder };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [create, runFlush]);

  /** A picture from the device becomes the book's cover: kept full size in the book's Cover/ folder, and a small copy
   * made here is saved as Cover.jpg in the book's folder. */
  const onCover = useCallback(async (book: BookEntry, file: File): Promise<string | null> => {
    const problem = coverProblem(file);
    if (problem) return problem;
    if (!navigator.onLine) return 'Connect to the internet to add a cover.';
    try {
      // The full-size picture and the small copy go up as one save (2026-11-11; before, two).
      await sendNow(filesAction(await coverFiles(book, file)));
      await runSync();
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [runSync, sendNow]);

  /** Files from the device saved as they are, as one save (the Word backup of Export to Word). */
  const onFiles = useCallback(async (files: DeviceFile[]): Promise<void> => { await sendNow(filesAction(files)); }, [sendNow]);

  /** Scenes from a pasted outline, added as planned scenes at the end of the book: one save for all of them, and they
   * show at once (2026-11-11; before, one save each, with the connection). */
  const onAddMany = useCallback(async (book: BookEntry, list: { chapter: number; chapterTitle: string; title: string }[]): Promise<string | null> => {
    const cur = snapRef.current;
    if (!cur) return 'Press Sync first.';
    try {
      const scenes = scenesShown(book);
      let prev: NoteRecord | null = scenes[scenes.length - 1] || null;
      const at = new Date().toISOString();
      create('scene', list.map((x) => {
        const s = { bookFolder: book.folder, title: x.title, chapter: x.chapter, chapterTitle: x.chapterTitle, order: orderBetween(prev, null), status: 'planned', body: '' };
        prev = { path: '', sha: '', type: 'scene', data: { order: s.order }, body: '', error: null };
        return { s, at, why: 'Added from an outline in the Sparrow app.' };
      }));
      runFlush();
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [runFlush, create, scenesShown]);

  const onJobRef = useRef(onJob);
  onJobRef.current = onJob;

  /** A scene card's new title: the file is renamed to match, then the boards sync. */
  const onRename = useCallback(async (note: NoteRecord, title: string): Promise<string | null> => {
    // The new title shows at once and waits with everything else; the save renames the file, and the words kept on
    // the device and what waits for the scene follow it to the new name (2026-11-11; before, it needed the connection).
    const clean = safeTitle(title);
    if (!clean) return 'Give the scene a title first.';
    const id = propText(note, 'id');
    const dest = note.path.slice(0, note.path.lastIndexOf('/')) + '/' + (id ? id + ' ' : '') + clean + '.md';
    const cur = snapRef.current;
    if (dest !== note.path && cur && Object.keys(cur.index.notes).some((p) => p.toLowerCase() === dest.toLowerCase())) return 'A scene called ' + clean + ' is already there. Choose another title.';
    const at = new Date();
    setOutbox(add(box(), { id: newId(at), at: at.toISOString(), ops: [{ kind: 'retitle', path: note.path, title: clean, what: 'scene' }] }));
    runFlush();
    return null;
  }, [setOutbox, runFlush]);

  /** Save a manuscript from the device in the book's Research folder, unchanged, and ask the team to bring it in as scenes. */
  const onImport = useCallback(async (book: BookEntry, file: File): Promise<{ error: boolean; text: string }> => {
    const problem = manuscriptProblem(file.name, file.size);
    if (problem) return { error: true, text: problem };
    if (!navigator.onLine) return { error: true, text: 'Connect to the internet to bring in a manuscript.' };
    try {
      const { files } = await source.tree();
      const path = manuscriptPath(book.folder, file.name, files.map((f) => f.path));
      const why = 'manuscripts: add ' + path.slice(path.lastIndexOf('/') + 1) + '\n\nAdded in the Sparrow app to bring in as scenes.';
      // The file and the ask to the team go up as one save, so there is never a manuscript in the vault that nobody
      // was asked to bring in (2026-11-11; before, two saves).
      const rel = path.slice(book.folder.length + 1);
      const ask = planned('job', { j: { title: 'Bring in ' + file.name.replace(/\.[^.]+$/, ''), kind: 'import', target: rel, book: book.folder, ask: jobAsk('import', rel, '') }, at: new Date().toISOString() });
      // Every manuscript goes up byte for byte, a text file too: it is saved unchanged, and a long one is too big to
      // travel inside the save's own list of files.
      await sendNow(filesAction([{ path, taken: 'refuse', message: why, base64: await fileBase64(file) }], ask.ops));
      return { error: false, text: 'Saved ' + rel + '. The team is bringing it in as scenes; see Jobs.' };
    } catch (e) {
      return { error: true, text: (e as Error).message };
    }
  }, [source, planned, sendNow]);

  const onCreateSeries = useCallback(async (name: string, genre: string): Promise<string | null> => {
    // A new series is a new note like any other: it shows at once and goes up when the connection allows.
    try { const a = create('series', { name, genre, at: new Date().toISOString() }); runFlush(); const p = a.ops[0].path; location.hash = href.series(p.slice(0, p.lastIndexOf('/'))); return null; } catch (e) { return (e as Error).message; }
  }, [create, runFlush]);

  const onCreateBook = useCallback(async (seriesFolder: string, seriesName: string, title: string, number: number): Promise<string | null> => {
    // The author it starts with (2026-12-19, Vellum's default author): Config's default_author, else the series' books'.
    const ix = snapRef.current ? snapRef.current.index : null;
    const author = ix ? defaultAuthor(ix.notes[CONFIG_PATH]?.data.default_author, ix.books.map((b) => ({ seriesName: b.seriesName, number: b.number, author: ix.notes[b.path]?.data.author })), seriesName) : '';
    try { const a = create('book', { seriesFolder, seriesName, title, number, author, at: new Date().toISOString() }); runFlush(); const p = a.ops[0].path; location.hash = href.book(p.slice(0, p.lastIndexOf('/'))); return null; } catch (e) { return (e as Error).message; }
  }, [create, runFlush]);

  /** Rewrite now: after the Rewrite choice reaches the vault, ask the team to do the rewrite. */
  const onRewrite = useCallback(async (path: string, reason: string) => {
    await runFlushRef.current();
    const cur = snapRef.current;
    const n = cur && cur.index.notes[path];
    const book = cur ? cur.index.books.find((b) => path.startsWith(b.folder + '/') || path.startsWith(b.seriesFolder + '/')) : null;
    const target = n && n.data.id ? String(n.data.id) : path;
    await onJobRef.current({ title: defaultJobTitle('rewrite', target, n ? String(n.data.title || n.data.name || '') : ''), kind: 'rewrite', target, book: book ? book.folder : '', ask: jobAsk('rewrite', target + (n && n.data.id ? ' (' + path + ')' : ''), reason) });
  }, []);

  /** Writers Room pages: a new Note to the Team, a new or changed recipe; each saves at once, then syncs. */
  const onAddNote = useCallback(async (book: BookEntry, n: NewNote): Promise<string | null> => {
    try { create('note', { book: book.folder, n, at: new Date().toISOString() }); runFlush(); return null; } catch (e) { return (e as Error).message; }
  }, [create, runFlush]);
  const onAddRecipe = useCallback(async (r: RecipeFields): Promise<string | null> => {
    try { create('recipe', { r, at: new Date().toISOString() }); runFlush(); return null; } catch (e) { return (e as Error).message; }
  }, [create, runFlush]);
  const onSaveRecipe = useCallback(async (note: NoteRecord, r: RecipeFields): Promise<string | null> => {
    // The recipe's words change at once and wait with everything else; a new name renames its file at the save.
    if (!r.body.trim()) return 'A recipe needs its instruction. Write it, or leave the recipe as it was.';
    const title = safeTitle(r.title) || recipeName(note);
    const rename: Action['ops'] = title === recipeName(note) ? [] : [{ kind: 'retitle', path: note.path, title, what: 'recipe' }];
    setOutbox(add(box(), textAction([{ path: note.path, change: { what: 'recipe', use_for: r.use_for, body: r.body } }], rename)));
    runFlush();
    return null;
  }, [setOutbox, runFlush]);

  const onWorkflowNote = useCallback(async (note: string): Promise<string | null> => {
    // The note shows at once under "Kyle's notes" and waits with everything else (2026-11-11; before, it needed the connection).
    const d = new Date();
    const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    setOutbox(add(box(), textAction([{ path: WORKFLOW_PATH, change: { what: 'workflow-note', note, day } }])));
    runFlush();
    return null;
  }, [setOutbox, runFlush]);

  /** The book's draft saved: every scene copied to `Drafts/Draft N/` with its note, as one save through the one saving
   * system, made on the vault as it is at that moment (2026-11-11). Answers the draft's number. */
  const saveDraft = useCallback(async (book: BookEntry): Promise<number> => {
    const res = await sendNow(draftAction(book.folder));
    const made = res.saved.map((n) => /\/Drafts\/Draft (\d+)\.md$/.exec(n.path)).find(Boolean);
    return made ? Number(made[1]) : 0;
  }, [sendNow]);

  /** A scene brought back from the book's Archive: in Scenes again and out of the Archive in one save. */
  const onRestore = useCallback(async (book: BookEntry, path: string): Promise<void> => { await sendNow(restoreAction(book.folder, path)); }, [sendNow]);

  /** Words Kyle wrote in a box of their own (the front and back matter, the book's Braindump), and a series' Book look:
   * they show at once and
   * wait with everything else (2026-11-11; before, they needed the connection). */
  const onWords = useCallback((path: string, change: Extract<TextChange, { what: 'words' | 'look' }>): void => {
    setOutbox(add(box(), textAction([{ path, change }])));
    runFlush();
  }, [setOutbox, runFlush]);

  /** Answers of the team's that a page has used (src/team/asks.ts): marked on their job notes as one save, shown at
   * once, waiting with everything else when there is no connection. */
  const onTake = useCallback((takes: Take[]) => {
    const list = takes.filter((t) => t.names.length);
    if (!list.length) return;
    setOutbox(add(box(), textAction(list.map((t) => ({ path: t.path, change: { what: 'taken' as const, names: t.names } })))));
    runFlush();
  }, [setOutbox, runFlush]);

  /** Done with this chapter in the Rewrite tab (Kyle, 2026-11-05): the book note marks the chapter through; when the last
   * rewritten chapter is through, Draft 2 is saved by itself and the pages go on as draft 3. */
  const onRewriteThrough = useCallback(async (book: BookEntry, chapter: number, done: boolean): Promise<string | null> => {
    // The mark shows at once and waits with everything else (2026-11-11; before, it needed the connection).
    const change: TextChange = { what: 'through', chapter, done };
    const cur = snapRef.current;
    const shown = cur ? overlayActions(cur.index, box(), schemaRef.current).notes[book.path] : null;
    setOutbox(add(box(), textAction([{ path: book.path, change }])));
    const flushed = runFlush();
    const scenes = cur ? book.scenes.map((p) => cur.index.notes[p]).filter(Boolean) : [];
    const after = shown ? rewriteProgress(book.rewrite || [], scenes, rewriteDone(changeRecord(shown, change))) : null;
    if (!done || !after || !after.total || after.through < after.done || after.done < after.total) return null;
    // The last chapter: Draft 2 is saved (the copies in Drafts/Draft N/), which needs the connection.
    if (!navigator.onLine || !scenes.length) return 'Chapter ' + chapter + ' is through, the last one. Save the draft from Book details when you are connected.';
    try {
      await flushed;
      const number = await saveDraft(book);
      await runSync();
      return 'Chapter ' + chapter + ' is through, the last one. Draft ' + number + ' is saved; your pages are now draft ' + (number + 1) + '.';
    } catch (e) {
      await runSync().catch(() => undefined);
      return 'Chapter ' + chapter + ' is through, the last one, but the draft did not save: ' + (e as Error).message + ' Save it from Book details.';
    }
  }, [runSync, setOutbox, runFlush, saveDraft]);

  /** The Writing Log: finished Pomodoros and the typing counts, handed over by the timer. They wait with everything
   * else and each handing-over is one save (2026-11-11; before, the timer sent them itself, one save for each). */
  const onLog = useCallback((items: LogItem[]) => {
    if (!items.length) return;
    const now = new Date();
    const at = now.toISOString();
    const changes = items.map((i): { path: string; change: TextChange } => i.kind === 'pomodoro' ? { path: logPath(i.record.date), change: { what: 'log-pomodoro', record: i.record, at } }
      : i.kind === 'typed' ? { path: logPath(i.date), change: { what: 'log-typed', date: i.date, words: i.words, at, ...(i.books ? { books: i.books } : {}) } }
        : { path: logPath(i.date), change: { what: 'log-typing', date: i.date, minutes: i.minutes, at, ...(i.books ? { books: i.books } : {}) } });
    setOutbox(add(box(), textAction(changes, [], now)));
    runFlush();
  }, [setOutbox, runFlush]);

  /** The Chapter titles page: a tick, or a title Kyle wrote. It shows at once and waits with everything else. */
  const onTitles = useCallback((path: string, change: TextChange) => {
    setOutbox(add(box(), textAction([{ path, change }])));
    runFlush();
  }, [setOutbox, runFlush]);

  /** Workflow mode: results Kyle brought in or wrote, saved as idea notes in the book's Ideas folder, then a sync so every screen has them. */
  const onResults = useCallback(async (book: BookEntry, list: NewResult[]): Promise<string | null> => {
    if (!list.length) return 'Write or paste a result first.';
    // Results added together are one action: they go up as one save, each with the next ID.
    const at = new Date().toISOString();
    try { create('result', list.map((r) => ({ book: book.folder, r, at }))); runFlush(); return null; } catch (e) { return (e as Error).message; }
  }, [create, runFlush]);

  const onDecide = useCallback((path: string, decision: Decision, reason: string, fields?: Record<string, string>) => {
    act([{ path, decision, reason, at: new Date().toISOString(), ...(fields ? { fields } : {}) }]);
    runFlush();
  }, [act, runFlush]);

  /** Keep, No and the rest on the team's changes to a chapter (the Edit room), with the to-dos those answers tick off
   * or open again: one action, so one save (2026-11-11; before, each note was its own save from a list of its own). */
  const onMarks = useCallback((path: string, marks: Record<string, ChangeStatus>, ticks: { path: string; fields: Record<string, string> }[]) => {
    const at = new Date().toISOString();
    setOutbox(add(box(), marksAction(path, marks, ticks.map((t) => ({ path: t.path, decision: 'edit' as const, reason: '', at, fields: t.fields })))));
    runFlush();
  }, [setOutbox, runFlush]);

  /** Kyle's reply to the Writer on a change card (Kyle, 2026-11-12: "i need to be able to reply within the changes, to
   * explain to the writer why i made a choice, and for the writer to create a new card based on my reply"): a `Reply:`
   * line under the card and the ask for a new card from it, as one save. One ask a chapter answers every reply in it,
   * so a reply sent while the chapter's ask still waits for the team needs no second ask. */
  const onReply = useCallback((path: string, id: string, words: string, book: string, chapter: number): string | null => {
    const cur = snapRef.current;
    if (!cur) return 'Press Sync first.';
    try {
      setOutbox(add(box(), replyAction(cur.index, box(), schemaRef.current, path, id, words, book, chapter)));
      runFlush();
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [setOutbox, runFlush]);

  /** Move a chapter to another number; the chapters between close up (Kyle, 2026-10-22). Then sync so the list shows it. */
  const onMoveChapter = useCallback(async (book: BookEntry, from: number, to: number): Promise<string | null> => {
    if (!navigator.onLine) return 'Connect to the internet to move a chapter.';
    const cur = snapRef.current;
    if (!cur) return 'Press Sync first.';
    const scenes = scenesShown(book);
    const nums = scenes.map((n) => toNumber(n.data.chapter)).filter((n): n is number => n != null);
    const last = nums.length ? Math.max(...nums) : 0;
    if (!Number.isInteger(to) || to < 1 || to > last) return 'Choose a chapter number from 1 to ' + last + '.';
    const why = 'Chapter ' + from + ' moved to chapter ' + to + ' in the Sparrow app.';
    try {
      // What waits for this book is addressed by file names that are about to change, so it goes up first.
      await beforeRenames(book.folder);
      // One save: every note of the chapters between follows, or nothing changes (2026-11-11; before, one save a note).
      await sendNow(chaptersAction(book.folder, { type: 'move', from, to }, why));
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [beforeRenames, sendNow, scenesShown]);

  /** Delete scenes from the chapter list (Kyle, 2026-10-27: "I definitely need an option to hard press it and delete it").
   * Each scene goes to the book's Archive (Restore brings it back). A chapter left with no scenes takes its beats, plan,
   * scrap, to-dos and scene notes to the Archive too, and the chapters after it close up by one. */
  const onDeleteScenes = useCallback(async (book: BookEntry, paths: string[]): Promise<string | null> => {
    if (!navigator.onLine) return 'Connect to the internet to delete: the words go to the Archive first.';
    if (!snapRef.current) return 'Press Sync first.';
    const now = new Date();
    try {
      // What waits for this book goes up first: a chapter left empty closes the ones after it up, and what waits is
      // addressed by their numbers.
      await beforeRenames(book.folder);
      // One save: the scenes to the Archive, an emptied chapter's notes with them, the chapters after it closed up,
      // or nothing changes (2026-11-11; before, two saves a note and one more for every note that followed).
      const res = await sendNow(deleteAction(book.folder, paths, now));
      res.removed.forEach((p) => putDraft(source.key, p, null));
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [source, beforeRenames, sendNow]);

  /** Rename a chapter: its name lives on its scenes' chapter_title lines, saved through the queue like any edit. */
  const onRenameChapter = useCallback((scenes: NoteRecord[], title: string) => {
    const clean = title.replace(/\s+/g, ' ').trim();
    const at = new Date().toISOString();
    // One action for the whole chapter: every scene's line changes in one save.
    act(chapterTitleEdits(scenes, clean).map((path): Choice => ({ path, decision: 'edit', reason: '', at, fields: { chapter_title: clean } })));
    runFlush();
  }, [act, runFlush]);

  // Show the saved copy at once, then refresh it.
  useEffect(() => {
    let live = true;
    setLoaded(false);
    setError(null);
    readSnapshot(source.key).then((read) => {
      if (!live) return;
      // The app was closed between a save and the write of the saved copy: show what went up on the older copy.
      const landed = read ? loadLanded(source.key) : [];
      let schema: Schema | null = null;
      try { if (read && landed.length) schema = parseSchema(read.schemaText); } catch { schema = null; }
      const saved = read && landed.length ? { ...read, index: overlayActions(read.index, landed, schema) } : read;
      setSnap(saved);
      snapRef.current = saved;
      setLoaded(true);
      runSync();
    });
    return () => { live = false; };
  }, [source, runSync]);

  useEffect(() => {
    const up = () => { setOnline(true); runSync(); };
    const down = () => setOnline(false);
    const visible = () => { if (document.visibilityState === 'visible') runSync(); };
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    document.addEventListener('visibilitychange', visible);
    // The clock on the screen ticks every minute.
    const timer = setInterval(() => tick((n) => n + 1), 60000);
    // Every 15 seconds: while the team has any ask, the vault is read again (the one watcher, src/team/asks.ts; it
    // slows to once a minute when nothing has moved for 20 minutes), and otherwise as often as the page on screen asks
    // through the list of pages (Jobs and Chat each minute; an open scene every 30 seconds, so words pushed from
    // elsewhere come into the page without reloading).
    let beat = 0;
    let watch = NO_WATCH;
    const quick = setInterval(() => {
      beat++;
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      const pg = pageOf(routeRef.current);
      const cur = snapRef.current;
      const step = watchStep(watch, cur ? jobNotes(cur.index) : [], Date.now());
      watch = step.watch;
      if (step.read || (pg && pg.reread && beat % (pg.reread / 15) === 0)) runSync();
    }, 15000);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
      document.removeEventListener('visibilitychange', visible);
      clearInterval(timer);
      clearInterval(quick);
    };
  }, [runSync, source]);

  // Opening a book whose phone notes wait reads the vault and puts them in.
  const openFolder = folderOf(route);
  useEffect(() => {
    const cur = snapRef.current;
    if (openFolder && cur && waitingPhoneNotes(cur.index, openFolder).length) runSync();
  }, [openFolder, Boolean(snap)]);

  const schema = useMemo<Schema | null>(() => {
    if (!snap) return null;
    try { return parseSchema(snap.schemaText); } catch { return null; }
  }, [snap]);
  // The kinds of job come from the schema (src/team/kinds.ts): the vault's when it has the list, else the one the app
  // was built with.
  useMemo(() => { try { kindsFrom(parseSchema(builtInSchemaText())); } catch { /* the vault's own, below */ } }, []);
  useMemo(() => kindsFrom(schema), [schema]);

  schemaRef.current = schema;
  const view = useMemo<VaultIndex | null>(() => (snap ? overlayActions(snap.index, outbox, schema) : null), [snap, outbox, schema]);
  const waiting = useMemo(() => waitingOf(outbox), [outbox]);
  const waitingN = useMemo(() => waitingCount(outbox), [outbox]);

  const onSave = (s: Settings) => setSettings(saveSettings(s));
  const onForget = async () => {
    await clearSnapshots();
    setSnap(null);
    setSettings(saveSettings({ ...settings, token: '' }));
  };

  // What the pages are handed: the vault as shown, and the things a page can ask the app to do (`src/app/screens.tsx`).
  const acts: Actions = {
    onDecide, onMarks, onReply, onJob, onChat, onAddScene, onAddMany, onAddChapter, onPlanChapters, onMove, onMoveChapter, onDeleteScenes, onRename, onRenameChapter, onRestore,
    onImport, onAddRocket, onCover, onFiles, onWords, onTitles, onRewrite, onRewriteThrough, onTake, onAddTask, onAddTodo, onAddNote, onAddRecipe, onSaveRecipe,
    onWorkflowNote, onResults, onCreateSeries, onCreateBook, onLog, saveDraft, runSync, onSave, onForget,
    foldNotes: (saved) => foldNotes(saved),
    noteOpened: (path) => { if (lastOpened.current !== path) { lastOpened.current = path; noteRecent(source.key, path); } }
  };
  const base: AppBase = { source, settings, demo: source instanceof DemoSource, syncing, act: acts };
  const app: AppCtx | null = schema && view ? { ...base, schema, index: view, waiting } : null;
  const pg = pageOf(route);

  // The writing screen fills the page with its own bars: no menu or sync bar.
  if (pg && pg.of === 'write' && app) {
    const full = WRITE_SCREENS[pg.id as keyof typeof WRITE_SCREENS](app, route);
    // Writing from the phone for this chapter waits until Kyle says, never going in under his cursor (2026-11-21).
    const path = 'path' in route ? route.path : '';
    const scene = path ? app.index.notes[path] : null;
    const wbook = scene ? app.index.books.find((b) => path.startsWith(b.folder + '/')) : null;
    const fromPhone = scene && wbook && source.commit ? phoneWritingFor(app.index, wbook.folder, scene) : 0;
    const putIn = async () => {
      if (!wbook) return;
      phoneFolder.current = wbook.folder;
      try { await runSync(); } finally { phoneFolder.current = ''; }
      location.reload();
    };
    if (full) {
      return (
        <>
          {full}
          {(fromPhone > 0 || phoneReport) && (
            <div class="phone-writing banner" role="status">
              {phoneReport ? <PhoneNotice results={phoneReport} onOk={() => { setPhoneReport(null); setNotice(null); }} /> : null}
              {phoneReport && notice ? <p class="phone-writing-said">{notice}</p> : null}
              {fromPhone > 0 && !phoneReport && <PhoneWritingBar online={online} busy={syncing} onPut={putIn} />}
            </div>
          )}
        </>
      );
    }
  }

  const drafts = pendingCount(source.key);
  let body;
  if (pg && pg.id === 'settings') {
    body = APP_SCREENS.settings(base);
  } else if (!snap || !app) {
    body = <p class="empty">{!loaded || syncing ? 'Loading the vault…' : 'Nothing saved yet. Connect to the internet and press Sync.'}</p>;
  } else if (pg && pg.of === 'write') {
    body = <p class="empty">That scene is not in the saved copy. Press Sync, then try again.</p>;
  } else if (folderOf(route)) {
    // A book's page, for the book its address names.
    const book = app.index.books.find((b) => b.folder === folderOf(route));
    if (!book) body = <p class="empty">That book is not in the vault. <a href={href.books()}>See all books</a>.</p>;
    else if (pg && pg.of === 'book') body = BOOK_SCREENS[pg.id as keyof typeof BOOK_SCREENS](app, book, route);
    else body = <p class="empty">The app has no {route.name === 'board' ? route.board : ''} board yet. <a href={href.book(book.folder)}>Back to the Chapter Grid</a>.</p>;
  } else {
    const id = (pg && pg.of === 'app' ? pg.id : 'books') as Exclude<keyof typeof APP_SCREENS, 'settings'>;
    body = APP_SCREENS[id](app, route);
  }

  // The top bar shows the boards of the book on screen, or else of the active book.
  const navBook = view
    ? (folderOf(route) ? view.books.find((b) => b.folder === folderOf(route)) : null) ||
      (route.name === 'note' ? view.books.find((b) => route.path.startsWith(b.folder + '/')) : null) ||
      (route.name === 'home' || route.name === 'books' || route.name === 'series' ? null : activeBook(view))
    : null;

  // The sync line, the waiting choices and drafts, shrunk to one button in the top bar. Pressing it syncs.
  const waitingText = [
    waitingN ? (online ? 'Saving ' + (waitingN === 1 ? '1 change' : waitingN + ' changes') + '.' : (waitingN === 1 ? '1 change is saved on this device and goes' : waitingN + ' changes are saved on this device and go') + ' up when you are back online.') : '',
    drafts ? (drafts === 1 ? 'Writing in 1 scene is' : 'Writing in ' + drafts + ' scenes is') + ' saved on this device' + (online ? '. Press to send it to the vault.' : ' and goes up when you are back online.') : ''
  ].filter(Boolean).join(' ');
  const syncLine = syncing ? 'Syncing…' : !online ? 'Offline. Showing the copy saved ' + (snap ? timeAgo(snap.lastSync) : 'never') + '.' : snap ? 'Synced ' + timeAgo(snap.lastSync) + '. Press to sync again.' : 'Not synced yet.';
  const chip = syncing ? 'Syncing…' : !online ? 'Offline' : waitingN ? 'Saving ' + waitingN + '…' : drafts ? drafts + ' waiting' : snap ? 'Synced' : 'Sync';

  const pageTitle = barTitle(pg, route, schema, navBook);
  const syncGood = Boolean(snap && !syncing && online && !waitingN && !drafts);

  // The team column: on every page but Settings and the Chat screen, with what is on screen sent along with each message.
  const sideBook = view ? navBook || activeBook(view) : null;
  const showSide = Boolean(view) && !(pg && pg.noSide);
  const side = showSide && view ? (close: () => void) => {
    return <TeamSide index={view} sourceKey={source.key} book={sideBook ? sideBook.folder : ''} page={pageContext(tellingOf(pg, route, schema, view, navBook, sideBook))}
      onChat={source.commit ? onChat : undefined} onClose={close} />;
  } : null;

  return (
    <Shell source={source} schema={schema} index={view} book={navBook} page={pg} route={route} demo={source instanceof DemoSource} title={pageTitle} side={side}
      timer={(where) => <PomodoroTimer source={source} index={view} variant={where} onLog={onLog} />}
      sync={{ label: chip, title: syncLine + (waitingText ? ' ' + waitingText : ''), good: syncGood, warn: !online || drafts > 0, busy: syncing || !online, onSync: runSync }}>
      {(error || notice || phoneReport || (!online && (waitingN > 0 || drafts > 0))) && (
        <div class="banner" role="status">
          {phoneReport && <PhoneNotice results={phoneReport} onOk={() => setPhoneReport(null)} />}
          {notice && <p class="notice"><span>{notice}</span> <button type="button" onClick={() => setNotice(null)}>OK</button></p>}
          {!online && waitingText && <p class="waiting">{waitingText}</p>}
          {error && <p class="error">{error}</p>}
        </div>
      )}
      <main>{body}</main>
    </Shell>
  );
}

/** "Your phone has writing for this chapter", on the writing screen (2026-11-21). */
function PhoneWritingBar({ online, busy, onPut }: { online: boolean; busy: boolean; onPut: () => Promise<void> }) {
  const [going, setGoing] = useState(false);
  return (
    <div class="notice phone-writing-bar">
      <span>Your phone has writing for this chapter.{online ? '' : ' Connect to the internet to put it in.'}</span>
      <button type="button" class="primary" disabled={!online || busy || going} onClick={() => { setGoing(true); void onPut().finally(() => setGoing(false)); }}>{going ? 'Putting it in…' : 'Put it in'}</button>
    </div>
  );
}
