#!/usr/bin/env node
// npm test: node --test under a deadline. A test process that dies halfway through a message leaves node's runner spinning for
// ever in its output parser (--test-timeout can't reach it: that loop never yields), and a hung run blocks a release silently.
// So the whole run has a limit: past it, everything is killed and the run fails, saying why.
//   node tests/run.mjs [files…]     default: every tests/*.test.js
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// a container or a service may start without USER, and scripts/setup.sh needs it
process.env.USER ||= os.userInfo().username;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) for (const f of fs.readdirSync(HERE).sort()) if (f.endsWith('.test.js')) files.push(path.join(HERE, f));
// --test-force-exit: a test file whose tests are done exits even if something it started still holds the event loop (2026-11-09:
// onboard.test.js stayed alive with no child left until the deadline, three releases in a row)
const LIMIT = Number(process.env.GUBERNOS_TEST_LIMIT_MS) || 5 * 60 * 1000;

const child = spawn(process.execPath, ['--test', '--test-timeout=120000', '--test-force-exit', ...files], { stdio: 'inherit', detached: true });
const killAll = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } };
process.once('SIGINT', () => { killAll(); process.exit(130); });
process.once('SIGTERM', () => { killAll(); process.exit(143); });
const timer = setTimeout(() => {
  console.error(`\n✗ the test run was still going after ${Math.round(LIMIT / 1000)} s: stopped it, this counts as a failure`);
  // what was still running (the test files and anything they started): the one to look at next time
  try {
    const ps = spawnSync('ps', ['-A', '-o', 'pid=,pgid=,etime=,command='], { encoding: 'utf8' }).stdout.split('\n')
      .filter((l) => l.trim().split(/\s+/)[1] === String(child.pid) && !l.includes(' ps -A'));
    console.error(`  still running:\n${ps.map((l) => { l = l.trim(); return `    ${l.length > 240 ? `${l.slice(0, 60)} … ${l.slice(-170)}` : l}`; }).join('\n')}`); // the end: a test file's name
  } catch { /* the kill matters more */ }
  killAll();
  process.exit(1);
}, LIMIT);
child.on('exit', (code, signal) => { clearTimeout(timer); process.exit(code ?? (signal ? 1 : 0)); });
