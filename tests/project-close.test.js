// A project is closed like a task (2026-11-29 Alex): a checkbox before its title, Delete in the top menu, and when open
// tasks are left, a question: complete (drop) them, move them to another project, or keep them without a project.
// Closed projects come back from Completed → Reopen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './helpers.js';
import { openPage } from './chrome.js';

const project = (title) => `---\ntype: project\nstatus: active\ncategory: work\n---\n\n# ${title}\n`;
const task = (title, proj) => `---\ntype: task\ntitle: "${title}"\nstatus: new\npriority: planned\nassigned: me\nproject: "[[${proj}]]"\n---\n\n# ${title}\n`;

test('close and delete a project; its open tasks go where the owner says', { timeout: 90000 }, async () => {
  const s = await startServer();
  const page = await openPage();
  try {
    const P = (f, b) => fs.writeFileSync(path.join(s.vault, f), b);
    P('20_projects/alpha.md', project('Alpha'));
    P('20_projects/beta.md', project('Beta'));
    P('20_projects/gamma.md', project('Gamma'));
    P('10_tasks/20261129-100000-a1.md', task('A one', 'alpha'));
    P('10_tasks/20261129-100001-a2.md', task('A two', 'alpha'));
    P('10_tasks/20261129-100002-g1.md', task('G one', 'gamma'));
    const api = async (m, u, b) => { const r = await fetch(`${s.url}${u}`, { method: m, headers: { 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) }); return [r.status, await r.json()]; };

    // with open tasks and no choice: refused
    assert.equal((await api('POST', '/api/projects/gamma/close', {}))[0], 409);
    // delete Gamma, dropping its task
    const [, del] = await api('POST', '/api/projects/gamma/close', { drop: true, tasks: 'complete' });
    assert.equal(del.dropped, true);
    assert.match(fs.readFileSync(path.join(s.vault, '80_archive/projects/gamma.md'), 'utf8'), /dropped: true/);
    assert.match(fs.readFileSync(path.join(s.vault, '80_archive/20261129-100002-g1.md'), 'utf8'), /dropped: true/);

    // the screen: the checkbox before Alpha's title asks about its two tasks; Move → Beta
    await page.resize(402, 874);
    await page.goto(`${s.url}/#/project/alpha`);
    assert.ok(await page.waitFor('!!document.querySelector(".proj-check")', 15000), 'no checkbox before the project title');
    assert.ok(await page.eval('!!document.querySelector("[data-act=project-delete]")'), 'no Delete in the header');
    await page.eval('document.querySelector(".proj-check").click()');
    assert.ok(await page.waitFor('!!document.querySelector(".pc [data-pc=move]")', 5000), 'no question about the open tasks');
    await page.eval('document.querySelector("#pc-to").value = "beta"; document.querySelector("[data-pc=move]").click()');
    assert.ok(await page.waitFor('location.hash === "#/today"', 8000));
    assert.ok(fs.existsSync(path.join(s.vault, '80_archive/projects/alpha.md')), 'Alpha archived');
    for (const id of ['20261129-100000-a1', '20261129-100001-a2']) assert.match(fs.readFileSync(path.join(s.vault, `10_tasks/${id}.md`), 'utf8'), /project: "\[\[beta\]\]"/);

    // Completed lists both closed projects; Reopen brings Alpha back
    await page.goto(`${s.url}/#/logbook`);
    assert.ok(await page.waitFor('document.querySelectorAll(".closed-projects .cp-row").length === 2', 8000), 'closed projects not listed');
    await page.eval('document.querySelector("[data-act=project-reopen][data-slug=alpha]").click()');
    for (let i = 0; i < 50 && !fs.existsSync(path.join(s.vault, '20_projects/alpha.md')); i++) await new Promise((r) => setTimeout(r, 100));
    assert.doesNotMatch(fs.readFileSync(path.join(s.vault, '20_projects/alpha.md'), 'utf8'), /status: done|completed:/);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await s.stop(); }
});
