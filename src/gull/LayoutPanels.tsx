// Gull's book layout (phase 3, 2026-12-18; Kyle, 2026-12-17: "build the app as planned"): Vellum's chapter settings,
// parts and teasers. A chapter can be a prologue, an epilogue, an interlude or have no number, carry a subtitle, or hide
// its heading; a part ("Part One") starts at a chapter, with a page of its own; a teaser puts the first chapters of
// another book after the last chapter. All of it is the book's `Book Layout.md`, saved through Sparrow's saving system
// with each change, and the page on the right shows it at once.
import { useRef, useState } from 'preact/hooks';
import { Kindle } from '../lib/kindle.js';
import type { BookLayout, LayoutPart, LayoutTeaser } from '../lib/kindle.js';
import { bookLayout, layoutPath } from '../lib/epub.ts';
import type { BookEntry, VaultIndex } from '../lib/types.ts';
import type { SendText } from './BookScreen.tsx';
import type { GullChapter } from './data.ts';
import { useFlush } from './flush.ts';

const today = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

/** Saves a changed layout: the whole note's words, merged line by line with any change made elsewhere since. */
export function useLayout(index: VaultIndex, book: BookEntry, sendText: SendText) {
  const path = layoutPath(book);
  const note = index.notes[path];
  const was = note ? note.body.replace(/^\n+/, '') : '';
  const layout = bookLayout(index, book);
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const save = async (next: BookLayout, done: string) => {
    const start = '---\ntype: book-layout\ntitle: "Book layout"\nsource: Gull\ncreated: ' + today() + '\n---\n';
    const problem = await sendText([{ path, change: { what: 'words', of: 'layout', was, body: Kindle.layoutText(next), start, name: book.title } }]);
    setSaid(problem ? { error: true, text: problem } : { error: false, text: done });
    return !problem;
  };
  return { layout, save, said };
}

