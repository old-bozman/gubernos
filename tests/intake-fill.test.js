// Task intake fills what the owner left empty (lib/intake.js complete()).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 2026-11-29 Alex: "when I add any task, run an agent to fill in the details, say what it added, offer help"
test('an action gets its empty fields filled, never over the owner’s, and a line saying what and why', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-intake-'));
  process.env.GUBERNOS_VAULT = d; process.env.GUBERNOS_DATA_DIR = path.join(d, 'data'); process.env.GUBERNOS_CONFIG_DIR = path.join(d, 'config');
  try {
    for (const x of ['10_tasks', '20_projects', '05_model/decisions', '80_archive']) fs.mkdirSync(path.join(d, x), { recursive: true });
    fs.writeFileSync(path.join(d, '20_projects', 'peoplos.md'), '---\ntype: project\nstatus: active\ncategory: work\n---\n\n# Peoplos\n');
    const mk = (id, title, extra = '') => fs.writeFileSync(path.join(d, '10_tasks', `${id}.md`), `---\ntype: task\ntitle: "${title}"\nstatus: new\npriority: planned\nassigned: me\n${extra}---\n\n# ${title}\n`);
    mk('20261129-110000-pack', 'Peoplos: prepare the investor pack by Friday');
    mk('20261129-110001-mine', 'Peoplos: send the deck', 'due: 2027-01-05\n');
    const V = await import('../lib/vault.js');
    const { complete } = await import('../lib/intake.js');
    const later = '2099-12-04';

    const p = complete(V.getTask('20261129-110000-pack'), { decision: false, project: 'peoplos', due: later, note: 'Project: Peoplos; due Friday.', help: 'Draft the pack outline.' });
    assert.deepEqual(p, { project: 'peoplos', due: later });
    const t = V.getTask('20261129-110000-pack');
    assert.equal(t.project, 'peoplos'); assert.equal(t.due, later);
    assert.match(t.body, /gubernos · Project: Peoplos; due Friday\. I can help: Draft the pack outline\. \(▶ Do it\)/);

    // the owner's due stays; an unknown project and a past day are ignored
    const q = complete(V.getTask('20261129-110001-mine'), { decision: false, project: 'no-such-thing', due: '2001-01-01', note: 'x', help: null });
    assert.deepEqual(q, {});
    assert.equal(V.getTask('20261129-110001-mine').due, '2027-01-05');
    assert.doesNotMatch(V.getTask('20261129-110001-mine').body, /gubernos ·/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
