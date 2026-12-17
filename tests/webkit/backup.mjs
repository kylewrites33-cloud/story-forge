// Export to Word's backup copy in a real WebKit (the iPad's engine), Kyle 2026-12-17: on the iPad the download worked
// but the backup copy said "Cannot reach GitHub" while the app showed Synced. Here the pretend GitHub cuts off the Word
// file's upload once or twice (fetch then says there is no connection), as the download's sheet can do in the home-
// screen app; the backup must still save. The old code showed Kyle's message here.
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { DEMO, makeFake } from './fake.mjs';
const APP = 'http://localhost:4173/';
const BOOK = 'Series/Ember Road/Books/1 Ash Bell';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let fake = makeFake(DEMO);
let drops = 0;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  if (req.method === 'POST' && req.url.endsWith('/git/blobs') && drops > 0) { drops--; req.resume(); req.on('end', () => { res.writeHead(502); res.end('cut off'); }); return; }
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
  const until = async (script, what, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await js(script); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await sleep(150); } };
  const press = (label) => js("const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === arguments[0]); if (!b) throw new Error('no button ' + arguments[0]); b.click(); return true;", label);
  for (const [w, h, drop] of [[1180, 820, 2], [820, 1180, 0], [1366, 1024, 1]]) {
    await wd('POST', '/session/' + sid + '/window/rect', { width: w, height: h });
    await wd('POST', '/session/' + sid + '/url', { url: APP + '#/settings' });
    await js('localStorage.clear(); return true');
    await wd('POST', '/session/' + sid + '/refresh', {});
    await until("return !!document.querySelector('form.settings input')", 'settings form');
    await js("const real = window.fetch.bind(window); window.fetch = (u, i) => real(String(u).replace('https://api.github.com', 'http://localhost:4488'), i); return true;");
    fake = makeFake(DEMO);
    await js("const i = document.querySelector('form.settings input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'test-token'); i.dispatchEvent(new Event('input', { bubbles: true })); return true;");
    await press('Save');
    await sleep(300);
    await js("location.hash = arguments[0]; return true", '#/board/details/' + encodeURIComponent(BOOK));
    await until("return [...document.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Export to Word')", 'Export to Word');
    drops = drop;
    await press('Export to Word');
    const said = await until("const t = document.querySelector('.details-export') && document.querySelector('.details-export').textContent; return t && (t.includes('Backup saved') || t.includes('did not save')) ? t : ''", 'the backup line');
    assert.match(said, /Backup saved in the vault/, 'at ' + w + 'x' + h + ': ' + said);
    assert.equal(drops, 0);
    const kept = [...fake.headTree().keys()].filter((p) => p.startsWith('Book Backups/') && p.endsWith('.docx'));
    assert.equal(kept.length, 1, 'one Word copy in Book Backups');
    console.log('ok ' + w + 'x' + h + ': ' + drop + ' dropped, then saved as ' + kept[0]);
  }
  await done(0);
} catch (e) { console.error(e); await done(1); }
