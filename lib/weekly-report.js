// The weekly report (2026-11-29 Alex: useful to every user, so they start following their week): on the first day of
// the owner's week (Settings → Week starts on), last week's habits and tasks come into the chat, with the whole report
// as a page to open or save. On by default (Settings → Weekly report). Built by code from the Weekly review's numbers
// (lib/review.js weekly()), no model: it can't invent anything, and it works with any key or none.
// Kept in data/weekly-report/<week start>.json with when it was seen; a push comes with the morning digest
// (lib/notify.js). Shown the first time the app opens in the first two days of the week (the days the Weekly review
// still looks back).
import fs from 'node:fs';
import path from 'node:path';
import { weekly, reviewWeek } from './review.js';
import { weekStartDate, listAreas, titleOf } from './model.js';
import { localDate } from './vault.js';
import { profile } from './config.js';
import * as Settings from './settings.js';

const DATA = process.env.GUBERNOS_DATA_DIR || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
const DIR = path.join(DATA, 'weekly-report');
export const enabled = () => Settings.get().weeklyReport !== false;
const fileOf = (start) => path.join(DIR, `${start}.json`);
const load = (start) => { try { return JSON.parse(fs.readFileSync(fileOf(start), 'utf8')); } catch { return null; } };
const save = (r) => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(fileOf(r.week.start), JSON.stringify(r, null, 1)); return r; };
const plus = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return localDate(d); };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const day = (iso, o = { day: 'numeric', month: 'short' }) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', o);
const rate = (h) => (h.due ? h.done / h.due : 0);

// the week a report is due for now: the one that just ended, during the first two days of the new week
export function dueWeek(now = new Date()) {
  const today = localDate(now), start = localDate(weekStartDate(now));
  if (today > plus(start, 1)) return null;
  return reviewWeek(now); // within the first two days: the week that ended
}

// The numbers of a week that ended, from the Weekly review (now = a moment in the first two days after it)
export function numbers(start) {
  const r = weekly(new Date(`${plus(start, 7)}T12:00:00`));
  const days = r.days?.days || [], habits = [...(r.days?.habits || [])].sort((a, b) => rate(b) - rate(a) || a.title.localeCompare(b.title));
  const done = r.done.filter((t) => !t.dropped);
  return {
    week: r.week, wins: r.wins || [], done, dropped: r.done.length - done.length, byAgents: done.filter((t) => t.agent).length,
    won: days.filter((d) => d.one).length, withOne: days.filter((d) => d.one != null).length,
    planned: days.reduce((n, d) => n + d.planned, 0), planDone: days.reduce((n, d) => n + d.done, 0), days, habits,
    good: habits.filter((h) => h.good).length, inbox: r.inbox, overdue: r.overdue.length, reflections: (r.reflections || []).length,
  };
}

// The chat message: short, one screen
export function text(n) {
  const strong = n.habits.filter((h) => h.due && rate(h) >= 0.85).slice(0, 3), weak = n.habits.filter((h) => h.due && !h.good).slice(-3).reverse();
  const hab = (h) => `${h.title} ${h.done}/${h.due}${h.perWeek ? ' a week' : ''}`;
  const lines = [`**Your week · ${day(n.week.start)} – ${day(n.week.end)}**`, ''];
  if (n.withOne) lines.push(`- **Days won** (#1 done): ${n.won} of ${n.withOne}${n.planned ? ` · plan ${n.planDone}/${n.planned} done` : ''}`);
  if (n.wins.length) lines.push(`- **Wins:** ${n.wins.filter((w) => w.done).length}/${n.wins.length} · ${n.wins.map((w) => `${w.done ? '✓' : '✗'} ${w.text.replace(/\s*·\s*\[\[[^\]]+\]\]\s*$/, '')}`).join(' · ')}`);
  lines.push(`- **Done:** ${n.done.length} task${n.done.length === 1 ? '' : 's'}${n.byAgents ? ` (${n.byAgents} by agents)` : ''}${n.dropped ? ` · ${n.dropped} dropped` : ''}`);
  if (n.habits.length) {
    lines.push(`- **Habits:** ${n.good} of ${n.habits.length} on track`);
    if (strong.length) lines.push(`  - Strongest: ${strong.map(hab).join(', ')}`);
    if (weak.length) lines.push(`  - Slipping: ${weak.map(hab).join(', ')}`);
  }
  if (n.inbox || n.overdue) lines.push(`- **Still open:** ${[n.inbox ? `inbox ${n.inbox}` : '', n.overdue ? `overdue ${n.overdue}` : ''].filter(Boolean).join(' · ')}`);
  lines.push('', 'Go through it and set this week’s wins in [Weekly review](#/weekly). The whole report is a page below.');
  return lines.join('\n');
}

