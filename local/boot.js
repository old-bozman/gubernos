// iOS offline mode: the app runs on the phone without the Mac. The native shell (gubernos-ios) hands over the vault's
// markdown files; the vault-only API (lib/core-routes.js) runs right here in the page, and every fetch('/api/…') of
// the unchanged app.js is answered locally. What needs the Mac (agents, chat, voice, Google, Plan the day's estimates)
// answers "needs the Mac". Built into a bundle by scripts/build-local.mjs.
//
// Bridge (window.webkit.messageHandlers.gubernos, WKScriptMessageHandlerWithReply), messages → reply:
//   {op: 'load'}                        → {vault: {relPath: {text, mtime}}, data: {relPath: text}, config, pending, mirror}
//                                          mirror: the files are the Mac's copy (no iCloud folder): vault writes are refused,
//                                          so every change waits in the outbox for the Mac (gubernos-ios Gubernos/Mirror.swift)
//   {op: 'refresh', since: ms}          → {files: {relPath: {text, mtime}} changed since, paths: [every vault .md now]}
//   {op: 'write', path, text, created}  → {ok: true}   path is /vault/… or /data/… (the shell maps them to disk)
//   {op: 'move', from, to}              → {ok: true}   /vault paths (completing → 80_archive/)
//   {op: 'queue', items: [change]}      → {ok: true}   added to the queue for the Mac (data/outbox.json; the shell adds to it too)
//   {op: 'queued'}                      → [change…]    the queue now
//   {op: 'settleQueue', count, keep}    → {ok: true}   its first `count` changes are dealt with; `keep` of them stay
//   {op: 'listen', free} / 'listenMode' / 'listenStop' / 'listenCancel' → voice on the phone; text comes via window.gubernosSpeech
//   {op: 'claude', body, timeoutMs}     → a Claude API response (body and reply: JSON text): the shell sends it with the key from the iPhone's Keychain
//                                          (local/llm.js); the chat, ✦ steps and inbox triage work without the Mac
//   {op: 'relay', method, path, body}   → {status, text}  a bug report to the developer's relay (relay/worker.js /feedback) and its
//                                          answers: the shell sends it, a page can't (another origin)
// A test page sets window.gubernosMockBridge with the same call().
const native = window.webkit?.messageHandlers?.gubernos;
const bridge = native ? { call: (m) => native.postMessage(m) } : window.gubernosMockBridge;
if (!bridge) throw new Error('no native bridge');

globalThis.process = { env: { GUBERNOS_VAULT: '/vault', GUBERNOS_DATA_DIR: '/data', HOME: '/home', GUBERNOS_NO_NOTIFY: '1' }, exit() {}, platform: 'ios', versions: {} };

const { vfs } = await import('/local/shims/fs.js');
// while the shell reads the vault: say so on the screen; on failure show the reason and a Retry (never a blank page)
const say = (html) => { const m = document.getElementById('main'); if (m) m.innerHTML = `<div class="empty" style="padding:40px 20px">${html}</div>`; };
say('Reading your system folder on the phone…');
const slow = setTimeout(() => say('Still reading your system folder — iCloud may be downloading it…'), 8000);
let boot;
try { boot = await bridge.call({ op: 'load' }); } catch (e) {
  clearTimeout(slow);
  say(`Couldn’t read the system folder: ${String(e?.message || e).replace(/</g, '&lt;')}<br><br><button class="btn" onclick="location.reload()">Retry</button> <button class="btn" onclick="window.webkit?.messageHandlers?.gubernos?.postMessage({op:'settings'})">Settings</button>`);
  throw e;
}
clearTimeout(slow);
if (!Object.keys(boot.vault || {}).length) { say(`No files found in the chosen folder${boot.pending ? ` yet — ${boot.pending} are still coming from iCloud` : ''}. Pick the folder with 10_tasks and 20_projects.<br><br><button class="btn" onclick="location.reload()">Retry</button> <button class="btn" onclick="window.webkit?.messageHandlers?.gubernos?.postMessage({op:'settings'})">Settings</button>`); throw new Error('no vault files'); }
// the way the app runs: on this iPhone alone (no Mac set: a mode, nothing to announce), or with a Mac that is away now
let info = null;
for (let i = 0; i < 2 && !info; i++) info = await bridge.call({ op: 'native' }).catch(() => null);
const alone = !!info && !info.mac && !boot.mirror; // no answer: as if there is a Mac, so nothing is written that it should merge
info ||= {};
const NEEDS = alone ? 'This needs a computer as the server: Settings → This iPhone → Mac (gubernos.app)' : 'This needs the Mac, and it isn’t reachable right now';
globalThis.gubernosAlone = alone;
// Bug reports (menu → Report): on this iPhone alone the app sends them itself; with a Mac that is away they wait for it.
const RELAY = 'https://relay.gubernos.app';
if (alone) Object.assign(process.env, { GUBERNOS_FEEDBACK_RELAY: RELAY, GUBERNOS_IOS: `iOS ${navigator.userAgent.match(/ OS (\d+(?:_\d+)*)/)?.[1].replace(/_/g, '.') || '?'}`,
  GUBERNOS_APP_VERSION: `iPhone app ${info.version || '?'} (${await fetch('/VERSION').then((r) => (r.ok ? r.text() : ''), () => '').then((t) => t.trim().split(/\s+/)[1] || '?')})` });
