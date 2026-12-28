// Said or typed in the chat, some things need no model (2026-12-19 Alex): "Move all today's tasks to tomorrow" was taken for a
// new task (an agent then re-dated 8 files), and a bug said in the chat became an agent run that made a task for Alex instead of
// a report for the developer. Now the bulk move runs at once (with Undo) and "баг: …" goes in as a report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';
import { openPage } from './chrome.js';

test('chat: the bulk move runs at once, "баг: …" becomes a report', { timeout: 90000 }, async () => {
  const s = await startServer();
  const page = await openPage();
  try {
    const state = async () => (await s.get('/api/state')).body, today = (await state()).today;
    const a = (await s.post('/api/tasks', { title: 'Call the plumber', due: today })).body;
    const b = (await s.post('/api/tasks', { title: 'Pay the invoice', due: today })).body;
    const later = (await s.post('/api/tasks', { title: 'Book a trip', due: '2099-01-01' })).body;
    await page.resize(392, 735, true);
    await page.goto(`${s.url}/#/today`);
    assert.ok(await page.waitFor('/Call the plumber/.test(document.body.innerText)', 15000), 'today never showed');
    const say = async (text) => {
      if (!await page.eval('!!document.getElementById("chat-in")')) await page.eval('document.getElementById("ask").click()');
      assert.ok(await page.waitFor('!!document.getElementById("chat-in")'), 'the chat didn’t open');
      await page.eval(`(() => { const t = document.getElementById("chat-in"); t.value = ${JSON.stringify(text)}; t.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("[data-act=chat-send]").click(); })()`);
    };

    await say("Move all today's tasks to tomorrow.");
    const moved = async () => (await state()).tasks.filter((t) => [a.id, b.id].includes(t.id) && t.due > today).length;
    assert.ok(await page.waitFor(`fetch("/api/state").then((r) => r.json()).then((j) => j.tasks.filter((t) => ["${a.id}", "${b.id}"].includes(t.id) && t.due > "${today}").length === 2)`, 10000), 'today’s tasks stayed on today');
    assert.equal(await moved(), 2);
    assert.equal((await state()).tasks.find((t) => t.id === later.id).due, '2099-01-01', 'a later task moved too');

    await say('баг: кнопка микрофона в чате молчит');
    assert.ok(await page.waitFor('fetch("/api/state").then((r) => r.json()).then((j) => j.tasks.some((t) => (t.labels || []).includes("feedback") && /микрофона/.test(t.title + t.body)))', 10000), 'no report was made');
    const rep = (await state()).tasks.find((t) => (t.labels || []).includes('feedback'));
    assert.ok(rep.labels.includes('bug'));
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await s.stop(); }
});

