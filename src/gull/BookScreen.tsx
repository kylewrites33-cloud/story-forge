// A book in Gull (2026-12-17), laid out like Vellum: the book's parts in reading order on the left, the part that is
// open in the middle, and on the right that part as a Kindle shows it, made again a moment after each change. The look,
// and the check and download of the Kindle file, open in the middle too. On an iPad held upright the list slides in
// over the page and the text and the preview take turns.
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Kindle } from '../lib/kindle.js';
import type { KindleSection } from '../lib/kindle.js';
import { leftOutOf, bookLayout, bookLook, boxVolumes, chapterTexts, isBoxSet, everyMatterPath, storeBooks, bookLookPath, coverFile, epubFiles, kindleFile, lookFolder, lookNotePath, matterPath, matterPictures, seriesFolder, seriesMatterPath, shelfFor, splitNote, starterEveryMatter, starterMatter, starterSeriesMatter, teasersOf, type BookLook, type EpubInput } from '../lib/epub.ts';
import { coverSrc } from '../lib/lookinside.ts';
import { isUnsaved, loadDrafts } from '../lib/drafts.ts';
import { PREF, readPref, writePref } from '../lib/prefs.ts';
import type { BookEntry, DeviceFile, NoteRecord, Schema, VaultIndex, VaultSource } from '../lib/types.ts';
import type { LookAsset } from '../lib/kindle.js';
import { LookPanel } from './LookPanel.tsx';
import { addTeaser, ChapterSettings, PartPage, TeaserPage } from './LayoutPanels.tsx';
import { fileBase64 } from '../lib/books.ts';
import type { TextChange } from '../vault/text.ts';
import type { EditorCommands } from '../write/prose.ts';
import { INSERTS, insertion, pictureName, pictureText, picturesIn, storeLinkInsertion, type InsertKind, type PictureSpot } from './insert.ts';
import { asManuscript, blockAt, boxCandidates, findIn, replaceIn, type FindHit, type FindOptions, boxLine, boxTitles, withVolumeMoved, builtMatter, blockOffset, bookParts, chapterBlocks, followRows, gullChapters, hasPageWords, matterNotePath, pageIdOf, spotOf, withFollowRows, withNewPage, withPageAdded, withPageMoved, withPageOut, withPageRemoved, withPageTitle, withPageWords, type FollowRow, type GullMatter, type GullPart, type MatterScope } from './data.ts';
import { GullMark } from './Mark.tsx';
import { Preview, type Made } from './Preview.tsx';
import { SceneBox, type SaveState } from './SceneBox.tsx';
import { placeHref } from './place.ts';
import { canSend, downloadBytes, sendBytes } from './download.ts';
import { zip } from '../lib/docx.ts';
import { useFlush } from './flush.ts';

const str = (v: unknown) => (typeof v === 'string' ? v : '');
export type SendText = (changes: { path: string; change: TextChange }[]) => Promise<string | null>;
export type SendFiles = (files: DeviceFile[]) => Promise<string | null>;
export type SendScenes = (changes: { path: string; was: string; body: string }[]) => Promise<string | null>;
type Panel = 'part' | 'look' | 'check' | 'find';

