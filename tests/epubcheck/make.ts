// Makes the Kindle files that EPUBCheck reads in the GitHub tests (tests/epubcheck/run.sh): the demo book as the app makes
// it, and a book of the hard cases (Quest Declined's kinds of System screens, a long screen, every kind of quote mark,
// series pages, a cover, a Book look with a drop cap, small caps and a line for scene breaks). Written to the folder given, default tests/epubcheck/out.
import fs from 'node:fs';
import path from 'node:path';
import { buildEpub, kindleFile, matterPages, type BookLook } from '../../src/lib/epub.ts';
import { Kindle } from '../../src/lib/kindle.js';
import { buildIndex } from '../../src/lib/vault-index.ts';
import { parseSchema } from '../../src/lib/schema.ts';
import { DEMO, FsSource, ROOT } from '../helpers.ts';

const out = path.resolve(process.argv[2] || path.join(ROOT, 'tests', 'epubcheck', 'out'));
fs.mkdirSync(out, { recursive: true });

const src = new FsSource(DEMO);
const schema = parseSchema(fs.readFileSync(path.join(DEMO, 'System/schema.json'), 'utf8'));
const { files } = await src.tree();
const index = await buildIndex({ schema, files, read: (p) => src.read(p), phase: 6 });
fs.writeFileSync(path.join(out, 'demo.epub'), (await kindleFile(src, schema, index, index.books[0])).bytes);

const screen = (n: number) => ['> **Status**', '> Level 12', '>'].concat(Array.from({ length: n }, (_, i) => '> Skill ' + (i + 1) + ': "Mend" [₳ 40]')).join('\n');
const chapter = [
  '"Hello," she said. "It\'s fine. \'Em and \'til, rock \'n\' roll."',
  '"Listen, Madam Freeweight--"\n\n"--Firelight," she said... "He said \'no\' to me." He was 5\'10" and 6\' tall.',
  screen(3),
  'Then *more* text, **bold**, and the ==note== words.',
  screen(14)
].join('\n\n');
// A one-pixel PNG: enough for the file to hold a cover.
const pngCover = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
fs.writeFileSync(path.join(out, 'hard-cases.epub'), buildEpub({
  title: 'Hard Cases: "Quotes" & Screens', author: 'Test Author', subtitle: 'A Test', publisher: 'Demo Press',
  manuscript: { chapters: [{ heading: 'Chapter 1: The \'First\' One', parts: [chapter, chapter] }, { heading: 'Chapter 2: Two', parts: [chapter] }], words: 400, scenes: 3 },
  matter: matterPages('## Front: Copyright\nCopyright © 2026 Test Author.\n\n## Front: Dedication\nFor "you".\n\n## Back: Also by Test Author\n*Ember Road*\n\n[Ash Bell](https://www.amazon.com/dp/B000000000)\n\n## Back: About the Author\nWrites. [Website](https://example.com).'),
  cover: { bytes: pngCover, type: 'image/png' }, series: { name: 'Ember Road', number: 2 },
  look: Kindle.lookOf({ chapter_number: 'word', heading_style: 'rule', first_paragraph: 'dropcap', after_break: 'smallcaps', scene_break: 'line' }) as BookLook
}));
// Gull, phase 2: a named look with its fonts (Cinzel and the ornaments, from the demo vault), a heading picture, a logo
// on the title page, and the same book with a picture for its scene breaks.
const quest = Kindle.STYLES.find((s) => s.key === 'quest')!.values;
const font = (f: string) => Uint8Array.from(fs.readFileSync(path.join(DEMO, 'System/Look/Fonts', f)));
const styled = (look: Record<string, string>, store?: string) => {
  const assets = Kindle.lookAssets(look, 'S').map((a) => ({ ...a, data: Uint8Array.from(fs.existsSync(path.join(DEMO, a.path)) ? fs.readFileSync(path.join(DEMO, a.path)) : pngCover) }));
  return buildEpub({
    title: 'Styled', author: 'Test Author', publisher: 'Demo Press', series: { name: 'Ember Road', number: 3 },
    manuscript: { chapters: [{ heading: 'Chapter 1: The One', parts: [chapter, chapter] }, { heading: 'Chapter 2', parts: [chapter, chapter] }], words: 400, scenes: 4 },
    matter: matterPages('## Front: Copyright\nCopyright © 2026 Test Author.'), cover: { bytes: pngCover, type: 'image/png' },
    look: Kindle.lookReady(look, assets.map((a) => a.key)) as BookLook, assets, store
  });
};
fs.writeFileSync(path.join(out, 'styled.epub'), styled({ ...quest, heading_image: 'Heading.png', logo: 'Logo.png' }));
fs.writeFileSync(path.join(out, 'styled-picture-break.epub'), styled({ ...Kindle.LOOK_DEFAULT, heading_font: 'cinzel', scene_break: 'ornament', ornament: 'picture', break_image: 'Ornament.png' }));
// Gull, phase 3: parts, a prologue with a subtitle, a hidden heading, an epilogue, a teaser, a half title and a map.
const lch = (id: string, n: number, title: string) => ({ id, num: n, heading: 'Chapter ' + n + ': ' + title, parts: [chapter] });
const layout = Kindle.layoutOf('## Chapter CH-001\nkind: prologue\nsubtitle: Long ago\n\n## Chapter CH-003\nheading: hidden\n\n## Chapter CH-004\nkind: epilogue\n\n## Part: Part One\nstarts: CH-002\nsubtitle: The Road\n\nWords on the part page.\n\n## Part: Part Two\nstarts: CH-003');
const mapAssets = [{ key: 'picture', path: 'Pictures/Map.png', name: 'pictures/Map.png', type: 'image/png', data: pngCover }];
fs.writeFileSync(path.join(out, 'layout.epub'), buildEpub({
  title: 'Laid Out', author: 'Test Author', layout, assets: mapAssets,
  manuscript: { chapters: [lch('CH-001', 1, 'Before'), lch('CH-002', 2, 'Start'), lch('CH-003', 3, 'Middle'), lch('CH-004', 4, 'After')], words: 800, scenes: 4 },
  teasers: [null, { book: 'Ember Road 2', body: 'Read on for the start of the next book.', chapters: [lch('CH-001', 1, 'Next')] }],
  matter: matterPages('## Front: Half title\n**Laid Out**\n\n## Front: Copyright\nCopyright © 2026 Test Author.\n\n## Front: Map\n![The road](Map.png)\n\n## Back: About the Author\nWrites.'),
  cover: { bytes: pngCover, type: 'image/png' }
}));
// Gull, phase 3b: a letter, text messages, a quote, verse, centred lines, a page break and a picture inside a chapter.
const blocks = [chapter, '::: letter\nDear Wren,\n\nYou owe me *three* silver.\n\n— Tam\n:::', '::: texts Wren\nWren: where are you\nTam: the inn\nTam: hurry\n:::',
  '::: quote\nNever trust a ferry.\n\n— Old saying\n:::', '::: verse\nRoses are red,\nthe river is grey.\n\nThe end.\n:::', '::: center\nNO ENTRY\n:::',
  '::: page-break', '![A river](River.png)', chapter].join('\n\n');