// The whole report as one page (no scripts, no outside files): open it, save it, keep it. The look follows the owner's
// weekly review page (2026-11-29 Alex's 2026-11-22_to_2026-11-28.html): score tiles, the days, habit dots by area.
const CATS = [['energy', 'Energy'], ['love', 'Love'], ['work', 'Work'], ['home', 'Home'], ['finance', 'Finance'], ['', 'Other']];
const CSS = `:root{--bg:#f5f6f3;--surface:#fff;--fg:#1d2321;--muted:#5d6763;--line:#dde2de;--accent:#1f5d73;--accent-soft:#e2eef2;
--good:#2f7a47;--good-soft:#e4f2e8;--warn:#a76a0c;--warn-soft:#fbf0d9;--bad:#b03a2e;--bad-soft:#f9e3df;
--f-display:ui-sans-serif,system-ui,sans-serif;--f-body:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;--f-mono:ui-monospace,SFMono-Regular,Menlo,monospace}
@media (prefers-color-scheme:dark){:root{--bg:#141917;--surface:#1c2220;--fg:#e4e9e6;--muted:#9aa5a0;--line:#2f3835;--accent:#7cc0d6;--accent-soft:#1d3139;
--good:#7fcf97;--good-soft:#1d3125;--warn:#e8b45a;--warn-soft:#352a14;--bad:#f08a7d;--bad-soft:#3a1f1b;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 var(--f-body);overflow-wrap:anywhere;
padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
.wrap{max-width:860px;margin:0 auto;padding-block:32px 64px;display:flex;flex-direction:column;gap:32px}
h1,h2,h3{font-family:var(--f-display);margin:0;line-height:1.15;text-wrap:balance}h1{font-size:clamp(28px,5vw,40px);font-weight:700}
h2{font-size:22px;font-weight:700;padding-bottom:8px;border-bottom:2px solid var(--fg)}h3{font-size:16px;font-weight:700;margin-top:6px}
p{margin:0}ul{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:5px}a{color:var(--accent)}
.eyebrow{font:600 12px/1 var(--f-mono);letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}.muted,.small{color:var(--muted)}.small{font-size:14px}
header,section{display:flex;flex-direction:column;gap:14px}
.score{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.tile{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:4px;min-width:0}
.tile b{font:700 34px/1 var(--f-display);font-variant-numeric:tabular-nums}.tile b small{font-size:18px;color:var(--muted);font-weight:500}
.tile.good b{color:var(--good)}.tile.warn b{color:var(--warn)}.tile.bad b{color:var(--bad)}.tile span{font-size:14px;color:var(--muted)}
.minor{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14px;color:var(--muted)}
.week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.day{background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:8px 6px;text-align:center;display:flex;flex-direction:column;gap:4px;font-size:13px}
.day .d{font:600 11px var(--f-mono);color:var(--muted);text-transform:uppercase}.day .one{font:700 18px var(--f-display)}
.day.won{background:var(--good-soft);border-color:var(--good)}.day.won .one{color:var(--good)}.day.lost .one{color:var(--bad)}.day .p{font-family:var(--f-mono);font-size:12px;color:var(--muted)}
.wins{display:flex;flex-direction:column;gap:10px}
.win{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:12px 16px;display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;align-items:start}
.win .m{font:700 18px var(--f-display)}.win.ok .m{color:var(--good)}.win.no .m{color:var(--bad)}
.hgroup{display:flex;flex-direction:column;gap:6px}
.hrow{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:10px;align-items:center;font-size:15px;padding:3px 0;border-bottom:1px dashed var(--line)}
.hrow .n{font-family:var(--f-mono);font-size:13px;text-align:right;white-space:nowrap}.hrow.need .n{color:var(--warn)}
.dots{display:flex;gap:3px;justify-content:flex-end}.dots i{width:9px;height:9px;border-radius:50%;background:var(--line)}
.hrow.good .dots i.on{background:var(--good)}.hrow.need .dots i.on{background:var(--warn)}
.dots i.skip{background:transparent;border:1px solid var(--muted)}.dots i.missing{background:transparent;border:1px dashed var(--muted)}.dots i.off{opacity:.35}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:8px;min-width:0}
footer{color:var(--muted);font-size:12px}
@media (max-width:620px){.score,.grid2{grid-template-columns:minmax(0,1fr)}.week{gap:4px}.day{padding:6px 2px}.day .p{font-size:10px}
.hrow{grid-template-columns:minmax(0,1fr) auto}.hrow .dots{grid-column:1 / -1;justify-content:flex-start;order:3}.wrap{padding-block:20px 40px}}`;

