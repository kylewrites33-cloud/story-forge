import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadSoundTries, noteSoundTry, soundLine } from '../src/lib/timer-sound.ts';

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k) : null),
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); }
};

const AT = new Date('2026-12-07T19:11:00').getTime();

test('each time the bird is due is written down, a later touch updating its own line', () => {
  store.clear();
  noteSoundTry({ at: AT, moment: 'work', how: 'blocked', late: 0, shown: true, active: false, why: 'NotAllowedError' });
  noteSoundTry({ at: AT, moment: 'work', how: 'touch', late: 0, shown: true, active: false, why: 'NotAllowedError' });
  const list = loadSoundTries();
  assert.equal(list.length, 1);
  assert.equal(list[0].how, 'touch');
  for (let i = 1; i <= 20; i++) noteSoundTry({ at: AT + i * 60000, moment: 'break', how: 'played', late: 0, shown: true, active: true });
  assert.equal(loadSoundTries().length, 12);
});

test('the sentences say what happened and why, in plain words', () => {
  const now = AT + 60000;
  assert.equal(soundLine({ at: AT, moment: 'work', how: 'played', late: 0, shown: true, active: true }, now), '7:11 PM, end of writing: the bird played.');
  const blocked = soundLine({ at: AT, moment: 'work', how: 'blocked', late: 0, shown: true, active: false, why: 'NotAllowedError' }, now);
  assert.match(blocked, /refused the sound \(NotAllowedError\)\. Sparrow was not the side in use/);
  assert.match(soundLine({ at: AT, moment: 'break', how: 'second', late: 40, shown: true, active: true }, now), /end of break: .*second player.*40 seconds late/);
  assert.match(soundLine({ at: AT, moment: 'work', how: 'asleep', late: 1500, shown: true, active: true }, now), /asleep .* 25 minutes later/);
  assert.match(soundLine({ at: AT, moment: 'work', how: 'played', late: 0, shown: true, active: true }, AT + 2 * 86400000), /^Mon, Dec 7, 7:11 PM/);
});
