// Links in a task's description line in the list work (2026-12-21 Alex: "[Ophangbord](https://…)" showed as raw text), and a
// bare link shows short, without the sentence's full stop. A tap on a link opens the link, not the task.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';
import { openPage } from './chrome.js';

test('links in the list row’s description', { timeout: 60000 }, async () => {
  const s = await startServer();
  const page = await openPage();
  try {
    const today = (await s.get('/api/state')).body.today;
    await s.post('/api/tasks', { title: 'ikea: buy shelves', due: today, notes: 'fixture & shelves: [Ophangbord](https://www.ikea.com/nl/en/p/ophangbord-123/) or see https://example.com/a/b.' });
    await page.resize(1200, 800);
    await page.goto(`${s.url}/#/today`);
    assert.ok(await page.waitFor('!!document.querySelector(".row-desc a")', 15000), 'no link in the row');
    const links = await page.eval('[...document.querySelectorAll(".row-desc a")].map((a) => [a.textContent, a.getAttribute("href")])');
    assert.deepEqual(links, [['Ophangbord', 'https://www.ikea.com/nl/en/p/ophangbord-123/'], ['example.com/a/b', 'https://example.com/a/b']]);
    await page.eval('document.querySelector(".row-desc a").addEventListener("click", (e) => e.preventDefault()); document.querySelector(".row-desc a").click()');
    await page.sleep(300);
    assert.equal(await page.eval('document.body.classList.contains("drawer-open")'), false, 'the tap on the link opened the task');
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await s.stop(); }
});
