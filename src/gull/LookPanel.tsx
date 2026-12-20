// Gull's Look (phase 2, 2026-12-18; Kyle, 2026-12-17: "build the app as planned"): the book's look as Vellum's styles
// give it. One press on a named look sets every choice; any choice can change after; the page on the right shows each
// as it is made. A look is the series' (every book in it) or one book's own, and can start from another book's look.
// Pictures (a heading picture, a publisher logo, an ornament of Kyle's own) are saved at once into the Look/ folder
// beside the look's note. Nothing else changes in the vault until Save.
import { useState } from 'preact/hooks';
import { Kindle } from '../lib/kindle.js';
import { fileBase64 } from '../lib/books.ts';
import { bookLookPath, lookPath, seriesFolder, type BookLook } from '../lib/epub.ts';
import type { BookEntry, VaultIndex } from '../lib/types.ts';
import type { SendFiles, SendText } from './BookScreen.tsx';

const KEYS = Object.keys(Kindle.LOOK_DEFAULT);
const PICTURES = Kindle.LOOK_PICTURES;

/** What a look saves: every choice, the style it started from, its pictures. */
export function lookValues(look: BookLook): Record<string, string> {
  const out: Record<string, string> = {};
  KEYS.forEach((k) => { out[k] = String(look[k] || Kindle.LOOK_DEFAULT[k]); });
  out.style = String(look.style || 'custom');
  PICTURES.forEach((k) => { out[k] = String(look[k] || ''); });
  return out;
}

/** A named look's choices, keeping the pictures already chosen. */
export function styleLook(key: string, now: BookLook): BookLook {
  const st = Kindle.STYLES.find((s) => s.key === key);
  const out: BookLook = { ...(st ? st.values : Kindle.LOOK_DEFAULT), style: st ? key : 'custom' };
  PICTURES.forEach((k) => { out[k] = String(now[k] || ''); });
  return out;
}

