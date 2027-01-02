// Checks for the alert sender (alerts/apps-script). Run: node alerts/test-alerts.mjs
// (also run by test/run-checks.py). Made-up names only: this repo is public.
// Part 1 tests the rules in logic.js; part 2 runs the real Code.js against a fake
// Firestore and a fake Firebase messaging service, run after run.
import { createHash } from "node:crypto";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = f => fs.readFileSync(path.join(here, "apps-script", f), "utf8");
let fails = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };

// ── Part 1: rules ──────────────────────────────────────────────────────
const L = {}; vm.runInNewContext(src("logic.js"), L);
const D = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const set = ks => Object.fromEntries(ks.map(k => [k, true]));

ok(L.isWorkingDay(D(2026, 11, 10)), "Tuesday is a working day");
ok(!L.isWorkingDay(D(2026, 11, 15)), "Sunday is not");
ok(L.isWorkingDay(D(2026, 11, 7)), "1st Saturday (7 Nov) works");
ok(!L.isWorkingDay(D(2026, 11, 14)), "2nd Saturday (14 Nov) is off");
ok(L.isWorkingDay(D(2026, 11, 21)), "3rd Saturday (21 Nov) works");
ok(!L.isWorkingDay(D(2026, 11, 28)), "4th Saturday (28 Nov) is off");
ok(L.isWorkingDay(D(2026, 8, 29)), "5th Saturday (29 Aug) works");

const lab = (ks, y = 2026) => L.stretches(ks).map(x => L.stretchLabel(x, y)).join(", ");
ok(lab(["2026-11-13"]) === "Fri 13 Nov", "single day");
ok(lab(["2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23"]) === "Thu 19 – Mon 23 Nov (5 days)", "range in one month");
ok(lab(["2026-11-30", "2026-12-01", "2026-12-02"]) === "Mon 30 Nov – Wed 2 Dec (3 days)", "range across months");
ok(lab(["2027-01-04"]) === "Mon 4 Jan 2027", "next year shows the year");
ok(L.stretches(["2026-11-19", "2026-11-20", "2026-11-25", "2026-11-25"]).length === 2, "consecutive days join, gaps split, repeats ignored");

let m = L.changeAlert("Bilal", "Brand Partnerships", ["2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23"], [], 2026);
ok(m[0] === "Bilal marked leave" && m[1] === "Thu 19 – Mon 23 Nov (5 days) · Brand Partnerships", "marked: " + m.join(" / "));
m = L.changeAlert("Esha", "Brand Partnerships", [], ["2026-11-13"], 2026);
ok(m[0] === "Esha cancelled leave" && m[1] === "Fri 13 Nov · Brand Partnerships", "cancelled: " + m.join(" / "));
m = L.changeAlert("Esha", "T", ["2026-11-20"], ["2026-11-13"], 2026);
ok(m[0] === "Esha changed leave" && /Marked Fri 20 Nov/.test(m[1]) && /Cancelled Fri 13 Nov/.test(m[1]), "both in one run");

const prev = { roster: ["a", "b"], days: { a: ["2026-11-20"], b: ["2026-11-12", "2026-11-13"] } };
const ch = L.diffTeam(prev, { a: set(["2026-11-20", "2026-11-21"]), b: set(["2026-11-12"]), c: set(["2026-11-25"]) }, ["a", "b", "c"], "2026-11-12");
ok(JSON.stringify(ch.a) === JSON.stringify({ added: ["2026-11-21"], removed: [] }), "added day found");
ok(JSON.stringify(ch.b) === JSON.stringify({ added: [], removed: ["2026-11-13"] }), "cancelled day found");
ok(!ch.c, "someone new on the team is recorded silently");
ok(Object.keys(L.diffTeam(null, { a: set(["2026-11-20"]) }, ["a"], "2026-11-12")).length === 0, "a team's first run sends nothing");
ok(Object.keys(L.diffTeam({ roster: ["a"], days: { a: ["2026-11-10"] } }, { a: {} }, ["a"], "2026-11-12")).length === 0, "dates that have passed are not 'cancelled'");