fs.writeFileSync(path.join(out, 'blocks.epub'), buildEpub({
  title: 'Blocks', author: 'Test Author', assets: [{ key: 'picture', path: 'Pictures/River.png', name: 'pictures/River.png', type: 'image/png', data: pngCover }],
  manuscript: { chapters: [{ id: 'CH-001', num: 1, heading: 'Chapter 1: Letters', parts: [blocks] }], words: 400, scenes: 1 },
  matter: matterPages('## Front: Copyright\nCopyright © 2026 Test Author.'), cover: { bytes: pngCover, type: 'image/png' }
}));
// Gull, phase 4: the Apple Books file of a styled book (Apple's own-fonts tag in the package file).
fs.writeFileSync(path.join(out, 'styled-apple.epub'), styled({ ...quest, heading_image: 'Heading.png', logo: 'Logo.png' }, 'apple'));
// 2026-12-19: About the Author with follow-me icons (the icon font from the demo vault), store links to books in a chapter
// and a page, as the Kindle file and the Apple Books file.
const backMatter = (store: string) => buildEpub({
  title: 'Back Matter', author: 'Test Author', store, shelf: { 'ember tide': store === 'apple' ? 'https://books.apple.com/us/book/id222' : 'https://www.amazon.com/dp/B0TWO' },
  assets: [{ key: 'follow', path: 'System/Look/Fonts/GullFollow.ttf', name: 'fonts/GullFollow.ttf', type: 'font/ttf', data: font('GullFollow.ttf') }],
  manuscript: { chapters: [{ id: 'CH-001', num: 1, heading: 'Chapter 1: Links', parts: [chapter + '\n\n[Get *Ember Tide* here](book:Ember Tide), or [this one](book:No Such Book).'] }], words: 400, scenes: 1 },
  matter: matterPages('## Front: Copyright\nCopyright © 2026 Test Author.\n\n## Back: About the Author\nWrites.\n\n::: follow\nAmazon: https://www.amazon.com/author/test\nInstagram: testauthor\nTikTok: @testauthor\nMastodon: @test@mastodon.social\nEmail: test@example.com\n:::\n\n## Back: Next\n[Read Ember Tide](book:Ember Tide)'),
  cover: { bytes: pngCover, type: 'image/png' }
});
fs.writeFileSync(path.join(out, 'back-matter.epub'), backMatter('kindle'));
fs.writeFileSync(path.join(out, 'back-matter-apple.epub'), backMatter('apple'));
// 2026-12-19: a box set of two books (each with its own title page and chapter numbers) and a title no book has,
// with the contents as books and chapters, and as the books alone.
const vol = (title: string, number: number) => ({ title, subtitle: '', number, layout: { chapters: {}, parts: [], teasers: [] },
  chapters: [{ id: 'CH-001', num: 1, heading: 'Chapter 1: Start', parts: [chapter] }, { id: 'CH-002', num: 2, heading: 'Chapter 2: On', parts: [chapter] }] });
