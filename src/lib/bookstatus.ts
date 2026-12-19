// Where each book is, for the Books page (Kyle, 2026-11-05: "wouldnt continue where you left off for QD2 recognize the
// phase im in, and then take me to the draft 2 editing mode at my most recent chapter? ... Maybe that area should
// recognize what mode we're in, and give a progress % based on how much of the current stage has been completed?").
// One answer per book: the stage it is in, how much of that stage is done, and the scene to open to carry on.
import { workingNumber } from './bookdrafts.ts';
import { CHANGES_TYPE, chapterChanges, parseChanges } from './changes.ts';
import type { Recent } from './home.ts';
import { toNumber } from './links.ts';
import { chaptersDone, storyScenes } from './overview.ts';
import { rewriteDone, rewriteFor, rewriteProgress } from './rewrite.ts';
import { propText } from './props.ts';
import type { BookEntry, NoteRecord, VaultIndex } from './types.ts';

export type BookPhase = 'planning' | 'writing' | 'rewrite' | 'changes' | 'publishing' | 'published';

export interface BookStatus {
  phase: BookPhase;
  /** The stage in plain words: "Draft 2: the rewrite", named by the draft being made (Kyle, 2026-11-12). */
  stage: string;
  /** How much of that stage is done, 0 to 100; null when there is nothing to count. */
  percent: number | null;
  /** In the changes stage: every change in the book Kyle has decided, earlier drafts' included. */
  decided?: number;
  /** What the percent counts: "2 of 37 chapters through". */
  detail: string;
  /** Still being worked on: shown under Continue where you left off. */
  active: boolean;
  /** The scene to open to carry on, or null for the book's own page. */
  go: string | null;
  /** The words on the button. */
  goLabel: string;
  /** When Kyle last opened a scene of this book on this device. */
  at: string | null;
}

/** The workflow stage a book without prose is in, worked out by the caller from the workflow (Flow's currentStage). */
export interface PlanningStage { name: string; done: number; total: number }

const pct = (done: number, total: number) => (total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null);
const chapterOf = (n: NoteRecord | undefined) => (n ? toNumber(n.data.chapter) : null);

