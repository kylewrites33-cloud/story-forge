// Reads System/schema.json and answers the questions the screens ask of it.
import type { BoardDef, PropertyDef, Schema } from './types.ts';

export const SCHEMA_PATH = 'System/schema.json';
export const CONFIG_PATH = 'System/Config.md';

/** Parse the schema text. Throws an error whose message is a plain sentence. */
export function parseSchema(text: string): Schema {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error(SCHEMA_PATH + ' is not valid JSON: ' + (e as Error).message);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(SCHEMA_PATH + ' does not hold a schema object.');
  const s = raw as Partial<Schema>;
  if (typeof s.version !== 'number') throw new Error(SCHEMA_PATH + ' has no version number.');
  if (!s.types || typeof s.types !== 'object') throw new Error(SCHEMA_PATH + ' lists no note types.');
  for (const name of ['series', 'book', 'scene']) {
    if (!s.types[name]) throw new Error(SCHEMA_PATH + ' has no "' + name + '" type, and the app needs it.');
  }
  return { version: s.version, statuses: s.statuses || {}, common: s.common, types: s.types, boards: s.boards || {} };
}

/** A property's definition, from the type or from the properties every type shares. */
export function propDef(schema: Schema, type: string, key: string): PropertyDef | null {
  const def = schema.types[type];
  return (def && def.properties && def.properties[key]) || (schema.common && schema.common.properties && schema.common.properties[key]) || null;
}

/** The values an enum allows: a named status set, or a literal list. */
export function enumValues(schema: Schema, p: PropertyDef | null): string[] {
  if (!p || p.enum === undefined) return [];
  if (typeof p.enum === 'string') return schema.statuses[p.enum] || [];
  return p.enum.map(String);
}

/** The properties a board card shows for this type, in the schema's order. */
export function cardFields(schema: Schema, type: string): string[] {
  const def = schema.types[type];
  return (def && def.board && def.board.card) || ['title', 'status'];
}

/** The board a type opens on by default, with its key. */
export function defaultBoard(schema: Schema, type: string): { key: string; board: BoardDef } | null {
  const def = schema.types[type];
  const key = def && def.board && def.board.default;
  if (!key || !schema.boards[key]) return null;
  return { key, board: schema.boards[key] };
}

/** Every property of a note in display order: the type's own properties first, then shared ones, then anything else. */
export function propertyOrder(schema: Schema, type: string, data: Record<string, unknown>): string[] {
  const def = schema.types[type];
  const own = Object.keys((def && def.properties) || {});
  const common = Object.keys((schema.common && schema.common.properties) || {});
  const known = own.concat(common.filter((k) => own.indexOf(k) < 0));
  const extra = Object.keys(data).filter((k) => known.indexOf(k) < 0);
  return known.filter((k) => k in data).concat(extra);
}

/** The note types the app indexes: series and books, plus every type on a board of the given phase or earlier. */
export function indexedTypes(schema: Schema, phase: number): string[] {
  const out = ['series', 'book'];
  Object.values(schema.boards).forEach((b) => {
    if ((b.phase ?? 1) <= phase) b.types.forEach((t) => { if (out.indexOf(t) < 0 && schema.types[t]) out.push(t); });
  });
  return out;
}

/** Note types the writing screen reads beyond the boards: places, items and lore (names that light up in the text) and
 * the book's braindump (the Notes tab), each scene's notes (under its card), and the Writing Log's days (the Pomodoro
 * timer's count), and each chapter's beats. */
export const EXTRA_TYPES = ['place', 'item', 'lore', 'braindump', 'scene-notes', 'writing-day', 'chapter-beats', 'chapter-plan', 'chapter-scrap', 'chapter-changes'];
// Promises, threads and themes for the Promises board, the Plot Grid and the Themes heatmap.
EXTRA_TYPES.push('promise', 'thread', 'theme');
/** Notes to the Team, sessions and recipes (the Overview, Notes to the Team, Sessions and Recipes pages). */
EXTRA_TYPES.push('note', 'session', 'recipe');
// Progressions: where a codex note stands now, on its card (codexnow.ts).
EXTRA_TYPES.push('progression');
// Chapter title options for the Edit room's Chapter titles page (2026-10-29).
EXTRA_TYPES.push('chapter-titles');
// Front and back matter for the Kindle file (2026-11-04).
EXTRA_TYPES.push('book-matter');
// A series' look for its Kindle files (2026-11-14).
EXTRA_TYPES.push('book-look');
// A book's layout for its Kindle files: parts, prologue and epilogue, teasers (Gull, phase 3, 2026-12-18).
EXTRA_TYPES.push('book-layout');
// Kyle's choices from his phone, put in when the book is opened (Sparrow Pocket, 2026-11-21; src/vault/phone.ts).
EXTRA_TYPES.push('phone-choices');
// The book's sticky-notes board (2026-12-25; src/lib/stickies.ts).
EXTRA_TYPES.push('sticky-board');

/** Everything the app indexes: the boards' types and the writing screen's extra ones. */
export function appTypes(schema: Schema, phase: number): string[] {
  const out = indexedTypes(schema, phase);
  EXTRA_TYPES.forEach((t) => { if (schema.types[t] && out.indexOf(t) < 0) out.push(t); });
  return out;
}

/** Card text Kyle can change on a board: the card's one-line text properties and its blurb (pitch, summary, what a comp
 * proves). Never the title or ID (the file is named after them), nor who made it; a scene card also offers its status. */
export function editableFields(schema: Schema, type: string): string[] {
  const def = schema.types[type];
  if (!def) return [];
  const props = def.properties || {};
  const skip = ['title', 'id', 'type', 'source', 'status'];
  const keys = cardFields(schema, type).concat(['pitch', 'summary', 'proves']).filter((k, i, a) => a.indexOf(k) === i);
  const out = keys.filter((k) => skip.indexOf(k) < 0 && props[k] && props[k].type === 'string' && !props[k].computed);
  // Labels are a list, edited as one line with commas.
  if (type === 'scene' && props.labels) out.push('labels');
  if (type === 'scene' && props.status) out.push('status');
  return out;
}
