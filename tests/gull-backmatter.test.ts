// Back matter that sells the next book (2026-12-19; Kyle: "build them all"): pages shared by every book of every series,
// follow-me icons under About the Author, and store links to a book anywhere in the text, each store's file linking to
// that book in its own store.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Kindle } from '../src/lib/kindle.js';
import { epubFiles, kindleFile, matterPages } from '../src/lib/epub.ts';
import { buildIndex } from '../src/lib/vault-index.ts';
import { parseSchema } from '../src/lib/schema.ts';
import { bookParts, followRows, hasPageWords, matterOf, withFollowRows, withPageAdded, withPageRemoved } from '../src/gull/data.ts';
import { storeLinkInsertion } from '../src/gull/insert.ts';
import { DEMO, FsSource, hasVault, VAULT } from './helpers.ts';

const BOOK = 'Series/Ember Road/Books/1 Ash Bell';
const td = new TextDecoder();
const text = (files: { name: string; data: string | Uint8Array }[], name: string) => {
  const f = files.find((x) => x.name === name);
  return f ? (typeof f.data === 'string' ? f.data : td.decode(f.data)) : '';
};

test('a page for every book fills in what the series and the book do not have; the book wins, then the series', () => {
  const book = '## Front: Copyright\nMine.\n\n## Back: About the Author\n';
  const series = '## Back: Newsletter\nSeries news.\n';
  const every = '## Back: About the Author\nEvery book bio.\n\n## Back: Newsletter\nEvery newsletter.\n\n## Back: Patreon\nSupport me.';
  const m = Kindle.bookMatter(book, series, 'S', [], { title: 'B' }, every);
  assert.deepEqual(m.map((p) => p.title + '=' + p.body), ['Copyright=Mine.', 'About the Author=Every book bio.', 'Newsletter=Series news.', 'Patreon=Support me.']);
  assert.deepEqual(Kindle.bookMatter(book, series, 'S', [], { title: 'B' }).map((p) => p.title), ['Copyright', 'Newsletter'], 'without the every-book note, as before');
});

