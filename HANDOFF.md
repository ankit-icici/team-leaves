# Team Leaves: handoff

Everything a new Claude session needs to carry on with no explanation. Read `CLAUDE.md`
first, then this file, then `DECISIONS.md`. Last brought up to date: January 2, 2027,
for app version **v45**.

---

## 1. What it is

A leave tracker for Ankit's department at ICICI Bank (Alliances / Brand Partnerships),
used on phones. Each person marks their own upcoming leaves and everyone in the team
sees who's out. It is **not** an approval system, only visibility.

- Live app: https://ankit-icici.github.io/team-leaves/
- Repo (public): https://github.com/ankit-icici/team-leaves (branch `main`)
- Owner: Ankit Garg. Official (ICICI Bank) work.
- In use as of October 29, 2026: 8 visible teams (4 more hidden), 64 names across the
  visible rosters (one person on two teams counts twice). The biggest team has 32 people.
- Used mostly on personal phones, so the bank office network is not a concern (Ankit,
  October 29, 2026).

## 2. Files

| File | What it is |
|---|---|
| `index.html` | The whole app: inline CSS plus one ES module. About 3,000 lines. |
| `alerts/mailer/` | The small script that sends the emails, run in the Gmail account they come from (section 6, Alerts). |
| `alerts/apps-script/` | The alert sender, run by Google Apps Script (section 6, Alerts): `logic.js`, `Code.js`, `appsscript.json`. |
| `alerts/test-alerts.mjs` | The sender's checks, including whole runs against a fake database. |
| `mulish.woff2`, `mulish-OFL.txt` | Mulish, the ICICI Bank typeface: the brand master (`~/Desktop/ICICI Brand/03 Font - Mulish/`) cut down to Latin characters (29 KB), and its free licence. |
| `sw.js` | Service worker: caches the app shell and the Firebase files (v41) so it opens offline. Holds the cache version. Deletes only its own old copies (v40): other apps at `ankit-icici.github.io` share the same store. |
| `manifest.json` | Makes it installable (name, icons, colours). |
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | App icons, in ICICI Bank orange and maroon since v23. |
| `test/` | Test tools (section 7): `run-checks.py` runs every check (`checks.mjs` for the app, `sw-checks.mjs` for alert display and offline copies, and the sender's checks); `make-test-copy.py` + `mock-firebase.js` + `mock-messaging.js` + `seed.html` make a private copy of the app on a fake database with made-up teams. |
| `firestore.rules` | Database security rules. A copy only: the live rules are whatever was last published in the Firebase console. Published November 10, 2026 (adds `devices`), through the Firebase Rules API, and checked: phones read teams and write their own alert record, but can't read any record, add other fields or delete. |
| `SETUP.md`, `SETUP-V4.md` | One-time setup records from August 2026 (first setup, then the move to one link for everyone). History only: parts are out of date. |
| `CLAUDE.md` | Read-first rules for any session. |
| `HANDOFF.md` | This file. |
| `DECISIONS.md` | Decision log, newest first. |

## 3. How it is built

- Plain HTML and JavaScript, no build step. Firebase JS SDK **10.12.2** loaded from
  `www.gstatic.com`.
- Hosting: GitHub Pages from `main`, root folder. A push goes live in about 2 minutes.
- Database: Google Firestore, location asia-south1 (Mumbai), free Spark plan (confirmed in
  the console on October 29, 2026), no card on file. Firestore runs with `persistentLocalCache` so the app works offline.
- Owner: Ankit's dedicated Google account is the **only** owner of the Firebase project, by
  his decision (see `DECISIONS.md`). The account name is in his private index
  (`~/Desktop/AI/CLAUDE.md`), not here, because this repo is public.
- Sign-in: Firebase **anonymous** auth, invisible to users. It only stops scripts that
  never loaded the app from reading the database.

Firebase config (public by design; it identifies the project and authorises nothing; the
rules do the protecting). It is already in `index.html`:

```
apiKey:            "AIzaSyAuD0vD6OoXH7fK-zhyDsSNvwU2jb_GaRU"
authDomain:        "team-leaves-270f6.firebaseapp.com"
projectId:         "team-leaves-270f6"
storageBucket:     "team-leaves-270f6.firebasestorage.app"
messagingSenderId: "241879513784"
appId:             "1:241879513784:web:013ceeecfd42d469aa524d"
```

## 4. Data

Firestore is the source of truth; phones hold only a cache. Never move data ownership
back to the device (an earlier app lost data that way: iOS Safari clears script storage
after about 7 days unused).

```
teams/{teamId}              → { name, leadId, createdAt,
                                members:       [{id, name, color}],
                                formerMembers: [{id, name, color, removedAt}],    // max 200
                                hidden, hiddenAt }                                 // optional
teams/{teamId}/years/{YYYY} → { days: { memberId: { "2026-11-05": "full" } } }
devices/{deviceId}          → { token, subs:[{tid, mid}], prefs:{morning, week, leads},
                                platform, updatedAt, off, testAt, dead, deadAt,
                                seenAt, gotAt, perm,      // phone's own report (v34)
                                sentAt, sentTok }         // sender: last alert Google accepted
mail/{memberId}             → { to, on, rev, prefs, testAt, updatedAt }  // write-only: nobody can read it back
mailstatus/{memberId}       → { state: on|off|later, rev }   // written by the sender; no address
meta/alerts                 → { state: JSON text: last run's upcoming dates per team,
                                lastMorning, tests }          // sender only
```

- One year document per team holds everyone's dates. Never switch to one document per
  person: reads would blow the free tier.
- Date writes use field-level merges (`setDoc(..., {merge:true})`, `deleteField()` to
  remove), so two people editing different dates never overwrite each other.
- Roster changes use `runTransaction`, so they need a connection. Marking leaves works
  fully offline.
- A member id is minted once per person and **reused** when that person is added to
  another team from the suggestions. The id is effectively the person's identity across
  teams.
- Any legacy `"half"` value counts as a normal leave.
- **Hidden teams:** `hidden: true` takes a team out of every list and off every phone,
  for everyone; its data stays. Since v34 a team's lead can do it from Manage team →
  "Delete this team" (asks first; also writes `hiddenAt` and `hiddenBy`, the lead's
  member id). It can also be set in the Firebase console (Firestore → Data → teams →
  the team → add field `hidden`, boolean, true). To bring a team back, delete the
  `hidden` field in the console. Four teams were hidden on October 29,
  2026, at Ankit's request (two duplicate copies of one team, a one-person test team and
  a former colleague's team): ids `t356e3f203j4k`, `t6m151241343l`, `t3d6s2b231k60`,
  `t0h032f0n2r0l`. Names are kept out of this public repo; they are in Ankit's private
  index.
- Colours saved on people before v23 (#F37E20, #8A1538, #A16207) are mapped to the brand
  palette when drawn (`OLD_COLORS`); saved records are not rewritten.

Stored on the phone (`localStorage`, preferences only, never data):

| Key | Meaning |
|---|---|
| `tl:known` | Teams joined on this phone, `[{id, name}]` |
| `tl:me:<teamId>` | Which member this phone is in that team |
| `tl:meId` | The last member id this phone claimed (used to recognise itself in other teams) |
| `tl:lastTeam` | Team to reopen |
| `tl:left` | Teams deliberately left on this phone, so they aren't re-adopted automatically |
| `tl:device` | This phone's id for its alert record |
| `tl:alerts`, `tl:alertsOn`, `tl:deviceSent` | Alert choices, whether alerts are on, and what was last written to the record |
| `tl:alertsBeta` | Shows the Alerts screen while it's on trial (set by opening the link with `#alerts`; the version-tap shortcut was removed in v31) |

## 5. Security model (a deliberate choice: read before "improving" it)

There is **no sign-in**, by Ankit's decision. The rules let any anonymous client `get`
and `list` teams, so:

- every team name is visible to anyone who opens the app;
- any team's leaves can be read through browser developer tools by someone who looks;
- "only the lead manages the roster" and "you only edit your own leaves" are enforced in
  the app, not on the server. The server forbids only deletes.

Alert records (`devices`) are the exception: phones can write their own and read back
only that one record by its hard-to-guess id (since v32, to see whether the sender
marked it unreachable); they can never list records, so push tokens aren't exposed. Only the sender reads them. Anyone could still
register a phone for any team's alerts, which tells them no more than the app already
shows.

The app hides other teams; it doesn't lock them. Don't add sign-in, team codes,
passwords or per-team links unless Ankit asks. If a request would need real enforcement,
say so once and let him decide.

## 6. What the app does today (v45)

**Getting in**
- One link for everyone. First open shows "Which team are you in?" with every team;
  the person taps theirs, then taps their own name once. The phone remembers.
- The list shows every team. Teams already on the phone say "on this phone · Open"
  instead of disappearing (v22: a team the phone had joined by itself used to vanish
  from the list, leaving nothing to tap). The app version shows under the list (v25), so
  a member's screenshot tells you which version their phone runs.
- After "I'm in this team", the app asks "Which one are you?" as soon as the team opens,
  and closes that sheet once a name is picked (v25).
- The header name button only shows inside a team; on the team list it used to do
  nothing when tapped (v25).
- "Create a team" makes the creator its lead.
- If a lead adds someone who already has an identity on this phone (same member id),
  the phone picks up the new team by itself and shows a toast. If the phone is on the
  first-run team list at that moment, it opens that team straight away (v22).
- Team chips at the top switch between the teams joined on this phone.

**The list (v44)**
- Every team opens on a two-week planner (`plannerHTML()`), its lead first, then A–Z.
- From 8 people up (`BIG`) there's also a search box that stays pinned while scrolling
  (any part of a name, words in any order). If the team has leads inside it, it shows
  **By team lead** (first, and the default) or **A–Z**; the choice is remembered on the
  phone (`tl:listBy`). Someone picked in the calendar is already searched when List is
  opened. The row of names is on the Calendar only.
- **By team lead**: one card per lead; tapping it opens a two-week planner
  (`plannerHTML()`) from today, with arrows for the next two weeks (off when nobody has
  later leave). Every orange box carries its own date, the date row stays pinned, and all
  of a person's dates are written under the name. First names only, to save room.
- **A–Z** and search results: a table of full names and all upcoming leaves
  (`datesTableHTML()`).
- **By team lead** is worked out, never set up (`leadGroups()`): anyone here who leads
  another team gets a group, with the people of that team who are also here. People are
  matched by member id, then the same full name, then a one-word name that fits exactly
  one person. A lead with two teams gets one group; someone on two leads' teams shows
  under both; the rest are under "Everyone else". The big team's own lead has no group.
  A group shows only people who are on the team being viewed.

**Marking leave**
- Days off are shaded in the Calendar and the List: Sundays and the 2nd and 4th Saturdays
  (`isDayOff()`; the sender's `isWorkingDay()` has the same rule). Leave can still be
  marked on any date.
- Calendar tab: tap a future date to mark or unmark it, instantly, no confirmation.
- Press and hold a date: who's out that day (a cell fits only two initials, or one
  initial plus "+N").
- "Select range" button: drag from first to last day, or tap first then tap last. The
  first day decides whether the range is marked or unmarked. Removing 2 or more marked
  days asks first, showing the dates (v23).
- Past dates can't be changed by members.
- A leave is written to **every** team where this phone is recognised (matched by member
  id, not by name). Teams joined without picking a name are skipped, with a nudge. All
  teams' writes are handed to the database at once, so offline marks reach every team
  (before v23 only the first team's write was queued offline).
- Offline or slow: the toast says "saved on this phone, will sync when you're online", and
  a card shows "N changes waiting to sync … don't clear this app's data or uninstall it"
  until they arrive (v23).
- If the person's dates differ between their teams, a "Your leaves don't match" card
  offers "Review and fix", which makes every team match the one on screen. It's also in
  the account menu as "Check my leaves match across teams".

**Seeing who's out**
- Header: "N people out today" with first names, or "Everyone's in today."
- Person chips filter the calendar to one person.
- List tab: a two-week planner of the team, with every upcoming leave date under each
  name (see "The list").
- Status line at the bottom: Synced / Saving… / Offline (with the count waiting) /
  Reconnecting / errors. Team and year listeners include metadata changes, so "Saving…"
  clears and there is no false "Reconnecting" after opening (v23, v24).

**Lead only (Manage team)**
- Rename the team; add people (type-ahead suggests people already on other teams);
  rename people (✎, this team only); hand over the lead (★); remove people (✕).
- Removing someone is **reversible**: they move to "Removed · leaves kept" and their
  dates stay. "Add back" restores them with their dates. A second ✕ there deletes their
  dates for good: the only irreversible action in the app.
- Clear anyone's leave on a date (including past dates), in this team only.

**Everyone**
- "Edit my name" (menu under your name, or ✎ on your own row): fixes your name in every
  team you're on (v23).
- "Download Excel" (Manage team / Team members): a real .xlsx built in the page with no
  library. Sheet "Leaves": one row per stretch of leave (Name, From, To, Days), all years.
  Sheet "Summary": each person's leave days this year, upcoming leave days, next leave.
  Real date cells ("Thu 5 Nov 2026"), Mulish, orange header row, filters, frozen header,
  fits one page wide when printed. Days count dates marked, weekends included. Checked to
  open cleanly in Microsoft Excel.
- Every "are you sure?" is an in-app sheet (`askConfirm`), not the browser's pop-up.
  Back, Cancel or tapping outside always means no (v23).

**Backup and restore**
- "Download a backup" (one team) and "Back up all my teams" (account menu). Files are
  readable JSON: dates grouped under each person's name, with `teamId` so a restore
  survives renames.
- "Restore from a backup file": matches teams by id (then by name), restores only teams
  this phone leads. Options: "Add back anything missing" (merge), "Replace all leaves"
  (exact; keeps removed people's dates), "Only this", and "Into <current team>" for
  teams no longer here. Never removes anyone from a roster.

**Alerts (v26; for team leads only since v31)**
- **Only team leads get alerts, and only about the teams they lead** (Ankit, November
  10, 2026). The Alerts item shows in the menu only for someone who leads a team (the
  team on screen counts at once, before the full team list loads); it appears the
  moment someone is made lead and goes when they hand over. The sender sends every
  alert only to the lead of the team it's about.
- Phone notifications, chosen per phone under your name → Alerts (each one on/off):
  - **Who's on leave today:** "On leave today (3) · <team>" / "Asha, Bilal, Chitra",
    9 AM IST, Monday–Friday and the 1st, 3rd and 5th Saturdays. When nobody is out:
    "Everyone's in today · <team>" / "Nobody's on leave" (Ankit, November 18, 2026;
    until then nothing was sent on clear days). Monday likewise: "Everyone's in this
    week (16–21 Nov)" / "Nobody's on leave". A daily alert also means a phone that
    lost its address is found out (and repaired on its next open) within a day.
  - **Monday week ahead:** "On leave this week (16–21 Nov)" with lines like "Mon 16:
    Asha", in place of Monday's morning alert. The team name is added when a phone is
    in more than one team.
  - **New and cancelled leaves, to the team's lead only:** "Bilal marked leave" / "Thu 19
    – Mon 23 Nov (5 days) · <team>", or "… cancelled leave", within about 5 minutes; one
    alert per person per run. The lead's own changes aren't reported.
  - "Send me a test alert" and "Turn off alerts". Tapping an alert opens its team.
  - **Alerts stopped (v32).** Google sometimes stops accepting a phone's alert address
    (it did for Ankit's Pixel at 9:02 AM on November 12, 2026, so that morning's alert
    never arrived); the sender then marks the phone `dead`. The app asks the server (not
    its saved copy) when it opens and whenever it comes back to the front, at most every
    10 minutes, and if dead shows a card "Alerts stopped on this phone" with an orange
    "Turn back on". The tap releases the old browser push subscription and gets a new
    address (Firebase's own `deleteToken` fails on an address Google already dropped,
    and `getToken` alone returns the cached dead one), then clears `dead`. Renewal
    happens only on a tap (Turn back on, turning alerts on, or a test while the phone
    is marked dead), never in the background, so a working phone is never put at risk.
    Proven on Ankit's Pixel on November 12, 2026: after "Turn back on" and a test, the
    test alert arrived at 2:37 PM. Not yet proven on iPhone: if an iPhone lead's alerts
    stop, check after their tap.
  - **Alerts repair themselves (v34).** The address went dead again on Ankit's Pixel:
    Google accepted the November 13 alerts without delivering them and refused the
    address on November 17 ("Device unregistered"), while the phone kept offering the
    same address (still on November 18), so it was lost on Google's side, not deleted
    by the app (most likely Chrome or Android resetting its push registration). A
    phone can't see that, so: the sender notes on the phone's record when Google
    accepted an alert (`sentAt`, and `sentTok` = last 12 characters of the address);
    each time the app opens or comes back to the front (at most every 10 minutes) the
    phone reads its record from the server, reports `seenAt`, `gotAt` (when an alert
    last reached it, from the background part) and `perm`, and renews its address by
    itself, no tap, when the record is `dead` or an alert accepted 20+ minutes ago to
    its current address never arrived (10 minutes' allowance for the phone's clock).
    iPhones need a tap for this, so there (and if a renewal fails) the "Alerts
    stopped" card shows. If the phone itself took the notification permission away,
    leads see "Your phone turned alerts off · Turn back on" instead. Limit: an alert
    that goes to a dead address before the app is next opened is still lost; the
    repair happens on the next open. To check a phone from the console: compare
    `sentAt` with `gotAt` and `seenAt` in its record.
    v36: renewing can give back the **same address string**, re-activated by Google
    for the phone's new push registration (Ankit's Pixel, November 18, 2026: the
    address refused on November 16 delivered a test fine after renewal). So a renewal
    counts as done when the address changed *or* the phone's push registration
    (endpoint) changed, and alerts sent before the last renewal (`tl:renewedSent`)
    aren't counted against it again.
  - Alert buttons (turn on, turn off, test, turn back on, the lead pop-up's turn on)
    change to "Turning on…", "Sending…" etc. and ignore repeat taps until done (v33):
    renewing an address takes a few seconds and Ankit tapped the test button several
    times when nothing seemed to happen.
  - Asking leads about phone alerts (v30; since v47 only where email is not offered, which is
    nobody: leads are asked about email instead, once, with flags `tl:mailAsked` and
    `tl:mailCardClosed`, and only after the app has read that email isn't on yet): phones only notify after the person taps Allow, so alerts can't
    be on by default. **Leads only** (Ankit) are asked once, about 1.5 s after their team
    opens: "Get alerts on this phone?" (Turn on alerts / Not now). If they dismiss it, a
    card "Know when your team marks leave" with an orange "Turn on alerts" and ✕ stays at
    the top of the Calendar until alerts are on or the card is closed. Turning alerts off
    counts as an answer (never asked again). iPhone not on the Home Screen → the Alerts
    screen's install steps; a blocked phone → the unblock steps. Non-leads are never
    asked. Flags: `tl:alertAsked`, `tl:alertCardClosed`.
  - Phone check (v27): a small line on the Alerts screen shows the version of the app's
    background part and when an alert last reached this phone. "Last alert: none yet"
    after a test was sent = delivery problem; a recent time but nothing seen = the phone
    is hiding Team Leaves alerts (Do Not Disturb, Battery Saver, notification settings).
    A "Show a sample alert" button was removed in v29: it looked like a second test
    button (Ankit).
- **Alerts by email (v42; every lead since v47).** Chrome drops some phones' alert registration and
  the cause was never found, so leads can get the same alerts by email, which nothing
  on a phone can expire. Every lead sees the box (Alerts → By email) and is asked once by a
  pop-up, then a card. `EMAIL_FOR_ALL = false` would limit it to phones that opened
  `…/team-leaves/#email` once and bring phone alerts back for the others.
  - Where the box shows, email replaces phone alerts (v47): the "On this phone" section,
    the repair cards and the phone wording of the pop-up and card are gone, and the phone's
    own alerts are switched off once email covers every team they lead (`retirePhoneAlerts`). Until a lead sets
    up email, phone alerts already on keep coming, so nobody is left with nothing.
  - **Set up by the admin (v47):** write `mail/{lead's member id}` {to, on:true, rev, prefs, updatedAt}
    with a `rev` that starts with the time in base 36 and ends in `-set`. The first email then says who
    set it up (script property `adminName`), and the lead's app shows it as on without asking.
    Check `mailstatus/{id}` first: leave alone anyone who set up their own or is "off" (they stopped it).
    Use one identical rev for all of a person's lead ids, set `adminName` before the first one, and watch
    the sending account for bounced mail: after a wrong address the app still says "On".
  - The lead types an address; the app writes it to `mail/{their member id}` for each
    team they lead. The sender starts at once with a first email that says so. There
    is no confirmation step since v46 (Ankit; bank laptops also block the app's page, so
    the emailed link failed). At most 3 new addresses a day per person; after that the
    next one starts tomorrow and the last one keeps going. The live database rules still
    allow the old `code` field, and their comment still mentions confirming. Status reaches the app
    through `mailstatus`; `rev` ties it to the request, and the later `rev` wins, so two
    phones of one lead stay in step. A phone never writes to a member id that already has
    email set up elsewhere (tapping another lead's name can't redirect their emails). If
    the requests can't be read, the sender uses the last known address and choices. Everything takes up to 5
    minutes (the sender's timer).
  - One email per person per run, covering every team they lead: 9 AM on working days,
    Monday's week ahead, and new or cancelled leaves. The switches under "What you'll
    get" apply to both phone and email. Wording and layout: `logic.js`.
  - Emails are queued in the sender's private state before sending and retried each run
    for up to 12 hours, so a busy mail service doesn't lose one. Google's free limit is
    100 recipients a day. They are named
    "Team Leaves" (set in the mailer, not in Gmail) and for now come from the Firebase
    owner's Gmail, until Ankit makes a new address (his private index has the current one).
  - To change the address: put the same mailer in the new account, deploy it, set
    `mailerUrl` in the sender to its web address and run `mailerCheck`.
  - The sending Gmail runs a small script of its own, `alerts/mailer/` ("Team Leaves mailer", a web
    app run as that account), which can only send email. The sender posts each email to
    it: script properties `mailerUrl` and `mailerKey` in the sender, `key` (a
    fingerprint) in the mailer. The first `mailerCheck` run in the sender pairs the two;
    every other caller is refused. The same email asked for twice is sent once. Emails
    go last in a run, for at most 90 seconds, and stop at the first sign the mailer is
    down, so phone alerts never wait for it. After changing the mailer's code: Deploy → Manage deployments → edit → New version, so
    its web address stays the same. So the sender itself needs no email permission.
- iPhone: alerts need the app on the Home Screen (iOS 16.4+); the screen explains how.
  Blocked phones get click-by-click steps to allow notifications.
- How it works: the app gets a push token from Firebase Cloud Messaging (default key,
  the app's own `sw.js`) and writes `devices/{id}`. The **sender runs in Google Apps
  Script** ("Team Leaves alerts", in the Firebase owner's Google Drive; script id in
  Ankit's private index) on a timer **every 5 minutes**, signing in as the owner
  (`ScriptApp.getOAuthToken`, scopes in `appsscript.json`: outside requests, timers,
  datastore, firebase.messaging), so no key exists. Code: `alerts/apps-script/` —
  `logic.js` (rules and wording; shared with the checks) and `Code.js` (reads Firestore,
  sends through FCM v1 with `x-goog-user-project: team-leaves-270f6`). Each run:
  compares upcoming dates with the last run (`meta/alerts`) and alerts leads (teams
  with no lead get none), saving straight after; from 9:00 AM IST once per working
  day sends the morning or Monday alert (recorded before sending, so a failure never
  repeats it); sends test alerts requested in the last hour (found with a query, so
  other phone records aren't read). Phone records are read only when there's
  something to send: every read counts against Spark's 50,000 reads a day. Year
  documents are fetched together (`UrlFetchApp.fetchAll`). Retries a failed send
  once; when Google rejects an address, re-reads that phone's record: a new address
  (the phone renewed meanwhile) gets the alert resent once, unless alerts are off;
  the same address is marked `dead` (the phone's "Turn back on" revives it); the
  log line shows Google's code and reply; skips people no
  longer on a team; one alert per push token. A team's first run and anyone newly
  added are recorded silently.
- **Release order when the phone record's fields change:** publish `firestore.rules`
  first, then the sender, then the app. The rules list every field a phone record may
  hold, including those the sender writes; if the sender writes a field the live rules
  don't list, every save from that phone fails. `python3 test/run-checks.py` blocks a
  release whose rules miss a field. (v34 was released this way; the sender was pasted
  into the Apps Script editor in the owner's Chrome, as clasp was signed out.)
- Change the sender: edit `alerts/apps-script/`, run `python3 test/run-checks.py`
  (includes `alerts/test-alerts.mjs`: the rules, plus `Code.js` run after run against a
  fake Firestore and messaging service), then upload with clasp from that folder:
  `npx @google/clasp@2.4.2 push --force` (needs `npx @google/clasp@2.4.2 login` as the
  owner, a one-click sign-in in his Chrome, and `.clasp.json` = `{"scriptId": "<id from
  Ankit's private index>", "rootDir": "."}`, which is git-ignored). Sign out after
  (`clasp logout`). Uploading changes the code
  only; the timer keeps running. `setup()` in the editor resets the timer (dry run
  first); `dryRun()` logs what would be sent now. Logs: the script's Executions page,
  private to the owner (full detail is fine there).
- Why not GitHub: the first version ran on GitHub Actions' scheduler, which on this
  account runs only a few percent of scheduled runs (the Alliances app's every-10-
  minute schedule ran about 3 times a day). Its workflow and Python sender were
  removed on November 10, 2026. The Google service account `team-leaves-alerts` and
  Workload Identity pool `github` / provider `team-leaves` made for it were **switched
  off** (not deleted) on November 10, 2026, at Ankit's request; nothing uses them. To
  remove for good, delete both in Google Cloud (IAM → Service accounts; IAM → Workload
  Identity Federation).
- The app's notification shows "Leaves · ankit-icici.github.io": Android adds the web
  address to every web-app notification.

**Other**
- Share sheet: copy the link, or copy a ready WhatsApp message.
- "Leave <team> on this phone" hides it here only.
- Installable PWA; works offline. The page, font and icons are saved on the first open;
  the Firebase files (v41) on the next one, because on a first open they load before the
  background part (`sw.js`) is running. After an update the page normally
  reloads itself, which saves them again (one gap: open item 4). The test copy replaces the Firebase files with a fake, so it can't
  show a fault here: test the real page with the database blocked. Every sheet and mode is a history entry, so Android
  Back closes one layer at a time; each sheet also has its own ← / ✕ for iPhone.
- Staying current (v25): whenever the app comes back to the front it asks for a new
  version; once one is installed the page reloads itself, but never while a sheet, form
  or Select range is open. `sw.js` fetches the page with `cache:"no-cache"` (by URL: a
  navigation request can't be re-sent with options), so the browser's 10-minute HTML
  cache can't hand back an old copy. Phones still on v24 or older need one manual
  refresh to get this.
- The version (e.g. "v24") shows at the bottom of the screen and in the account menu.
- Look (v23): ICICI Bank orange #E3530F (flat header, buttons), maroon #94292E (your-leave
  bar, alerts), Mulish. A darker orange #B23F0A is used only for small orange text on
  white, where the brand orange is too light to read. Internal tool, so no ICICI Bank
  logo (brand rule for internal pieces).

## 7. Making a change and releasing it

Claude makes the change, tests it, pushes and checks it live. Ankit doesn't upload files.

1. Pull `main` first and confirm it matches what's live (compare `APP_VERSION` in the
   live page with the repo).
2. Make the change in `index.html` (and `sw.js` if needed).
3. **Bump the version in two places, together:** `APP_VERSION` in `index.html` and
   `CACHE` in `sw.js` (`v21` → `v22`, and so on). Otherwise phones may show the old copy.
4. Test before pushing:
   - `python3 test/run-checks.py`: syntax check plus headless logic checks. Every line
     must say "ok". Add a check for every bug fixed;
   - `python3 test/make-test-copy.py`, then serve `test/site/` locally and click through
     every changed flow at phone size. It runs on a fake database with made-up teams, so
     nothing real is touched (a throwaway team on the real database would show up for
     every user). Offline can be simulated there (see the script's notes). Delete
     `test/site/` afterwards;
   - for looking at real data, open the live app read-only; never tap dates or roster
     controls on a real team.
5. Commit with a clear message and push to `main`.
6. Wait about 2 minutes, then confirm the live page shows the new `APP_VERSION` and
   `sw.js` the new `CACHE`. Tell Ankit how to see it: close and reopen the app (installed),
   or refresh the page (browser). The first open after a release can still show the old
   copy; a second open shows the new one.
7. Update this file and `DECISIONS.md` in the same session.

If `firestore.rules` changes, the file in the repo does nothing by itself: the rules must
be published. The November 10, 2026 update was published through the Firebase Rules API
with Ankit's Google sign-in (create a ruleset, then point `releases/cloud.firestore` at
it; Google checks the rules first). Without his sign-in: Firebase console → Firestore
Database → Rules → Publish, with numbered click steps for him. Then test what phones can
and can't do with an anonymous token.

Google Cloud work (IAM, APIs) needs Ankit's sign-in: `gcloud` uses a separate profile
`team-leaves` (`CLOUDSDK_ACTIVE_CONFIG_NAME=team-leaves`), never the default AV Studio one;
sign it out when done (done November 10, 2026: `gcloud auth revoke`, profile deleted).
Claude Code blocks granting IAM permissions in auto mode; Ankit
switches the session to "Ask permissions" and approves each command.

## 8. Open items

0. **Alert addresses: one week's watch, until about November 25, 2026** (Ankit's choice,
   November 18). Ankit's Pixel lost its alert address twice in about a week; only one
   other phone (another lead's Android) has alerts on. From November 19 every lead gets
   a 9 AM alert each working day, so each phone is tested daily. At the end, for each
   phone in Firebase console → Firestore → `devices`: compare `sentAt` (Google accepted)
   with `gotAt` (it arrived) and `seenAt`, look for `dead`/`deadAt`, and read the
   sender's 9 AM logs (Apps Script → Executions) for "no longer reachable". Only
   Ankit's phone failing → that phone (try a fresh reinstall of the app). Both failing
   → recommend a Play Store / App Store app (native alerts renew their address in the
   background, which a web app can't). Don't build either before then.
   November 19: Ankit's three 9:02 alerts were accepted by Google and **reached his
   phone at 9:02:58** (`gotAt`, recorded by the app's background part as each alert
   arrives), yet he saw none: a display problem on the phone (Android notification
   settings, silent/adaptive notifications, Do Not Disturb), not a lost address.
   `gotAt` later than `sentAt` = delivered; then check the phone's notification
   settings before suspecting the alert system. Ankit confirmed the same day: his
   Pixel's Notification history listed the alerts (received, shown silently).
   **Result of the week (checked November 30):** three phone records, two people,
   all Android, and every record's address was refused by Google: Ankit's first
   record on November 20 (a day after it worked); another lead's on November 21
   (repaired when opened on November 22, delivering since); and Ankit's second
   record (his phone started a fresh record on November 24, likely after a reinstall
   or cleared data) at its very first alert, 14 hours after it was set up. Ankit's
   first record is a leftover, marked dead and skipped. Cause found: the app asked
   for addresses with Firebase's default web push key; Firebase's own docs say
   Chrome's push service may require the project's own key. v37 uses the project's
   key (Firebase console → Project settings → Cloud Messaging → Web Push
   certificates, made November 30, 2026). Watch every phone's record for a few days
   after it has moved (`tl:pushKey` on the phone; a fresh `updatedAt` and no `dead`
   on the record). If addresses still die after that, the remaining fix is a Play
   Store app (Ankit's decision, November 18).
   November 30, 1:10 PM: Ankit's phone (current record) moved to the new key on
   opening v37, and its test alert popped up at 1:12 PM. The other lead's phone moves
   when it next opens the app. To check: the record's `updatedAt` after Nov 30 with
   `dead: false`, then `sentAt` and `gotAt` on the following mornings.
   **December 1:** Ankit's address (made with the new key on November 30 at 1:10 PM,
   test delivered at 1:12 PM) was refused at the 9:02 AM alert, while the other
   lead's phone kept its address for 8 days on the old key and moved to the new key
   that morning. So something on Ankit's phone removes the registration within about
   a day. v39 adds the phone check (`diag`) to find what. Reading it: `sub:none` =
   the registration is gone; `sub` different from `renewedSub` = it was replaced
   (with `chromeChanged` if Chrome said so); a new record id (ids start with the time
   the phone's storage was made) = the app's storage was wiped; `tab` = opened in a
   browser tab instead of the installed app. Ankit's decision: find the cause first,
   then decide on an Android app.
   First check, December 1, 1:10 PM (Ankit's phone, installed app, Chrome 158):
   `sub:none`: the push registration made on November 30 was gone from the phone
   itself, while the app's storage (same record id) was untouched. Ankit says Team
   Leaves notifications were already allowed in his phone settings (not switched
   off). So Chrome dropped the registration on its own; the app then made a new one
   (recorded in `renewedSub`). Next: his check after the December 2 alert shows
   whether it's gone again and whether Chrome reported the change (`chromeChanged`).
   Note: Chrome reports every Android phone as "Android 10" in its user agent, so the
   `android` part of `diag` means nothing.
   **December 2:** the other lead's phone (moved to the new key on December 1)
   received the 9:02 alert within a second (`gotAt` = `sentAt`): working. Ankit's
   registration made on December 1 at 1:10 PM was refused at 10:47 PM the same
   night (under 10 hours); Chrome reported no change (`chromeChanged:-`). So the
   loss is specific to Ankit's phone. Weakness found: a second check in the same
   visit (after the repair) overwrites `diag`, so the before-repair reading of
   December 2 was lost; keep the earlier reading if the check is ever changed.
   Ankit checked his Pixel the same day: Private DNS Automatic, Chrome notifications
   for web apps on, battery Optimized (all normal). He won't change battery settings
   (decision log). Not yet tried: removing and reinstalling the app.
   **Check of January 2, 2027 (corrects "specific to Ankit's phone"):** four leads have
   alerts on, all Android. The other lead's phone failed too: its December 29 alert
   arrived, December 30's was accepted but never arrived, December 31's was refused,
   January 1 was skipped; it repaired itself when opened on January 1. Ankit's was
   refused on December 31 and repaired on January 2. A third lead has two records
   (made December 1 and 16), accepted every day, but the app hasn't been opened on
   either since, so arrival is unproven. A fourth turned alerts on on January 2, after
   the 9 AM run. So web alerts stop on more than one Android phone, even on the
   project's own key. Ruled out: the other apps on this address removing the
   registration (none does). Until December 27 their updates did wipe the cache that
   holds `gotAt`, so a blank `gotAt` from before then proves nothing.
1. Alerts are on for everyone (`ALERTS_FOR_ALL = true`, v28, November 10, 2026). Each
   person turns them on in the app; Claude gave Ankit a WhatsApp note for the team. To hide the
   screen again (e.g. for a new trial), set it back to `false`: only phones that opened
   the link with `#alerts` then see it (and still only leads).
2. Android shows the web address ("Leaves · ankit-icici.github.io") on every web-app
   notification; no app can remove it. Only a custom domain would replace it, and moving
   address makes every phone start over (reinstall, pick team and name, turn alerts on).
   Claude recommended leaving it; Ankit hasn't decided. A free tweak offered: short name
   "Team Leaves" instead of "Leaves".
3. Change alerts come within about 5 minutes (the Apps Script timer), not instantly.
   Instant would need Firebase's paid Blaze plan (card on file); Ankit chose free.
4. An update deletes the old version's saved Firebase files; the new version saves its own
   at the next open with signal. If a phone updates in the background, or the app is closed
   before it reloads, and its next open has no signal, it can still stop at "Starting up…"
   (found in review of v41; no worse than before). Fix if wanted: when updating, carry the
   saved `www.gstatic.com` files over from the old copy before deleting it.

Earlier: none from the October 29, 2026 review: the brand, team-list clutter, Excel, own-name,
sync-warning, range-removal and confirmation items were done in v23. The bank office
network was dropped as an item: the app is used on personal phones (Ankit).

Being looked into:
- On October 29, 2026 one member's phone (browser, not installed) showed the team list
  without the one team he is on, while running v23 or later. The database and the code
  were both checked and are correct: the team exists, isn't hidden, he is on it, and the
  list draws every team it receives. Most likely his phone's saved copy of the data was
  out of step. Advised: clear the site's data in the browser and reopen. If it happens
  again, get a screenshot of the bottom of the team list (shows the version).

Things to know rather than fix:
- Removing someone keeps their dates (dormant). "Delete for good" is the lead's choice.
- Hidden teams keep their data in the database. Deleting one for good can only be done
  by Ankit in the Firebase console (Firestore → Data → teams → the team → ⋮ → Delete
  document, and its `years` documents).

## 9. History

| Date | Version | What changed |
|---|---|---|
| Jan 2, 2027 | v47 | Email alerts for every lead, replacing phone alerts: no "On this phone" section, no phone pop-up or repair cards. A lead's phone alerts go off once their email is on. |
| Jan 2, 2027 | v46 | Email alerts start as soon as a lead types an address: the confirmation link is gone. |
| Jan 2, 2027 | v45 | Only Sundays and the 2nd and 4th Saturdays are shaded as days off, more clearly, with a "Shaded = day off" note. Emails go out through a separate mailer script in the Gmail Ankit chose |
| Jan 2, 2027 | v44 | The two-week planner is the List in every team, not only the big one |
| Jan 2, 2027 | v43 | List in big teams: By team lead first, as a two-week planner with the date inside every orange box; A–Z and search as a table of names and all their dates. Dates show as soon as a lead's card, A–Z or a search is open |
| Jan 2, 2027 | v42 | Alerts by email for team leads, on trial (only phones that opened the link with `#email`). Sender: confirmed addresses only, one email per lead per run, queued and retried. List in teams of 8 or more: pinned search, short rows, A–Z or by team lead |
| Dec 27, 2026 | v41 | The Firebase files are now really saved on the phone, so the app opens without signal. Before, each save failed silently (copied after the page had already read the file), so it opened offline only while the browser happened to keep its own copy; otherwise it stopped at "Starting up…" |
| Dec 27, 2026 | v40 | An update deletes only this app's own old offline copies. Before, it also wiped those of every other app at `ankit-icici.github.io`, which then didn't open without signal until next opened online |
| Dec 1, 2026 | v39 | Phone check: each open writes `diag` on the phone's record (app or tab, Chrome and Android version, the push registration now vs the one made at the last renewal, its key, when Chrome last swapped it), taken before any repair. Background part notes Chrome's own registration swaps. Rules allow `diag` |
| Nov 30, 2026 | v38 | New team opens on "Add your team" (names first; Share appears once someone is added, and Share on a team with only its lead asks for names first); for leads, Add someone sits above the team name; typing a name already on another team asks "the same person, or someone new?" |
| Nov 30, 2026 | v37 | The project's own web push key (made in the Firebase console) instead of Firebase's default: every Android phone lost its alert address within days on the default key, which Firebase warns Chrome's push service may refuse. Android phones move to the new key by themselves on their next open; iPhones on their next tapped renewal. Release checks for the key |
| Nov 18, 2026 | v36 | A renewal that gets the same address string back (re-activated by Google) counts as done; no repeat renewal for an alert sent before it |
| Nov 18, 2026 | v35 | Morning and Monday alerts also on clear days ("Everyone's in today" / "Nobody's on leave"); Alerts screen wording to match |
| Nov 18, 2026 | v34 | Alerts repair themselves when Google drops a phone's address (sender notes accepted alerts; the phone compares with what arrived and renews by itself; iPhone keeps the one-tap card); "Your phone turned alerts off" card; leads can delete a team (hidden for everyone, restorable); release check that every alert-record field is allowed by the rules. Independent review's fixes in |
| Nov 12, 2026 | v33 | Alert buttons show at once that a tap worked ("Sending…", "Turning on…") and ignore repeat taps until done |
| Nov 12, 2026 | v32 | "Alerts stopped on this phone · Turn back on" card and tap-only renewal of a phone's alert address; phones may read their own alert record; sender resends to a renewed address and logs Google's reply. Made after Ankit's 9 AM alert didn't arrive (Google rejected his phone's address at 9:02). Independent review's fixes in |
| Nov 10, 2026 | v31 | Alerts for team leads only: menu item only for leads, every alert only to the team's lead; independent review's fixes in |
| Nov 10, 2026 | v30 | Leads asked once to turn alerts on (pop-up, then a reminder card on the Calendar); independent review's fixes in |
| Nov 10, 2026 | v29 | One test button on the Alerts screen ("Show a sample alert now" removed); alerts said to arrive within about 5 minutes. Sender moved to a Google Apps Script timer the same night; its first test alert reached Ankit's phone at 10:27 PM |
| Nov 10, 2026 | v28 | Alerts screen shown to everyone after the trial on Ankit's phone |
| Nov 10, 2026 | v27 | Phone check on the Alerts screen (background version, last alert received, sample alert) |
| Nov 10, 2026 | v26 | Phone alerts (morning, Monday week ahead, lead's new/cancelled leaves), on trial on Ankit's phone; sender on GitHub Actions with keyless Google sign-in; `devices` rule published; independent review's findings fixed before release |
| Oct 29, 2026 | v25 | Name button hidden on the team list (it never worked there); "Which one are you?" right after joining; version shown on the team list; phones update themselves; page always revalidated |
| Oct 29, 2026 | v24 | False "Reconnecting" status about 7 seconds after every open fixed (team listener now hears metadata changes) |
| Oct 29, 2026 | v23 | ICICI Bank look (orange, maroon, Mulish, flat header, icons); hidden teams; Excel download; anyone can fix their own name (all their teams); sync warning and offline-safe writes to every team; check before Select range removes 2+ days; in-app confirmations replace all browser pop-ups; test tools added in `test/` |
| Oct 29, 2026 | v22 | Team list shows every team ("Open" for ones on the phone); a team the phone is added to opens straight away; rejoining a left team clears it from the left list |
| Sep 9, 2026 | v21 | Reversible member removal, back navigation, people shared across teams (same member id, type-ahead, auto-adopt), page fetched fresh when online, version shown on screen |
| Aug 27, 2026 | v16 | "Leaves don't match across teams" check and fix; lead can clear anyone's leave |
| Aug 19, 2026 | v14 | First handoff written |
| Aug 18, 2026 | v4 → v14 | One link for everyone with a team picker; many UI rounds the same day |
| Aug 17, 2026 | v1 | First version |
