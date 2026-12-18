// Gull's preview beside the text (2026-12-17): the Kindle file's own page for the part that is open, made from the same
// XHTML and stylesheet the download holds, so preview and file cannot drift. A Kindle, a phone or an iPad; light, sepia
// or dark; small or large type. The frame runs no script of its own (its page allows none, and loads nothing from
// outside); Gull reaches into it only to show where the cursor is and to hear which paragraph was pressed (the jump
// between text and preview). Not a sandboxed frame: Safari does not pass a press inside one to Gull's listener.
import { useEffect, useRef, useState } from 'preact/hooks';
import { previewPage, SCREEN_NAME, SCREEN_WIDTH, type Paper, type Screen, type TypeSize } from '../lib/lookinside.ts';
import type { KindlePage } from '../lib/kindle.js';
import { PREF, readJson, writeJson } from '../lib/prefs.ts';

export type Made = { files: { name: string; data: string | Uint8Array }[]; pages: KindlePage[] };
interface Look { screen: Screen; paper: Paper; size: TypeSize }

function savedLook(): Look {
  const v = readJson(PREF.gullPreview) as Partial<Look> | null;
  return {
    screen: v && (v.screen === 'phone' || v.screen === 'ipad') ? v.screen : 'kindle',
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

export function Preview({ made, page, empty, here, onBlock, cover }: {
  made: Made | null;
  /** The page of the file to show (title, front1, nav, ch007), or '' for none. */
  page: string;
  /** What to say when there is no page to show. */
  empty: string;
  /** The block of the page the cursor is in, lit and brought into view; -1 for none. */
  here: number;
  onBlock?: (i: number) => void;
  /** The cover, as a picture's src, shown above the title page. */
  cover?: string;
}) {
  const [look, setLook] = useState<Look>(savedLook);
  const set = (l: Look) => { setLook(l); writeJson(PREF.gullPreview, l); };
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const onBlockRef = useRef(onBlock);
  onBlockRef.current = onBlock;
  const shown = made && page ? previewPage(made, page, look.paper, look.size) : null;

  // The frame is made once; the page's words and look are put into it as they change, so it keeps its place.
  useEffect(() => {
    const f = frame.current;
    const doc = f && f.contentDocument;
    if (!ready || !doc || !doc.body) return;
    listen(doc);
    const style = doc.getElementById('gull-css') || (() => { const s = doc.createElement('style'); s.id = 'gull-css'; doc.head.appendChild(s); return s; })();
    style.textContent = (shown ? shown.css : '') + HERE + 'body{min-height:100vh;}';
    const top = doc.scrollingElement ? doc.scrollingElement.scrollTop : 0;
    doc.body.innerHTML = shown ? (page === 'title' && cover ? '<div class="pg cover"><img alt="The cover" src="' + cover + '"/></div><div class="pg">' + shown.html + '</div>' : shown.html)
      : '<p style="text-indent:0;text-align:center;opacity:.6;margin-top:30%">' + empty.replace(/</g, '&lt;') + '</p>';
    if (doc.scrollingElement) doc.scrollingElement.scrollTop = top;
  }, [ready, shown && shown.html, shown && shown.css, empty, cover]);

  // A new page starts at its top.
  useEffect(() => {
    const doc = frame.current && frame.current.contentDocument;
    if (ready && doc && doc.scrollingElement) doc.scrollingElement.scrollTop = 0;
  }, [ready, page]);

  // Light the block the cursor is in.
  useEffect(() => {
    const doc = frame.current && frame.current.contentDocument;
    if (!ready || !doc) return;
    doc.querySelectorAll('.gull-here').forEach((e) => e.classList.remove('gull-here'));
    if (here < 0) return;
    const el = doc.querySelectorAll(BLOCKS)[here] as HTMLElement | undefined;
    if (!el) return;
    el.classList.add('gull-here');
    const view = doc.defaultView;
    const r = el.getBoundingClientRect();
    if (view && (r.top < 40 || r.bottom > view.innerHeight - 40)) el.scrollIntoView({ block: 'center' });
  }, [ready, here, shown && shown.html]);

  // WebKit loads the frame's own page after a blank one, so the press is heard on whichever page the frame holds now.
  const listen = (doc: Document) => {
    if (heard.has(doc)) return;
    heard.add(doc);
    doc.addEventListener('click', (e) => {
      const t = e.target as Element | null;
      // A link in the book (the next book's store page) stays a link in the file; the preview does not follow it.
      if (t && t.closest && t.closest('a')) e.preventDefault();
      const block = t && t.closest ? t.closest(BLOCKS) : null;
      if (!block || !onBlockRef.current) return;
      e.preventDefault();
      const all = Array.prototype.slice.call(doc.querySelectorAll(BLOCKS)) as Element[];
      onBlockRef.current(all.indexOf(block));
    });
  };
  const onLoad = () => {
    const doc = frame.current && frame.current.contentDocument;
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
    <div class="gull-preview">
      <div class="gull-preview-controls">
        {pick('Screen', look.screen, (v) => ({ ...look, screen: v }), (Object.keys(SCREEN_NAME) as Screen[]).map((k) => [k, SCREEN_NAME[k]]))}
        {pick('Paper', look.paper, (v) => ({ ...look, paper: v }), [['light', 'Light'], ['sepia', 'Sepia'], ['dark', 'Dark']])}
        {pick('Type', look.size, (v) => ({ ...look, size: v }), [['small', 'Aa'], ['large', 'AA']])}
      </div>
      <div class="gull-device" data-screen={look.screen} data-paper={look.paper}>
        <iframe ref={frame} class="gull-frame" title="The Kindle page" onLoad={onLoad}
          srcdoc={'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:"><meta name="viewport" content="width=device-width"></head><body></body></html>'}
          style={{ width: SCREEN_WIDTH[look.screen] + 'px' }} />
      </div>
      <p class="hint">Close to a Kindle, not exact. For the real thing, send the file to your Kindle app.</p>
    </div>
  );
}
