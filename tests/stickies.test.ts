import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addColumn, addLane, addSticky, boardText, cell, cellSpot, editLane, editSticky, moveSticky, parseBoard, removeColumn,
  removeLane, removeSticky, shiftColumn, startBoard, stickyHead, stickyPath
} from '../src/lib/stickies.ts';

const BOOK = 'Series/Ember Road/Books/1 Ash Bell';
const BODY = [
  '',
  'Lanes: Main plot = yellow · Romance = pink',
  '',
  '## Act 1',
  '- Basil turns the quest down · lane: Main plot',
  '- Rue\'s first visit · lane: Romance · by: Story Specialist',
  '',
  '## Act 2',
  '- A loose idea · with a dot in it',
  ''
].join('\n');

test('the board lives beside Book.md as Sticky Notes', () => {
  assert.equal(stickyPath(BOOK), BOOK + '/Sticky Notes.md');
  assert.match(stickyHead(), /type: sticky-board/);
});

test('a board is read from its body and written back the same', () => {
  const b = parseBoard(BODY);
  assert.deepEqual(b.lanes, [{ name: 'Main plot', colour: 'yellow' }, { name: 'Romance', colour: 'pink' }]);
  assert.equal(b.columns.length, 2);
  assert.deepEqual(b.columns[0].notes[1], { text: 'Rue\'s first visit', lane: 'Romance', by: 'Story Specialist' });
  assert.deepEqual(b.columns[1].notes[0], { text: 'A loose idea · with a dot in it', lane: '', by: '' });
  assert.equal(boardText(b), BODY);
  assert.deepEqual(parseBoard(boardText(b)), b);
});

test('a lane a sticky names but the Lanes line lacks is added with a colour', () => {
  const b = parseBoard('## One\n- Hi · lane: Mystery\n');
  assert.deepEqual(b.lanes, [{ name: 'Mystery', colour: 'pink' }], 'yellow is kept for stickies with no lane');
});

test('stickies are added, changed, moved and deleted', () => {
  let b = parseBoard(BODY);
  b = addSticky(b, 1, '  The   dragon\nreturns ', 'Main plot');
  assert.deepEqual(b.columns[1].notes[1], { text: 'The dragon returns', lane: 'Main plot', by: '' });
  b = editSticky(b, { col: 0, i: 1 }, { text: 'Rue visits at dawn' });
  assert.equal(b.columns[0].notes[1].by, '', 'Kyle\'s change makes the sticky his');
  b = moveSticky(b, { col: 0, i: 0 }, { col: 1, i: 0 });
  assert.equal(b.columns[1].notes[0].text, 'Basil turns the quest down');
  assert.equal(b.columns[0].notes.length, 1);
  b = moveSticky(b, { col: 1, i: 0 }, { col: 1, i: 3 });
  assert.equal(b.columns[1].notes[2].text, 'Basil turns the quest down', 'moved down within its column, to the end');
  b = moveSticky(b, { col: 1, i: 2 }, { col: 0, i: 0 }, 'Romance');
  assert.deepEqual(b.columns[0].notes[0], { text: 'Basil turns the quest down', lane: 'Romance', by: '' });
  b = removeSticky(b, { col: 0, i: 0 });
  assert.equal(b.columns[0].notes.length, 1);
});

test('columns: only an empty one can be taken off', () => {
  let b = startBoard(['Act 1', 'Act 2', 'Act 3']);
  b = addSticky(b, 0, 'An idea');
  assert.equal(removeColumn(b, 0).columns.length, 3);
  assert.equal(removeColumn(b, 2).columns.length, 2);
  b = addColumn(b, 'Act 1.5', 0);
  assert.deepEqual(b.columns.map((c) => c.name), ['Act 1', 'Act 1.5', 'Act 2', 'Act 3']);
  b = shiftColumn(b, 0, 1);
  assert.deepEqual(b.columns.map((c) => c.name), ['Act 1.5', 'Act 1', 'Act 2', 'Act 3']);
  assert.equal(b.columns[1].notes[0].text, 'An idea');
});

test('lanes: renamed with their stickies, taken off leaving them laneless', () => {
  let b = parseBoard(BODY);
  b = addLane(b, 'Mystery');
  assert.equal(b.lanes[2].colour, 'blue', 'a new lane takes a colour not in use');
  assert.equal(addLane(b, 'Heist').lanes[3].colour, 'green');
  assert.equal(addLane(b, 'Mystery').lanes.length, 3);
  b = editLane(b, 'Romance', { name: 'Love', colour: 'green' });
  assert.deepEqual(b.columns[0].notes[1].lane, 'Love');
  assert.equal(b.lanes[1].colour, 'green');
  b = removeLane(b, 'Love');
  assert.equal(b.columns[0].notes[1].lane, '');
  assert.equal(b.lanes.length, 2);
});

test('the grid: a square holds one column\'s stickies in one lane', () => {
  const b = parseBoard(BODY);
  assert.deepEqual(cell(b, 0, 'Romance').map((x) => x.at), [{ col: 0, i: 1 }]);
  assert.deepEqual(cell(b, 1, ''), [{ note: b.columns[1].notes[0], at: { col: 1, i: 0 } }]);
  assert.deepEqual(cellSpot(b, 0, 'Main plot', null), { col: 0, i: 1 });
  assert.deepEqual(cellSpot(b, 1, 'Romance', null), { col: 1, i: 1 });
  assert.deepEqual(cellSpot(b, 0, 'Romance', 1), { col: 0, i: 1 });
});
