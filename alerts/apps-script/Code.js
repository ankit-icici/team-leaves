/* Team Leaves alerts — the sender. Runs in Google Apps Script, in the Google
   account that owns the Firebase project, on a timer every 5 minutes. (GitHub's
   scheduler was tried first and ran only a few percent of its runs.)

   Each run:
     1. New and cancelled leaves → the team's lead (not about their own changes).
     2. From 9:00 AM IST, once a day, on working days (Mon–Fri and the 1st, 3rd
        and 5th Saturdays): "On leave today" to the team's lead; on Mondays,
        "On leave this week" instead, if the lead wants that. When nobody is
        out it says "Everyone's in" (Ankit, November 18, 2026).
   Alerts are for team leads only (Ankit, November 10, 2026): every alert goes
   only to the lead of the team it's about.
     3. Test alerts asked for from the app's Alerts screen.

   Signs in as the script's owner (ScriptApp.getOAuthToken), so there is no key.
   Setup: run setup() once from the editor. Logs: the editor's Executions page
   (private to the owner). Rules for what to send live in logic.js.            */

var PROJECT = "team-leaves-270f6";
var BASE = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents";
var FCM_URL = "https://fcm.googleapis.com/v1/projects/" + PROJECT + "/messages:send";
var APP_URL = "https://ankit-icici.github.io/team-leaves/";
var MORNING_FROM = 9 * 60;      // minutes after midnight IST: first run after 9:00
var MORNING_UNTIL = 12 * 60;    // never later than noon, if every run before was missed

/* ── Timer ───────────────────────────────────────────────────────────── */

/* Run once from the editor: replaces any timers with one every 5 minutes, then
   does a dry run so the log shows what would be sent. */
function setup() {
  dryRun();      // first, so the log shows what would be sent before anything can be
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("tick").timeBased().everyMinutes(5).create();
  console.log("Timer set: every 5 minutes.");
}
function tick() { runAlerts_({}); }
function dryRun() { runAlerts_({ dry: true, forceMorning: true }); }

/* ── Firestore and FCM over REST ─────────────────────────────────────── */

function call_(url, method, body) {
  var opt = { method: method || "get", muteHttpExceptions: true,
    headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "x-goog-user-project": PROJECT } };
  if (body !== undefined) { opt.contentType = "application/json"; opt.payload = JSON.stringify(body); }
  var r = UrlFetchApp.fetch(url, opt), text = r.getContentText() || "";
  var json = {}; try { json = text ? JSON.parse(text) : {}; } catch (e) {}
  return { code: r.getResponseCode(), json: json, text: text };
}
function ok_(r, what) { if (r.code >= 300) throw new Error(what + ": HTTP " + r.code + " " + r.text.slice(0, 300)); return r.json; }

function val_(v) {
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return +v.integerValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(val_);
  if ("mapValue" in v) { var o = {}, f = v.mapValue.fields || {}; Object.keys(f).forEach(function (k) { o[k] = val_(f[k]); }); return o; }
  var k = Object.keys(v)[0]; return k ? v[k] : null;
}
function fields_(doc) { var o = {}, f = (doc && doc.fields) || {}; Object.keys(f).forEach(function (k) { o[k] = val_(f[k]); }); return o; }

function listDocs_(path) {
  var out = [], page = null;
  do {
    var j = ok_(call_(BASE + "/" + path + "?pageSize=300" + (page ? "&pageToken=" + encodeURIComponent(page) : "")), "list " + path);
    (j.documents || []).forEach(function (d) { out.push([d.name.split("/").pop(), fields_(d)]); });
    page = j.nextPageToken;
  } while (page);
  return out;
}
function getDoc_(path) {
  var r = call_(BASE + "/" + path);
  if (r.code === 404) return null;
  return fields_(ok_(r, "get " + path));
}
/* Write simple string/bool fields, leaving the rest of the document alone. */
function patchDoc_(path, f) {
  var q = Object.keys(f).map(function (k) { return "updateMask.fieldPaths=" + encodeURIComponent(k); }).join("&");
  var enc = {}; Object.keys(f).forEach(function (k) {
    enc[k] = typeof f[k] === "boolean" ? { booleanValue: f[k] } : { stringValue: String(f[k]) }; });
  ok_(call_(BASE + "/" + path + "?" + q, "patch", { fields: enc }), "save " + path);
}

