// Box sets (2026-12-19; Kyle: "build them all"): a book of its own whose Book.md names its books, each made from that
// book's chapters as they are now, with its own title page and chapter numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Kindle } from '../src/lib/kindle.js';
import { kindleFile } from '../src/lib/epub.ts';
import { buildIndex } from '../src/lib/vault-index.ts';
import { parseSchema } from '../src/lib/schema.ts';
import { changeText, validChange } from '../src/vault/text.ts';
import { bookParts, boxCandidates, boxLine, boxName, boxSetNote, boxSetPath, boxTitles, pageIdOf, withVolumeMoved } from '../src/gull/data.ts';
import { DEMO, FsSource, hasVault, VAULT } from './helpers.ts';

const SERIES = 'Series/Ember Road';
const ONE = SERIES + '/Books/1 Ash Bell';
const TWO = SERIES + '/Books/2 Ember Choir';
const td = new TextDecoder();
const text = (files: { name: string; data: string | Uint8Array }[], name: string) => {
  const f = files.find((x) => x.name === name);
  return f ? (typeof f.data === 'string' ? f.data : td.decode(f.data)) : '';
};

test('the box set line: read, written, moved', () => {
  assert.deepEqual(Kindle.boxOf({ box_set: 'Ash Bell |  Ember Choir|' }), ['Ash Bell', 'Ember Choir']);
  assert.deepEqual(Kindle.boxOf({}), []);
  assert.equal(boxLine(['Ash Bell', 'A | B', '']), 'Ash Bell | A / B');
  assert.deepEqual(withVolumeMoved(['a', 'b', 'c'], 2, -1), ['a', 'c', 'b']);
  assert.deepEqual(withVolumeMoved(['a', 'b', 'c'], 0, -1), ['a', 'b', 'c']);
  assert.equal(boxSetPath('Series/S', 'S Books 1-3'), 'Series/S/Books/Box S Books 1-3/Book.md');
  assert.equal(boxSetPath('Series/S', 'What: a/set?'), 'Series/S/Books/Box What a set/Book.md');
});

test('the problems a box set names: a title no book has, a book with no chapters, no books at all', () => {
  const v = { title: 'A', subtitle: '', number: 1, chapters: [{ heading: 'Chapter 1', parts: ['Hi.'] }], layout: { chapters: {}, parts: [], teasers: [] } };
  assert.deepEqual(Kindle.boxProblems(['A'], [v]), []);
  assert.match(Kindle.boxProblems(['A', 'Nope'], [v, null])[0], /no book with that title/);
  assert.match(Kindle.boxProblems(['A'], [{ ...v, chapters: [] }])[0], /no written chapters/);
  assert.match(Kindle.boxProblems([], [])[0], /no books in it/);
});

test('a new box set is a Book.md of its own, made through the vault\'s own saving', () => {
  const books = [{ title: 'Ash Bell', number: 1 }, { title: "Ember's Choir", number: 2 }] as never[];
  assert.equal(boxName('Ember Road', books), 'Ember Road Books 1-2');
  const note = boxSetNote('Ember Road', 'Ember Road Books 1-2', books, 'Test Author');
  assert.match(note, /^---\ntype: book\ntitle: "Ember Road Books 1-2"\nseries: "\[\[Ember Road\]\]"\nnumber: 2\nbonus: true\nstage: publish\nauthor: "Test Author"\nbox_set: "Ash Bell \| Ember's Choir"\nbox_contents: chapters\n---\n/);
  const c = { what: 'boxset', values: {}, start: note, name: 'Ember Road Books 1-2' } as const;
  assert.ok(validChange(c));
  assert.equal(changeText('', c), note, 'made when the vault has no such note');
});

