// The iPhone without a reachable Mac: what is changed there is not lost.
// - on this iPhone alone the day's file (check-ins, #1, the plan) is saved into the owner's files; before, it only waited for a Mac
// - saved halfway, then the app is closed or the answer lost: the next start finishes the rest and makes nothing twice
// - the queue for the Mac has two writers, the page and the app (a notification's Done, the watch): neither drops the other's
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { ROOT, startServer } from './helpers.js';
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
    // the page queues a change of its own before it has heard of the app's
    await p.page.eval(`window.gubernosMockBridge.call({ op: 'queue', items: [${JSON.stringify(done())}] })`);
    await p.api('PUT', '/api/habits/water/checkin', { date: p.today, done: true });
    assert.deepEqual(await p.queue(), ['POST /api/tasks/call/complete', 'PUT /api/habits/water/checkin']);
    await p.page.eval('window.gubernosQueueChanged()');
    assert.ok(!(await p.api('GET', '/api/state')).tasks.some((t) => t.id === 'call' && t.status !== 'done'), 'the page shows the task done');
    assert.equal(await p.saved(`50_reviews/daily/${p.today}.md`), null, 'the day’s file is left to the Mac');
    assert.deepEqual(await p.moved(), [], 'and the Mac completes the task');
    assert.match(await p.page.eval(`document.body.getAttribute('data-offline')`), /2 changes waiting/);
  } finally { await p.close(); }
});

// ---------- saved halfway, then started again ----------

// The phone's disk, kept across restarts: every write, move and queue change of the page goes through step(), which can close
// the app right after the Nth of them (the page never hears back) or refuse some.
async function phoneWithDisk(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-phone-half-')), vault = path.join(dir, 'vault'), out = path.join(dir, 'web');
  fs.cpSync(path.join(ROOT, 'kit/vault'), vault, { recursive: true });
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-local.mjs'), out, '--mock', vault]);
  const kit = JSON.parse(fs.readFileSync(path.join(out, 'vault.json'), 'utf8')).vault;
  const p = { disk: null, queue: [], steps: 0, closeAfter: Infinity, closed: false, refuse: () => false };
  p.reset = (queue) => Object.assign(p, { disk: { ...kit, ...Object.fromEntries(Object.entries(files).map(([k, text]) => [k, { text, mtime: Date.now() - 6e4 }])) }, queue, steps: 0, closeAfter: Infinity, closed: false });
  const step = (m) => {
    if (p.closed) return 'closed';
    if (m.op === 'queued') return p.queue;
    if (p.refuse(m)) return 'refused';
    const rel = (x) => x.replace('/vault/', '');
    if (m.op === 'queue') p.queue = [...p.queue, ...m.items];
    else if (m.op === 'settleQueue') p.queue = [...m.keep, ...p.queue.slice(m.count)];
    else if (m.op === 'write') p.disk[rel(m.path)] = { text: m.text, mtime: Date.now() };
    else { p.disk[rel(m.to)] = p.disk[rel(m.from)]; delete p.disk[rel(m.from)]; }
    if (++p.steps >= p.closeAfter) { p.closed = true; return 'closed'; }
    return { ok: true };
  };
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x').pathname, f = path.join(out, decodeURIComponent(url));
    const json = (x) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(x));
    if (url === '/vault.json') return json({ vault: p.disk, data: {}, config: null });
    if (url === '/step') { let b = ''; return req.on('data', (d) => { b += d; }).on('end', () => json(step(JSON.parse(b)))); }
    if (!f.startsWith(out) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('no');
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const page = await openPage(), base = `http://127.0.0.1:${server.address().port}/`;
  await page.onNewDocument(`{ let real; Object.defineProperty(window, 'gubernosMockBridge', { get: () => real, set: (v) => { real = { call: async (m) => {
    if (m.op === 'load') return { ...await v.call(m), data: { 'outbox.json': JSON.stringify(await (await fetch('/step', { method: 'POST', body: '{"op":"queued"}' })).json()) } };
    if (!['queue', 'queued', 'settleQueue', 'move'].includes(m.op) && !(m.op === 'write' && m.path.startsWith('/vault/'))) return v.call(m);
    const r = await (await fetch('/step', { method: 'POST', body: JSON.stringify(m) })).json();
    if (r === 'closed') return new Promise(() => {});
    if (r === 'refused') throw new Error('refused');
    return r;
  } }; } }); }`);
  // starts the app; false: it was closed on the way
  p.start = async () => {
    p.closed = false;
    await page.goto(`${base}icons/`);
    await page.goto(`${base}local.html#/today`);
    for (let i = 0; i < 300; i++) {
      if (p.closed) return false;
      if (await page.eval('!!window.gubernosLocal && !!document.querySelector("#main .page")')) return true;
      await sleep(50);
    }
    assert.fail('the phone page did not start');
  };
  p.api = (method, url, body) => page.eval(`fetch(${JSON.stringify(url)}, { method: '${method}', body: ${JSON.stringify(JSON.stringify(body || {}))} }).then((r) => r.json())`);
  p.names = (folder, word) => Object.keys(p.disk).filter((f) => f.startsWith(folder) && f.includes(word));
  p.close = async () => { await page.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); };
  return p;
}
const daily = (due) => task('Water the plants', due).replace('assigned: me', 'assigned: me\nrecurrence: "0 9 * * *"');
const tomorrow = () => iso(new Date(Date.now() + 864e5));

