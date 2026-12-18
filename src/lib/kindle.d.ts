/** Types for kindle.js, the copy of sf.js's Kindle section. */
export interface KindleSection { place: 'front' | 'back'; title: string; body: string }
export interface KindlePage { id: string; label: string; html: string; kind: 'title' | 'matter' | 'chapter' }
export interface KindleBook { title: string; number: number | null; url: string }
export interface TitleInfo { title: string; subtitle?: string; series?: string; number?: number | null; author?: string; publisher?: string; logo?: string }
/** A look as the builder takes it: one value per choice, the style it started from, picture file names. */
export type KindleLook = Record<string, string>;
/** A file the look needs: where it is in the vault and the name it takes in the book. */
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
  FONT_DIR: string;
  ORNAMENT_FONT: { family: string; file: string };
  STYLES: KindleStyle[];
  lookOf(data: Record<string, unknown>): KindleLook;
  lookAssets(look: KindleLook | undefined, folder?: string): LookAsset[];
  lookReady(look: KindleLook | undefined, found: string[]): KindleLook;
  lookFiles(read: (LookAsset & { data: Uint8Array })[] | undefined): { name: string; data: Uint8Array; item: string }[];
  pictureName(key: string, file: string): string;
  chapterLabel(num: string | number, look?: KindleLook): string;
  breakHtml(look?: KindleLook): string;
  lookCss(look?: KindleLook): string;
  dress(html: string, look?: KindleLook): string;
  subtitleOf(title: string, data: Record<string, unknown>): string;
  titlePage(info: TitleInfo): string;
  matterSections(body: string): KindleSection[];
  mergeMatter(book: KindleSection[], series: KindleSection[]): KindleSection[];
  alsoBy(page: KindleSection, seriesName: string, books: KindleBook[], current: { title: string; url?: string }): KindleSection;
  bookMatter(bookBody: string, seriesBody: string, seriesName: string, books: KindleBook[], current: { title: string; url?: string }): KindleSection[];
  imageSize(bytes: Uint8Array | null): { width: number; height: number } | null;
  coverProblems(bytes: Uint8Array | null): string[];
  check(input: { pages: { label: string; html: string; kind: string }[]; matter: KindleSection[]; cover: Uint8Array | null; author: string }): { problems: string[]; good: string[] };
};
