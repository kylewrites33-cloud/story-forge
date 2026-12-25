// The sticky-notes board on the phone (2026-12-25): the one step both ends put a sticky choice in with
// (src/lib/phone-stickies.ts), and the whole way from the phone's note to the board in the vault.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newNoteText, readChoices, type PhoneChoice } from '../src/lib/phone-choices.ts';
import { LOOSE, placeOf, readStickyWords, replayBoard, stickiesAt, stickyStep, stickyWords } from '../src/lib/phone-stickies.ts';
import { parseSchema } from '../src/lib/schema.ts';
import { boardText, parseBoard, withChapters } from '../src/lib/stickies.ts';
import { sync } from '../src/lib/sync.ts';
import { sendChoices } from '../src/pocket/send.ts';
import { foldSaved } from '../src/vault/apply.ts';
import { applyPhoneNotes } from '../src/vault/phone.ts';
import { DEMO, demoKinds, demoSchemaText, FsSource, MemSource } from './helpers.ts';

demoKinds();
const BOOK = 'Series/Ember Road/Books/1 Ash Bell';
const CHAPTERS = [{ key: 'CH-001', num: 1, label: 'Chapter 1: Frost' }, { key: 'CH-002', num: 2, label: 'Chapter 2: Thaw' }];
const BODY = '\nLanes: Main plot = yellow · Romance = pink\n\n## Chapter 1: Frost · chapter: CH-001\n- The bell is cracked · lane: Main plot\n  > Before the frost.\n- They argue · lane: Romance · by: Writer\n\n## Ideas\n- Tobin knew\n';
const board = (body = BODY) => withChapters(parseBoard(body), CHAPTERS);
const pick = (kind: 'sticky-add' | 'sticky-change', from: string, was: string, now: string, place = from): PhoneChoice =>
  ({ n: 1, kind, version: 0, card: '', ...placeOf(from), scene: '', words: '', was, now, place, made: '2026-12-25T21:00:00.000Z', result: '' });
const BELL = 'The bell is cracked · lane: Main plot\nBefore the frost.';

test('a sticky reads back from a choice as it was written, notes and all', () => {
  const s = { text: 'An idea', lane: 'Romance', notes: 'One.\n\n## Two\n- three' };
  assert.equal(stickyWords(s), 'An idea · lane: Romance\nOne.\n\n## Two\n- three');
  assert.deepEqual(readStickyWords(stickyWords(s)), { ...s, by: '' });
  assert.equal(readStickyWords(''), null);
  const choices = [pick('sticky-add', LOOSE, '', stickyWords(s)), { ...pick('sticky-change', 'CH-001', BELL, stickyWords(s), 'CH-002'), n: 2 }];
  assert.deepEqual(readChoices(newNoteText('x', '2026-12-25', choices).split('---\n')[2]), choices);
});

test('a sticky is added to a chapter, or to the loose ones, and only once', () => {
  const c = pick('sticky-add', 'CH-002', '', 'New · lane: Romance\nwhy');
  const r = stickyStep(board(), c);
  assert.equal(r.result, 'applied');
  assert.deepEqual(stickiesAt(r.board, 'CH-002'), [{ text: 'New', lane: 'Romance', by: '', notes: 'why' }]);
  assert.equal(stickyStep(r.board, c).result, 'applied (it was already so)');
  assert.deepEqual(stickiesAt(stickyStep(board(), pick('sticky-add', LOOSE, '', 'Loose')).board, LOOSE).map((s) => s.text), ['Tobin knew', 'Loose']);
  const empty = stickyStep(board(''), pick('sticky-add', LOOSE, '', 'First'));
  assert.equal(boardText(empty.board), '\n## Ideas\n- First\n');
});

test('a sticky changed on the phone changes only what he changed, and moves with its notes', () => {
  const r = stickyStep(board(), pick('sticky-change', 'CH-001', BELL, 'The bell is cracked · lane: Romance\nBefore the frost.\nWho heard?', 'CH-002'));
  assert.equal(r.result, 'applied');
  assert.deepEqual(stickiesAt(r.board, 'CH-002'), [{ text: 'The bell is cracked', lane: 'Romance', by: '', notes: 'Before the frost.\nWho heard?' }]);
  assert.equal(stickiesAt(r.board, 'CH-001').length, 1);
  const team = stickyStep(board(), pick('sticky-change', 'CH-001', 'They argue · lane: Romance', 'They argue · lane: Romance\nabout the rope'));
  assert.equal(stickiesAt(team.board, 'CH-001')[1].by, 'Writer', 'notes on a team sticky leave its name');
});

