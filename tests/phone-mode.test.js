// The iPhone app without a reachable Mac: on this iPhone alone it is a way of working (no "Offline" pill, "needs a computer
// as the server"); with a Mac set that is away, a pill says so ("Without the Mac · …").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './helpers.js';
import { openPage } from './chrome.js';

test('phone alone: no Offline pill; a Mac away: "Without the Mac"', { timeout: 90000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-phone-mode-'));
  const vault = path.join(dir, 'vault'), out = path.join(dir, 'web');
  fs.cpSync(path.join(ROOT, 'kit/vault'), vault, { recursive: true });
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-local.mjs'), out, '--mock', vault]);
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    const f = path.join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(out) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.writeHead(404).end('no');
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/local.html#/today`;
  const page = await openPage();
  const ready = async () => { for (let i = 0; i < 50; i++) { if (await page.eval('!!window.gubernosLocal')) return true; await new Promise((ok) => setTimeout(ok, 200)); } return false; };
  const pill = () => page.eval(`[document.body.getAttribute('data-offline'), getComputedStyle(document.body, '::after').content]`);
  try {
    await page.goto(url);
    assert.ok(await ready(), 'the phone page started');
    const [attr, content] = await pill();
    assert.equal(attr, null, 'no pill on this iPhone alone');
    assert.ok(content === 'none' || content === 'normal', `nothing drawn: ${content}`);
    assert.ok(await page.eval(`document.documentElement.classList.contains('phone-alone')`));
    const r = await page.eval(`fetch('/api/agents/x', { method: 'POST', body: '{}' }).then((r) => r.json())`);
    assert.match(r.error, /computer as the server/);
    assert.doesNotMatch(r.error, /Offline/);

    await page.eval(`localStorage.setItem('gubernos-mock-mac', 'https://my-mac.ts.net'); location.reload()`);
    await new Promise((ok) => setTimeout(ok, 500));
    assert.ok(await ready(), 'the phone page started again');
    const [attr2] = await pill();
    assert.match(attr2 || '', /^Without the Mac · /);
    const r2 = await page.eval(`fetch('/api/agents/x', { method: 'POST', body: '{}' }).then((r) => r.json())`);
    assert.match(r2.error, /needs the Mac/);
  } finally { await page.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
