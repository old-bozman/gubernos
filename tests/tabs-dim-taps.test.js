// The tab bar fades while scrolling down; faded, it must let taps through to what shows under it. 2026-11-28 Alex (again):
// tapping Save reflection opened More, the faded tab right over it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';
import { openPage } from './chrome.js';

test('a tap on Save reflection under the faded tab bar reaches the button', { timeout: 60000 }, async () => {
  const s = await startServer();
  const page = await openPage();
  try {
    await page.resize(402, 874);
    await page.goto(`${s.url}/#/reflect`);
    assert.ok(await page.waitFor('!!document.querySelector("[data-act=rf-save]")', 15000), 'no Save reflection');
    const hit = await page.eval(`(() => {
      const b = document.querySelector('[data-act=rf-save]'), more = [...document.querySelectorAll('.tabs .tab')].pop();
      const t = more.getBoundingClientRect(), main = document.querySelector('#main');
      const scroller = main && main.scrollHeight > main.clientHeight ? main : document.scrollingElement;
      scroller.scrollTop += b.getBoundingClientRect().top + b.offsetHeight / 2 - (t.top + t.height / 2);
      document.body.classList.add('tabs-dim');
      const r = b.getBoundingClientRect(), x = r.right - 10, y = r.top + r.height / 2;
      const under = more.getBoundingClientRect();
      return { overlaps: y > under.top && y < under.bottom && x > under.left && x < under.right, save: document.elementFromPoint(x, y)?.closest('[data-act=rf-save]') != null };
    })()`);
    assert.ok(hit.overlaps, 'the button should sit under the More tab for this check');
    assert.ok(hit.save, 'the tap went to the faded tab bar');
    // 2026-11-29: the floating mic dock sat right under Save reflection; on this screen every answer has its own mic
    assert.equal(await page.eval('getComputedStyle(document.querySelector("#dock")).display'), 'none', 'the dock is off on Daily reflection');
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await s.stop(); }
});
