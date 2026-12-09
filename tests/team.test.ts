import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSchema } from '../src/lib/schema.ts';
import { PHASE } from '../src/lib/sync.ts';
import {
  agentName, bringsInOf, buildTeam, firstSentence, history, journalEntries, keptLabel, lastUsedLabel, lessonsOf, memberStats,
  saveHistory, skillLabel, sortMembers, teamFiles
} from '../src/lib/team.ts';
import { buildIndex } from '../src/lib/vault-index.ts';
import { DEMO, demoSchemaText, FsSource, hasVault, VAULT } from './helpers.ts';

test('names in plain words', () => {
  assert.equal(agentName('story-specialist'), 'Story Specialist');
  assert.equal(skillLabel('kdp-packaging'), 'KDP packaging');
  assert.equal(skillLabel('save-the-cat'), 'Save the cat');
  assert.equal(firstSentence('Creative lead. Use proactively for premise.'), 'Creative lead.');
});

test('journal entries come from dated headings, whatever their level and separator', () => {
  const text = '# Writer: journal\n\nAppend-only.\n\n## Migrated, 2026-10-17\n\n### 2026-10-12 · Writers Room — Premise\n- Tried: a pitch.\n\n## 2026-10-17 · Draft S-044\n- Tried: three scenes.\n\n### 2026-10-16 (night) — Planning, round four\nline\n';
  const e = journalEntries(text, 'Writer');
  assert.deepEqual(e.map((x) => [x.date, x.title]), [['2026-10-12', 'Writers Room — Premise'], ['2026-10-17', 'Draft S-044'], ['2026-10-16', 'Planning, round four']]);
  assert.equal(e[1].text, '- Tried: three scenes.');
  assert.equal(e[0].who, 'Writer');
});

test('lessons are the list under Lessons, not the Archive', () => {
  assert.deepEqual(lessonsOf('# M\n\nFormat: `- [L-001]`\n\n## Lessons\n- [L-001] one\n- [L-002] two\n\n## Archive\n- [L-000] old\n'), ['[L-001] one', '[L-002] two']);
  assert.equal(bringsInOf('# Draft\n\n- **Agents**: Writer (draft), `beta-reader`.\n'), 'Writer (draft), beta-reader.');
});

test('the demo vault has a team, skills with who loads them, and history', async () => {
  const src = new FsSource(DEMO);
  const { files } = await src.tree();
  assert.ok(teamFiles(files).length > 10);
  const schema = parseSchema(demoSchemaText());
  const index = await buildIndex({ schema, files, read: (p, s) => src.read(p, s), phase: PHASE });
  const team = buildTeam(index.team);
  assert.equal(team.members.length, 8);
  assert.equal(team.members[0].name, 'Story Specialist', 'Leadership comes first');
  const writer = team.members.find((m) => m.slug === 'writer')!;
  assert.equal(writer.team, 'Writing');
  assert.deepEqual(writer.skills.slice(0, 2), ['anti-slop', 'style-fingerprint']);
  assert.match(writer.role, /one hand on the prose/);
  assert.match(team.workflow, /# Workflow 1\.1/, 'the demo vault carries the workflow');
  assert.equal(writer.lessons.length, 2);
  assert.equal(writer.journal[0].date, '2026-10-02');
  const antiSlop = team.skills.find((s) => s.name === 'anti-slop')!;
  assert.ok(['Line Editor', 'Writer'].every((n) => antiSlop.agents.indexOf(n) >= 0));
  assert.equal(team.skills.find((s) => s.name === 'draft')!.agents.length, 0);
  const contrarian = team.members.find((m) => m.slug === 'contrarian')!;
  assert.ok(memberStats(contrarian, index, schema).ideas >= 1, 'proposals with the agent as source count as its ideas');
  const all = history(team, index, ([{ commit: 'a', date: '2026-12-03T10:00:00Z', message: 'x', agent: 'Writer' }, { commit: 'b', date: '2026-10-04T10:00:00Z', message: 'Kyle', agent: '' }]));
  assert.equal(saveHistory([{ commit: 'b', date: '2026-10-04', message: 'Kyle', agent: '' }]).length, 0);
  assert.equal(all[0].kind, 'save');
  assert.ok(all.every((e) => e.title !== 'Kyle'));
  assert.deepEqual(sortMembers(team.members, {}, 'az').map((m) => m.name)[0], 'Beta Reader');
  // A second sync reuses unchanged team files.
  src.reads = [];
  await buildIndex({ schema, files, read: (p, s) => src.read(p, s), previous: index, phase: PHASE });
  assert.ok(!src.reads.some((p) => p.startsWith('.claude/')));
});

test('kept share and last used read plainly', () => {
  assert.equal(keptLabel({ ideas: 3, kept: 1, decided: 2, lastUsed: '' }), '50%');
  assert.equal(keptLabel({ ideas: 3, kept: 0, decided: 0, lastUsed: '' }), '—');
  const now = new Date(2026, 9, 18, 10);
  assert.equal(lastUsedLabel('2026-10-18', now), 'today');
  assert.equal(lastUsedLabel('2026-10-17T22:00:00Z'.slice(0, 10), now), 'yesterday');
  assert.equal(lastUsedLabel('2026-10-14', now), '4 days ago');
  assert.equal(lastUsedLabel('', now), 'never');
});

test('the vault beside this repository: every agent has a team and every skill an entry', { skip: !hasVault }, async () => {
  const src = new FsSource(VAULT);
  const { files } = await src.tree();
  const texts: Record<string, { sha: string; text: string }> = {};
  for (const f of teamFiles(files)) texts[f.path] = { sha: f.sha, text: await src.read(f.path, f.sha) };
  const team = buildTeam(texts);
  assert.ok(team.members.length >= 8);
  assert.ok(team.skills.length >= 40);
  for (const m of team.members) for (const s of m.skills.concat(m.skillsOnCall)) assert.ok(team.skills.some((k) => k.name === s), m.name + ' loads a skill the vault does not have: ' + s);
});

test('a skill on call shows under its agent, apart from the skills it loads every time', () => {
  const agent = '---\nname: story-specialist\ndescription: Lead.\nskills: [lean-team]\nskills_on_call: [outline, lean-team]\n---\nBody\n';
  const skill = (n: string) => ({ sha: n, text: '---\nname: ' + n + '\ndescription: ' + n + '.\n---\n# ' + n + '\n' });
  const team = buildTeam({
    '.claude/agents/story-specialist.md': { sha: 'a', text: agent },
    '.claude/skills/lean-team/SKILL.md': skill('lean-team'),
    '.claude/skills/outline/SKILL.md': skill('outline'),
    '.claude/skills/draft/SKILL.md': skill('draft')
  });
  const by = (n: string) => team.skills.find((s) => s.name === n)!;
  assert.deepEqual(team.members[0].skillsOnCall, ['outline', 'lean-team']);
  assert.deepEqual([by('lean-team').agents, by('lean-team').onCall], [['Story Specialist'], []]);
  assert.deepEqual([by('outline').agents, by('outline').onCall], [[], ['Story Specialist']]);
  assert.deepEqual([by('draft').agents, by('draft').onCall], [[], []]);
});
