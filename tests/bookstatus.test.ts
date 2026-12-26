import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookStatus, continueBooks } from '../src/lib/bookstatus.ts';
import { sixStages } from '../src/lib/bookstages.ts';
import type { BookEntry, FileEntry, NoteRecord, VaultIndex } from '../src/lib/types.ts';

const scene = (path: string, chapter: number, body = 'Words.', status = 'drafted'): NoteRecord =>
  ({ path, sha: 'x', type: 'scene', data: { type: 'scene', chapter, status, words: 1000 }, body, error: null });
const bookNote = (path: string, data: Record<string, unknown>): NoteRecord => ({ path, sha: 'x', type: 'book', data: { type: 'book', ...data }, body: '', error: null });

function setup(folder: string, stage: string, chapters: number, extra: Partial<BookEntry> = {}, data: Record<string, unknown> = {}) {
  const scenes = Array.from({ length: chapters }, (_, i) => scene(folder + '/Scenes/S-00' + (i + 1) + ' C' + (i + 1) + '.md', i + 1));
  const book = { path: folder + '/Book.md', folder, seriesFolder: 'Series/Q', seriesName: 'Q', title: folder, number: 1, stage, scenes: scenes.map((s) => s.path), ...extra } as BookEntry;
  const notes: Record<string, NoteRecord> = { [book.path]: bookNote(book.path, { stage, ...data }) };
  scenes.forEach((s) => { notes[s.path] = s; });
  return { book, notes, scenes };
}

test('a published book is done, with nothing to continue', () => {
  const { book, notes } = setup('B1', 'done', 3);
  const index = { books: [book], notes } as unknown as VaultIndex;
  const st = bookStatus(index, book, [{ path: book.scenes[0], at: '2026-11-05T10:00:00Z' }]);
  assert.equal(st.phase, 'published');
  assert.equal(st.stage, 'Published');
  assert.equal(st.active, false);
});

test('the rewrite pass counts chapters through and opens the last chapter Kyle was in, or the next one', () => {
  const { book, notes } = setup('B2', 'draft', 4, {}, { rewrite_done: [1, 2] });
  book.drafts = [{ number: 1, note: null, files: [{ path: 'B2/Drafts/Draft 1/x.md', sha: 'a' } as FileEntry] }];
  book.rewrite = book.scenes.map((p) => ({ path: 'B2/Drafts/Rewrite/' + p.slice(p.lastIndexOf('/') + 1), sha: 'r' } as FileEntry));
  const index = { books: [book], notes } as unknown as VaultIndex;
  const inThree = bookStatus(index, book, [{ path: book.scenes[2], at: '2026-11-05T10:00:00Z' }]);
  assert.equal(inThree.phase, 'rewrite');
  assert.equal(inThree.stage, 'Draft 2: the rewrite');
  assert.equal(inThree.percent, 50);
  assert.equal(inThree.detail, '2 of 4 chapters through');
  assert.equal(inThree.go, book.scenes[2]);
  assert.equal(inThree.goLabel, 'Keep editing');
  // Last opened chapter 1, already through: carry on at the next one not through.
  const back = bookStatus(index, book, [{ path: book.scenes[0], at: '2026-11-05T10:00:00Z' }]);
  assert.equal(back.go, book.scenes[2]);
});

test('a first draft counts chapters Kyle marked done and every chapter before the last one he has written in (2026-11-23)', () => {
  const { book, notes, scenes } = setup('B3', 'draft', 4, {}, { target_words: 4000 });
  scenes[0].data.status = 'revised';
  const index = { books: [book], notes } as unknown as VaultIndex;
  const st = bookStatus(index, book, [{ path: book.scenes[1], at: '2026-11-05T09:00:00Z' }]);
  assert.equal(st.phase, 'writing');
  assert.equal(st.stage, 'Draft 1: writing');
  assert.equal(st.percent, 75);
  assert.equal(st.detail, '3 of 4 chapters done', 'chapter 4 has writing, so 1 to 3 are done');
  assert.equal(st.go, book.scenes[1]);
});

test('draft 1 percent is chapters done out of chapters planned, whatever the word target (Kyle, 2026-12-14)', () => {
  // Ten chapters, three written; chapters 1 and 2 are done. Their 2,000 words would be 2% of a 90,000 target.
  const { book, notes, scenes } = setup('B4', 'draft', 10, {}, { target_words: 90000 });
  scenes.slice(3).forEach((s) => { s.body = ''; s.data.status = 'planned'; s.data.words = 0; });
  const index = { books: [book], notes } as unknown as VaultIndex;
  const st = bookStatus(index, book, []);
  assert.equal(st.stage, 'Draft 1: writing');
  assert.equal(st.detail, '2 of 10 chapters done');
  assert.equal(st.percent, 20);
});