export function BookScreen({ source, schema, index, book, part, online, syncing, onSync, sendText, sendScenes, sendFiles, onSaved }: {
  source: VaultSource; schema: Schema; index: VaultIndex; book: BookEntry; part: string; online: boolean; syncing: boolean;
  onSync: () => Promise<void>; sendText: SendText; sendScenes: SendScenes; sendFiles: SendFiles; onSaved: (note: NoteRecord) => void;
}) {
  const data = index.notes[book.path] ? index.notes[book.path].data : {};
  const author = str(data.author);
  // The scenes' words as Kyle has them on this device: typed here, or waiting to save from Sparrow.
  const [live, setLive] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    const drafts = loadDrafts(source.key);
    book.scenes.forEach((p) => { const d = drafts[p]; if (d && isUnsaved(d)) out[p] = d.body; });
    return out;
  });
  // The page is made again a moment after the typing stops, not on every letter.
  const [settled, setSettled] = useState(live);
  useEffect(() => { const t = window.setTimeout(() => setSettled(live), 350); return () => clearTimeout(t); }, [live]);

  const parts = useMemo(() => bookParts(schema, index, book, settled), [schema, index, book, settled]);
  const firstChapter = parts.find((p) => p.kind === 'chapter');
  const remembered = readPref(PREF.gullPart + source.key + ':' + book.folder) || '';
  const openId = [part, remembered].find((id) => id && parts.some((p) => p.id === id)) || (firstChapter ? firstChapter.id : 'title');
  const open = parts.find((p) => p.id === openId) || parts[0];
  useEffect(() => { writePref(PREF.gullPart + source.key + ':' + book.folder, open.id); }, [open.id]);
  const go = (id: string, keepView = false) => { location.hash = placeHref(book.folder, id); setPanel('part'); setList(false); if (!keepView) setView('text'); };

  const [panel, setPanel] = useState<Panel>('part');
  const [list, setList] = useState(false);
  const [view, setView] = useState<'text' | 'preview'>('text');
  const [look, setLook] = useState<BookLook>(() => bookLook(index, book));
  const savedLook = useMemo(() => bookLook(index, book), [index, book]);
  // Whose look Look is changing: the series' (every book) or this book's own.
  const ownLook = lookNotePath(index, book) === bookLookPath(book);
  const [lookScope, setLookScope] = useState<'series' | 'book'>(ownLook ? 'book' : 'series');

  // The cover's bytes, read once (the Kindle file carries the full-size picture in the book's Cover folder).
  const [cover, setCover] = useState<EpubInput['cover']>(undefined);
  useEffect(() => {
    let gone = false;
    (async () => {
      if (!source.readBytes) return;
      const f = coverFile((await source.tree()).files, book.folder);
      if (!f) return;
      const bytes = new Uint8Array(await (await source.readBytes(f.path, f.sha)).arrayBuffer());
      if (!gone) setCover({ bytes, type: f.type });
    })().catch(() => { /* offline: the preview has no cover until the next open */ });
    return () => { gone = true; };
  }, [source, book.folder, book.cover]);

  // The look's fonts and pictures (Gull, phase 2), read once each by path and blob sha; the look being tried in Look
  // fetches what it needs as it is chosen. `got` counts reads, so the book is made again when one arrives.
  const shown = panel === 'look' ? look : savedLook;
  const folder = lookFolder(panel === 'look' && lookScope === 'book' ? bookLookPath(book) : lookNotePath(index, book));
  const store = useRef<Record<string, Uint8Array>>({});
  const [got, setGot] = useState(0);
  // The pictures on front and back pages (a map; phase 3) and inside chapters (phase 3b), found in the vault's tree. Until
  // the tree is read, the ready check leaves pictures alone (null).
  const [pics, setPics] = useState<LookAsset[] | null>(null);
  // Which store's file the preview, the check and Make show (phase 4); Kindle each time Gull opens.
  const [shop, setShop] = useState('kindle');
  const matterNow = useMemo(() => builtMatter(index, book, shop), [index, book, shop]);
  const layout = useMemo(() => bookLayout(index, book), [index, book]);
  const teasers = useMemo(() => teasersOf(schema, index, layout), [schema, index, layout]);
  const ms = useMemo(() => asManuscript(gullChapters(schema, index, book, settled)), [schema, index, book, settled]);
  // A box set (2026-12-19): its books, each made from its own chapters as they are now.
  const boxSet = isBoxSet(index, book);
  const volumes = useMemo(() => (boxSet ? boxVolumes(schema, index, book) : null), [boxSet, schema, index, book]);
  const volumeFolders = (volumes || []).filter(Boolean).map((v) => v!.folder || '');
  const texts = useMemo(() => chapterTexts(ms, teasers, volumes, layout), [ms, teasers, volumes, layout]);
  // Looked for again only when the pictures named change, not at every letter typed.
  const picKey = Kindle.pictureAssets(matterNow, [], texts).map((a) => a.file).join('|');
  useEffect(() => {
    let gone = false;
    source.tree().then((t) => { if (!gone) setPics(matterPictures(t.files, matterNow, book, texts, volumeFolders)); }).catch(() => { /* offline */ });
    return () => { gone = true; };
  }, [source, picKey, index]);
  const want = Kindle.lookAssets(shown, folder).concat(pics || []);
  const wantKey = want.map((a) => a.path).join('|');
  useEffect(() => {
    if (!source.readBytes || !want.length) return;
    let gone = false;
    (async () => {
      const files = (await source.tree()).files;
      for (const a of want) {
        const f = files.find((x) => x.path === a.path);
        if (!f || store.current[a.path + '@' + f.sha]) continue;
        const bytes = new Uint8Array(await (await source.readBytes!(f.path, f.sha)).arrayBuffer());
        store.current[a.path + '@' + f.sha] = bytes;
        store.current[a.path] = bytes;
        if (!gone) setGot((n) => n + 1);
      }
    })().catch(() => { /* offline: the preview goes without it until it can be read */ });
    return () => { gone = true; };
  }, [source, wantKey, index]);
  const assets: (LookAsset & { data: Uint8Array })[] = want.filter((a) => store.current[a.path]).map((a) => ({ ...a, data: store.current[a.path] }));

  // The book as the Kindle file makes it, from the same notes, with this device's waiting words in.
  const built = useMemo(() => {
    const body = (p: string) => (index.notes[p] ? index.notes[p].body : '');
    const matter = matterNow;
    const sections: KindleSection[] = Kindle.mergeMatter(Kindle.mergeMatter(Kindle.matterSections(body(matterPath(book))), Kindle.matterSections(body(seriesMatterPath(book)))), Kindle.matterSections(body(everyMatterPath)));
    const input: EpubInput = {
      title: book.title, author, manuscript: ms, matter, cover,
      series: { name: book.seriesName, number: book.number }, subtitle: Kindle.subtitleOf(book.title, data), publisher: str(data.publisher), publisherUrl: str(data.publisher_url),
      look: Kindle.lookReady(shown, assets.map((a) => a.key)), assets, layout, teasers, store: shop, shelf: shelfFor(index, shop),
      volumes: volumes || undefined, boxContents: str(data.box_contents), meta: Kindle.bookMeta(data)
    };
    const made = epubFiles(input);
    const sb = storeBooks(index, book, shop);
    // Words a writing mark leaves out of the book, and highlights still in it, from the words as typed (Gull audit, 2026-12-19).
    const lo = leftOutOf(schema, index, book, settled);
    return { made, check: Kindle.check({ pages: made.pages, matter: sections, cover: cover ? cover.bytes : null, author, pictures: pics ? pics.map((p) => p.name) : undefined,
      store: shop, dropped: made.dropped, unlinked: made.unlinked, gaps: Kindle.storeGaps(sb.books, sb.current, shop), box: volumes ? Kindle.boxProblems(boxTitles(index, book), volumes) : [], details: input.meta ? input.meta.problems : [],
      left: lo.left, marked: lo.marked }) };
  }, [schema, index, book, ms, volumes, matterNow, layout, teasers, cover, shown, got, wantKey, pics, shop, settled]);

  // Where each scene's writing box saves, for the line at the top.
  const [states, setStates] = useState<Record<string, { state: SaveState; message?: string }>>({});
  const onState = useCallback((path: string, state: SaveState, message?: string) => setStates((s) => ({ ...s, [path]: { state, message } })), []);
  const said = Object.values(states);
  const stateLine = said.some((s) => s.state === 'error') ? 'Not saved' : said.some((s) => s.state === 'saving') ? 'Saving…'
    : said.some((s) => s.state === 'typing') ? 'Typing…' : said.some((s) => s.state === 'device') ? (online ? 'Kept on this device' : 'Offline: kept on this device') : syncing ? 'Reading the vault…' : 'Saved';
  const note = said.map((s) => s.message).find(Boolean);

  // The jump between the text and the preview.
  const [here, setHere] = useState(-1);
  useEffect(() => setHere(-1), [open.id]);
  const boxes = useRef<Record<string, { c: { current: EditorCommands | null }; lead: number }>>({});
  const onCommands = useCallback((path: string, c: { current: EditorCommands | null }, lead: number) => { boxes.current[path] = { c, lead }; }, []);
  const blocks = useMemo(() => (open.kind === 'chapter' ? chapterBlocks(open.chapter) : []), [open]);
  const onCaret = useCallback((path: string, body: string, offset: number) => setHere(blockAt(blocks, path, body, offset)), [blocks]);
  const onBlock = useCallback((i: number) => {
    const b = blocks[i];
    if (!b) return;
    setHere(i);
    const box = boxes.current[b.path];
    const body = live[b.path] != null ? live[b.path] : index.notes[b.path] ? index.notes[b.path].body : '';
    const at = blockOffset(body, b.text);
    if (!box || !box.c.current || at < 0) return;
    const start = Math.max(0, at - box.lead), first = b.text.split('\n')[0];
    box.c.current.show(start, start + first.length);
    box.c.current.reveal(start, start + first.length);
    setView('text');
  }, [blocks, live, index]);
  const onLive = useCallback((path: string, body: string) => setLive((l) => (l[path] === body ? l : { ...l, [path]: body })), []);

  const pageId = panel === 'look' ? (open.kind === 'chapter' && open.chapter.parts.length ? pageIdOf(parts, open.id, shown) : pageIdOf(parts, firstChapter ? firstChapter.id : '', shown)) : pageIdOf(parts, open.id, shown);
  // Vellum's arrows over the preview, and a page turned past the first or last screen: the part before or after that
  // makes a page of the book (one page shared by several back pages counts once), or the contents.
  const onGo = (to: 'prev' | 'next' | 'contents') => {
    if (to === 'contents') { go('contents', true); return; }
    const shownParts = parts.filter((p) => pageIdOf(parts, p.id, shown));
    const pages = shownParts.map((p) => pageIdOf(parts, p.id, shown));
    const at = shownParts.findIndex((p) => p.id === open.id);
    const here = at >= 0 ? pages[at] : pageId;
    if (to === 'next') { const k = pages.findIndex((pg, i) => i > at && pg !== here); if (k >= 0) go(shownParts[k].id, true); }
    else { for (let i = (at >= 0 ? at : pages.length) - 1; i >= 0; i--) if (pages[i] !== here) { const first = pages.indexOf(pages[i]); go(shownParts[first].id, true); break; } }
  };
  // A link in the preview to another page of the book (the contents): open the first part that makes that page.
  const onPage = (pid: string) => { const p = parts.find((x) => pageIdOf(parts, x.id, shown) === pid); if (p) go(p.id, true); };
  const empty = open.kind === 'chapter' ? 'This chapter has no words yet, so it is not in the book.' : open.kind === 'matter' ? 'This page has no words, so it is left out of the book.'
    : open.kind === 'volume' && !open.inBook ? (open.volume ? open.label + ' has no written chapters yet, so it is left out of the box set.' : 'No book is called ' + open.title + ', so it is left out.') : '';
  const problems = built.check.problems.length;

  return (
    <div class={'gull-book' + (list ? ' list-open' : '') + ' view-' + view}>
      <header class="gull-top">
        <a class="gull-home" href="#/" title="All books"><GullMark size={30} /><span>Gull</span></a>
        <button type="button" class="gull-list-button" aria-expanded={list} onClick={() => setList(!list)}>Parts</button>
        <h1 class="gull-title">{book.title}</h1>
        <span class={'gull-state' + (said.some((s) => s.state === 'error') ? ' error' : '')} role="status" title={note || ''}>{stateLine}</span>
        <div class="gull-actions">
          <div class="gull-seg gull-view" role="group" aria-label="Show">
            <button type="button" class={view === 'text' ? 'on' : ''} aria-pressed={view === 'text'} onClick={() => setView('text')}>Text</button>
            <button type="button" class={view === 'preview' ? 'on' : ''} aria-pressed={view === 'preview'} onClick={() => setView('preview')}>Preview</button>
          </div>
          {!boxSet && <button type="button" class={panel === 'find' ? 'on' : ''} aria-pressed={panel === 'find'} onClick={() => setPanel(panel === 'find' ? 'part' : 'find')}>Find</button>}
          <button type="button" class={panel === 'look' ? 'on' : ''} aria-pressed={panel === 'look'} onClick={() => { setPanel(panel === 'look' ? 'part' : 'look'); setLook(bookLook(index, book)); setLookScope(ownLook ? 'book' : 'series'); }}>Look</button>
          <button type="button" class={(panel === 'check' ? 'on ' : '') + (problems ? 'warn' : 'good')} aria-pressed={panel === 'check'} onClick={() => setPanel(panel === 'check' ? 'part' : 'check')}>
            {problems ? 'Check (' + problems + ')' : 'Ready'}
          </button>
          <a class="button" href={'../' + (open.kind === 'chapter' && open.chapter.scenes[0] ? '#/chapter/' + encodeURIComponent(open.chapter.scenes[0]) : '#/book/' + encodeURIComponent(book.folder))}>Open in Sparrow</a>
        </div>
      </header>
      {note && <p class="gull-note" role="status">{note}</p>}
      <div class="gull-panes">
        <nav class="gull-parts" aria-label="The book's parts">
          <PartList parts={parts} open={open.id} go={go} index={index} book={book} author={author} sendText={sendText} />
        </nav>
        {list && <div class="gull-scrim" onClick={() => setList(false)} />}
        <main class="gull-text">
          {panel === 'look' ? <LookPanel index={index} book={book} look={look} setLook={setLook} saved={savedLook} scope={lookScope} setScope={setLookScope} ownLook={ownLook} sendText={sendText} sendFiles={sendFiles} onClose={() => setPanel('part')} />
            : panel === 'find' ? <FindPanel source={source} index={index} parts={parts} live={live} sendScenes={sendScenes} go={go} onClose={() => setPanel('part')} />
            : panel === 'check' ? <CheckPanel source={source} schema={schema} index={index} book={book} check={built.check} shop={shop} setShop={setShop} onClose={() => setPanel('part')} />
              : <PartPanel key={open.id + (open.kind === 'matter' ? ':' + open.page.from + ':' + open.page.at : '')} source={source} index={index} book={book} part={open} author={author} sendText={sendText} sendFiles={sendFiles} onSaved={onSaved} onLive={onLive}
                onCaret={onCaret} onState={onState} onCommands={onCommands} cover={cover} onSync={onSync} go={go} />}
        </main>
        <aside class="gull-side" aria-label="Preview">
          <Preview made={built.made as Made} page={pageId} spot={panel === 'part' ? spotOf(parts, open.id, shown) : ''} empty={empty} here={panel === 'part' && open.kind === 'chapter' ? here : -1} onBlock={open.kind === 'chapter' ? onBlock : undefined}
            cover={pageId === 'title' ? coverSrc(built.made) : ''} onGo={panel === 'part' ? onGo : undefined} onPage={panel === 'part' ? onPage : undefined} onStore={setShop} />
        </aside>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------- the list

function PartList({ parts, open, go, index, book, author, sendText }: { parts: GullPart[]; open: string; go: (id: string) => void; index: VaultIndex; book: BookEntry; author: string; sendText: SendText }) {
  const [adding, setAdding] = useState<'front' | 'back' | null>(null);
  const [name, setName] = useState('');
  const [said, setSaid] = useState('');
  const add = async () => {
    const title = name.trim();
    if (!title || !adding) return;
    const path = matterPath(book);
    const n = index.notes[path];
    const was = n ? n.body.replace(/^\n+/, '') : '';
    const problem = await sendText([{ path, change: { what: 'words', of: 'matter', was, body: withNewPage(was, adding, title), start: splitNote(starterMatter(author)).head, name: book.title } }]);
    setSaid(problem || '');
    setAdding(null);
    setName('');
  };
  const row = (p: GullPart) => (
    <li key={p.id}>
      <button type="button" class={'gull-part kind-' + p.kind + (p.id === open ? ' on' : '') + (p.kind === 'matter' && !p.inBook ? ' out' : '') + (p.kind === 'chapter' && !p.chapter.parts.length ? ' out' : '') + ((p.kind === 'part' || p.kind === 'teaser') && !p.inBook ? ' out' : '')}
        aria-current={p.id === open ? 'page' : undefined} onClick={() => go(p.id)}>
        <span class="t">{p.kind === 'chapter' ? listName(p.label, p.chapter.title) : p.label}</span>
        {p.kind === 'chapter' && !p.chapter.parts.length && <span class="sub">No words yet, left out</span>}
        {p.kind === 'part' && <span class="sub">{p.part.subtitle || 'Part page'}</span>}
        {p.kind === 'volume' && <span class="sub">{!p.volume ? 'No book has this title' : !p.inBook ? 'No chapters yet, left out' : (p.volume.number != null ? 'Book ' + p.volume.number + ' · ' : '') + p.volume.chapters.length + (p.volume.chapters.length === 1 ? ' chapter' : ' chapters')}</span>}
        {p.kind === 'teaser' && <span class="sub">{p.inBook ? 'Teaser: its first ' + (p.teaser.chapters === 1 ? 'chapter' : p.teaser.chapters + ' chapters') : 'Teaser: no chapters yet, left out'}</span>}
        {p.kind === 'matter' && p.page.from === 'series' && <span class="sub">For every {book.seriesName} book</span>}
        {p.kind === 'matter' && p.page.from === 'every' && <span class="sub">For every book</span>}
        {p.kind === 'matter' && !p.inBook && <span class="sub">No words yet, left out</span>}
      </button>
    </li>
  );
  const front = parts.filter((p) => p.kind === 'title' || (p.kind === 'matter' && p.page.place === 'front'));
  const chapters = parts.filter((p) => p.kind === 'contents' || p.kind === 'chapter' || p.kind === 'part' || p.kind === 'volume');
  const boxSet = parts.some((p) => p.kind === 'volume') || isBoxSet(index, book);
  const back = parts.filter((p) => p.kind === 'teaser' || (p.kind === 'matter' && p.page.place === 'back'));
  const adder = (place: 'front' | 'back') => adding === place ? (
    <form class="gull-add" onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <input value={name} placeholder={place === 'front' ? 'Half title, Dedication, Map…' : 'Acknowledgments, Next in the series…'} aria-label="The new page's name" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
      <button type="submit" class="primary" disabled={!name.trim()}>Add</button>
      <button type="button" class="link" onClick={() => setAdding(null)}>Cancel</button>
    </form>
  ) : <button type="button" class="link gull-add-link" onClick={() => { setAdding(place); setName(''); }}>{place === 'front' ? '+ Front page' : '+ Back page'}</button>;
  return (
    <>
      <div class="gull-list-book"><strong>{book.title}</strong>{author && <span>{author}</span>}</div>
      <h2>Front</h2>
      <ul>{front.map(row)}</ul>
      {adder('front')}
      <h2>{boxSet ? 'Books' : 'Chapters'}</h2>
      <ul>{chapters.map(row)}</ul>
      {boxSet && <AddVolume index={index} book={book} sendText={sendText} onSaid={setSaid} />}
      <h2>Back</h2>
      <ul>{back.map(row)}</ul>
      {adder('back')}
      {!boxSet && <button type="button" class="link gull-add-link" onClick={() => void addTeaser(index, book, sendText).then((p) => setSaid(p || ''))}>+ Teaser</button>}
      {said && <p class="hint" role="status">{said}</p>}
    </>
  );
}

const chapterLabel = (heading: string) => heading.replace(/:.*$/, '');
/** A chapter on one line, as Vellum lists it: "5. The Farmstead"; "Prologue: Before" and the like as they are. */
const listName = (label: string, title: string) => {
  const m = /^Chapter\s+(\S+?)(?::\s*(.*))?$/.exec(label);
  return m ? m[1] + '. ' + (m[2] || title || 'No title yet') : label;
};

// ---------------------------------------------------------------------------------------------------- the open part

function PartPanel(props: {
  source: VaultSource; index: VaultIndex; book: BookEntry; part: GullPart; author: string; sendText: SendText; onSaved: (n: NoteRecord) => void;
  onLive: (path: string, body: string) => void; onCaret: (path: string, body: string, offset: number) => void;
  onState: (path: string, state: SaveState, message?: string) => void; onCommands: (path: string, c: { current: EditorCommands | null }, lead: number) => void;
  cover: EpubInput['cover']; onSync: () => Promise<void>; sendFiles: SendFiles; go: (id: string) => void;
}) {
  const { part } = props;
  if (part.kind === 'chapter') return <ChapterPanel {...props} chapter={part.chapter} label={part.label} />;
  if (part.kind === 'matter') return <MatterPanel index={props.index} book={props.book} page={part.page} author={props.author} sendText={props.sendText} sendFiles={props.sendFiles} />;
  if (part.kind === 'part') return <PartPage index={props.index} book={props.book} part={part.part} n={part.n} sendText={props.sendText} />;
  if (part.kind === 'teaser') return <TeaserPage index={props.index} book={props.book} teaser={part.teaser} n={part.n} inBook={part.inBook} sendText={props.sendText} />;
  if (part.kind === 'volume') return <VolumePanel index={props.index} book={props.book} part={part} sendText={props.sendText} go={props.go} />;
  if (part.kind === 'title') return <TitlePanel index={props.index} book={props.book} sendText={props.sendText} cover={props.cover} />;
  if (isBoxSet(props.index, props.book)) return <BoxContents index={props.index} book={props.book} sendText={props.sendText} />;
  return (
    <div class="gull-panel">
      <h2>Contents</h2>
      <p class="hint">Gull makes the contents from the chapters automatically. Look sets how it lists them.</p>
    </div>
  );
}

function ChapterPanel({ source, index, book, chapter, label, sendText, sendFiles, go, onSaved, onLive, onCaret, onState, onCommands }: {
  source: VaultSource; index: VaultIndex; book: BookEntry; label: string; sendText: SendText; sendFiles: SendFiles; go: (id: string) => void;
  chapter: GullPart extends infer P ? P extends { kind: 'chapter'; chapter: infer C } ? C : never : never;
  onSaved: (n: NoteRecord) => void; onLive: (path: string, body: string) => void; onCaret: (path: string, body: string, offset: number) => void;
  onState: (path: string, state: SaveState, message?: string) => void; onCommands: (path: string, c: { current: EditorCommands | null }, lead: number) => void;
}) {
  const notes = chapter.scenes.map((p) => index.notes[p]).filter(Boolean) as NoteRecord[];
  const m = /^Chapter\s+(\S+)\s*:\s*(.+)$/.exec(chapter.heading);
  // The Insert row (phase 3b) puts a block where the cursor was last, in whichever scene that was; before Kyle has been
  // in the chapter, at the end of its last scene.
  const last = useRef('');
  const boxes = useRef<Record<string, { current: EditorCommands | null }>>({});
  // Each scene's words as typed, for the chapter's list of pictures.
  const [bodies, setBodies] = useState<Record<string, string>>({});
  const live = useCallback((p: string, body: string) => { setBodies((b) => (b[p] === body ? b : { ...b, [p]: body })); onLive(p, body); }, [onLive]);
  const caret = useCallback((p: string, body: string, at: number) => { last.current = p; onCaret(p, body, at); }, [onCaret]);
  const commands = useCallback((p: string, c: { current: EditorCommands | null }, lead: number) => { boxes.current[p] = c; onCommands(p, c, lead); }, [onCommands]);
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const put = (kind: InsertKind, file = ''): boolean => {
    const path = last.current && boxes.current[last.current] ? last.current : notes.length ? notes[notes.length - 1].path : '';
    const c = path && boxes.current[path] ? boxes.current[path].current : null;
    if (!c) { setSaid({ error: true, text: 'This chapter has no words to put it in yet.' }); return false; }
    const text = c.text();
    const sel = c.selection() || { start: text.length, end: text.length };
    const ins = insertion(kind, text, sel.start, sel.end, file);
    c.replaceRange(ins.start, ins.end, ins.text);
    c.select(ins.select[0], ins.select[1]);
    setSaid(null);
    return true;
  };
  // A store link to a book where the cursor was (2026-12-19): selected words become the link's words.
  const putLink = (title: string) => {
    const path = last.current && boxes.current[last.current] ? last.current : notes.length ? notes[notes.length - 1].path : '';
    const c = path && boxes.current[path] ? boxes.current[path].current : null;
    if (!c) { setSaid({ error: true, text: 'This chapter has no words to put it in yet.' }); return; }
    const text = c.text();
    const sel = c.selection() || { start: text.length, end: text.length };
    const series = title.startsWith('series:'), name = series ? title.slice(7) : title;
    const ins = storeLinkInsertion(text, sel.start, sel.end, name, series);
    c.replaceRange(ins.start, ins.end, ins.text);
    c.select(ins.select[0], ins.select[1]);
    setSaid({ error: false, text: 'Store link put in. Each store\'s file links to ' + (series ? 'the ' + name + ' series' : name) + ' in that store.' });
  };
  // The book's pictures, for a chapter's own heading picture (2026-12-19).
  const [pictures, setPictures] = useState<string[]>([]);
  useEffect(() => {
    let gone = false;
    source.tree().then((t) => { if (!gone) setPictures(t.files.map((f) => f.path).filter((p) => p.startsWith(book.folder + '/Pictures/') && /\.(png|jpe?g)$/i.test(p)).map((p) => p.slice(book.folder.length + 10))); }).catch(() => { /* offline */ });
    return () => { gone = true; };
  }, [source, book.folder]);
  /** A picture from the device saved into the book's Pictures folder under a name no other picture has: its name. */
  const savePicture = async (f: File): Promise<string | null> => {
    if (!/^image\/(png|jpeg)$/.test(f.type)) { setSaid({ error: true, text: 'That picture is not a PNG or JPEG. Save it as one and choose it again.' }); return null; }
    if (f.size > 5 * 1024 * 1024) { setSaid({ error: true, text: 'That picture is over 5 MB, which makes the book heavy to download. Choose a smaller one.' }); return null; }
    setSaid({ error: false, text: 'Saving the picture…' });
    // A name no other picture of the book has, so no picture is written over.
    let name = pictureName(f.name, f.type);
    try {
      const have = new Set((await source.tree()).files.map((x) => x.path.toLowerCase()));
      const stem = name.replace(/\.[^.]+$/, ''), ext = name.slice(stem.length);
      for (let n = 2; have.has((book.folder + '/Pictures/' + name).toLowerCase()); n++) name = stem + '-' + n + ext;
    } catch { /* offline: the save below says so */ }
    const problem = await sendFiles([{ path: book.folder + '/Pictures/' + name, taken: 'refuse', base64: await fileBase64(f), message: 'pictures: ' + name + ' for ' + book.title }]);
    if (problem) { setSaid({ error: true, text: problem }); return null; }
    setSaid(null);
    setPictures((p) => p.concat(name));
    return name;
  };
  const addPicture = async (f: File | undefined) => {
    if (!f) return;
    const name = await savePicture(f);
    if (!name) return;
    if (put('picture', name)) setSaid({ error: false, text: 'Picture saved in the book\'s Pictures folder and put in the chapter.' });
  };
  return (
    <div class="gull-panel gull-chapter">
      <header class="gull-chapter-head">
        {/* Vellum's way (2026-12-19, Kyle: "not reinventing the UI where vellum's is sufficient"): the chapter's name,
            one slim row to insert with, the settings behind one line. */}
        <h2 class="gull-chapter-title" title="Change a line here and it changes in Sparrow too: it is the same chapter.">{m ? m[1] + '. ' + m[2] : chapter.heading}</h2>
        <div class="gull-insert" role="toolbar" aria-label="Insert in the chapter">
          <details class="gull-insert-menu">
            <summary>Insert</summary>
            <div class="gull-insert-items">
              {INSERTS.map((it) => it.kind === 'picture'
                ? <label key={it.kind} class="button" title={it.hint}>{it.label}<input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { const i = e.target as HTMLInputElement; void addPicture(i.files ? i.files[0] : undefined); i.value = ''; const d = i.closest('details'); if (d) d.open = false; }} /></label>
                : <button key={it.kind} type="button" class="button" title={it.hint} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { put(it.kind); const d = (e.currentTarget as HTMLElement).closest('details'); if (d) d.open = false; }}>{it.label}</button>)}
            </div>
          </details>
          <StoreLinkPicker index={index} onPick={putLink} />
          <span class="gull-wordcount">{chapter.words.toLocaleString()} words</span>
        </div>
        <details class="gull-chapter-settings">
          <summary>Chapter settings</summary>
          <ChapterSettings index={index} book={book} chapter={chapter} label={chapter.parts.length ? label : ''} sendText={sendText} go={go} pictures={pictures} upload={savePicture} />
        </details>
        {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
        <ChapterPictures notes={notes} live={bodies} boxes={boxes} />
      </header>
      {notes.map((n, i) => (
        <div key={n.path} class="gull-scene">
          {i > 0 && <p class="gull-break" aria-hidden="true">* * *</p>}
          <SceneBox source={source} note={n} label={'The words of ' + (str(n.data.title) || 'this scene')} onLive={live} onCaret={caret} onSaved={onSaved} onState={onState} commands={commands} />
        </div>
      ))}
      {!notes.length && <p class="hint">This chapter has no scenes.</p>}
    </div>
  );
}