export function html(n) {
  const name = profile().name || '';
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const lvl = (r) => (r >= 0.7 ? 'good' : r >= 0.4 ? 'warn' : 'bad');
  const tile = (v, of, l, cls = '') => `<div class="tile ${cls}"><b>${v}${of != null ? `<small>/${of}</small>` : ''}</b><span>${esc(l)}</span></div>`;
  const winText = (w) => esc(w.text.replace(/\s*·\s*\[\[[^\]]+\]\]\s*$/, ''));
  let areas = [];
  try { areas = listAreas(); } catch { /* no model */ }
  const catOf = (h) => { for (const s of h.serves || []) { const a = areas.find((x) => x.slug === s); if (a?.category) return a.category; } return ''; };
  const groups = CATS.map(([k, label]) => [label, n.habits.filter((h) => (CATS.some(([c]) => c && c === catOf(h)) ? catOf(h) : '') === k)]).filter(([, hs]) => hs.length);
  const dayN = (d) => esc(day(d, { weekday: 'short', day: 'numeric' }));
  const byProject = {};
  for (const t of n.done) (byProject[t.project || ''] ||= []).push(t);
  const wonWins = n.wins.filter((w) => w.done).length;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Week ${esc(day(n.week.start))} – ${esc(day(n.week.end))}</title><style>${CSS}</style></head><body><div class="wrap">
