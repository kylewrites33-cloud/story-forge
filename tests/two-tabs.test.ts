// Sparrow and Gull open together, or two Sparrow tabs (2026-12-26): each tab takes in what the other did to the one
// waiting list instead of writing its own older list over it; and a link only replaces a saved key when asked.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alone, loadOutbox, mergeSeen, rawOutbox, saveOutbox } from '../src/vault/outbox.ts';
import { textAction } from '../src/vault/ops.ts';
import { DEFAULTS, replacesKey } from '../src/lib/settings.ts';

function memory(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, clear: () => m.clear(), key: () => null, length: 0 } as Storage;
}
const act = (path: string, at: string) => textAction([{ path, change: { what: 'workflow-note', note: path, day: '2026-12-26' } }], [], new Date(at));

test('a change another tab left waiting is kept when this tab adds its own', () => {
  const s = memory();
  const mineA = act('a.md', '2026-12-26T10:00:00Z');
  saveOutbox('v', [mineA], s);
  const seen = [mineA.id];
  // Gull, in another tab, adds a change that waits.
  const gulls = act('g.md', '2026-12-26T10:01:00Z');
  saveOutbox('v', loadOutbox('v', s).concat(gulls), s);
  assert.notEqual(rawOutbox('v', s), JSON.stringify([mineA]));
  const merged = mergeSeen([mineA], seen, loadOutbox('v', s));
  assert.deepEqual(merged.map((a) => a.id), [mineA.id, gulls.id]);
});

test('what another tab already sent is not brought back, and what the device never took is not dropped', () => {
  const a = act('a.md', '2026-12-26T10:00:00Z');
  const b = act('b.md', '2026-12-26T10:01:00Z');
  const c = act('c.md', '2026-12-26T10:02:00Z');
  // a and b were on the device; the other tab sent a. c is this tab's, made while the device would not store it.
  assert.deepEqual(mergeSeen([a, b, c], [a.id, b.id], [b]).map((x) => x.id), [b.id, c.id]);
  assert.deepEqual(mergeSeen([a], [a.id], []), []);
});

test('alone runs the send, also where the browser cannot take turns, and passes a failure on', async () => {
  assert.equal(await alone('v', async () => 7), 7);
  await assert.rejects(alone('v', async () => { throw new Error('no'); }), /no/);
});

test('a link replaces a saved key only after asking', () => {
  const saved = { ...DEFAULTS, token: 'mine' };
  assert.equal(replacesKey({ ...DEFAULTS }, { ...DEFAULTS, token: 'new' }), false, 'a device with no key just takes it');
  assert.equal(replacesKey(saved, { ...DEFAULTS, token: 'mine' }), false, 'the same key again');
  assert.equal(replacesKey(saved, { ...DEFAULTS, token: 'other' }), true);
  assert.equal(replacesKey(saved, { ...DEFAULTS, token: 'mine', owner: 'someone-else' }), true, 'another vault');
});
