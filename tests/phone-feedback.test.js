// A bug report from the iPhone without a reachable Mac (2026-12-28: the form was there, Send answered "needs a computer",
// and nobody heard of it).
// - on this iPhone alone the app sends it to the developer's relay itself; not sent = the form stays, with the text
// - the developer's answer comes back to the report's task, and the reporter can answer it
// - with a Mac that is away it waits in the queue: the Mac sends it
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

test('a bug report from the phone without a Mac reaches the developer', { timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-phone-feedback-')), vault = path.join(dir, 'vault'), out = path.join(dir, 'web');
  fs.cpSync(path.join(ROOT, 'kit/vault'), vault, { recursive: true });
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-local.mjs'), out, '--mock', vault]);
  fs.writeFileSync(path.join(out, 'VERSION'), 'gubernos abc1234\n'); // gubernos-ios scripts/build-web.sh
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
  const calls = [];
  const relay = { down: true, comments: [], state: 'OPEN' };
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/relay') { // what the shell does (gubernos-ios Gubernos/Relay.swift), and the relay behind it
      let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
        const m = JSON.parse(b); calls.push(m);
        const say = (status, o) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(o));
        if (relay.down) return say(502, { error: 'no internet' });
        if (m.method === 'GET') return say(200, { state: relay.state, comments: relay.comments });
        return say(200, m.path === '/feedback' ? { issue: 7, key: 'k_e-y' } : { ok: true });
      });
      return;
    }
    const f = path.join(out, p);
    if (!f.startsWith(out) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('no');
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const page = await openPage(), base = `http://127.0.0.1:${server.address().port}/`;
  const until = async (js, what) => { for (let i = 0; i < 75; i++) { if (await page.eval(js)) return; await sleep(200); } assert.fail(what); };
  const open = async (mac = '') => {
    await page.goto(`${base}icons/`);
    await page.eval(`localStorage.clear(); localStorage.setItem('gubernos-mock-mac', ${JSON.stringify(mac)})`);
    await page.goto(`${base}local.html#/today`);
    await until('!!window.gubernosLocal && !!document.querySelector("#main .page")', 'the phone page did not start');
  };
  const write = async (text) => {
    await page.eval(`document.querySelector('[data-act="report"]').click()`);
    await until('!!document.querySelector("#fb-send")', 'the report form');
    await page.eval(`document.querySelector('#fb-text').value = ${JSON.stringify(text)}`);
  };
  const send = () => page.eval(`document.querySelector('#fb-send').click()`);
  const reports = () => page.eval(`fetch('/api/state').then((r) => r.json()).then((s) => s.tasks.filter((t) => (t.labels || []).includes('feedback')))`);
  try {
    await open();
    await write('The list jumps');
    assert.match(await page.eval(`document.querySelector('.fb').innerText`), /Goes to the app's developer[\s\S]*Send screenshots/, 'it says where it goes, and asks about the screen');

    // no internet: the text stays, nothing pretends to be sent
    await send();
    await until(`/Not sent \\(no internet\\)/.test(document.querySelector('#toast').innerText)`, 'the reason is shown');
    assert.equal(await page.eval(`document.querySelector('#fb-text').value`), 'The list jumps');
    assert.deepEqual(await reports(), [], 'no task for a report that did not go');

    // again, without the screenshots
    relay.down = false; calls.length = 0;
    await page.eval(`document.querySelector('#fb-share').checked = false`);
    await send();
    await until('!document.querySelector("#fb-send")', 'sent: the form closes');
    const { method, path: to, body } = calls[0], sent = JSON.parse(body);
    assert.equal(`${method} ${to}`, 'POST /feedback');
    assert.equal(sent.title, 'Bug: The list jumps'); assert.equal(sent.kind, 'bug'); assert.ok(sent.install);
    assert.match(sent.body, /The list jumps[\s\S]*Version \| iPhone app [\s\S]*abc1234[\s\S]*Computer \| none: this iPhone alone/);
    assert.ok(!sent.attachment, 'unticked: no screen');
    const [t] = await reports();
    assert.equal(t.status, 'wait'); assert.match(t.body, /report #7/);

    // with the screen this time: the same install
    await write('And another'); calls.length = 0;
    await send();
    await until('!document.querySelector("#fb-send")', 'sent again');
    const second = JSON.parse(calls.find((c) => c.path === '/feedback').body);
    assert.match(second.attachment, /<body/); assert.equal(second.install, sent.install);

    // the developer asks, the reporter answers, then it's done
    relay.comments = [{ from: 'developer', body: 'Which list?' }];
    await page.eval('window.gubernosAnswers()');
    const asked = (await reports()).find((x) => x.id === t.id);
    assert.equal(asked.agent_state, 'blocked'); assert.match(asked.body, /Which list\?/);
    calls.length = 0;
    await page.eval(`fetch('/api/tasks/${t.id}/reply-dev', { method: 'POST', body: JSON.stringify({ text: 'Today' }) }).then((r) => r.json())`);
    assert.equal(calls[0].path, '/feedback/7/reply?key=k_e-y'); assert.equal(JSON.parse(calls[0].body).body, 'Today');
    relay.state = 'CLOSED';
    await page.eval('window.gubernosAnswers()');
    assert.equal((await reports()).find((x) => x.id === t.id).agent_state, 'review');

    // a Mac that is away: the report waits for it, nothing goes out from here
    calls.length = 0;
    await open('https://my-mac.ts.net');
    await write('Away from the Mac');
    assert.ok(await page.eval(`!!document.querySelector('#fb-share')`), 'the same question about the screen');
    await send();
    await until(`/your Mac sends it/.test(document.querySelector('#toast').innerText)`, 'it says so');
    const queue = await page.eval(`JSON.parse(JSON.parse(localStorage.getItem('gubernos-data'))['outbox.json'])`);
    assert.deepEqual(queue.map((o) => `${o.method} ${o.url}`), ['POST /api/feedback']);
    const kept = JSON.parse(queue[0].body);
    assert.equal(kept.text, 'Away from the Mac'); assert.equal(kept.share, true); assert.ok(kept.snapshot);
    assert.equal(calls.length, 0);
  } finally { await page.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