const copy = (l: BookLayout): BookLayout => ({ chapters: { ...l.chapters }, parts: l.parts.map((p) => ({ ...p })), teasers: l.teasers.map((t) => ({ ...t })) });
const PART_WORDS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/** A chapter's settings, over its text. */
export function ChapterSettings({ index, book, chapter, label, sendText, go, pictures = [], upload }: {
  index: VaultIndex; book: BookEntry; chapter: GullChapter; label: string; sendText: SendText; go: (id: string) => void;
  /** The book's pictures (its Pictures folder), for a picture over the heading. */
  pictures?: string[];
  /** Saves a picture from the device into the book's Pictures folder; its file name, or null when it did not save. */
  upload?: (f: File) => Promise<string | null>;
}) {
  const { layout, save, said } = useLayout(index, book, sendText);
  const id = chapter.key.toUpperCase();
  const set = layout.chapters[id] || { kind: 'chapter', subtitle: '', heading: 'shown' as const };
  const [subtitle, setSubtitle] = useState(set.subtitle);
  const [naming, setNaming] = useState('');
  const [adding, setAdding] = useState(false);
  if (!/^CH-\d+$/.test(id)) return <p class="hint">This chapter's settings come once Sparrow has given it its ID, at its next save.</p>;
  const put = (v: Partial<typeof set>, done: string) => {
    const next = copy(layout);
    next.chapters[id] = { ...set, ...v };
    return save(next, done);
  };
  const parts = layout.parts.map((p, n) => ({ p, n })).filter((x) => x.p.starts === id);
  const addPart = async () => {
    const name = naming.trim();
    if (!name) return;
    const next = copy(layout);
    next.parts.push({ name, starts: id, subtitle: '', body: '' });
    if (await save(next, 'Part added. It has a page of its own before this chapter.')) { setAdding(false); setNaming(''); }
  };
  return (
    <section class="gull-settings" aria-label="Chapter settings">
      <div class="gull-look-row">
        <span class="gull-look-label">In the book</span>
        <div class="gull-choices" role="group" aria-label="What this chapter is">
          {Kindle.CHAPTER_KINDS.map(([k, name]) => (
            <button key={k} type="button" aria-pressed={set.kind === k} class={set.kind === k ? 'on' : ''} onClick={() => void put({ kind: k }, 'Saved. It shows as ' + (k === 'chapter' ? 'a numbered chapter' : k === 'unnumbered' ? 'a chapter with no number' : 'the ' + name) + '.')}>{name}</button>
          ))}
        </div>
      </div>
      <p class="hint">{label ? 'In the book this is "' + label + '".' : ''} A prologue, epilogue, interlude or chapter with no number is left out of the count, so the next chapter is still Chapter 1.</p>
      <label class="gull-field">
        <span>Subtitle</span>
        <input value={subtitle} placeholder="Under the chapter's title, in italics" onInput={(e) => setSubtitle((e.target as HTMLInputElement).value)}
          onBlur={() => { if (subtitle.trim() !== set.subtitle) void put({ subtitle: subtitle.trim() }, 'Saved.'); }} />
      </label>
      <div class="gull-look-row">
        <span class="gull-look-label">Heading</span>
        <div class="gull-choices" role="group" aria-label="Heading">
          <button type="button" aria-pressed={set.heading !== 'hidden'} class={set.heading !== 'hidden' ? 'on' : ''} onClick={() => void put({ heading: 'shown' }, 'Saved.')}>Shown</button>
          <button type="button" aria-pressed={set.heading === 'hidden'} class={set.heading === 'hidden' ? 'on' : ''} onClick={() => void put({ heading: 'hidden' }, 'Saved. The heading is hidden; the chapter is still in the contents.')}>Hidden</button>
        </div>
      </div>
      <div class="gull-look-row">
        <span class="gull-look-label">Picture</span>
        <div class="gull-choices">
          <select aria-label="A picture over this chapter's heading" value={set.picture || ''} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; void put({ picture: v || undefined }, v ? 'Saved. ' + v + ' shows over this chapter\'s heading, in place of the look\'s heading picture.' : 'Saved. No picture of its own.'); }}>
            <option value="">None of its own</option>
            {pictures.concat(set.picture && pictures.indexOf(set.picture) < 0 ? [set.picture] : []).map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          {upload && <label class="button">New picture…<input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => {
            const i = e.target as HTMLInputElement;
            const f = i.files ? i.files[0] : undefined;
            i.value = '';
            if (f) void upload(f).then((name) => { if (name) void put({ picture: name }, 'Saved. ' + name + ' shows over this chapter\'s heading.'); });
          }} /></label>}
        </div>
      </div>
      <div class="gull-look-row">
        <span class="gull-look-label">Part</span>
        <div>
          {parts.map(({ p, n }) => <p key={n} class="gull-part-line">{p.name} starts here. <button type="button" class="link" onClick={() => go('part:' + n)}>Open it</button></p>)}
          {adding ? (
            <form class="gull-add" onSubmit={(e) => { e.preventDefault(); void addPart(); }}>
              <input value={naming} aria-label="The part's name" onInput={(e) => setNaming((e.target as HTMLInputElement).value)} />
              <button type="submit" class="primary" disabled={!naming.trim()}>Add</button>
              <button type="button" class="link" onClick={() => setAdding(false)}>Cancel</button>
            </form>
          ) : <button type="button" class="link" onClick={() => { setAdding(true); setNaming('Part ' + (PART_WORDS[layout.parts.length] || String(layout.parts.length + 1))); }}>+ Start a part here</button>}
        </div>
      </div>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
    </section>
  );
}

/** A part's own page: its name, a subtitle and any words. */
export function PartPage({ index, book, part, n, sendText }: { index: VaultIndex; book: BookEntry; part: LayoutPart; n: number; sendText: SendText }) {
  const { layout, save, said } = useLayout(index, book, sendText);
  const [name, setName] = useState(part.name);
  const [subtitle, setSubtitle] = useState(part.subtitle);
  const [words, setWords] = useState(part.body);
  const put = (v: Partial<LayoutPart>) => {
    const next = copy(layout);
    if (!next.parts[n]) return;
    next.parts[n] = { ...next.parts[n], ...v };
    void save(next, 'Saved.');
  };
  // What was typed and not yet saved goes when the part closes: iPad Safari can miss the moment Kyle leaves a field
  // (Gull audit, 2026-12-19). Not after the part is taken out.
  const left = useRef(false);
  const take = () => { left.current = true; const next = copy(layout); next.parts.splice(n, 1); void save(next, 'Taken out. The chapters stay as they are.'); };
  useFlush(() => {
    if (left.current) return;
    const v: Partial<LayoutPart> = {};
    if (name.trim() && name.trim() !== part.name) v.name = name.trim();
    if (subtitle.trim() !== part.subtitle) v.subtitle = subtitle.trim();
    if (words.trim() !== part.body) v.body = words.trim();
    if (Object.keys(v).length) { left.current = true; put(v); }
  });
  return (
    <div class="gull-panel gull-matter">
      <h2>Part</h2>
      <p class="hint">A page of its own before its first chapter, as Vellum's parts. The contents list the chapters under it.</p>
      <label class="gull-field"><span>Name</span><input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} onBlur={() => { if (name.trim() && name.trim() !== part.name) put({ name: name.trim() }); }} /></label>
      <label class="gull-field"><span>Subtitle</span><input value={subtitle} placeholder="The Village" onInput={(e) => setSubtitle((e.target as HTMLInputElement).value)} onBlur={() => { if (subtitle.trim() !== part.subtitle) put({ subtitle: subtitle.trim() }); }} /></label>
      <label class="gull-field"><span>Words on the page</span>
        <textarea class="gull-words" rows={6} value={words} onInput={(e) => setWords((e.target as HTMLTextAreaElement).value)} onBlur={() => { if (words.trim() !== part.body) put({ body: words.trim() }); }} />
      </label>
      <p class="buttons"><button type="button" class="link" onClick={take}>Take this part out</button></p>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
    </div>
  );
}