test('Continue where you left off: one card per active book, newest first, published books left out', () => {
  const a = setup('A', 'draft', 2), b = setup('B', 'done', 2), c = setup('C', 'draft', 2);
  const index = { books: [a.book, b.book, c.book], notes: { ...a.notes, ...b.notes, ...c.notes } } as unknown as VaultIndex;
  const recent = [
    { path: a.book.scenes[1], at: '2026-11-05T12:00:00Z' }, { path: a.book.scenes[0], at: '2026-11-05T11:00:00Z' },
    { path: b.book.scenes[0], at: '2026-11-05T10:00:00Z' }, { path: c.book.scenes[0], at: '2026-11-05T13:00:00Z' }
  ];
  const list = continueBooks(index.books.map((book) => ({ book, status: bookStatus(index, book, recent) })));
  assert.deepEqual(list.map((x) => x.book.folder), ['C', 'A']);
});

test('a changes pass counts only its own changes, not the ones decided in earlier drafts (Kyle, 2026-11-12)', () => {
  const card = (n: number, kyle: string) => '## C-0' + n + ' · small\nScene: S-001\nWhy: Typo.\nKyle: ' + kyle + '\n\nWas:\n> teh\n\nNow:\n> the\n';
  const body = [card(1, 'kept'), card(2, 'kept'), card(3, 'kept'), card(4, 'open'), card(5, 'open'), card(6, 'open')].join('\n');
  const make = (data: Record<string, unknown>) => {
    const { book, notes } = setup('B5', 'draft', 1, {}, data);
    book.drafts = [1, 2].map((number) => ({ number, note: null, files: [{ path: 'B5/Drafts/Draft ' + number + '/x.md', sha: 'a' } as FileEntry] }));
    notes['B5/Changes/Chapter 1 changes.md'] = { path: 'B5/Changes/Chapter 1 changes.md', sha: 'c', type: 'chapter-changes', data: { type: 'chapter-changes', chapter: 1 }, body, error: null };
    return bookStatus({ books: [book], notes } as unknown as VaultIndex, book, []);
  };
  const all = make({});
  assert.equal(all.stage, 'Draft 3: changes');
  assert.equal(all.percent, 50);
  assert.equal(all.decided, 3);
  // Two were decided before draft 3 began: one of this pass's four is done.
  assert.equal(make({ editing_pass: 'Draft 3: changes', editing_pass_base: 2 }).percent, 25);
  // A count kept for another pass is not used.
  assert.equal(make({ editing_pass: 'Draft 2: the rewrite', editing_pass_base: 2 }).percent, 50);
});

test('change cards in a first draft leave the book in writing, so cards never mark writing finished (Kyle, 2026-12-03)', () => {
  const { book, notes } = setup('B7', 'spark', 3, {}, { target_words: 60000 });
  notes['B7/Changes/Chapter 1 changes.md'] = { path: 'B7/Changes/Chapter 1 changes.md', sha: 'c', type: 'chapter-changes', data: { type: 'chapter-changes', chapter: 1 },
    body: '## C-01 · story\nScene: S-001\nWhy: Lavender.\nKyle: open\n\nWas:\n> Words.\n\nNow:\n> Other words.\n', error: null };
  const st = bookStatus({ books: [book], notes } as unknown as VaultIndex, book, []);
  assert.equal(st.phase, 'writing');
  assert.equal(st.stage, 'Draft 1: writing');
  assert.equal(st.goLabel, 'Keep writing');
  const six = sixStages({ index: { books: [book], notes } as unknown as VaultIndex, book, stages: [], statuses: {}, status: st });
  const writing = six.find((x) => x.key === 'writing')!, editing = six.find((x) => x.key === 'editing')!;
  assert.equal(writing.current, true);
  assert.ok(writing.percent < 100, 'writing is not marked finished');
  assert.equal(editing.percent, 0);
});

test('a book in publishing shows as done editing, even with a rewrite never marked through (Kyle, 2026-11-22: "there is no draft 5")', () => {
  const { book, notes } = setup('B6', 'publish', 1, {}, { editing_end: '2026-11-21' });
  book.drafts = [1, 2, 3, 4].map((number) => ({ number, note: null, files: [{ path: 'B6/Drafts/Draft ' + number + '/S-001 C1.md', sha: 'a' } as FileEntry] }));
  book.rewrite = [{ path: 'B6/Drafts/Rewrite/S-001 C1.md', sha: 'r' } as FileEntry];
  const st = bookStatus({ books: [book], notes } as unknown as VaultIndex, book, []);
  assert.equal(st.phase, 'publishing');
  assert.equal(st.stage, 'Getting it published');
});