vfs.load('/vault', boot.vault || {});
vfs.load('/data', boot.data || {});
if (boot.config) vfs.load('/home/.config/gubernos', { 'config.json': JSON.stringify(boot.config) });
// writes and moves go to the phone's iCloud copy in order; each returns its own promise (rejects if the shell couldn't)
// A refused write is tried once more a moment later (iCloud may hold the file briefly); a move that already happened counts.
let chain = Promise.resolve();
const attempt = (msg) => bridge.call(msg).catch(async (e) => { await new Promise((r) => setTimeout(r, 800)); return bridge.call(msg).catch((e2) => { throw new Error(`${msg.op} ${msg.path || msg.from}: ${e2?.message || e2 || e}`); }); });
const serial = (msg) => { const pr = chain.then(() => attempt(msg)); chain = pr.catch((e) => console.error('[local]', e.message)); return pr; };
// AICODE-NOTE: the day's file (50_reviews/daily/) is written many times a day by both devices (check-ins, Health values,
// the plan): offline, the phone never writes it to iCloud — the change stays in this copy and goes to the Mac's queue, and
// the Mac merges it into its current file. (2026-10-12: a Mac that slept through the morning kept its old copy of the day,
// wrote Health values over it at 13:58, and iCloud dropped the morning's check-ins made on the phone.) Other files are
// written only if the phone has their latest version (the shell checks; base = the version this edit was made on).
// On this iPhone alone there is no Mac to merge it: the phone is the day's writer and saves it like any other file
// (2026-12-23: check-ins, #1 and the plan stayed in the queue for ever, never in the owner's files).
const DAY_IS_MACS = 'the day’s file is written by the Mac (several writers)';
vfs.onWrite = (p, text, created, base) => (!alone && p.startsWith('/vault/50_reviews/daily/')
  ? Promise.reject(new Error(DAY_IS_MACS))
  : serial({ op: 'write', path: p, text, created, base }));
vfs.onMove = (from, to) => serial({ op: 'move', from, to });
// files changed elsewhere (the Mac, Obsidian, an agent) since the last look: before every change, and on reads older than 15 s
let lastSync = Date.now();
async function refresh() {
  if (!native) return;
  const r = await bridge.call({ op: 'refresh', since: lastSync - 5000 }).catch(() => null);
  if (!r) return;
  lastSync = Date.now();
  vfs.sync('/vault', r.files || {}, r.paths || null);
}

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), handler });
const { registerCore, routeParams } = await import('/lib/core-routes.js');
const { clientConfig } = await import('/lib/config.js');
// feedbackRemote: the report form says where a report goes and asks about the screenshots, whoever sends it
registerCore(route, { stateExtras: () => ({ local: true, me: { ...clientConfig(), feedbackRemote: true }, ...(native && window.gubernosNative?.speech ? { voice: 'device' } : {}) }) }); // device: the shell recognizes speech (app.js deviceVoiceCapture)
let Feedback = null;
if (alone) {
  Feedback = await import('/lib/feedback.js');
  route('POST', '/api/feedback', (_, __, b) => Feedback.reportNow(b));
  route('POST', '/api/tasks/:id/reply-dev', async ({ id }, _, b) => {
    const t = await Feedback.replyRemote(id, String(b.text || '').trim());
    if (!t) throw Object.assign(new Error('not a report sent to the developer'), { status: 400 });
    return t;
  });
}
// a shell that can send to the Claude API (gubernos-ios Gubernos/Claude.swift): what needs a model runs here too, on the owner's key
const claude = !native || window.gubernosNative?.claude;
let Triage = null, Llm = null;
if (claude) {
  Llm = await import('/lib/llm.js');
  const [Chat, Assist] = await Promise.all([import('/lib/chat.js'), import('/lib/assist.js')]);
  Triage = await import('/lib/triage.js');
  route('POST', '/api/chat', (_, __, b) => Chat.ask(b));
  route('POST', '/api/tasks/:id/breakdown', ({ id }) => Assist.breakdown(id));
  // voice: the phone recognizes the speech, the model turns the words into tasks or a command (lib/voice-parse.js)
  const Voice = await import('/lib/voice-parse.js');
  route('POST', '/api/voice/parse', (_, __, b) => Voice.interpret(String(b.text || ''), b.context || {}));
  // the first interview on the phone (local/onboarding.js)
  const Onboarding = await import('/lib/onboarding.js');
  route('GET', '/api/onboard', () => Onboarding.state());
  route('POST', '/api/onboard', (_, __, b) => Onboarding.turn(b.message));
  // Plan the day: the workday and the tasks, without the calendar (local/calendar.js)
  const Plan = await import('/lib/planner.js');
  route('GET', '/api/plan/free', () => Plan.dayFree());
  route('POST', '/api/plan/draft', (_, __, b) => Plan.draft({ refresh: !!b.refresh }));
  route('GET', '/api/plan/estimates', () => Plan.cachedEstimates());
  // the Ask chat (hidden offline without a key: app.css)
  const n = native ? await bridge.call({ op: 'native' }).catch(() => ({})) : { claudeKey: true };
  if (n.claudeKey) document.documentElement.classList.add('local-claude');
}