/** The chapter's pictures with their size, wrap and caption (2026-12-19, Vellum's picture settings). A change is made in
 * the scene's own words, where the picture is written, so it saves as typing does. */
function ChapterPictures({ notes, live, boxes }: { notes: NoteRecord[]; live: Record<string, string>; boxes: { current: Record<string, { current: EditorCommands | null }> } }) {
  const all: { path: string; k: number; spot: PictureSpot }[] = [];
  notes.forEach((n) => picturesIn(live[n.path] != null ? live[n.path] : n.body).forEach((spot, k) => all.push({ path: n.path, k, spot })));
  if (!all.length) return null;
  const change = (path: string, k: number, v: Partial<PictureSpot>) => {
    const c = boxes.current[path] ? boxes.current[path].current : null;
    if (!c) return;
    const spot = picturesIn(c.text())[k];
    if (!spot) return;
    c.replaceRange(spot.start, spot.end, pictureText({ ...spot, ...v }));
  };
  return (
    <details class="gull-pictures">
      <summary>Pictures in this chapter ({all.length})</summary>
      {all.map(({ path, k, spot }) => (
        <div class="gull-picture-row" key={path + ':' + k + ':' + spot.file}>
          <span class="t">{spot.file}</span>
          <select aria-label={'Size of ' + spot.file} value={spot.size} onChange={(e) => change(path, k, { size: (e.target as HTMLSelectElement).value })}>
            {Kindle.PICTURE_SIZES.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
          </select>
          <select aria-label={'Text round ' + spot.file} value={spot.wrap} disabled={spot.size === 'full'} onChange={(e) => change(path, k, { wrap: (e.target as HTMLSelectElement).value })}>
            {Kindle.PICTURE_WRAPS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
          </select>
          <input aria-label={'Caption of ' + spot.file} placeholder="Caption (optional)" value={spot.caption} onChange={(e) => change(path, k, { caption: (e.target as HTMLInputElement).value })} />
          <input aria-label={'Words for readers who cannot see ' + spot.file} placeholder="What it shows, for screen readers" value={spot.alt} onChange={(e) => change(path, k, { alt: (e.target as HTMLInputElement).value })} />
        </div>
      ))}
      <p class="hint">Text runs round a picture only when it is not full width. Kindle shows the caption under the picture in small italics.</p>
    </details>
  );
}

// ---------------------------------------------------------------------------------------------------- box sets

/** Save a box set's books (its box_set line on Book.md). */
const saveBox = (book: BookEntry, titles: string[], sendText: SendText) =>
  sendText([{ path: book.path, change: { what: 'details', values: { box_set: boxLine(titles) }, name: book.title } }]);

/** "+ Add a book" under a box set's books: the series' books not in it yet. */
function AddVolume({ index, book, sendText, onSaid }: { index: VaultIndex; book: BookEntry; sendText: SendText; onSaid: (s: string) => void }) {
  const titles = boxTitles(index, book);
  const have = new Set(titles.map((t) => t.toLowerCase()));
  const free = boxCandidates(index, book.seriesFolder, book.path).filter((b) => !have.has(b.title.toLowerCase()));
  if (!free.length) return null;
  return (
    <select class="gull-add-link" aria-label="Add a book to the box set" value="" onChange={(e) => {
      const t = (e.target as HTMLSelectElement).value;
      (e.target as HTMLSelectElement).value = '';
      if (t) void saveBox(book, titles.concat([t]), sendText).then((p) => onSaid(p || t + ' added to the box set.'));
    }}>
      <option value="">+ Add a book…</option>
      {free.map((b) => <option key={b.path} value={b.title}>{(b.number != null ? b.number + '. ' : '') + b.title}</option>)}
    </select>
  );
}

/** One book of a box set: where it comes from, and moving it or taking it out of the set. Its words are that book's. */
function VolumePanel({ index, book, part, sendText, go }: { index: VaultIndex; book: BookEntry; part: Extract<GullPart, { kind: 'volume' }>; sendText: SendText; go: (id: string) => void }) {
  const titles = boxTitles(index, book);
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const v = part.volume;
  const from = v ? index.books.find((b) => b.folder === v.folder) : null;
  const save = async (next: string[], done: string, then?: string) => {
    const problem = await saveBox(book, next, sendText);
    setSaid(problem ? { error: true, text: problem } : { error: false, text: done });
    if (!problem && then) go(then);
  };
  return (
    <div class="gull-panel gull-volume">
      <p class="num">{v && v.number != null ? 'Book ' + Kindle.numberWord(v.number) : 'In the box set'}</p>
      <h2>{part.label}</h2>
      {!v ? <p class="error">No book in the vault is called {part.title}. Take it out, or rename it here to match the book's title.</p>
        : <p class="hint">{v.chapters.length ? v.chapters.length + (v.chapters.length === 1 ? ' chapter' : ' chapters') + ', made from ' + v.title + ' as it is now. Change a line in that book and the box set has it too.' : v.title + ' has no written chapters yet, so it is left out of the box set until it has.'}</p>}
      <p class="hint">In the file it starts with its own title page ("{v && v.number != null ? 'Book ' + Kindle.numberWord(v.number) + ' ' : ''}{part.label}"), then its chapters with their own numbers. Its front and back pages stay with the book; the box set's own pages are the ones in this list.</p>
      <p class="buttons">
        {from && <a class="button" href={placeHref(from.folder)}>Open {from.title} in Gull</a>}
        <button type="button" disabled={part.n === 0} onClick={() => void save(withVolumeMoved(titles, part.n, -1), 'Moved up.', 'vol:' + (part.n - 1))}>Move up</button>
        <button type="button" disabled={part.n >= titles.length - 1} onClick={() => void save(withVolumeMoved(titles, part.n, 1), 'Moved down.', 'vol:' + (part.n + 1))}>Move down</button>
        <button type="button" class="link" onClick={() => void save(titles.filter((_, i) => i !== part.n), part.title + ' taken out of the box set. The book itself is not changed.', 'contents')}>Take it out of the box set</button>
      </p>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
    </div>
  );
}

/** A box set's contents: each book with its chapters under it, or the books alone. */
function BoxContents({ index, book, sendText }: { index: VaultIndex; book: BookEntry; sendText: SendText }) {
  const data = index.notes[book.path] ? index.notes[book.path].data : {};
  const now = str(data.box_contents) === 'books' ? 'books' : 'chapters';
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const set = async (to: 'chapters' | 'books') => {
    if (to === now) return;
    const problem = await sendText([{ path: book.path, change: { what: 'details', values: { box_contents: to }, name: book.title } }]);
    setSaid(problem ? { error: true, text: problem } : null);
  };
  return (
    <div class="gull-panel">
      <h2>Contents</h2>
      <p class="hint">Made from the box set: each book, and after them the back pages. A Kindle's own Go To menu uses it too.</p>
      <div class="gull-seg" role="group" aria-label="What the contents lists">
        <button type="button" class={now === 'chapters' ? 'on' : ''} aria-pressed={now === 'chapters'} onClick={() => void set('chapters')}>Books and their chapters</button>
        <button type="button" class={now === 'books' ? 'on' : ''} aria-pressed={now === 'books'} onClick={() => void set('books')}>The books alone</button>
      </div>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
    </div>
  );
}

/** Which note a page is written in, as Kyle chooses it: Vellum's shared elements (2026-12-19). */
const SCOPE_LABEL = (book: BookEntry): Record<MatterScope, string> => ({ book: 'Only ' + book.title, series: 'Every ' + book.seriesName + ' book', every: 'Every book, every series' });

/** What a page said as it moved to another note: the panel opens afresh on the page where it now is, and says it there. */
let carried: { title: string; text: string; at: number } | null = null;

function MatterPanel({ index, book, page, author, sendText, sendFiles }: { index: VaultIndex; book: BookEntry; page: GullMatter; author: string; sendText: SendText; sendFiles: SendFiles }) {
  const path = matterNotePath(book, page.from);
  const note = index.notes[path];
  const noteBody = note ? note.body.replace(/^\n+/, '') : '';
  const [words, setWords] = useState(page.body);
  const [title, setTitle] = useState(page.title);
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(() => {
    // The vault's notes change one after the other, so the panel may open afresh more than once in those seconds.
    return carried && carried.title === page.title && Date.now() - carried.at < 8000 ? { error: false, text: carried.text } : null;
  });
  const timer = useRef(0);
  const area = useRef<HTMLTextAreaElement>(null);
  const starter = (from: MatterScope) => splitNote(from === 'book' ? starterMatter(author) : from === 'series' ? starterSeriesMatter(author) : starterEveryMatter(author)).head;
  const nameOf = (from: MatterScope) => (from === 'book' ? book.title : from === 'series' ? book.seriesName : 'every book');
  const send = async (body: string, done: string) => {
    const problem = await sendText([{ path, change: { what: 'words', of: 'matter', was: noteBody, body, start: starter(page.from), name: nameOf(page.from) } }]);
    setSaid(problem ? { error: true, text: problem } : { error: false, text: done });
  };
  // The words waiting for the pause to end. They are sent at once when the panel closes or the app is put away, so the
  // last words typed are never lost (Gull audit, 2026-12-19); the page name too, when it was changed and not yet saved.
  const pending = useRef<string | null>(null);
  const flushWords = () => {
    clearTimeout(timer.current);
    const w = pending.current;
    pending.current = null;
    if (w != null) void send(withPageWords(noteBody, page.at, w), 'Saved.');
  };
  const saveWords = (w: string) => { clearTimeout(timer.current); pending.current = w; timer.current = window.setTimeout(flushWords, 1500); };
  const change = (w: string) => { setWords(w); setSaid({ error: false, text: 'Typing…' }); saveWords(w); };
  const renamed = useRef(false);
  const rename = () => { if (title.trim() && title.trim() !== page.title && !renamed.current) { renamed.current = true; void send(withPageTitle(noteBody, page.at, title), 'Renamed.'); } };
  useFlush(() => { flushWords(); rename(); });
  // The note with the words still waiting put in, for a change that moves the page: it carries them in the same save.
  const withWaiting = () => {
    clearTimeout(timer.current);
    const w = pending.current;
    pending.current = null;
    return w != null ? withPageWords(noteBody, page.at, w) : noteBody;
  };
  // Who the page is for: moving it takes it out of one note and puts it, words and all, in the other, in one save.
  const move = async (to: MatterScope) => {
    if (to === page.from) return;
    // The move carries the words itself.
    clearTimeout(timer.current);
    pending.current = null;
    const toPath = matterNotePath(book, to);
    const toNote = index.notes[toPath];
    const toBody = toNote ? toNote.body.replace(/^\n+/, '') : '';
    if (hasPageWords(toBody, page.place, page.title)) { setSaid({ error: true, text: SCOPE_LABEL(book)[to] + ' already has a page called ' + page.title + '. Rename this one first, or take one of them out.' }); return; }
    // A series' page of the same name still wins in its books: say so, so the page does not seem to vanish. Said before
    // the save, because the panel opens afresh on the page's new place as soon as the notes change.
    const seriesNote = index.notes[matterNotePath(book, 'series')];
    const shadow = to === 'every' && seriesNote && hasPageWords(seriesNote.body, page.place, page.title)
      ? ' ' + book.seriesName + '\'s own ' + page.title + ' page still wins in ' + book.seriesName + ' books; take that one out to use this one there.' : '';
    const text = 'Moved. This page is now for ' + SCOPE_LABEL(book)[to].replace(/^Only /, '').replace(/^Every/, 'every') + '.' + shadow;
    carried = { title: page.title, text, at: Date.now() };
    const problem = await sendText([
      { path: toPath, change: { what: 'words', of: 'matter', was: toBody, body: withPageAdded(toBody, page.place, page.title, words), start: starter(to), name: nameOf(to) } },
      { path, change: { what: 'words', of: 'matter', was: noteBody, body: withPageRemoved(noteBody, page.at), start: starter(page.from), name: nameOf(page.from) } }
    ]);
    if (problem) { carried = null; setSaid({ error: true, text: problem }); return; }
    setSaid({ error: false, text });
  };
  // A full-page picture (a map; phase 3): saved at once into the Pictures folder beside the note, then the page's words
  // become that picture's line.
  const pic = Kindle.picturePage(words);
  const addPicture = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) { setSaid({ error: true, text: 'That picture is not a PNG or JPEG. Save it as one and choose it again.' }); return; }
    if (file.size > 5 * 1024 * 1024) { setSaid({ error: true, text: 'That picture is over 5 MB, which makes the book heavy to download. Choose a smaller one.' }); return; }
    const name = (page.title.replace(/[^A-Za-z0-9 _-]+/g, '').trim() || 'Picture') + (file.type === 'image/png' ? '.png' : '.jpg');
    // The every-book note's pictures are in the Pictures folder at the top of the vault.
    const folder = page.from === 'book' ? book.folder + '/' : page.from === 'series' ? seriesFolder(book) + '/' : '';
    setSaid({ error: false, text: 'Saving the picture…' });
    const problem = await sendFiles([{ path: folder + 'Pictures/' + name, taken: 'replace', base64: await fileBase64(file), message: 'pictures: ' + page.title.toLowerCase() + ' for ' + name }]);
    if (problem) { setSaid({ error: true, text: problem }); return; }
    const w = '![' + page.title.replace(/[[\]]/g, '') + '](' + name + ')';
    setWords(w);
    clearTimeout(timer.current);
    pending.current = null;
    await send(withPageWords(noteBody, page.at, w), 'Picture saved. It fills the page.');
  };
  // A store link to a book at the cursor (2026-12-19).
  const putLink = (title: string) => {
    const a = area.current;
    const start = a ? a.selectionStart : words.length, end = a ? a.selectionEnd : words.length;
    const series = title.startsWith('series:');
    const ins = storeLinkInsertion(words, start, end, series ? title.slice(7) : title, series);
    const w = words.slice(0, ins.start) + ins.text + words.slice(ins.end);
    change(w);
    requestAnimationFrame(() => { if (area.current) { area.current.focus(); area.current.setSelectionRange(ins.select[0], ins.select[1]); } });
  };
  const scopes: MatterScope[] = ['book', 'series', 'every'];
  return (
    <div class="gull-panel gull-matter">
      <label class="gull-field">
        <span>Page name</span>
        <input value={title} onInput={(e) => { renamed.current = false; setTitle((e.target as HTMLInputElement).value); }} onBlur={rename} />
      </label>
      <div class="gull-field">
        <span>For</span>
        <div class="gull-seg gull-scope" role="group" aria-label="Which books this page is in">
          {scopes.map((sc) => <button key={sc} type="button" class={sc === page.from ? 'on' : ''} aria-pressed={sc === page.from} onClick={() => void move(sc)}>{SCOPE_LABEL(book)[sc]}</button>)}
        </div>
      </div>
      <p class="hint">
        {page.from === 'series' ? 'This page is written once for every ' + book.seriesName + ' book. A change here shows in all of them. '
          : page.from === 'every' ? 'This page is written once for every book you publish, in every series. A change here shows in all of them. A series\' or a book\'s own page of the same name wins over it. '
            : 'This page is this book\'s own. '}
        {page.place === 'front' ? 'It comes before chapter 1.' : 'It comes after the last chapter.'}
        {page.auto ? ' It lists the series\' other books that have a store link by itself, then the words below (your other series).' : ''}
        {Kindle.QUIET.test(page.title) ? ' It shows without a heading and stays out of the contents.' : ''}
      </p>
      <p class="hint">Words in braces fill in from each book: {Kindle.FILL_INS.map(([k, about]) => '{' + k + '} (' + about + ')').join(', ')}. A link to book:next goes to the series' next book. A paragraph with nothing to fill in for a book is left out of it. Bonus chapters get only their own pages.</p>
      <textarea ref={area} class="gull-words" value={words} rows={14} spellcheck aria-label={'The words of ' + page.title}
        onInput={(e) => change((e.target as HTMLTextAreaElement).value)} />
      <p class="hint">A blank line starts a new paragraph. A link: [the next book](https://…). *Italic* and **bold** as in Sparrow.{/^half[ -]?title$/i.test(page.title) ? ' A Half title page shows the book\'s title alone, whatever is written here.' : ''}</p>
      <p class="buttons">
        <StoreLinkPicker index={index} onPick={putLink} />
        <span class="hint">Links to that book in each store's own file.</span>
      </p>
      <FollowEditor words={words} onChange={change} />
      <p class="buttons">
        <label class="button">
          {pic ? 'Change the picture' : 'Make this page a picture'}
          <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { const i = e.target as HTMLInputElement; void addPicture(i.files ? i.files[0] : undefined); i.value = ''; }} />
        </label>
        <span class="hint">{pic ? 'The page is the picture ' + pic.file + ', the width of the screen.' : 'For a map or a full-page picture: PNG or JPEG.'}</span>
      </p>
      <p class="buttons">
        <button type="button" onClick={() => void send(withPageMoved(withWaiting(), page.at, -1), 'Moved up.')}>Move up</button>
        <button type="button" onClick={() => void send(withPageMoved(withWaiting(), page.at, 1), 'Moved down.')}>Move down</button>
        <button type="button" class="link" onClick={() => void send(withPageOut(withWaiting(), page.at), 'Taken out of the book. Its words are kept in the vault.')}>Take out of the book</button>
      </p>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
    </div>
  );
}