const r4 = [{ id: "a", name: "Asha Rao" }, { id: "b", name: "Bilal Khan" }, { id: "c", name: "Chitra Nair" }, { id: "d", name: "Dev Mehta" }];
const days = { a: set(["2026-11-16"]), b: set(["2026-11-18"]), d: set(["2026-11-18"]), c: set(["2026-11-19", "2026-11-20"]) };
m = L.morningAlert("Brand Partnerships", r4, days, D(2026, 11, 18));
ok(m && m[0] === "On leave today (2) · Brand Partnerships" && m[1] === "Bilal, Dev", "morning: " + m);
m = L.morningAlert("X", r4, days, D(2026, 11, 17));
ok(m && m[0] === "Everyone's in today · X" && m[1] === "Nobody's on leave", "nobody on leave: the morning alert says so: " + m);
m = L.weekAlert(r4, days, D(2026, 11, 16));
ok(m && m[0] === "On leave this week (16–21 Nov)" && m[1] === "Mon 16: Asha\nWed 18: Bilal, Dev\nThu 19 – Fri 20: Chitra", "week: " + JSON.stringify(m));
m = L.weekAlert(r4, { a: set(["2026-11-09"]) }, D(2026, 11, 9));
ok(m && m[0] === "On leave this week (9–13 Nov)", "week without a working Saturday ends Friday");
m = L.weekAlert(r4, {}, D(2026, 11, 16));
ok(m && m[0] === "Everyone's in this week (16–21 Nov)" && m[1] === "Nobody's on leave", "nobody on leave all week: the Monday alert says so: " + m);
m = L.weekAlert(r4, { a: set(["2026-11-30"]) }, D(2026, 11, 30));
ok(m && m[0] === "On leave this week (30 Nov – 5 Dec)", "week across months: " + (m && m[0]));
const sn = L.shortNames([{ id: "x", name: "Ravi Rao" }, { id: "y", name: "Ravi Shah" }, { id: "z", name: "Asha" }]);
ok(sn.x === "Ravi Rao" && sn.y === "Ravi Shah" && sn.z === "Asha", "two people with one first name get full names");

ok(L.wants({ token: "t", prefs: { morning: true } }, "morning"), "wants: on");
ok(!L.wants({ token: "t", prefs: { morning: false } }, "morning"), "wants: switched off");
ok(!L.wants({ token: "t", off: true }, "morning"), "wants: alerts off on that phone");
ok(!L.wants({ token: "t", dead: true }, "morning"), "wants: phone unreachable");
ok(L.wants({ token: "t" }, "leads"), "wants: on by default");
const devs = [["p1", { token: "T1", updatedAt: "2026-11-01", subs: [{ tid: "A", mid: "a" }] }],
  ["p2", { token: "T1", updatedAt: "2026-11-09", subs: [{ tid: "A", mid: "a" }] }],
  ["p3", { token: "T3", subs: [{ tid: "A", mid: "gone" }] }],
  ["p4", { token: "T4", subs: [{ tid: "B", mid: "b" }, { tid: "A", mid: "b" }] }], ["p5", { subs: [{ tid: "A", mid: "a" }] }]];
const live = L.liveDevices(devs);
ok(live.map(x => x[0]).sort().join() === "p2,p3,p4", "same token twice -> newest only; no token -> skipped");
ok(L.subscribers(live, "A", { a: 1, b: 1 }).map(x => x[0]).join() === "p2,p4", "someone removed from the team stops getting its alerts");
ok(L.subscribers(live, "A", { a: 1, b: 1 }, "b").map(x => x[0]).join() === "p4", "lead alerts go only to the lead's own phone");
const t = L.istNow(Date.UTC(2026, 10, 10, 3, 31));
ok(L.dKey(t.day) === "2026-11-10" && t.minutes === 9 * 60 + 1, "India time: 03:31 UTC is 9:01 AM IST");
ok(L.dKey(L.istNow(Date.UTC(2026, 10, 10, 18, 40)).day) === "2026-11-11", "India time: 18:40 UTC is already the next day");

// ── Part 2: the real sender against a fake Firestore and messaging service ──
const enc = x => x === null ? { nullValue: null } : typeof x === "boolean" ? { booleanValue: x }
  : typeof x === "number" ? { integerValue: String(x) } : typeof x === "string" ? { stringValue: x }
  : Array.isArray(x) ? { arrayValue: { values: x.map(enc) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, enc(v)])) } };