test('a box set of the demo books: Gull lists its books, the file has each with its title page, sf makes the same', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gull-box-'));
  try {
    fs.cpSync(DEMO, dir, { recursive: true });
    // A second book in the series: the first book's scenes under another title.
    fs.mkdirSync(path.join(dir, TWO), { recursive: true });
    fs.cpSync(path.join(dir, ONE, 'Scenes'), path.join(dir, TWO, 'Scenes'), { recursive: true });
    fs.writeFileSync(path.join(dir, TWO, 'Book.md'), '---\ntype: book\ntitle: Ember Choir\nseries: "[[Ember Road]]"\nnumber: 2\nstage: draft\nauthor: Test Author\n---\n');
    const src0 = new FsSource(dir);
    const schema = parseSchema(fs.readFileSync(path.join(dir, 'System/schema.json'), 'utf8'));
    const index0 = await buildIndex({ schema, files: (await src0.tree()).files, read: (p) => src0.read(p), phase: 6 });
    const both = boxCandidates(index0, SERIES);
    assert.deepEqual(both.map((b) => b.title), ['Ash Bell', 'Ember Choir']);
    const box = boxSetPath(SERIES, boxName('Ember Road', both));
    fs.mkdirSync(path.dirname(path.join(dir, box)), { recursive: true });
    fs.writeFileSync(path.join(dir, box), boxSetNote('Ember Road', boxName('Ember Road', both), both, 'Test Author').replace('box_set: "Ash Bell | Ember Choir"', 'box_set: "Ash Bell | Ember Choir | Lost Book"'));
    const src = new FsSource(dir);
    const index = await buildIndex({ schema, files: (await src.tree()).files, read: (p) => src.read(p), phase: 6 });
    const book = index.books.find((b) => b.path === box)!;
    assert.ok(book, 'the box set is a book');
    assert.deepEqual(boxCandidates(index, SERIES).map((b) => b.title), ['Ash Bell', 'Ember Choir'], 'a box set is not offered for another box set');
    assert.deepEqual(boxTitles(index, book), ['Ash Bell', 'Ember Choir', 'Lost Book']);
    const parts = bookParts(schema, index, book);
    const vols = parts.filter((p) => p.kind === 'volume');
    assert.deepEqual(vols.map((p) => p.label + ':' + (p.kind === 'volume' && p.inBook)), ['Ash Bell:true', 'Ember Choir:true', 'Lost Book:false']);
    assert.ok(!parts.some((p) => p.kind === 'chapter'), 'no chapters of its own');
    assert.equal(pageIdOf(parts, vols[1].id), 'v2title');
    assert.equal(pageIdOf(parts, vols[2].id), '');
    const kin = await kindleFile(src, schema, index, book, new Date(2026, 11, 19));
    const ids = kin.pages.map((p) => p.id);
    assert.ok(ids.indexOf('v1title') > 0 && ids.indexOf('v1ch001') === ids.indexOf('v1title') + 1, 'each book starts with its own title page');
    assert.ok(ids.indexOf('v2title') > ids.indexOf('v1ch001'));
    assert.match(kin.pages.find((p) => p.id === 'v2title')!.html, /Book Two<\/span> <span class="ctitle">Ember Choir/);
    assert.doesNotMatch(kin.pages.find((p) => p.id === 'title')!.html, /Book Two|Book Two/, 'the box set\'s title page has no book number');
    assert.ok(kin.check.problems.some((p) => /Lost Book/.test(p)), 'the check names the title no book has');
    const nav = text(kin.files, 'OEBPS/nav.xhtml');
    assert.match(nav, /Ash Bell[\s\S]*<ol>[\s\S]*v1ch001/, 'the contents lists each book with its chapters under it');
    assert.ok(kin.chapters > 0 && kin.words > 0);
    if (!hasVault) return;
    execFileSync('node', [path.join(VAULT, 'System', 'Tools', 'sf.js'), 'compile', path.dirname(box), '--epub', '--any-status'], { cwd: dir });
    const file = path.join(dir, path.dirname(box), 'Exports/' + book.title + '.epub');
    const sfFile = (n: string) => execFileSync('unzip', ['-p', file, n], { encoding: 'utf8' });
    for (const id of ['title', 'v1title', 'v1ch001', 'v2title', 'v2ch001']) assert.equal(sfFile('OEBPS/' + id + '.xhtml'), text(kin.files, 'OEBPS/' + id + '.xhtml'), 'sf and the app make the same ' + id);
    assert.equal(sfFile('OEBPS/nav.xhtml'), nav);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
