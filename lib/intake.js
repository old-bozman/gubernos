// Task intake: the agent looks at every task the owner adds (or renames), once, a minute later on the Mac, and makes it
// complete instead of leaving it to buttons (2026-11-29 Alex: "when I add any task, run an agent to fill in the details,
// say what it added, and offer help"; and a task that is a choice should become a decision on its own). One quick-model
// call per task:
// - a clear choice ("UWV: decide about application, go/no") → a decision in 05_model/decisions/ (lib/model.js
//   createDecision) with the task's notes; the task becomes its next step, or is dropped with a link;
// - otherwise the empty fields it can tell from the words and the context: the project (the nearest container), the due
//   day when the words say one. Never over what the owner set. A log line says what was added and why, and what an
//   agent could do for it (▶ Do it on the card starts that).
// Tasks that already exist when this starts are only remembered (the weekly review catches old ones: vault
// 50_reviews/CLAUDE.md → "Tasks that are decisions"); agents' tasks, a decision's steps, repeats, lists and tasks made from
// an inbox proposal (already triaged) are left alone.
import fs from 'node:fs';
import path from 'node:path';
import { ask } from './llm.js';
import { listTasks, getTask, updateTask, dropTask, appendLog, findTaskFile, readDoc, writeDoc, localDate, listProjects, listGoals } from './vault.js';
import { context } from './triage.js';
import { createDecision, listDecisions, listContainers } from './model.js';
import { profile } from './config.js';

const DATA = process.env.GUBERNOS_DATA_DIR || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
const SEEN = path.join(DATA, 'decision-check.json'); // task id → the title last checked
let busy = false;

const load = () => { try { return JSON.parse(fs.readFileSync(SEEN, 'utf8')); } catch { return null; } };
const save = (m) => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(SEEN, JSON.stringify(m)); };

const system = () => `You look at one task ${profile().name} just added to the task list, to complete it. Two jobs.
1. Is it a decision rather than an action? A decision: the task is a choice still to be made — "decide…", "go/no", "X or Y?", "should I…?", "решить…", "выбрать…", "стоит ли…". The work is choosing, not doing. Research, preparing, asking someone or doing what was decided are actions. When unsure, it is an action.
   For a decision: question (the choice as one question, in the task's language), slug (short English kebab-case, 3–5 words), options (2–4 {label, text}; for go/no "Go" and "No"), missing (what is still unknown, from the notes, or ""), next_action (the next physical step toward deciding, verb first, in the task's language, if the notes make one clear; else null).
2. For an action, what is missing that the words and the context make clear:
   - project: the slug of the container it belongs to (project, goal, commitment, want, decision, issue) from the list, only when the task has none and the match is clear; else null.
   - due: YYYY-MM-DD only when the task has no due and the words say or clearly imply a day ("by Friday", "tomorrow", "before the trip on the 12th"); else null. Never in the past.
   - note: one short line in English saying what you added and why ("Project: Peoplos — it's about the onboarding demo"), or "" when you added nothing.
   - help: one short line in English, only when an AI agent could really do this task or a clear part of it on its own (research, a draft, a comparison, preparing a document), saying what it would do; else null. Not for errands, calls or anything only ${profile().name} can do.
Use only what the task, its notes and the context say; invent nothing.`;

export const SCHEMA = {
  type: 'object', required: ['decision'],
  properties: {
    decision: { type: 'boolean' }, question: { type: ['string', 'null'] }, slug: { type: ['string', 'null'] },
    options: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, text: { type: 'string' } }, required: ['label'] } },
    missing: { type: ['string', 'null'] }, next_action: { type: ['string', 'null'] },
    project: { type: ['string', 'null'] }, due: { type: ['string', 'null'] }, note: { type: ['string', 'null'] }, help: { type: ['string', 'null'] },
  },
};

