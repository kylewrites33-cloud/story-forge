// The home page, like Novelcrafter's "Your Novels": Books or Series at the top, the scenes Kyle wrote in last,
// then every book as a cover card (or a list), with search and sort. A series page shows its books and its notes.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { bookStatus, continueBooks, type BookStatus, type PlanningStage } from '../lib/bookstatus.ts';
import { bookSigns, currentStage, flowStages, stageProgress, taskStatuses, flowResults } from '../lib/flow.ts';
import { jobNotes } from '../lib/jobs.ts';
import { parseWorkflow } from '../lib/workflow.ts';
import { useTeam } from './Team.tsx';
import { sceneLabel } from '../lib/board.ts';
import { coverUrl } from '../lib/covers.ts';
import { timeAgo } from '../lib/format.ts';
import {
  bookWords, coverPattern, lastWorked, loadRecent, readingLine, loadRates, sortBooks, type BookSort
} from '../lib/home.ts';
import type { BookEntry, DeviceFile, Schema, SeriesEntry, VaultIndex, VaultSource } from '../lib/types.ts';
import type { TextChange } from '../vault/text.ts';
import { backupFile, buildDocx, exportName, manuscript, saveBackup } from '../lib/docx.ts';
import { bookLook, epubFiles, kindleFile, lookPath, matterPath, seriesMatterPath, splitNote, starterMatter, starterSeriesMatter, type BookLook, type KindleMade } from '../lib/epub.ts';
import { Kindle } from '../lib/kindle.js';
import { previewDoc, SCREEN_NAME, SCREEN_WIDTH, type Paper, type Screen, type TypeSize } from '../lib/lookinside.ts';
import { activeBook } from '../lib/vault-index.ts';
import { href } from '../app/route.ts';
import { Icon } from './Icon.tsx';
import { IdeasLink, Warnings } from './screens.tsx';
import { StageStrip } from './Overview.tsx';
import type { Decision } from '../lib/ideas.ts';
import { nextBookNumber } from '../lib/books.ts';
import { safeTitle } from '../lib/scenes.ts';
import { PREF, readPref, writePref } from '../lib/prefs.ts';

type OnCreateBook = (seriesFolder: string, seriesName: string, title: string, number: number) => Promise<string | null>;
type OnCreateSeries = (name: string, genre: string) => Promise<string | null>;

/** Start a book: in a series the vault has, or in a new series made first. Or start only a series. */
export function CreateForm({ index, onCreateBook, onCreateSeries, seriesFolder, onClose }: {
  index: VaultIndex; onCreateBook?: OnCreateBook; onCreateSeries?: OnCreateSeries; seriesFolder?: string; onClose: () => void;
}) {
  const NEW = '__new__';
  const [series, setSeries] = useState(seriesFolder || (index.series[0] ? index.series[0].folder : NEW));
  const [name, setName] = useState('');
  const [genre, setGenre] = useState('');
  const [title, setTitle] = useState('');
  const books = index.books.filter((b) => b.seriesFolder === series);
  const [number, setNumber] = useState(String(nextBookNumber(books.map((b) => b.number))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pickSeries = (f: string) => { setSeries(f); setNumber(String(nextBookNumber(index.books.filter((b) => b.seriesFolder === f).map((b) => b.number)))); };
  const go = async (bookToo: boolean) => {
    setBusy(true);
    setError(null);
    let folder = series, sname = (index.series.find((x) => x.folder === series) || { name: '' }).name;
    if (series === NEW) {
      if (!onCreateSeries) return;
      // Make the series first; its page opens, then the book is added to it.
      const err = await onCreateSeries(name, genre);
      if (err) { setError(err); setBusy(false); return; }
      folder = 'Series/' + safeTitle(name);
      sname = safeTitle(name);
      if (!bookToo) { setBusy(false); onClose(); return; }
    }
    const err = onCreateBook ? await onCreateBook(folder, sname, title, parseInt(number, 10)) : null;
    setBusy(false);
    if (err) setError(err); else onClose();
  };
  return (
    <div class="create-form">
      <h2>Start something new</h2>
      <label class="reason">
        Series
        <select value={series} onChange={(e) => pickSeries((e.currentTarget as HTMLSelectElement).value)}>
          {index.series.map((x) => <option key={x.folder} value={x.folder}>{x.name}</option>)}
          <option value={NEW}>A new series…</option>
        </select>
      </label>
      {series === NEW && (
        <>
          <label class="reason">Name of the new series<input type="text" value={name} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} placeholder="For example Ember Road" /></label>
          <label class="reason">Genre (you can leave it empty)<input type="text" value={genre} onInput={(e) => setGenre((e.currentTarget as HTMLInputElement).value)} placeholder="For example Cozy LitRPG" /></label>
        </>
      )}
      <label class="reason">Title of the book<input type="text" value={title} onInput={(e) => setTitle((e.currentTarget as HTMLInputElement).value)} placeholder="A working title is fine" /></label>
      <label class="reason">Book number in the series<input type="text" inputMode="numeric" value={number} onInput={(e) => setNumber((e.currentTarget as HTMLInputElement).value)} /></label>
      <div class="buttons">
        <button type="button" class="primary" disabled={busy || !title.trim() || (series === NEW && !name.trim()) || !(parseInt(number, 10) > 0)} onClick={() => go(true)}>{busy ? 'Starting…' : 'Create book'}</button>
        {series === NEW && <button type="button" disabled={busy || !name.trim()} onClick={() => go(false)}>Create only the series</button>}
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
      {error && <p class="error">{error}</p>}
    </div>
  );
}

const num = (n: number) => n.toLocaleString('en-US');

function loadPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const v = readPref(key) as T | null; return v && allowed.indexOf(v) >= 0 ? v : fallback;
}
function savePref(key: string, v: string) {
  writePref(key, v);
}

