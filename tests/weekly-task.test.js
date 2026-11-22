// Saving the weekly review completes the weekly review task (`screen: weekly`), so the same steps aren't ticked twice
// (2026-11-22 Alex: the task "Make weekly review" repeated the screen's steps). A recurring one rolls to next week; a
// second save, or a task not due yet, is left alone; the host hears the week (the Mac rolls the habit stats).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('Save review completes the weekly review task once', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-weekly-'));
  process.env.GUBERNOS_VAULT = d; process.env.GUBERNOS_DATA_DIR = path.join(d, 'data'); process.env.GUBERNOS_CONFIG_DIR = path.join(d, 'config');
  try {
    const V = await import('../lib/vault.js');
    const { registerCore } = await import('../lib/core-routes.js');
    const today = V.localDate(), later = (() => { const x = new Date(); x.setDate(x.getDate() + 3); return V.localDate(x); })();
    fs.mkdirSync(path.join(d, '10_tasks'), { recursive: true });
    const task = (id, due, extra = '') => fs.writeFileSync(path.join(d, '10_tasks', `${id}.md`),
      `---\ntype: task\ntitle: "${id}"\nstatus: new\npriority: planned\nassigned: me\ndue: ${due}\n${extra}---\n\n# ${id}\n`);
    task('20260927-093702-make-weekly-review', today, 'recurrence: "0 11 * * 0"\nscreen: weekly\n');
    task('20261122-100000-other-review', later, 'screen: weekly\n');
    task('20261122-100001-plain', today);

    const routes = {}, weeks = [];
    registerCore((m, p, h) => { routes[`${m} ${p}`] = h; }, { onWeeklySaved: (w) => weeks.push(w) });
    const save = () => routes['PUT /api/weekly']({}, {}, { notes: { well: 'shipped the coach' } });

    const r = save();
    assert.deepEqual(r.closed, ['20260927-093702-make-weekly-review']);
    const t = V.listTasks().find((x) => x.id === '20260927-093702-make-weekly-review');
    assert.equal(t.status, 'new');
    assert.ok(t.due > today, `rolled to next week, got ${t.due}`);
    assert.equal(t.screen, 'weekly');
    assert.equal(V.listTasks().find((x) => x.id === '20261122-100001-plain').status, 'new');
    assert.equal(weeks.length, 1);
    assert.match(weeks[0].end, /^\d{4}-\d{2}-\d{2}$/);

    assert.deepEqual(save().closed, [], 'a second save closes nothing: the task is due next week now');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
