// Breadcrumbs (2026-12-20 Alex): opened from the Weekly review, Decisions shows "Weekly review › Decisions", and the crumb
// goes back. The sidebar starts a fresh trail; the browser's back cuts it too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';
import { openPage } from './chrome.js';

test('breadcrumbs: Weekly review › Decisions and back', { timeout: 60000 }, async () => {
  const s = await startServer();
  const page = await openPage();
  try {
    await page.resize(1300, 900);
    await page.goto(`${s.url}/#/weekly`);
    assert.ok(await page.waitFor('!!document.querySelector(".wr-step")', 15000), 'the weekly review never showed');
    assert.equal(await page.eval('document.querySelector(".crumbs")'), null, 'crumbs on a screen opened directly');
    // a link inside the screen (the review's own link to Decisions, or one like it)
    // the section's title is the link (2026-12-20: section titles open their screens)
    assert.equal(await page.eval('[...document.querySelectorAll(".wr-to")].length'), 10, 'not every section title is a link');
    await page.eval('document.querySelector(\'.wr-to[href="#/decisions"]\').click()');
    assert.ok(await page.waitFor('location.hash === "#/decisions" && !!document.querySelector(".crumbs")'), 'no crumbs on Decisions');
    assert.match(await page.eval('document.querySelector(".crumbs").innerText'), /Weekly review\s*›\s*Decisions/);
    await page.eval('document.querySelector(".crumbs a").click()');
    assert.ok(await page.waitFor('location.hash === "#/weekly" && !document.querySelector(".crumbs")'), 'the crumb didn’t go back');
    // the sidebar is not "from this screen": no trail
    await page.eval(`(() => { const a = document.createElement('a'); a.href = '#/decisions'; document.body.append(a); a.click(); })()`);
    assert.ok(await page.waitFor('location.hash === "#/decisions"'));
    assert.equal(await page.eval('document.querySelector(".crumbs")'), null, 'a link outside the screen left crumbs');
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await s.stop(); }
});
