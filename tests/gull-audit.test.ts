// The fixes from Gemini's audit of Gull (2026-12-19; plan in the vault's Docs/Sparrow/28 Gull Audit Fix Plan.md):
// no words lost (build A), nothing Amazon could refuse (build B), and the vellum look the same as Kyle's Vellum file of
// Book 1 (build C).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kindle } from '../src/lib/kindle.js';
import { Prose } from '../src/lib/prose.js';
import { epubFiles, inlineHtml, kindleFile, leftOutOf, matterPages } from '../src/lib/epub.ts';
import { pagedFor, previewPage } from '../src/lib/lookinside.ts';
import { buildIndex } from '../src/lib/vault-index.ts';
import { parseSchema } from '../src/lib/schema.ts';
import { DEMO, FsSource, demoSchemaText } from './helpers.ts';

const td = new TextDecoder();
const text = (files: { name: string; data: string | Uint8Array }[], name: string) => {
  const f = files.find((x) => x.name === name);
  return f ? (typeof f.data === 'string' ? f.data : td.decode(f.data)) : '';
};
const vellum = () => Kindle.STYLES.find((s) => s.key === 'vellum')!.values;
const book = (parts: string[][], extra: Record<string, unknown> = {}) => ({
  title: 'Quest Declined', author: 'Kyle Heath', subtitle: 'A Level 99 Healer Retires to Farm', series: { name: 'Quest Declined', number: 1 },
  manuscript: { chapters: parts.map((p, i) => ({ num: i + 1, heading: 'Chapter ' + (i + 1) + ': Ch' + (i + 1), parts: p })), words: 100, scenes: parts.length },
  matter: matterPages('## Front: Copyright\nCopyright © 2026 Kyle Heath.\n\n## Back: About the Author\nKyle writes.'), ...extra
});

// ------------------------------------------------------------------------------------------------ A: no lost words

test('a fence that never closes drops nothing; a closed one still does (A2)', () => {
  const open = 'Before.\n\n~~~\n\nThe rest of the chapter, which must stay.';
  assert.match(Prose.cleanProse(open), /The rest of the chapter, which must stay\./);
  assert.match(Prose.proseText(open), /The rest of the chapter/);
  assert.doesNotMatch(Prose.cleanProse('Before.\n\n```\ncode here\n```\n\nAfter.'), /code here/);
  assert.match(Prose.cleanProse('Before.\n\n```\ncode here\n```\n\nAfter.'), /After\./);
});

test('a note box is > [!letters] alone; a System screen with other words in its brackets stays in the book (A2)', () => {
  assert.equal(Prose.cleanProse('> [!plan] Fix this later\n> more of the note\n\nWords.'), 'Words.');
  assert.match(Prose.cleanProse('> [!Quest Alert]\n> **New Quest**\n\nWords.'), /Quest Alert/);
  assert.match(Prose.cleanProse('> [!Warning!]\n> Run.\n\nWords.'), /Warning!/);
  assert.match(Prose.proseText('> [!Quest Alert]\n> New Quest'), /New Quest/);
});

test('Prose.dropped names what the book leaves out, and why (A2)', () => {
  const body = 'Kept.\n\n~~~\nThese forty words are gone from the book\n~~~\n\n> [!plan] A note\n> to myself\n\n## A heading line\n\nMore %%a hidden comment%% here.';
  const d = Prose.dropped(body);
  assert.deepEqual(d.map((x) => x.why), ['comment', 'fence', 'callout', 'heading']);
  assert.equal(d.find((x) => x.why === 'fence')!.words, 8);
  assert.match(d.find((x) => x.why === 'fence')!.text, /^These forty words/);
  assert.deepEqual(Prose.dropped('Only words.\n\n~~~\n\nAn open fence drops nothing.'), []);
});

