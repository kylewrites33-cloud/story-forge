import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addColumn, addLane, addSticky, beatLane, boardText, cell, cellSpot, editLane, editSticky, firstLane, looseColumn, moveSticky, nextBeatLane, parseBoard, removeColumn,
  removeLane, removeSticky, shiftColumn, startBoard, stickyCount, stickyHead, stickyPath, withChapters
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

const CHAPTERS = [{ key: 'CH-001', num: 1, label: 'Chapter 1: Frost' }, { key: 'CH-004', num: 2, label: 'Chapter 2: Thaw' }];

test('the chart has a row for every chapter of the book, and an empty one is never written down', () => {
  const b = withChapters(parseBoard(BODY), CHAPTERS);
  assert.deepEqual(b.columns.map((c) => [c.name, c.live]), [['Chapter 1: Frost', 1], ['Chapter 2: Thaw', 2], ['Act 1', undefined], ['Act 2', undefined]]);
  assert.equal(boardText(b), BODY);
});

test('a sticky on a chapter stays with it when the chapter is moved or renamed', () => {
  const b = moveSticky(withChapters(parseBoard(BODY), CHAPTERS), { col: 2, i: 1 }, { col: 1, i: 0 }, 'Main plot');
  const text = boardText(b);
  assert.match(text, /## Chapter 2: Thaw · chapter: CH-004\n- Rue's first visit · lane: Main plot · by: Story Specialist/);
  const moved = withChapters(parseBoard(text), [{ key: 'CH-004', num: 1, label: 'Chapter 1: Melt' }, { key: 'CH-001', num: 2, label: 'Chapter 2: Frost' }]);
  assert.equal(moved.columns[0].name, 'Chapter 1: Melt');
  assert.equal(moved.columns[0].notes.length, 1);
  assert.equal(moved.columns[1].notes.length, 0);
});

test('a chapter the book no longer has keeps its stickies, with the loose ones', () => {
  const text = '## Chapter 9: Gone · chapter: CH-009\n- Keep me\n';
  const b = withChapters(parseBoard(text), CHAPTERS);
  assert.equal(b.columns[2].live, undefined);
  assert.equal(b.columns[2].notes[0].text, 'Keep me');
  assert.match(boardText(b), /## Chapter 9: Gone · chapter: CH-009\n- Keep me/);
});

test('a column headed "Chapter 2: ..." from before is that chapter; "Chapter 20" is not', () => {
  const b = withChapters(parseBoard('## Chapter 2: Old name\n- A\n\n## Chapter 20\n- B\n'), CHAPTERS);
  assert.equal(b.columns[1].notes[0].text, 'A');
  assert.equal(b.columns.length, 3);
  assert.equal(b.columns[2].notes[0].text, 'B');
});

test('chapter rows are not moved or taken off, and nothing loose is moved in among them', () => {
  const b = withChapters(parseBoard(BODY), CHAPTERS);
  assert.equal(shiftColumn(b, 2, -1), b);
  assert.equal(shiftColumn(b, 0, 1), b);
  assert.equal(removeColumn(b, 0), b);
  // An idea with no chapter never lands in an act.
  const made = looseColumn(b);
  assert.equal(made.board.columns[made.col].name, 'Ideas');
  assert.equal(looseColumn(made.board).col, made.col);
  const none = looseColumn(withChapters(parseBoard(''), CHAPTERS));
  assert.equal(none.board.columns[none.col].name, 'Ideas');
});

test('a beat takes its own subplot, else its chapter\'s first in the board\'s order', () => {
  const b = parseBoard('Lanes: Main plot = yellow · Romance = pink · Mystery = blue\n\n## One\n- a · lane: Romance\n\n## Two\n- b · lane: Romance\n- c · lane: Main plot\n\n## Three\n');
  const [one, two, three] = b.columns;
  assert.equal(beatLane(b, one, undefined), 'Romance');
  assert.equal(beatLane(b, two, undefined), 'Main plot');
  assert.equal(beatLane(b, three, undefined), '');
  assert.equal(beatLane(b, one, 'Mystery'), 'Mystery');
  assert.equal(beatLane(b, one, 'Taken off'), 'Romance', 'a subplot the board no longer has is not used');
  assert.equal(nextBeatLane(b, two, 'Main plot'), 'Romance');
  assert.equal(nextBeatLane(b, two, 'Romance'), 'Main plot', 'one press goes round the chapter\'s own subplots');
  assert.equal(nextBeatLane(b, one, 'Romance'), 'Mystery', 'a chapter with one goes round them all');
  assert.equal(beatLane(firstLane(b, 'Romance'), two, undefined), 'Romance');
});

test('a sticky\'s notes stay behind it, whatever he writes in them', () => {
  const notes = 'She already knows.\n\n- not a sticky\n## not a heading\n  indented\nLanes: no · lane: X\n> quoted';
  const b = editSticky(parseBoard(BODY), { col: 0, i: 0 }, { notes: '\n' + notes + '\n\n' });
  assert.equal(b.columns[0].notes[0].notes, notes);
  const text = boardText(b);
  assert.deepEqual(parseBoard(text), b);
  assert.equal(boardText(parseBoard(text)), text);
  assert.equal(stickyCount(parseBoard(text)), stickyCount(parseBoard(BODY)));
  const moved = moveSticky(b, { col: 0, i: 0 }, { col: 1, i: 0 });
  assert.equal(moved.columns[1].notes[0].notes, notes, 'they go with it when it moves');
  assert.equal(boardText(editSticky(b, { col: 0, i: 0 }, { notes: ' \n' })), BODY, 'and leave no trace when cleared');
});

test('notes on a team sticky do not make it his; a new sticky can have notes from the start', () => {
  const at = { col: 0, i: 0 };
  const b = addSticky(startBoard(['One']), 0, 'An idea', '', 'Writer', 'why');
  assert.deepEqual(b.columns[0].notes[0], { text: 'An idea', lane: '', by: 'Writer', notes: 'why' });
  assert.equal(editSticky(b, at, { text: 'An idea', notes: 'more' }).columns[0].notes[0].by, 'Writer');
});
