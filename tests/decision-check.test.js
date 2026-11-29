// A task that is a choice becomes a decision (lib/decision-check.js; 2026-11-29 Alex: "UWV: Decide about application -
// go/no" stayed a task). The model's answer is given here; what's tested is what the conversion writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('a choice becomes a decision; the task its next step, or dropped with a link', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-dec-'));
  process.env.GUBERNOS_VAULT = d; process.env.GUBERNOS_DATA_DIR = path.join(d, 'data'); process.env.GUBERNOS_CONFIG_DIR = path.join(d, 'config');
  try {
    for (const x of ['10_tasks', '20_projects', '05_model/decisions', '80_archive']) fs.mkdirSync(path.join(d, x), { recursive: true });
    const task = (id, title, extra = '') => fs.writeFileSync(path.join(d, '10_tasks', `${id}.md`),
      `---\ntype: task\ntitle: "${title}"\nstatus: new\npriority: planned\nassigned: me\nproject: "[[job-search]]"\ndue: 2026-12-01\nsource: manual\n${extra}---\n\n# ${title}\n\nResearch is in [[ww-benefit]].\n`);
    task('20261129-100000-uwv', 'UWV: Decide about application - go/no');
    task('20261129-100001-school', 'Which school for Misha: A or B?');
    const V = await import('../lib/vault.js');
    const M = await import('../lib/model.js');
    const { convert } = await import('../lib/decision-check.js');

    const slug = convert(V.getTask('20261129-100000-uwv'), { decision: true, question: 'Apply for WW now: go or no?', slug: 'apply-for-ww',
      options: [{ label: 'Go', text: 'file a late application' }, { label: 'No', text: 'skip it' }], missing: 'the verzekeringsbericht', next_action: 'Download the verzekeringsbericht' });
    assert.equal(slug, 'apply-for-ww');
    const dec = M.listDecisions().find((x) => x.slug === slug);
    assert.equal(dec.question, 'Apply for WW now: go or no?');
    assert.deepEqual(dec.options.map((o) => o.label), ['Go', 'No']);
    assert.equal(dec.decide_by, '2026-12-01');
    assert.deepEqual(dec.about.map((a) => a.slug), ['job-search']);
    const t = V.getTask('20261129-100000-uwv');
    assert.equal(t.title, 'Download the verzekeringsbericht');
    assert.equal(t.project, 'apply-for-ww');
    assert.equal(t.source, 'decision');
    assert.match(t.body, /This was "UWV: Decide about application - go\/no", a choice/);

    // no next step: the task is dropped with a link; a second decision with the same slug gets its own name
    const s2 = convert(V.getTask('20261129-100001-school'), { decision: true, question: 'Which school for Misha?', slug: 'apply-for-ww', options: [] });
    assert.equal(s2, 'apply-for-ww-2');
    assert.ok(!V.listTasks().some((x) => x.id === '20261129-100001-school'), 'dropped and archived');
    assert.match(fs.readFileSync(path.join(d, '80_archive', '20261129-100001-school.md'), 'utf8'), /dropped: true[\s\S]*moved to the decision \[\[apply-for-ww-2\]\]/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