test('alone, closed after any step of saving the queue: the next start finishes it, nothing is made twice', { timeout: 180000 }, async () => {
  const today = iso(new Date()), p = await phoneWithDisk({ '10_tasks/plants.md': daily(today), '10_tasks/call.md': task('Call the bank', today),
    '10_tasks/list.md': `${task('Shopping', today)}\n## Subtasks\n\n- [ ] Milk\n- [ ] Eggs\n- [ ] Salt\n`, '20_projects/home.md': '---\ntype: project\nstatus: active\n---\n\n# Home\n' });
  const at = new Date(Date.now() - 1000).toISOString(), why = 'from the watch';
  const queue = () => [
    { method: 'POST', url: '/api/items', body: JSON.stringify({ text: 'Said to the watch' }), at, why },
    { method: 'POST', url: '/api/tasks/plants/complete', body: '{}', at, why },
    { method: 'POST', url: '/api/tasks', body: JSON.stringify({ title: 'Buy bread' }), at, why },
    { method: 'POST', url: '/api/tasks/call/complete', body: '{}', at, why },
    { method: 'POST', url: '/api/tasks/list/log', body: JSON.stringify({ author: 'me', text: 'Rang twice\nand again' }), at, why },
    { method: 'POST', url: '/api/projects/home/note', body: JSON.stringify({ text: 'Paint is blue' }), at, why },
    { method: 'PATCH', url: '/api/tasks/list', body: JSON.stringify({ toggleCheck: 0, was: { text: 'Milk', done: false } }), at, why },
    { method: 'PATCH', url: '/api/tasks/list', body: JSON.stringify({ removeCheck: 1, was: { text: 'Eggs', done: false } }), at, why },
    { method: 'PATCH', url: '/api/tasks/list', body: JSON.stringify({ addSubtask: 'Bread' }), at, why },
  ];
  try {
    p.reset(queue());
    assert.equal(await p.start(), true);
    const all = p.steps;
    assert.ok(all >= 19, `every change is taken off the queue on its own (${all} steps)`);
    for (let n = 1; n <= all; n++) {
      p.reset(queue()); p.closeAfter = n;
      assert.equal(await p.start(), false, `closed after step ${n}`);
      p.closeAfter = Infinity;
      assert.equal(await p.start(), true);
      const at_ = `closed after step ${n} of ${all}`;
      assert.equal(p.names('', 'said-to-the-watch').length, 1, `${at_}: one inbox item`);
      assert.equal(p.names('', 'buy-bread').length, 1, `${at_}: one task`);
      assert.match(p.disk['10_tasks/plants.md'].text, new RegExp(`due: "?${tomorrow()}`), `${at_}: the recurring task rolled on once`);
      assert.deepEqual(p.names('', '/call'), ['80_archive/call.md'], `${at_}: the done task is archived`);
      assert.equal(p.disk['10_tasks/list.md'].text.match(/Rang twice\n {2}and again/g)?.length, 1, `${at_}: one log line`);
      assert.equal(p.disk['20_projects/home.md'].text.match(/Paint is blue/g)?.length, 1, `${at_}: one project note`);
      assert.deepEqual(p.disk['10_tasks/list.md'].text.match(/^- \[.\] .+$/gm), ['- [x] Milk', '- [ ] Salt', '- [ ] Bread'], `${at_}: the list`);
      assert.deepEqual(p.queue, [], `${at_}: nothing waits`);
    }
  } finally { await p.close(); }
});