/* Several documents at once (one round trip): {path: fields or null}. */
function getDocs_(paths) {
  var tok = ScriptApp.getOAuthToken(), out = {};
  var res = UrlFetchApp.fetchAll(paths.map(function (p) {
    return { url: BASE + "/" + p, method: "get", muteHttpExceptions: true,
             headers: { Authorization: "Bearer " + tok, "x-goog-user-project": PROJECT } };
  }));
  res.forEach(function (r, i) {
    var code = r.getResponseCode();
    if (code === 404) { out[paths[i]] = null; return; }
    if (code >= 300) throw new Error("get " + paths[i] + ": HTTP " + code + " " + r.getContentText().slice(0, 300));
    out[paths[i]] = fields_(JSON.parse(r.getContentText() || "{}"));
  });
  return out;
}

/* Phones that asked for a test alert since `since` (ISO time). Reads only those. */
function testRequests_(since) {
  var j = ok_(call_(BASE + ":runQuery", "post", { structuredQuery: {
    from: [{ collectionId: "devices" }],
    where: { fieldFilter: { field: { fieldPath: "testAt" }, op: "GREATER_THAN", value: { stringValue: since } } } } }),
    "test requests");
  return (Array.isArray(j) ? j : []).filter(function (x) { return x.document; })
    .map(function (x) { return [x.document.name.split("/").pop(), fields_(x.document)]; });
}

function loadState_() {
  var d = getDoc_("meta/alerts") || {};
  try { return JSON.parse(d.state || "{}"); } catch (e) { return {}; }
}
function saveState_(state, dry) { if (!dry) patchDoc_("meta/alerts", { state: JSON.stringify(state) }); }

/* One failed send never stops the run (that would make the next run repeat
   everything): retry once on a busy server, mark unreachable phones, log the rest. */
function send_(dev, title, body, tag, url, log, dry, retried) {
  log.push("  -> phone " + dev[0].slice(0, 8) + ": " + title + " | " + body.replace(/\n/g, " / "));
  if (dry) return;
  var sentAt = new Date().toISOString();   // travels with the alert, and is noted on the record
  var msg = { message: { token: dev[1].token, webpush: {
    headers: { Urgency: "high", TTL: "43200" },
    data: { title: title, body: body, tag: tag, url: url, sent: sentAt } } } };
  for (var attempt = 1; attempt <= 2; attempt++) {
    try {
      var r = call_(FCM_URL, "post", msg);
      if (r.code < 300) {
        // Google accepted it: the phone checks this against what actually arrived
        try { patchDoc_("devices/" + dev[0], { sentAt: sentAt, sentTok: String(dev[1].token).slice(-12) }); }
        catch (e3) { log.push("     (couldn't note the send: " + e3 + ")"); }
        return;
      }
      if (r.code === 404 || /UNREGISTERED/.test(r.text) || (/INVALID_ARGUMENT/.test(r.text) && /token/i.test(r.text))) {
        log.push("     phone no longer reachable (HTTP " + r.code + " " + r.text.replace(/\s+/g, " ").slice(0, 160) + ")");
        try {
          var cur = getDoc_("devices/" + dev[0]);
          if (!cur) { log.push("     the phone's record is gone; nothing to mark"); return; }
          if (cur.token && cur.token !== dev[1].token && !retried && !cur.off) {
            // the phone renewed its address meanwhile: send this alert there instead
            log.push("     the phone has a new address; sending there");
            send_([dev[0], cur], title, body, tag, url, log, dry, true);
            return;
          }
          if (cur.token === dev[1].token) {
            patchDoc_("devices/" + dev[0], { dead: true, deadAt: new Date().toISOString() });
            log.push("     marked unreachable until the phone renews its address");
          }
        } catch (e2) { log.push("     couldn't mark it: " + e2); }
        return;
      }
      if (attempt === 1 && (r.code === 429 || r.code >= 500)) { Utilities.sleep(3000); continue; }
      log.push("     failed: HTTP " + r.code + " " + r.text.slice(0, 200));
      return;
    } catch (e) {
      if (attempt === 1) { Utilities.sleep(3000); continue; }
      log.push("     failed: " + e);
      return;
    }
  }
}