const boxSet = (boxContents: string) => buildEpub({
  title: 'Ember Road Books 1-2', author: 'Test Author', series: { name: 'Ember Road', number: 2 }, volumes: [vol('Ash Bell', 1), null, vol('Ember Choir', 2)], boxContents,
  manuscript: { chapters: [], words: 0, scenes: 0 },
  matter: matterPages('## Front: Copyright\nCopyright © 2026 Test Author.\n\n## Back: About the Author\nWrites.'), cover: { bytes: pngCover, type: 'image/png' }
});
fs.writeFileSync(path.join(out, 'box-set.epub'), boxSet('chapters'));
fs.writeFileSync(path.join(out, 'box-set-books.epub'), boxSet('books'));
// 2026-12-19, build 3: an ISBN, a language and credits; pictures with sizes, wrap and captions; a chapter's own heading
// picture; blocks kept on one page.
fs.writeFileSync(path.join(out, 'small-ones.epub'), buildEpub({
  title: 'Small Ones', author: 'Test Author', meta: Kindle.bookMeta({ isbn: '978-0-306-40615-7', language: 'en-GB', contributors: 'Editor: Jane Doe | Cover: Sam Lee' }),
  look: { ...Kindle.LOOK_DEFAULT, blocks: 'keep' },
  layout: Kindle.layoutOf('## Chapter CH-001\npicture: River.png'),
  assets: [{ key: 'picture', path: 'Pictures/River.png', name: 'pictures/River.png', type: 'image/png', data: pngCover }],
  manuscript: { chapters: [{ id: 'CH-001', num: 1, heading: 'Chapter 1: Pictures', parts: [chapter + '\n\n::: picture half left\n![A river](River.png)\nThe river at *dawn*.\n:::\n\n' + chapter + '\n\n::: picture small\n![](River.png)\n:::'] }], words: 800, scenes: 1 },
  matter: matterPages('## Front: Copyright\nCopyright © 2026 Test Author.'), cover: { bytes: pngCover, type: 'image/png' }
}));
// 2026-12-19, Vellum's newer features: the legible look (its text font in three faces), subheads in the contents, a
// heading picture under the heading, the ornament as a picture, a store link to a series, and Dutch words.
const newer = (lang: string) => {
  const want = { ...Kindle.STYLES.find((s) => s.key === 'legible')!.values, heading_align: 'right', heading_size: 'xlarge', heading_space: 'roomy',
    heading_image: 'Heading.png', heading_image_size: 'small', heading_image_place: 'below', scene_break: 'ornament', ornament: 'diamonds',
    subhead_contents: '2', subhead_case: 'smallcaps' };
  const assets = Kindle.lookAssets(want, 'S').map((a) => ({ ...a, data: Uint8Array.from(fs.existsSync(path.join(DEMO, a.path)) ? fs.readFileSync(path.join(DEMO, a.path)) : pngCover) }));
  const words = '::: subhead\nThe *Road*\n:::\n\n' + chapter + '\n\n::: subhead 2\nA smaller one\n:::\n\nWords.\n\n::: subhead 3\nNot listed\n:::\n\nMore words. [See the series](series:Ember Road).';
  return buildEpub({
    title: 'Newer', author: 'Test Author', meta: Kindle.bookMeta({ language: lang }), series: { name: 'Ember Road', number: 4 },
    shelf: { 'series:ember road': 'https://www.amazon.com/dp/B0SERIES' }, layout: Kindle.layoutOf('## Chapter CH-002\nkind: epilogue'),
    look: Kindle.lookReady(want, assets.map((a) => a.key)) as BookLook, assets,
    manuscript: { chapters: [{ id: 'CH-001', num: 1, heading: 'Chapter 1: A Long Title That Runs Over Two Lines On A Kindle', parts: [words, chapter] }, { id: 'CH-002', num: 2, heading: 'Chapter 2: After', parts: [chapter] }], words: 800, scenes: 3 },
    matter: matterPages('## Front: Copyright\nCopyright © 2026 Test Author.'), cover: { bytes: pngCover, type: 'image/png' }
  });
};
fs.writeFileSync(path.join(out, 'newer.epub'), newer('en'));
fs.writeFileSync(path.join(out, 'newer-dutch.epub'), newer('nl'));
console.log('Made newer.epub, newer-dutch.epub, small-ones.epub, box-set.epub, box-set-books.epub, back-matter.epub, back-matter-apple.epub, demo.epub, hard-cases.epub, styled.epub, styled-picture-break.epub, layout.epub, blocks.epub and styled-apple.epub in ' + out);
