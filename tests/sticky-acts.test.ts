// Acts on the sticky-notes board (Kyle, 2026-12-26), and that both views have every sticky.
import assert from 'node:assert/strict';
import test from 'node:test';
import { boardSections, addActs, chapterActs, setAct } from '../src/lib/sticky-acts.ts';
import { boardText, isAct, parseBoard, removeColumn, renameColumn, renumberBoard, shiftColumn, withChapters, type BoardChapter } from '../src/lib/stickies.ts';

const ch = (...nums: number[]): BoardChapter[] => nums.map((n, i) => ({ key: 'CH-00' + n, num: i + 1, label: 'Chapter ' + (i + 1) }));
const THREE = ch(1, 2, 3);
// Kyle's own board on the day he asked.
const BODY = `
## Chapter 1 · chapter: CH-001
- Boy wakes up

## Chapter 2 · chapter: CH-002
- Sees a girl

## Chapter 3 · chapter: CH-003
- Sees angels

## Act 1

## Act 2

## Act 3
`;
const board = (chapters = THREE, body = BODY) => withChapters(parseBoard(body), chapters);

test('a board whose acts name no chapters has them all in the first act, and its file is not touched', () => {
  const b = board();
  assert.deepEqual(boardSections(b, THREE), [{ col: 3, act: 0, rows: [0, 1, 2] }, { col: 4, act: 1, rows: [] }, { col: 5, act: 2, rows: [] }]);
  assert.equal(boardText(b), BODY);
});

test('the sections hold every column of the board once, so both views show every sticky', () => {
  const b = board(THREE, BODY + '\n## Ideas\n- Loose\n\n## Chapter 9: Gone · chapter: CH-009\n- Kept\n');
  const all = boardSections(b, THREE).flatMap((s) => (s.col == null ? s.rows : [s.col, ...s.rows])).sort((x, y) => x - y);
  assert.deepEqual(all, b.columns.map((_, i) => i));
  const plain = board(THREE, '\n## Ideas\n- Loose\n');
  assert.deepEqual(boardSections(plain, THREE), [{ col: null, act: null, rows: [0, 1, 2] }, { col: 3, act: null, rows: [] }]);
});

test('a chapter put in a later act takes the ones after it; the file keeps it', () => {
  const b = setAct(board(), THREE, 2, 1);
  assert.deepEqual(chapterActs(b, THREE), [0, 1, 1]);
  const text = boardText(b);
  assert.match(text, /## Act 1 · chapters: CH-001\n/);
  assert.match(text, /## Act 2 · chapters: CH-002 CH-003\n/);
  assert.match(text, /## Act 3\n$/);
  assert.deepEqual(chapterActs(board(THREE, text), THREE), [0, 1, 1]);
  assert.deepEqual(chapterActs(setAct(b, THREE, 2, 0), THREE), [0, 0, 1]);
});

test('chapters added, moved and deleted keep the acts in the book\'s order', () => {
  const text = boardText(setAct(board(), THREE, 3, 1));
  const now = (...nums: number[]) => { const c = ch(...nums); return chapterActs(board(c, text), c); };
  assert.deepEqual(now(1, 2, 3, 4), [0, 0, 1, 1]);
  assert.deepEqual(now(1, 4, 2, 3), [0, 0, 0, 1]);
  assert.deepEqual(now(4, 1, 2, 3), [0, 0, 0, 1]);
  assert.deepEqual(now(1, 3), [0, 1]);
  assert.deepEqual(now(3, 1, 2), [0, 0, 0]);
});

test('a book whose scenes have acts starts from them, until the board says otherwise', () => {
  const planned = THREE.map((c, i) => ({ ...c, act: i === 0 ? '1' : 'Act 3' }));
  assert.deepEqual(chapterActs(board(planned), planned), [0, 2, 2]);
  assert.deepEqual(chapterActs(setAct(board(planned), planned, 2, 1), planned), [0, 1, 2]);
});

test('an act keeps its chapters under another name, and two acts can change places', () => {
  const b = setAct(board(), THREE, 3, 1);
  const named = renameColumn(renameColumn(b, 4, 'The city'), 5, 'Home');
  const text = boardText(named);
  assert.match(text, /## The city · chapters: CH-003\n/);
  assert.match(text, /## Home · chapters: none\n/);
  const again = board(THREE, text);
  assert.ok(again.columns.slice(3).every(isAct));
  assert.deepEqual(chapterActs(again, THREE), [0, 0, 1]);
  const swapped = shiftColumn(again, 4, -1);
  assert.deepEqual(swapped.columns.slice(3).map((c) => c.name), ['The city', 'Act 1', 'Home']);
  assert.deepEqual(chapterActs(swapped, THREE), [0, 0, 1]);
  assert.deepEqual(chapterActs(removeColumn(again, 3), THREE), [0, 0, 0]);
});

test('acts are added after the last act, before the ideas', () => {
  const b = addActs(board(THREE, '\n## Ideas\n- Loose\n'));
  assert.deepEqual(b.columns.slice(3).map((c) => c.name), ['Act 1', 'Act 2', 'Act 3', 'Ideas']);
  assert.deepEqual(addActs(b).columns.slice(3).map((c) => c.name), ['Act 1', 'Act 2', 'Act 3', 'Act 4', 'Ideas']);
  assert.deepEqual(addActs(parseBoard('')).columns.map((c) => c.name), ['Act 1', 'Act 2', 'Act 3']);
});

test('chapters an act lists by number follow a renumbering, and take their IDs when they come', () => {
  const text = '\n## Act 1 · chapters: 1 2\n\n## Act 2 · chapters: 3\n';
  assert.match(renumberBoard(text, (n) => (n === 2 ? null : n > 2 ? n - 1 : n)) as string, /Act 1 · chapters: 1\n[^]*Act 2 · chapters: 2\n/);
  assert.match(boardText(board(THREE, text)), /Act 1 · chapters: CH-001 CH-002\n[^]*Act 2 · chapters: CH-003\n/);
});
