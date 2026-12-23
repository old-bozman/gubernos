// The iPhone's queued changes this Mac has already done (data/offline-seen.json, the last 500): the phone sends one again when
// the app was closed, or the answer got lost, after the Mac had saved it (gubernos-ios Gubernos/Outbox.swift). A change is
// known by when it was made and what it says.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA = process.env.GUBERNOS_DATA_DIR || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
const FILE = path.join(DATA, 'offline-seen.json');
const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return []; } };

export const key = (at, method, url, body) => crypto.createHash('sha256').update(JSON.stringify([at, method, url, body])).digest('hex').slice(0, 24);
export const has = (k) => read().includes(k);
export function add(k) {
  try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify([...read(), k].slice(-500))); } catch (e) { console.warn('[offline]', e.message); }
}
