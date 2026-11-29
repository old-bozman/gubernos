// On the iPhone a field under 16px zooms the page when tapped (2026-11-29: the WOOP fields were 14px: a later rule won over
// the phone one). Every visible field on the main screens is 16px or more at phone width.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startServer } from './helpers.js';
import { openPage } from './chrome.js';

const SMALL = 'JSON.stringify([...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]), textarea, select")].filter((e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => (e.id || e.className || e.tagName) + " " + getComputedStyle(e).fontSize))';

test('no field under 16px on the phone', { timeout: 120000 }, async () => {
  const s = await startServer();
  const page = await openPage();
  try {
    fs.writeFileSync(`${s.vault}/20_projects/house.md`, '---\ntype: project\nstatus: active\ncategory: home\n---\n\n# House\n');
    fs.writeFileSync(`${s.vault}/20_projects/garden.md`, '---\ntype: project\nstatus: active\ncategory: home\n---\n\n# Garden\n');
    fs.writeFileSync(`${s.vault}/10_tasks/20261129-090000-fix.md`, '---\ntype: task\ntitle: "Fix the gate"\nstatus: new\npriority: planned\nassigned: me\nproject: "[[house]]"\n---\n\n# Fix the gate\n\n## WOOP\n\n- Wish: a gate that closes\n');
    await page.resize(402, 874);
    const small = {};
    for (const h of ['today', 'inbox', 'reflect', 'weekly', 'week', 'decisions', 'settings', 'plan', 'day', 'logbook', 'project/house', 'task/20261129-090000-fix']) {
      await page.goto(`${s.url}/#/${h}`);
      await new Promise((r) => setTimeout(r, 1500));
      const xs = JSON.parse(await page.eval(SMALL));
      if (xs.length) small[h] = xs;
    }
    assert.ok(await page.eval('!!document.querySelector("#drawer [data-woop]")'), 'the task card with its WOOP did not open');
    await page.eval('location.hash = "#/project/house"'); await new Promise((r) => setTimeout(r, 800));
    await page.eval('document.querySelector(".proj-check").click()'); await new Promise((r) => setTimeout(r, 600));
    const pc = JSON.parse(await page.eval(SMALL)); if (pc.length) small['project close'] = pc;
    assert.deepEqual(small, {});
  } finally { await page.close(); await s.stop(); }
});