/** A store link to one of Kyle's books (2026-12-19): "Get Book 2 here" that opens Book 2 in each store's own file. A
 * series is offered too (Vellum 4.1's series links, 2026-12-19): its value starts "series:". */
export function StoreLinkPicker({ index, onPick }: { index: VaultIndex; onPick: (title: string) => void }) {
  const titles = index.books.map((b) => b.title).sort((a, b) => a.localeCompare(b));
  const series = index.series.map((s) => s.name).sort((a, b) => a.localeCompare(b));
  return (
    <select class="gull-storelink" aria-label="Put in a store link to a book" value="" onChange={(e) => { const t = (e.target as HTMLSelectElement).value; (e.target as HTMLSelectElement).value = ''; if (t) onPick(t); }}>
      <option value="">Store link to a book…</option>
      {titles.map((t) => <option key={t} value={t}>{t}</option>)}
      {series.map((n) => <option key={'s' + n} value={'series:' + n}>{'The whole ' + n + ' series'}</option>)}
    </select>
  );
}

/** Vellum's follow-me icons (2026-12-19): one row a service, a link or a user name; written into the page's words as a
 * `::: follow` block. */
function FollowEditor({ words, onChange }: { words: string; onChange: (w: string) => void }) {
  // Rows being typed are kept here (a new row has no link yet, so it is not in the words until it has one).
  const [rows, setRows] = useState<FollowRow[]>(() => followRows(words));
  const written = JSON.stringify(followRows(words));
  useEffect(() => { if (JSON.stringify(rows.filter((r) => r.value.trim())) !== written) setRows(followRows(words)); }, [written]);
  const [open, setOpen] = useState(rows.length > 0);
  const set = (next: FollowRow[]) => { setRows(next); onChange(withFollowRows(words, next)); };
  const used = rows.map((r) => r.service);
  const free = Kindle.FOLLOW.filter((f) => used.indexOf(f.key) < 0);
  if (!open) return <p class="buttons"><button type="button" onClick={() => setOpen(true)}>Follow-me icons…</button><span class="hint">A row of icons readers press: Amazon, Instagram, TikTok, BookBub and more.</span></p>;
  return (
    <fieldset class="gull-follow">
      <legend>Follow-me icons</legend>
      <p class="hint">Each shows as a small icon under this page's words. Paste a link, or type a user name. The Amazon icon is left out of the other stores' files, as they ask.</p>
      {rows.map((r, i) => {
        const svc = Kindle.followService(r.service);
        const url = svc ? Kindle.followUrl(svc, r.value) : '';
        return (
          <div class="gull-follow-row" key={i}>
            <select aria-label="Service" value={svc ? svc.key : ''} onChange={(e) => { const next = rows.slice(); next[i] = { ...r, service: (e.target as HTMLSelectElement).value }; set(next); }}>
              {!svc && <option value="">{r.service}</option>}
              {Kindle.FOLLOW.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
            <input value={r.value} aria-label={(svc ? svc.label : r.service) + ' link or user name'} placeholder={svc && svc.from ? 'Link or user name' : 'Link'}
              onInput={(e) => { const next = rows.slice(); next[i] = { ...r, value: (e.target as HTMLInputElement).value }; set(next); }} />
            <button type="button" class="link" aria-label="Move up" disabled={i === 0} onClick={() => { const next = rows.slice(); next.splice(i - 1, 0, next.splice(i, 1)[0]); set(next); }}>↑</button>
            <button type="button" class="link" aria-label={'Take out ' + (svc ? svc.label : r.service)} onClick={() => set(rows.filter((_, k) => k !== i))}>Take out</button>
            <small class={url ? 'hint' : 'error'}>{url ? url : svc ? (svc.from ? 'Paste the link, or type the user name alone.' : 'Paste the whole link.') : 'Not a service Gull knows.'}</small>
          </div>
        );
      })}
      {free.length > 0 && (
        <select aria-label="Add a follow-me icon" value="" onChange={(e) => { const k = (e.target as HTMLSelectElement).value; (e.target as HTMLSelectElement).value = ''; if (k) set(rows.concat([{ service: k, value: '' }])); }}>
          <option value="">+ Add an icon…</option>
          {free.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </select>
      )}
    </fieldset>
  );
}

/** The fields of the title page and the file's details, as they are on Book.md. */
const DETAILS: [string, string, string][] = [
  ['subtitle', 'Subtitle', 'As in KDP\'s Subtitle box. Shown on the title page.'],
  ['author', 'Author', 'As on the cover.'],
  ['publisher', 'Publisher', 'Shown at the foot of the title page, as on the copyright page.'],
  ['publisher_url', 'Publisher website', 'As http://www.kyleheath.com. The publisher\'s name links to it on the title page and the copyright page.'],
  ['isbn', 'Ebook ISBN', 'Only if this ebook has an ISBN of its own (KDP does not need one). Written in the file; never the paperback\'s.'],
  ['language', 'Language', 'A code: en, en-GB, en-US, de, fr. Empty means English. Readers\' devices use it for the dictionary and hyphens.'],
  ['contributors', 'Others credited', 'Role: Name, with | between, as "Editor: Jane Doe | Cover: Sam Lee". Written in the file\'s details for the stores.'],
  ['amazon_url', 'Kindle link', 'The book\'s Amazon link, once it is on sale or on pre-order. Every Kindle file\'s Also by page in the series links to it.'],
  ['apple_url', 'Apple Books link', 'Once it is on sale there. The Apple Books file links here instead of Amazon.'],
  ['kobo_url', 'Kobo link', 'Once it is on sale there. Used by the Kobo file.'],
  ['nook_url', 'Nook link', 'Barnes & Noble, once it is on sale there. Used by the Nook file.'],
  ['google_url', 'Google Play link', 'Once it is on sale there. Used by the Google Play file.'],
  ['other_url', 'Any store link', 'For the Any store file (Draft2Digital and the like): your website\'s page for the book, or a universal link such as Books2Read.']
];

/** What each store's file is for, under Make (phase 4). Each is an EPUB 3; only its links differ. */
const STORE_HINT: Record<string, string> = {
  kindle: 'The file is an EPUB, the kind KDP asks for. Upload it on KDP\'s Manuscript step, or send it to your Kindle app to read it as a reader will.',
  apple: 'An EPUB for Apple Books, linking to Apple Books only (Apple turns away books that link to Amazon). Upload it in Apple Books for Authors.',
  kobo: 'An EPUB for Kobo Writing Life, linking to Kobo only.',
  nook: 'An EPUB for Barnes & Noble Press, linking to Nook only.',
  google: 'An EPUB for Google Play Books Partner Center, linking to Google Play only.',
  any: 'An EPUB with no single store\'s links, for Draft2Digital and the like, or for advance readers. Its Also by links are your Any store links.'
};

function TitlePanel({ index, book, sendText, cover }: { index: VaultIndex; book: BookEntry; sendText: SendText; cover: EpubInput['cover'] }) {
  const data = index.notes[book.path] ? index.notes[book.path].data : {};
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(DETAILS.map(([k]) => [k, str(data[k])])));
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const changed = DETAILS.filter(([k]) => (vals[k] || '').trim() !== str(data[k]).trim());
  // The same values are not sent twice while the vault catches up.
  const sent = useRef('');
  const save = async () => {
    if (!changed.length) return;
    const values = Object.fromEntries(changed.map(([k]) => [k, (vals[k] || '').trim()]));
    if (JSON.stringify(values) === sent.current) return;
    sent.current = JSON.stringify(values);
    const problem = await sendText([{ path: book.path, change: { what: 'details', values, name: book.title } }]);
    if (problem) sent.current = '';
    setSaid(problem ? { error: true, text: problem } : { error: false, text: 'Saved.' });
  };
  // Saved when the panel closes too: iPad Safari can miss the moment Kyle leaves a field (Gull audit, 2026-12-19).
  useFlush(() => void save());
  const coverSaid = cover ? Kindle.coverProblems(cover.bytes) : ['There is no full-size cover in the book\'s Cover folder yet. Add one on Book details in Sparrow.'];
  return (
    <div class="gull-panel gull-titlepage">
      <h2>Title page</h2>
      <p class="hint">{isBoxSet(index, book) ? 'Made from the box set: its title, the subtitle, "' + book.seriesName + '" with no book number, the author and the publisher.'
        : 'Made from the book: its title, the subtitle, "' + book.seriesName + ', Book ' + (book.number != null ? Kindle.numberWord(book.number) : '…') + '", the author and the publisher.'}</p>
      <label class="gull-field"><span>Title</span><input value={book.title} disabled /></label>
      {DETAILS.map(([k, label, hint]) => (
        <label class="gull-field" key={k}>
          <span>{label}</span>
          <input value={vals[k] || ''} onInput={(e) => setVals({ ...vals, [k]: (e.target as HTMLInputElement).value })} onBlur={() => void save()} />
          <small class="hint">{hint}</small>
        </label>
      ))}
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
      <SeriesLinks index={index} book={book} sendText={sendText} />
      <h3>Cover</h3>
      {coverSaid.length ? <ul class="gull-problems">{coverSaid.map((s) => <li key={s}>{s}</li>)}</ul> : <p class="hint">The cover is the right size for Kindle.</p>}
    </div>
  );
}

/** The series' own store pages (2026-12-19, Vellum 4.1's series links): written on Series.md, used by a store link to
 * the whole series in each store's own file. */
const SERIES_LINKS: [string, string][] = [
  ['amazon_url', 'Kindle series page'], ['apple_url', 'Apple Books series page'], ['kobo_url', 'Kobo series page'],
  ['nook_url', 'Nook series page'], ['google_url', 'Google Play series page'], ['other_url', 'Any store series page']
];

function SeriesLinks({ index, book, sendText }: { index: VaultIndex; book: BookEntry; sendText: SendText }) {
  const entry = index.series.find((x) => x.name === book.seriesName);
  const data = entry && index.notes[entry.path] ? index.notes[entry.path].data : {};
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(SERIES_LINKS.map(([k]) => [k, str(data[k])])));
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  if (!entry) return null;
  const save = async () => {
    const changed = SERIES_LINKS.filter(([k]) => (vals[k] || '').trim() !== str(data[k]).trim());
    if (!changed.length) return;
    const values = Object.fromEntries(changed.map(([k]) => [k, (vals[k] || '').trim()]));
    const problem = await sendText([{ path: entry.path, change: { what: 'details', values, name: book.seriesName } }]);
    setSaid(problem ? { error: true, text: problem } : { error: false, text: 'Saved.' });
  };
  return (
    <>
      <h3>{book.seriesName} series links</h3>
      <p class="hint">For a store link to the whole series ("The whole {book.seriesName} series" in the store link list). Each store's file uses its own; a store with none shows the words without a link.</p>
      {SERIES_LINKS.map(([k, label]) => (
        <label class="gull-field" key={k}>
          <span>{label}</span>
          <input value={vals[k] || ''} onInput={(e) => setVals({ ...vals, [k]: (e.target as HTMLInputElement).value })} onBlur={() => void save()} />
        </label>
      ))}
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
    </>
  );
}