/** A teaser: which book, how many of its first chapters, and the words before them. */
export function TeaserPage({ index, book, teaser, n, inBook, sendText }: { index: VaultIndex; book: BookEntry; teaser: LayoutTeaser; n: number; inBook: boolean; sendText: SendText }) {
  const { layout, save, said } = useLayout(index, book, sendText);
  const [words, setWords] = useState(teaser.body);
  const others = index.books.filter((b) => b.folder !== book.folder);
  const put = (v: Partial<LayoutTeaser>) => {
    const next = copy(layout);
    if (!next.teasers[n]) return;
    next.teasers[n] = { ...next.teasers[n], ...v };
    void save(next, 'Saved.');
  };
  const left = useRef(false);
  const take = () => { left.current = true; const next = copy(layout); next.teasers.splice(n, 1); void save(next, 'Taken out of the book.'); };
  useFlush(() => { if (!left.current && words.trim() !== teaser.body) { left.current = true; put({ body: words.trim() }); } });
  return (
    <div class="gull-panel gull-matter">
      <h2>Teaser</h2>
      <p class="hint">The first chapters of another book, after this book's last chapter, as written in Sparrow now: a change there shows here.</p>
      <label class="gull-field"><span>Book</span>
        <select value={teaser.book} onChange={(e) => put({ book: (e.target as HTMLSelectElement).value })}>
          {!others.some((b) => b.title === teaser.book) && <option value={teaser.book}>{teaser.book}</option>}
          {others.map((b) => <option key={b.folder} value={b.title}>{b.title}</option>)}
        </select>
      </label>
      <div class="gull-look-row">
        <span class="gull-look-label">Chapters</span>
        <div class="gull-choices" role="group" aria-label="How many chapters">
          {[1, 2, 3].map((c) => <button key={c} type="button" aria-pressed={teaser.chapters === c} class={teaser.chapters === c ? 'on' : ''} onClick={() => put({ chapters: c })}>{c === 1 ? 'The first' : 'The first ' + c}</button>)}
        </div>
      </div>
      {!inBook && <p class="error">That book has no written chapters yet, so the teaser is left out.</p>}
      <label class="gull-field"><span>Words before it</span>
        <textarea class="gull-words" rows={5} value={words} placeholder={'Read on for the start of ' + teaser.book + '.'} onInput={(e) => setWords((e.target as HTMLTextAreaElement).value)} onBlur={() => { if (words.trim() !== teaser.body) put({ body: words.trim() }); }} />
      </label>
      <p class="buttons"><button type="button" class="link" onClick={take}>Take out of the book</button></p>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
    </div>
  );
}

/** The next book in the series, else any other: what a new teaser starts with. */
export function teaserBook(index: VaultIndex, book: BookEntry): string {
  const series = index.books.filter((b) => b.seriesFolder === book.seriesFolder && b.folder !== book.folder);
  const next = series.find((b) => b.number != null && book.number != null && b.number === book.number + 1);
  const any = next || series[0] || index.books.find((b) => b.folder !== book.folder);
  return any ? any.title : '';
}

export async function addTeaser(index: VaultIndex, book: BookEntry, sendText: SendText): Promise<string | null> {
  const title = teaserBook(index, book);
  if (!title) return 'There is no other book to take a teaser from yet.';
  const layout = copy(bookLayout(index, book));
  layout.teasers.push({ book: title, chapters: 1, body: '' });
  const n = index.notes[layoutPath(book)];
  const start = '---\ntype: book-layout\ntitle: "Book layout"\nsource: Gull\ncreated: ' + today() + '\n---\n';
  return sendText([{ path: layoutPath(book), change: { what: 'words', of: 'layout', was: n ? n.body.replace(/^\n+/, '') : '', body: Kindle.layoutText(layout), start, name: book.title } }]);
}
