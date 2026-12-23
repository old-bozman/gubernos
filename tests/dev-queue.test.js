// The dev session's queue (scripts/dev-queue.mjs): queued dev tasks, and pull requests a cloud session handed over with the
// label local-check. gh is a stub; a repo it can't read doesn't hide the rest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './helpers.js';
import './vault-env.js';

async function stub() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-dev-queue-')), prs = path.join(dir, 'prs.json');
  fs.writeFileSync(path.join(dir, 'gh'), `#!/bin/sh
case "$2" in
  repos/old-bozman/gubernos/issues*labels=local-check*) cat '${prs}' ;;
  repos/old-bozman/gubernos-ios/*) echo "HTTP 502" >&2; exit 1 ;;
  *) echo '[]' ;;
esac\n`, { mode: 0o755 });
  const s = { tasks: [], label: (list) => fs.writeFileSync(prs, JSON.stringify(list)) };
  s.label([]);
  const server = http.createServer((_, res) => res.end(JSON.stringify({ tasks: s.tasks })));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  // ms: how long to wait for it to end by itself
  s.run = (args = [], ms = 20_000) => promisify(execFile)(process.execPath, [path.join(ROOT, 'scripts/dev-queue.mjs'), ...args],
    { timeout: ms, env: { ...process.env, DEV_FALLBACK_DATA: dir, PORT: String(server.address().port), PATH: `${dir}:${process.env.PATH}` } });
  s.close = () => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); };
  return s;
}
const pr = { html_url: 'https://x/pull/6', title: 'Review', pull_request: {}, author_association: 'OWNER' };

test('the dev queue prints queued tasks and the owner’s local-check pull requests', async () => {
  const s = await stub();
  try {
    const task = { id: 't1', title: 'Fix it', assigned: 'agent', agent: 'dev', agent_state: 'queued', status: 'new', labels: ['bug'] };
    s.tasks = [task, { ...task, id: 't2', agent: 'other' }];
    s.label([pr, { ...pr, html_url: 'https://x/pull/8', author_association: 'NONE' }, { ...pr, html_url: 'https://x/issues/7', pull_request: undefined }]);
    const { stdout, stderr } = await s.run(['--now']);
    assert.equal(stdout, 't1 | Fix it [bug]\nhttps://x/pull/6 | Review [local-check]\n');
    assert.match(stderr, /gubernos-ios: pull requests not read/);
  } finally { s.close(); }
});

test('a check cut off by a restart is printed again; an answered one is not', async () => {
  const s = await stub();
  try {
    s.label([pr]);
    const line = 'https://x/pull/6 | Review [local-check]\n';
    assert.equal((await s.run()).stdout, line, 'the waiting watcher ends on it');
    assert.equal((await s.run()).stdout, line, 'restarted before the answer: again');
    s.label([]); // answered, the label is off
    await assert.rejects(s.run([], 3000), (e) => e.killed && e.stdout === '', 'nothing to take: it waits');
  } finally { s.close(); }
});