/* ── Email ──────────────────────────────────────────────────────────────
   mail/{memberId}        what a lead asked for: {to, on, rev, prefs, code, testAt}. Phones
                          can write it but never read it, so no address can be seen.
   mailstatus/{memberId}  what the app may show: {state: waiting|on|off, rev}. No address.
   state.mail[memberId]   the sender's own record (private). Leave details go only to
                          an address its owner has confirmed from the emailed link.
   state.queue            emails waiting to go. Saved before sending, so a failure is
                          retried on the next run instead of being lost. */
var MAIL_ASKS_A_DAY = 3, MAIL_KEEP_MS = 12 * 3600000, MAIL_RUN_MS = 90000;

/* Emails go out through a second small script (../mailer) in the Gmail account they
   come from, so this one never needs permission to send email. Its web address is the
   script property "mailerUrl"; the key is made here and never leaves the two scripts. */
function mailer_(body) {
  var p = PropertiesService.getScriptProperties(), url = p.getProperty("mailerUrl"), key = p.getProperty("mailerKey");
  if (!url) throw new Error("the mailer isn't set up");
  if (!key) { key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ""); p.setProperty("mailerKey", key); }
  body.key = key;
  var r, j = {};
  try { r = UrlFetchApp.fetch(url, { method: "post", contentType: "application/json", payload: JSON.stringify(body), muteHttpExceptions: true }); }
  catch (e) { throw down_("the mailer can't be reached"); }
  try { j = JSON.parse(r.getContentText()); } catch (e) { throw down_("the mailer gave no answer: HTTP " + r.getResponseCode()); }
  if (!j.ok) throw new Error("the mailer said: " + (j.error || "HTTP " + r.getResponseCode()));
  return j;
}
function down_(why) { var e = new Error(why); e.down = true; return e; }   // trouble with the mailer itself, not with one email
/* Run from the editor: pairs with the mailer the first time. Sends nothing. */
function mailerCheck() { console.log("Mailer ready. Emails left today: " + mailer_({ hello: true }).left); }

function maskMail_(a) { return String(a).replace(/^(.)[^@]*/, "$1***"); }
function queueMail_(state, to, m, nowMs) { state.queue.push({ id: Utilities.getUuid(), to: to, s: m.subject, t: m.text, h: m.html, at: nowMs, n: 0 }); }

/* The addresses already confirmed, from the sender's own record: used when the
   requests can't be read, so one brief error never costs the day's emails. */
function mailKnown_(teams, state) {
  var out = {};
  teams.forEach(function (t) {
    var s = t.lead && t.ids[t.lead] && state.mail[t.lead];
    if (s && s.to) out[t.lead] = { to: s.to, prefs: s.prefs || {} };
  });
  return out;
}

/* Who gets email now: {memberId: {to, prefs}}. Also handles new addresses,
   confirmations, "stop" and test requests. */