// In the car (the car's Bluetooth mic) the meter heard the speech and MediaRecorder gave back 0 bytes: what was said went
// nowhere ("tiny blob 0", 2026-12-18). The meter's own copy of the sound goes up instead.
test('voice: an empty recorder → the meter’s copy is sent', { timeout: 90000 }, async () => {
  const s = await startServer();
  const page = await openPage(['--autoplay-policy=no-user-gesture-required']);
  try {
    await page.onNewDocument(`
      navigator.mediaDevices.getUserMedia = async () => { const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination();
        o.frequency.value = 220; o.connect(d); o.start(); c.resume(); return d.stream; };
      window.MediaRecorder = class { constructor() { this.state = 'inactive'; this.mimeType = 'audio/mp4'; }
        static isTypeSupported(t) { return t === 'audio/mp4'; }
        start() { this.state = 'recording'; } stop() { this.state = 'inactive'; setTimeout(() => this.onstop?.(), 10); } };
      const mk = AudioContext.prototype.createScriptProcessor; window.__heard = 0;
      AudioContext.prototype.createScriptProcessor = function (...a) { const n = mk.apply(this, a); n.addEventListener('audioprocess', (e) => { window.__heard += e.inputBuffer.duration; }); return n; };
      const f = window.fetch; window.fetch = (u, o) => { if (String(u).startsWith('/api/voice') && o?.body instanceof Blob) window.__sent = { type: o.body.type, size: o.body.size }; return f(u, o); };`);
    await page.resize(392, 735, true);
    await page.goto(`${s.url}/#/today`);
    assert.ok(await page.waitFor('!!document.getElementById("mic") && /Today/.test(document.body.innerText)', 15000));
    const tap = (expression) => page.send('Runtime.evaluate', { expression, userGesture: true }); // a real tap: audio may start
    // down and up at once: with a timer between them a busy machine turned the tap into a hold of 1.2 s (push-to-talk, sent empty)
    await tap(`(() => { const m = document.getElementById("mic"); const o = { bubbles: true, pointerId: 1 };
      m.dispatchEvent(new PointerEvent("pointerdown", o)); document.dispatchEvent(new PointerEvent("pointerup", o)); })()`);
    assert.ok(await page.waitFor('!!document.querySelector("[data-act=qa-mic]")', 5000), 'recording never started');
    // a second of sound, however long a busy machine takes to give it (a fixed 1.5 s was too short under load)
    assert.ok(await page.waitFor('window.__heard >= 1', 20000), 'the meter heard nothing');
    await tap('document.querySelector("[data-act=qa-mic]").click()');
    assert.ok(await page.waitFor('!!window.__sent', 8000), 'nothing was sent');
    const sent = await page.eval('window.__sent');
    assert.equal(sent.type, 'audio/wav');
    assert.ok(sent.size > 16000, `the copy is too short: ${sent.size} bytes`);
    assert.match(s.log(), /the meter's copy/);
  } finally { await page.close(); await s.stop(); }
});

// The chat's input stood 140 px tall on the iPhone (2026-12-21): the morning brief's chat was drawn before the page was
// laid out, and the empty field was measured at no width. And on a computer the task card hid under the chat (same day).
test('chat input keeps one line when drawn unlaid; the task card sits left of the chat', { timeout: 90000 }, async () => {
  const s = await startServer();
  let page = await openPage();
  try {
    const t = (await s.post('/api/tasks', { title: 'Renovate kids rooms', notes: 'blocks and glue' })).body;
    await page.resize(392, 735, true);
    await page.goto(`${s.url}/#/today`);
    assert.ok(await page.waitFor('!!document.getElementById("ask") && /Today/.test(document.body.innerText)', 15000));
    await page.eval('document.getElementById("chat").style.width = "0px"; document.getElementById("ask").click()');
    assert.ok(await page.waitFor('!!document.getElementById("chat-in")'));
    await page.eval('document.getElementById("chat").style.width = ""; window.dispatchEvent(new Event("resize"))');
    const h = await page.eval('document.getElementById("chat-in").getBoundingClientRect().height');
    assert.ok(h < 60, `the empty input is ${h}px tall`);
    await page.close();

    page = await openPage();
    await page.resize(1025, 887);
    await page.goto(`${s.url}/#/today`);
    // the button is in index.html, there before the app listens to it: wait until Today is drawn, or the click is lost
    assert.ok(await page.waitFor('!!document.getElementById("ask") && /Today/.test(document.body.innerText)', 15000));
    if (!await page.eval('document.body.classList.contains("chat-on")')) await page.eval('document.getElementById("ask").click()');
    assert.ok(await page.waitFor('document.body.classList.contains("chat-on")'));
    await page.eval(`location.hash = "#/task/${t.id}"`);
    assert.ok(await page.waitFor('document.body.classList.contains("drawer-open") && document.body.classList.contains("chat-on")'));
    await page.sleep(400);
    const [d, c] = await page.eval('[document.getElementById("drawer"), document.getElementById("chat")].map((x) => { const r = x.getBoundingClientRect(); return [r.left, r.right]; })');
    assert.ok(d[1] <= c[0] + 1, `the card (${d}) runs under the chat (${c})`);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await s.stop(); }
});
