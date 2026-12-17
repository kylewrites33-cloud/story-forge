// Gull's book (2026-12-17): its parts in reading order, the same chapters and words as the Kindle file, the page each
// part makes, the jump between the text and the preview, and one page of front or back matter edited at a time.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { manuscript } from '../src/lib/docx.ts';
import { epubFiles } from '../src/lib/epub.ts';
import { Kindle } from '../src/lib/kindle.js';
import { parseSchema } from '../src/lib/schema.ts';
import { buildIndex } from '../src/lib/vault-index.ts';
import type { BookEntry } from '../src/lib/types.ts';
import { asManuscript, blockAt, builtMatter, blockOffset, bookParts, chapterBlocks, gullChapters, matterOf, pageIdOf, pageWords, withNewPage, withPageMoved, withPageOut, withPageTitle, withPageWords } from '../src/gull/data.ts';
import { readPlace, placeHref } from '../src/gull/place.ts';
import { DEMO, FsSource } from './helpers.ts';

async function demo() {
  const src = new FsSource(DEMO);
  const schema = parseSchema(fs.readFileSync(path.join(DEMO, 'System/schema.json'), 'utf8'));
  const { files } = await src.tree();
  const index = await buildIndex({ schema, files, read: (p) => src.read(p), phase: 6 });
  const book = index.books.find((b) => b.title === 'Ash Bell') as BookEntry;
  return { schema, index, book };
}

test('Gull\'s chapters are the Kindle file\'s chapters, word for word', async () => {
  const { schema, index, book } = await demo();
  assert.deepEqual(asManuscript(gullChapters(schema, index, book)), manuscript(schema, index, book));
});

test('the parts come in reading order: title page, front pages, contents, chapters, back pages', async () => {
  const { schema, index, book } = await demo();
  const parts = bookParts(schema, index, book);
  const kinds = parts.map((p) => p.kind);
  assert.equal(kinds[0], 'title');
  const c = kinds.indexOf('contents');
  assert.ok(kinds.slice(1, c).every((k) => k === 'matter'));
  assert.ok(kinds.indexOf('chapter') > c);
  const lastChapter = kinds.lastIndexOf('chapter');
  assert.ok(kinds.slice(lastChapter + 1).every((k) => k === 'matter'));
  // Every part that makes a page names a page the file has.
  const made = epubFiles({ title: book.title, author: 'A', manuscript: asManuscript(gullChapters(schema, index, book)), matter: builtMatter(index, book) });
  const ids = new Set(made.pages.map((p) => p.id).concat('nav'));
  parts.forEach((p) => { const id = pageIdOf(parts, p.id); if (id) assert.ok(ids.has(id), p.id + ' -> ' + id); });
  // A series page is marked as the series', and a page with no words is listed but left out.
  const m = matterOf(index, book);
  assert.ok(m.length > 0);
  parts.filter((p) => p.kind === 'matter').forEach((p) => { if (p.kind === 'matter' && !p.page.body && !p.page.auto) assert.equal(pageIdOf(parts, p.id), ''); });
  // An Also by page with no other book that has a store link makes no page, so it is listed as left out.
  parts.forEach((p) => { if (p.kind === 'matter' && p.page.auto) assert.equal(p.inBook, made.pages.some((x) => x.label === p.page.title)); });
});

test('a chapter\'s blocks are the page\'s paragraphs and screens, in order, and the jump finds them in the scene', async () => {
  const { schema, index, book } = await demo();
  const parts = bookParts(schema, index, book);
  const made = epubFiles({ title: book.title, author: 'A', manuscript: asManuscript(gullChapters(schema, index, book)) });
  parts.forEach((p) => {
    if (p.kind !== 'chapter' || !p.chapter.parts.length) return;
    const page = made.pages.find((x) => x.id === pageIdOf(parts, p.id))!;
    const onPage = (page.html.match(/<p(?! class="break)[ >]|<div class="screen">/g) || []).length - (page.html.match(/<div class="screen">[\s\S]*?<\/div>/g) || []).reduce((n, s) => n + (s.match(/<p[ >]/g) || []).length, 0);
    const blocks = chapterBlocks(p.chapter);
    assert.equal(blocks.length, onPage, p.label);
    blocks.forEach((b, i) => {
      const body = index.notes[b.path].body;
      const at = blockOffset(body, b.text);
      assert.ok(at >= 0, 'found ' + b.text.slice(0, 30));
      assert.equal(blockAt(blocks, b.path, body, at + 2), i);
    });
  });
});

test('one page of matter at a time: its words, a new page, a new name, moved, taken out with its words kept', () => {
  const note = 'A note to the team.\n\n## Front: Copyright\nCopyright 2026.\n\n## Front: Dedication\n\n## Back: About the Author\nKyle writes.\n';
  const pages = (b: string) => Kindle.matterSections(b).map((p: { place: string; title: string; body: string }) => p.place + ':' + p.title + '=' + p.body);
  assert.deepEqual(pages(withPageWords(note, 1, 'For Mom.')), ['front:Copyright=Copyright 2026.', 'front:Dedication=For Mom.', 'back:About the Author=Kyle writes.']);
  assert.match(withPageWords(note, 1, 'For Mom.'), /^A note to the team\./);
  assert.equal(pageWords(note, 2), 'Kyle writes.');
  assert.deepEqual(pages(withNewPage(note, 'front', 'Epigraph')), ['front:Copyright=Copyright 2026.', 'front:Dedication=', 'front:Epigraph=', 'back:About the Author=Kyle writes.']);
  assert.deepEqual(pages(withNewPage(note, 'back', 'Acknowledgments')).slice(-1), ['back:Acknowledgments=']);
  assert.deepEqual(pages(withNewPage('', 'back', 'Next')), ['back:Next=']);
  assert.deepEqual(pages(withPageTitle(note, 0, 'Copyright page')).slice(0, 1), ['front:Copyright page=Copyright 2026.']);
  assert.deepEqual(pages(withPageMoved(note, 1, -1)).slice(0, 2), ['front:Dedication=', 'front:Copyright=Copyright 2026.']);
  // A front page never moves among the back pages.
  assert.equal(withPageMoved(note, 1, 1), note);
  const out = withPageOut(note, 0);
  assert.deepEqual(pages(out), ['front:Dedication=', 'back:About the Author=Kyle writes.']);
  assert.match(out, /Copyright 2026\./, 'the words stay in the note');
});

test('Gull\'s addresses: a book, and one of its parts', () => {
  assert.equal(placeHref('Series/Ember Road/Books/1 Ash Bell', 'ch:CH-001'), '#/book/Series%2FEmber%20Road%2FBooks%2F1%20Ash%20Bell/ch%3ACH-001');
  assert.deepEqual(readPlace(placeHref('Series/Ember Road/Books/1 Ash Bell', 'ch:CH-001')), { book: 'Series/Ember Road/Books/1 Ash Bell', part: 'ch:CH-001' });
  assert.deepEqual(readPlace('#/book/x'), { book: 'x', part: '' });
  assert.equal(readPlace('#/'), null);
});