const db = {};            // "teams/A" -> plain object
const sent = [];          // what reached the fake messaging service
const dead = new Set(["TOKEN-GONE"]);
let fcmFailOnce = false;
const mails = []; let mailDown = false, uuid = 0, breakOn = null;   // what the fake mail service sent
const BASE = "https://firestore.googleapis.com/v1/projects/team-leaves-270f6/databases/(default)/documents/";
const resp = (code, obj) => ({ getResponseCode: () => code, getContentText: () => obj === undefined ? "" : JSON.stringify(obj) });
let deviceLists = 0;      // how often the whole devices collection was read
const fetch = (url, opt) => {
  opt = opt || {}; const method = (opt.method || "get").toLowerCase();
  if (url === MAILER) return mailerDown ? (mailerCalls++, resp(502)) : mailerReply(opt.payload);
  if (breakOn && breakOn(method, url)) return resp(503, { error: "busy" });
  if (url.endsWith("/documents:runQuery")) {
    const q = JSON.parse(opt.payload).structuredQuery, since = q.where.fieldFilter.value.stringValue;
    const hits = Object.keys(db).filter(k => k.startsWith("devices/") && db[k].testAt && db[k].testAt > since)
      .map(k => ({ document: { name: "projects/x/databases/(default)/documents/" + k, fields: enc(db[k]).mapValue.fields } }));
    return resp(200, hits.length ? hits : [{ readTime: "now" }]);
  }
  if (url.startsWith("https://fcm.googleapis.com/")) {
    const msg = JSON.parse(opt.payload).message;
    if (fcmFailOnce) { fcmFailOnce = false; return resp(503, { error: "busy" }); }
    if (dead.has(msg.token)) return resp(404, { error: { status: "NOT_FOUND", details: ["UNREGISTERED"] } });
    sent.push({ token: msg.token, ...msg.webpush.data }); return resp(200, { name: "m" });
  }
  const rel = decodeURIComponent(url.slice(BASE.length).split("?")[0]);
  if (method === "get" && rel === "devices") deviceLists++;
  if (method === "get" && /^(teams|devices)$/.test(rel)) {
    const docs = Object.keys(db).filter(k => k.startsWith(rel + "/") && k.split("/").length === 2)
      .map(k => ({ name: "projects/x/databases/(default)/documents/" + k, fields: enc(db[k]).mapValue.fields }));
    return resp(200, { documents: docs });
  }
  if (method === "get") return db[rel] ? resp(200, { name: rel, fields: enc(db[rel]).mapValue.fields }) : resp(404, { error: "nf" });
  if (method === "patch") {
    const body = JSON.parse(opt.payload).fields, cur = db[rel] || {};
    for (const [k, v] of Object.entries(body)) cur[k] = "booleanValue" in v ? v.booleanValue : v.stringValue;
    db[rel] = cur; return resp(200, {});
  }
  return resp(400, { error: "unexpected " + method + " " + rel });
};
// the mailer: its real code, in its own sandbox
const MAILER = "https://mailer.test/exec"; let mailerCalls = 0, mailerDown = false, loseAnswer = false;
function props(o) { const api = { getProperty: k => k in o ? o[k] : null, setProperty: (k, v) => { o[k] = v; }, all: o }; return { getScriptProperties: () => api }; }
const cached = {};
const M = { PropertiesService: props({}), LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  CacheService: { getScriptCache: () => ({ get: k => cached[k] || null, put: (k, v) => { cached[k] = v; } }) },
  Utilities: { DigestAlgorithm: { SHA_256: 1 }, computeDigest: (a, s) => createHash("sha256").update(s).digest(), base64Encode: b => b.toString("base64") },
  ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ t, setMimeType() { return this; } }) },
  MailApp: { sendEmail: m => { if (mailDown) throw new Error("Service invoked too many times"); mails.push(m); }, getRemainingDailyQuota: () => 99 } };
vm.createContext(M); vm.runInContext(fs.readFileSync(new URL("./mailer/Code.js", import.meta.url), "utf8"), M);
const mailerPost = o => JSON.parse(M.doPost({ postData: { contents: typeof o === "string" ? o : JSON.stringify(o) } }).t);
const mailerReply = p => { const a = mailerPost(p); if (loseAnswer) { loseAnswer = false; return resp(500); } return resp(200, a); };
const G = { UrlFetchApp: { fetch, fetchAll: reqs => reqs.map(r => fetch(r.url, r)) }, ScriptApp: { getOAuthToken: () => "tok" }, Utilities: { sleep: () => {}, getUuid: () => ("0000000" + (++uuid).toString(16)).slice(-8) + "-aaaa-4bbb-8ccc-0123456789ab" },
  PropertiesService: props({ mailerUrl: MAILER }),
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) }, console: { log: () => {} } };
vm.createContext(G);
vm.runInContext(src("logic.js"), G);
vm.runInContext(src("Code.js"), G);
const run = (utc, extra) => { sent.length = 0; G.runAlerts_({ nowMs: utc, ...(extra || {}) }); return sent.slice(); };
const at = (y, mo, d, h, mi) => Date.UTC(y, mo - 1, d, h, mi) - 330 * 60000;   // an IST time, as UTC ms

