#!/usr/bin/env node
// Builds the offline bundle the iOS app ships: the web app (public/), the vault-only core (lib/), the shims (local/)
// and the browser build of `yaml`, with index.html → local.html that boots through local/boot.js.
//   node scripts/build-local.mjs OUT_DIR [--mock VAULT_DIR]
// --mock: a test page that reads VAULT_DIR from vault.json instead of the native bridge (writes are logged, not saved).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const [out, ...rest] = process.argv.slice(2);
if (!out) { console.error('usage: build-local.mjs OUT_DIR [--mock VAULT_DIR]'); process.exit(2); }
const mock = rest[0] === '--mock' ? rest[1] : null;
const CORE = ['core-routes.js', 'vault.js', 'model.js', 'review.js', 'config.js', 'settings.js', 'pomodoros.js', 'cron.js', 'dates.js', 'commitments.js', 'reflection.js', 'daily.js', 'habits.js', 'clock.js', 'macfocus.js', 'wins.js', 'done-today.js', 'feedback.js', 'device-log.js'];

// what needs a model, with Claude through the API sent by the shell (the key in the iPhone's Keychain): chat, ✦ steps, inbox
// triage. Their ./llm.js is local/llm.js (the import map below).
const MODEL = ['claude-loop.js', 'openai-loop.js', 'gemini-loop.js', 'chat.js', 'assist.js', 'triage.js', 'article.js', 'voice-parse.js', 'planner.js'];
// every lib/ file a bundled file imports must be bundled, or the offline app hangs on "Reading your system folder"
for (const f of [...CORE, ...MODEL]) for (const [, dep] of fs.readFileSync(path.join(ROOT, 'lib', f), 'utf8').matchAll(/from '\.\/([\w-]+\.js)'/g)) {
  if (![...CORE, ...MODEL, 'llm.js', 'calendar.js', 'voice.js'].includes(dep)) { console.error(`build-local: lib/${f} imports ./${dep}, which is not bundled (CORE or MODEL in scripts/build-local.mjs)`); process.exit(1); }
}
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), out, { recursive: true });
fs.mkdirSync(path.join(out, 'lib'), { recursive: true });
for (const f of [...CORE, ...MODEL]) fs.copyFileSync(path.join(ROOT, 'lib', f), path.join(out, 'lib', f));
fs.cpSync(path.join(ROOT, 'local'), path.join(out, 'local'), { recursive: true });
// the interview's skill for the phone (local/onboarding.js): the vault copy on the phone has no hidden folders
fs.copyFileSync(path.join(ROOT, 'kit/vault/.claude/skills/onboarding/SKILL.md'), path.join(out, 'local', 'onboarding-skill.md'));
fs.cpSync(path.join(ROOT, 'node_modules', 'yaml', 'browser'), path.join(out, 'vendor', 'yaml'), { recursive: true }); // index.js adds the default export
fs.copyFileSync(path.join(ROOT, 'node_modules', 'yaml', 'LICENSE'), path.join(out, 'vendor', 'yaml', 'LICENSE'));

const importmap = { imports: {
  'node:fs': '/local/shims/fs.js', 'node:path': '/local/shims/path.js', 'node:child_process': '/local/shims/child_process.js', 'node:crypto': '/local/shims/crypto.js',
  yaml: '/vendor/yaml/index.js',
  '/public/recur.js': '/recur.js', // lib/cron.js imports ../public/recur.js; in the bundle public/ is the root
  '/public/parse.js': '/parse.js', // lib/voice-parse.js imports ../public/parse.js
  '/lib/llm.js': '/local/llm.js', // the model on the phone: the API through the shell
  '/lib/onboarding.js': '/local/onboarding.js', // the first interview on the phone, on its API key
  '/lib/voice.js': '/local/voice.js', // the Mac's speech engines: none on the phone (a bug report only asks which)
  '/lib/calendar.js': '/local/calendar.js', // no calendar on the phone yet: Plan the day plans the workday (lib/planner.js)
} };
let html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8')
  .replace('<link rel="manifest" href="/manifest.webmanifest">', '')
  .replace('<link rel="stylesheet" href="/app.css">', `<link rel="stylesheet" href="/app.css">\n  <script type="importmap">${JSON.stringify(importmap)}</script>`)
  .replace('<script type="module" src="/app.js"></script>', `${mock ? '<script src="/mock-bridge.js"></script>\n  ' : ''}<script type="module" src="/local/boot.js"></script>`);
