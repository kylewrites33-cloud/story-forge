// Gull (2026-12-17) in a real WebKit (the iPad's engine), against a pretend GitHub that starts from demo-vault/: a book
// opens with its parts, its text and the Kindle file's own page side by side (Parts and Text|Preview on a narrow
// screen); a System screen in the preview has Vellum's look (side margins, no box); pressing a paragraph in the preview
// finds it in the text; typing shows in the preview and saves to the same scene Sparrow writes; a page of back matter
// saves to the book's Book Matter note. Look (phase 2): one press on a named look shows its font and ornament in the
// preview; a picture of Kyle's saves at once and shows over the heading; Save writes the book's own Book Look note.
// iPad landscape and portrait, and a desktop.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { DEMO, makeFake } from './fake.mjs';
const APP = process.env.APP || 'http://localhost:4173/';
const BOOK = 'Series/Ember Road/Books/1 Ash Bell';
const SCENE = BOOK + '/Scenes/S-001 The Crack.md';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SCREEN = '\n\n> **Quest Offered: Ring the Bell**\n> Reward: 10 XP\n>\n> *Decline at your own risk.*\n';
import fs from 'node:fs';
const fontsIn = (m) => ['Cinzel.ttf', 'GullOrnaments.ttf', 'GullFollow.ttf'].forEach((f) => m.set('System/Look/Fonts/' + f, 'BYTES:' + fs.readFileSync(DEMO + '/System/Look/Fonts/' + f).toString('base64')));
const NEXT = 'Series/Willow Lane/Books/1 Cinder Gate/Book.md';
const patch = (m) => { m.set(SCENE, m.get(SCENE).replace(/\n*$/, '') + SCREEN); fontsIn(m); m.set(NEXT, m.get(NEXT).replace(/\n---\n/, '\namazon_url: "https://www.amazon.com/dp/B0CINDER"\n---\n'));
  // A second Willow Lane book (its scenes the first one's), for a box set of the two.
  [...m.keys()].filter((k) => k.startsWith(CINDER + '/Scenes/')).forEach((k) => m.set(k.replace(CINDER, SECOND), m.get(k)));
  m.set(SECOND + '/Book.md', '---\ntype: book\ntitle: Ash Gate\nseries: "[[Willow Lane]]"\nnumber: 2\nstage: draft\nauthor: Test Author\n---\n'); };
const CINDER = 'Series/Willow Lane/Books/1 Cinder Gate', SECOND = 'Series/Willow Lane/Books/2 Ash Gate', BOX = 'Series/Willow Lane/Books/Box Willow Lane Books 1-2/Book.md';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

let fake = makeFake(DEMO, patch);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => { const r = fake.handle(req.method, 'http://x' + req.url, body); res.writeHead(r.status, { ...r.headers, ...cors }); res.end(r.body); });
}).listen(4488);

