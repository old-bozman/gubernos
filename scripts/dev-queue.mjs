#!/usr/bin/env node
// The dev session's queue (AGENTS.md → Dev session): waits until a task is queued for the dev agent
// (assigned: agent, agent: dev, agent_state: queued), prints them oldest first and exits — run it in the background and
// take the tasks when it ends. While it waits it marks the session alive in data/dev-session.json. It also ends on pull
// requests labelled local-check: a cloud session's hand-over for the check on this Mac (.claude/skills/blind-review, step 5).
//   node scripts/dev-queue.mjs          wait for the queue
//   node scripts/dev-queue.mjs --now    print what's queued now (maybe nothing) and exit
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { PORT } from '../lib/config.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const BEAT = path.join(process.env.DEV_FALLBACK_DATA || path.join(ROOT, 'data'), 'dev-session.json'); // a test points it elsewhere
const once = process.argv.includes('--now');
const REPOS = ['gubernos', 'gubernos-ios', 'gubernos-site'].map((r) => `old-bozman/${r}`);
const PRS_EVERY = 5 * 60_000;

async function queued() {
  const r = await fetch(`http://127.0.0.1:${PORT}/api/state`);
  if (!r.ok) throw new Error(`state ${r.status}`);
  const { tasks } = await r.json();
  return tasks.filter((t) => t.assigned === 'agent' && t.agent === 'dev' && t.agent_state === 'queued' && t.status !== 'done')
    .sort((a, b) => a.id.localeCompare(b.id));
}

// The label is the state: it comes off after the answer, so a check cut off by a restart is printed again. Only the owner's
// own pull requests: the steps in the description are run on this Mac, and anyone can open one in a public repo.
// a repo that can't be read (no network, gh signed out) is said and skipped: the tasks still come
async function localChecks() {
  const found = await Promise.all(REPOS.map(async (repo) => {
    try {
      const { stdout } = await promisify(execFile)('gh', ['api', `repos/${repo}/issues?labels=local-check&state=open`], { timeout: 30_000 });
      return JSON.parse(stdout).filter((i) => i.pull_request && i.author_association === 'OWNER').map((i) => `${i.html_url} | ${i.title} [local-check]`);
    } catch (e) { console.error(`${repo}: pull requests not read: ${e.message.split('\n')[0]}`); return []; }
  }));
  return found.flat();
}

let prsAt = 0;
for (;;) {
  try { fs.writeFileSync(BEAT, JSON.stringify({ at: new Date().toISOString(), pid: process.pid })); } catch { /* data/ missing */ }
  let q = [];
  try { q = await queued(); } catch (e) { if (once) { console.error(e.message); process.exit(1); } }
  let prs = [];
  if (Date.now() - prsAt > PRS_EVERY) { prsAt = Date.now(); prs = await localChecks(); }
  if (q.length || prs.length || once) {
    for (const t of q) console.log(`${t.id} | ${t.title}${(t.labels || []).length ? ` [${t.labels.join(', ')}]` : ''}`);
    for (const p of prs) console.log(p);
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 20_000));
}