fs.writeFileSync(path.join(out, 'local.html'), html);

// the starter kit (kit/vault + kit/dirs.json) as one file: the iPhone app creates a new vault from it with no Mac
// (gubernos-ios VaultStore.createSystem); text files only, VAULT_ROOT/ → the vault root, like kit.mjs without an Obsidian subfolder
const kit = { dirs: JSON.parse(fs.readFileSync(path.join(ROOT, 'kit', 'dirs.json'), 'utf8')), files: {} };
const walkKit = (rel = '') => {
  for (const e of fs.readdirSync(path.join(ROOT, 'kit', 'vault', rel), { withFileTypes: true })) {
    if (e.name === '.DS_Store') continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walkKit(r); else kit.files[r] = fs.readFileSync(path.join(ROOT, 'kit', 'vault', r), 'utf8').replaceAll('VAULT_ROOT/', '');
  }
};
walkKit();
fs.writeFileSync(path.join(out, 'kit.json'), JSON.stringify(kit));

if (mock) {
  fs.writeFileSync(path.join(out, 'VERSION'), 'gubernos mock\n'); // the app's: gubernos-ios scripts/build-web.sh
  const vault = {};
  const walk = (dir, rel = '') => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (e.name.endsWith('.md')) vault[r] = { text: fs.readFileSync(path.join(dir, e.name), 'utf8'), mtime: fs.statSync(path.join(dir, e.name)).mtimeMs };
    }
  };
  walk(path.resolve(mock));
  fs.writeFileSync(path.join(out, 'vault.json'), JSON.stringify({ vault, data: {}, config: null }));
  // /data writes survive a reload (localStorage), like the app's own files on the phone; vault writes are only logged
  fs.writeFileSync(path.join(out, 'mock-bridge.js'), `window.gubernosWrites = [];
window.gubernosMockBridge = { call: async (m) => {
  if (m.op === 'load') { const b = await (await fetch('/vault.json')).json(); b.data = JSON.parse(localStorage.getItem('gubernos-data') || '{}'); return b; }
  // the shell's Claude API call: the page that serves this bundle answers it (a test stands in for the API there)
  if (m.op === 'claude' || m.op === 'openai' || m.op === 'gemini') { const r = await fetch('/' + m.op, { method: 'POST', body: m.body }); const t = await r.text(); if (!r.ok) throw new Error(t || m.op + ' failed'); return t; }
  // a bug report to the developer's relay: the page that serves this bundle answers for it
  if (m.op === 'relay') { const r = await fetch('/relay', { method: 'POST', body: JSON.stringify(m) }); return { status: r.status, text: await r.text() }; }
  if (m.op === 'native') { const v = localStorage.getItem('gubernos-mock-vendor') || 'anthropic'; const mac = localStorage.getItem('gubernos-mock-mac') || ''; return v === 'none' ? { mac, claudeKey: false, keyVendor: '' } : { mac, claudeKey: true, keyVendor: v }; } // which key and Mac a test's phone has
  window.gubernosWrites.push(m);
  // the queue for the Mac (gubernos-ios Gubernos/Outbox.swift): the page adds and settles, the shell adds too
  if (['queue', 'queued', 'settleQueue'].includes(m.op)) {
    const d = JSON.parse(localStorage.getItem('gubernos-data') || '{}'), have = JSON.parse(d['outbox.json'] || '[]');
    if (m.op === 'queued') return have;
    d['outbox.json'] = JSON.stringify(m.op === 'queue' ? [...have, ...m.items] : [...m.keep, ...have.slice(m.count)]);
    localStorage.setItem('gubernos-data', JSON.stringify(d));
    return { ok: true };
  }
  if (m.op === 'write' && m.path.startsWith('/data/')) { const d = JSON.parse(localStorage.getItem('gubernos-data') || '{}'); d[m.path.slice(6)] = m.text; localStorage.setItem('gubernos-data', JSON.stringify(d)); }
  return { ok: true };
} };\n`);
}
console.log(`built ${out}${mock ? ` (mock vault: ${Object.keys(JSON.parse(fs.readFileSync(path.join(out, 'vault.json'))).vault).length} files)` : ''}`);
