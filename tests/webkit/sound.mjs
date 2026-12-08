// The Pomodoro's bird in a real WebKit (the iPad's engine) (Kyle, 2026-12-07: "the ending tone for the pomdoro didnt
// play"): when the time runs out the bird plays and the try is written down; when the plain player is refused the second
// player sounds it; when both are refused the bird waits for the next press; and Settings, Timer sound says what happened.
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { DEMO, makeFake } from './fake.mjs';
const APP = 'http://localhost:4173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const fake = makeFake(DEMO);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => { const r = fake.handle(req.method, 'http://x' + req.url, body); res.writeHead(r.status, { ...r.headers, ...cors }); res.end(r.body); });
}).listen(4488);

const xvfb = spawn('Xvfb', [':99', '-screen', '0', '1600x1200x24'], { stdio: 'ignore' });
await sleep(800);
const driver = spawn('WebKitWebDriver', ['--port=4477'], { env: { ...process.env, DISPLAY: ':99' }, stdio: 'ignore' });
await sleep(1200);
const wd = async (method, path, body) => {
  const r = await fetch('http://127.0.0.1:4477' + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message);
  return j.value;
};
let sid = '';
const done = async (code) => { try { if (sid) await wd('DELETE', '/session/' + sid); } catch {} driver.kill(); xvfb.kill(); server.close(); process.exit(code); };
try {
  const s = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } });
  sid = s.sessionId;
  const js = (script, ...args) => wd('POST', '/session/' + sid + '/execute/sync', { script, args });
  const until = async (script, what, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await js(script); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await sleep(150); } };
  // A real press, through the driver, so the page counts it as one.
  const realClick = async (css) => {
    const el = await wd('POST', '/session/' + sid + '/element', { using: 'css selector', value: css });
    await wd('POST', '/session/' + sid + '/element/' + Object.values(el)[0] + '/click', {});
  };
  const tries = () => js("return JSON.parse(localStorage.getItem('sparrow.timer-sound-log') || '[]')");
  const endIn = (ms) => js("const now = Date.now(); localStorage.setItem('sf-pomodoro', JSON.stringify({ phase: 'work', endsAt: now + arguments[0], pausedLeft: null, startedAt: now - 60000, workMin: 25, breakMin: 5, base: {}, latest: {}, added: 0, ids: {}, justDone: null })); window.dispatchEvent(new Event('sf-pomodoro')); return true;", ms);

  for (const [w, h] of [[1180, 820], [1366, 1024]]) {
    await wd('POST', '/session/' + sid + '/window/rect', { width: w, height: h });
    await wd('POST', '/session/' + sid + '/url', { url: APP + '#/settings' });
    await js('localStorage.clear(); return true');
    await wd('POST', '/session/' + sid + '/refresh', {});
    await until("return !!document.querySelector('form.settings input')", 'settings form');
    await js("const real = window.fetch.bind(window); window.fetch = (u, i) => real(String(u).replace('https://api.github.com', 'http://localhost:4488'), i); return true;");
    await js("const i = document.querySelector('form.settings input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'test-token'); i.dispatchEvent(new Event('input', { bubbles: true })); return true;");
    await js("[...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Save').click(); return true;");
    await until("return !!document.querySelector('.pomodoro')", 'the timer', 30000);
    await until("return /What the timer did lately/.test(document.body.innerText)", 'the timer sound list in Settings', 30000);
    assert.match(await js('return document.body.innerText'), /Nothing yet\. After your next Pomodoro ends/);

    // 1. A press, then the time runs out: the bird plays and is written down.
    await realClick('h1, h2');
    await endIn(2500);
    await sleep(5000);
    let t = await tries();
    assert.equal(t.length, 1, 'one try written down: ' + JSON.stringify(t));
    console.log('plain player:', JSON.stringify(t[0]));
    assert.equal(t[0].moment, 'work');
    assert.ok(t[0].how === 'played' || t[0].how === 'second', 'the bird sounded: ' + t[0].how);
    assert.ok(t[0].late <= 2, 'on time: ' + t[0].late);

    // 2. The plain player refused (as the iPad may do): the second player sounds it.
    await js("HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException('refused', 'NotAllowedError')); }; return true;");
    await realClick('h1, h2');
    await js("localStorage.setItem('sf-pomodoro', JSON.stringify({ phase: 'idle', endsAt: null, pausedLeft: null, startedAt: null, workMin: 25, breakMin: 5, base: {}, latest: {}, added: 0, ids: {}, justDone: null })); window.dispatchEvent(new Event('sf-pomodoro')); return true;");
    await sleep(300);
    await endIn(2000);
    await sleep(4500);
    t = await tries();
    console.log('plain refused:', JSON.stringify(t[t.length - 1]));
    assert.equal(t.length, 2);
    assert.equal(t[1].why, 'NotAllowedError');
    const secondWorks = t[1].how === 'second';

    // 3. Both refused: written down as blocked, then played at the next press.
    await js("AudioContext.prototype.resume = function () { return Promise.reject(new Error('no')); }; Object.defineProperty(AudioContext.prototype, 'state', { get() { return 'interrupted'; }, configurable: true }); return true;");
    await js("localStorage.setItem('sf-pomodoro', JSON.stringify({ phase: 'idle', endsAt: null, pausedLeft: null, startedAt: null, workMin: 25, breakMin: 5, base: {}, latest: {}, added: 0, ids: {}, justDone: null })); window.dispatchEvent(new Event('sf-pomodoro')); return true;");
    await sleep(300);
    await endIn(1500);
    await sleep(4000);
    t = await tries();
    console.log('both refused:', JSON.stringify(t[t.length - 1]));
    assert.equal(t[2].how, 'blocked');
    // The press: the page lets players play again (as the iPad does on a press).
    await js("delete AudioContext.prototype.state; HTMLMediaElement.prototype.play = Object.getPrototypeOf(HTMLMediaElement.prototype).play || HTMLMediaElement.prototype.play; return true;");
    await js("const f = document.createElement('iframe'); document.body.appendChild(f); HTMLMediaElement.prototype.play = f.contentWindow.HTMLMediaElement.prototype.play; AudioContext.prototype.resume = f.contentWindow.AudioContext.prototype.resume; f.remove(); return true;");
    await realClick('h1, h2');
    await sleep(2500);
    t = await tries();
    console.log('after the press:', JSON.stringify(t[t.length - 1]));
    assert.equal(t.length, 3);
    assert.equal(t[2].how, 'touch', 'played at the next press');

    // 4. The timer's track: pressing Start starts a playing track with both birds in it, so nothing has to start at the
    // end. Every new sound is refused from just after the press (as the iPad does for the side not in use), and both
    // birds still play, from the track.
    // (A paused Pomodoro with three seconds left, carried on with a real press: a running one keeps its length.)
    const pausedAt = (ms) => js("const now = Date.now(); localStorage.setItem('sf-pomodoro', JSON.stringify({ phase: 'work', endsAt: null, pausedLeft: arguments[0], startedAt: now - 60000, workMin: 25, breakMin: 5, base: {}, latest: {}, added: 0, ids: {}, justDone: null })); window.dispatchEvent(new Event('sf-pomodoro')); return true;", ms);
    await pausedAt(3000);
    await sleep(300);
    const before = (await tries()).length;
    await realClick('.pomodoro-chip');
    await until("return !!document.querySelector('.pomodoro-panel button.primary')", 'Carry on');
    await realClick('.pomodoro-panel button.primary');
    await sleep(400);
    assert.ok(await js("return JSON.parse(localStorage.getItem('sf-pomodoro')).endsAt > Date.now()"), 'the press carried on the Pomodoro');
    await js("const keep = HTMLMediaElement.prototype.play; window.__keepPlay = keep; HTMLMediaElement.prototype.play = function () { return Promise.reject(new DOMException('refused', 'NotAllowedError')); }; Object.defineProperty(AudioContext.prototype, 'state', { get() { return 'interrupted'; }, configurable: true }); AudioContext.prototype.resume = function () { return Promise.reject(new Error('no')); }; return true;");
    await sleep(5000);
    t = await tries();
    const fromTrack = t.slice(before);
    console.log('track:', JSON.stringify(fromTrack));
    assert.deepEqual(fromTrack.map((x) => x.moment + ':' + x.how), ['work:track'], 'the bird played from the track');
    assert.equal(await js("return JSON.parse(localStorage.getItem('sf-pomodoro')).phase"), 'break');
    // Pause ends the track: with every new sound still refused, a Pomodoro paused and carried on by a press that is
    // refused too would have nothing; here Stop in the break ends it and nothing more plays.
    await js("HTMLMediaElement.prototype.play = window.__keepPlay; delete AudioContext.prototype.state; return true;");
    await realClick('.pomodoro-chip');
    await until("return [...document.querySelectorAll('.pomodoro-panel button')].some((x) => x.textContent.trim() === 'Stop')", 'the panel');
    await js("[...document.querySelectorAll('.pomodoro-panel button')].find((x) => x.textContent.trim() === 'Stop').click(); return true;");
    await sleep(500);
    assert.equal(await js("return JSON.parse(localStorage.getItem('sf-pomodoro')).phase"), 'idle');
    // Paused: the track stops with it, and carrying on makes a new one from the time left.
    await pausedAt(7000);
    if (await js("return !!document.querySelector('.pomodoro-panel')")) await realClick('.pomodoro-chip');
    await sleep(300);
    await realClick('.pomodoro-chip');
    await until("return !!document.querySelector('.pomodoro-panel button.primary')", 'Carry on');
    await realClick('.pomodoro-panel button.primary');
    await sleep(1000);
    await realClick('.pomodoro-chip');
    await until("return [...document.querySelectorAll('.pomodoro-panel button')].some((x) => x.textContent.trim() === 'Pause')", 'Pause');
    await js("[...document.querySelectorAll('.pomodoro-panel button')].find((x) => x.textContent.trim() === 'Pause').click(); return true;");
    await sleep(7500);
    const n = (await tries()).length;
    assert.equal(n, t.length, 'a paused timer plays nothing');
    await realClick('.pomodoro-panel button.primary');
    await sleep(8000);
    t = await tries();
    console.log('carried on:', JSON.stringify(t[t.length - 1]));
    assert.equal(t.length, n + 1);
    assert.equal(t[t.length - 1].how, 'track', 'carried on: the new track played it');
    await realClick('.pomodoro-chip');
    await until("return [...document.querySelectorAll('.pomodoro-panel button')].some((x) => x.textContent.trim() === 'Stop')", 'the panel');
    await js("[...document.querySelectorAll('.pomodoro-panel button')].find((x) => x.textContent.trim() === 'Stop').click(); return true;");

    // Settings says it in sentences.
    await js("location.hash = '#/'; return true"); await sleep(400);
    await js("location.hash = '#/settings'; return true");
    await until("return /end of writing: the bird played from the timer's track/.test(document.body.innerText)", 'the track sentence', 15000);
    await until("return /end of writing: the sound was refused \\(NotAllowedError\\) and played at your next touch/.test(document.body.innerText)", 'the sentence in Settings', 15000);
    assert.equal(await js('return document.documentElement.scrollWidth > window.innerWidth + 1'), false, 'no sideways scroll');
    console.log('ok webkit', w + 'x' + h, 'second player works here:', secondWorks);
  }
  await done(0);
} catch (e) { console.error(e); await done(1); }