test('the ready check names a chapter whose words a ~~~ line leaves out, and one with a highlight (A2, A3)', async () => {
  const left = Kindle.leftOut([{ label: 'Chapter 8', bodies: ['Kept.\n\n~~~\nthe first words of a passage that goes\n~~~'] }, { label: 'Chapter 9', bodies: ['A ==highlight== here.'] }], Prose.dropped);
  const r = Kindle.check({ pages: [], matter: [], cover: null, author: 'A', left: left.left, marked: left.marked });
  assert.ok(r.problems.some((p) => /^Chapter 8 leaves 8 words out of the book because of a ~~~ line: "the first words of a passage that goes"\./.test(p)), r.problems.join('\n'));
  assert.ok(r.problems.some((p) => /^Chapter 9 still has highlighted words/.test(p)));
  assert.ok(!r.good.includes('No words are left out by a writing mark.'));
  // The demo book has none, and says so.
  const src = new FsSource(DEMO);
  const schema = parseSchema(demoSchemaText());
  const index = await buildIndex({ schema, files: (await src.tree()).files, read: (p) => src.read(p), phase: 6 });
  const k = await kindleFile(src, schema, index, index.books[0]);
  assert.ok(k.check.good.includes('No words are left out by a writing mark.'), k.check.problems.join('\n'));
  // Words typed on this device count: a scene's waiting words with a ~~~ line are named.
  const scene = index.books[0].scenes[0];
  const lo = leftOutOf(schema, index, index.books[0], { [scene]: 'Kept.\n\n~~~\nlost words\n~~~' });
  assert.equal(lo.left.length, 1);
});

test('a web address with brackets in it stays one link (A5)', () => {
  assert.match(inlineHtml('See [the page](https://en.wikipedia.org/wiki/Dune_(novel)) now.'), /<a href="https:\/\/en\.wikipedia\.org\/wiki\/Dune_\(novel\)">the page<\/a> now\./);
  assert.match(Prose.inline('[x](https://a.com/b_(c))'), /<a href="https:\/\/a\.com\/b_\(c\)">x<\/a>/);
  assert.equal(Prose.proseText('[x](https://a.com/b_(c)) after'), 'x after');
  // Wiki links still lose their brackets, on purpose.
  assert.equal(inlineHtml('[[Basil]]'), 'Basil');
});

test('a line that is only a dash or a tilde is a scene break, as Kyle writes them in Books 1 and 3', () => {
  for (const mark of ['-', '~', '—', '* * *', '#']) {
    const made = epubFiles(book([['First scene.\n\n' + mark + '\n\nSecond scene.']]));
    const ch = text(made.files, 'OEBPS/ch001.xhtml');
    assert.match(ch, /<p class="break">\* \* \*<\/p>\n<p class="first">Second scene\./, mark);
  }
});

// ------------------------------------------------------------------------------------------------ B: Amazon

test('the contents: the Go To list out of the reading order, the contents page in it, never more than two levels (B1, B2)', () => {
  const sub = (n: number) => '::: subhead ' + n + '\nLevel ' + n + '\n:::';
  const look = { ...vellum(), subhead_contents: '4' };
  const made = epubFiles({ ...book([['Words.\n\n' + [1, 2, 3, 4].map(sub).join('\n\nMore words.\n\n')]]), look,
    layout: { chapters: {}, parts: [{ name: 'Part One', starts: '', subtitle: '', body: '' }], teasers: [] } });
  const opf = text(made.files, 'OEBPS/content.opf');
  const spine = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(!spine.includes('nav') && spine.includes('contents'));
  const nav = text(made.files, 'OEBPS/nav.xhtml');
  const depth = (html: string) => { let d = 0, most = 0; for (const t of html.match(/<\/?ol>/g) || []) { d += t === '<ol>' ? 1 : -1; most = Math.max(most, d); } return most; };
  assert.ok(depth(nav.replace(/<nav epub:type="landmarks"[\s\S]*<\/nav>/, '')) <= 2, 'two levels at most');
  assert.ok(depth(text(made.files, 'OEBPS/contents.xhtml')) <= 2);
  assert.match(nav, /Level 4/, 'a deeper subhead is folded in, not lost');
  // A box set keeps its books' parts under each book (B2): one level under the volume, then folded.
  const pages = Kindle.arrangeSet([{ title: 'One', subtitle: '', number: 1, chapters: [{ id: 'CH-001', num: 1, heading: 'Chapter 1: A', parts: ['x'] }],
    layout: { chapters: {}, parts: [{ name: 'Part One', starts: 'CH-001', subtitle: '', body: '' }], teasers: [] } }], { prose: (t: string) => '<p>' + t + '</p>', inline: (t: string) => t });
  assert.deepEqual(pages.map((p) => [p.kind, p.level]), [['volume', 0], ['part', 1], ['chapter', 2]]);
});

