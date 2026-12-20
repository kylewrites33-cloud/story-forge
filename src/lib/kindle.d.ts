/** Types for kindle.js, the copy of sf.js's Kindle section. */
export interface KindleSection { place: 'front' | 'back'; title: string; body: string }
export interface KindlePage { id: string; label: string; html: string; kind: 'title' | 'matter' | 'chapter' | 'part' | 'teaser' | 'volume' }
/** A chapter as the builders take it (a manuscript's chapter). */
export interface KindleChapter { id?: string; num?: number | null; heading: string; parts: string[] }
export interface ChapterSetting { kind: string; subtitle: string; heading: 'shown' | 'hidden'; picture?: string }
export interface LayoutPart { name: string; starts: string; subtitle: string; body: string }
export interface LayoutTeaser { book: string; chapters: number; body: string }
/** A book's Book Layout note (Gull, phase 3): chapter settings by chapter_id, parts, teasers. */
export interface BookLayout { chapters: Record<string, ChapterSetting>; parts: LayoutPart[]; teasers: LayoutTeaser[] }
/** A body page as Kindle.arrange makes it. */
export interface ArrangedPage { id: string; label: string; html: string; type: string; kind: 'chapter' | 'part' | 'teaser' | 'volume'; level: number; chapterKind?: string }
/** The file's details from Book.md (2026-12-19). */
export interface BookMeta { language: string; isbn: string; contributors: { role: string; name: string }[]; problems: string[] }
/** One book of a box set (2026-12-19), as arrangeSet takes it. */
export interface BoxVolume { title: string; subtitle: string; number: number | null; chapters: KindleChapter[]; layout: BookLayout; folder?: string }
export interface PictureAsset { key: string; file: string; paths: string[]; name: string; type: string }
export interface KindleBook { title: string; number: number | null; url: string; data?: Record<string, unknown> }
/** The book whose pages are made: its store link, number and Book.md (for the fill-ins, 2026-12-19). */
export interface KindleCurrent { title: string; url?: string; number?: number | null; data?: Record<string, unknown> }
export interface TitleInfo { title: string; subtitle?: string; series?: string; number?: number | null; author?: string; publisher?: string; publisherUrl?: string; logo?: string; lang?: string; look?: Record<string, string> | null }
/** Words a writing mark leaves out of a chapter (Gull audit, 2026-12-19): Prose.dropped, with the chapter's label. */
export interface LeftOut { label: string; why: string; mark: string; words: number; text: string }
/** A look as the builder takes it: one value per choice, the style it started from, picture file names. */
export type KindleLook = Record<string, string>;
/** A file the look needs: where it is in the vault and the name it takes in the book. */
/** A scene cut into plain prose and Gull's blocks (phase 3b). */
export type Segment = { type: 'prose'; text: string } | { type: 'block'; kind: string; opt: string; text: string } | { type: 'page-break' } | { type: 'picture'; alt: string; file: string; size?: string; wrap?: string; caption?: string };
/** A store Gull makes a file for (phase 4): its key, its name, the Book.md property with a book's link there. */
export interface KindleStore { key: string; label: string; field: string; host: RegExp | null; suffix: string }
export interface LookAsset { key: string; path: string; name: string; type: string }
export interface KindleStyle { key: string; name: string; about: string; values: Record<string, string> }
export declare const Kindle: {
  smart(markup: string): string;
  CSS: string;
  LONG_SCREEN: number;
  numberWord(n: number): string;
  LOOK_OPTIONS: Record<string, [string, string][]>;
  LOOK_DEFAULT: Record<string, string>;
  LOOK_PICTURES: string[];
  FONTS: Record<string, { family: string; file: string; generic: string }>;
  /** The legible look's text font (2026-12-19): its faces as [file, style, weight]. */
  BODY_FONTS: Record<string, { family: string; generic: string; faces: [string, string, string][] }>;
  FONT_DIR: string;
  ORNAMENT_FONT: { family: string; file: string };
  /** Where the ornament pictures are (2026-12-19), one PNG per ornament. */
  ORNAMENT_DIR: string;
  /** The words the file writes itself, per language (2026-12-19). */
  LANG: Record<string, Record<string, string>>;
  langWords(lang?: string): Record<string, string> & { en: boolean };
  tocLabel(label: string, lang?: string): string;
  subheadLevel(opt: string): number;
  subheads(html: string, look?: KindleLook | null): { html: string; entries: { anchor: string; label: string; level: number }[] };
  STYLES: KindleStyle[];
  lookOf(data: Record<string, unknown>): KindleLook;
  lookAssets(look: KindleLook | undefined, folder?: string): LookAsset[];
  lookReady(look: KindleLook | undefined, found: string[]): KindleLook;
  lookFiles(read: (LookAsset & { data: Uint8Array })[] | undefined): { name: string; data: Uint8Array; item: string }[];
  pictureName(key: string, file: string): string;
  chapterLabel(num: string | number, look?: KindleLook, lang?: string): string;
  breakHtml(look?: KindleLook): string;
  lookCss(look?: KindleLook): string;
  dress(html: string, look?: KindleLook, lang?: string): string;
  subtitleOf(title: string, data: Record<string, unknown>): string;
  titlePage(info: TitleInfo): string;
  matterSections(body: string): KindleSection[];
  mergeMatter(book: KindleSection[], series: KindleSection[]): KindleSection[];
  alsoBy(page: KindleSection, seriesName: string, books: KindleBook[], current: { title: string; url?: string }): KindleSection;
  /** Words in braces each book fills in on a page of matter: [name, what it is]. */
  FILL_INS: [string, string][];
  fillValues(seriesName: string, books: KindleBook[], current: KindleCurrent, when?: Date): Record<string, string>;
  fillPage(page: KindleSection, values: Record<string, string>): KindleSection;
  bookMatter(bookBody: string, seriesBody: string, seriesName: string, books: KindleBook[], current: KindleCurrent, everyBody?: string, when?: Date): KindleSection[];
  PICTURE_SIZES: [string, string][];
  PICTURE_WRAPS: [string, string][];
  pictureBlock(opt: string, text: string): { alt: string; file: string; size: string; wrap: string; caption: string } | null;
  layoutPictureTexts(layout: BookLayout | null | undefined): string[];
  bookMeta(data: Record<string, unknown> | undefined): BookMeta;
  metaXml(meta: BookMeta | undefined, t: (s: string) => string): string;
  isbnOk(digits: string): boolean;
  boxOf(data: Record<string, unknown> | undefined): string[];
  arrangeSet(volumes: (BoxVolume | null)[], f: { prose: (text: string, firstClass?: string, flat?: boolean) => string; inline: (text: string) => string }, contents?: string): ArrangedPage[];
  boxProblems(titles: string[], volumes: (BoxVolume | null)[]): string[];
  /** The note of pages for every book (2026-12-19), at the top of the vault. */
  EVERY_MATTER: string;
  /** The follow-me services, in the icon font's order. */
  FOLLOW: { key: string; label: string; from: string; glyph: string }[];
  FOLLOW_FONT: { family: string; file: string };
  followService(name: string): { key: string; label: string; from: string; glyph: string } | null;
  followUrl(service: { key: string; from: string }, value: string): string;
  followItems(text: string): { name: string; service: string | null; value: string; url: string }[];
  assetCss(assets: { key: string }[] | undefined): string;
  withBookLinks(text: string, inline: (text: string) => string): string;
  shelfOf(books: { title: string; data: Record<string, unknown> }[], key?: string, series?: { name: string; data: Record<string, unknown> }[]): Record<string, string>;
  imageSize(bytes: Uint8Array | null): { width: number; height: number } | null;
  coverProblems(bytes: Uint8Array | null): string[];
  QUIET: RegExp;
  CHAPTER_KINDS: [string, string][];
  layoutOf(body: string): BookLayout;
  layoutText(layout: BookLayout): string;
  headingParts(heading: string): { num: string; title: string };
  arrange(chs: KindleChapter[], layout: BookLayout | undefined, teasers: ({ book: string; body: string; chapters: KindleChapter[] } | null)[] | undefined, f: { prose: (text: string, firstClass?: string, flat?: boolean) => string; inline: (text: string) => string }): ArrangedPage[];
  navList(entries: { href: string; label: string; level?: number }[], t: (s: string) => string, look?: Record<string, string> | null, lang?: string, visible?: boolean): string;
  /** A contents entry's label: the number apart in a numbered contents ("1. ", "Retired"). */
  navLabel(label: string, look?: Record<string, string> | null, lang?: string): { num: string; words: string };
  /** The Go To list (nav.xhtml's body), the contents page (contents.xhtml's body) and toc.ncx's points (Gull audit, 2026-12-19). */
  contents(toc: { href: string; label: string; level?: number }[], t: (s: string) => string, look: Record<string, string> | null | undefined, lang: string, at: { copyright?: string; first?: string }): { nav: string; page: string; ncx: string };
  /** The back pages together on one page, the first marked "top". */
  together(htmls: string[]): string;
  fullTitle(title: string, subtitle?: string): string;
  fileAs(author: string): string;
  creatorXml(author: string, t: (s: string) => string): string;
  a11yXml(pictures: boolean): string;
  packagePrefix(sm: { prefix: string }): string;
  /** A paragraph that is a scene break ("* * *", "#", a lone dash or tilde). */
  BREAK: RegExp;
  leftOut(chapters: { label: string; bodies: string[] }[], dropped: (body: string) => { why: string; mark: string; words: number; text: string }[]): { left: LeftOut[]; marked: string[] };
  leftOutProblems(left: LeftOut[] | undefined): string[];
  backGroups(pages: { title: string; body: string }[], look?: Record<string, string> | null): number[][];
  endPages(pages: { title: string; body: string }[], look?: Record<string, string> | null): number[];
  endOfBook(look: Record<string, string> | null | undefined, lang: string, htmls: string[]): string;
  lastChapter(pages: { kind: string }[]): number;
  picturePage(body: string): { alt: string; file: string } | null;
  pictureAssets(matter: KindleSection[], folders: string[], texts?: string[]): PictureAsset[];
  BLOCK_KINDS: string[];
  segments(text: string): Segment[];
  pictureFiles(text: string): string[];
  blockHtml(seg: Segment, f: { inline: (text: string) => string }): string;
  pictureHtml(pic: { alt: string; file: string }): string;
  check(input: { pages: { label: string; html: string; kind: string }[]; matter: KindleSection[]; cover: Uint8Array | null; author: string; pictures?: string[]; store?: string; dropped?: string[]; unlinked?: string[]; gaps?: string[]; box?: string[]; details?: string[]; left?: LeftOut[]; marked?: string[] }): { problems: string[]; good: string[] };
  STORES: KindleStore[];
  storeOf(key?: string): KindleStore;
  storeLink(data: Record<string, unknown> | undefined, key?: string): string;
  storeLinks(html: string, key?: string, shelf?: Record<string, string>): { html: string; dropped: string[]; unlinked: string[] };
  storeMeta(key: string | undefined, hasFonts: boolean): { prefix: string; meta: string };
  storeGaps(books: { title: string; url?: string; kindle?: string }[], current: { title: string }, key?: string): string[];
};