/** Every other look in the vault, to start from: each series' and each book's own. */
export function otherLooks(index: VaultIndex, book: BookEntry): { path: string; label: string; look: BookLook }[] {
  const mine = [lookPath(book), bookLookPath(book)];
  return Object.values(index.notes).filter((n) => n.data.type === 'book-look' && mine.indexOf(n.path) < 0 && n.data.use !== 'series')
    .map((n) => {
      const b = index.books.find((x) => x.folder + '/Book Look.md' === n.path);
      const label = b ? b.title + ' (its own look)' : n.path.replace(/^Series\//, '').replace(/\/Book Look\.md$/, '') + ' (every book)';
      return { path: n.path, label, look: Kindle.lookOf(n.data) };
    }).sort((a, b) => (a.label < b.label ? -1 : 1));
}

const GROUPS: { title: string; rows: [string, string][] }[] = [
  { title: 'Chapter headings', rows: [['heading_font', 'Font'], ['chapter_number', 'Number'], ['heading_style', 'Style'], ['heading_size', 'Size'], ['heading_align', 'Place'], ['heading_space', 'Room round it']] },
  // Subheads (2026-12-19, Vellum 4.0): titles inside a chapter, put in from the chapter's Insert menu.
  { title: 'Subheads', rows: [['subhead_align', 'Place'], ['subhead_case', 'Letters'], ['subhead_contents', 'In the contents']] },
  { title: 'First paragraphs', rows: [['first_paragraph', 'A chapter\'s first'], ['after_break', 'After a scene break']] },
  { title: 'Scene breaks', rows: [['scene_break', 'Break'], ['ornament', 'Ornament']] },
  { title: 'Paragraphs', rows: [['body_font', 'Text font'], ['paragraphs', 'Paragraphs'], ['hyphenation', 'Split words at line ends'], ['blocks', 'Screens, letters and pictures'], ['links', 'Links']] },
  { title: 'Contents and back pages', rows: [['contents', 'Contents'], ['back_pages', 'Back pages'], ['the_end', 'The End'], ['next_book', 'Read the Next Book']] }
];

const PICTURE_NAME: Record<string, { label: string; file: string; hint: string }> = {
  heading_image: { label: 'Heading picture', file: 'Heading', hint: 'Over every chapter heading, like a small emblem. A PNG with a clear background looks best.' },
  logo: { label: 'Publisher logo', file: 'Logo', hint: 'Under the publisher\'s name on the title page.' },
  break_image: { label: 'Ornament picture', file: 'Ornament', hint: 'Your own scene break. A dark picture can vanish on a Kindle in dark mode; the ornaments above never do.' }
};

export function LookPanel({ index, book, look, setLook, saved, scope, setScope, ownLook, sendText, sendFiles, onClose }: {
  index: VaultIndex; book: BookEntry; look: BookLook; setLook: (l: BookLook) => void; saved: BookLook;
  scope: 'series' | 'book'; setScope: (s: 'series' | 'book') => void; ownLook: boolean;
  sendText: SendText; sendFiles: SendFiles; onClose: () => void;
}) {
  const [said, setSaid] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState('');
  const now = lookValues(look), was = lookValues(saved);
  const same = KEYS.concat('style', ...PICTURES).every((k) => now[k] === was[k]) && (scope === 'book') === ownLook;
  const style = Kindle.STYLES.find((s) => s.key === now.style);
  const changed = style ? KEYS.some((k) => style.values[k] !== now[k]) : false;
  const others = otherLooks(index, book);
  const folder = scope === 'book' ? book.folder : seriesFolder(book);
  const set = (k: string, v: string) => setLook({ ...look, [k]: v });

  const save = async () => {
    const day = new Date();
    const date = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0');
    const start = '---\ntype: book-look\ntitle: "Book look"\nsource: Gull\ncreated: ' + date + '\n---\n';
    const changes: Parameters<SendText>[0] = scope === 'book'
      ? [{ path: bookLookPath(book), change: { what: 'look', values: { ...now, use: 'own' }, start, name: book.title } }]
      : [{ path: lookPath(book), change: { what: 'look', values: now, start, name: book.seriesName } }];
    // Back to the series' look: the book's own note stays, marked to follow the series.
    if (scope === 'series' && ownLook) changes.push({ path: bookLookPath(book), change: { what: 'look', values: { use: 'series' }, start, name: book.title } });
    const problem = await sendText(changes);
    setSaid(problem ? { error: true, text: problem } : { error: false, text: scope === 'book' ? 'Saved. ' + book.title + ' has this look; the other ' + book.seriesName + ' books keep theirs.' : 'Saved. Every ' + book.seriesName + ' book now has this look.' });
  };

  const addPicture = async (key: string, file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) { setSaid({ error: true, text: 'That picture is not a PNG or JPEG. Save it as one and choose it again.' }); return; }
    if (file.size > 2 * 1024 * 1024) { setSaid({ error: true, text: 'That picture is over 2 MB, which makes the book heavy to download. Choose a smaller one.' }); return; }
    const name = PICTURE_NAME[key].file + (file.type === 'image/png' ? '.png' : '.jpg');
    setBusy(key);
    setSaid({ error: false, text: 'Saving the picture…' });
    try {
      const problem = await sendFiles([{ path: folder + '/Look/' + name, taken: 'replace', base64: await fileBase64(file), message: 'look: ' + PICTURE_NAME[key].label.toLowerCase() + ' for ' + (scope === 'book' ? book.title : book.seriesName) }]);
      if (problem) { setSaid({ error: true, text: problem }); return; }
      setLook({ ...look, [key]: name, ...(key === 'break_image' ? { scene_break: 'ornament', ornament: 'picture' } : {}) });
      setSaid({ error: false, text: 'Picture saved. Save the look to keep it in the book.' });
    } finally {
      setBusy('');
    }
  };

  const choice = (k: string, label: string) => {
    if (k === 'ornament' && now.scene_break !== 'ornament') return null;
    return (
      <div class="gull-look-row" key={k}>
        <span class="gull-look-label">{label}</span>
        <div class="gull-choices" role="group" aria-label={label}>
          {Kindle.LOOK_OPTIONS[k].map(([v, name]) => (
            <button key={v} type="button" aria-pressed={now[k] === v} class={(now[k] === v ? 'on' : '') + (k === 'ornament' ? ' orn' : '')}
              onClick={() => set(k, v)}>{name}</button>
          ))}
        </div>
      </div>
    );
  };

  const picture = (key: string) => {
    if (key === 'break_image' && !(now.scene_break === 'ornament' && now.ornament === 'picture')) return null;
    const p = PICTURE_NAME[key];
    return (
      <div class="gull-look-row" key={key}>
        <span class="gull-look-label">{p.label}</span>
        <div class="gull-picture">
          <span>{now[key] ? now[key] : 'None'}</span>
          <label class={'button' + (busy ? ' disabled' : '')}>
            {busy === key ? 'Saving…' : now[key] ? 'Change' : 'Choose a picture'}
            <input type="file" accept="image/png,image/jpeg" hidden disabled={Boolean(busy)} onChange={(e) => { const i = e.target as HTMLInputElement; void addPicture(key, i.files ? i.files[0] : undefined); i.value = ''; }} />
          </label>
          {now[key] && <button type="button" class="link" onClick={() => set(key, '')}>Take it out</button>}
        </div>
        <small class="hint">{p.hint}</small>
      </div>
    );
  };

  return (
    <div class="gull-panel gull-look">
      <h2>The look</h2>
      <div class="gull-look-row">
        <span class="gull-look-label">For</span>
        <div class="gull-choices" role="group" aria-label="Whose look">
          <button type="button" aria-pressed={scope === 'series'} class={scope === 'series' ? 'on' : ''} onClick={() => setScope('series')}>{'Every ' + book.seriesName + ' book'}</button>
          <button type="button" aria-pressed={scope === 'book'} class={scope === 'book' ? 'on' : ''} onClick={() => setScope('book')}>{'Only ' + book.title}</button>
        </div>
      </div>
      <p class="hint">The page on the right shows each choice as you make it. Nothing changes in the book until you save.</p>

      <h3>Styles</h3>
      <div class="gull-styles" role="group" aria-label="Styles">
        {Kindle.STYLES.map((s) => (
          <button key={s.key} type="button" aria-pressed={now.style === s.key} class={'gull-style' + (now.style === s.key ? ' on' : '')}
            onClick={() => setLook(styleLook(s.key, look))}>
            <span class="n">{s.name}</span>
            <span class="a">{s.about}</span>
          </button>
        ))}
      </div>
      {style && changed && <p class="hint">{style.name}, with your changes.</p>}
      {others.length > 0 && (
        <label class="gull-field">
          <span>Or start from another book's look</span>
          <select value="" onChange={(e) => { const o = others.find((x) => x.path === (e.target as HTMLSelectElement).value); if (o) setLook({ ...o.look }); }}>
            <option value="">Choose…</option>
            {others.map((o) => <option key={o.path} value={o.path}>{o.label}</option>)}
          </select>
        </label>
      )}

      {GROUPS.map((g) => (
        <section key={g.title}>
          <h3>{g.title}</h3>
          {g.rows.map(([k, label]) => choice(k, label))}
          {g.title === 'Chapter headings' && picture('heading_image')}
          {g.title === 'Chapter headings' && choice('heading_image_size', 'Heading picture size')}
          {g.title === 'Chapter headings' && choice('heading_image_place', 'Heading picture place')}
          {g.title === 'Scene breaks' && picture('break_image')}
        </section>
      ))}
      <section>
        <h3>Title page</h3>
        {picture('logo')}
      </section>
      <section>
        <h3>System screens</h3>
        <p class="hint">As in your Vellum file of Book 1: indented on both sides like an inset block, the title in bold, every line on the left, no box.</p>
      </section>
      <p class="buttons">
        <button type="button" class="primary" disabled={same || Boolean(busy)} onClick={() => void save()}>Save the look</button>
        <button type="button" class="link" onClick={() => { setLook(saved); setScope(ownLook ? 'book' : 'series'); }} disabled={same}>Put it back</button>
        <button type="button" class="link" onClick={onClose}>Close</button>
      </p>
      {said && <p class={said.error ? 'error' : 'hint'} role="status">{said.text}</p>}
    </div>
  );
}
