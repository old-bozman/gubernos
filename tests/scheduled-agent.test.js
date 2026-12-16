// A recurring agent task is a scheduled job (2026-12-16 Alex: the agent adds 30 quotes every month): it waits for its due,
// is queued for its agent on that day, and after it's done the next occurrence waits again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('a recurring agent task is queued on its day, not before, and waits again after it rolls', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-sched-'));
  process.env.GUBERNOS_VAULT = d; process.env.GUBERNOS_DATA_DIR = path.join(d, 'data'); process.env.GUBERNOS_CONFIG_DIR = path.join(d, 'config');
  try {
    for (const x of ['10_tasks', '80_archive']) fs.mkdirSync(path.join(d, x), { recursive: true });
    const V = await import('../lib/vault.js'), N = await import('../lib/notify.js');
    const today = V.localDate(), later = '2099-01-01';
    const t = V.createTask({ title: 'Add 30 morning quotes', assigned: 'agent', agent: 'dev', due: later, recurrence: '0 9 1 * *' });
    assert.equal(V.getTask(t.id).agent_state, null, 'due later: not queued yet');
    N.queueDueAgentTasks(V.listTasks(), today);
    assert.equal(V.getTask(t.id).agent_state, null);
    N.queueDueAgentTasks(V.listTasks(), later);
    assert.equal(V.getTask(t.id).agent_state, 'queued', 'its day: queued for its agent');
    V.completeTask(t.id);
    const next = V.getTask(t.id);
    assert.ok(next.due > later && !next.agent_state, `rolled to ${next.due}, waiting`);
    const once = V.createTask({ title: 'One-off agent work', assigned: 'agent', due: later });
    assert.equal(V.getTask(once.id).agent_state, 'queued', 'a one-off agent task is queued at once, as before');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