test('every look\'s stylesheet: no "+", no :first-child, no picture sized by max-width alone, no top margin in percent (B3, B4, B5)', () => {
  const looks = Kindle.STYLES.map((s) => s.values as Record<string, string>);
  // Every choice of every option once, on top of the plain look, with every picture set.
  Object.keys(Kindle.LOOK_OPTIONS).forEach((k) => Kindle.LOOK_OPTIONS[k].forEach(([v]) => looks.push({ ...Kindle.LOOK_DEFAULT, [k]: v, logo: 'l.png', heading_image: 'h.png', break_image: 'b.png', ornamentImage: 'yes' })));
  for (const l of looks) {
    const css = Kindle.CSS + Kindle.lookCss(l as never) + Kindle.assetCss([{ key: 'follow' }]);
    assert.doesNotMatch(css, /\+\s*[a-z.#]/i, 'a "+" selector');
    assert.doesNotMatch(css, /:first-child/);
    assert.doesNotMatch(css, /margin(?:-top)?:\s*\d+%/, 'a top margin in percent');
    for (const rule of css.match(/[^{}]*img[^{}]*\{[^}]*\}/g) || []) {
      if (/max-(?:width|height)/.test(rule)) assert.match(rule, /[{;]width:/, 'sized by max-width alone: ' + rule);
    }
  }
});

test('the file\'s details: the title with its subtitle, the author\'s role and sort name, accessibility (B6)', () => {
  const opf = text(epubFiles(book([['Words.']])).files, 'OEBPS/content.opf');
  assert.match(opf, /<dc:title>Quest Declined: A Level 99 Healer Retires to Farm<\/dc:title>/);
  assert.match(opf, /<dc:creator id="creator">Kyle Heath<\/dc:creator><meta refines="#creator" property="role" scheme="marc:relators">aut<\/meta><meta refines="#creator" property="file-as">Heath, Kyle<\/meta>/);
  assert.match(opf, /<package [^>]*prefix="schema: http:\/\/schema\.org\/"/);
  assert.match(opf, /<meta property="schema:accessibilityFeature">tableOfContents<\/meta>/);
  assert.match(opf, /<meta property="schema:accessibilityHazard">none<\/meta>/);
});

test('a scene break and a System screen never sit beside a drop cap (B7)', () => {
  assert.match(Kindle.CSS, /p\.break\{[^}]*clear:both;/);
  assert.match(Kindle.CSS, /div\.screen\{[^}]*clear:both;/);
});

// ------------------------------------------------------------------------------------------------ C: the look

test('every chapter gets its drop cap, also when it opens with a quote mark (C1)', () => {
  const openings = ['"Those are good looking rows," Cothbert called.', '\'Back to the farm work,\' he said.', '*"Ding!"* went the screen.', 'All around him, the woods.', '“Curly quotes,” she said.'];
  const made = epubFiles({ ...book(openings.map((o) => [o])), look: vellum() });
  openings.forEach((o, i) => {
    const ch = text(made.files, 'OEBPS/ch00' + (i + 1) + '.xhtml');
    assert.match(ch, /<span class="dropcap dc-[a-z]( dc-mark)?">/, o);
  });
  assert.match(text(made.files, 'OEBPS/ch001.xhtml'), /<p class="first"><span class="dropcap dc-t dc-mark">“T<\/span>hose are good/, 'the opening quote curls the opening way');
  assert.match(text(made.files, 'OEBPS/ch002.xhtml'), /<span class="dropcap dc-b dc-mark">‘B<\/span>ack/);
  assert.match(text(made.files, 'OEBPS/ch003.xhtml'), /<p class="first"><em><span class="dropcap dc-d dc-mark">“D<\/span>ing!”<\/em>/);
});

test('the vellum drop cap: Vellum\'s size and place on every reader, smaller on a Kindle, nudged by letter (C2)', () => {
  const css = Kindle.lookCss(vellum() as never);
  assert.match(css, /span\.dropcap\{float:left;font-size:550%;line-height:0\.6;margin-top:0\.07em;margin-right:0\.05em;font-family:Baskerville,serif;text-transform:uppercase;font-weight:normal;font-style:normal;\}/);
  assert.match(css, /@media amzn-kf8\{span\.dropcap\{font-size:300%;margin-right:0\.18em;margin-top:-0\.24em;\}/);
  assert.match(css, /span\.dropcap\.dc-a,span\.dropcap\.dc-e,[^{]*span\.dropcap\.dc-x\{margin-right:0\.1em;\}/);
  assert.match(css, /span\.dropcap\.dc-j,span\.dropcap\.dc-q\{line-height:0\.8;margin-top:-0\.02em;\}/);
  assert.match(css, /span\.dropcap\.dc-j\{margin-left:0\.15em;\}/);
});

test('the preview leaves the file\'s Kindle-only rules off on every screen, as Vellum\'s preview does (2026-12-20)', () => {
  const made = epubFiles({ ...book([['Words here.']]), look: vellum() });
  for (const screen of ['kindle', 'ipad'] as const) {
    const css = previewPage(made, 'ch001', 'light', 'small', screen)!.css;
    assert.doesNotMatch(css, /@media all\{span\.dropcap/);
    assert.match(css, /@media amzn-kf8\{/);
  }
  assert.ok(previewPage(made, 'nav', 'light', 'small'), 'the contents page shows');
});

test('small caps after a scene break: Vellum\'s six openings in Book 1 come out the same (C3)', () => {
  const after = ['Noon was the best time of day.', '*Chink!*', 'An hour later, Basil and Peppermint were venturing across the plains.',
    'The second problem was easier. Or at least, it was one.', 'Across the river, the first to notice was Meg.', 'A week passed, and the land made its natural shift.'];
  const want = ['<span class="lead">Noon was</span> the best', '<em><span class="lead">Chink!</span></em>', '<span class="lead">An hour later,</span> Basil',
    '<span class="lead">The second problem was easier.</span> Or at', '<span class="lead">Across the river,</span> the first', '<span class="lead">A week passed,</span> and the'];
  const made = epubFiles({ ...book(after.map((a) => ['First scene.', a])), look: vellum() });
  after.forEach((a, i) => assert.ok(text(made.files, 'OEBPS/ch00' + (i + 1) + '.xhtml').includes(want[i]), a));
  assert.match(Kindle.lookCss(vellum() as never), /span\.lead\{font-variant:small-caps;letter-spacing:0\.04em;\}/);
  // Nothing in small caps after the drop cap that opens a chapter, as in Vellum's chapter 1.
  assert.doesNotMatch(text(made.files, 'OEBPS/ch001.xhtml'), /dropcap[^<]*<\/span>[^<]*<span class="lead">/);
  // Other looks keep their four words.
  const quest = epubFiles({ ...book([['First.', 'Noon was the best time of day.']]), look: Kindle.STYLES.find((s) => s.key === 'quest')!.values as never });
  assert.match(text(quest.files, 'OEBPS/ch001.xhtml'), /<span class="lead">Noon was the best<\/span>/);
});

test('a teaser\'s second and third chapters get their drop caps too (C4)', () => {
  const html = Kindle.dress('<section class="teaser"><h2 class="teaser">B</h2>\n<h1 class="chapter"><span class="ctitle">A</span></h1>\n<p class="first">One.</p>\n<h1 class="chapter"><span class="ctitle">B</span></h1>\n<p class="first">Two.</p></section>', vellum() as never);
  assert.equal((html.match(/class="dropcap/g) || []).length, 2);
});

test('the vellum title page: all in capitals, BOOK 1 on its own line, the logo linked in place of the publisher\'s name (C5)', () => {
  const look = { ...vellum(), logo: 'kw-publishing-logo.jpg' };
  const html = Kindle.titlePage({ title: 'Quest Declined', subtitle: 'A Level 99 Healer Retires to Farm', series: 'Quest Declined', number: 1, author: 'Kyle Heath',
    publisher: 'KW Publishing', publisherUrl: 'http://www.kyleheath.com', logo: 'look-logo.jpg', look });
  assert.equal(html, '<section class="titlepage vellum" epub:type="titlepage"><div class="tblock"><h1>QUEST DECLINED</h1><p class="subtitle">A LEVEL 99 HEALER RETIRES TO FARM</p>' +
    '<p class="series">QUEST DECLINED</p><p class="position">BOOK 1</p></div><p class="author">KYLE HEATH</p>' +
    '<p class="logo"><span class="lw"><a class="pic" href="http://www.kyleheath.com"><img src="look-logo.jpg" alt="KW Publishing"/></a></span></p></section>');
  const css = Kindle.lookCss(look as never);
  assert.match(css, /section\.titlepage h1\{display:inline-block;font-family:Palatino[^}]*font-weight:bold;font-size:150%;[^}]*padding-bottom:0\.4em;border-bottom:1px solid rgb\(111,46,46\);\}/);
  assert.match(css, /section\.titlepage span\.lw\{display:inline-block;width:18\.25%;\}/);
  // Without a logo the publisher's name stays, in capitals.
  assert.match(Kindle.titlePage({ title: 'T', publisher: 'KW Publishing', look }), /<p class="publisher">KW PUBLISHING<\/p>/);
  // Other looks keep their own title page.
  assert.match(Kindle.titlePage({ title: 'Quest Declined', series: 'Quest Declined', number: 1 }), /<h1>Quest Declined<\/h1><p class="series">Quest Declined, Book One<\/p>/);
});

test('the vellum look justifies and hyphenates as the file does, with none in headings, and sets the copyright page at 90% (C6, C7)', () => {
  const v = vellum();
  assert.equal(v.hyphenation, 'auto');
  assert.equal(v.after_break, 'smallcaps');
  const css = Kindle.lookCss(v as never);
  assert.match(css, /p\{text-align:justify;-webkit-hyphenate-limit-lines:2;-webkit-hyphenate-limit-after:4;-webkit-hyphenate-limit-before:4;\}/);
  assert.match(css, /p\{-webkit-hyphens:auto;hyphens:auto;/);
  assert.match(css, /h1,h2,h3,h4,h5\{-webkit-hyphens:none;hyphens:none;/);
  assert.match(css, /section\.copyright\{font-size:90%;margin-top:2\.5em;\}/);
  // The link colour a reader sees in Vellum's file is its later rule, rgb(93,31,52): the same as the look's.
  assert.match(css, /a\{color:rgb\(93,31,52\);\}/);
  // The plain look does not justify.
  assert.doesNotMatch(Kindle.lookCss(Kindle.LOOK_DEFAULT as never), /justify/);
});

test('Amazon previewer view: its own pages, Bookerly everywhere, box-sizing ignored, only on that screen (2026-12-21)', () => {
  const made = epubFiles({ ...book([['Words here.']]), look: vellum() });
  const amazon = previewPage(made, 'ch001', 'light', 'small', 'amazon')!.css;
  assert.match(amazon, /body \*\{box-sizing:content-box !important;\}/);
  assert.match(amazon, /span\.dropcap[^{]*\{font-family:Bookerly/);
  assert.match(amazon, /font-size:28\.5px/);
  assert.doesNotMatch(previewPage(made, 'ch001', 'light', 'small', 'kindle')!.css, /content-box !important/);
  assert.notEqual(pagedFor('amazon'), pagedFor('kindle'));
  assert.match(pagedFor('amazon'), /margin:0 3\.4vw;/);
});
