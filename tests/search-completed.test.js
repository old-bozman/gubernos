// Search finds completed tasks when asked (2026-11-29 Alex: nothing open matched, but a done task did).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './helpers.js';
import { openPage } from './chrome.js';

test('no open match → ✓ Search completed finds the done task', { timeout: 60000 }, async () => {
  const s = await startServer();
  const page = await openPage();
  try {
    fs.mkdirSync(path.join(s.vault, '80_archive'), { recursive: true });
    fs.writeFileSync(path.join(s.vault, '80_archive', '20261101-100000-renew-passport.md'),
      `---\ntype: task\ntitle: "Renew the passport"\nstatus: done\npriority: planned\nassigned: me\ncompleted: 2026-11-03T10:00:00.000Z\n---\n\n# Renew the passport\n`);
    await page.resize(1200, 900);
    await page.goto(`${s.url}/#/today`);
    assert.ok(await page.waitFor('!!document.querySelector("#search")', 15000));
    await page.eval('const i = document.querySelector("#search"); i.focus(); i.value = "passport"; i.dispatchEvent(new Event("input", { bubbles: true }))');
    assert.ok(await page.waitFor('!!document.querySelector("[data-act=sr-done]")', 5000), 'no ✓ Search completed when nothing open matches');
    await page.eval('document.querySelector("[data-act=sr-done]").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))');
    assert.ok(await page.waitFor('[...document.querySelectorAll("#search-res .sr-item")].some((b) => /Renew the passport/.test(b.textContent))', 8000), 'the done task is not in the results');
    assert.ok(await page.eval('/Completed/.test(document.querySelector("#search-res").textContent)'));
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await s.stop(); }
});