/** The cover as a JPEG, as the stores' listing pages ask (KDP: JPEG or TIFF). A JPEG is kept as it is; a PNG is drawn
 * again as a JPEG on a white ground. */
async function asJpeg(cover: { bytes: Uint8Array; type: string }): Promise<Uint8Array> {
  if (cover.type !== 'image/png') return cover.bytes;
  const img = await createImageBitmap(new Blob([cover.bytes as BlobPart], { type: 'image/png' }));
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.92));
  if (!blob) throw new Error('the cover could not be made into a JPEG');
  return new Uint8Array(await blob.arrayBuffer());
}

// ---------------------------------------------------------------------------------------------------- find and replace

/** Find and replace in the book's chapters (2026-12-19, Vellum's Find and Replace). A replace saves the scenes as the
 * writing box does, all in one save; a scene with words still waiting on this device is left alone and named. */
function FindPanel({ source, index, parts, live, sendScenes, go, onClose }: {
  source: VaultSource; index: VaultIndex; parts: GullPart[]; live: Record<string, string>; sendScenes: SendScenes; go: (id: string) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [by, setBy] = useState('');
  const [o, setO] = useState<FindOptions>({ matchCase: false, wholeWords: false });
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // The words as typed on this device, so Find sees what was typed a moment ago (Gull audit, 2026-12-19).
  const hits = useMemo(() => findIn(parts, index, query, o, live), [parts, index, query, o, live]);
  const waiting = (path: string) => {
    if (live[path] != null && index.notes[path] && live[path] !== index.notes[path].body) return true;
    const d = loadDrafts(source.key)[path];
    return Boolean(d && isUnsaved(d));
  };
  const replace = async (only: FindHit | null) => {
    const paths = only ? [only.path] : hits.map((h) => h.path).filter((p, i, a) => a.indexOf(p) === i);
    const held = paths.filter(waiting);
    const changes: { path: string; was: string; body: string }[] = [];
    let count = 0;
    paths.filter((p) => !waiting(p)).forEach((p) => {
      const was = index.notes[p].body;
      const r = replaceIn(was, query, o, by, only ? only.at : -1);
      if (r.count) { changes.push({ path: p, was, body: r.text }); count += r.count; }
    });
    const names = held.map((p) => str(index.notes[p] && index.notes[p].data.title) || p);
    if (!changes.length) { setSaid({ error: true, text: held.length ? 'Nothing replaced: ' + names.join(', ') + ' still has words saving from this device. Try again in a moment.' : 'Nothing to replace.' }); return; }
    setBusy(true);
    const problem = await sendScenes(changes);
    setBusy(false);
    setSaid(problem ? { error: true, text: problem } : { error: false, text: 'Replaced ' + count + (count === 1 ? ' time' : ' times') + ' in ' + changes.length + (changes.length === 1 ? ' scene' : ' scenes') + '. Sparrow has it too.' +
      (held.length ? ' Left alone, still saving from this device: ' + names.join(', ') + '.' : '') });
  };
  const shown = hits.slice(0, 200);
  return (
    <div class="gull-panel gull-find">
      <h2>Find and replace</h2>
      <p class="hint">In the chapters' words. A replace changes the scenes themselves, the same ones you write in Sparrow; Sparrow keeps the history, so nothing is lost.</p>
      <label class="gull-field"><span>Find</span><input value={query} autocomplete="off" onInput={(e) => { setQuery((e.target as HTMLInputElement).value); setSaid(null); }} /></label>
      <label class="gull-field"><span>Replace with</span><input value={by} autocomplete="off" onInput={(e) => setBy((e.target as HTMLInputElement).value)} /></label>
      <div class="gull-find-options">
        <label class="gull-check-row"><input type="checkbox" checked={o.matchCase} onChange={(e) => setO({ ...o, matchCase: (e.target as HTMLInputElement).checked })} /><span>Match capitals</span></label>
        <label class="gull-check-row"><input type="checkbox" checked={o.wholeWords} onChange={(e) => setO({ ...o, wholeWords: (e.target as HTMLInputElement).checked })} /><span>Whole words only</span></label>
      </div>
      <p class="buttons">
        <button type="button" class="primary" disabled={busy || !hits.length} onClick={() => void replace(null)}>Replace all{hits.length ? ' (' + hits.length + ')' : ''}</button>
        <button type="button" class="link" onClick={onClose}>Close</button>
      </p>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
      {query && <p class="hint" role="status">{hits.length ? 'Found ' + hits.length + (hits.length === 1 ? ' time' : ' times') + '.' : 'Not found in the chapters.'}</p>}
      <ul class="gull-hits">
        {shown.map((h) => (
          <li key={h.path + ':' + h.at}>
            <button type="button" class="gull-hit" onClick={() => go(h.partId)}>
              <span class="sub">{chapterLabel(h.chapter)}</span>
              <span>…{h.before}<mark>{h.match}</mark>{h.after}…</span>
            </button>
            <button type="button" class="link" disabled={busy} onClick={() => void replace(h)}>Replace</button>
          </li>
        ))}
      </ul>
      {hits.length > shown.length && <p class="hint">And {hits.length - shown.length} more.</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------- check and make

function CheckPanel({ source, schema, index, book, check, shop, setShop, onClose }: {
  source: VaultSource; schema: Schema; index: VaultIndex; book: BookEntry; check: { problems: string[]; good: string[] };
  shop: string; setShop: (key: string) => void; onClose: () => void;
}) {
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // The last file made, so it can go to Google Drive (or anywhere the share sheet offers) with a second press: the
  // share sheet opens only straight from a press, and making the file takes a moment.
  const [made, setMade] = useState<{ bytes: Uint8Array; name: string; type: string } | null>(null);
  const store = Kindle.storeOf(shop);
  const send = async () => {
    if (!made) return;
    try { if (await sendBytes(made.bytes, made.name, made.type)) setSaid({ error: false, text: 'Sent ' + made.name + '.' }); }
    catch (e) { setSaid({ error: true, text: 'It could not be sent: ' + (e as Error).message + '. It is in your downloads: in the Files app, move it to Google Drive.' }); }
  };
  const make = async (anyway: boolean) => {
    setBusy(true);
    setSaid({ error: false, text: 'Making the ' + store.label + ' file…' });
    try {
      // Made from the vault as it is this moment, so a page saved a second ago is in.
      const k = await kindleFile(source, schema, index, book, new Date(), undefined, store.key);
      if (k.check.problems.length && !anyway) { setSaid({ error: true, text: 'Not made: ' + k.check.problems.length + (k.check.problems.length === 1 ? ' thing' : ' things') + ' to fix first (above), or press Download anyway.' }); return; }
      downloadBytes(k.bytes, k.name, 'application/epub+zip');
      setMade({ bytes: k.bytes, name: k.name, type: 'application/epub+zip' });
      setSaid({ error: false, text: 'Made ' + k.name + ': ' + k.chapters + (k.chapters === 1 ? ' chapter, ' : ' chapters, ') + k.words.toLocaleString() + ' words. Look for it in your downloads.' });
    } catch (e) {
      setSaid({ error: true, text: 'The ' + store.label + ' file could not be made: ' + (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  // Every store's file in one press (2026-12-19), with the cover as a JPEG for the stores' listing pages, in one zip.
  const makeAll = async () => {
    setBusy(true);
    setSaid({ error: false, text: 'Making every store\'s file…' });
    try {
      const when = new Date();
      const files: { name: string; data: Uint8Array }[] = [];
      const fix: string[] = [];
      let cover: { bytes: Uint8Array; type: string } | undefined;
      let base = '';
      for (const st of Kindle.STORES) {
        const k = await kindleFile(source, schema, index, book, when, undefined, st.key);
        files.push({ name: k.name, data: k.bytes });
        if (k.check.problems.length) fix.push(st.label + ' (' + k.check.problems.length + ')');
        if (!cover && k.input.cover) cover = k.input.cover;
        if (!base) base = k.name.replace(/\.epub$/, '');
      }
      if (cover) files.push({ name: base.replace(/ \d{4}-\d{2}-\d{2}$/, '') + ' cover.jpg', data: await asJpeg(cover) });
      const all = zip(files, when);
      downloadBytes(all, base + ' all stores.zip', 'application/zip');
      setMade({ bytes: all, name: base + ' all stores.zip', type: 'application/zip' });
      setSaid({ error: fix.length > 0, text: 'Made ' + Kindle.STORES.length + ' files' + (cover ? ' and the cover as a JPEG for the stores\' listing pages' : '') + ', in one zip. Look for it in your downloads.' +
        (fix.length ? ' Check these before you upload: ' + fix.join(', ') + '.' : '') + (cover ? '' : ' There is no cover yet: add it on Book details in Sparrow.') });
    } catch (e) {
      setSaid({ error: true, text: 'The files could not be made: ' + (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const { problems, good } = check;
  return (
    <div class="gull-panel gull-check">
      <div class="gull-stores" role="group" aria-label="Which store's file">
        {Kindle.STORES.map((s) => <button key={s.key} type="button" class={s.key === store.key ? 'on' : ''} aria-pressed={s.key === store.key} onClick={() => { setShop(s.key); setSaid(null); }}>{s.label}</button>)}
      </div>
      <h2>{problems.length ? 'Before you upload: ' + problems.length + (problems.length === 1 ? ' thing to fix' : ' things to fix') : 'Ready to upload'}</h2>
      {problems.length > 0 && <ul class="gull-problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      {good.length > 0 && <ul class="gull-good">{good.map((p) => <li key={p}>{p}</li>)}</ul>}
      <p class="buttons">
        <button type="button" class="primary" disabled={busy} onClick={() => void make(false)}>Make the {store.label} file</button>
        {problems.length > 0 && <button type="button" class="link" disabled={busy} onClick={() => void make(true)}>Download anyway</button>}
        <button type="button" disabled={busy} onClick={() => void makeAll()}>Every store at once</button>
        <button type="button" class="link" onClick={onClose}>Close</button>
      </p>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
      {made && (canSend(made.name, made.type)
        ? <p class="buttons"><button type="button" disabled={busy} onClick={() => void send()}>Save {made.name.endsWith('.zip') ? 'the zip' : 'the file'} to Google Drive…</button><span class="hint">Opens the share list: choose Drive, or Save to Files and a Google Drive folder.</span></p>
        : <p class="hint">To keep it in Google Drive: open the Files app, find it in Downloads, and move it to a Google Drive folder.</p>)}
      <p class="hint">{STORE_HINT[store.key] || STORE_HINT.kindle}</p>
    </div>
  );
}
