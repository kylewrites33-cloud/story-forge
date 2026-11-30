// A long { } note (Kyle dictates them; one in Quest Declined 3's chapter 3 is 655 letters) stays a note in a real
// WebKit (2026-11-30): marked as a note on the page, and still marked when typing takes it past 400 letters.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { DEMO, makeFake } from './fake.mjs';
import { SCENE, chapter } from './trial-text.mjs';
const APP = process.env.APP || 'http://localhost:4173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LONG = '{' + 'Basil should be enjoying himself on this adventure too, living more slowly. '.repeat(9).trim() + '}';
const SHORT = '{' + 'x'.repeat(396) + '}';
const patch = (files) => { const t = files.get(SCENE); files.set(SCENE, t.slice(0, t.indexOf('\n---\n', 4) + 5) + '\n' + LONG + '\n\nHe walked on. ' + SHORT + '\n\n' + chapter()); };
const fake = makeFake(DEMO, patch);
const server = http.createServer((req, res) => { let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => { const r = fake.handle(req.method, 'http://x' + req.url, body); res.writeHead(r.status, { ...r.headers, 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); res.end(r.body); }); }).listen(4488);
const xvfb = spawn('Xvfb', [':99', '-screen', '0', '1600x1200x24'], { stdio: 'ignore' });
await sleep(800);
const driver = spawn('WebKitWebDriver', ['--port=4477'], { env: { ...process.env, DISPLAY: ':99' }, stdio: 'ignore' });
await sleep(1200);
const wd = async (method, p, body) => { const r = await fetch('http://127.0.0.1:4477' + p, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json(); if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message); return j.value; };
let sid = '', fail = 0;
const ok = (c, what, more = '') => { if (!c) fail++; console.log((c ? 'ok   ' : 'FAIL ') + what + (more ? ' ' + more : '')); };
try {
  sid = (await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } })).sessionId;
  const js = (script, ...args) => wd('POST', '/session/' + sid + '/execute/sync', { script, args });
  const until = async (script, what, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await js(script); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await sleep(150); } };
  const keys = (text) => wd('POST', '/session/' + sid + '/actions', { actions: [{ type: 'key', id: 'kb', actions: [...text].flatMap((ch) => [{ type: 'keyDown', value: ch }, { type: 'keyUp', value: ch }]) }] });
  for (const [w, h] of [[1180, 820], [1366, 1024], [1600, 1000]]) {
    const at = w + 'x' + h;
    await wd('POST', '/session/' + sid + '/window/rect', { width: w, height: h });
    await wd('POST', '/session/' + sid + '/url', { url: APP + '#/settings' });
    await js('localStorage.clear(); return true');
    await wd('POST', '/session/' + sid + '/refresh', {});
    await until("return !!document.querySelector('form.settings input')", 'settings form');
    await js("const real = window.fetch.bind(window); window.fetch = (u, i) => real(String(u).replace('https://api.github.com', 'http://localhost:4488'), i); return true;");
    await js("const i = document.querySelector('form.settings input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'test-token'); i.dispatchEvent(new Event('input', { bubbles: true })); return true;");
    await js("const b = [...document.querySelectorAll('form.settings button')].find((x) => x.textContent.trim() === 'Save'); b.click(); return true");
    await sleep(1500);
    await js("location.hash = '#/write/' + encodeURIComponent(arguments[0]); return true", SCENE);
    await until("return document.querySelectorAll('.writer-page .cm-line').length > 8", 'the writing page', 30000);
    await sleep(700);
    const asks = () => js("return [...document.querySelectorAll('.writer-page .cm-content .md-ask')].map((x) => x.textContent.length)");
    const a = await asks();
    ok(a.includes(LONG.length), at + ': a ' + LONG.length + '-letter note is marked as a note', JSON.stringify(a));
    ok(a.includes(SHORT.length), at + ': a 398-letter note is marked as a note', JSON.stringify(a));
    // Type into the 398-letter note, past 400: it stays a note.
    await js("const el = [...document.querySelectorAll('.writer-page .cm-content .md-ask')].find((x) => x.textContent.length === arguments[0]); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const n = w.nextNode(); document.querySelector('.writer-page .cm-content').focus(); const r = document.createRange(); r.setStart(n, 5); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true", SHORT.length);
    await sleep(300);
    await keys(' and more words');
    await sleep(500);
    const b = await asks();
    ok(b.includes(SHORT.length + 15), at + ': typing takes it to ' + (SHORT.length + 15) + ' letters and it is still a note', JSON.stringify(b));
  }
} catch (e) { fail++; console.log('FAIL', e.message); }
try { if (sid) await wd('DELETE', '/session/' + sid); } catch {}
driver.kill(); xvfb.kill(); server.close();
console.log(fail ? 'FAILED ' + fail : 'ALL OK');
process.exit(fail ? 1 : 0);
