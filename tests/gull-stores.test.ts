// Gull, phase 4: one EPUB per store, as Vellum makes them. A file links only to its own store (Amazon forbids links to
// other ebook stores in a Kindle book; Apple, Google, Kobo and Nook turn away books that link to Amazon), Also by uses
// each book's link for that store, and the ready check says what was left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Kindle } from '../src/lib/kindle.js';
import { epubFiles, kindleFile } from '../src/lib/epub.ts';
import { buildIndex } from '../src/lib/vault-index.ts';
import { parseSchema } from '../src/lib/schema.ts';
import { builtMatter } from '../src/gull/data.ts';
import { DEMO, FsSource, hasVault, VAULT } from './helpers.ts';

const BOOK = 'Series/Ember Road/Books/1 Ash Bell';
const td = new TextDecoder();
const text = (files: { name: string; data: string | Uint8Array }[], name: string) => {
  const f = files.find((x) => x.name === name);
  return f ? (typeof f.data === 'string' ? f.data : td.decode(f.data)) : '';
};

test('a page keeps only links to its own store; other words and links stay', () => {
  const html = '<p><a href="https://www.amazon.com/dp/B0X">Book One</a>, <a href="https://books.apple.com/us/book/id1">Book One</a>, ' +
    '<a href="https://www.kobo.com/ebook/x">Kobo</a>, <a href="https://play.google.com/store/books/details?id=x">Play</a>, ' +
    '<a href="https://www.barnesandnoble.com/w/x">Nook</a>, <a href="https://amzn.to/abc">short</a>, <a href="https://kyleheath.com">my site</a></p>';
  const k = Kindle.storeLinks(html, 'kindle');
  assert.deepEqual(k.dropped, ['Book One', 'Kobo', 'Play', 'Nook']);
  assert.match(k.html, /href="https:\/\/www\.amazon\.com\/dp\/B0X"/);
  assert.match(k.html, /href="https:\/\/amzn\.to\/abc"/);
  assert.match(k.html, /href="https:\/\/kyleheath\.com"/, 'a website is no store');
  const a = Kindle.storeLinks(html, 'apple');
  assert.deepEqual(a.dropped, ['Book One', 'Kobo', 'Play', 'Nook', 'short']);
  assert.match(a.html, /books\.apple\.com/);
  assert.doesNotMatch(a.html, /amazon|amzn/);
  assert.match(a.html, /<p>Book One, <a href="https:\/\/books/, 'the words stay, without the link');
  assert.equal(Kindle.storeLinks(html, 'any').dropped.length, 6, 'the Any store file keeps no store\'s links');
  assert.equal(Kindle.storeOf('nonsense').key, 'kindle');
  assert.equal(Kindle.storeLink({ apple_url: ' https://books.apple.com/x ' }, 'apple'), 'https://books.apple.com/x');
});

test('Apple Books is told to use the book\'s own fonts; other stores and a book without fonts are not', () => {
  assert.match(Kindle.storeMeta('apple', true).meta, /ibooks:specified-fonts">true/);
  assert.equal(Kindle.storeMeta('apple', false).meta, '');
  assert.equal(Kindle.storeMeta('kobo', true).meta, '');
  const made = epubFiles({ title: 'T', author: 'A', store: 'apple', manuscript: { chapters: [{ heading: 'Chapter 1: X', parts: ['Words.'] }], words: 1, scenes: 1 },
    assets: [{ key: 'font', path: 'Look/F.ttf', name: 'fonts/F.ttf', type: 'font/ttf', data: new Uint8Array([0]) }] });
  const opf = text(made.files, 'OEBPS/content.opf');
  // With schema: beside it, for the accessibility lines (Gull audit, 2026-12-19).
  assert.match(opf, /<package [^>]*prefix="ibooks: http:\/\/vocabulary\.itunes\.apple\.com\/rdf\/ibooks\/vocabulary-extensions-1\.0\/ schema: http:\/\/schema\.org\/"/);
  assert.match(opf, /<meta property="ibooks:specified-fonts">true<\/meta>/);
});

test('the ready check names links taken out, and books Also by leaves out for want of a link', () => {
  const pages = [{ label: 'Also by', html: '<p>x</p>', kind: 'matter' }];
  const r = Kindle.check({ pages, matter: [{ place: 'back', title: 'Also by Kyle Heath', body: '' }], cover: null, author: 'A', store: 'apple', dropped: ['Useless Magic'], gaps: ['Quest Declined'] });
  assert.ok(r.problems.some((p) => /Apple Books file leaves out a link to another store, which Apple Books does not allow: "Useless Magic"/.test(p)), r.problems.join('\n'));
  assert.ok(r.problems.some((p) => /Also by leaves out Quest Declined: it has no Apple Books link yet/.test(p)));
  assert.deepEqual(Kindle.storeGaps([{ title: 'One', url: '', kindle: 'https://www.amazon.com/dp/1' }, { title: 'Two', url: '', kindle: '' }, { title: 'Me', url: '', kindle: 'x' }], { title: 'Me' }, 'kobo'), ['One'], 'only books on sale, never the book itself');
  assert.deepEqual(Kindle.storeGaps([{ title: 'One', url: '', kindle: 'x' }], { title: 'Me' }, 'kindle'), []);
});

test('each store\'s file from the demo book: its own Also by links and name, EPUB the same otherwise; sf makes the same', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gull-stores-'));
  try {
    fs.cpSync(DEMO, dir, { recursive: true });
    // Book 2 of the series is out (stage done) and on sale at Amazon and Apple; the series' Also by page names it.
    const series = 'Series/Ember Road';
    fs.mkdirSync(path.join(dir, series, 'Books', '2 Ember Tide'));
    fs.writeFileSync(path.join(dir, series, 'Books', '2 Ember Tide', 'Book.md'), '---\ntype: book\ntitle: Ember Tide\nseries: "[[Ember Road]]"\nnumber: 2\nstage: done\nauthor: Test Author\n' +
      'amazon_url: "https://www.amazon.com/dp/B0TWO"\napple_url: "https://books.apple.com/us/book/id222"\n---\n\nThe second book.\n');
    const sm = path.join(dir, series, 'Book Matter.md');
    const matter = fs.existsSync(sm) ? fs.readFileSync(sm, 'utf8') : '---\ntype: book-matter\ntitle: "Book matter"\n---\n';
    fs.writeFileSync(sm, matter.replace(/\n## Back: Also by[^\n]*\n[\s\S]*?(?=\n## |$)/, '') + '\n## Back: Also by the Author\n\n[Other Series](https://www.amazon.com/dp/B0OTHER)\n');
    const src = new FsSource(dir);
    const schema = parseSchema(fs.readFileSync(path.join(dir, 'System/schema.json'), 'utf8'));
    const index = await buildIndex({ schema, files: (await src.tree()).files, read: (p) => src.read(p), phase: 6 });
    const book = index.books.find((b) => b.folder === BOOK)!;
    const also = (k: Awaited<ReturnType<typeof kindleFile>>) => k.pages.filter((p) => /^Also by/.test(p.label)).map((p) => p.html).join('');
    const kin = await kindleFile(src, schema, index, book, new Date(2026, 11, 18));
    assert.match(also(kin), /href="https:\/\/www\.amazon\.com\/dp\/B0TWO"/);
    assert.match(also(kin), /href="https:\/\/www\.amazon\.com\/dp\/B0OTHER"/);
    assert.doesNotMatch(kin.name, /\(/);
    const apple = await kindleFile(src, schema, index, book, new Date(2026, 11, 18), undefined, 'apple');
    assert.match(apple.name, / \(Apple Books\)\.epub$/);
    assert.match(also(apple), /href="https:\/\/books\.apple\.com\/us\/book\/id222"/);
    assert.doesNotMatch(also(apple), /amazon/);
    assert.match(also(apple), /Other Series/, 'the words of a link taken out stay');
    assert.ok(apple.check.problems.some((p) => /leaves out a link to another store[\s\S]*"Other Series"/.test(p)), apple.check.problems.join('\n'));
    const kobo = await kindleFile(src, schema, index, book, new Date(2026, 11, 18), undefined, 'kobo');
    assert.doesNotMatch(also(kobo), /href=/, 'no Kobo links yet: Also by lists none');
    assert.ok(kobo.check.problems.some((p) => /Also by leaves out .*no Kobo link yet/.test(p)), kobo.check.problems.join('\n'));
    // Gull's preview makes the same Also by for the store chosen.
    assert.deepEqual(builtMatter(index, book, 'apple').find((p) => /^Also by/.test(p.title))!.body, apple.input.matter!.find((p) => /^Also by/.test(p.title))!.body);
    if (!hasVault) return;
    execFileSync('node', [path.join(VAULT, 'System', 'Tools', 'sf.js'), 'compile', BOOK, '--epub', '--store', 'apple', '--any-status'], { cwd: dir });
    const file = path.join(dir, BOOK, 'Exports/Ash Bell (Apple Books).epub');
    const sfFile = (n: string) => execFileSync('unzip', ['-p', file, n], { encoding: 'utf8' });
    const back = apple.pages.find((p) => /^Also by/.test(p.label))!.id;
    assert.equal(sfFile('OEBPS/' + back + '.xhtml'), text(apple.files, 'OEBPS/' + back + '.xhtml'), 'sf and the app make the same Also by');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
