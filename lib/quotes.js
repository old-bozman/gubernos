// A quote to open the morning brief (2026-12-16 Alex: Stoics and the like, on time, love and work, to start each morning).
// From the vault's 40_reference/personal-os/morning-quotes.md, which Alex edits: sections ## Time, ## Love, ## Work, one
// `- "Quote" — Author, source` per line. The sections take turns a day each, and each goes through its quotes in order,
// so nothing repeats until its section has gone round. No file or no quotes: no quote.
import fs from 'node:fs';
import path from 'node:path';
import { VAULT } from './config.js';

export const FILE = () => path.join(VAULT, '40_reference', 'personal-os', 'morning-quotes.md');
const ORDER = ['time', 'love', 'work'];

export function parse(md) {
  const out = {};
  let sec = null;
  for (const line of String(md).split('\n')) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { sec = h[1].toLowerCase(); continue; }
    const m = sec && line.match(/^\s*[-*]\s+["“](.+?)["”]\s*[—–-]+\s*(.+?)\s*$/);
    if (m) (out[sec] ||= []).push({ text: m[1], by: m[2] });
  }
  return out;
}

// the day's quote: date YYYY-MM-DD → { text, by } | null
export function forDay(date, md = read()) {
  const all = parse(md), secs = ORDER.filter((s) => all[s]?.length);
  if (!secs.length) return null;
  const n = Math.round(Date.parse(`${date}T12:00:00Z`) / 864e5);
  const list = all[secs[n % secs.length]];
  return list[Math.floor(n / secs.length) % list.length];
}
function read() { try { return fs.readFileSync(FILE(), 'utf8'); } catch { return ''; } }
