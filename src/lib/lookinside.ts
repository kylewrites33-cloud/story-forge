// Look inside (Kyle, 2026-11-14, Docs/Sparrow/21 Kindle Plan.md, Build 1 step 5): the Kindle file's own pages shown in
// the app, close to how a Kindle shows them. Made from the same files the download holds (the XHTML and the stylesheet),
// so the preview cannot drift from the file. A Kindle sets the reading font, size, margins and colours itself; here a
// few of its settings are imitated: the screen width, light, sepia or dark, and small or large type. Not exact: the
// exact check is the Kindle app and Amazon's own previewer.
import type { KindlePage } from './kindle.js';

export type Screen = 'kindle' | 'phone' | 'ipad';
export type Paper = 'light' | 'sepia' | 'dark';
export type TypeSize = 'small' | 'large';

/** CSS pixel widths of each reading screen (a 6-inch Kindle, a phone, an iPad held upright). */
export const SCREEN_WIDTH: Record<Screen, number> = { kindle: 400, phone: 375, ipad: 744 };
export const SCREEN_NAME: Record<Screen, string> = { kindle: 'Kindle', phone: 'Phone', ipad: 'iPad' };
const PAPER: Record<Paper, [string, string]> = { light: ['#ffffff', '#1a1a1a'], sepia: ['#f8ecd4', '#4a3a26'], dark: ['#0b0b0b', '#d6d6d6'] };
const SIZE: Record<TypeSize, number> = { small: 16, large: 23 };

const text = (d: string | Uint8Array) => (typeof d === 'string' ? d : new TextDecoder().decode(d));

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const b64 = new WeakMap<Uint8Array, string>();
/** A file of the book as a data: address, so the frame can show it with nothing to fetch. */
function dataUrl(made: Made, name: string): string {
  const f = made.files.find((x) => x.name === 'OEBPS/' + name);
  if (!f || typeof f.data === 'string') return '';
  let enc = b64.get(f.data);
  if (!enc) { enc = base64(f.data); b64.set(f.data, enc); }
  const type = /\.ttf$/.test(name) ? 'font/ttf' : /\.png$/.test(name) ? 'image/png' : 'image/jpeg';
  return 'data:' + type + ';base64,' + enc;
}
/** The look's fonts and pictures (Gull, phase 2) put in place as data, in a stylesheet or a page. */
function inlined(made: Made, s: string): string {
  return s.replace(/url\((fonts\/[^)]+)\)/g, (m, n) => { const u = dataUrl(made, n); return u ? 'url(' + u + ')' : m; })
    .replace(/src="((?:look-|fonts\/|pictures\/)[^"]+)"/g, (m, n) => { const u = dataUrl(made, n); return u ? 'src="' + u + '"' : m; });
}

/** The body of an XHTML page, its links to other pages turned into links within the preview. */
function body(xhtml: string): string {
  const m = /<body[^>]*>([\s\S]*)<\/body>/.exec(xhtml);
  return (m ? m[1] : xhtml).replace(/href="([a-z]+\d*)\.xhtml"/g, 'href="#$1"').replace(/<nav epub:type="landmarks"[\s\S]*?<\/nav>/, '');
}

/** The whole book as one page for a sandboxed frame: the cover, then every page in reading order, each starting a new
 * "screen" the way the Kindle starts a new page. */
/** The reader's own look (a Kindle's paper, ink and type) and then the file's stylesheet. */
function readerCss(made: Made, paper: Paper, size: TypeSize): string {
  const css = made.files.find((f) => f.name === 'OEBPS/style.css');
  const [bg, fg] = PAPER[paper];
  return 'html{background:' + bg + ';}body{margin:0;padding:24px 6%;background:' + bg + ';color:' + fg + ';font-family:Georgia,"Bookerly","Times New Roman",serif;' +
    'font-size:' + SIZE[size] + 'px;line-height:1.5;text-align:justify;-webkit-hyphens:auto;hyphens:auto;}' +
    'a{color:inherit;}.pg{border-top:1px dashed ' + fg + '33;padding-top:1.5em;margin-top:2.5em;}.pg:first-child{border:0;margin:0;padding:0;}' +
    '.cover{text-align:center;}.cover img{max-width:100%;max-height:90vh;}' + (css ? inlined(made, text(css.data)) : '');
}

type Made = { files: { name: string; data: string | Uint8Array }[]; pages: KindlePage[] };

/** A picture of the file's cover, ready for an img's src, or ''. */
export function coverSrc(made: Made): string {
  const cover = made.files.find((f) => /^OEBPS\/cover\.(jpg|png)$/.test(f.name));
  return cover && typeof cover.data !== 'string' ? 'data:image/' + (cover.name.endsWith('png') ? 'png' : 'jpeg') + ';base64,' + base64(cover.data) : '';
}

/** One page of the file (Gull's preview beside the text, 2026-12-17): its stylesheet with the reader's look, and the
 * page's own body. `id` is the page's name in the file (title, front1, nav, ch007, back2). The contents page is the
 * file's own. Answers null when the file has no such page. */
export function previewPage(made: Made, id: string, paper: Paper, size: TypeSize): { css: string; html: string } | null {
  const css = readerCss(made, paper, size);
  if (id === 'nav') {
    const nav = made.files.find((f) => f.name === 'OEBPS/nav.xhtml');
    return nav ? { css, html: body(text(nav.data)) } : null;
  }
  const p = made.pages.find((x) => x.id === id);
  return p ? { css, html: inlined(made, p.html) } : null;
}

export function previewDoc(made: Made, paper: Paper, size: TypeSize): string {
  const file = (n: string) => made.files.find((f) => f.name === 'OEBPS/' + n);
  const cover = made.files.find((f) => /^OEBPS\/cover\.(jpg|png)$/.test(f.name));
  const nav = file('nav.xhtml');
  const out: string[] = [];
  if (cover && typeof cover.data !== 'string') out.push('<div class="pg cover"><img alt="The cover" src="data:image/' + (cover.name.endsWith('png') ? 'png' : 'jpeg') + ';base64,' + base64(cover.data) + '"/></div>');
  let navDone = false;
  made.pages.forEach((p) => {
    if (!navDone && nav && p.kind === 'chapter') { out.push('<div class="pg" id="nav">' + body(text(nav.data)) + '</div>'); navDone = true; }
    out.push('<div class="pg" id="' + p.id + '">' + inlined(made, p.html) + '</div>');
  });
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>' + readerCss(made, paper, size) +
    '</style></head><body>' + out.join('\n') + '</body></html>';
}
