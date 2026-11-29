// A task that is really a choice ("UWV: decide about application, go/no") becomes a decision, by the agent, not by a
// button (2026-11-29 Alex: the agent that looks at a task when it is created or renamed should see it's a decision and
// move it). On the Mac, a minute after a task appears or its title changes: one quick-model check. A clear choice →
// a decision in 05_model/decisions/ (lib/model.js createDecision) with the task's notes; the task becomes the
// decision's next action when there is a concrete step, else it is dropped with a link. A log line in both.
// Tasks that already exist when this starts are only remembered (the weekly review catches old ones: vault
// 50_reviews/CLAUDE.md → "Tasks that are decisions"), and tasks made by the decision flow or for agents are left alone.
import fs from 'node:fs';
import path from 'node:path';
import { ask } from './llm.js';
import { listTasks, getTask, updateTask, dropTask, appendLog, findTaskFile, readDoc, writeDoc, localDate } from './vault.js';
import { createDecision, listDecisions } from './model.js';
import { profile } from './config.js';

const DATA = process.env.GUBERNOS_DATA_DIR || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
const SEEN = path.join(DATA, 'decision-check.json'); // task id → the title last checked
let busy = false;

const load = () => { try { return JSON.parse(fs.readFileSync(SEEN, 'utf8')); } catch { return null; } };
const save = (m) => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(SEEN, JSON.stringify(m)); };

const system = () => `You look at one task in ${profile().name}'s task list and say whether it is a decision rather than an action.
A decision: the task is a choice still to be made — "decide…", "go/no", "X or Y?", "should I…?", "решить…", "выбрать…", "стоит ли…". The work is choosing, not doing.
An action: anything to do, including research, preparing, asking someone, or doing what was already decided. "Research X" is an action; "Decide whether to X" is a decision. When unsure, it is an action.
For a decision:
- question: the choice as one question, in the task's language ("Apply for WW at UWV now: go or no?").
- slug: a short English kebab-case name for the file (3–5 words).
- options: 2–4 options, each {label: a few words, text: one line}; for go/no, "Go" and "No".
- missing: what is still unknown to decide, from the notes (one or two lines), or "".
- next_action: the next physical step toward deciding, verb first, in the task's language, if the notes make one clear (get a document, ask someone); else null.
Use only what the task says; invent nothing.`;

export const SCHEMA = {
  type: 'object', required: ['decision'],
  properties: {
    decision: { type: 'boolean' }, question: { type: ['string', 'null'] }, slug: { type: ['string', 'null'] },
    options: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, text: { type: 'string' } }, required: ['label'] } },
    missing: { type: ['string', 'null'] }, next_action: { type: ['string', 'null'] },
  },
};

export async function check(t) {
  const notes = t.body.replace(/<!--[\s\S]*?-->/g, '').replace(/^##\s+(Chat|Agent log)[\s\S]*?(?=^## |(?![\s\S]))/gm, '').trim().slice(0, 3000);
  const { output: o } = await ask({ system: system(), prompt: `Task: ${t.title}\n${t.project ? `Project: ${t.project}\n` : ''}Notes:\n${notes || '(none)'}`, schema: SCHEMA });
  return o?.decision && o.question ? o : null;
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
      if (t.assigned === 'agent' || t.source === 'decision' || t.recurrence || t.checklist || decisions().has(t.project)) continue;
      try {
        const o = await check(getTask(t.id));
        if (!o) continue;
        const slug = convert(getTask(t.id), o);
        if (o.next_action) { seen[t.id] = String(o.next_action).trim(); save(seen); } // its new title isn't a new task
        console.log(`[decision-check] ${t.id} → decision ${slug}`);
        done.push({ task: t.id, decision: slug });
      } catch (e) { console.error(`[decision-check] ${t.id}: ${e.message}`); }
    }
  } finally { busy = false; }
  return done;
}

const decisions = () => { try { return new Set(listDecisions().map((d) => d.slug)); } catch { return new Set(); } };