db["teams/A"] = { name: "Alpha", leadId: "L", members: [{ id: "L", name: "Lata Iyer" }, { id: "b", name: "Bilal Khan" }, { id: "c", name: "Chitra Nair" }] };
db["teams/A/years/2026"] = { days: { c: { "2026-11-11": "full" } } };
db["teams/H"] = { name: "Hidden", hidden: true, leadId: "L", members: [{ id: "L", name: "Lata Iyer" }] };
db["teams/B"] = { name: "Beta", leadId: "L", members: [{ id: "L", name: "Lata Iyer" }, { id: "b", name: "Bilal Khan" }] };
db["devices/pL"] = { token: "TOKEN-LEAD", subs: [{ tid: "A", mid: "L" }, { tid: "H", mid: "L" }, { tid: "B", mid: "L" }], prefs: { morning: true, week: true, leads: true }, updatedAt: "1" };
db["devices/pb"] = { token: "TOKEN-B", subs: [{ tid: "A", mid: "b" }], prefs: { morning: true, week: true, leads: true }, updatedAt: "1" };
db["devices/pGone"] = { token: "TOKEN-GONE", subs: [{ tid: "G", mid: "g" }], prefs: { morning: true }, updatedAt: "1" };
db["teams/G"] = { name: "Gamma", leadId: "g", members: [{ id: "g", name: "Gita Paul" }] };
db["teams/G/years/2026"] = { days: { g: { "2026-11-11": "full" } } };

let s = run(at(2026, 11, 10, 20, 0));
ok(s.length === 0 && db["meta/alerts"], "first run: nothing sent, starting point saved");
db["teams/A/years/2026"].days.b = { "2026-11-19": "full", "2026-11-20": "full", "2026-11-21": "full" };
s = run(at(2026, 11, 10, 20, 5));
ok(s.length === 1 && s[0].token === "TOKEN-LEAD" && s[0].title === "Bilal marked leave" && s[0].body === "Thu 19 – Sat 21 Nov (3 days) · Alpha",
   "new leave: one alert, to the lead only: " + JSON.stringify(s));
ok(run(at(2026, 11, 10, 20, 10)).length === 0, "nothing changed: nothing sent again");
db["teams/A/years/2026"].days.L = { "2026-11-25": "full" };
ok(run(at(2026, 11, 10, 20, 15)).length === 0, "the lead's own leave isn't reported to the lead");
ok(run(at(2026, 11, 11, 8, 55)).length === 0, "8:55 AM: too early for the morning alert");
s = run(at(2026, 11, 11, 9, 1));
ok(s.length === 2 && s.every(x => x.token === "TOKEN-LEAD") && s[0].title === "On leave today (1) · Alpha" && s[0].body === "Chitra"
   && s[1].title === "Everyone's in today · Beta" && s[1].body === "Nobody's on leave",
   "9:01 AM: morning alerts to the lead only, one per team they lead, 'Everyone's in' for the team with nobody out: " + JSON.stringify(s.map(x => x.token + " " + x.title)));
ok(!s.some(x => x.token === "TOKEN-B"), "a team member who isn't the lead gets no morning alert");
ok(db["devices/pGone"].dead === true, "a phone the service says is gone is marked unreachable, and the run carried on");
ok(db["devices/pL"].sentAt && db["devices/pL"].sentTok === "TOKEN-LEAD".slice(-12),
   "an alert Google accepted is noted on the phone's record (when, and to which address), so the phone can tell if it never arrived");
ok(!db["devices/pGone"].sentAt, "a refused alert isn't noted as sent");
ok(s.length && s.every(x => x.sent) && db["devices/pL"].sentAt === s.filter(x => x.token === "TOKEN-LEAD").slice(-1)[0].sent,
   "each alert carries the same send stamp that's noted on the phone's record");
ok(run(at(2026, 11, 11, 9, 6)).length === 0, "morning alert goes once a day");
ok(run(at(2026, 11, 14, 9, 1)).length === 0, "2nd Saturday: no morning alert");
db["teams/A/years/2026"].days.c["2026-11-17"] = "full";
s = run(at(2026, 11, 16, 9, 2));
const wk = s.filter(x => x.tag.startsWith("week"));
ok(wk.length === 2 && wk.every(x => x.token === "TOKEN-LEAD") && wk[0].title.startsWith("On leave this week (16–21 Nov)") && /Thu 19 – Sat 21: Bilal/.test(wk[0].body)
   && wk[1].title === "Everyone's in this week (16–21 Nov) · Beta" && wk[1].body === "Nobody's on leave",
   "Monday: week-ahead alert per team, 'Everyone's in' for the team with nobody out all week: " + JSON.stringify(wk.map(x => x.title + " | " + x.body)));
