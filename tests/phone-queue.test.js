// The iPhone without a reachable Mac: what is changed there is not lost.
// - on this iPhone alone the day's file (check-ins, #1, the plan) is saved into the owner's files; before, it only waited for a Mac
// - the queue for the Mac has two writers, the page and the app (a notification's Done, the watch): neither drops the other's
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './helpers.js';
import { openPage } from './chrome.js';

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const task = (title, due) => `---\ntype: task\ntitle: "${title}"\nstatus: new\npriority: planned\nassigned: me\ndue: ${due}\n---\n\n# ${title}\n`;

async function phone() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-phone-queue-'));
  const vault = path.join(dir, 'vault'), out = path.join(dir, 'web'), today = iso(new Date());
  fs.cpSync(path.join(ROOT, 'kit/vault'), vault, { recursive: true });
  for (const d of ['10_tasks', '05_model/habits']) fs.mkdirSync(path.join(vault, d), { recursive: true });
  fs.writeFileSync(path.join(vault, '05_model/habits/water.md'), '---\ntype: habit\nkind: build\nstatus: active\n---\n\n# Water\n');
  fs.writeFileSync(path.join(vault, '10_tasks/call.md'), task('Call the bank', today));
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-local.mjs'), out, '--mock', vault]);
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    const f = path.join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(out) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('no');
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const page = await openPage(), base = `http://127.0.0.1:${server.address().port}/`;
  const p = {
    page, today,
    // the app opens with this queue and Mac address
    async open({ mac = '', queue = [] } = {}) {
      await page.goto(`${base}icons/`); // the same origin without the app: its storage can be set first
      await page.eval(`localStorage.setItem('gubernos-mock-mac', ${JSON.stringify(mac)}); localStorage.setItem('gubernos-data', ${JSON.stringify(JSON.stringify({ 'outbox.json': JSON.stringify(queue) }))})`);
      await page.goto(`${base}local.html#/today`);
      for (let i = 0; i < 75; i++) { if (await page.eval('!!window.gubernosLocal && !!document.querySelector("#main .page")')) return; await sleep(200); }
      assert.fail('the phone page did not start');
    },
    api: (method, url, body) => page.eval(`fetch(${JSON.stringify(url)}, { method: '${method}', ${body ? `body: ${JSON.stringify(JSON.stringify(body))}` : ''} }).then((r) => r.json())`),
    queue: () => page.eval(`JSON.parse(JSON.parse(localStorage.getItem('gubernos-data') || '{}')['outbox.json'] || '[]').map((o) => o.method + ' ' + o.url)`),
    // the last text the page saved to a file of the vault
    saved: (rel) => page.eval(`window.gubernosWrites.filter((w) => w.op === 'write' && w.path === '/vault/' + ${JSON.stringify(rel)}).at(-1)?.text || null`),
    moved: () => page.eval(`window.gubernosWrites.filter((w) => w.op === 'move').map((w) => w.from)`),
    // the app adds to the queue itself, as Outbox.add does
    async appQueues(op) { await page.eval(`(async () => { await window.gubernosMockBridge.call({ op: 'queue', items: [${JSON.stringify(op)}] }); await window.gubernosQueueChanged?.(); })()`); },
    async close() { await page.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); },
  };
  return p;
}
const done = (at = new Date()) => ({ method: 'POST', url: '/api/tasks/call/complete', body: '{}', at: at.toISOString(), why: 'a notification button' });

test('on this iPhone alone the day is saved into the files, and what waited in the queue too', { timeout: 120000 }, async () => {
  const p = await phone();
  try {
    await p.open();
    const day = `50_reviews/daily/${p.today}.md`;
    await p.api('PUT', '/api/habits/water/checkin', { date: p.today, done: true });
    assert.match(await p.saved(day) || '', /- \[x\] \[\[water\]\]/, 'the check-in is in the day’s file');
    await p.api('PUT', '/api/day/one', { text: 'Ship it' });
    assert.match(await p.saved(day), /#1: Ship it[\s\S]*\[x\] \[\[water\]\]/, '#1 joins it');
    assert.deepEqual(await p.queue(), [], 'nothing waits for a Mac there isn’t');

    // the app, open, gets a Done from a notification
    await p.appQueues(done());
    assert.deepEqual(await p.moved(), ['/vault/10_tasks/call.md'], 'the task is completed in the files');
    assert.deepEqual(await p.queue(), []);
    assert.ok(!(await p.api('GET', '/api/state')).tasks.some((t) => t.id === 'call' && t.status !== 'done'), 'and in the app');

    // the queue an earlier version left behind: check-ins of a past day go into that day; a task already saved isn't made again
    const then = new Date(Date.now() - 3 * 864e5), why = 'the day’s file is written by the Mac (several writers)', at = then.toISOString();
    await p.open({ queue: [
      { method: 'PUT', url: '/api/habits/water/checkin', body: JSON.stringify({ date: iso(then), done: true }), at, why },
      { method: 'PUT', url: '/api/day/one', body: JSON.stringify({ text: 'Old one' }), at, why },
      { method: 'POST', url: '/api/tasks', body: JSON.stringify({ title: 'Already saved', due: iso(then) }), at, why },
      { method: 'POST', url: '/api/timers/x/stop', body: '{}', at, why: 'from the watch' },
    ] });
    assert.match(await p.saved(`50_reviews/daily/${iso(then)}.md`) || '', /#1: Old one[\s\S]*\[x\] \[\[water\]\]/, 'both in the day they were made');
    assert.equal((await p.api('GET', '/api/state')).tasks.filter((t) => t.title === 'Already saved').length, 0);
    assert.deepEqual(await p.queue(), ['POST /api/timers/x/stop'], 'only what needs a Mac still waits');
  } finally { await p.close(); }
});

test('with the Mac away the app’s and the page’s queued changes both stay, and the page shows them', { timeout: 120000 }, async () => {
  const p = await phone();
  try {
    await p.open({ mac: 'https://my-mac.ts.net' });
    await p.appQueues(done());
    assert.ok(!(await p.api('GET', '/api/state')).tasks.some((t) => t.id === 'call' && t.status !== 'done'), 'the page shows the task done');
    await p.api('PUT', '/api/habits/water/checkin', { date: p.today, done: true });
    assert.deepEqual(await p.queue(), ['POST /api/tasks/call/complete', 'PUT /api/habits/water/checkin']);
    assert.equal(await p.saved(`50_reviews/daily/${p.today}.md`), null, 'the day’s file is left to the Mac');
    assert.deepEqual(await p.moved(), [], 'and the Mac completes the task');
    assert.match(await p.page.eval(`document.body.getAttribute('data-offline')`), /2 changes waiting/);
  } finally { await p.close(); }
});
