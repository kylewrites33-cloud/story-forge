// The wall around Gull (2026-12-17), built like Pocket's (Kyle, 2026-11-21: "i feel comfident in the integrity of the
// main app, and just dont want to mess things up with a buggy entry point into it"). Gull saves through Sparrow's own
// saving system, so Kyle's words land the same way from either app; but Sparrow loads none of Gull, and Gull loads none
// of Sparrow's screens. These tests fail if the wall is broken:
// 1. nothing outside src/gull/ imports Gull's code, and Sparrow's page names none of it;
// 2. Gull loads nothing of Sparrow's screens or frame (src/ui, src/app) or of Pocket;
// 3. Gull never writes Sparrow's saved copy of the vault, so Sparrow's next open is exactly as it would be without Gull.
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
const isGull = (p: string) => /^src\/gull\//.test(rel(p));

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

test('nothing outside Gull imports its code, and Sparrow\'s page loads none of it', () => {
  const bad = walk(SRC).filter((f) => !isGull(f)).flatMap((f) => importsOf(f).filter(isGull).map((p) => rel(f) + ' imports ' + rel(p)));
  assert.deepEqual(bad, []);
  const main = graph(join(SRC, 'main.tsx'));
  assert.ok(main.has(join(SRC, 'ui', 'App.tsx')), 'the walk reaches the app');
  assert.deepEqual([...main].filter(isGull).map(rel), []);
  assert.doesNotMatch(readFileSync(join(ROOT, 'index.html'), 'utf8'), /src\/gull/);
});

test('Gull loads none of Sparrow\'s screens or frame, and none of Pocket', () => {
  const names = [...graph(join(SRC, 'gull', 'main.tsx'))].map(rel);
  assert.ok(names.includes('src/gull/BookScreen.tsx') && names.includes('src/vault/push.ts'), 'the walk reaches Gull\'s book and the saving system');
  assert.deepEqual(names.filter((n) => /^src\/(ui|app|pocket)\//.test(n) || /^src\/lib\/pocket/.test(n)), []);
  // Gull's page names only Gull's entry.
  assert.match(readFileSync(join(ROOT, 'gull', 'index.html'), 'utf8'), /src\/gull\/main\.tsx/);
});

test('Gull never writes Sparrow\'s saved copy of the vault', () => {
  const files = [...graph(join(SRC, 'gull', 'main.tsx'))].filter(isGull);
  assert.deepEqual(files.filter((f) => /writeSnapshot\(/.test(readFileSync(f, 'utf8'))).map(rel), []);
  // Its one way to save is the saving system's push, of saves it made itself.
  assert.deepEqual(files.filter((f) => /\.commit\s*\(/.test(readFileSync(f, 'utf8'))).map(rel), []);
});
