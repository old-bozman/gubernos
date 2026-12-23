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

test('the dev queue prints queued tasks and local-check pull requests', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-dev-queue-'));
  fs.writeFileSync(path.join(dir, 'gh'), `#!/bin/sh
case "$2" in
  repos/old-bozman/gubernos/issues*labels=local-check*) echo '[{"html_url":"https://x/pull/6","title":"Review","pull_request":{}},{"html_url":"https://x/issues/7","title":"An issue"}]' ;;
  repos/old-bozman/gubernos-ios/*) echo "HTTP 502" >&2; exit 1 ;;
  *) echo '[]' ;;
esac\n`, { mode: 0o755 });
  const task = { id: 't1', title: 'Fix it', assigned: 'agent', agent: 'dev', agent_state: 'queued', status: 'new', labels: ['bug'] };
  const server = http.createServer((_, res) => res.end(JSON.stringify({ tasks: [task, { ...task, id: 't2', agent: 'other' }] })));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [path.join(ROOT, 'scripts/dev-queue.mjs'), '--now'],
      { env: { ...process.env, PORT: String(server.address().port), PATH: `${dir}:${process.env.PATH}` } });
    assert.equal(stdout, 't1 | Fix it [bug]\nhttps://x/pull/6 | Review [local-check]\n');
    assert.match(stderr, /gubernos-ios: pull requests not read/);
  } finally { server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
