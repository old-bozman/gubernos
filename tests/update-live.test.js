// The developer's live copy (a git checkout of main) follows main; a checkout on another branch, someone's work, is left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './helpers.js';

const run = (cwd, cmd, args, env = {}) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', ...env } }).trim();

test('a worktree of main is updated with git; a checkout of dev is not managed', { timeout: 60000 }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-live-'));
  try {
    // the repo people release to, a working checkout of it on dev, and the live copy: a worktree on main
    const origin = path.join(d, 'origin'), work = path.join(d, 'work'), live = path.join(d, 'live');
    fs.mkdirSync(origin);
    run(origin, 'git', ['init', '-q', '-b', 'main']);
    for (const f of ['lib', 'public', 'scripts', 'tools', 'package.json', 'package-lock.json']) fs.cpSync(path.join(ROOT, f), path.join(origin, f), { recursive: true });
    run(origin, 'git', ['add', '.']); run(origin, 'git', ['commit', '-qm', 'one']);
    run(d, 'git', ['clone', '-q', origin, work]); run(work, 'git', ['checkout', '-qb', 'dev']);
    run(work, 'git', ['worktree', 'add', '-q', live, 'main']);
    fs.writeFileSync(path.join(origin, 'new.txt'), 'released'); run(origin, 'git', ['add', '.']); run(origin, 'git', ['commit', '-qm', 'two']);
    for (const n of ['vault', 'config', 'data']) fs.mkdirSync(path.join(d, n));
    fs.writeFileSync(path.join(d, 'config/config.json'), '{"port": 9}');
    const env = { GUBERNOS_VAULT: path.join(d, 'vault'), GUBERNOS_DATA_DIR: path.join(d, 'data'), GUBERNOS_CONFIG_DIR: path.join(d, 'config'), GUBERNOS_FEEDBACK_RELAY: '', NODE_PATH: '' };
    const status = (app) => {
      if (!fs.existsSync(path.join(app, 'node_modules'))) fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(app, 'node_modules'));
      return JSON.parse(run(app, process.execPath, ['--input-type=module', '-e', "const u = await import('./lib/update.js'); console.log(JSON.stringify(u.status())); process.exit(0)"], env));
    };
    assert.equal(status(work).managed, false, 'work in progress is nobody’s to update');
    const s = status(live);
    assert.deepEqual([s.managed, s.current], [true, run(live, 'git', ['rev-parse', '--short=7', 'HEAD'])]);
    fs.rmSync(path.join(live, 'node_modules')); // npm ci stands on its own; never through the link into this repo
    fs.mkdirSync(path.join(d, 'bin')); fs.writeFileSync(path.join(d, 'bin/npm'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const out = run(live, 'bash', ['scripts/update.sh'], { ...env, PATH: `${path.join(d, 'bin')}:${process.env.PATH}`, GUBERNOS_RESTART_CMD: `touch ${path.join(d, 'restarted')}` });
    assert.match(out, /Updated .* two/s); assert.ok(fs.existsSync(path.join(live, 'new.txt')) && fs.existsSync(path.join(d, 'restarted')));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