function readMail_(teams, state, log, dry, nowMs, day) {
  var mids = [], out = {}, asks = {}, tests = {};
  teams.forEach(function (t) { if (t.lead && t.ids[t.lead] && mids.indexOf(t.lead) < 0) mids.push(t.lead); });
  if (!mids.length) return out;
  var docs = getDocs_(mids.map(function (m) { return "mail/" + m; }));
  mids.forEach(function (mid) {
    var d = docs["mail/" + mid], s = state.mail[mid] || {}, st;
    if (!d) return;
    if (d.on === false) { s = { asked: s.asked, stat: s.stat }; st = "off"; }
    else {
      var to = cleanEmail(d.to);
      if (!to) return;
      if (s.wait && d.code && d.code === s.wait.code) { s.to = s.wait.to; delete s.wait; log.push("Email confirmed: " + maskMail_(s.to)); }
      if (s.to === to) delete s.wait;
      else if (mids.some(function (o) { return o !== mid && (state.mail[o] || {}).to === to; })) { s.to = to; delete s.wait; }   // confirmed for another team they lead
      else if (!s.wait || s.wait.to !== to || s.wait.rev !== d.rev) {
        var a = s.asked && s.asked.day === day ? s.asked : { day: day, n: 0 };
        if (a.n < MAIL_ASKS_A_DAY) {
          var g = asks[to] = asks[to] || { mids: [], code: s.wait && s.wait.to === to ? s.wait.code : Utilities.getUuid().replace(/-/g, "") };
          g.mids.push(mid); a.n++; s.asked = a; s.wait = { to: to, rev: d.rev, code: g.code };
        } else log.push("Email: too many confirmation requests today for one person; not sent");
      }
      s.prefs = d.prefs || {};
      st = s.to === to ? "on" : s.wait && s.wait.to === to && s.wait.rev === d.rev ? "waiting" : "later";
      // while a new address waits to be confirmed, the old one keeps getting alerts
      if (s.to) out[mid] = { to: s.to, prefs: d.prefs || {} };
      if (st === "on" && d.testAt && d.testAt !== s.test && nowMs - Date.parse(d.testAt) < 3600000) {
        s.test = d.testAt;
        if (!tests[to]) { tests[to] = true; queueMail_(state, to, testMail(APP_URL), nowMs); }
      }
    }
    var mark = st + "|" + (d.rev || "");
    state.mail[mid] = s;
    if (s.stat !== mark && !dry) {
      try { patchDoc_("mailstatus/" + mid, { state: st, rev: d.rev || "" }); s.stat = mark; }
      catch (e) { log.push("Email status not saved, will retry: " + e); }
    }
  });
  Object.keys(asks).forEach(function (to) {
    queueMail_(state, to, confirmMail(APP_URL + "?mail=" + asks[to].mids.join("~") + "." + asks[to].code), nowMs);
  });
  return out;
}

function flushMail_(state, log, dry, nowMs) {
  state.queue = state.queue.filter(function (q) {
    if (nowMs - q.at < MAIL_KEEP_MS) return true;
    log.push("Email given up after 12 hours: " + maskMail_(q.to) + " | " + q.s); return false;
  });
  if (!state.queue.length) return;
  if (dry) { state.queue.forEach(function (q) { log.push("  -> email " + maskMail_(q.to) + ": " + q.s); }); return; }
  saveState_(state, dry);          // on record first: whatever isn't sent now is retried
  var left = [], all = state.queue.slice(), began = Date.now();
  try {
  while (all.length) {
    if (Date.now() - began > MAIL_RUN_MS) { log.push("  " + all.length + " more emails go on the next run"); break; }
    var q = all.shift(), down = false;
    try {
      mailer_({ id: q.id || (q.id = Utilities.getUuid()), to: q.to, subject: q.s, text: q.t, html: q.h });
      log.push("  -> email " + maskMail_(q.to) + ": " + q.s);
    } catch (e) { q.n++; left.push(q); down = !!e.down; log.push("  email to " + maskMail_(q.to) + " failed (try " + q.n + "), will retry: " + String(e).split(q.to).join(maskMail_(q.to))); }
    state.queue = left.concat(all);
    saveState_(state, dry);        // never the same email twice
    if (down) break;               // the others would fail too: all of them next run
  }
  } finally { state.queue = left.concat(all); }
}

/* ── One run ─────────────────────────────────────────────────────────── */