export async function check(t) {
  const notes = t.body.replace(/<!--[\s\S]*?-->/g, '').replace(/^##\s+(Chat|Agent log)[\s\S]*?(?=^## |(?![\s\S]))/gm, '').trim().slice(0, 3000);
  let ctx = '';
  try { ctx = context(); } catch { /* no model files yet */ }
  const { output: o } = await ask({ system: system(), schema: SCHEMA, prompt: `${ctx}

Task: ${t.title}
Project: ${t.project || '(none)'} · Due: ${t.due || '(none)'} · Priority: ${t.priority}
Notes:
${notes || '(none)'}` });
  return o || null;
}

// An action: fill what's empty and say so. → the fields set ({} when nothing)
export function complete(t, o) {
  const slugs = new Set([...listProjects().filter((p) => p.status === 'active').map((p) => p.slug), ...listGoals().filter((g) => g.status !== 'done').map((g) => g.slug), ...listContainers().filter((c) => !c.archived).map((c) => c.slug)]);
  const patch = {};
  if (!t.project && o.project && slugs.has(o.project)) patch.project = o.project;
  if (!t.due && /^\d{4}-\d{2}-\d{2}$/.test(o.due || '') && o.due >= localDate()) patch.due = o.due;
  if (Object.keys(patch).length) updateTask(t.id, patch);
  const note = Object.keys(patch).length ? String(o.note || '').trim() : '', help = String(o.help || '').trim();
  const line = [note, help ? `I can help: ${help} (▶ Do it)` : ''].filter(Boolean).join(' ');
  if (line) appendLog(t.id, 'gubernos', line);
  return patch;
}

// The task → a decision; returns the decision's slug.
export function convert(t, o) {
  const d = createDecision({
    question: o.question, slug: o.slug, about: t.project ? [t.project] : [], options: o.options || [], missing: o.missing || '',
    decide_by: t.due || null, note: `${localDate()} · Gubernos made this from the task "${t.title}" ([[${t.id}]]): it is a choice, not an action.${t.body.trim() ? ' The task\'s notes are there.' : ''}`,
  });
  const next = String(o.next_action || '').trim();
  if (next) {
    updateTask(t.id, { title: next, project: d.slug });
    const { file } = findTaskFile(t.id), { doc, body } = readDoc(file);
    doc.set('source', 'decision');
    writeDoc(file, doc, body);
    appendLog(t.id, 'gubernos', `This was "${t.title}", a choice: it is the decision [[${d.slug}]] now, and this task its next step.`);
  } else {
    appendLog(t.id, 'gubernos', `A choice, not an action: moved to the decision [[${d.slug}]].`);
    dropTask(t.id);
  }
  return d.slug;
}

// New tasks and renamed ones, one at a time; the first run only remembers what is there.
export async function sweep() {
  if (busy) return [];
  busy = true;
  const done = [];
  try {
    const open = listTasks().filter((t) => t.status !== 'done');
    let seen = load();
    if (!seen) { save(Object.fromEntries(open.map((t) => [t.id, t.title]))); return []; }
    for (const t of open) {
      if (seen[t.id] === t.title) continue;
      if (Date.now() - (t.mtime || 0) < 20000) continue; // still being typed or edited: the next minute
      seen[t.id] = t.title; save(seen); // checked once per title, whatever the answer
      // agents' tasks, a decision's own steps, repeats and lists are actions by nature
      // agents' tasks, a decision's own steps, repeats, lists and tasks made from an inbox proposal are complete already
      if (t.assigned === 'agent' || ['decision', 'agent', 'email'].includes(t.source) || t.recurrence || t.checklist || decisions().has(t.project)) continue;
      try {
        const o = await check(getTask(t.id));
        if (!o) continue;
        if (o.decision && o.question) {
          const slug = convert(getTask(t.id), o);
          if (o.next_action) { seen[t.id] = String(o.next_action).trim(); save(seen); } // its new title isn't a new task
          console.log(`[intake] ${t.id} → decision ${slug}`);
          done.push({ task: t.id, decision: slug });
        } else {
          const patch = complete(getTask(t.id), o);
          if (Object.keys(patch).length || o.help) { console.log(`[intake] ${t.id} → ${JSON.stringify(patch)}${o.help ? ' + help' : ''}`); done.push({ task: t.id, ...patch }); }
        }
      } catch (e) { console.error(`[intake] ${t.id}: ${e.message}`); }
    }
  } finally { busy = false; }
  return done;
}

const decisions = () => { try { return new Set(listDecisions().map((d) => d.slug)); } catch { return new Set(); } };
