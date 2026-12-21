// A planned week that went by without the app (wins planned for the 1st week of January, nothing opened that week): saving
// the next plan wrote those old wins as the 2nd week's, with the "committed" mark (2026-12-21 bug). The skipped week is a past
// one: it becomes Previous week under its own label, and this week holds only what was just saved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('wins: a skipped planned week becomes Previous week, not this week', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-wins-'));
  process.env.GUBERNOS_VAULT = d; process.env.GUBERNOS_DATA_DIR = path.join(d, 'data'); process.env.GUBERNOS_CONFIG_DIR = path.join(d, 'config');
  try {
    fs.mkdirSync(path.join(d, '05_model'), { recursive: true });
    const M = await import('../lib/model.js');
    const ago = (n) => M.isoWeek(new Date(Date.now() - n * 7 * 864e5));
    const two = ago(2), one = ago(1), cur = M.isoWeek();
    const file = path.join(d, '05_model/focus.md');
    fs.writeFileSync(file, `---\ntype: focus\n---\n\n## Quarter (2027-Q1)\n\n- [[x]] · why\n\n## Week (${two.label})\n\n- [x] Old win\n\n## Next week (${one.label})\n\n<!-- committed 2026-12-27T20:00 -->\n- [ ] Planned win A\n- [ ] Planned win B\n`);
    M.setWeek([{ text: 'New win' }], { commit: false });
    const f = M.readFocus(), text = fs.readFileSync(file, 'utf8');
    assert.equal(f.week.iso, cur.iso);
    assert.deepEqual(f.week.items.map((x) => x.text), ['New win'], 'the skipped week’s wins came into this week');
    assert.equal(f.week.committed, null, 'the old commit mark came along');
    assert.equal(f.previous.iso, one.iso);
    assert.deepEqual(f.previous.items.map((x) => x.text), ['Planned win A', 'Planned win B']);
    assert.equal(f.previous.committed, '2026-12-27T20:00');
    assert.equal(f.next, null);
    assert.doesNotMatch(text, /Old win/, 'the older week stayed');
    assert.equal((text.match(/^## Week/gm) || []).length, 1);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
