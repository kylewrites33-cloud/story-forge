// Look inside (Kyle, 2026-11-14, Docs/Sparrow/21 Kindle Plan.md, Build 1 step 5): the Kindle file's own pages shown in
// the app, close to how a Kindle shows them. Made from the same files the download holds (the XHTML and the stylesheet),
// so the preview cannot drift from the file. A Kindle sets the reading font, size, margins and colours itself; here a
// few of its settings are imitated: the screen width, light, sepia or dark, and small or large type. Not exact: the
// exact check is the Kindle app and Amazon's own previewer.
import type { KindlePage } from './kindle.js';

export type Screen = 'kindle' | 'amazon' | 'paperwhite' | 'ipad' | 'phone' | 'nook' | 'kobo' | 'android';
export type Paper = 'light' | 'sepia' | 'dark';
export type TypeSize = 'small' | 'large';

/** Each reading screen as Gull draws it (2026-12-19, Kyle: "kindle fire dimensions", "visualizing the actual device
 * too", then "did you make sure you have the other device previews in gull that vellum has, in the same way?"): Vellum's
 * own list, by store (Kindle: Fire, Paperwhite; Apple Books: iPad, iPhone; Nook: Simple Touch; Kobo: Clara; Google Play:
 * Android Tablet), each with its page in CSS pixels, the type a reader starts with, and whether it is grey ink. Fire is
 * 5 wide to 8 tall (Fire HD 8, 800 by 1280); Paperwhite and the Nook Simple Touch 600 by 800; Kobo Clara 1072 by 1448
 * at 300 to the inch; an iPad mini 744 by 1133; an iPhone 390 by 844; an Android tablet 800 by 1280. Print waits (Kyle). */
export const DEVICE: Record<Screen, { name: string; store: string; storeName: string; w: number; h: number; type: [number, number]; ink?: boolean; amazon?: boolean }> = {
  kindle: { name: 'Fire', store: 'kindle', storeName: 'Kindle', w: 600, h: 960, type: [22, 28] },
  // Amazon's own online previewer (KDP, Tablet, type size 3), measured from Kyle's recordings of Book 1 and Book 2 in it
  // (2026-12-21, Kyle: "if you can improve on vellum and actually show how it looks in amazons previewer"): its screen
  // is 737 by 1184 in the recording, so 600 by 964 here; the text runs to 3.4% of the width from each side, a line is
  // 36.5 pixels apart at that width, and the type is Amazon's Bookerly at about 28.5 pixels.
  amazon: { name: 'Amazon previewer', store: 'kindle', storeName: 'Kindle', w: 600, h: 964, type: [28.5, 34], amazon: true },
  paperwhite: { name: 'Paperwhite', store: 'kindle', storeName: 'Kindle', w: 600, h: 800, type: [20, 26], ink: true },
  ipad: { name: 'iPad', store: 'apple', storeName: 'Apple Books', w: 744, h: 1133, type: [21, 27] },
  phone: { name: 'iPhone', store: 'apple', storeName: 'Apple Books', w: 390, h: 844, type: [18, 22] },
  nook: { name: 'Simple Touch', store: 'nook', storeName: 'Nook', w: 600, h: 800, type: [20, 26], ink: true },
  kobo: { name: 'Clara', store: 'kobo', storeName: 'Kobo', w: 536, h: 724, type: [20, 26], ink: true },
  android: { name: 'Android Tablet', store: 'google', storeName: 'Google Play', w: 800, h: 1280, type: [22, 28] }
};
export const SCREEN_WIDTH = Object.fromEntries(Object.entries(DEVICE).map(([k, d]) => [k, d.w])) as Record<Screen, number>;
export const SCREEN_NAME = Object.fromEntries(Object.entries(DEVICE).map(([k, d]) => [k, d.storeName + ': ' + d.name])) as Record<Screen, string>;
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
/** The pages of a screen side by side, a screen wide each, as a Kindle turns them (2026-12-19, Kyle: "swiping side by
 * side for pages vs scrolling"): the page's words in columns one screen wide, the side margins about a tenth of the width
 * (Vellum's Kindle: Fire page), so screen n starts n screen-widths to the right. */
export const PAGED = 'html{height:100%;overflow:hidden;}body{height:100vh;box-sizing:border-box;margin:0 10vw;padding:7vh 0 6vh;' +
  '-webkit-column-width:80vw;column-width:80vw;-webkit-column-gap:20vw;column-gap:20vw;column-fill:auto;}' +
  'img{max-height:82vh;}.pg{-webkit-column-break-before:always;break-before:column;}.pg:first-child{-webkit-column-break-before:auto;break-before:auto;}' +
  // An empty screen after the last (2026-12-19): the page can only scroll as far as its last column's right edge, which
  // left the last screen a margin short and cut its words off on the right (Kyle's iPad). Not counted as a screen.
  '.gull-end{-webkit-column-break-before:always;break-before:column;height:1px;margin:0;padding:0;}';