test('what he typed on the phone is kept when the sticky changed on the iPad too', () => {
  const c = pick('sticky-change', 'CH-001', BELL, 'The bell is cracked · lane: Main plot\nAfter the frost.');
  const both = stickyStep(board(BODY.replace('Before the frost.', 'During the frost.')), c);
  assert.match(both.result, /^applied, both kept/);
  assert.equal(stickiesAt(both.board, 'CH-001')[0].notes, 'During the frost.\n\nFrom your phone:\nAfter the frost.');
  assert.equal(stickyStep(both.board, c).result, 'applied (it was already so)', 'put in twice changes nothing');
  const renamed = stickyStep(board(BODY.replace('The bell is cracked', 'The bell is broken')), c);
  assert.match(renamed.result, /^applied, both kept/);
  assert.deepEqual(stickiesAt(renamed.board, 'CH-001').map((s) => s.text), ['The bell is broken', 'They argue', 'The bell is cracked']);
  const onlyMoved = stickyStep(board(BODY.replace('The bell is cracked', 'Gone')), pick('sticky-change', 'CH-001', BELL, BELL, 'CH-002'));
  assert.match(onlyMoved.result, /^skipped\. The sticky “The bell is cracked” is not on the board/);
});

test('a chapter or a subplot that is gone does not lose the sticky', () => {
  const r = stickyStep(board(), pick('sticky-add', 'CH-009', '', 'Late · lane: Heist'));
  assert.match(r.result, /^applied\. Its chapter is not in the book any more/);
  assert.deepEqual(stickiesAt(r.board, LOOSE)[1], { text: 'Late', lane: '', by: '' });
});

test('from the phone to the board in the vault: a new board, the same as the phone showed, and nothing else changed', async () => {
  const disk = new FsSource(DEMO);
  const src = new MemSource();
  for (const f of (await disk.tree()).files) if (f.path.endsWith('.md') || f.path.endsWith('.json')) src.files.set(f.path, await disk.read(f.path));
  const before = new Map(src.files);
  const choices = [
    pick('sticky-add', LOOSE, '', 'A second bell\nunder the ford'),
    pick('sticky-change', LOOSE, 'A second bell\nunder the ford', 'A second bell\nunder the ford', 'CH-001')
  ];
  await sendChoices(src, BOOK, 'Ash Bell', '', choices, new Date('2026-12-25T21:00:00Z'));
  let index = (await sync(src, null)).index;
  const schema = parseSchema(demoSchemaText());
  const report = await applyPhoneNotes({
    source: src, sourceKey: 'mem', schema, book: index.books.find((b) => b.folder === BOOK)!, index: () => index, waiting: () => [],
    send: async () => {}, fold: async (saved) => { index = foldSaved(index, saved); }
  });
  assert.deepEqual(report!.results.map((r) => [r.what, r.result]), [['Add a sticky, “A second bell”', 'applied'], ['Change a sticky, “A second bell”', 'applied']]);
  const text = src.files.get(BOOK + '/Sticky Notes.md')!;
  assert.match(text, /^---\ntype: sticky-board\ntitle: Sticky Notes\n---\n[\s\S]*## Chapter 1[^\n]* · chapter: CH-001\n- A second bell\n  > under the ford\n/);
  const others = [...src.files.keys()].filter((p) => before.get(p) !== src.files.get(p) && !p.includes('/Phone/'));
  assert.deepEqual(others, [BOOK + '/Sticky Notes.md']);
  assert.deepEqual(stickiesAt(replayBoard('', [{ key: 'CH-001', num: 1, label: 'Chapter 1' }], choices), 'CH-001'), [{ text: 'A second bell', lane: '', by: '', notes: 'under the ford' }]);
});
