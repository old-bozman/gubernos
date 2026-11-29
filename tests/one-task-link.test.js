// #1 and its task are one thing (2026-11-29 Alex: "if I closed the task, #1 is closed; if #1 is closed, the task is").
// Ticking #1 completed nothing; completing the task after the evening line kept "Plan: … #1 ✗" in the file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('#1 ↔ its task, both ways, and the evening line follows', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-one-'));
  process.env.GUBERNOS_VAULT = d; process.env.GUBERNOS_DATA_DIR = path.join(d, 'data'); process.env.GUBERNOS_CONFIG_DIR = path.join(d, 'config');
  try {
    for (const x of ['10_tasks', '80_archive', '50_reviews/daily']) fs.mkdirSync(path.join(d, x), { recursive: true });
    const V = await import('../lib/vault.js');
    const { registerCore } = await import('../lib/core-routes.js');
    const routes = {};
    registerCore((m, p, h) => { routes[`${m} ${p}`] = h; });
    const today = V.localDate(), file = path.join(d, '50_reviews/daily', `${today}.md`);
    const plan = () => fs.readFileSync(file, 'utf8');

    // #1 in my own words → a task; ticking #1 completes it, unticking reopens it
    const p = routes['PUT /api/day/one']({}, {}, { date: today, text: 'Shabbat' });
    const id = p.one.link;
    routes['PUT /api/day/one']({}, {}, { date: today, done: true });
    assert.equal(V.getTask(id).status, 'done', 'ticking #1 completes its task');
    assert.match(plan(), /- \[x\] #1: Shabbat/);
    routes['PUT /api/day/one']({}, {}, { date: today, done: false });
    assert.equal(V.getTask(id).status, 'new', 'unticking #1 reopens it');

    // the evening line written, then the task completed: the line says ✓
    routes['POST /api/day/close']({}, {}, { date: today });
    assert.match(plan(), /#1 ✗/);
    routes['POST /api/tasks/:id/complete']({ id }, {}, {});
    assert.match(plan(), /- \[x\] #1: Shabbat/);
    assert.match(plan(), /Plan: .*#1 ✓/);
    assert.doesNotMatch(plan(), /#1 ✗/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
