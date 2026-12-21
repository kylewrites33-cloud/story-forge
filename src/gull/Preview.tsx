// Gull's preview beside the text (2026-12-17; as Vellum's since 2026-12-19, Kyle: "swiping side by side for pages vs
// scrolling", "visualizing the actual device too, eg the kindle fire": the device drawn round its page, the page turned a
// screen at a time by a swipe, the arrows or the arrow keys, and Vellum's three buttons over it): the Kindle file's own page for the part that is open, made from the same
// XHTML and stylesheet the download holds, so preview and file cannot drift. A Kindle, a phone or an iPad; light, sepia
// or dark; small or large type. The frame runs no script of its own (its page allows none, and loads nothing from
// outside); Gull reaches into it only to show where the cursor is and to hear which paragraph was pressed (the jump
// between text and preview). Not a sandboxed frame: Safari does not pass a press inside one to Gull's listener.
import { useEffect, useRef, useState } from 'preact/hooks';
import { DEVICE, PAGED_END, pagedFor, previewPage, type Paper, type Screen, type TypeSize } from '../lib/lookinside.ts';
import type { KindlePage } from '../lib/kindle.js';
import { PREF, readJson, writeJson } from '../lib/prefs.ts';

export type Made = { files: { name: string; data: string | Uint8Array }[]; pages: KindlePage[] };
interface Look { screen: Screen; paper: Paper; size: TypeSize }

function savedLook(): Look {
  const v = readJson(PREF.gullPreview) as Partial<Look> | null;
  return {
    screen: v && typeof v.screen === 'string' && v.screen in DEVICE ? v.screen : 'kindle',
    paper: v && (v.paper === 'sepia' || v.paper === 'dark') ? v.paper : 'light',
    size: v && v.size === 'large' ? 'large' : 'small'
  };
}

/** The frame pages that already hear a press. */
const heard = new WeakSet<Document>();

/** The blocks of a chapter page in order (paragraphs and System screens; scene breaks left out). */
const BLOCKS = 'section > p:not(.break), section > div.screen, section > div.letter, section > div.texts, section > blockquote.quote, section > div.verse, section > div.center, section > div.pic';
const HERE = '.gull-here{background:rgba(242,182,50,0.28);box-shadow:-6px 0 0 rgba(242,182,50,0.28),6px 0 0 rgba(242,182,50,0.28);border-radius:2px;}' +
  'section > p:not(.break), section > div.screen{cursor:pointer;}';

/** The body round each screen, in the screen's pixels: top, right, bottom, left, and the corner's roundness. The Kindle
 * Fire's is Vellum's picture of one: a black body with a deep band above and below the page. */
const BEZEL: Record<Screen, [number, number, number, number, number]> = {
  kindle: [84, 40, 84, 40, 44],
  // Amazon's previewer draws a black tablet with an even band all round (measured from Kyle's recording, 2026-12-21).
  amazon: [95, 92, 95, 92, 50],
  paperwhite: [56, 36, 96, 36, 30],
  ipad: [34, 30, 34, 30, 40],
  phone: [16, 14, 16, 14, 56],
  nook: [76, 52, 120, 52, 36],
  kobo: [44, 34, 70, 34, 26],
  android: [40, 44, 40, 44, 36]
};
/** Vellum's device menu: each store's devices under its name. */
const STORES = (Object.keys(DEVICE) as Screen[]).reduce((all, k) => {
  const g = all.find((x) => x.name === DEVICE[k].storeName);
  if (g) g.keys.push(k); else all.push({ name: DEVICE[k].storeName, keys: [k] });
  return all;
}, [] as { name: string; keys: Screen[] }[]);

