// First import of a test file that loads lib/ in its own process: a throwaway vault, data and config, never the owner's.
// lib/config.js reads them once, at import, and exits without a vault (a clean machine, CI); static imports run in order,
// so this one has to stand above any '../lib/…'. (startServer() gives its server its own.)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-env-'));
for (const [name, sub] of [['GUBERNOS_VAULT', 'vault'], ['GUBERNOS_DATA_DIR', 'data'], ['GUBERNOS_CONFIG_DIR', 'config']]) {
  process.env[name] = path.join(dir, sub);
  fs.mkdirSync(process.env[name]);
}
process.once('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
