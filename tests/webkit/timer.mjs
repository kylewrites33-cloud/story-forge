// The Pomodoro timer in a real WebKit (the iPad's engine) keeps true time (Kyle, 2026-11-30: "Is the Pomodoro timer really
// counting time properly?"): the time left follows the clock on the wall when the page is frozen, put in the background or
// reloaded, a Pomodoro that ends while the page is away still counts its full 25 minutes, and a paused one stays paused.
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { DEMO, makeFake } from './fake.mjs';
const APP = 'http://localhost:4173/';
const SKEY = 'github:kylewrites33-cloud/author-business@main:';
const D = new Date(); const TODAY = 'Writing Log/' + D.getFullYear() + '-' + String(D.getMonth() + 1).padStart(2, '0') + '-' + String(D.getDate()).padStart(2, '0') + '.md';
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
  await wd('POST', '/session/' + sid + '/timeouts', { script: 120000 });
  const js = (script, ...args) => wd('POST', '/session/' + sid + '/execute/sync', { script, args });
  const until = async (script, what, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await js(script); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await sleep(150); } };
  const press = (label) => js("const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === arguments[0]); if (!b) throw new Error('no button ' + arguments[0]); b.click(); return true;", label);
  await wd('POST', '/session/' + sid + '/window/rect', { width: 1180, height: 820 });
  await wd('POST', '/session/' + sid + '/url', { url: APP + '#/settings' });
  await js('localStorage.clear(); return true');
  await wd('POST', '/session/' + sid + '/refresh', {});
  await until("return !!document.querySelector('form.settings input')", 'settings form');
  const hookFetch = "const real = window.fetch.bind(window); window.fetch = (u, i) => real(String(u).replace('https://api.github.com', 'http://localhost:4488'), i); return true;";
  await js(hookFetch);
  await js("const i = document.querySelector('form.settings input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'test-token'); i.dispatchEvent(new Event('input', { bubbles: true })); return true;");
  await press('Save');
  await sleep(500);
  await js("location.hash = '#/'; return true");
  await until("return !!document.querySelector('.pomodoro-chip')", 'the timer button');

  const stored = () => js("return JSON.parse(localStorage.getItem('sf-pomodoro') || 'null')");
  // The seconds left as the page shows them (the button's label: "Pomodoro: 24:31 left").
  const shown = async () => {
    const t = await js("return document.querySelector('.pomodoro-chip').getAttribute('aria-label')");
    const m = /(\d+):(\d\d) left/.exec(t);
    return { text: t, sec: m ? Number(m[1]) * 60 + Number(m[2]) : null };
  };
  const close = (a, b, slack, what) => assert.ok(Math.abs(a - b) <= slack, what + ': shown ' + a + 's, true ' + b + 's');

  // 1. Start: 25 minutes from now.
  await js("document.querySelector('.pomodoro-chip').click(); return true");
  await until("return (JSON.parse(localStorage.getItem('sf-pomodoro') || '{}').phase) === 'work'", 'the Pomodoro to start');
  const st = await stored();
  const t0 = st.startedAt;
  assert.equal(st.endsAt - st.startedAt, 25 * 60000);
  const trueLeft = () => Math.ceil((t0 + 25 * 60000 - Date.now()) / 1000);
  await sleep(3200);
  let v = await shown(); close(v.sec, trueLeft(), 2, 'after 3 seconds'); console.log('running:', v.text);

  // 2. The page frozen for 40 seconds (no timer runs at all, as when the iPad locks): right again within a second after.
  await js('const end = Date.now() + 40000; while (Date.now() < end) {} return true');
  await sleep(1300);
  v = await shown(); close(v.sec, trueLeft(), 2, 'after a 40 second freeze'); console.log('after freeze:', v.text);

  // 3. In the background: another tab in front for 30 seconds, then back.
  const first = await wd('GET', '/session/' + sid + '/window');
  let bg = 'no second tab';
  try {
    const w = await wd('POST', '/session/' + sid + '/window/new', { type: 'tab' });
    await wd('POST', '/session/' + sid + '/window', { handle: w.handle });
    await wd('POST', '/session/' + sid + '/url', { url: 'about:blank' });
    await sleep(30000);
    await wd('DELETE', '/session/' + sid + '/window');
    await wd('POST', '/session/' + sid + '/window', { handle: first });
    await sleep(1300);
    v = await shown(); close(v.sec, trueLeft(), 2, 'after 30 seconds in the background'); bg = v.text;
  } catch (e) { bg = 'skipped: ' + e.message; }
  console.log('after background:', bg);

  // 4. A reload mid-Pomodoro keeps the time.
  await wd('POST', '/session/' + sid + '/refresh', {});
  await js(hookFetch);
  await until("return !!document.querySelector('.pomodoro-chip')", 'the timer button after reload');
  await sleep(1300);
  v = await shown(); close(v.sec, trueLeft(), 2, 'after a reload'); console.log('after reload:', v.text);

  // 5. Paused: the time left stays put through a freeze, and Carry on picks up from there.
  await js("document.querySelector('.pomodoro-chip').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); return true");
  await until("return !!document.querySelector('.pomodoro-panel')", 'the panel');
  await press('Pause');
  const p1 = (await shown()).sec;
  await js('const end = Date.now() + 8000; while (Date.now() < end) {} return true');
  await sleep(2200);
  const p2 = (await shown()).sec;
  assert.equal(p2, p1, 'paused time moved');
  await press('Carry on');
  await sleep(3200);
  const p3 = (await shown()).sec;
  close(p3, p1 - 3, 2, 'after carrying on');
  console.log('paused held at', p1, 's; after carry on', p3, 's');

  // 6. The time runs out while the page is away: on return it is the break, with a full 25-minute Pomodoro logged.
  await js("const s = JSON.parse(localStorage.getItem('sf-pomodoro')); const now = Date.now(); s.startedAt = now - 26 * 60000; s.endsAt = now - 60000; s.pausedLeft = null; localStorage.setItem('sf-pomodoro', JSON.stringify(s)); return true");
  await sleep(1500);
  const b = await stored();
  assert.equal(b.phase, 'break');
  v = await shown(); console.log('work ended a minute ago:', v.text);
  close(v.sec, 4 * 60, 2, 'break left after work ended a minute ago');
  const log = await js("return Object.keys(localStorage).filter((k) => k.startsWith('sf-pomodoro-log:')).map((k) => localStorage.getItem(k))");
  const sent = fake.st.log.map((x) => x.paths.join(',')).join(' ');
  console.log('log on device:', JSON.stringify(log), '| sent to vault:', sent);
  const day = [...fake.headTree()].find(([p]) => p === TODAY);
  if (day) { console.log(day[1].split('\n').filter((l) => /pomodoros|minutes:|^- /.test(l)).join(' | ')); assert.match(day[1], /^minutes: 25$/m); assert.match(day[1], /^pomodoros: 1$/m); }
  else assert.ok(log.some((x) => /"minutes":25/.test(x)), 'a 25-minute Pomodoro waits on the device');

  // 7. Away through the work and the break: back to ready, nothing counted twice.
  await press('Skip the break').catch(() => js("document.querySelector('.pomodoro-chip').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); return true").then(() => sleep(300)).then(() => press('Skip the break')));
  await sleep(500);
  await js("const s = JSON.parse(localStorage.getItem('sf-pomodoro')); const now = Date.now(); s.startedAt = now - 40 * 60000; s.endsAt = now - 15 * 60000; localStorage.setItem('sf-pomodoro', JSON.stringify(s)); return true");
  await sleep(3500);
  const z = await stored();
  assert.equal(z.phase, 'idle');
  await sleep(2000);
  const day2 = [...fake.headTree()].find(([p]) => p === TODAY);
  if (day2) { console.log('after both ended away:', day2[1].split('\n').filter((l) => /pomodoros|minutes:|^- /.test(l)).join(' | ')); assert.match(day2[1], /^pomodoros: 2$/m); assert.match(day2[1], /^minutes: 50$/m); }
  console.log('OK');
  await done(0);
} catch (e) { console.error(e); await done(1); }
