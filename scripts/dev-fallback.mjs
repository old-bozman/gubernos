#!/usr/bin/env node
// The dev queue's fallback (AGENTS.md → Dev session), run by launchd every 10 minutes (com.alex.gubernos.dev-watch): when
// tasks are queued for the dev agent and no Claude Code session is watching the queue (scripts/dev-queue.mjs's heartbeat
// in data/dev-session.json is older than 90 s), it starts a headless Claude Code run to take them, one run at a time.
// Why: the session's own watcher is a background shell, and every Claude Code restart (updates: five in the week to
// 2026-11-29) kills it; the session then sleeps until the owner writes, and a bug filed in the evening waited until the
// next day. A live session watcher always comes first; this only covers the gaps.
//   node scripts/dev-fallback.mjs          check once (what launchd runs)
//   node scripts/dev-fallback.mjs --dry    say what it would do, start nothing
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { PORT } from '../lib/config.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA = process.env.DEV_FALLBACK_DATA || path.join(ROOT, 'data'); // a test points it elsewhere
const BEAT = path.join(DATA, 'dev-session.json');
const LOCK = path.join(DATA, 'dev-fallback.lock');
const LOGS = path.join(DATA, 'dev-fallback');
const VAULT_CWD = process.env.GUBERNOS_DEV_CWD || path.join(process.env.HOME, 'Library/Mobile Documents/iCloud~md~obsidian/Documents/system/gtd');
const STALE_MS = 90_000, MAX_RUN_MS = 60 * 60_000;
const dry = process.argv.includes('--dry');
const say = (m) => console.log(`${new Date().toISOString()} ${m}`);

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

export function sessionWatching(now = Date.now()) {
  const b = read(BEAT);
  return !!b && now - Date.parse(b.at) < STALE_MS && (!b.pid || alive(b.pid));
}

async function queued() {
  const r = await fetch(`http://127.0.0.1:${PORT}/api/state`);
  if (!r.ok) throw new Error(`state ${r.status}`);
  const { tasks } = await r.json();
  return tasks.filter((t) => t.assigned === 'agent' && t.agent === 'dev' && t.agent_state === 'queued' && t.status !== 'done')
    .sort((a, b) => a.id.localeCompare(b.id));
}

const prompt = (ts) => `You are the dev session for Gubernos (~/dev/gubernos, AGENTS.md → "Dev session"), started headless by scripts/dev-fallback.mjs because no interactive Claude Code session is watching the dev queue right now. The app's API is http://127.0.0.1:${PORT}. Take these queued dev tasks, oldest first:
${ts.map((t) => `- ${t.id} | ${t.title}`).join('\n')}
For each, follow AGENTS.md → Dev session exactly: PATCH it to agent_state running, read it (and a bug's snapshot), do it, test on a vault copy and with npm test, commit, run the blind review (${ROOT}/.claude/skills/blind-review/SKILL.md), push to dev, release with scripts/release.sh, then hand it back with a log line and agent_state review (or blocked with the question when a product choice isn't settled). Owner-facing words in Russian only where the task is in Russian; the log line in English, plain. Do not start scripts/dev-queue.mjs; nobody is watching this run, so finish and exit.`;

async function main() {
  if (sessionWatching()) return; // the session's own watcher takes the queue
  const lock = read(LOCK);
  if (lock?.pid && alive(lock.pid)) return; // a fallback run is still working
  let ts;
  try { ts = await queued(); } catch (e) { return say(`server not reachable: ${e.message}`); }
  if (!ts.length) return;
  say(`no session watching; ${ts.length} queued: ${ts.map((t) => t.id).join(', ')}`);
  if (dry) return;
  fs.mkdirSync(LOGS, { recursive: true });
  const log = path.join(LOGS, `${new Date().toISOString().replace(/[:.]/g, '-')}.log`);
  const out = fs.openSync(log, 'a');
  const child = spawn('claude', ['-p', '--permission-mode', 'auto', '--add-dir', ROOT, '--', prompt(ts)],
    { cwd: VAULT_CWD, stdio: ['ignore', out, out], env: process.env });
  fs.writeFileSync(LOCK, JSON.stringify({ pid: child.pid, at: new Date().toISOString(), tasks: ts.map((t) => t.id), log }));
  const kill = setTimeout(() => { say('run over an hour: stopping it'); child.kill('SIGTERM'); }, MAX_RUN_MS);
  const code = await new Promise((ok) => child.on('exit', ok));
  clearTimeout(kill);
  fs.rmSync(LOCK, { force: true });
  say(`run ended (${code}); log ${log}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
