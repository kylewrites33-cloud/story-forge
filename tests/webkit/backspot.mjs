// Gull's preview turns to a back page's own section when that page shares the last chapter's page (Kyle, 2026-12-21:
// "when I tap here, it does not take me to the section"). Read the Next Book under the last chapter, a long last
// chapter so it sits a few screens in; pressing it in the parts list shows its screen, and the chapter again its first.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { DEMO, makeFake } from './fake.mjs';
const APP = process.env.APP || 'http://localhost:4173/';
const BOOK = 'Series/Ember Road/Books/1 Ash Bell';
const LAST = BOOK + '/Scenes/S-008 The Last Ring.md';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const para = 'The ice on the ford groaned under the cart, and Mara counted the planks again because counting was the only thing she could do with her hands. ';
const patch = (m) => {
  m.set(LAST, m.get(LAST).replace(/\n*$/, '') + '\n\n' + Array.from({ length: 40 }, () => para.repeat(3)).join('\n\n') + '\n');
  m.set('Series/Ember Road/Book Look.md', '---\ntype: book-look\ntitle: "Book look"\nnext_book: all\nthe_end: italic\n---\n');
  m.set('Book Matter.md', '---\ntype: book-matter\ntitle: "Book matter"\n---\n## Back: Read the Next Book\nRead it.\n\n## Back: About the Author\nA writer.\n');
};
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
let fake = makeFake(DEMO, patch);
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
  const reroute = "const real = window.fetch.bind(window); window.fetch = (u, i) => real(String(u).replace('https://api.github.com', 'http://localhost:4488'), i); return true;";
  const pv = (script) => js("const d = document.querySelector('.gull-side iframe').contentDocument; " + script);
  const pick = (label) => js("const b = [...document.querySelectorAll('.gull-parts button, .gull-parts a')].find((x) => x.textContent.trim().startsWith(arguments[0])); if (!b) throw new Error('no ' + arguments[0]); b.click(); return true;", label);
  const pageText = () => js("const t = [...document.querySelectorAll('.gull-side span')].map((e) => e.textContent).find((x) => /^Page \\d+ of \\d+$/.test(x)); return t || '';");
  // Is the section on the screen the preview shows?
  const onScreen = (title) => pv("const e = [...d.querySelectorAll('.endnext > section')].find((x) => (x.querySelector('h2') || {}).textContent === " + JSON.stringify(title) + "); if (!e) return 'none'; const r = e.getBoundingClientRect(); return r.left >= -1 && r.left < d.defaultView.innerWidth;");
  for (const [w, h] of (process.env.ONE ? [[1366, 1024]] : [[1366, 1024], [1180, 820], [1440, 900]])) {
    const at = w + 'x' + h;
    console.log('== ' + at);
    fake = makeFake(DEMO, patch);
    await wd('POST', '/session/' + sid + '/window/rect', { width: w, height: h });
    await wd('POST', '/session/' + sid + '/url', { url: APP + '#/settings' });
    await js('localStorage.clear(); return true');
    await wd('POST', '/session/' + sid + '/refresh', {});
    await until("return !!document.querySelector('form.settings input')", 'settings form');
    await js(reroute);
    await js("const i = document.querySelector('form.settings input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'test-token'); i.dispatchEvent(new Event('input', { bubbles: true })); return true;");
    await js("[...document.querySelectorAll('form.settings button')].find((b) => b.textContent.trim() === 'Save').click(); return true;");
    await sleep(800);
    await wd('POST', '/session/' + sid + '/url', { url: APP + 'gull/#/book/' + encodeURIComponent(BOOK) + '/' + encodeURIComponent('ch:CH-001') });
    await js(reroute);
    await js("window.dispatchEvent(new Event('online')); return true;");
    await until("return document.querySelectorAll('.gull-scene .cm-content').length > 0", 'the chapter text', 30000);
    await until("const f = document.querySelector('.gull-side iframe'); return !!(f && f.contentDocument && f.contentDocument.querySelector('section'))", 'the preview page');
    await pick('Read the Next Book');
    await sleep(1200);
    const p1 = await pageText();
    const n = Number((/of (\d+)/.exec(p1) || [])[1] || 0);
    ok(n > 2, at + ': the last chapter runs to several screens', p1);
    ok(await onScreen('Read the Next Book') === true, at + ': Read the Next Book shows on screen', p1);
    ok(!/^Page 1 of/.test(p1), at + ': not left on the chapter\'s first screen', p1);
    await pick('About the Author');
    await sleep(1200);
    ok(await onScreen('About the Author') === true, at + ': About the Author shows', await pageText());
    await pick('4.');
    await sleep(1200);
    const p3 = await pageText();
    ok(/^Page 1 of/.test(p3), at + ': the chapter itself opens on its first screen', p3);
    const sw = await js('return [document.documentElement.scrollWidth, innerWidth]');
    ok(sw[0] <= sw[1], at + ': no sideways scroll');
  }
  await done(fail ? 1 : 0);
} catch (e) { console.log('ERROR', e.message); await done(1); }
