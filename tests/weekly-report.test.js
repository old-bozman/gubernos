// The weekly report (2026-11-29 Alex): on the first day of the week, last week's habits and tasks in the chat, and the
// whole report as a page; on by default, off in Settings.
import './vault-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './helpers.js';
import { openPage } from './chrome.js';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('last week in the chat on the first day of the week, and as a page', { timeout: 90000 }, async () => {
  const s = await startServer();
  const page = await openPage();
  try {
    const api = async (m, u, b) => (await fetch(`${s.url}${u}`, { method: m, headers: { 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) })).json();
    // a week start that makes today one of its first two days, so the report for the week that just ended is due
    // (Sunday or Monday start: on Wednesday–Saturday neither does, and nothing is due)
    const today = new Date(), day = today.getDay(); // 0 Sunday … 6 Saturday
    const weekday = day === 0 || day === 1 ? ['sunday', 'monday'][day] : day === 2 ? 'monday' : null;
    await api('PATCH', '/api/settings', { weeklyReport: true, ...(weekday ? { weekStart: weekday } : {}) });
    if (!weekday) {
      for (const w of ['sunday', 'monday']) { await api('PATCH', '/api/settings', { weekStart: w }); assert.equal((await api('GET', '/api/weekly-report/status')).due, false, 'mid-week: nothing due'); }
      return;
    }
    const y = new Date(today); y.setDate(y.getDate() - 2);
    const done = path.join(s.vault, '80_archive', '20261101-100000-ship-it.md');
    fs.mkdirSync(path.dirname(done), { recursive: true });
    fs.writeFileSync(done, `---\ntype: task\ntitle: "Ship the release"\nstatus: done\npriority: planned\nassigned: me\ncompleted: ${y.toISOString()}\n---\n\n# Ship the release\n`);

    const st = await api('GET', '/api/weekly-report/status');
    assert.equal(st.due, true); assert.equal(st.seen, false);
    const r = await api('POST', '/api/weekly-report/open', { seen: false });
    assert.match(r.text, /\*\*Your week · /);
    assert.match(r.text, /\*\*Done:\*\* 1 task/);
    assert.deepEqual(r.actions.map((a) => a.type), ['weekly_report']);

    const html = await (await fetch(`${s.url}/weekly-report.html?week=${r.week}`)).text();
    assert.match(html, /<h1>.*week<\/h1>/);
    assert.match(html, /Ship the release/);
    const dl = await fetch(`${s.url}/weekly-report.html?week=${r.week}&download=1`);
    assert.match(dl.headers.get('content-disposition') || '', /attachment; filename="gubernos-week-\d{4}-\d{2}-\d{2}\.html"/);

    // the app opens the chat with it, once
    await page.resize(402, 874);
    await page.goto(`${s.url}/#/today`);
    assert.ok(await page.waitFor('[...document.querySelectorAll("#chat .md")].some((x) => /Your week/.test(x.textContent))', 15000), 'the chat did not open with the report');
    assert.ok(await page.eval('[...document.querySelectorAll("#chat button")].some((b) => /whole report/.test(b.textContent))'), 'no button for the page');
    assert.equal((await api('GET', '/api/weekly-report/status')).seen, true);

    // off in Settings: nothing due
    await api('PATCH', '/api/settings', { weeklyReport: false });
    assert.equal((await api('GET', '/api/weekly-report/status')).due, false);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); await s.stop(); }
});

test('the report text: days, wins, habits', async () => {
  const { text } = await import('../lib/weekly-report.js');
  const t = text({ week: { start: '2026-11-22', end: '2026-11-28' }, wins: [{ text: 'Ship it · [[x]]', done: true }, { text: 'Rest', done: false }], done: [{}, {}], dropped: 0, byAgents: 1,
    won: 3, withOne: 7, planned: 14, planDone: 4, days: [], good: 1, inbox: 2, overdue: 0, reflections: 0,
    habits: [{ title: 'Run', done: 6, due: 2, perWeek: 2, good: true }, { title: 'Read', done: 7, due: 7, good: true }, { title: 'Dutch', done: 1, due: 7, good: false }] });
  assert.match(t, /Days won\*\* \(#1 done\): 3 of 7 · plan 4\/14 done/);
  assert.match(t, /Wins:\*\* 1\/2 · ✓ Ship it · ✗ Rest/);
  assert.match(t, /Done:\*\* 2 tasks \(1 by agents\)/);
  assert.match(t, /Strongest: Run 6\/2 a week, Read 7\/7/);
  assert.match(t, /Slipping: Dutch 1\/7/);
  assert.match(t, /inbox 2/);
});
