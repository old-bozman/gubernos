// Each occurrence of a recurring task starts clean (2026-11-29 Alex, closing "Make weekly review"): the next one keeps the
// description, the steps (unticked), WOOP and attachments; the chat, agent log, notes, time blocks and mail go with the
// occurrence that was done, kept in 80_archive as a done task of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('a recurring task rolls on with only its description; the done occurrence keeps the history', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-recur-'));
  process.env.GUBERNOS_VAULT = d; process.env.GUBERNOS_DATA_DIR = path.join(d, 'data'); process.env.GUBERNOS_CONFIG_DIR = path.join(d, 'config');
  try {
    for (const x of ['10_tasks', '80_archive']) fs.mkdirSync(path.join(d, x), { recursive: true });
    const id = '20260927-093702-make-weekly-review';
    fs.writeFileSync(path.join(d, '10_tasks', `${id}.md`), `---
type: task
title: "Make weekly review"
status: new
priority: planned
assigned: me
due: 2026-11-22
reminder: 2026-11-22T13:00
recurrence: "0 11 * * 0"
---

# Make weekly review

Done in Gubernos → Weekly review.

## Time blocks

- ⏱ 2026-11-22 10:00–11:00 <!-- gcal:abc -->

## Subtasks

- [x] Plan next week

## Notes

- 2026-11-22 · cosy · Prepared the review.

## WOOP

- Plan: If I put it off → then I start with the inbox.

## Chat

- 2026-11-22 10:00 · alex · What's left?
`);
    const V = await import('../lib/vault.js');
    const r = V.completeTask(id);
    assert.ok(r.recurred > '2026-11-22');
    const live = fs.readFileSync(path.join(d, '10_tasks', `${id}.md`), 'utf8');
    assert.match(live, /Done in Gubernos → Weekly review\./);
    assert.match(live, /## Subtasks\n\n- \[ \] Plan next week/);
    assert.match(live, /## WOOP\n\n- Plan: If I put it off/);
    for (const gone of ['## Chat', '## Notes', '## Time blocks', 'cosy · Prepared', 'gcal:abc']) assert.ok(!live.includes(gone), `${gone} left in the next occurrence`);
    assert.match(live, /recurrence: "0 11 \* \* 0"/);

    const kept = fs.readFileSync(path.join(d, '80_archive', `${id}--2026-11-22.md`), 'utf8');
    assert.match(kept, /status: done/);
    assert.match(kept, /completed: /);
    assert.doesNotMatch(kept, /recurrence:|reminder:/);
    assert.match(kept, /One occurrence of the recurring task \[\[20260927-093702-make-weekly-review\]\], due 2026-11-22/);
    for (const still of ['- [x] Plan next week', 'cosy · Prepared', "What's left?", 'gcal:abc']) assert.ok(kept.includes(still), `${still} missing from the done occurrence`);
    assert.ok(V.listLogbook(50).some((t) => t.id === `${id}--2026-11-22`), 'the done occurrence shows in Completed');

    // an occurrence with nothing to keep leaves no copy
    V.completeTask(id);
    assert.equal(fs.readdirSync(path.join(d, '80_archive')).filter((f) => f.startsWith(id)).length, 1);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