<header><span class="eyebrow">Weekly report · ${esc(day(n.week.start))} – ${esc(day(n.week.end, { day: 'numeric', month: 'short', year: 'numeric' }))}</span>
<h1>${name ? `${esc(name)}’s week` : 'Your week'}</h1>
<p class="muted">${[n.withOne ? `${n.won} of ${n.withOne} days won` : '', `${n.done.length} task${n.done.length === 1 ? '' : 's'} done`, n.habits.length ? `${n.good} of ${n.habits.length} habits on track` : ''].filter(Boolean).join(' · ')}.</p></header>
<section id="score"><h2>Score</h2><div class="score">
${n.withOne ? tile(n.won, n.withOne, 'days won (#1 done)', lvl(n.won / n.withOne)) : ''}
${n.planned ? tile(`${pct(n.planDone, n.planned)}<small>%</small>`, null, `plan: ${n.planDone} of ${n.planned}`, lvl(n.planDone / n.planned)) : ''}
${n.wins.length ? tile(wonWins, n.wins.length, 'wins', lvl(wonWins / n.wins.length)) : tile(n.done.length, null, 'tasks done')}</div>
${n.days.length ? `<div class="week">${n.days.map((d) => `<div class="day ${d.one ? 'won' : d.one === false ? 'lost' : ''}"><span class="d">${dayN(d.date)}</span><span class="one">${d.one == null ? '·' : d.one ? '✓' : '✗'}</span><span class="p">${d.planned ? `${d.done}/${d.planned}` : 'no plan'}</span></div>`).join('')}</div>` : ''}
<div class="minor"><span>${n.done.length} done${n.byAgents ? ` (${n.byAgents} by agents)` : ''}${n.dropped ? ` · ${n.dropped} dropped` : ''}</span>${n.habits.length ? `<span>${n.good}/${n.habits.length} habits on track</span>` : ''}${n.inbox ? `<span>inbox ${n.inbox}</span>` : ''}${n.overdue ? `<span>${n.overdue} overdue</span>` : ''}${n.reflections ? `<span>${n.reflections} daily reflection${n.reflections === 1 ? '' : 's'}</span>` : ''}</div></section>
${n.wins.length ? `<section id="wins"><h2>Wins</h2><div class="wins">${n.wins.map((w) => `<div class="win ${w.done ? 'ok' : 'no'}"><span class="m">${w.done ? '✓' : '✗'}</span><span>${winText(w)}</span></div>`).join('')}</div></section>` : ''}
${n.habits.length ? `<section id="habits"><h2>Habits</h2><p class="small">${esc(day(n.week.start, { weekday: 'short' }))}→${esc(day(n.week.end, { weekday: 'short' }))}. Filled = done; dashed = missed; outlined = skipped on purpose; faint = not scheduled.</p>
${groups.map(([label, hs]) => `<div class="hgroup">${groups.length > 1 ? `<h3>${esc(label)}</h3>` : ''}${hs.map((h) => `<div class="hrow ${h.good ? 'good' : 'need'}"><span>${esc(h.title)}</span><span class="dots">${(h.marks || []).map((m, k) => `<i class="${m}" title="${esc(day(n.days[k]?.date || n.week.start, { weekday: 'short', day: 'numeric' }))}: ${m === 'on' ? 'done' : m}"></i>`).join('')}</span><span class="n">${h.done}/${h.due}${h.perWeek ? ' a week' : ''}</span></div>`).join('')}</div>`).join('')}</section>` : ''}
<section id="done"><h2>Done · ${n.done.length}</h2>${n.done.length ? `<div class="grid2">${Object.entries(byProject).sort(([a, x], [b, y]) => (a ? 0 : 1) - (b ? 0 : 1) || y.length - x.length).map(([p, ts]) => `<div class="card"><h3>${esc(p ? titleOf(p) : 'No project')}</h3><ul>${ts.map((t) => `<li>${esc(t.title)}${t.agent ? ' <span class="small">(agent)</span>' : ''}</li>`).join('')}</ul></div>`).join('')}</div>` : '<p class="muted">Nothing completed this week.</p>'}</section>
<footer>Gubernos · weekly report, made ${esc(localDate())}. The Weekly review in the app goes through the week and sets the next one’s wins.</footer>
</div></body></html>`;
}

// For the app: is a report waiting to be shown?
export function status(now = new Date()) {
  const w = enabled() && dueWeek(now);
  if (!w) return { enabled: enabled(), due: false };
  const r = load(w.start);
  return { enabled: true, due: true, week: w.start, seen: !!r?.seenAt };
}

// → {week, text, actions}; seen = it was put on a screen someone looks at
export function open({ seen = true, now = new Date() } = {}) {
  const w = dueWeek(now) || reviewWeek(now);
  const n = numbers(w.start);
  const r = { ...(load(w.start) || {}), week: n.week, text: text(n), builtAt: new Date().toISOString() };
  if (seen && !r.seenAt) r.seenAt = new Date().toISOString();
  save(r);
  return { week: n.week.start, text: r.text, actions: [{ type: 'weekly_report', week: n.week.start }] };
}
export function seen(now = new Date()) {
  const w = dueWeek(now);
  if (!w) return { ok: true };
  const r = load(w.start) || { week: w };
  if (!r.seenAt) save({ ...r, seenAt: new Date().toISOString() });
  return { ok: true };
}
export const page = (start) => html(numbers(/^\d{4}-\d{2}-\d{2}$/.test(start || '') ? start : reviewWeek(new Date()).start));