// Changes go straight to the phone's iCloud copy (the shim writes; this refreshes first so the change applies to the
// fresh files). If the shell can't write, the request waits in /data/outbox.json and is sent to the Mac when it is
// back (gubernos-ios Gubernos/Outbox.swift). On each start, still-waiting requests are re-applied to this in-memory copy.
// AICODE-NOTE: the queue has two writers: this page, and the shell (a notification's Done, the watch, a widget, Siri) while
// the page is open. So the page only ever adds to it or settles what it has read; it never writes the file whole
// (2026-12-23: a Done from a notification was lost at the page's next change).
let outbox = [];
try { outbox = JSON.parse(boot.data?.['outbox.json'] || '[]'); } catch { outbox = []; }
const { clock } = await import('/lib/clock.js');
const { getTask } = await import('/lib/vault.js');
const opKey = (op) => [op.at, op.method, op.url, op.body].join(' ');
const known = new Set(outbox.map(opKey)); // the queued changes this page already shows
// (an app from before the queue ops only takes the whole file)
const queueOp = (msg, whole) => bridge.call(msg).catch(() => bridge.call({ op: 'write', path: '/data/outbox.json', text: JSON.stringify(whole) }))
  .catch((e) => console.error('[local] queue', e?.message || e));

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
// replay: a queued request again: 'memory' (only this copy; the Mac gets it from the queue) or 'direct' (to the files), at = when it was made
async function handle(method, url, body, { replay = null, at = null } = {}) {
  const u = new URL(url, location.href);
  // a bug report while the Mac is away: the Mac sends it when it's back, with the screen as it was. A queue that can't be
  // written is an error: the report is still in the form
  if (!alone && method === 'POST' && u.pathname === '/api/feedback' && !replay) {
    const op = { method, url: u.pathname, body, at: new Date().toISOString(), why: 'a bug report: the Mac sends it' };
    try { await bridge.call({ op: 'queue', items: [op] }); } catch (e) { return json(503, { error: `Not kept (${e?.message || e}). Your text is still here: try again` }); }
    outbox.push(op); known.add(opKey(op)); badge();
    return json(200, { queued: true });
  }
  const r = routes.find((x) => x.method === method && x.re.test(u.pathname));
  if (!r) return json(503, { error: NEEDS });
  const change = method !== 'GET';
  if (change && !at) at = new Date().toISOString(); // the time it is saved with and queued with: again, it finds what this try made (lib/clock.js)
  try {
    if (change && !replay) await refresh();
    else if (!change && Date.now() - lastSync > 15000) await refresh();
    vfs.mode = replay === 'memory' ? 'memory' : 'direct';
    const writes = vfs.capture = [];
    let out;
    const input = body ? JSON.parse(body) : {};
    clock.at = () => at; clock.again = () => !!replay;
    try { out = r.handler(routeParams(r.re.exec(u.pathname).groups), Object.fromEntries(u.searchParams), input); } finally { vfs.mode = 'direct'; vfs.capture = null; clock.at = () => null; clock.again = () => false; }
    out = await out;
    if (u.pathname === '/api/chat') Llm?.trace('chat answered', `writes=${writes.length}`);
    if (change && replay !== 'memory' && writes.length) {
      const why = (await Promise.allSettled(writes)).filter((x) => x.status === 'rejected').map((x) => String(x.reason?.message || x.reason)).join('; ');
      // the reason goes with it: the Mac logs it when the queue arrives (server.log "[offline]"). The body is the one the
      // route ended with: a route that made something on the phone writes it in (#1's new task → its link), so the Mac
      // links the same task instead of making it again.
      if (why && replay) return json(503, { error: why }); // still can't be saved: it stays in the queue (settle)
      if (why && !/^\/api\/(settings|pomodoros)/.test(u.pathname)) {
        const op = { method, url: u.pathname + u.search, body: body || Object.keys(input).length ? JSON.stringify(input) : null, at, why: why.slice(0, 500) };
        outbox.push(op); known.add(opKey(op)); badge();
        await queueOp({ op: 'queue', items: [op] }, outbox);
      }
    }
    if (u.pathname === '/api/chat') Llm?.trace('chat returned');
    return json(200, out ?? { ok: true });
  } catch (e) {
    if (u.pathname === '/api/chat') Llm?.trace('chat failed', e.status || '', e.message);
    console.warn('[local]', method, u.pathname, e.message);
    return json(e.status || 500, { error: e.message });
  }
}
// the changes waiting for the Mac, back on this copy; on this iPhone alone nothing will come for them, so they go into the files
const replay = (ops, mode) => ops.reduce((p, op) => p.then(async (out) => [...out, await handle(op.method, op.url, op.body, { replay: mode, at: op.at })]), Promise.resolve([]));
// a change whose every other file was saved when it was made, only the day's wasn't: again it would make a second task.
// Check-ins, #1, the plan and the reflection say the same thing twice without harm, and the day's file is all they are about.
const daysOnly = (op) => String(op.why || '').split('; ').every((w) => w === DAY_IS_MACS) && !/^\/api\/(habits|day|reflection)\b/.test(op.url);
// ops → into the files; earlier: those before them in the queue, already tried since the start. Returns what still waits.
// One at a time, each off the queue as soon as it is saved: closed halfway, the app goes on from there at the next start.
async function settle(ops, earlier = []) {
  const keep = [...earlier];
  for (const [i, queued] of ops.entries()) {
    const settled = (stays) => { keep.push(...stays); return queueOp({ op: 'settleQueue', count: keep.length - stays.length + 1, keep }, [...keep, ...ops.slice(i + 1)]); };
    if (daysOnly(queued)) { await settled([]); continue; }
    const op = withDue(queued);
    if (op !== queued) { known.add(opKey(op)); await queueOp({ op: 'settleQueue', count: keep.length + 1, keep: [...keep, op] }, [...keep, op, ...ops.slice(i + 1)]); }
    const code = (await handle(op.method, op.url, op.body, { replay: 'direct', at: op.at })).status, tries = (op.tries || 0) + (boot.pending ? 0 : 1);
    // 5xx: not saved, or it needs a Mac; 404: maybe a file iCloud hasn't brought yet, so a few more starts; else it can't be done
    if (code >= 500) await settled([op]);
    else if (code === 404 && tries < 4) await settled([{ ...op, tries }]);
    else { if (code >= 300) { console.warn('[local] a queued change can’t be done:', op.method, op.url, code); window.gubernosDropped = (window.gubernosDropped || 0) + 1; } await settled([]); }
  }
  return keep;
}
// a Done the shell queued (a notification, the watch) doesn't say what date the task was due: noted before it is done, so a
// recurring task isn't rolled on twice if the app is closed in between
function withDue(op) {
  const id = /^\/api\/tasks\/([^/]+)\/complete$/.exec(op.url)?.[1], body = JSON.parse(op.body || '{}');
  if (!id || body.due !== undefined) return op;
  try { return { ...op, body: JSON.stringify({ ...body, due: getTask(decodeURIComponent(id)).due || null }) }; } catch { return op; }
}
if (!alone) await replay(outbox, 'memory');
else if (outbox.length) outbox = await settle(outbox);
// the shell queued something while the page is open (a notification's button, the watch, a widget): show it here too
let adopting = Promise.resolve();
const adopt = () => (adopting = adopting.then(async () => {
  const now = await bridge.call({ op: 'queued' }), fresh = now.filter((op) => !known.has(opKey(op)));
  if (!fresh.length) return;
  await refresh();
  for (const op of fresh) known.add(opKey(op));
  if (alone) await settle(fresh, now.filter((op) => !fresh.includes(op)));
  else { outbox.push(...fresh); await replay(fresh, 'memory'); }
  badge();
  dispatchEvent(new Event('gubernos-changed')); // app.js reads its data again
}).catch((e) => console.warn('[local] queue', e?.message || e)));
window.gubernosQueueChanged = adopt; // the shell calls it (gubernos-ios Gubernos/Outbox.swift)
document.addEventListener('visibilitychange', () => { if (!document.hidden) adopt(); });
const realFetch = window.fetch.bind(window);
window.fetch = (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url.startsWith(`${RELAY}/`)) return bridge.call({ op: 'relay', method: init.method || 'GET', path: url.slice(RELAY.length), body: init.body || '' }).then((r) => new Response(r.text, { status: r.status }));
  const path = new URL(url, location.href).pathname;
  if (!path.startsWith('/api/')) return realFetch(input, init);
  if (typeof init.body !== 'string' && init.body != null) return Promise.resolve(json(503, { error: NEEDS })); // audio, uploads
  const done = handle((init.method || 'GET').toUpperCase(), url, init.body);
  // the page's own time limit (the chat gives up after 100 s): honoured here too, or a slow model call hangs it for ever
  if (!init.signal) return done;
  return new Promise((ok, no) => {
    if (init.signal.aborted) return no(new DOMException('aborted', 'AbortError'));
    init.signal.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError')), { once: true });
    done.then(ok, no);
  });
};
// no live stream offline: an EventSource that never connects (app.js re-reads on focus anyway)
window.EventSource = class { constructor() { this.readyState = 2; } addEventListener() {} close() {} };
window.gubernosLocal = { handle, vfs, flush: () => chain };
document.documentElement.classList.add('local-mode');
if (alone) document.documentElement.classList.add('phone-alone');
function badge() {
  if (!document.body) return addEventListener('DOMContentLoaded', badge, { once: true });
  const n = outbox.length;
  // on this iPhone alone the app is just working: a pill only while files are still coming from iCloud
  const text = alone ? (boot.pending ? `${boot.pending} files coming from iCloud` : '')
    : `Without the Mac · ${n ? `${n} change${n === 1 ? '' : 's'} waiting for it` : boot.mirror ? 'your copy from the Mac' : 'saved to iCloud'}${boot.pending ? ` · ${boot.pending} files coming` : ''}`;
  if (text) document.body.setAttribute('data-offline', text); else document.body.removeAttribute('data-offline');
}
badge();

