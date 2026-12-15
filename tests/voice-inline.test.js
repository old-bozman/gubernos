// The mic in a text field or the chat listens inside the field (2026-12-10 Alex: "like Claude"): bars and the time in
// the field, the recorder sheet hidden; ✕ drops it and the field is back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';
import { openPage } from './chrome.js';

const tap = (sel) => `(() => { const b = document.querySelector(${JSON.stringify(sel)}); const o = { bubbles: true, button: 0, pointerId: 1 };
  b.dispatchEvent(new PointerEvent('pointerdown', o)); document.dispatchEvent(new PointerEvent('pointerup', o)); return true; })()`; // a tap: let go at once (a late pointerup on a busy machine reads as a hold)

test('the mic listens inside the field: reflection field and chat', { timeout: 90000 }, async () => {
  const s = await startServer();
  const page = await openPage({ args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    // a tone for a microphone: headless Chrome's fake device can hang getUserMedia (macOS 27, 2026-12-15)
    await page.onNewDocument('navigator.mediaDevices.getUserMedia = async () => { const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination(); o.connect(d); o.start(); return d.stream; };');
    await page.resize(392, 735, true);
    await page.goto(`${s.url}/#/reflect`);
    assert.ok(await page.waitFor('!!document.querySelector(".rf-in .rf-mic")', 15000), 'no mic in the reflection');
    await page.eval(tap('.rf-in .rf-mic'));
    assert.ok(await page.waitFor('!!document.querySelector(".rf-in.vlisten .vfield .vbars")'), 'the field doesn’t show it listens');
    assert.equal(await page.eval('getComputedStyle(document.getElementById("modal")).display'), 'none', 'the recorder sheet shows');
    assert.ok(await page.waitFor('/Listening/.test(document.querySelector(".vf-t")?.textContent)'), await page.eval('document.querySelector(".vf-t")?.textContent'));
    await page.eval('document.querySelector(".vf-x").click()');
    assert.ok(await page.waitFor('!document.querySelector(".vfield") && !document.querySelector(".vlisten") && !document.getElementById("modal").innerHTML'), '✕ left it listening');

    await page.goto(`${s.url}/#/today`);
    await page.waitFor('!!document.getElementById("ask")', 15000);
    await page.eval('document.getElementById("ask").click()');
    assert.ok(await page.waitFor('!!document.querySelector(".composer .chat-go.mic")'), 'no chat mic');
    await page.eval(tap('.composer .chat-go.mic'));
    assert.ok(await page.waitFor('!!document.querySelector(".composer .pill.vlisten .vfield")'), 'the chat pill doesn’t show it listens');
    assert.equal(await page.eval('getComputedStyle(document.getElementById("modal")).display'), 'none');
    await page.eval('document.querySelector(".vf-x").click()');
    assert.ok(await page.waitFor('!document.querySelector(".vfield")'));
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await s.stop(); }
});
