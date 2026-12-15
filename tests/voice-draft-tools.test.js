// After dictation the Date / Project buttons under the title change the dictated task (2026-12-15 Alex: "I dictated a task
// and changed its parameters, and then…" — Add task saved the draft as dictated, the picks were lost).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';
import { openPage } from './chrome.js';

const tap = (sel) => `(() => { const b = document.querySelector(${JSON.stringify(sel)}); const o = { bubbles: true, button: 0, pointerId: 1 };
  b.dispatchEvent(new PointerEvent('pointerdown', o)); document.dispatchEvent(new PointerEvent('pointerup', o)); return true; })()`; // a tap: let go at once (a late pointerup on a busy machine reads as a hold)

test('dictated task: date and project picked with the buttons are saved', { timeout: 90000 }, async () => {
  const s = await startServer();
  const page = await openPage({ args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    const p = await s.post('/api/projects', { title: 'Teeth', category: 'energy' });
    assert.equal(p.status, 200, JSON.stringify(p.body));
    const today = (await s.get('/api/state')).body.today;
    assert.match(String(today), /^\d{4}-\d{2}-\d{2}$/);
    // the Mac's Whisper, with no Whisper or model in a test: the transcript and the draft come from stand-ins
    // a tone for a microphone (headless Chrome's fake device hangs here)
    await page.onNewDocument(`navigator.mediaDevices.getUserMedia = async () => { const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination(); o.connect(d); o.start(); return d.stream; };
      const f = window.fetch; window.fetch = async (u, o) => {
      const j = (x) => new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } });
      if (String(u).startsWith('/api/voice/parse')) return j({ kind: 'tasks', tasks: [{ title: 'Book the crown', due: '${today}', priority: 'planned', assigned: 'me', project: null, labels: [], notes: '' }] });
      if (String(u).startsWith('/api/voice/warm')) return j({});
      if (String(u).startsWith('/api/voice')) return j({ text: 'Book the crown', engine: 'whisper' });
      const r = await f(u, o);
      if (!String(u).endsWith('/api/state')) return r;
      const x = await r.json(); x.voice = 'whisper'; return j(x); };`);
    await page.resize(392, 735, true);
    await page.goto(`${s.url}/#/today`);
    assert.ok(await page.waitFor('!!document.getElementById("mic") && !!document.querySelector("#main [data-act]")', 15000), 'the page didn’t load');
    await page.eval(tap('#mic'));
    assert.ok(await page.waitFor('!!document.querySelector(".qa [data-act=qa-mic].btn") && !!document.querySelector(".rec")'), 'not recording');
    await new Promise((r) => setTimeout(r, 1200));
    await page.eval('document.querySelector(".rec [data-act=qa-mic]")?.click() ?? true'); // or it stopped on a pause already
    assert.ok(await page.waitFor('!!document.querySelector(".draft-title")', 30000), `no draft: ${s.log().split('\n').filter((l) => /client/.test(l)).join(' | ')} ${await page.eval('document.getElementById("modal").innerText')}`);
    assert.match(await page.eval('document.querySelector("[data-qt=date]").textContent'), /Today/, 'the Date button doesn’t show the draft’s day');
    // Date → Tomorrow, Project → Teeth
    await page.eval('document.querySelector("[data-qt=date]").click()');
    await page.eval('[...document.querySelectorAll("#qa-pop [data-pk=due]")].find((b) => b.textContent === "Tomorrow").click()');
    await page.eval('document.querySelector("[data-qt=project]").click()');
    await page.eval(`document.querySelector('#qa-pop [data-pk=project][data-pv="${p.body.slug}"]').click()`);
    assert.match(await page.eval('document.querySelector(".draft .meta").textContent'), /Tomorrow/, 'the draft doesn’t show the new day');
    assert.match(await page.eval('document.querySelector(".draft .meta").textContent'), /Teeth/, 'the draft doesn’t show the project');
    await page.eval('document.querySelector("[data-act=qa-save]").click()');
    assert.ok(await page.waitFor('!document.getElementById("modal").innerHTML', 15000), 'the sheet stayed');
    const t = (await s.get('/api/state')).body.tasks.find((x) => x.title === 'Book the crown');
    assert.ok(t, 'not added');
    const tomorrow = new Date(`${today}T12:00:00`); tomorrow.setDate(tomorrow.getDate() + 1);
    assert.equal(t.due, tomorrow.toISOString().slice(0, 10));
    assert.equal(t.project, p.body.slug);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await s.stop(); }
});
