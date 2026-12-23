// The morning brief (lib/brief.js): the agenda from the vault, the model's advice and offers as ▶ Do it buttons, seen once.
import './vault-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from './helpers.js';

test('the morning brief: today’s tasks as links, the model’s offers as buttons, seen once, used buttons recorded', { timeout: 60000 }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-brief-'));
  const fake = path.join(d, 'claude');
  // a stand-in for Claude: signed in; to the brief it offers work on the first task in its list, and records what it was asked
  fs.writeFileSync(fake, `#!/usr/bin/env node
const fs = require('fs');
const a = process.argv.slice(2);
if (a[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
const prompt = a[a.indexOf('-p') + 1];
fs.writeFileSync(${JSON.stringify(path.join(d, 'prompt.txt'))}, prompt);
const id = (prompt.match(/^- (\\d{8}-\\d{6}-[\\w-]+) ·/m) || [])[1] || null;
console.log(JSON.stringify({ structured_output: { advice: ['Protect the morning for the tax return.'], offers: [{ text: 'Collect last year’s statements into the task.', task_id: id }, { text: 'Made-up work', task_id: 'no-such-task' }], tasks: [{ title: 'Prepare questions for the 14:00 intro', why: 'nothing prepared yet' }] }, total_cost_usd: 0 }));
`, { mode: 0o755 });
  const s = await startServer({ GUBERNOS_CLAUDE_BIN: fake, GUBERNOS_BRIEF: '1' });
  try {
    const t = (await s.post('/api/tasks', { title: '[tax] File the tax return', priority: 'urgent', due: new Date().toLocaleDateString('sv') })).body;
    assert.equal((await s.get('/api/state')).body.me.brief, true);
    assert.deepEqual((await s.get('/api/brief/status')).body, { enabled: true, ready: false, seen: false });
    const b = (await s.post('/api/brief/open', { seen: false })).body; // the app: seen only once it's on a visible screen
    assert.equal((await s.get('/api/brief/status')).body.seen, false, 'built but not on a screen yet: shown at the next open');
    await s.post('/api/brief/seen', {});
    assert.match(b.text, /\*\*Today\*\*/);
    assert.match(b.text, /#1:\*\* not set yet/);
    assert.ok(b.text.includes(`[(tax) File the tax return](#/task/${t.id})`), b.text);
    assert.match(b.text, /\*\*How to run today\*\*\n- Protect the morning/);
    assert.match(b.text, /\*\*Pick and start\*\*\n- Pick the #1 and at most 2 more/, 'the brief ends with picking and starting');
    assert.deepEqual(b.actions.map((x) => [x.type, x.taskId ?? null]), [['run', t.id], ['run', null], ['create_task', null], ['plan_day', null]], 'an id the model made up is not used');
    const nt = b.actions.find((x) => x.type === 'create_task'); // a meeting that needs a task: + Task, due today
    assert.equal(nt.text, 'Prepare questions for the 14:00 intro'); assert.equal(nt.date, new Date().toLocaleDateString('sv'));
    assert.match(b.text, /\*\*From your calendar\*\*\n- Prepare questions for the 14:00 intro · nothing prepared yet/);
    assert.match(fs.readFileSync(path.join(d, 'prompt.txt'), 'utf8'), /The agenda:/);
    assert.equal((await s.get('/api/brief/status')).body.seen, true, 'seen: another device doesn’t open it again');
    assert.equal((await s.post('/api/brief/open', {})).body.at, b.at, 'built once a day');
    await s.post('/api/brief/used', { type: 'run' });
    const day = new Date().toLocaleDateString('sv');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(s.dir, 'data/brief', `${day}.json`), 'utf8')).used.map((u) => u.type), ['run']);
  } finally { await s.stop(); fs.rmSync(d, { recursive: true, force: true }); }
});

test('the brief is off where it isn’t switched on', { timeout: 30000 }, async () => {
  const s = await startServer({ GUBERNOS_BRIEF: '0' });
  try {
    assert.equal((await s.get('/api/state')).body.me.brief, false);
    assert.deepEqual((await s.post('/api/brief/open', {})).body, { enabled: false });
  } finally { await s.stop(); }
});

