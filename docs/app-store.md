# App Store Connect: what to fill in

The Mac can fill most of it through the App Store Connect API: the team key (App Manager) is in `~/.config/gubernos/asc.json`
and `~/.appstoreconnect/private_keys/`, outside the repos; `gubernos-ios/scripts/asc.mjs` reads and writes with it, and
`build.sh testflight` uploads with it.

Everything App Store Connect asks for the Gubernos app (bundle `app.gubernos`), ready to paste. The pages it links to live in
the site repository `old-bozman/gubernos-site` (published at https://gubernos.app, see "The site" at the end).

## App information

| Field | Value |
|---|---|
| Name | Gubernos |
| Subtitle (30) | Your personal OS, with agents |
| Category | Productivity (secondary: Health & Fitness) |
| Privacy Policy URL | https://gubernos.app/privacy |
| Support URL | https://gubernos.app/support |
| Marketing URL | https://gubernos.app |
| Copyright | 2026 Alexander Safonov |
| Age rating | 4+ (no objectionable content; answer "None" everywhere; no unrestricted web access: links open in Safari) |
| Encryption | `ITSAppUsesNonExemptEncryption = NO` is in Info.plist (HTTPS only): no question per build |
| Content rights | No third-party content |

**Promotional text (170)**
One working model of your life, run in daily, weekly and quarterly loops. Plain files in your own iCloud, AI on a free Gemini key or your own Mac. No account of ours.

**Description**
Gubernos is a personal operating system: one working model of your life, steered day by day, with AI that takes part of the work off your hands.

The model: the areas you are responsible for, your goals, promises, wishes and open decisions, the projects that move them, and today at the centre. Every task links out to why it matters.

Life loops: each morning you plan the day and pick the one result that makes it a win; habits frame the morning and the evening; at night you look back and choose tomorrow's #1. Days roll into the week (three wins and a weekly review), weeks into the quarter (focus, goals, decisions).

Everything stays yours. Your system is a folder of plain Markdown files in your own iCloud: open it in Files, in Obsidian or in any editor. There is no account, no analytics and no tracking. The only thing of yours we keep is a bug report or idea you choose to send. If you pair the app with your computer, notifications from it pass through our relay, and by default the connection runs through Cloudflare under our account; we store neither.

On the iPhone and Apple Watch:
• Capture in a second: type, dictate, share a page from any app, or speak to your watch
• Today, Upcoming, projects and an inbox that gets you to zero
• Plan the day: your free time filled with what matters most, #1 first
• Reminders that ring from the phone, even offline
• Habits and morning/evening protocols, ticked off from Apple Health where they can be
• Widgets, Control Center buttons, Siri and Shortcuts ("Add to Gubernos")
• Works without a network, from your iCloud folder

AI, your way:
• On the iPhone, with your own API key: free from Google Gemini (no card), or Anthropic or OpenAI, paid per use. A setup talk that builds your system with you, a chat about each task, next steps, inbox suggestions, voice into tasks and time estimates. The key stays in your iPhone's Keychain and goes only to that company.
• With Gubernos for Mac (free, open source), on your Claude, ChatGPT or Gemini plan: agents that do research, drafts and follow-ups and come back for your review, your calendar in Plan the day, and a morning brief.
• Or no AI for now: tasks, projects, inbox, habits, wins, Plan the day and the daily reflection all work. Add a key any time.

Gubernos is inspired by David Allen's Getting Things Done®, Gabriele Oettingen's WOOP and Brian Johnson's Heroic. It is not affiliated with any of them.

**Keywords (100)**
gtd,getting,things,done,life,habit,tracker,weekly,review,agent,ai,goals,resolution,new,year,routine

For the next App Store version (approved by Alex 2026-12-21; New Year words added the same day, to be live by Dec 28–31: obsidian, reflection, planner dropped for room). Why: the search API showed Gubernos outside the top ~190 for 13 of
the 14 previous keywords in the US and NL; only "personal os" from the subtitle ranked (#1 NL, #19 US). Single words combine with
the name and subtitle into phrases (getting things done, life os, habit tracker, weekly review); narrow ones (woop, markdown) dropped.

**Promotional text (170, changes without a version)**
New Year, set 2026-12-21: New year, one #1 a day. Habits that know why, a 5-minute evening reflection, and an AI that plans around what matters. Free, no account.
Before it (put back after the New Year): One working model of your life, run in daily, weekly and quarterly loops. Plain files in your own iCloud, AI on a free Gemini key or your own Mac. No account of ours.

## App Privacy ("nutrition label")

**Data Not Collected doesn't hold** (checked against the code and Apple's page on 2026-12-22). Menu → Report bug / idea works in the
iPhone app paired with a computer: the computer sends the report through relay.gubernos.app into the developer's private GitHub
repository, where it stays until deleted (lib/feedback.js, relay/worker.js). Apple calls it collecting when data leaves the device
and the developer can access it for longer than it takes to serve the request
([App privacy details](https://developer.apple.com/app-store/app-privacy-details/)).

Apple's "Optional disclosure" exception for feedback forms needs all of its conditions. Ours misses one for certain: the user's
name or account name shown prominently in the form next to what is sent. The copy of the screen, attached by default, also
isn't typed in by the user.

Answer **Yes, we collect data**, and for each type: purpose **App Functionality** (Apple puts customer support there), **linked to
the user: Yes** (reports carry an install id, and the text and the screen can name the person), **tracking: No**.

| Type | What it is here |
|---|---|
| Customer Support | the report's text and the answers to it |
| Photos or Videos | screenshots the user adds |
| Other User Content | the copy of the screen (tasks, notes), the open task's title |
| Health, Fitness | Apple Health numbers on that screen (sleep, steps, workouts…) |
| Other Diagnostic Data | recent errors, device, app version, the phone's log if the user shares it |

Not declared, and why:
- **Notifications** pass through the relay to Apple and aren't stored or logged (relay/worker.js `push`, wrangler.toml observability off). Apple: data discarded after serving the request needn't be disclosed.
- **The phone's connection to the computer** runs by default through a Cloudflare Tunnel in the developer's account. We don't store the traffic. Cloudflare may keep request data (IP addresses, page addresses): a grey area.
- **AI on the user's own API key**: the phone calls the provider directly; no provider's code is in the app, and nothing comes to us.
- **Crash reports** Apple passes on: Apple says it answers for what Apple collects, but also to declare data you collect *from* its services. A grey area; add Crash Data to be on the safe side.

`PrivacyInfo.xcprivacy` in gubernos-ios (the app target) must list the same types. The answers can be changed in App Store Connect without a new version.

## TestFlight

**Beta App Description** (set through the API, last on 2026-11-19)
Gubernos is a personal operating system: one working model of your life, steered day by day. The areas you are responsible for, your goals, promises and open decisions, the projects that move them, and today at the centre, run in daily, weekly and quarterly loops.

Everything is plain Markdown files in your own iCloud, with no account to create. The iPhone app works on its own: add your own API key (free from Google Gemini, or Anthropic or OpenAI) for the setup talk, the chat, next steps and voice, or start without AI. With Gubernos for Mac (free, open source: github.com/old-bozman/gubernos) you also get AI agents on your own Claude, ChatGPT or Gemini plan and calendar planning. More → How it works in the app shows the whole idea.

**Feedback email:** hello@gubernos.app

**What to Test** (per build)
Start on this iPhone (or pick your existing folder) and pick how it gets its AI (a free Gemini key, or none), add a few tasks by typing and by voice, set a reminder, check off a habit, try the widgets and the watch. If you have a Mac with Gubernos: pair the phone (Settings → Your Mac → iPhone and other devices → Show code) and hand a task to an agent.

## Beta App Review / App Review notes

Sign-in: **not required** (no account exists). Set through the API on 2026-11-19; Alex adds the test key (a free Gemini key on a separate Google account) at the end himself.

> Gubernos needs no account. On the iPhone alone it uses no server of ours. To try it without a Mac:
> 1. Launch → "Start on this iPhone" → in the file picker, iCloud Drive → New Folder → choose it. A starter system (folders, templates) is created there, and the setup screen asks how Gubernos gets its AI.
> 2. AI on the phone: tap "Add your API key" (or later: Settings → This iPhone → AI API key) → paste the test key below → the app shows what goes to Google and asks permission → "Allow and save". Then the setup talk, the chat on a task (✦), next steps, inbox suggestions and voice into tasks work.
>    Or tap "Start without AI": everything else works, and the AI features say "This needs AI: add an API key in Settings → This iPhone" — that's expected, not an error.
> 3. Today → + Add task (or the mic button) → e.g. "Call the dentist tomorrow 10:00" → a task with a reminder.
> 4. The Protocol screen → + New habit (e.g. "10,000 steps") → tap it to check it off. Filling habits in from Apple Health, and its permission request, need the companion Mac app.
> 5. Widgets: "Add to Gubernos", "Habits", "Protocol". Siri: "Add to Gubernos".
> 
> Agents, calendar planning and the morning brief need the companion Mac app (free, open source: github.com/old-bozman/gubernos), which runs on the user's own Mac; the iPhone connects to it over HTTPS after pairing with a code the Mac shows; only paired devices get in. By default the address is a Cloudflare Tunnel in our Cloudflare account (HTTPS ends at Cloudflare; we don't store the traffic); the user can choose Tailscale instead.
> 
> Our relay (relay.gubernos.app), only with the companion app: it signs the Mac's notifications for Apple Push and passes them on without storing them, creates the tunnel address, and carries bug reports. Menu → Report bug / idea sends the user's text, device details and recent errors, plus the phone's log if they share it, and, unless they untick "Send screenshots", a copy of the screen and the screenshots they add. We keep reports in a private repository to fix the app, and an AI agent (Claude, by Anthropic) reads them; the form says so before sending.
> 
> Third-party AI (5.1.2(i)): before a key is saved, the app says which data goes to which provider, under the user's own key and that provider's terms, and asks for explicit permission. None of it goes to us. The key stays in the iPhone's Keychain.
> 
> HealthKit: read steps, active energy, water, daylight, mindful minutes, workouts, sleep (to tick off the user's habits); write mindful minutes from the app's meditation timer. Daily totals go into the user's own folder on their Mac (in iCloud only if they put the folder there), over the connection above. They reach us only if they are on the screen in a bug report sent with "Send screenshots" ticked. Never used for advertising.
> 
> Test key (Google Gemini, free tier): <the key>

Contact for review: Alexander Safonov, hello@gubernos.app (and a phone number in App Store Connect).

## Before Beta App Review: check on a real iPhone and the watch

Not yet verified on devices (only the simulator or not at all). Tick them on the TestFlight build:

- [ ] First launch on a phone that never had the app: Start on this iPhone → the starter kit appears; then pick an existing folder instead
- [ ] Pairing by QR: Mac → Settings → Your Mac → iPhone and other devices → Show code → camera → Open in Gubernos → the full app
- [ ] Offline: flight mode → add a task, check a habit → back online → both reach the Mac
- [ ] Reminders ring with the phone locked; notification buttons (Done, Snooze) work, also on the watch
- [ ] Habit check-ins (local notifications) and the alarm at the end of a watch timer
- [ ] Share → Gubernos from Safari, with a note
- [ ] Widgets after the rename: re-add Add / Habits / Protocol, tap through
- [ ] Watch: voice note → inbox; Protocol complication
- [ ] WOOP sheet: no zoom on focus
- [ ] Ask: ▶ Do it with no task starts a new agent task; voice "Mic is starting…"; the sprint ring in the header
- [ ] Plan the day: drag a task onto a free window; lunch Move / Skip today

## The site

The site is its own public repository, `old-bozman/gubernos-site` (checked out at `~/dev/gubernos-site`): `index.html`,
`privacy.html`, `support.html`, `concept.css` and `copy.js` (the Copy buttons; the only script, it sends nothing:
no tracking, no data collected). Cloudflare Pages builds its `main` branch, so a
push publishes, and serves it at gubernos.app (Cloudflare Pages → the project → Custom domains; the DNS records it asks for
go to the registrar, Namecheap, or the domain's DNS moves to Cloudflare). Its "What is a personal OS" section comes from
this repository's `public/concept.js`: `node scripts/build-concept.mjs` rewrites it there, then commit and push in the site
repo. Email `hello@gubernos.app` (later): Namecheap → Domain → Redirect Email → forward to your own address.