function runAlerts_(opts) {
  var dry = !!opts.dry;
  var lock = LockService.getScriptLock(), log = null;
  if (!lock.tryLock(2000)) { console.log("Previous run still going; skipped."); return; }
  try {
    var now = istNow(opts.nowMs || Date.now()), today = now.day, tk = dKey(today), year = today.getUTCFullYear();
    log = ["Run at " + now.stamp + " IST" + (dry ? " (dry run: nothing is sent or saved)" : "")];
    var state = loadState_();
    state.teams = state.teams || {}; state.tests = state.tests || {};
    state.mail = state.mail || {}; state.queue = state.queue || [];
    var nowMs = opts.nowMs || Date.now();

    // Teams and their leave, every year document fetched in one go
    var teamDocs = listDocs_("teams").filter(function (x) {
      if (x[1].hidden) { delete state.teams[x[0]]; return false; }   // shown again later: starts afresh
      return true;
    });
    var yearPaths = [];
    teamDocs.forEach(function (x) { yearPaths.push("teams/" + x[0] + "/years/" + year, "teams/" + x[0] + "/years/" + (year + 1)); });
    var years = yearPaths.length ? getDocs_(yearPaths) : {};
    var teams = teamDocs.map(function (x) {
      var tid = x[0], t = x[1], days = {};
      var roster = (t.members || []).filter(function (m) { return m && m.id; });
      [year, year + 1].forEach(function (y) {
        var dd = ((years["teams/" + tid + "/years/" + y] || {}).days) || {};
        Object.keys(dd).forEach(function (mid) {
          days[mid] = days[mid] || {};
          Object.keys(dd[mid] || {}).forEach(function (k) { if (k.length === 10) days[mid][k] = true; });
        });
      });
      var ids = {}; roster.forEach(function (m) { ids[m.id] = true; });
      return { id: tid, name: t.name || "Team", lead: t.leadId, roster: roster, ids: ids, days: days };
    });

    // Email: who gets it. Its trouble never stops the phone alerts.
    var mail = {}, mailNews = {};
    try { mail = readMail_(teams, state, log, dry, nowMs, tk); } catch (e) { mail = mailKnown_(teams, state); log.push("Email requests not read, using the confirmed addresses: " + e); }
    var toMail = function (box, t, pref, item) {
      var m = t.lead && t.ids[t.lead] && mail[t.lead];
      if (m && m.prefs[pref] !== false) (box[m.to] = box[m.to] || []).push(item);
    };

    // What changed since the last run (lead alerts), and is the morning alert due?
    var changes = teams.map(function (t) {
      return t.lead ? diffTeam(state.teams[t.id], t.days, t.roster.map(function (m) { return m.id; }), tk) : {};
    });
    var anyChange = changes.some(function (c) { return Object.keys(c).length; });
    var due = (state.lastMorning !== tk && isWorkingDay(today) && now.minutes >= MORNING_FROM && now.minutes < MORNING_UNTIL) || !!opts.forceMorning;

    // Phone records are read only when there is something to send: every record
    // read counts against the free plan's daily reads.
    var devices = (anyChange || due) ? liveDevices(listDocs_("devices")) : [];
    log.push(teams.length + " teams" + (devices.length ? ", " + devices.length + " phones" : ""));
    // how many of the teams on this run the phone's person leads (for the week title)
    var ledCount = function (d) {
      return teams.filter(function (tt) { return tt.lead && tt.ids[tt.lead] && (d.subs || []).some(function (x) { return x && x.tid === tt.id && x.mid === tt.lead; }); }).length;
    };

    // 1. New and cancelled leaves -> the lead (a team with no lead gets none)
    var runId = now.stamp.replace(/\D/g, ""), told = {};
    teams.forEach(function (t, i) {
      var names = shortNames(t.roster), url = APP_URL + "?t=" + t.id;
      Object.keys(changes[i]).forEach(function (mid) {
        if (mid === t.lead) return;
        var c = changes[i][mid], msg = changeAlert(names[mid], t.name, c.added, c.removed, year);
        log.push(t.name + ": " + msg[0] + " - " + msg[1]);
        toMail(mailNews, t, "leads", { team: t.name, tid: t.id, msg: msg });
        subscribers(devices, t.id, t.ids, t.lead).forEach(function (dev) {
          var key = dev[0] + "|" + msg[0] + "|" + c.added.join() + "|" + c.removed.join();
          if (!wants(dev[1], "leads") || told[key]) return;   // one alert per phone per change
          told[key] = true;
          send_(dev, msg[0], msg[1], "chg-" + t.id + "-" + mid + "-" + runId, url, log, dry);
        });
      });
      var saved = {};
      Object.keys(t.days).forEach(function (mid) {
        var up = Object.keys(t.days[mid]).filter(function (k) { return k >= tk; }).sort();
        if (up.length) saved[mid] = up;
      });
      state.teams[t.id] = { roster: t.roster.map(function (m) { return m.id; }), days: saved };
    });
    Object.keys(mailNews).forEach(function (to) { queueMail_(state, to, changeMail(mailNews[to], APP_URL), nowMs); });
    if (anyChange) saveState_(state, dry);   // straight away: a later failure must not resend these

    // 2. Morning: today, or Monday's week ahead
    if (due) {
      var monday = weekday(today) === 0, mailDay = {};
      teams.forEach(function (t) {
        var m = mail[t.lead], wk = monday && m && m.prefs.week !== false;
        toMail(mailDay, t, wk ? "week" : "morning", { team: t.name, tid: t.id, week: wk,
          msg: wk ? weekAlert(t.roster, t.days, today) : morningAlert(t.name, t.roster, t.days, today) });
      });
      Object.keys(mailDay).forEach(function (to) { queueMail_(state, to, morningMail(mailDay[to], today, APP_URL), nowMs); });
      if (!dry) { state.lastMorning = tk; saveState_(state, dry); }   // before sending: a failure can't repeat it (emails are queued by now)
      log.push("Morning alerts" + (monday ? " (Monday: week ahead)" : ""));
      teams.forEach(function (t) {
        var url = APP_URL + "?t=" + t.id;
        var dayMsg = morningAlert(t.name, t.roster, t.days, today);
        var weekMsg = monday ? weekAlert(t.roster, t.days, today) : null;
        if (dayMsg) log.push(t.name + " today: " + dayMsg[0] + " | " + dayMsg[1]);
        if (weekMsg) log.push(t.name + " week: " + weekMsg[0] + " | " + weekMsg[1].replace(/\n/g, " / "));
        if (!t.lead) return;   // only the lead hears about a team
        subscribers(devices, t.id, t.ids, t.lead).forEach(function (dev) {
          if (monday && wants(dev[1], "week")) {
            if (weekMsg) send_(dev, weekMsg[0] + (ledCount(dev[1]) > 1 ? DOT + t.name : ""), weekMsg[1], "week-" + t.id, url, log, dry);
          } else if (wants(dev[1], "morning") && dayMsg) {
            send_(dev, dayMsg[0], dayMsg[1], "day-" + t.id, url, log, dry);
          }
        });
      });
    }

    // 3. Test alerts asked for in the app within the last hour (older requests are ignored)
    try {
      var since = new Date((opts.nowMs || Date.now()) - 3600000).toISOString();
      testRequests_(since).forEach(function (dev) {
        var d = dev[1];
        if (d.testAt && d.testAt !== state.tests[dev[0]] && d.token && !d.dead) {
          send_(dev, "Alerts are working", "This is a test from Team Leaves. Your alerts will arrive like this.", "test", APP_URL, log, dry);
          if (!dry) state.tests[dev[0]] = d.testAt;
        }
      });
    } catch (e) { log.push("Test alerts skipped: " + e); }

    // 4. Emails last: whatever the mailer does, every phone alert has gone
    try { flushMail_(state, log, dry, nowMs); } catch (e) { log.push("Email sending stopped: " + e); }

    state.lastRun = new Date().toISOString();
    saveState_(state, dry);
    return log;
  } finally {
    if (log) console.log(log.join("\n"));   // also when the run failed part-way
    lock.releaseLock();
  }
}