/** Where the book is and where to pick up. `recent` is the device's list of scenes Kyle opened, newest first. */
export function bookStatus(index: VaultIndex, book: BookEntry, recent: Recent[], planning: PlanningStage | null = null, activeFolder = ''): BookStatus {
  const note = index.notes[book.path];
  const stageName = String((note && note.data.stage) || book.stage || '');
  const scenes = storyScenes(index, book);
  const last = recent.find((r) => scenes.some((s) => s.path === r.path)) || null;
  const lastNote = last ? index.notes[last.path] : undefined;
  const at = last ? last.at : null;

  if (/^(done|published|live)$/i.test(stageName)) {
    return { phase: 'published', stage: 'Published', percent: 100, detail: '', active: false, go: null, goLabel: 'Open the book', at };
  }

  // Editing is over once the book moves to publishing (Kyle, 2026-11-22, on Doctor's Orders: "there is no draft 5.
  // doctors orders editing is commplete"): a Writer's rewrite he never marked through, or the saved drafts, no longer
  // make the book look as though another draft is under way.
  if (/^publish$/i.test(stageName)) {
    return { phase: 'publishing', stage: 'Getting it published', percent: null, detail: '', active: true, go: null, goLabel: 'Open the book', at };
  }

  const working = workingNumber(book.drafts || []);

  // Draft 2: Kyle's pass through the Writer's rewrite, chapter by chapter ("Done with this chapter").
  const through = rewriteDone(note ? { data: note.data as Record<string, unknown> } : null);
  const rw = rewriteProgress(book.rewrite || [], scenes, through);
  if (rw.done > 0 && rw.through < rw.total) {
    const lastCh = chapterOf(lastNote);
    // The last chapter he opened, unless he already called it through and has moved on: then the next one.
    const here = lastNote && lastCh != null && through.indexOf(lastCh) < 0 && rewriteFor(book.rewrite || [], lastNote) ? lastNote.path : null;
    return {
      phase: 'rewrite', stage: 'Draft ' + Math.max(2, working) + ': the rewrite',
      percent: pct(rw.through, rw.total), detail: rw.through + ' of ' + rw.total + ' chapters through',
      active: true, go: here || rw.next || rw.first, goLabel: 'Keep editing', at
    };
  }

  // Later drafts: the team's changes waiting on the page for Accept or Reject. Only once a draft has been saved: in a
  // first draft, change cards are fixes to chapters already written while Kyle is still writing, and the book is still
  // in writing (Kyle, 2026-12-03: "The Sparrow app accidentally marked writing as 100% complete for [Quest Declined] 3
  // when I asked the story specialist to put in some cards").
  const first = (ch: number) => { const s = scenes.find((x) => chapterOf(x) === ch); return s ? s.path : null; };
  const waiting = working > 1 ? chapterChanges(index.notes, book.folder, first).filter((c) => c.open > 0) : [];
  if (waiting.length) {
    let all = 0, open = 0;
    Object.values(index.notes).forEach((n) => {
      if (n.type !== CHANGES_TYPE || !n.path.startsWith(book.folder + '/')) return;
      const list = parseChanges(n.body).changes;
      all += list.length;
      open += list.filter((c) => c.status === 'open').length;
    });
    const lastCh = chapterOf(lastNote);
    const here = lastNote && waiting.some((c) => c.chapter === lastCh) ? lastNote.path : null;
    const stage = 'Draft ' + working + ': changes';
    // Count only this draft's changes: the book note keeps how many were already decided when the pass began
    // (`editing_pass_base`), so the earlier drafts' decided changes do not make the pass look nearly done (Kyle, 2026-11-12).
    const base = note && propText(note, 'editing_pass') === stage ? toNumber(note.data.editing_pass_base) : null;
    const from = base != null && base >= 0 && base < all ? base : 0;
    return {
      phase: 'changes', stage, decided: all - open,
      percent: pct(all - open - from, all - from), detail: open + (open === 1 ? ' change' : ' changes') + ' waiting in ' + waiting.length + (waiting.length === 1 ? ' chapter' : ' chapters'),
      active: true, go: here || waiting[0].path, goLabel: 'Keep editing', at
    };
  }

  // Writing: progress counts only chapters Kyle marked done (Kyle, 2026-10-22), as chapters done out of every chapter
  // planned, never words against the word target (Kyle, 2026-12-14: "When we judge the percentage completed in draft 1,
  // I want it to be based on the number of chapters").
  const prose = scenes.filter((s) => /\w/.test(s.body));
  if (prose.length) {
    const done = chaptersDone(scenes, working === 1);
    const percent = pct(done.done, done.chapters);
    return {
      phase: 'writing', stage: working === 1 ? 'Draft 1: writing' : 'Draft ' + working,
      percent, detail: done.done + ' of ' + done.chapters + (done.chapters === 1 ? ' chapter' : ' chapters') + ' done',
      active: !!last || book.folder === activeFolder, go: lastNote ? lastNote.path : prose[prose.length - 1].path, goLabel: 'Keep writing', at
    };
  }

  return {
    phase: 'planning', stage: planning ? 'Planning: ' + planning.name : 'Planning',
    percent: planning ? pct(planning.done, planning.total) : null,
    detail: planning && planning.total ? planning.done + ' of ' + planning.total + ' steps kept' : '',
    active: !!last || book.folder === activeFolder, go: null, goLabel: 'Open the plan', at
  };
}

/** The books to offer under Continue where you left off: one card per book still being worked on, the one opened last first. */
export function continueBooks(statuses: { book: BookEntry; status: BookStatus }[], max = 3): { book: BookEntry; status: BookStatus }[] {
  return statuses.filter((s) => s.status.active)
    .sort((a, b) => (b.status.at || '').localeCompare(a.status.at || ''))
    .slice(0, max);
}