test('a quote opens the brief: Time, Love and Work take turns a day each, in the order of the vault file', async () => {
  const Q = await import('../lib/quotes.js');
  const md = '# Morning quotes\n\n## Time\n- "T1" — Seneca, Letters 1\n- "T2" — Seneca\n\n## Love\n- “L1” – Sophocles\n\n## Work\n- "W1" — Epictetus\nnot a quote\n';
  assert.deepEqual(Q.parse(md), { time: [{ text: 'T1', by: 'Seneca, Letters 1' }, { text: 'T2', by: 'Seneca' }], love: [{ text: 'L1', by: 'Sophocles' }], work: [{ text: 'W1', by: 'Epictetus' }] });
  const days = ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'].map((d) => Q.forDay(d, md).text);
  assert.equal(new Set(days.slice(0, 3)).size, 3, 'three days, three sections');
  assert.ok(days.includes('T1') && days.includes('T2'), 'the section goes through its quotes');
  assert.equal(Q.forDay('2026-12-16', '# nothing here'), null);
});

test('a vault without morning-quotes.md (made before the kit had it) reads the kit\'s quotes', async () => {
  const Q = await import('../lib/quotes.js');
  const kit = fs.readFileSync(new URL('../kit/vault/40_reference/personal-os/morning-quotes.md', import.meta.url), 'utf8');
  const all = Q.parse(kit);
  assert.ok(all.time?.length && all.love?.length && all.work?.length, 'the kit has all three sections');
  if (!fs.existsSync(Q.FILE())) assert.ok(Q.forDay('2026-12-17')?.text, 'no vault file: the kit\'s quote');
});

// 2026-12-20 Alex: the brief ends with picking and starting. Pick the #1 and at most 2 more, then a sprint; today's tasks
// pushed 3+ times are named (at most 2, most-moved first) to split or drop; the last button starts the #1 once it is set.
test('the brief ends with pick and start: stuck tasks named, ▶ Start #1 once the #1 is set', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-close-'));
  process.env.GUBERNOS_VAULT = d; process.env.GUBERNOS_DATA_DIR = path.join(d, 'data'); process.env.GUBERNOS_CONFIG_DIR = path.join(d, 'config');
  try {
    const B = await import('../lib/brief.js');
    const t = (id, title, moved) => ({ id, title, moved });
    const f = { overdue: [t('a', 'Permit appointment', 19), t('b', 'Call the plumber', 1)], dueToday: [t('c', 'Talk to the neighbours', 13), t('d', 'Order wallpaper', 4), t('c', 'Talk to the neighbours', 13)], one: null };
    const lines = B.closing(f);
    assert.equal(lines[0], '**Pick and start**');
    assert.match(lines[1], /Pick the #1 and at most 2 more, then a 25-minute sprint on the #1 before noon/);
    assert.equal(lines.length, 3);
    assert.match(lines[2], /Permit appointment\]\(#\/task\/a\) \(19×\) · \[Talk to the neighbours\]\(#\/task\/c\) \(13×\): split to a 15-minute step or drop/);
    assert.doesNotMatch(lines[2], /wallpaper|plumber/, 'at most 2, the most moved; a task moved once is not stuck');
    assert.equal(B.closing({ overdue: [t('b', 'Call', 2)], dueToday: [], one: null }).length, 2, 'nothing stuck: no line');
    assert.deepEqual(B.lastAction(f), { type: 'plan_day', items: [] }, 'no #1 yet: plan the day');
    assert.deepEqual(B.lastAction({ ...f, one: { text: 'Mia stage 2', task: 'x', done: false } }), { type: 'start_one', taskId: 'x', text: 'Mia stage 2', items: [] });
    assert.equal(B.lastAction({ ...f, one: { text: 'Mia stage 2', task: 'x', done: true } }).type, 'plan_day', 'a done #1 is not started again');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
