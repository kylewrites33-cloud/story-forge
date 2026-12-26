// The wall around Crow, the study app (2026-12-26, after an outside audit noted Pocket and Gull had one and Crow did
// not). Crow reads the vault's Studies and saves through Sparrow's own saving system; Sparrow loads none of Crow, and
// Crow loads none of Sparrow's screens or frame, of Pocket or of Gull. It also keeps its copy of the studies out of the
// device's small store, which Sparrow's unsaved words share.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const rel = (p: string) => relative(ROOT, p).split('\\').join('/');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx|js)$/.test(f) ? [p] : [];
  });
}
const isCrow = (p: string) => /^src\/study\//.test(rel(p));

function importsOf(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const out: string[] = [];
  const re = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const spec = m[1] || m[2] || m[3];
    if (!spec.startsWith('.')) continue;
    out.push(resolve(dirname(file), spec));
  }
  return out.filter((p) => existsSync(p) && /\.(ts|tsx|js)$/.test(p));
}

function graph(entry: string): Set<string> {
  const seen = new Set<string>();
  const todo = [entry];
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    importsOf(f).forEach((p) => todo.push(p));
  }
  return seen;
}

test('nothing outside Crow imports its code, and Sparrow\'s page loads none of it', () => {
  const bad = walk(SRC).filter((f) => !isCrow(f)).flatMap((f) => importsOf(f).filter(isCrow).map((p) => rel(f) + ' imports ' + rel(p)));
  assert.deepEqual(bad, []);
  assert.deepEqual([...graph(join(SRC, 'main.tsx'))].filter(isCrow).map(rel), []);
});

test('Crow loads none of Sparrow\'s screens or frame, of Pocket or of Gull', () => {
  const crow = graph(join(SRC, 'study', 'main.tsx'));
  assert.ok(crow.has(join(SRC, 'study', 'StudyApp.tsx')), 'the walk reaches Crow');
  assert.deepEqual([...crow].map(rel).filter((p) => /^src\/(ui|app|pocket|gull)\//.test(p) || /^src\/lib\/pocket/.test(p)), []);
});

test('Crow keeps its copy of the studies in the large store, never the small one', () => {
  const text = readFileSync(join(SRC, 'study', 'StudyApp.tsx'), 'utf8');
  assert.match(text, /writeKept\('study:'/);
  // The old place is only ever read and emptied.
  assert.doesNotMatch(text, /writePref\(OLD_CACHE \+ key, (?!null\))/);
});