test('follow-me links: user names made into links, the icons in the font with their names as a fallback', () => {
  const items = Kindle.followItems('Instagram: @kyle\nTwitter: kyle\nMastodon: @kyle@mastodon.social\nSubstack: kyle\nEmail: k@example.com\nAmazon: kyle\nGoodreads: https://www.goodreads.com/author/show/1\nMyspace: kyle');
  assert.deepEqual(items.map((i) => i.url), ['https://www.instagram.com/kyle', 'https://x.com/kyle', 'https://mastodon.social/@kyle', 'https://kyle.substack.com', 'mailto:k@example.com', '', 'https://www.goodreads.com/author/show/1', '']);
  assert.equal(items[1].service, 'x', 'Twitter is X');
  assert.equal(items[7].service, null);
  const html = Kindle.blockHtml(Kindle.segments('::: follow\nInstagram: kyle\nAmazon: https://www.amazon.com/author/kyle\n:::')[0], { inline: (t) => t });
  assert.match(html, /^<p class="follow"><a href="https:\/\/www\.instagram\.com\/kyle" class="fl" aria-label="Instagram"><span class="fi">\uE006<\/span><span class="fn">Instagram<\/span><\/a> <a href="https:\/\/www\.amazon\.com/);
  assert.equal(Kindle.FOLLOW.length, 19);
  // The font goes in the file only when a page has follow-me links, and its CSS with it.
  assert.deepEqual(Kindle.pictureAssets([{ place: 'back', title: 'About', body: 'Bio\n\n::: follow\nX: k\n:::' }], ['B'], []).map((a) => a.name), ['fonts/GullFollow.ttf']);
  assert.deepEqual(Kindle.pictureAssets([{ place: 'back', title: 'About', body: 'Bio' }], ['B'], []), []);
  assert.equal(Kindle.assetCss([]), '');
  assert.match(Kindle.assetCss([{ key: 'follow' }]), /@font-face\{font-family:"Gull Follow";src:url\(fonts\/GullFollow\.ttf\);\}/);
  // The Amazon icon leaves the other stores' files without a word; it is not a link to name.
  const a = Kindle.storeLinks(html, 'apple');
  assert.doesNotMatch(a.html, /amazon/);
  assert.match(a.html, /instagram/);
  assert.deepEqual(a.dropped, []);
  assert.equal(Kindle.storeLinks('<p class="follow"><a href="https://www.amazon.com/x" class="fl" aria-label="Amazon">a</a></p>', 'kobo').html, '', 'a row left with no icons goes');
});

test('follow rows in Gull: read and written back where the block was, nothing typed lost', () => {
  const words = 'Kyle writes.\n\n::: follow\nInstagram: kyle\n:::\n\nThanks for reading.';
  assert.deepEqual(followRows(words), [{ service: 'instagram', value: 'kyle' }]);
  const two = withFollowRows(words, [{ service: 'instagram', value: 'kyle' }, { service: 'tiktok', value: '@kyle' }, { service: 'x', value: '' }]);
  assert.equal(two, 'Kyle writes.\n\n::: follow\nInstagram: kyle\nTikTok: @kyle\n:::\n\nThanks for reading.');
  assert.equal(withFollowRows(two, []), 'Kyle writes.\n\nThanks for reading.');
  assert.equal(withFollowRows('Bio.', [{ service: 'bookbub', value: 'kyle-heath' }]), 'Bio.\n\n::: follow\nBookBub: kyle-heath\n:::');
});

test('store links to a book: each store\'s file links to that book there, the words alone where it has no link', () => {
  const shelf = { 'quest declined 2': 'https://www.amazon.com/dp/B0QD2' };
  const made = epubFiles({ title: 'QD1', author: 'A', shelf, manuscript: { chapters: [{ heading: 'Chapter 1: X', parts: ['Ends here. [Get *Quest Declined 2* here](book:Quest Declined 2). And [three](book:Quest Declined 3).'] }], words: 9, scenes: 1 },
    matter: matterPages('## Back: Next\n[Read on](book:quest declined 2)') });
  const ch = text(made.files, 'OEBPS/ch001.xhtml');
  assert.match(ch, /<a href="https:\/\/www\.amazon\.com\/dp\/B0QD2">Get <em>Quest Declined 2<\/em> here<\/a>/);
  assert.match(ch, /And three\./);
  assert.doesNotMatch(ch, /book:/);
  assert.match(text(made.files, 'OEBPS/back1.xhtml'), /<a href="https:\/\/www\.amazon\.com\/dp\/B0QD2">Read on<\/a>/, 'a title in any case');
  assert.deepEqual(made.unlinked, ['Quest Declined 3']);
  // The Apple Books file has no Apple link for it: the words stay, and the check says so.
  const apple = epubFiles({ title: 'QD1', author: 'A', store: 'apple', shelf: {}, manuscript: { chapters: [{ heading: 'Chapter 1: X', parts: ['[Get it](book:Quest Declined 2)'] }], words: 2, scenes: 1 } });
  assert.match(text(apple.files, 'OEBPS/ch001.xhtml'), /<p class="first">Get it<\/p>/);
  const r = Kindle.check({ pages: apple.pages, matter: [], cover: null, author: 'A', store: 'apple', unlinked: apple.unlinked });
  assert.ok(r.problems.some((p) => /Apple Books file has a store link to Quest Declined 2, which has no Apple Books link yet/.test(p)), r.problems.join('\n'));
  // A Kindle link typed as the shelf's Apple link is still never put in an Apple file.
  assert.equal(Kindle.storeLinks('<a href="book:X">x</a>', 'apple', { x: 'https://www.amazon.com/dp/1' }).html, 'x');
  assert.deepEqual(Kindle.shelfOf([{ title: 'One', data: { amazon_url: 'https://a.co/1', apple_url: 'https://books.apple.com/1' } }, { title: 'Two', data: {} }], 'apple'), { one: 'https://books.apple.com/1' });
});

test('Gull puts a store link in at the cursor, the selected words as its words', () => {
  const t = 'Read the next one now.';
  const sel = storeLinkInsertion(t, 5, 22, 'Quest Declined 2');
  assert.equal(sel.text, '[the next one now.](book:Quest Declined 2)');
  const none = storeLinkInsertion(t, t.length, t.length, 'Book (Two)');
  assert.equal(none.text, '[Get Book (Two) here](book:Book Two)');
  assert.equal(t.slice(0, none.start) + none.text, 'Read the next one now.[Get Book (Two) here](book:Book Two)');
  assert.deepEqual(none.select, [t.length + 1, t.length + 1 + 'Get Book (Two) here'.length]);
});

test('moving a page between notes keeps its words; a page already there with words is not hidden', () => {
  const series = '## Back: About the Author\nBio.\n\n## Back: Also by Me\n';
  assert.equal(withPageRemoved(series, 0), '## Back: Also by Me\n');
  assert.equal(withPageAdded('', 'back', 'About the Author', 'Bio.'), '## Back: About the Author\nBio.\n');
  assert.equal(withPageAdded('Lead.\n\n## Front: Copyright\nC.\n', 'back', 'About the Author', 'Bio.'), 'Lead.\n\n## Front: Copyright\nC.\n\n## Back: About the Author\nBio.\n');
  assert.equal(hasPageWords(series, 'back', 'about the author'), true);
  assert.equal(hasPageWords(series, 'back', 'Also by Me'), false);
});

test('the demo book with a page for every book: Gull lists it, the Kindle file has it with its icons, sf makes the same', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gull-back-'));
  try {
    fs.cpSync(DEMO, dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Book Matter.md'), '---\ntype: book-matter\ntitle: "Book matter"\n---\nPages for every book.\n\n## Back: Patreon\nSupport the books: [my Patreon](https://www.patreon.com/test).\n\n::: follow\nInstagram: testauthor\nAmazon: https://www.amazon.com/author/test\n:::\n');
    const src = new FsSource(dir);
    const schema = parseSchema(fs.readFileSync(path.join(dir, 'System/schema.json'), 'utf8'));
    const index = await buildIndex({ schema, files: (await src.tree()).files, read: (p) => src.read(p), phase: 6 });
    const book = index.books.find((b) => b.folder === BOOK)!;
    const page = matterOf(index, book).find((p) => p.title === 'Patreon')!;
    assert.equal(page.from, 'every');
    assert.ok(bookParts(schema, index, book).some((p) => p.kind === 'matter' && p.label === 'Patreon' && p.inBook));
    const kin = await kindleFile(src, schema, index, book, new Date(2026, 11, 19));
    const pat = kin.pages.find((p) => p.label === 'Patreon')!;
    assert.match(pat.html, /class="fl" aria-label="Instagram"/);
    assert.match(pat.html, /aria-label="Amazon"/);
    assert.ok(kin.files.some((f) => f.name === 'OEBPS/fonts/GullFollow.ttf'), 'the icon font is in the file');
    assert.match(text(kin.files, 'OEBPS/style.css'), /Gull Follow/);
    const apple = await kindleFile(src, schema, index, book, new Date(2026, 11, 19), undefined, 'apple');
    assert.doesNotMatch(apple.pages.find((p) => p.label === 'Patreon')!.html, /amazon/);
    if (!hasVault) return;
    execFileSync('node', [path.join(VAULT, 'System', 'Tools', 'sf.js'), 'compile', BOOK, '--epub', '--any-status'], { cwd: dir });
    const file = path.join(dir, BOOK, 'Exports/Ash Bell.epub');
    const sfFile = (n: string) => execFileSync('unzip', ['-p', file, n], { encoding: 'utf8' });
    assert.equal(sfFile('OEBPS/' + pat.id + '.xhtml'), text(kin.files, 'OEBPS/' + pat.id + '.xhtml'), 'sf and the app make the same page');
    assert.equal(sfFile('OEBPS/style.css'), text(kin.files, 'OEBPS/style.css'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