ok(s.filter(x => x.tag.startsWith("day")).length === 0, "Monday: no separate morning alert");
ok(wk[0].title.endsWith("· Alpha"), "a lead of two teams sees which team the week alert is about");
ok(!s.some(x => /Hidden/.test(x.title + x.body)), "hidden team: no alerts");
db["devices/pb"].testAt = "2026-11-16T04:25:00Z";   // asked 5 minutes before the run
s = run(at(2026, 11, 16, 10, 0));
ok(s.length === 1 && s[0].token === "TOKEN-B" && s[0].title === "Alerts are working", "test alert sent when asked");
ok(run(at(2026, 11, 16, 10, 5)).length === 0, "test alert sent only once");
db["devices/pL"].testAt = "2026-11-15T04:00:00Z";   // a day-old request
ok(run(at(2026, 11, 16, 10, 7)).length === 0, "a test request older than an hour is ignored");
deviceLists = 0; run(at(2026, 11, 16, 10, 8));
ok(deviceLists === 0, "quiet run: phone records aren't read (saves the free plan's daily reads)");
fcmFailOnce = true; delete db["teams/A/years/2026"].days.b["2026-11-21"];
s = run(at(2026, 11, 16, 10, 10));
ok(s.length === 1 && s[0].title === "Bilal cancelled leave" && s[0].body === "Sat 21 Nov · Alpha", "busy service: retried, the cancellation still arrives");
db["teams/A"].members = db["teams/A"].members.filter(x => x.id !== "b");
db["teams/A/years/2026"].days.b["2026-11-30"] = "full";
ok(run(at(2026, 11, 16, 10, 15)).length === 0, "someone removed from the team: no alerts about or to them");
db["teams/N"] = { name: "No lead", members: [{ id: "x", name: "Xavier Roy" }, { id: "y", name: "Yamini Das" }] };
db["devices/px"] = { token: "TOKEN-X", subs: [{ tid: "N", mid: "x" }], prefs: {}, updatedAt: "1" };
run(at(2026, 11, 16, 10, 20));
db["teams/N/years/2026"] = { days: { y: { "2026-11-27": "full" } } };
ok(run(at(2026, 11, 16, 10, 25)).length === 0, "a team with no lead sends no change alerts to anyone");
// leads only: a team with no lead, a lead who handed over, a member of two teams who leads neither
db["teams/N/years/2026"].days.x = { "2026-11-18": "full" };
db["devices/pY"] = { token: "TOKEN-Y", subs: [{ tid: "N", mid: "y" }], prefs: {}, updatedAt: "1" };
s = run(at(2026, 11, 18, 9, 1));
ok(!s.some(x => x.token === "TOKEN-X" || x.token === "TOKEN-Y"), "a team with no lead: no morning alert to anyone in it");
db["teams/A"].leadId = "c";   // Lata hands Alpha over to Chitra
db["teams/A/years/2026"].days.c["2026-11-19"] = "full";
db["devices/pb2"] = { token: "TOKEN-B2", subs: [{ tid: "A", mid: "b" }, { tid: "B", mid: "b" }], prefs: {}, updatedAt: "2" };
s = run(at(2026, 11, 19, 9, 1));
ok(!s.some(x => x.token === "TOKEN-LEAD" && /Alpha/.test(x.title + x.body)), "a lead who handed over gets nothing more about that team");
ok(!s.some(x => x.token === "TOKEN-B2"), "a member of two teams who leads neither gets nothing");
// a phone that renewed its address while the send was failing isn't marked unreachable
db["teams/R"] = { name: "Rho", leadId: "r", members: [{ id: "r", name: "Rhea Sen" }] };
db["teams/R/years/2026"] = { days: { r: { "2026-11-20": "full" } } };
db["devices/pR"] = { token: "TOKEN-OLD-R", subs: [{ tid: "R", mid: "r" }], prefs: {}, updatedAt: "1" };
dead.add("TOKEN-OLD-R");
const realFetch = G.UrlFetchApp.fetch;
G.UrlFetchApp.fetch = (url, opt) => {   // the phone renews just as the send to its old address fails
  if (url.startsWith("https://fcm.googleapis.com/") && /TOKEN-OLD-R/.test((opt || {}).payload || "")) db["devices/pR"].token = "TOKEN-NEW-R";
  return realFetch(url, opt);
};
s = run(at(2026, 11, 20, 9, 1));
ok(db["devices/pR"].dead !== true, "a phone that renewed its address in the meantime isn't marked unreachable");
ok(s.some(x => x.token === "TOKEN-NEW-R" && /On leave today/.test(x.title)), "…and the morning alert is resent to its new address");
G.UrlFetchApp.fetch = realFetch;
sent.length = 0; G.runAlerts_({ nowMs: at(2026, 11, 17, 9, 5), dry: true });
ok(sent.length === 0, "dry run sends nothing");