/** The book's cover picture, or a pattern made from its title while there is none (or it is still loading). */
export function Cover({ source, book, small }: { source: VaultSource; book: BookEntry; small?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const sha = book.cover ? book.cover.sha : '';
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (sha) coverUrl(source, book).then((u) => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [source, sha]);
  return (
    <span class={'cover' + (small ? ' small' : '')} style={url ? undefined : coverPattern(book.title)} aria-hidden="true">
      {url ? <img src={url} alt="" /> : !small && <span class="cover-title">{book.title}</span>}
    </span>
  );
}

/** Book details, like Novelcrafter's novel settings (the cog by the novel's name): the cover, added or changed from the
 * device, with the book's name, series and stage. */
export function BookDetails({ source, book, onCover, schema, index, onDecide, onFiles, onMatter }: {
  source: VaultSource; book: BookEntry; onCover?: (book: BookEntry, file: File) => Promise<string | null>; schema: Schema; index: VaultIndex;
  /** Saves a file from the device through the one saving system (the Word backup). */
  onFiles: (files: DeviceFile[]) => Promise<void>;
  /** Saves the front and back matter through the one saving system: it shows at once and waits with everything else. */
  onMatter: OnMatter;
  /** Changes the book's stage (the stage pills moved here from Home and the Chapter Grid, design review 2026-10-22). */
  onDecide?: (path: string, decision: Decision, reason: string, fields?: Record<string, string>) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  return (
    <section class="book-details">
      <p class="crumb"><a href={href.series(book.seriesFolder)}>{book.seriesName}</a> · <a href={href.book(book.folder)}>{book.title}</a></p>
      <h1>Book details</h1>
      <h2 class="details-stage">The book's stage</h2>
      <StageStrip schema={schema} index={index} book={book} onDecide={onDecide} />
      <div class="details-body">
        <div class="details-cover">
          <Cover source={source} book={book} />
          {onCover && (
            <label class={'button' + (busy ? ' disabled' : '')}>
              <Icon name="image" size={18} />{busy ? 'Saving…' : book.cover ? 'Change cover' : 'Add a cover'}
              <input type="file" accept="image/*" class="visually-hidden" disabled={busy} onChange={async (e) => {
                const input = e.currentTarget as HTMLInputElement;
                const file = input.files && input.files[0];
                input.value = '';
                if (!file) return;
                setBusy(true);
                setSaved(false);
                const problem = await onCover(book, file);
                setError(problem);
                setSaved(!problem);
                setBusy(false);
              }} />
            </label>
          )}
          {error && <p class="error">{error}</p>}
          {saved && <p class="meta">Saved. The app shows a small copy; the full-size picture is kept in the book's Cover folder.</p>}
        </div>
        <dl class="details-list">
          <dt>Title</dt><dd>{book.title}</dd>
          <dt>Series</dt><dd>{book.seriesName}{book.number != null ? ', book ' + book.number : ''}</dd>
          <dt>Stage</dt><dd>{book.stage}</dd>
        </dl>
      </div>
      <ExportWord source={source} schema={schema} index={index} book={book} onFiles={onFiles} onMatter={onMatter} />
    </section>
  );
}

/** Hand a .docx made on this device to the browser's downloads. */
export function downloadWord(bytes: Uint8Array<ArrayBuffer>, name: string) {
  downloadFile(bytes, name, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}

/** Hand a file made on this device to the browser's downloads. */
export function downloadFile(bytes: Uint8Array<ArrayBuffer>, name: string, type: string) {
  const blob = new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Export to Word (Kyle, 2026-10-18): the whole book as a .docx named series_book_date, made on this device and
 * downloaded; italics and bold come through. Shown on Book details and, as a card, on Publish's first page, the Market
 * board (Kyle, 2026-10-23: he could not find it behind the page menu). */
export function ExportWord({ source, schema, index, book, card, onFiles, onMatter }: {
  source: VaultSource; schema: Schema; index: VaultIndex; book: BookEntry; card?: boolean;
  /** The one saving system's way to save a file from the device (the backup copy). */
  onFiles: (files: DeviceFile[]) => Promise<void>;
  /** The one saving system's way to save the front and back matter. */
  onMatter: OnMatter;
}) {
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const [backup, setBackup] = useState<{ error: boolean; text: string } | null>(null);
  const run = () => {
    try {
      const m = manuscript(schema, index, book);
      if (!m.scenes) { setSaid({ error: true, text: 'This book has no written scenes yet, so there is nothing to export.' }); return; }
      const data = index.notes[book.path] ? index.notes[book.path].data : {};
      const name = exportName(book);
      const bytes = buildDocx(book.title, typeof data.author === 'string' ? data.author : '', m) as Uint8Array<ArrayBuffer>;
      downloadWord(bytes, name);
      setSaid({ error: false, text: 'Made ' + name + ': ' + m.chapters.length + (m.chapters.length === 1 ? ' chapter, ' : ' chapters, ') + num(m.words) + ' words. Look for it in your downloads.' });
      // A copy goes into the vault's Book Backups folder too (Kyle, 2026-10-18).
      if (source.commit) {
        setBackup({ error: false, text: 'Saving a backup copy in the vault…' });
        const kept = backupFile(book, bytes, name);
        saveBackup(() => onFiles([kept]), () => setBackup({ error: false, text: 'Saving a backup copy in the vault… (trying again)' }))
          .then(() => setBackup({ error: false, text: 'Backup saved in the vault: ' + kept.path.split('/').slice(0, -1).join(' › ') + '.' }))
          .catch((e) => setBackup({ error: true, text: 'The download worked, but the backup copy did not save: ' + (e instanceof Error ? e.message : String(e)) + ' Press Export to Word again when you are back online.' }));
      }
    } catch (e) {
      setSaid({ error: true, text: 'The Word file could not be made: ' + (e instanceof Error ? e.message : String(e)) });
    }
  };
  return (
    <div class={'details-export' + (card ? ' export-card' : '')}>
      <h2>{card ? 'Export the whole book' : 'Export'}</h2>
      <p class="hint">The whole book in reading order as a Word file, with its italics and bold. A copy is saved in the vault's Book Backups folder. Scenes still open in the writing screen export as last saved.</p>
      <button type="button" onClick={run}><Icon name="download" size={18} />Export to Word</button>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
      {backup && <p class={backup.error ? 'error' : 'hint'} role="status">{backup.text}</p>}
      <KindleFile source={source} schema={schema} index={index} book={book} onMatter={onMatter} />
    </div>
  );
}

/** The Kindle file (Kyle, 2026-11-04, replacing Vellum for the ebook): an EPUB ready for KDP, made on this device and
 * downloaded, with System screens boxed, the book's and the series' front and back pages and the cover. Since 2026-11-14
 * (Docs/Sparrow/21 Kindle Plan.md, Build 1) the file is checked before it downloads (anything that would embarrass the
 * book, in plain sentences; green means upload) and Look inside shows its own pages at Kindle, phone and iPad widths. */
type OnMatter = (path: string, change: Extract<TextChange, { what: 'words' | 'look' }>) => void;

function KindleFile({ source, schema, index, book, onMatter }: { source: VaultSource; schema: Schema; index: VaultIndex; book: BookEntry; onMatter: OnMatter }) {
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<KindleMade | null>(null);
  const [look, setLook] = useState(false);
  const make = async (): Promise<KindleMade | null> => {
    setBusy(true);
    setSaid({ error: false, text: 'Making the Kindle file…' });
    try {
      const k = await kindleFile(source, schema, index, book);
      setMade(k);
      setSaid(null);
      setBusy(false);
      return k;
    } catch (e) {
      setSaid({ error: true, text: 'The Kindle file could not be made: ' + (e instanceof Error ? e.message : String(e)) });
      setBusy(false);
      return null;
    }
  };
  const download = (k: KindleMade) => {
    downloadFile(k.bytes as Uint8Array<ArrayBuffer>, k.name, 'application/epub+zip');
    setSaid({ error: false, text: 'Made ' + k.name + ': ' + k.chapters + (k.chapters === 1 ? ' chapter, ' : ' chapters, ') + num(k.words) + ' words. Look for it in your downloads.' });
  };
  const run = async () => {
    setLook(false);
    const k = await make();
    if (k && !k.check.problems.length) download(k);
  };
  const lookInside = async () => {
    if (look) { setLook(false); return; }
    const k = await make();
    if (k) setLook(true);
  };
  return (
    <>
      <h2>Kindle file</h2>
      <p class="hint">The ebook to upload to KDP: curly quotes, System screens in boxes, the title page, the front and back pages, and the cover. It is checked first, and downloads straight away when all is well.</p>
      <p class="buttons">
        <button type="button" onClick={run} disabled={busy}><Icon name="download" size={18} />Make the Kindle file</button>
        <button type="button" onClick={lookInside} disabled={busy} aria-pressed={look}>{look ? 'Close Look inside' : 'Look inside'}</button>
      </p>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
      {made && !look && <ReadyCheck made={made} onDownload={() => download(made)} />}
      {made && look && <LookInside made={made} />}
      <BookLookPicker index={index} book={book} made={made} make={make} onMatter={onMatter} />
      <MatterEditor index={index} path={matterPath(book)} name={book.title} label="Front and back matter" author={bookAuthor(index, book)} onMatter={onMatter}
        hint={'Each page starts with a heading: "## Front: Copyright" comes before chapter 1, "## Back: Next in the series" after the last chapter, in the order written here. A page with nothing under its heading is left out. Links: [the next book](https://...).'} />
      <MatterEditor index={index} path={seriesMatterPath(book)} name={book.seriesName} label={'Pages for every ' + book.seriesName + ' book'} author={bookAuthor(index, book)} onMatter={onMatter} series
        hint={'Written once for the whole series: "## Back: About the Author" and "## Back: Also by ' + (bookAuthor(index, book) || 'the author') + '". A book\'s own page of the same name wins. Also by lists the series\' other books that have a store link on Book details, then what you write here (your other series); it leaves out the book it is in.'} />
    </>
  );
}

const bookAuthor = (index: VaultIndex, book: BookEntry) => { const data = index.notes[book.path] ? index.notes[book.path].data : {}; return typeof data.author === 'string' ? data.author : ''; };

/** The ready check (2026-11-14): green means upload; otherwise each thing to fix, in plain words, and Download anyway. */
function ReadyCheck({ made, onDownload }: { made: KindleMade; onDownload: () => void }) {
  const { problems, good } = made.check;
  return (
    <div class={'ready-check' + (problems.length ? '' : ' ready')} role="status">
      <h3>{problems.length ? 'Before you upload: ' + problems.length + (problems.length === 1 ? ' thing to fix' : ' things to fix') : 'Ready to upload'}</h3>
      {problems.length > 0 && <ul class="ready-problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      {good.length > 0 && <ul class="ready-good">{good.map((p) => <li key={p}>{p}</li>)}</ul>}
      {problems.length > 0 && <p class="buttons"><button type="button" class="link" onClick={onDownload}>Download anyway</button></p>}
    </div>
  );
}

/** Look inside (2026-11-14): the file's own pages in a frame, at a Kindle's, a phone's or an iPad's width, on light,
 * sepia or dark paper, in small or large type. Close to a Kindle, not exact. */
function LookInside({ made }: { made: { files: KindleMade['files']; pages: KindleMade['pages'] } }) {
  const [screen, setScreen] = useState<Screen>('kindle');
  const [paper, setPaper] = useState<Paper>('light');
  const [size, setSize] = useState<TypeSize>('small');
  const doc = useMemo(() => previewDoc(made, paper, size), [made, paper, size]);
  const pick = <T extends string>(label: string, now: T, set: (v: T) => void, all: [T, string][]) => (
    <div class="segmented" role="group" aria-label={label}>
      {all.map(([v, name]) => <button key={v} type="button" aria-pressed={now === v} class={now === v ? 'on' : ''} onClick={() => set(v)}>{name}</button>)}
    </div>
  );
  return (
    <div class="look-inside">
      <div class="look-controls">
        {pick('Screen', screen, setScreen, (Object.keys(SCREEN_NAME) as Screen[]).map((k) => [k, SCREEN_NAME[k]]))}
        {pick('Paper', paper, setPaper, [['light', 'Light'], ['sepia', 'Sepia'], ['dark', 'Dark']])}
        {pick('Type', size, setSize, [['small', 'Small type'], ['large', 'Large type']])}
      </div>
      <iframe class="look-frame" title="Look inside the Kindle file" sandbox="" srcdoc={doc} style={{ width: SCREEN_WIDTH[screen] + 'px' }} />
      <p class="hint">Close to a Kindle, not exact: a Kindle picks its own font and margins. For the real thing, send the file to your Kindle app.</p>
    </div>
  );
}

const LOOK_NAMES: [keyof BookLook, string][] = [['chapter_number', 'Chapter number'], ['heading_align', 'Heading'], ['heading_style', 'Heading style'],
  ['first_paragraph', 'A chapter\'s first paragraph'], ['after_break', 'After a scene break'], ['scene_break', 'Scene break']];

/** Book look (Kyle's Kindle plan, Build 2, 2026-11-14): the series' chapter headings, first paragraphs and scene breaks,
 * picked once for every book in it, shown in Look inside as each choice is made, and saved in the series' Book Look note. */
function BookLookPicker({ index, book, made, make, onMatter }: { index: VaultIndex; book: BookEntry; made: KindleMade | null; make: () => Promise<KindleMade | null>; onMatter: OnMatter }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<BookLook>(() => bookLook(index, book));
  const [said, setSaid] = useState('');
  const sample = useMemo(() => {
    if (!made) return null;
    // The title page and the first two chapters are enough to judge a look, and quick to make on every choice.
    const m = made.input.manuscript;
    return epubFiles({ ...made.input, matter: [], look: draft, manuscript: { ...m, chapters: m.chapters.slice(0, 2) } });
  }, [made, draft]);
  const show = async () => {
    if (open) { setOpen(false); return; }
    setDraft(bookLook(index, book));
    setSaid('');
    setOpen(true);
    if (!made) await make();
  };
  const save = () => {
    const day = new Date();
    const start = '---\ntype: book-look\ntitle: "Book look"\nsource: Sparrow app\ncreated: ' + day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0') + '\n---\n';
    onMatter(lookPath(book), { what: 'look', values: { ...draft }, start, name: book.seriesName });
    setSaid(navigator.onLine ? 'Saved. Every ' + book.seriesName + ' Kindle file now has this look.' : 'Kept on this device. It saves when you are connected.');
  };
  if (!open) return <button type="button" class="link" onClick={show}>{'Book look for ' + book.seriesName}</button>;
  return (
    <div class="book-look">
      <h3>{'Book look for ' + book.seriesName}</h3>
      <p class="hint">Set once for every book in the series. The pages below show this book's first two chapters in the look you pick.</p>
      {LOOK_NAMES.map(([k, label]) => (
        <div class="look-row" key={k}>
          <span class="look-label">{label}</span>
          <div class="choice-row" role="group" aria-label={label}>
            {Kindle.LOOK_OPTIONS[k].map(([v, name]) => (
              <button key={v} type="button" aria-pressed={draft[k] === v} class={draft[k] === v ? 'on' : ''} onClick={() => setDraft({ ...draft, [k]: v })}>{name}</button>
            ))}
          </div>
        </div>
      ))}
      {sample ? <LookInside made={sample} /> : <p class="hint">Making the pages…</p>}
      <p class="buttons">
        <button type="button" class="primary" onClick={save}>Save the look</button>
        <button type="button" class="link" onClick={() => setOpen(false)}>Close</button>
      </p>
      {said && <p class="hint" role="status">{said}</p>}
    </div>
  );
}

/** Front and back matter (Kyle, 2026-11-04): a Book Matter note (the book's, or since 2026-11-14 the series'), edited
 * here as plain words. Opens with the words as the app shows them and saves through the one saving system. */
function MatterEditor({ index, path, name, label, hint, author, onMatter, series }: { index: VaultIndex; path: string; name: string; label: string; hint: string; author: string; onMatter: OnMatter; series?: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  // The words as Kyle opened them (or last saved them here): what changed elsewhere since is merged in when they save.
  const opened = useRef('');
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const starter = () => (series ? starterSeriesMatter(author) : starterMatter(author));
  const show = () => {
    setSaid(null);
    // The note as the app shows it, with words that are still waiting to save.
    const n = index.notes[path];
    const words = n ? n.body.replace(/^\n+/, '') : splitNote(starter()).body;
    opened.current = n ? words : '';
    setText(words);
    setOpen(true);
  };
  const save = () => {
    onMatter(path, { what: 'words', of: 'matter', was: opened.current, body: text, start: splitNote(starter()).head, name });
    opened.current = text;
    setSaid({ error: false, text: navigator.onLine ? 'Saved. The next Kindle file has these pages.' : 'Kept on this device. It saves when you are connected, and the next Kindle file has these pages.' });
  };
  if (!open) {
    return (
      <>
        <button type="button" class="link" onClick={show}>{label}</button>
        {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
      </>
    );
  }
  return (
    <div class="matter-editor">
      <h3>{label}</h3>
      <p class="hint">{hint}</p>
      <textarea value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} rows={16} spellcheck aria-label={label} />
      <p class="buttons">
        <button type="button" class="primary" onClick={save}>Save</button>
        <button type="button" class="link" onClick={() => setOpen(false)}>Close</button>
      </p>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
    </div>
  );
}

function phaseDot(st: BookStatus): string {
  return st.phase === 'published' ? 'dot-done' : st.phase === 'planning' ? 'dot-early' : 'dot-going';
}

/** Where every book is (lib/bookstatus.ts), worked out once for the page: the stage, the percent of it done, where to
 * carry on. A book with no prose yet takes its stage from the workflow. */
export function useBookStatuses(source: { key: string }, index: VaultIndex): (book: BookEntry) => BookStatus {
  const team = useTeam(index);
  const names = useMemo(() => team.members.map((m) => m.name), [team]);
  const stages = useMemo(() => flowStages(parseWorkflow(team.workflow, names)), [team.workflow, names]);
  return useMemo(() => {
    const recent = loadRecent(source.key);
    const active = activeBook(index);
    const jobs = jobNotes(index);
    const cache = new Map<string, BookStatus>();
    return (book: BookEntry) => {
      let st = cache.get(book.folder);
      if (st) return st;
      let planning: PlanningStage | null = null;
      if (stages.length) {
        const statuses = taskStatuses(stages, flowResults(index, book), jobs, book.folder);
        const cur = currentStage(stages, statuses, bookSigns(index, book));
        const stage = cur >= 0 && cur < stages.length ? stages[cur] : null;
        if (stage) {
          const p = stageProgress(stage, statuses);
          const colon = stage.title.indexOf(':');
          planning = { name: (colon >= 0 ? stage.title.slice(colon + 1) : stage.title).trim(), done: p.done, total: p.total };
        }
      }
      st = bookStatus(index, book, recent, planning, active ? active.folder : '');
      cache.set(book.folder, st);
      return st;
    };
  }, [source.key, index, stages]);
}

/** "Draft 2: the rewrite · 5% done". */
function stageLine(st: BookStatus): string {
  return st.stage + (st.percent != null && st.phase !== 'published' ? ' · ' + st.percent + '% done' : '');
}

/** One book as a tall cover card (or a row in the list). */
function BookCard({ source, index, book, list, status }: { source: VaultSource; index: VaultIndex; book: BookEntry; list: boolean; status: BookStatus }) {
  const words = bookWords(index, book);
  const active = activeBook(index);
  const line = [stageLine(status), status.detail, words ? num(words) + ' words' : ''].filter(Boolean).join(' · ');
  return (
    <li class={list ? 'book-row' : 'book-card'}>
      <a href={href.board('overview', book.folder)}>
        <Cover source={source} book={book} small={list} />
        <span class="book-text">
          <span class="meta">{book.seriesName}{book.number != null ? ' · Book ' + book.number : ''}{active && active.folder === book.folder ? ' · active book' : ''}</span>
          <span class="book-title">{book.title}</span>
          <span class="meta"><span class={'dot ' + phaseDot(status)} />{line}</span>
          {status.percent != null ? <span class={'book-progress' + (status.phase === 'published' ? ' done' : '')} title={status.stage + ': ' + status.percent + '% done'}><span style={{ width: status.percent + '%' }} /></span> : null}
        </span>
      </a>
      <IdeasLink index={index} book={book} />
    </li>
  );
}

function BookGrid({ source, index, books, list, onNew }: { source: VaultSource; index: VaultIndex; books: BookEntry[]; list: boolean; onNew?: () => void }) {
  const statusOf = useBookStatuses(source, index);
  return (
    <ul class={list ? 'book-rows' : 'book-cards'}>
      {onNew && !list && (
        <li class="book-card new-tile">
          <button type="button" onClick={onNew}><span class="new-cover"><Icon name="plus" size={28} /><span>New book</span></span></button>
        </li>
      )}
      {books.map((b) => <BookCard key={b.folder} source={source} index={index} book={b} list={list} status={statusOf(b)} />)}
    </ul>
  );
}

function Tabs({ series }: { series: boolean }) {
  return (
    <nav class="line-tabs" aria-label="Show">
      <a href={href.home()} aria-current={series ? undefined : 'page'}><Icon name="books" size={18} />Books</a>
      <a href={href.allSeries()} aria-current={series ? 'page' : undefined}><Icon name="shelf" size={18} />Series</a>
    </nav>
  );
}

const SORTS: readonly BookSort[] = ['recent', 'name', 'series'];
const VIEWS = ['covers', 'list'] as const;

/** The home page: Books (with Continue where you left off) or Series. */
export function Home({ source, index, series, onCreateBook, onCreateSeries }: { source: VaultSource; index: VaultIndex; series: boolean; onCreateBook?: OnCreateBook; onCreateSeries?: OnCreateSeries }) {
  const [creating, setCreating] = useState(false);
  const create = onCreateBook && (creating
    ? <CreateForm index={index} onCreateBook={onCreateBook} onCreateSeries={onCreateSeries} onClose={() => setCreating(false)} />
    : <button type="button" class="primary new-button" onClick={() => setCreating(true)}><Icon name="plus" size={18} />{series ? 'New series or book' : 'New book'}</button>);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<BookSort>(() => loadPref(PREF.homeSort, SORTS, 'recent'));
  const [view, setView] = useState<'covers' | 'list'>(() => loadPref(PREF.homeView, VIEWS, 'covers'));
  const recent = loadRecent(source.key);
  const worked = lastWorked(index, recent);
  const statusOf = useBookStatuses(source, index);

  if (!index.books.length) {
    return (
      <section class="home">
        <h1 class="home-title">Your Books</h1>
        <div class="empty-box">
          <h2>Nothing here yet</h2>
          <p>Start your first book here. To bring in a manuscript you already wrote, start the book, then use Bring in a manuscript on its page.</p>
          {create}
        </div>
      </section>
    );
  }

  const tools = (
    <div class="home-tools">
      <label class="search">
        <span class="visually-hidden">Search books or series</span>
        <input type="search" value={query} placeholder={series ? 'Search series…' : 'Search books or series…'} onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)} />
      </label>
      {!series && (
        <label class="select">
          <span class="visually-hidden">Sort by</span>
          <select value={sort} onChange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value as BookSort; setSort(v); savePref(PREF.homeSort, v); }}>
            <option value="recent">Last worked on</option>
            <option value="name">Name</option>
            <option value="series">Series and number</option>
          </select>
        </label>
      )}
      <div class="seg small" role="group" aria-label="View as">
        {VIEWS.map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); savePref(PREF.homeView, v); }}>{v === 'covers' ? 'Covers' : 'List'}</button>
        ))}
      </div>
    </div>
  );

  if (series) {
    const q = query.trim().toLowerCase();
    const list = index.series.filter((s) => !q || s.name.toLowerCase().indexOf(q) >= 0 || index.books.some((b) => b.seriesFolder === s.folder && b.title.toLowerCase().indexOf(q) >= 0));
    return (
      <section class="home">
        <div class="home-head"><div><h1 class="home-title">Your Series</h1>
        <p class="home-sub">Every series and the books in it.</p></div>{!creating && create}</div>
        {creating && create}
        <Tabs series />
        {tools}
        {!list.length && <p class="empty">No series matches "{query}".</p>}
        <ul class={view === 'list' ? 'book-rows' : 'series-cards'}>
          {list.map((s) => <SeriesCard key={s.folder} source={source} index={index} series={s} list={view === 'list'} />)}
        </ul>
      </section>
    );
  }

  const go = continueBooks(index.books.map((book) => ({ book, status: statusOf(book) })));
  const books = sortBooks(index.books.slice(), query, sort, worked);
  return (
    <section class="home">
      <div class="home-head"><div><h1 class="home-title">Your Books</h1>
      <p class="home-sub">Which one do you want to work on today?</p></div>{!creating && create}</div>
      {creating && create}
      <Tabs series={false} />
      {go.length > 0 && (
        <>
          <p class="home-label">Continue where you left off</p>
          <ul class="continue">
            {go.map(({ book, status }) => {
              const scenes = book.scenes.map((p) => index.notes[p]).filter(Boolean);
              const note = status.go ? index.notes[status.go] : null;
              const named = note ? sceneLabel(scenes, note) : null;
              const to = status.go ? href.write(status.go) : status.phase === 'planning' ? href.flow(book.folder) : href.board('overview', book.folder);
              return (
                <li key={book.folder}>
                  <a href={to}>
                    <span class="book-title">{book.title}</span>
                    <span class="continue-stage">{stageLine(status)}</span>
                    {status.percent != null && <span class="book-progress"><span style={{ width: status.percent + '%' }} /></span>}
                    {status.detail && <span class="meta">{status.detail}</span>}
                    {named && named.chapter && <span class="meta">{named.chapter}</span>}
                    {status.at && <span class="meta">{timeAgo(status.at)}</span>}
                    <span class="go">{status.goLabel} <Icon name="right" size={16} /></span>
                  </a>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {tools}
      {!books.length && <p class="empty">No book matches "{query}".</p>}
      <BookGrid source={source} index={index} books={books} list={view === 'list'} onNew={onCreateBook && !creating ? () => { setCreating(true); window.scrollTo(0, 0); } : undefined} />
      <Warnings list={index.warnings} />
    </section>
  );
}

function seriesBooks(index: VaultIndex, s: SeriesEntry): BookEntry[] {
  return index.books.filter((b) => b.seriesFolder === s.folder);
}

function SeriesCard({ source, index, series, list }: { source: VaultSource; index: VaultIndex; series: SeriesEntry; list: boolean }) {
  const books = seriesBooks(index, series);
  const words = books.reduce((n, b) => n + bookWords(index, b), 0);
  return (
    <li class={list ? 'book-row' : 'series-card'}>
      <a href={href.series(series.folder)}>
        <span class="cover-row">
          {books.slice(0, list ? 1 : 4).map((b) => <Cover key={b.folder} source={source} book={b} small />)}
          {!books.length && <span class="cover small" style={coverPattern(series.name)} />}
        </span>
        <span class="book-text">
          <span class="book-title">{series.name}</span>
          {series.genre && <span class="meta">{series.genre}</span>}
          <span class="meta">{books.length === 1 ? '1 book' : books.length + ' books'}{words ? ' · ' + num(words) + ' words' : ''}{series.status ? ' · ' + series.status : ''}</span>
        </span>
      </a>
    </li>
  );
}

/** One series: its books, and the series notes the boards show. */
export function SeriesPage({ source, index, folder, onCreateBook }: { source: VaultSource; index: VaultIndex; folder: string; onCreateBook?: OnCreateBook }) {
  const [creating, setCreating] = useState(false);
  const s = index.series.find((x) => x.folder === folder);
  if (!s) return <p class="empty">That series is not in the vault. <a href={href.allSeries()}>See every series</a>.</p>;
  const books = seriesBooks(index, s);
  const words = books.reduce((n, b) => n + bookWords(index, b), 0);
  const base = books.find((b) => activeBook(index) && activeBook(index)!.folder === b.folder) || books[books.length - 1];
  const chars = (s.characters || []).length, market = (s.market || []).length, rocket = (s.rocket || []).length;
  return (
    <section class="home">
      <p class="crumb"><a href={href.allSeries()}>Series</a></p>
      <h1>{s.name}</h1>
      <p class="meta">{[s.genre, books.length === 1 ? '1 book' : books.length + ' books', words ? num(words) + ' words' : '', readingLine(words, loadRates())].filter(Boolean).join(' · ')}</p>
      <h2>Books</h2>
      {onCreateBook && (creating
        ? <CreateForm index={index} onCreateBook={onCreateBook} seriesFolder={folder} onClose={() => setCreating(false)} />
        : <div class="buttons"><button type="button" onClick={() => setCreating(true)}><Icon name="plus" size={18} />New book in {s.name}</button></div>)}
      {books.length ? <BookGrid source={source} index={index} books={books} list={false} />
        : <div class="empty-box"><h2>Nothing here yet</h2><p>This series has no books yet.</p></div>}
      {base && (
        <>
          <h2>Shared by every book</h2>
          <ul class="series-links">
            <li><a class="button" href={href.board('characters', base.folder)}><Icon name="people" size={18} />Characters{chars ? ' (' + chars + ')' : ''}</a></li>
            <li><a class="button" href={href.board('market', base.folder)}><Icon name="market" size={18} />Market{market || rocket ? ' (' + [market ? market + ' notes' : '', rocket ? rocket + ' Rocket files' : ''].filter(Boolean).join(', ') + ')' : ''}</a></li>
            <li><a class="button" href={href.note(s.path)}><Icon name="books" size={18} />The series note</a></li>
          </ul>
        </>
      )}
    </section>
  );
}