/** Amazon's previewer's pages: narrow side margins (3.4% of the width) and a small band above and below. */
export const PAGED_AMAZON = PAGED.replace('margin:0 10vw;padding:7vh 0 6vh;', 'margin:0 3.4vw;padding:8px 0 10px;')
  .replace('-webkit-column-width:80vw;column-width:80vw;-webkit-column-gap:20vw;column-gap:20vw;', '-webkit-column-width:93.2vw;column-width:93.2vw;-webkit-column-gap:6.8vw;column-gap:6.8vw;');
/** The pages for a screen: Amazon's previewer's own, or the usual. */
export const pagedFor = (screen: Screen) => (DEVICE[screen] && DEVICE[screen].amazon ? PAGED_AMAZON : PAGED);
/** The empty last screen PAGED keeps after the words. */
export const PAGED_END = '<div class="gull-end"></div>';

/** The reader's own look (a Kindle's paper, ink and type) and then the file's stylesheet. `screen` sets the type a reader
 * of that screen starts with; the pages turn (PAGED) unless `scroll`. */
function readerCss(made: Made, paper: Paper, size: TypeSize, screen: Screen = 'kindle'): string {
  const file = made.files.find((f) => f.name === 'OEBPS/style.css');
  // The file's `@media amzn-kf8` rules stay off here, as in Vellum's own preview: they are nudges for the Kindle's own
  // renderer (a smaller drop cap pulled up into the line), and a browser drawing them shows a small cap with a gap after
  // it and the next paragraph tucked beside it (Kyle, 2026-12-20, on chapter 2's "Ding!": "check this is how vellum
  // handles the ding"). Book 1's Vellum file drawn the same way looks the same as Gull's.
  const css = file ? { data: text(file.data) } : null;
  const [bg, fg] = PAPER[paper];
  const px = DEVICE[screen] ? DEVICE[screen].type[size === 'large' ? 1 : 0] : SIZE[size];
  return 'html{background:' + bg + ';}body{margin:0;padding:24px 10%;background:' + bg + ';color:' + fg + ';font-family:Georgia,"Bookerly","Times New Roman",serif;' +
    'font-size:' + px + 'px;line-height:1.45;text-align:justify;-webkit-hyphens:auto;hyphens:auto;}' +
    '.pg{border-top:1px dashed ' + fg + '33;padding-top:1.5em;margin-top:2.5em;}.pg:first-child{border:0;margin:0;padding:0;}' +
    '.cover{text-align:center;}.cover img{max-width:100%;max-height:90vh;}' + (css ? inlined(made, text(css.data)) : '') +
    // A Kindle in dark mode shows links and lines in its own light ink.
    (paper === 'dark' ? 'a,a *{color:inherit;}h1.chapter .num{border-bottom-color:rgb(221,221,221);}' : '') +
    (DEVICE[screen] && DEVICE[screen].amazon ? AMAZON : '');
}

/** What Amazon's previewer does that a browser does not, as Kyle's recordings show it (2026-12-21): every word in its own
 * Bookerly (headings and the drop cap too), lines closer together, and box-sizing ignored, so a block's padding is added
 * to its height (what set Book 2's chapter text three lines low before the fix that day). Bookerly is Amazon's and cannot
 * be sent with the page; a device that lacks it shows Georgia. A quirk seen in a new recording is added here. */
const AMAZON = 'body *{box-sizing:content-box !important;}body{line-height:1.28;}' +
  'body,p,h1,h2,h3,li,a,span.dropcap,span.ctitle,span.num,span.lead{font-family:Bookerly,Georgia,serif !important;}';

type Made = { files: { name: string; data: string | Uint8Array }[]; pages: KindlePage[] };

/** A picture of the file's cover, ready for an img's src, or ''. */
export function coverSrc(made: Made): string {
  const cover = made.files.find((f) => /^OEBPS\/cover\.(jpg|png)$/.test(f.name));
  return cover && typeof cover.data !== 'string' ? 'data:image/' + (cover.name.endsWith('png') ? 'png' : 'jpeg') + ';base64,' + base64(cover.data) : '';
}

/** One page of the file (Gull's preview beside the text, 2026-12-17): its stylesheet with the reader's look, and the
 * page's own body. `id` is the page's name in the file (title, front1, nav, ch007, back2). The contents page ('nav') is
 * the file's own contents.xhtml, the page a reader turns to (since the Gull audit, 2026-12-19, nav.xhtml is only the Go
 * To list). Answers null when the file has no such page. */
export function previewPage(made: Made, id: string, paper: Paper, size: TypeSize, screen: Screen = 'kindle'): { css: string; html: string } | null {
  const css = readerCss(made, paper, size, screen);
  if (id === 'nav') {
    const nav = made.files.find((f) => f.name === 'OEBPS/contents.xhtml');
    return nav ? { css, html: body(text(nav.data)) } : null;
  }
  const p = made.pages.find((x) => x.id === id);
  return p ? { css, html: inlined(made, p.html) } : null;
}

export function previewDoc(made: Made, paper: Paper, size: TypeSize): string {
  const file = (n: string) => made.files.find((f) => f.name === 'OEBPS/' + n);
  const cover = made.files.find((f) => /^OEBPS\/cover\.(jpg|png)$/.test(f.name));
  const nav = file('contents.xhtml');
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