// ── Part 3: email ──
ok(L.cleanEmail("  Asha.Rao@Gmail.com ") === "asha.rao@gmail.com", "email: trimmed and lower case");
ok(["", "asha", "asha@gmail", "a b@c.com", "a@b.com,c@d.com", "a@b.com\nbcc:x@y.com", "<a@b.com>", "a@b.c", null].every(x => L.cleanEmail(x) === ""), "email: incomplete or multiple addresses are refused");
{
  for (const k of Object.keys(db)) delete db[k];
  { const key = () => G.PropertiesService.getScriptProperties().getProperty("mailerKey");
    ok(!mailerPost({ key: "x".repeat(64), id: "1", to: "a@x.com", subject: "s" }).ok && !M.PropertiesService.getScriptProperties().getProperty("key") && !mails.length, "mailer: an email can't be sent before it's paired");
    G.mailerCheck(); ok(key().length === 64 && M.PropertiesService.getScriptProperties().getProperty("key") && !JSON.stringify(M.PropertiesService.getScriptProperties().all).includes(key()), "mailer: pairs with the sender, keeping only a fingerprint of the key");
    const was = JSON.stringify(M.PropertiesService.getScriptProperties().all);
    ok([{ key: "x".repeat(64), hello: true }, { key: "x".repeat(64), id: "1", to: "a@x.com", subject: "s" }, { id: "1", to: "a@x.com", subject: "s" }, "nonsense"].every(b => !mailerPost(b).ok) && !mails.length && JSON.stringify(M.PropertiesService.getScriptProperties().all) === was, "mailer: anyone else is refused, and can't pair over it"); }
  const mrun = (utc, extra) => { mails.length = 0; sent.length = 0; G.runAlerts_({ nowMs: utc, ...(extra || {}) }); return mails.slice(); };
  const st = () => JSON.parse(db["meta/alerts"].state);
  db["teams/A"] = { name: "Alpha <b>", leadId: "L", members: [{ id: "L", name: "Lata Iyer" }, { id: "b", name: "Bilal Khan" }, { id: "c", name: "Chitra <i>Nair" }] };
  db["teams/B"] = { name: "Beta", leadId: "L2", members: [{ id: "L2", name: "Lata Iyer" }, { id: "b", name: "Bilal Khan" }] };
  db["teams/C"] = { name: "Gamma", leadId: "Z", members: [{ id: "Z", name: "Zed" }, { id: "b", name: "Bilal Khan" }] };
  db["teams/A/years/2027"] = { days: { b: { "2027-01-05": "full" }, c: { "2027-01-05": "full" } } };
  ok(mrun(at(2027, 1, 4, 20, 0)).length === 0 && !db["mailstatus/L"], "email: nobody asked, nothing sent");
  const ask = (id, o) => { db["mail/" + id] = Object.assign(db["mail/" + id] || {}, o); };
  ask("L", { to: "Lata@x.com", on: true, rev: "r1" }); ask("L2", { to: "lata@x.com", on: true, rev: "r1" });
  ask("b", { to: "bilal@x.com", on: true, rev: "r9" });
  db["meta/alerts"].state = JSON.stringify(Object.assign(st(), { mail: { L: { wait: { to: "lata@x.com", rev: "r1", code: "a".repeat(32) }, asked: { day: "2027-01-04", n: 3 } } } }));   // asked before v46, never confirmed
  let m = mrun(at(2027, 1, 4, 20, 5));
  ok(m.length === 1 && m[0].to === "lata@x.com" && /email alerts are on/.test(m[0].subject), "email: starts at once with one first email, though she leads two teams; a non-lead's request is ignored");
  ok(!/Alpha|Bilal|Chitra/.test(JSON.stringify(m)), "email: the first email names no team and no one on leave");
  ok(!/wait/.test(JSON.stringify(st().mail)), "email: nothing is left of the old confirmation step");
  ok(["L", "L2"].every(i => db["mailstatus/" + i].state === "on" && db["mailstatus/" + i].rev === "r1" && !JSON.stringify(db["mailstatus/" + i]).includes("x.com")) && !db["mailstatus/b"], "email: the app is told 'on', never the address");
  ok(mrun(at(2027, 1, 4, 20, 10)).length === 0, "email: the first email goes once");
  m = mrun(at(2027, 1, 5, 9, 2)); ok(m.length === 1 && m[0].to === "lata@x.com" && /Bilal/.test(m[0].body), "email: and the next 9 AM email follows");
  db["teams/A/years/2027"].days = { b: { "2027-01-06": "full" }, c: { "2027-01-06": "full" } };
  m = mrun(at(2027, 1, 5, 20, 0));
  ok(m.length === 1 && m[0].subject === "2 leave updates · Alpha <b>" && /Bilal changed leave/.test(m[0].body), "email: several changes in one run come as one email: " + (m[0] && m[0].subject));
  ok(!/<b>|<i>/.test(m[0].htmlBody) && m[0].htmlBody.includes("Alpha &lt;b&gt;"), "email: names are shown as text, never as page code");
  m = mrun(at(2027, 1, 6, 9, 2));
  ok(m.length === 1 && m[0].to === "lata@x.com" && m[0].subject === "Who's on leave today · Wed 6 Jan" && /On leave today \(2\)\nBilal, Chitra/.test(m[0].body) && /Beta\nEveryone's in today\nNobody's on leave/.test(m[0].body),
    "email: 9 AM, one email for both teams: " + JSON.stringify(m.map(x => [x.to, x.subject])));
  ok(!/Gamma/.test(m[0].body), "email: a team she doesn't lead isn't in it");
  ok(mrun(at(2027, 1, 6, 9, 7)).length === 0, "email: the 9 AM email goes once a day");
  // Google's mail service down at 9: kept and sent on the next run, once
  mailDown = true; ok(mrun(at(2027, 1, 7, 9, 2)).length === 0 && st().queue.length === 1, "email: mail service down at 9 AM, the email is kept");
  mailDown = false; mailerDown = true; ok(mrun(at(2027, 1, 7, 9, 4)).length === 0 && st().queue.length === 1, "email: mailer can't be reached, the email is kept"); mailerDown = false; m = mrun(at(2027, 1, 7, 9, 7));
  ok(m.length === 1 && /Thu 7 Jan/.test(m[0].subject) && st().queue.length === 0, "email: …and sent 5 minutes later");
  ok(mrun(at(2027, 1, 7, 9, 12)).length === 0, "email: …only once");
  mailDown = true; mrun(at(2027, 1, 8, 9, 2)); mailDown = false;
  ok(mrun(at(2027, 1, 8, 21, 30)).length === 0 && st().queue.length === 0, "email: a morning email is never sent 12 hours late");
  m = mrun(at(2027, 1, 9, 9, 2)); ok(m.length === 0, "email: 2nd Saturday, none");
  m = mrun(at(2027, 1, 11, 9, 2)); ok(m.length === 1 && m[0].subject === "Everyone's in this week (11–16 Jan)", "email: Monday brings the week ahead: " + (m[0] && m[0].subject));
  // brief database errors
  breakOn = (me, u) => me === "get" && /\/mail\//.test(u); m = mrun(at(2027, 1, 12, 9, 2)); breakOn = null;
  ok(m.length === 1 && m[0].to === "lata@x.com", "email: requests unreadable at 9 AM, the confirmed address still gets its email");
  { const save = G.saveState_; let n = 0; mailDown = true; G.saveState_ = (s, d) => { if (++n === 2) throw new Error("save failed"); return save(s, d); };
    ask("L", { testAt: new Date(at(2027, 1, 12, 9, 50)).toISOString() }); mrun(at(2027, 1, 12, 9, 52)); G.saveState_ = save; mailDown = false;
    m = mrun(at(2027, 1, 12, 9, 57)); ok(n >= 3 && m.length === 1 && /working/.test(m[0].subject), "email: a failed send and a failed save together lose nothing"); }
  db["teams/E"] = { name: "Eps", leadId: "L4", members: [{ id: "L4", name: "Omar" }] }; ask("L4", { to: "omar@x.com", on: true, rev: "o1" });
  breakOn = (me, u) => me === "patch" && /mailstatus/.test(u); m = mrun(at(2027, 1, 12, 10, 2)); breakOn = null;
  ok(m.length === 1 && m[0].to === "omar@x.com" && !db["mailstatus/L4"], "email: status can't be saved, the first email still goes"); mrun(at(2027, 1, 12, 10, 7));
  ok(db["mailstatus/L4"].state === "on" && mails.length === 0, "email: …and the status is saved on the next run"); delete db["teams/E"];
  // choices, new address, test, stop
  ask("L", { prefs: { morning: false } }); m = mrun(at(2027, 1, 13, 9, 2));
  ok(m.length === 1 && m[0].subject === "Everyone's in today · Beta" && !/Alpha/.test(m[0].body), "email: a switched-off choice is respected: " + (m[0] && m[0].subject));
  ask("L", { prefs: {}, to: "new@x.com", rev: "r2" }); ask("L2", { to: "new@x.com", rev: "r2" }); m = mrun(at(2027, 1, 13, 20, 0));
  ok(m.length === 1 && m[0].to === "new@x.com" && /alerts are on/.test(m[0].subject) && db["mailstatus/L"].state === "on", "email: a changed address starts at once");
  m = mrun(at(2027, 1, 14, 9, 2)); ok(m.length === 1 && m[0].to === "new@x.com", "email: …and the old one gets nothing more"); mrun(at(2027, 1, 15, 9, 2));
  const now = at(2027, 1, 15, 12, 0); ["L", "L2"].forEach(i => ask(i, { testAt: new Date(now - 60000).toISOString() }));
  ok(mrun(now).length === 1 && /working/.test(mails[0].subject) && mrun(now + 300000).length === 0, "email: one test email per request");
  { const t = now + 1200000, s = st(); s.queue = [1, 2, 3].map(n => ({ to: "p" + n + "@x.com", s: "S", t: "T", h: "H", at: t, n: 0 })); db["meta/alerts"].state = JSON.stringify(s);
    mailerDown = true; mailerCalls = 0; db["devices/tst"] = { token: "TT", testAt: new Date(t - 60000).toISOString() }; mrun(t);
    ok(mailerCalls === 1 && st().queue.length === 3 && sent.some(x => /Alerts are working/.test(x.title)), "email: mailer down: one try, all kept, and the phone test alert still goes"); mailerDown = false; delete db["devices/tst"];
    ok(mrun(t + 300000).length === 3 && st().queue.length === 0, "email: queued without an id, still sent"); }
  { const t = now + 2400000, s = st(); s.queue = ["bad", "ok1", "ok2"].map(n => ({ to: n + "@x.com", s: "S", t: "T", h: "H", at: t, n: 0 })); db["meta/alerts"].state = JSON.stringify(s);
    const real = G.mailer_; G.mailer_ = b => { if (/^bad/.test(b.to)) { const e = new Error("no answer"); e.down = true; throw e; } return real(b); };
    const a1 = mrun(t).length, a2 = mrun(t + 300000).length; G.mailer_ = real;
    ok(a1 === 0 && a2 === 2 && st().queue.length === 1 && st().queue[0].to === "bad@x.com", "email: one stuck email goes to the back and never holds up the rest");
    mrun(t + 600000); }
  { const t = now + 600000; ask("L", { testAt: new Date(t - 60000).toISOString() }); loseAnswer = true; const n1 = mrun(t).length, q1 = st().queue.length, n2 = mrun(t + 300000).length;
    ok(n1 === 1 && q1 === 1 && n2 === 0 && st().queue.length === 0, "email: the mailer's answer is lost: tried again, but sent only once"); }
  db["teams/D"] = { name: "Delta", leadId: "L3", members: [{ id: "L3", name: "Lata Iyer" }] }; ask("L3", { to: "new@x.com", on: true, rev: "r2" });
  ok(mrun(at(2027, 1, 15, 13, 0)).length === 0 && db["mailstatus/L3"].state === "on", "email: a new team joins without another first email");
  { db["teams/E"] = { name: "Echo", leadId: "L4", members: [{ id: "L4", name: "Esha" }] }; ask("L4", { to: "esha@x.com", on: true, rev: "r4-set" });
    const a = mrun(at(2027, 1, 15, 13, 5)), b = mrun(at(2027, 1, 15, 13, 10));
    ok(a.length === 1 && a[0].to === "esha@x.com" && /The Team Leaves admin set this up for you/.test(a[0].body) && b.length === 0 && db["mailstatus/L4"].rev === "r4-set", "email: set up by the admin: one first email that says so");
    delete db["teams/E"]; delete db["mail/L4"]; }
  ["L", "L2", "L3"].forEach(i => ask(i, { on: false, rev: "r3" }));
  ok(mrun(at(2027, 1, 16, 9, 2)).length === 0 && db["mailstatus/L"].state === "off" && !/new@x|lata@x/.test(db["meta/alerts"].state), "email: stopped means stopped, and the address is forgotten");
  for (let i = 0; i < 6; i++) { ask("L", { to: "who" + i + "@x.com", on: true, rev: "q" + i }); mrun(at(2027, 1, 16, 12, i * 5)); if (i === 2) m = st().mail.L.asked.n; }
  ok(m === 3 && mails.length === 0, "email: at most 3 new addresses a day for one person"); ok(db["mailstatus/L"].state === "later" && st().mail.L.to === "who2@x.com", "email: …the app is told the next starts tomorrow, and the last one keeps going");
  const before = db["meta/alerts"].state; mrun(at(2027, 1, 18, 9, 2), { dry: true }); ok(mails.length === 0 && db["meta/alerts"].state === before, "email: a dry run sends and saves nothing");
  // email trouble never stops the phone alerts
  db["devices/p"] = { token: "TP", subs: [{ tid: "C", mid: "Z" }] }; const keep = G.readMail_; G.readMail_ = () => { throw new Error("boom"); };
  mrun(at(2027, 1, 18, 9, 2)); ok(sent.length === 1 && sent[0].token === "TP", "email: a fault in email never stops the phone alerts"); G.readMail_ = keep;
}

console.log(fails ? `\n${fails} FAILED` : "\nAll passed");
process.exit(fails ? 1 : 0);