await import('/app.js');

// inbox triage, as the Mac does it (lib/triage.js), for captures with no proposal yet: a minute after start, then every minute.
// A shared link's page is left to the Mac (the phone can't fetch other sites). No key: one quick refusal from the shell a minute.
if (Triage && native) {
  const { listInbox } = await import('/lib/vault.js');
  const failed = new Map();
  let busy = false;
  const sweep = async () => {
    if (busy) return;
    busy = true;
    try {
      await refresh();
      for (const it of listInbox().filter((x) => !x.triage && !(x.url && !x.fetched) && (failed.get(x.id) || 0) < 2).reverse()) {
        try { await Triage.triage(it); } catch (e) { if (e.status === 503) break; failed.set(it.id, (failed.get(it.id) || 0) + 1); console.warn('[triage]', it.id, e.message); }
      }
    } finally { busy = false; }
  };
  setTimeout(sweep, 5000);
  setInterval(sweep, 60000);
}

// the developer's answers to reports sent from here (as the Mac does it, lib/feedback.js startSync): soon after the start, then
// every 20 minutes and when the app comes back to the front
if (Feedback) {
  let last = 0;
  const answers = async () => {
    if (Date.now() - last < 60e3) return;
    last = Date.now();
    try { await refresh(); if (await Feedback.syncRemote()) dispatchEvent(new Event('gubernos-changed')); } catch (e) { console.warn('[feedback]', e?.message || e); }
  };
  setTimeout(answers, 5000);
  setInterval(answers, 20 * 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) answers(); });
  window.gubernosAnswers = () => { last = 0; return answers(); }; // tests
}

// files iCloud is still bringing: look again every 10 s; reload once they're all here (or a good part of them)
if (boot.pending && native) {
  const timer = setInterval(async () => {
    const left = await bridge.call({ op: 'pending' }).catch(() => boot.pending);
    if (left === 0 || boot.pending - left >= 10) { clearInterval(timer); location.reload(); }
  }, 10000);
}