test('alone, the task saved and the day’s file not: after a restart only the day is finished', { timeout: 120000 }, async () => {
  const today = iso(new Date()), p = await phoneWithDisk({ '10_tasks/plants.md': daily(today) }), day = `50_reviews/daily/${today}.md`;
  try {
    p.reset([]);
    await p.start();
    await p.api('PUT', '/api/day/one', { text: 'Water the plants', link: 'plants' });
    p.refuse = (m) => m.op === 'write' && m.path.includes('/daily/');
    await p.api('POST', '/api/tasks/plants/complete');
    assert.match(p.disk['10_tasks/plants.md'].text, new RegExp(`due: "?${tomorrow()}`));
    assert.equal(p.queue.length, 1, 'the change waits');
    const before = p.disk[day].text;
    p.refuse = () => false;
    await p.start();
    assert.match(p.disk['10_tasks/plants.md'].text, new RegExp(`due: "?${tomorrow()}`), 'not rolled on twice');
    assert.notEqual(p.disk[day].text, before, 'the day has it now');
    assert.equal((await p.api('GET', '/api/day/plan').catch(() => null))?.one?.done ?? /- \[x\].*Water the plants|#1: .*✓/.test(p.disk[day].text), true, p.disk[day].text);
    assert.deepEqual(p.queue, []);

    // a task added to a day already planned (found by gtd-app: it was made twice)
    await p.api('PUT', '/api/day/plan', { tasks: [{ id: 'plants', minutes: 10 }] });
    p.refuse = (m) => m.op === 'write' && m.path.includes('/daily/');
    const made = await p.api('POST', '/api/tasks', { title: 'Buy bread', due: today });
    assert.equal(p.queue.length, 1, 'the new task waits for the day');
    p.refuse = () => false;
    await p.start();
    assert.deepEqual(p.names('', 'buy-bread'), [`10_tasks/${made.id}.md`], 'one task');
    assert.ok(p.disk[day].text.includes(made.id), 'the day has it');
    assert.deepEqual(p.queue, []);
  } finally { await p.close(); }
});

test('the Mac saved a queued change but the phone never heard: sent again, it isn’t done twice', { timeout: 60000 }, async () => {
  const s = await startServer(), today = iso(new Date()), at = new Date(Date.now() - 5000).toISOString();
  const send = async (method, url, body) => { const r = await fetch(s.url + url, { method, headers: { 'content-type': 'application/json', 'x-gubernos-at': at }, body: JSON.stringify(body) }); assert.equal(r.status, 200, await r.text()); };
  const files = (word) => ['10_tasks', '01_inbox', '80_archive'].flatMap((d) => (fs.existsSync(`${s.vault}/${d}`) ? fs.readdirSync(`${s.vault}/${d}`) : [])).filter((f) => f.includes(word));
  try {
    fs.mkdirSync(`${s.vault}/10_tasks`, { recursive: true });
    fs.writeFileSync(`${s.vault}/10_tasks/plants.md`, daily(today));
    fs.writeFileSync(`${s.vault}/10_tasks/call.md`, task('Call the bank', today));
    const all = async () => {
      await send('POST', '/api/items', { text: 'Said to the watch' });
      await send('POST', '/api/tasks', { title: 'Buy bread', due: today });
      await send('POST', '/api/tasks/plants/complete', { due: today });
    };
    await all(); await send('POST', '/api/tasks/call/log', { author: 'me', text: 'Rang twice' });
    await all(); await send('POST', '/api/tasks/call/log', { author: 'me', text: 'Rang twice' });
    const once = () => {
      assert.equal(files('said-to-the-watch').length, 1); assert.equal(files('buy-bread').length, 1);
      assert.match(fs.readFileSync(`${s.vault}/10_tasks/plants.md`, 'utf8'), new RegExp(`due: "?${tomorrow()}`));
      assert.equal(fs.readFileSync(`${s.vault}/10_tasks/call.md`, 'utf8').match(/Rang twice/g).length, 1);
    };
    once();
    // the Mac stopped between saving the files and noting the change as done (or the files came through iCloud first)
    fs.rmSync(path.join(s.dir, 'data/offline-seen.json'));
    await all(); once();
    // the phone had an older copy: Done for today's occurrence, ticked while it still showed yesterday's, isn't skipped
    fs.writeFileSync(`${s.vault}/10_tasks/plants.md`, daily(today));
    await send('POST', '/api/tasks/plants/complete', { due: iso(new Date(Date.now() - 864e5)) });
    assert.match(fs.readFileSync(`${s.vault}/10_tasks/plants.md`, 'utf8'), new RegExp(`due: "?${tomorrow()}`));
  } finally { await s.stop(); }
});