const xvfb = spawn('Xvfb', [':99', '-screen', '0', '1700x1300x24'], { stdio: 'ignore' });
await sleep(800);
const driver = spawn('WebKitWebDriver', ['--port=4477'], { env: { ...process.env, DISPLAY: ':99' }, stdio: 'ignore' });
await sleep(1200);
const wd = async (method, p, body) => {
  const r = await fetch('http://127.0.0.1:4477' + p, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message);
  return j.value;
};
let sid = '', fail = 0;
const ok = (c, what, more = '') => { if (!c) fail++; console.log((c ? 'ok   ' : 'FAIL ') + what + (more ? ' ' + more : '')); };
const done = async (code) => { try { if (sid) await wd('DELETE', '/session/' + sid); } catch {} driver.kill(); xvfb.kill(); server.close(); process.exit(code); };
try {
  const s = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } });
  sid = s.sessionId;
  const js = (script, ...args) => wd('POST', '/session/' + sid + '/execute/sync', { script, args });
  const until = async (script, what, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await js(script); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await sleep(150); } };
  const wait = async (fn, what, ms = 15000) => { const end = Date.now() + ms; for (;;) { if (fn()) return true; if (Date.now() > end) return false; await sleep(150); } };
  const click = (label) => js("const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === arguments[0] && x.offsetParent); if (!b) throw new Error('no ' + arguments[0]); b.click(); return true;", label);
  const reroute = "const real = window.fetch.bind(window); window.fetch = (u, i) => real(String(u).replace('https://api.github.com', 'http://localhost:4488'), i); return true;";
  const pv = (script) => js("const d = document.querySelector('.gull-side iframe').contentDocument; " + script);
  const bodyOf = (t) => t.slice(t.indexOf('\n---\n', 4) + 5);

  for (const [w, h] of [[1180, 820], [820, 1180], [1440, 900]].filter(([w]) => !process.env.SIZES || process.env.SIZES.split(',').includes(String(w)))) {
    const at = w + 'x' + h;
    console.log('== ' + at);
    const wide = w >= 1100;
    fake = makeFake(DEMO, patch);
    await wd('POST', '/session/' + sid + '/window/rect', { width: w, height: h });
    // The key goes in once, in Sparrow, as Kyle did; Gull is the same site, so it has it too.
    await wd('POST', '/session/' + sid + '/url', { url: APP + '#/settings' });
    await js('localStorage.clear(); return true');
    await wd('POST', '/session/' + sid + '/refresh', {});
    await until("return !!document.querySelector('form.settings input')", 'settings form');
    if (w === 1180) console.log('engine:', await js('return navigator.userAgent'));
    await js(reroute);
    await js("const i = document.querySelector('form.settings input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'test-token'); i.dispatchEvent(new Event('input', { bubbles: true })); return true;");
    await js("[...document.querySelectorAll('form.settings button')].find((b) => b.textContent.trim() === 'Save').click(); return true;");
    await sleep(800);
    // Gull opens on the book from its address; its first read fails (the pretend GitHub is put in after load), then
    // coming back online reads it.
    await wd('POST', '/session/' + sid + '/url', { url: APP + 'gull/#/book/' + encodeURIComponent(BOOK) + '/' + encodeURIComponent('ch:CH-001') });
    await js(reroute);
    await js("window.__errs = []; window.addEventListener('error', (e) => window.__errs.push(e.message)); window.addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason))); window.dispatchEvent(new Event('online')); return true;");
    await until("return document.querySelectorAll('.gull-scene .cm-content').length > 0", 'the chapter text', 30000);
    ok(!(await js("return !!document.querySelector('.gull-key')")), at + ': Gull has Sparrow\'s key without asking');
    await until("const f = document.querySelector('.gull-side iframe'); return !!(f && f.contentDocument && f.contentDocument.querySelector('section'))", 'the preview page');
    const g = await js("const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), w: Math.round(b.width), vis: getComputedStyle(e).visibility, disp: getComputedStyle(e).display }; }; return { parts: r('.gull-parts'), text: r('.gull-text'), side: r('.gull-side'), sw: document.documentElement.scrollWidth, vw: innerWidth };");
    ok(g.sw <= g.vw, at + ': no sideways scroll', JSON.stringify([g.sw, g.vw]));
    if (wide) ok(g.parts.vis === 'visible' && g.parts.l < g.text.l && g.text.l < g.side.l && g.side.w >= 340, at + ': parts, text and preview side by side', JSON.stringify(g));
    else ok(g.parts.vis === 'hidden', at + ': the parts list waits behind its button, out of sight', JSON.stringify(g.parts));

    // The System screen in the preview: Vellum's inset block, no box, bold title in plain letters.
    const sc = await pv("const s = d.querySelector('div.screen'); if (!s) return null; const c = getComputedStyle(s), t = getComputedStyle(s.querySelector('p.t')), b = parseFloat(getComputedStyle(d.body).fontSize); return { ml: parseFloat(c.marginLeft) / parseFloat(c.fontSize), mt: parseFloat(c.marginTop) / parseFloat(c.fontSize), border: c.borderTopWidth + ' ' + c.borderTopStyle, pad: c.paddingLeft, weight: t.fontWeight, caps: t.fontVariantCaps || t.fontVariant, lines: s.querySelectorAll('p').length };");
    ok(sc && Math.abs(sc.ml - 1.5) < 0.05 && Math.abs(sc.mt - 1.4) < 0.05, at + ': the screen sits in by 1.5em, 1.4em above', JSON.stringify(sc));
    ok(sc && /^0px|none/.test(sc.border) && sc.pad === '0px', at + ': the screen has no box');
    ok(sc && Number(sc.weight) >= 600 && !/small-caps/.test(sc.caps), at + ': its title is bold, no small caps');

    // Pressing a paragraph in the preview finds it in the text.
    if (!wide) { await click('Preview'); await sleep(300); }
    const pressed = await pv("const all = d.querySelectorAll('section > p:not(.break), section > div.screen'); const p = all[2]; p.click(); return { n: all.length, text: p.textContent.slice(0, 30) };");
    console.log('     pressed', JSON.stringify(pressed));
    await sleep(500);
    if (!wide) { await click('Text'); await sleep(300); }
    const lit = await pv("const h = d.querySelector('.gull-here'); return h ? h.textContent.slice(0, 40) : ''");
    const sel = await js("const l = [...document.querySelectorAll('.gull-scene .lit-shown')]; if (!l.length) return ''; const r = l[0].getBoundingClientRect(), t = document.querySelector('.gull-text').getBoundingClientRect(); return { text: l.map((x) => x.textContent).join('').slice(0, 60), seen: r.top >= t.top && r.bottom <= t.bottom };");
    ok(lit && sel && sel.seen && sel.text.replace(/[“”"’']/g, '').slice(0, 15) === lit.replace(/[“”"’']/g, '').slice(0, 15), at + ': pressing a paragraph in the preview lights it in the text, in view', JSON.stringify([lit, sel]));

    // Pressing a chapter on the contents page opens that chapter (2026-12-19, Kyle: "clicking ona contents chapter doesnt take me to the chapter").
    await js("location.hash = '#/book/' + encodeURIComponent(" + JSON.stringify(BOOK) + ") + '/contents'; return true;");
    await until("const f = document.querySelector('.gull-side iframe'); return !!(f && f.contentDocument && f.contentDocument.querySelector('section.contents li a, nav li a'))", 'the contents in the preview', 10000).catch(() => null);
    if (!wide) { await click('Preview'); await sleep(300); }
    await pv("const a = d.querySelector('section.contents li a, nav li a'); if (a) a.click(); return !!a;");

    const went = await until("return /ch%3ACH-001|ch:CH-001/.test(location.hash) ? location.hash : null", 'the chapter from the contents', 5000).catch(() => null);
    ok(!!went, at + ': pressing a chapter in the contents opens it', String(went));
    await until("return document.querySelectorAll('.gull-scene .cm-content').length > 0", 'the chapter text again', 15000);
    if (!wide) { await click('Text'); await sleep(300); }

    // Typing shows in the preview and saves to the scene.
    const word = 'Zebrawords' + w;
    await js("const ed = document.querySelector('.gull-scene .cm-content'); const l = [...ed.querySelectorAll('.cm-line')].filter((x) => x.innerText.trim() && !x.innerText.startsWith('>'))[0]; const r = document.createRange(); r.selectNodeContents(l); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ed.focus(); return true;");
    await sleep(150);
    await js("document.execCommand('insertText', false, arguments[0]); return true;", ' ' + word);
    await until("const d = document.querySelector('.gull-side iframe').contentDocument; return d.body.textContent.includes(" + JSON.stringify(word) + ")", 'typing in the preview', 5000).then(() => ok(true, at + ': typing shows in the preview')).catch(() => ok(false, at + ': typing shows in the preview'));
    const saved = await wait(() => (fake.headTree().get(SCENE) || '').includes(word), 'the save', 15000);
    ok(saved, at + ': the words save to the same scene Sparrow writes');
    const t = fake.headTree().get(SCENE) || '';
    ok(bodyOf(t).includes('> **Quest Offered: Ring the Bell**'), at + ': the System screen is still in the scene as written');

    // A page of back matter saves to the book's Book Matter note.
    if (!wide) { await click('Parts'); await sleep(400); }
    await js("const b = [...document.querySelectorAll('.gull-part')].find((x) => x.textContent.includes('About the Author')); b.click(); return true;");
    await until("return !!document.querySelector('textarea.gull-words')", 'the page of matter');
    await js("const a = document.querySelector('textarea.gull-words'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(a, a.value + '\\n\\nGull wrote this ' + arguments[0] + '.'); a.dispatchEvent(new Event('input', { bubbles: true })); return true;", w);
    const m = await wait(() => (fake.headTree().get(BOOK + '/Book Matter.md') || '').includes('Gull wrote this ' + w), 'matter save', 15000);
    ok(m, at + ': a back page saves to the book\'s Book Matter note');
    const mt = fake.headTree().get(BOOK + '/Book Matter.md') || '';
    ok(mt.includes('## Front: Copyright') && mt.includes('## Front: Dedication'), at + ': the other pages are untouched');
    await until("const d = document.querySelector('.gull-side iframe').contentDocument; return d.body.textContent.includes('Gull wrote this " + w + "')", 'matter in preview', 5000).then(() => ok(true, at + ': the page shows in the preview')).catch(() => ok(false, at + ': the page shows in the preview'));
    // Words typed and the page left at once still save (Gull audit A1, 2026-12-19): they used to wait 1.5 seconds and be
    // dropped when another part opened first.
    await js("const a = document.querySelector('textarea.gull-words'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(a, a.value + ' Left at once ' + arguments[0] + '.'); a.dispatchEvent(new Event('input', { bubbles: true })); return true;", w);
    if (!wide) { await click('Parts'); await sleep(150); }
    await js("[...document.querySelectorAll('.gull-part')].find((x) => /Title page/.test(x.textContent)).click(); return true;");
    const quick = await wait(() => (fake.headTree().get(BOOK + '/Book Matter.md') || '').includes('Left at once ' + w + '.'), 'the quick save', 15000);
    ok(quick, at + ': words typed just before opening another part still save');
    if (!wide) { await click('Parts'); await sleep(300); }
    await js("[...document.querySelectorAll('.gull-part')].find((x) => x.textContent.includes('About the Author')).click(); return true;");
    await until("return !!document.querySelector('textarea.gull-words')", 'the page of matter again');
    // Back matter that sells the next book (2026-12-19): follow-me icons, a store link to the next book, and the page
    // moved to the note for every book.
    await click('Follow-me icons…');
    await until("return !!document.querySelector('.gull-follow select')", 'the follow-me rows');
    await js("const s = document.querySelector('.gull-follow select'); s.value = 'instagram'; s.dispatchEvent(new Event('change', { bubbles: true })); return true;");
    await until("return !!document.querySelector('.gull-follow-row input')", 'the Instagram row');
    await js("const i = document.querySelector('.gull-follow-row input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'testauthor'); i.dispatchEvent(new Event('input', { bubbles: true })); return true;");
    const fol = await wait(() => /::: follow\nInstagram: testauthor\n:::/.test(fake.headTree().get(BOOK + '/Book Matter.md') || ''), 'the follow save', 15000);
    ok(fol, at + ': a follow-me icon saves into the page as a follow block');
    if (!wide) { await click('Preview'); await sleep(300); }
    const icon = await until("const d = document.querySelector('.gull-side iframe').contentDocument; const a = d.querySelector('p.follow a[aria-label=Instagram]'); if (!a) return null; const f = [...d.fonts].filter((x) => x.family.replace(/\"/g, '') === 'Gull Follow'); f.forEach((x) => x.load()); const g = a.querySelector('span.fi'); return f.length && f.every((x) => x.status === 'loaded') ? { href: a.getAttribute('href'), shown: getComputedStyle(g).display, font: getComputedStyle(g).fontFamily, w: Math.round(g.getBoundingClientRect().width), name: getComputedStyle(a.querySelector('span.fn')).display } : null;", 'the icon in the preview', 15000).catch(() => null);
    ok(icon && icon.href === 'https://www.instagram.com/testauthor' && icon.shown === 'inline' && /Gull Follow/.test(icon.font) && icon.w > 8 && icon.name === 'none', at + ': the preview shows the Instagram icon in its font, linked', JSON.stringify(icon));
    if (!wide) { await click('Text'); await sleep(300); }
    await js("const a = document.querySelector('textarea.gull-words'); a.focus(); a.setSelectionRange(0, 0); const s = document.querySelector('select.gull-storelink'); s.value = 'Cinder Gate'; s.dispatchEvent(new Event('change', { bubbles: true })); return true;");
    const sl = await wait(() => /\[Get Cinder Gate here\]\(book:Cinder Gate\)/.test(fake.headTree().get(BOOK + '/Book Matter.md') || ''), 'the store link save', 15000);
    ok(sl, at + ': a store link to the next book saves into the page');
    if (!wide) { await click('Preview'); await sleep(300); }
    await until("const d = document.querySelector('.gull-side iframe').contentDocument; const a = [...d.querySelectorAll('a')].find((x) => x.textContent === 'Get Cinder Gate here'); return !!(a && a.getAttribute('href') === 'https://www.amazon.com/dp/B0CINDER')", 'the store link in the preview', 10000)
      .then(() => ok(true, at + ': the Kindle preview links it to the next book on Amazon')).catch(() => ok(false, at + ': the Kindle preview links it to the next book on Amazon'));
    if (!wide) { await click('Text'); await sleep(300); }
    await click('Every book, every series');
    const moved = await wait(() => /## Back: About the Author\n[\s\S]*Gull wrote this /.test(fake.headTree().get('Book Matter.md') || '') && !/## Back: About the Author/.test(fake.headTree().get(BOOK + '/Book Matter.md') || ''), 'the move', 15000);
    ok(moved && /type: book-matter/.test(fake.headTree().get('Book Matter.md') || ''), at + ': the page moves, words and icons, to the note for every book', moved ? '' : JSON.stringify((fake.headTree().get('Book Matter.md') || '').slice(0, 200)));
    const shadowSaid = await until("const s = [...document.querySelectorAll('.gull-matter [role=status]')].map((e) => e.textContent).join(' '); return /still wins in Ember Road books/.test(s) ? s : null", 'the move message', 5000).catch(() => null);
    ok(!!shadowSaid, at + ': and Gull says the series\' own page still wins in its books', JSON.stringify(shadowSaid));
    if (process.env.SHOTS) { const png = await wd('GET', '/session/' + sid + '/screenshot'); fs.writeFileSync('gull-backmatter-wk-' + w + '.png', Buffer.from(png, 'base64')); }
    if (!wide) { await click('Preview'); await sleep(300); await click('Text'); await sleep(200); }
    // Look: the Quest style's font and ornament in the preview, a heading picture, the book's own look saved.
    if (!wide) { await click('Preview'); await sleep(300); await click('Text'); await sleep(200); }
    await click('Look');
    await until("return !!document.querySelector('.gull-look .gull-style')", 'the Look panel');
    await js("[...document.querySelectorAll('.gull-style')].find((b) => b.textContent.includes('Quest')).click(); return true;");
    if (!wide) { await click('Preview'); await sleep(300); }
    const font = await until("const d = document.querySelector('.gull-side iframe').contentDocument; const h = d.querySelector('h1.chapter'); if (!h || !/Cinzel/.test(getComputedStyle(h).fontFamily)) return null; const f = [...d.fonts].filter((x) => /Cinzel|Gull Ornaments/.test(x.family)); f.forEach((x) => x.load()); return f.length && f.every((x) => x.status === 'loaded') ? { fonts: f.map((x) => x.family + ':' + x.status), orn: d.querySelectorAll('.orn').length, word: h.textContent.slice(0, 30), drop: !!d.querySelector('.dropcap') } : null;", 'the Quest look in the preview', 15000).catch(() => null);
    ok(font && /One/.test(font.word) && font.drop, at + ': Quest shows its carved font, word numbers and a drop cap', JSON.stringify(font));
    ok(font && font.orn > 0, at + ': and its fleuron between scenes');
    if (!wide) { await click('Text'); await sleep(300); }
    await js("[...document.querySelectorAll('.gull-look button')].find((b) => b.textContent.startsWith('Only ')).click(); return true;");
    await sleep(150);
    const put = await js("const i = [...document.querySelectorAll('.gull-look input[type=file]')][0]; if (typeof DataTransfer === 'undefined') return 'no DataTransfer'; const bin = atob(arguments[0]); const a = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k); const dt = new DataTransfer(); dt.items.add(new File([a], 'emblem.png', { type: 'image/png' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return 'ok';", PNG);
    if (put === 'ok') {
      const pic = await wait(() => /^BYTES:/.test(fake.headTree().get(BOOK + '/Look/Heading.png') || ''), 'the picture save', 15000);
      ok(pic, at + ': a heading picture saves at once into the book\'s Look folder');
      await until("const d = document.querySelector('.gull-side iframe').contentDocument; const i = d.querySelector('.hpic img'); return !!(i && i.src.startsWith('data:image/png'))", 'the picture in the preview', 10000).then(() => ok(true, at + ': and shows over the chapter heading')).catch(() => ok(false, at + ': and shows over the chapter heading'));
    } else console.log('     (no picture step: ' + put + ')');
    await click('Save the look');
    const lk = await wait(() => /style: quest/.test(fake.headTree().get(BOOK + '/Book Look.md') || ''), 'the look save', 15000);
    const lt = fake.headTree().get(BOOK + '/Book Look.md') || '';
    ok(lk && /use: own/.test(lt) && /heading_font: cinzel/.test(lt) && (put !== 'ok' || /heading_image: Heading\.png/.test(lt)), at + ': Save writes the book\'s own look', JSON.stringify(lt.slice(0, 400)));
    ok(/first_paragraph: dropcap/.test(fake.headTree().get('Series/Ember Road/Book Look.md') || '') && !/style:/.test(fake.headTree().get('Series/Ember Road/Book Look.md') || ''), at + ': the series\' look is untouched');
    // Layout (phase 3): chapter 1 made a prologue, a part started before it, a teaser added; each saves to the book's
    // Book Layout note and shows in the list and the preview.
    if (!wide) { await click('Text'); await sleep(200); }
    await click('Close');
    await js("location.hash = '#/book/' + encodeURIComponent(arguments[0]) + '/' + encodeURIComponent('ch:CH-001'); return true;", BOOK);
    await until("return !!document.querySelector('.gull-chapter-settings summary')", 'the chapter settings');
    await js("document.querySelector('.gull-chapter-settings').open = true; return true;");
    await js("[...document.querySelectorAll('.gull-settings button')].find((b) => b.textContent.trim() === 'Prologue').click(); return true;");
    const pro = await wait(() => /## Chapter CH-001\nkind: prologue/.test(fake.headTree().get(BOOK + '/Book Layout.md') || ''), 'the layout save', 15000);
    ok(pro, at + ': Prologue saves to the book\'s Book Layout note', JSON.stringify((fake.headTree().get(BOOK + '/Book Layout.md') || '').slice(0, 300)));
    if (!wide) { await click('Preview'); await sleep(300); }
    await until("const d = document.querySelector('.gull-side iframe').contentDocument; const n = d.querySelector('h1.chapter .num'); return !!(n && n.textContent === 'Prologue')", 'Prologue in the preview', 10000)
      .then(() => ok(true, at + ': the preview heads it Prologue')).catch(() => ok(false, at + ': the preview heads it Prologue'));
    if (!wide) { await click('Text'); await sleep(300); }
    await js("document.querySelector('.gull-chapter-settings').open = true; [...document.querySelectorAll('.gull-settings button')].find((b) => b.textContent.includes('Start a part here')).click(); return true;");
    await until("return !!document.querySelector('.gull-settings form.gull-add input')", 'the part form');
    await js("document.querySelector('.gull-settings form.gull-add button[type=submit]').click(); return true;");
    const pt = await wait(() => /## Part: Part One\nstarts: CH-001/.test(fake.headTree().get(BOOK + '/Book Layout.md') || ''), 'the part save', 15000);
    ok(pt && /kind: prologue/.test(fake.headTree().get(BOOK + '/Book Layout.md') || ''), at + ': a part starts at the chapter, the prologue kept');
    await until("return !!document.querySelector('.gull-part.kind-part')", 'the part in the list', 10000).then(() => ok(true, at + ': the part is listed before its chapter')).catch(() => ok(false, at + ': the part is listed before its chapter'));
    if (!wide) { await click('Parts'); await sleep(400); }
    await click('+ Teaser');
    const tz = await wait(() => /## Teaser: Cinder Gate\nchapters: 1/.test(fake.headTree().get(BOOK + '/Book Layout.md') || ''), 'the teaser save', 15000);
    ok(tz, at + ': + Teaser adds the next book\'s first chapter');
    if (!wide) { await js("document.querySelector('.gull-scrim') && document.querySelector('.gull-scrim').click(); return true;"); await sleep(300); }
    // Insert (phase 3b): the cursor at the end of the chapter's first paragraph, Letter puts a letter block under it with
    // its first line selected; typing over it saves to the scene and the preview shows the letter set in. A picture saves
    // into the book's Pictures folder and goes in the chapter.
    if (!wide) { await click('Text'); await sleep(300); }
    await until("return !!document.querySelector('.gull-insert button')", 'the Insert row');
    // A real click in the chapter's first paragraph, as a finger would: the letter goes in after that paragraph.
    await js("document.querySelector('.gull-scene .cm-line').scrollIntoView({ block: 'center' }); return true;");
    const line = await wd('POST', '/session/' + sid + '/element', { using: 'css selector', value: '.gull-scene .cm-content .cm-line' });
    await wd('POST', '/session/' + sid + '/element/' + Object.values(line)[0] + '/click', {});
    await sleep(300);
    await js("[...document.querySelectorAll('.gull-insert button')].find((b) => b.textContent.trim() === 'Letter').click(); return true;");
    await sleep(200);
    const picked = await js('return getSelection().toString()');
    ok(picked === 'Dear name,', at + ': Letter goes in with its first line selected', JSON.stringify(picked));
    await js("document.execCommand('insertText', false, 'Dear Wren " + w + ",'); return true;");
    const lt2 = await wait(() => new RegExp('beam\\.[^\\n]*\\n\\n::: letter\\nDear Wren ' + w + ',').test(fake.headTree().get(SCENE) || ''), 'the letter save', 15000);
    ok(lt2, at + ': the letter saves to the scene as ::: letter', lt2 ? '' : JSON.stringify(await js("return [...document.querySelectorAll('.gull-state, .gull-save, [role=status]')].map((e) => e.className + ':' + e.textContent).join(' | ').slice(0, 400)")));
    const faint = await js("const f = document.querySelector('.gull-scene .md-fence'), p = f && f.nextElementSibling; return f && p ? [getComputedStyle(f).color, getComputedStyle(p).color] : null");
    ok(faint && faint[0] !== faint[1], at + ': its ::: lines are faint in the text', JSON.stringify(faint));
    if (!wide) { await click('Preview'); await sleep(300); }
    await until("const d = document.querySelector('.gull-side iframe').contentDocument; const l = d.querySelector('div.letter'); return !!(l && l.textContent.includes('Dear Wren " + w + "') && getComputedStyle(l).fontStyle === 'italic' && parseFloat(getComputedStyle(l).marginLeft) > 10)", 'the letter in the preview', 10000)
      .then(() => ok(true, at + ': the preview sets the letter in, in italics')).catch(() => ok(false, at + ': the preview sets the letter in, in italics'));
    if (!wide) { await click('Text'); await sleep(300); }
    const put2 = await js("const i = document.querySelector('.gull-insert input[type=file]'); if (typeof DataTransfer === 'undefined') return 'no DataTransfer'; const bin = atob(arguments[0]); const a = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k); const dt = new DataTransfer(); dt.items.add(new File([a], 'River map.png', { type: 'image/png' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return 'ok';", PNG);
    if (put2 === 'ok') {
      const pic2 = await wait(() => /^BYTES:/.test(fake.headTree().get(BOOK + '/Pictures/River-map.png') || ''), 'the chapter picture save', 15000);
      ok(pic2, at + ': a chapter picture saves into the book\'s Pictures folder');
      const inScene = await wait(() => /:::\n\n!\[\]\(River-map\.png\)\n\n/.test(fake.headTree().get(SCENE) || ''), 'the picture line', 15000);
      ok(inScene, at + ': and its line goes in the scene, after the letter, not in it', inScene ? '' : JSON.stringify(bodyOf(fake.headTree().get(SCENE) || '').slice(0, 300)));
      if (!wide) { await click('Preview'); await sleep(300); }
      await until("const d = document.querySelector('.gull-side iframe').contentDocument; const i = d.querySelector('div.pic img'); return !!(i && i.src.startsWith('data:image/png'))", 'the chapter picture in the preview', 15000)
        .then(() => ok(true, at + ': and shows in the preview')).catch(async () => ok(false, at + ': and shows in the preview', JSON.stringify(await pv("const p = d.querySelector('div.pic'); return p ? p.outerHTML.slice(0, 160) : 'no div.pic; ' + d.body.textContent.slice(0, 120)"))));
      if (!wide) { await click('Text'); await sleep(300); }
      // Picture settings (2026-12-19): half width, written in the scene as a picture block, shown so in the preview.
      await until("return !!document.querySelector('details.gull-pictures')", 'the pictures list', 10000);
      await js("document.querySelector('details.gull-pictures').open = true; return true;");
      await until("return !!document.querySelector('.gull-picture-row select')", 'the picture settings');
      await js("const s = document.querySelector('.gull-picture-row select'); s.value = 'half'; s.dispatchEvent(new Event('change', { bubbles: true })); return true;");
      const half = await wait(() => /::: picture half\n!\[\]\(River-map\.png\)\n:::/.test(fake.headTree().get(SCENE) || ''), 'the picture size save', 15000);
      ok(half, at + ': Half saves the picture as a picture block in the scene', half ? '' : JSON.stringify(bodyOf(fake.headTree().get(SCENE) || '').slice(-200)));
      if (!wide) { await click('Preview'); await sleep(300); }
      await until("const d = document.querySelector('.gull-side iframe').contentDocument; const p = d.querySelector('div.pic.s-half img'); return !!(p && p.getBoundingClientRect().width > 0)", 'the half picture', 10000)
        .then(() => ok(true, at + ': and the preview shows it at half width')).catch(() => ok(false, at + ': and the preview shows it at half width'));
      if (!wide) { await click('Text'); await sleep(300); }
    } else console.log('  (skipped the picture: ' + put2 + ')');
    // Find and replace (2026-12-19): every Tobin in the chapters, replaced in one save.
    await click('Find');
    await until("return !!document.querySelector('.gull-find input')", 'the find panel');
    await js("const [f, r] = document.querySelectorAll('.gull-find input:not([type=checkbox])'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(f, 'Tobin'); f.dispatchEvent(new Event('input', { bubbles: true })); set.call(r, 'Toby'); r.dispatchEvent(new Event('input', { bubbles: true })); return true;");
    const found = await until("const n = document.querySelectorAll('.gull-hits li').length; return n || null", 'the hits', 5000).catch(() => 0);
    ok(found >= 2, at + ': Find lists every Tobin in the chapters', String(found));
    await js("[...document.querySelectorAll('.gull-find button.primary')][0].click(); return true;");
    const replaced = await wait(() => { const t = bodyOf(fake.headTree().get(SCENE) || ''); return /Toby/.test(t) && !/Tobin/.test(t) && /\[\[Tobin Quill\]\]/.test(fake.headTree().get(SCENE) || ''); }, 'the replace', 15000);
    ok(replaced, at + ': Replace all saves the scenes\' words with Toby for Tobin, their properties untouched', replaced ? '' : JSON.stringify([...fake.headTree().entries()].filter(([k]) => /Ash Bell\/Scenes\//.test(k)).map(([k, v]) => k.slice(-22) + ': ' + (bodyOf(v).match(/.{0,12}Tob\w*/g) || []).join(' | '))));
    const after = await until("const s = document.querySelector('.gull-find [role=status]'); return s && /Replaced/.test(s.textContent) ? s.textContent : null", 'the replace message', 5000).catch(() => null);
    ok(!!after, at + ': and says how many', JSON.stringify(after));
    if (process.env.SHOTS) { const png = await wd('GET', '/session/' + sid + '/screenshot'); fs.writeFileSync('gull-find-wk-' + w + '.png', Buffer.from(png, 'base64')); }
    await click('Close');
    // Stores (phase 4): the Title page saves the book's Apple Books link to Book.md; Check offers each store's file.
    await js("location.hash = '#/book/' + encodeURIComponent(arguments[0]) + '/title'; return true;", BOOK);
    await until("return [...document.querySelectorAll('.gull-field span')].some((s) => s.textContent === 'Apple Books link')", 'the store links');
    await js("const f = [...document.querySelectorAll('.gull-field')].find((l) => l.querySelector('span').textContent === 'Apple Books link'); const i = f.querySelector('input'); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'https://books.apple.com/us/book/id" + w + "'); i.dispatchEvent(new Event('input', { bubbles: true })); i.blur(); return true;");
    const ap = await wait(() => new RegExp('apple_url: "?https://books\\.apple\\.com/us/book/id' + w).test(fake.headTree().get(BOOK + '/Book.md') || ''), 'the Apple link save', 15000);
    ok(ap, at + ': the Apple Books link saves to the book\'s Book.md', ap ? '' : JSON.stringify((fake.headTree().get(BOOK + '/Book.md') || '').slice(0, 300)));
    await js("[...document.querySelectorAll('.gull-actions > button')].find((b) => /^(Check|Ready)/.test(b.textContent.trim())).click(); return true;");
    await until("return !!document.querySelector('.gull-stores')", 'the store buttons');
    await js("[...document.querySelectorAll('.gull-stores button')].find((b) => b.textContent === 'Apple Books').click(); return true;");
    const shopped = await until("const on = document.querySelector('.gull-stores button.on'); const mk = [...document.querySelectorAll('.gull-check button.primary')][0]; return on && mk && on.textContent === 'Apple Books' && mk.textContent === 'Make the Apple Books file' ? [on.getBoundingClientRect().height, mk.textContent] : null", 'Apple Books chosen', 5000).catch(() => null);
    ok(shopped && shopped[0] >= 44, at + ': Check offers the Apple Books file, buttons a finger can press', JSON.stringify(shopped));
    await js("[...document.querySelectorAll('.gull-stores button')].find((b) => b.textContent === 'Kindle').click(); return true;");
    await js("[...document.querySelectorAll('.gull-check button')].find((b) => b.textContent.trim() === 'Close').click(); return true;");
    await sleep(200);
    const g2 = await js('return [document.documentElement.scrollWidth, innerWidth]');
    ok(g2[0] <= g2[1], at + ': no sideways scroll with Look open', JSON.stringify(g2));
    if (process.env.SHOTS) { const png = await wd('GET', '/session/' + sid + '/screenshot'); fs.writeFileSync('gull-look-wk-' + w + '.png', Buffer.from(png, 'base64')); }
    // Box sets (2026-12-19): made from the list of books, each book a volume with its own title page.
    await js("location.hash = '#/'; return true;");
    await until("return [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === '+ Box set')", 'the box set button');
    await click('+ Box set');
    const named = await until("const i = [...document.querySelectorAll('.gull-boxset .gull-field input')][0]; return i && i.value", 'the box set name', 5000).catch(() => null);
    ok(named === 'Willow Lane Books 1-2', at + ': a new box set takes both books and a name from them', JSON.stringify(named));
    await click('Make the box set');
    const made = await wait(() => /box_set: "Cinder Gate \| Ash Gate"/.test(fake.headTree().get(BOX) || ''), 'the box set save', 15000);
    ok(made && /bonus: true/.test(fake.headTree().get(BOX) || ''), at + ': the box set saves as a Book.md of its own', made ? '' : JSON.stringify([...fake.headTree().keys()].filter((k) => /Box/.test(k))));
    const vols = await until("const r = [...document.querySelectorAll('.gull-part.kind-volume')]; return r.length === 2 && [...document.querySelectorAll('.gull-parts h2')].some((h) => h.textContent === 'Books') ? r.map((b) => b.textContent) : null", 'the volumes', 15000).catch(() => null);
    ok(!!vols && /Cinder Gate/.test(vols[0]) && /Ash Gate/.test(vols[1]), at + ': it opens with its two books under Books', JSON.stringify(vols));
    if (!wide) { await click('Parts'); await sleep(300); }
    await js("document.querySelectorAll('.gull-part.kind-volume')[1].click(); return true;");
    await until("return !!document.querySelector('.gull-volume')", 'the volume panel');
    if (!wide) { await click('Preview'); await sleep(300); }
    const vt = await until("const d = document.querySelector('.gull-side iframe').contentDocument; const h = d.querySelector('h1.volume'); return h ? h.textContent : null", 'the volume title page', 10000).catch(() => null);
    ok(vt === 'Book Two Ash Gate', at + ': the preview shows the second book\'s own title page', JSON.stringify(vt));
    if (!wide) { await click('Text'); await sleep(300); }
    await click('Move up');
    const up = await wait(() => /box_set: Ash Gate \| Cinder Gate/.test(fake.headTree().get(BOX) || ''), 'the move', 15000);
    ok(up, at + ': Move up puts it first in the box set', up ? '' : JSON.stringify(fake.headTree().get(BOX)));
    const g3 = await js('return [document.documentElement.scrollWidth, innerWidth]');
    ok(g3[0] <= g3[1], at + ': no sideways scroll in the box set', JSON.stringify(g3));
    if (process.env.SHOTS) { const png = await wd('GET', '/session/' + sid + '/screenshot'); fs.writeFileSync('gull-boxset-wk-' + w + '.png', Buffer.from(png, 'base64')); }
    const errs = await js('return window.__errs');
    ok(!errs.length, at + ': no errors on the page', JSON.stringify(errs));
    if (process.env.SHOTS) { const png = await wd('GET', '/session/' + sid + '/screenshot'); fs.writeFileSync('gull-wk-' + w + '.png', Buffer.from(png, 'base64')); }
  }
  console.log(fail ? 'FAILED ' + fail : 'all good');
  await done(fail ? 1 : 0);
} catch (e) { console.log('ERROR ' + e.message); await done(1); }