export function Preview({ made, page, spot, empty, here, onBlock, cover, onGo, onPage, onStore }: {
  made: Made | null;
  /** The page of the file to show (title, front1, nav, ch007), or '' for none. */
  page: string;
  /** A back page's own block on a page it shares (a selector, from spotOf): the preview turns to its screen. */
  spot?: string;
  /** What to say when there is no page to show. */
  empty: string;
  /** The block of the page the cursor is in, lit and brought into view; -1 for none. */
  here: number;
  onBlock?: (i: number) => void;
  /** The cover, as a picture's src, shown above the title page. */
  cover?: string;
  /** Go to the part before or after (a turn past the first or last screen, or Vellum's arrows), or the contents. */
  onGo?: (to: 'prev' | 'next' | 'contents') => void;
  /** Open the part that makes this page of the file (its id, as "ch005" in ch005.xhtml). */
  onPage?: (pageId: string) => void;
  /** The store whose file the device reads (as in Vellum, an iPad shows the Apple Books file): kindle, apple, nook, kobo, google. */
  onStore?: (store: string) => void;
}) {
  const [look, setLook] = useState<Look>(savedLook);
  const set = (l: Look) => { setLook(l); writeJson(PREF.gullPreview, l); };
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [menu, setMenu] = useState(false);
  const [at, setAt] = useState(0);
  const [count, setCount] = useState(1);
  const [fit, setFit] = useState(1);
  // The device kept from last time reads its own store's file.
  useEffect(() => { if (onStore) onStore(DEVICE[look.screen].store); }, []);
  const hereRef = useRef(here);
  hereRef.current = here;
  const onBlockRef = useRef(onBlock);
  onBlockRef.current = onBlock;
  const onGoRef = useRef(onGo);
  onGoRef.current = onGo;
  const onPageRef = useRef(onPage);
  onPageRef.current = onPage;
  // A turn back past the first screen opens the part before on its last screen.
  const toEnd = useRef(false);
  const atRef = useRef(0), countRef = useRef(1);
  atRef.current = at; countRef.current = count;
  const device = DEVICE[look.screen];
  const shown = made && page ? previewPage(made, page, look.paper, look.size, look.screen) : null;

  // The device is drawn at its own size, made smaller to fit the column.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const b = BEZEL[look.screen];
      const w = el.clientWidth, h = Math.max(el.clientHeight, 420);
      // Hidden behind Text on a narrow screen: keep the size it had.
      if (!w) return;
      setFit(Math.max(0.2, Math.min(1, w / (device.w + b[1] + b[3]), h / (device.h + b[0] + b[2]))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [look.screen]);

  const docOf = () => (frame.current && frame.current.contentDocument) || null;
  const width = () => { const d = docOf(); return d && d.defaultView ? d.defaultView.innerWidth : device.w; };
  /** Count the screens and show screen n (the last for -1). */
  const turnTo = (n: number) => {
    const d = docOf();
    if (!d || !d.scrollingElement) return;
    const w = width();
    if (!(w > 0)) return;
    const c = Math.max(1, Math.round(d.scrollingElement.scrollWidth / w) - (d.body && d.body.lastElementChild && d.body.lastElementChild.className === 'gull-end' ? 1 : 0));
    const k = n < 0 ? c - 1 : Math.max(0, Math.min(c - 1, n));
    d.scrollingElement.scrollLeft = k * w;
    setCount(c);
    setAt(k);
  };
  const turn = (by: number) => {
    const k = atRef.current + by;
    if (k < 0) { if (onGoRef.current) { toEnd.current = true; onGoRef.current('prev'); } return; }
    if (k >= countRef.current) { if (onGoRef.current) onGoRef.current('next'); return; }
    turnTo(k);
  };
  const turnRef = useRef(turn);
  turnRef.current = turn;

  // The frame is made once; the page's words and look are put into it as they change, so it keeps its place.
  useEffect(() => {
    const doc = docOf();
    if (!ready || !doc || !doc.body) return;
    listen(doc);
    const style = doc.getElementById('gull-css') || (() => { const s = doc.createElement('style'); s.id = 'gull-css'; doc.head.appendChild(s); return s; })();
    style.textContent = (shown ? shown.css : '') + HERE + pagedFor(look.screen);
    doc.body.innerHTML = shown ? (page === 'title' && cover ? '<div class="pg cover"><img alt="The cover" src="' + cover + '"/></div><div class="pg">' + shown.html + '</div>' : shown.html)
      : '<p style="text-indent:0;text-align:center;opacity:.6;margin-top:30%">' + empty.replace(/</g, '&lt;') + '</p>';
    doc.body.insertAdjacentHTML('beforeend', PAGED_END);
    // The block the cursor is in stays lit when the words are put in again.
    const lit = hereRef.current >= 0 ? doc.querySelectorAll(BLOCKS)[hereRef.current] : null;
    if (lit) lit.classList.add('gull-here');
    turnTo(atRef.current);
    // Pictures and fonts can arrive a moment later and add screens.
    const later = setTimeout(() => turnTo(atRef.current), 300);
    return () => clearTimeout(later);
  }, [ready, shown && shown.html, shown && shown.css, empty, cover, look.screen]);

  // A new page starts at its first screen (or its last, after a turn back). A back page that shares its page (under the
  // last chapter, or with the other back pages) starts at its own screen (Kyle, 2026-12-21: "when I tap here, it does
  // not take me to the section").
  const screenOf = (sel: string) => {
    const d = docOf();
    const el = d && sel ? d.querySelector(sel) : null;
    if (!d || !el || !d.scrollingElement) return -1;
    const w = width();
    return w > 0 ? Math.floor((el.getBoundingClientRect().left + d.scrollingElement.scrollLeft + 1) / w) : -1;
  };
  useEffect(() => {
    if (!ready) return;
    const end = toEnd.current;
    toEnd.current = false;
    const first = () => { const k = spot && !end ? screenOf(spot) : -1; return k >= 0 ? k : end ? -1 : 0; };
    turnTo(first());
    const later = setTimeout(() => turnTo(spot && !end ? first() : end ? -1 : atRef.current), 300);
    return () => clearTimeout(later);
  }, [ready, page, spot]);

  // Light the block the cursor is in, and turn to its screen.
  useEffect(() => {
    const doc = docOf();
    if (!ready || !doc) return;
    doc.querySelectorAll('.gull-here').forEach((e) => e.classList.remove('gull-here'));
    if (here < 0) return;
    const el = doc.querySelectorAll(BLOCKS)[here] as HTMLElement | undefined;
    if (!el || !doc.scrollingElement) return;
    el.classList.add('gull-here');
    const w = width();
    turnTo(Math.floor((el.getBoundingClientRect().left + doc.scrollingElement.scrollLeft) / w));
  }, [ready, here, shown && shown.html]);

  // WebKit loads the frame's own page after a blank one, so the press is heard on whichever page the frame holds now.
  const listen = (doc: Document) => {
    if (heard.has(doc)) return;
    heard.add(doc);
    doc.addEventListener('click', (e) => {
      const t = e.target as Element | null;
      // A link in the book (the next book's store page) stays a link in the file; the preview does not follow it.
      const a = t && t.closest ? t.closest('a') : null;
      if (a) e.preventDefault();
      // A link to another page of the book (the contents' chapters, 2026-12-19, Kyle: "clicking ona contents chapter
      // doesnt take me to the chapter") opens that part, as a Kindle turns to it.
      // The preview's contents links to "#ch005" (the file's own to "ch005.xhtml").
      const inBook = a ? /^(?:#([\w-]+)$|([^/:#?]+)\.xhtml(?:#|$))/.exec(a.getAttribute('href') || '') : null;
      if (inBook && onPageRef.current) { onPageRef.current(decodeURIComponent(inBook[1] || inBook[2])); return; }
      const block = t && t.closest ? t.closest(BLOCKS) : null;
      if (!block || !onBlockRef.current) return;
      e.preventDefault();
      const all = Array.prototype.slice.call(doc.querySelectorAll(BLOCKS)) as Element[];
      onBlockRef.current(all.indexOf(block));
    });
    // A swipe turns the page, as on a Kindle.
    let x0 = -1, y0 = -1;
    doc.addEventListener('touchstart', (e) => { const p = e.touches[0]; x0 = p ? p.clientX : -1; y0 = p ? p.clientY : -1; }, { passive: true });
    doc.addEventListener('touchend', (e) => {
      const p = e.changedTouches[0];
      if (!p || x0 < 0) return;
      const dx = p.clientX - x0, dy = p.clientY - y0;
      x0 = -1;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) turnRef.current(dx < 0 ? 1 : -1);
    }, { passive: true });
    doc.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') turnRef.current(1);
      if (e.key === 'ArrowLeft') turnRef.current(-1);
    });
  };
  const onLoad = () => {
    const doc = docOf();
    if (!doc) return;
    listen(doc);
    setReady(true);
  };

  const pick = <T extends string>(label: string, now: T, to: (v: T) => Look, all: [T, string][]) => (
    <div class="gull-seg" role="group" aria-label={label}>
      {all.map(([v, name]) => <button key={v} type="button" aria-pressed={now === v} class={now === v ? 'on' : ''} onClick={() => set(to(v))}>{name}</button>)}
    </div>
  );
  return (
    <div class="gull-preview" onKeyDown={(e) => { if (e.key === 'ArrowRight') turn(1); if (e.key === 'ArrowLeft') turn(-1); }}>
      <div class="gull-preview-bar">
        <select aria-label="Device" value={look.screen} onChange={(e) => { const k = (e.target as HTMLSelectElement).value as Screen; set({ ...look, screen: k }); if (onStore) onStore(DEVICE[k].store); }}>
          {STORES.map((g) => (
            <optgroup key={g.name} label={g.name}>
              {g.keys.map((k) => <option key={k} value={k}>{(look.screen === k ? g.name + ': ' : '') + DEVICE[k].name}</option>)}
            </optgroup>
          ))}
        </select>
        <button type="button" class={menu ? 'on' : ''} aria-expanded={menu} aria-label="Type and paper" onClick={() => setMenu(!menu)}>Aa</button>
        <span class="gull-preview-go">
          <button type="button" title="The part before" aria-label="The part before" onClick={() => onGo && onGo('prev')} disabled={!onGo}>|&larr;</button>
          <button type="button" title="Contents" aria-label="Contents" onClick={() => onGo && onGo('contents')} disabled={!onGo}>&#9776;</button>
          <button type="button" title="The part after" aria-label="The part after" onClick={() => onGo && onGo('next')} disabled={!onGo}>&rarr;|</button>
        </span>
      </div>
      {menu && (
        <div class="gull-preview-menu">
          {pick('Type', look.size, (v) => ({ ...look, size: v }), [['small', 'Aa'], ['large', 'AA']])}
          {pick('Paper', look.paper, (v) => ({ ...look, paper: v }), [['light', 'Light'], ['sepia', 'Sepia'], ['dark', 'Dark']])}
        </div>
      )}
      <div class="gull-stage" ref={box}>
        <div class="gull-device" data-screen={look.screen} data-paper={look.paper} data-ink={device.ink ? 'yes' : undefined}
          style={{ padding: BEZEL[look.screen].slice(0, 4).map((v) => v * fit + 'px').join(' '), borderRadius: BEZEL[look.screen][4] * fit + 'px' }}>
          <div class="gull-screen" style={{ width: device.w * fit + 'px', height: device.h * fit + 'px' }}>
          <iframe ref={frame} class="gull-frame" title="The book's page" onLoad={onLoad}
            srcdoc={'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:"><meta name="viewport" content="width=device-width"></head><body></body></html>'}
            style={{ width: device.w + 'px', height: device.h + 'px', transform: 'scale(' + fit + ')' }} />
          </div>
        </div>
      </div>
      <div class="gull-turn">
        <button type="button" aria-label="Page before" onClick={() => turn(-1)}>&lsaquo;</button>
        <span>Page {at + 1} of {count}</span>
        <button type="button" aria-label="Page after" onClick={() => turn(1)}>&rsaquo;</button>
      </div>
      <p class="hint">{device.amazon
        ? 'As Amazon\'s own previewer shows the book (its tablet, type size 3), measured from its pages. Close, not exact: the last word is Amazon\'s previewer itself.'
        : 'Close to the device, not exact. For the real thing, send the file to the device\'s reading app.'}</p>
    </div>
  );
}
