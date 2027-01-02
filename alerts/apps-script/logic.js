/* Team Leaves alerts — the rules for what to send. Pure functions only, so the
   same file runs in Google Apps Script (the sender, Code.js) and in Node for
   the checks (alerts/test-alerts.mjs). Dates are "YYYY-MM-DD" strings, or Date
   objects at midnight UTC standing for that calendar day.

   Approved wording (Ankit, November 10, 2026):
     "On leave today (3) · Team" / "Asha, Bilal, Chitra"
     "Bilal marked leave" / "Thu 19 – Mon 23 Nov (5 days) · Team"
     "On leave this week (16–21 Nov)" / "Mon 16: Asha" …                        */

var WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var DOT = " · ", DASH = " – ";

function dParse(k) { return new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10))); }
function dKey(d) { return d.toISOString().slice(0, 10); }
function addDays(d, n) { return new Date(d.getTime() + n * 86400000); }
function weekday(d) { return (d.getUTCDay() + 6) % 7; }   // Monday = 0

/* India time, as a "calendar day" Date plus minutes since midnight. */
function istNow(ms) {
  var t = new Date(ms + 330 * 60000);
  return { day: new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())),
           minutes: t.getUTCHours() * 60 + t.getUTCMinutes(),
           stamp: t.toISOString().slice(0, 16).replace("T", " ") };
}

/* Mon–Fri, plus the 1st, 3rd and 5th Saturdays (banks close on the 2nd and 4th). */
function isWorkingDay(d) {
  var w = weekday(d);
  if (w < 5) return true;
  if (w === 5) { var n = Math.floor((d.getUTCDate() - 1) / 7); return n === 0 || n === 2 || n === 4; }
  return false;
}

/* Consecutive dates grouped: [{s, e, n}] */
function stretches(keys) {
  var ks = keys.slice().sort(), out = [];
  for (var i = 0; i < ks.length; i++) {
    var d = dParse(ks[i]), last = out[out.length - 1];
    if (last && d.getTime() - last.e.getTime() === 86400000) { last.e = d; last.n++; }
    else if (!last || d.getTime() !== last.e.getTime()) out.push({ s: d, e: d, n: 1 });
  }
  return out;
}

function dayLabel(d, thisYear, withMonth) {
  var s = WD[weekday(d)] + " " + d.getUTCDate();
  if (withMonth !== false) {
    s += " " + MON[d.getUTCMonth()];
    if (d.getUTCFullYear() !== thisYear) s += " " + d.getUTCFullYear();
  }
  return s;
}

/* "Fri 13 Nov" or "Thu 19 – Mon 23 Nov (5 days)", as the app's List tab says it. */
function stretchLabel(x, thisYear) {
  if (x.s.getTime() === x.e.getTime()) return dayLabel(x.s, thisYear);
  var same = x.s.getUTCMonth() === x.e.getUTCMonth() && x.s.getUTCFullYear() === x.e.getUTCFullYear();
  return dayLabel(x.s, thisYear, !same) + DASH + dayLabel(x.e, thisYear) + " (" + x.n + " days)";
}

/* First names, except where two people on the team share one. */
function shortNames(members) {
  var first = members.map(function (m) { var p = String(m.name || "").trim().split(/\s+/); return p[0] || "?"; });
  var out = {};
  members.forEach(function (m, i) {
    var dup = first.filter(function (f) { return f === first[i]; }).length > 1;
    out[m.id] = dup ? (m.name || "?") : first[i];
  });
  return out;
}

function changeAlert(name, team, added, removed, thisYear) {
  var lab = function (ks) { return stretches(ks).map(function (x) { return stretchLabel(x, thisYear); }).join(", "); };
  if (added.length && removed.length)
    return [name + " changed leave", "Marked " + lab(added) + DOT + "Cancelled " + lab(removed) + DOT + team];
  if (added.length) return [name + " marked leave", lab(added) + DOT + team];
  return [name + " cancelled leave", lab(removed) + DOT + team];
}

/* Per member: {added, removed} upcoming dates since the last run. prev is the
   saved state for the team ({roster:[ids], days:{id:[keys]}}) or null on its
   first run. People not on the roster last time (new, or added back with old
   dates) are recorded silently. curDays: {id: {key: true}}. */
function diffTeam(prev, curDays, rosterIds, today) {
  if (!prev) return {};
  var prevRoster = {}; (prev.roster || []).forEach(function (id) { prevRoster[id] = true; });
  var prevDays = prev.days || {}, out = {};
  rosterIds.forEach(function (mid) {
    if (!prevRoster[mid]) return;
    var cur = Object.keys(curDays[mid] || {}).filter(function (k) { return k >= today; });
    var old = (prevDays[mid] || []).filter(function (k) { return k >= today; });
    var added = cur.filter(function (k) { return old.indexOf(k) < 0; }).sort();
    var removed = old.filter(function (k) { return cur.indexOf(k) < 0; }).sort();
    if (added.length || removed.length) out[mid] = { added: added, removed: removed };
  });
  return out;
}

function outOn(key, roster, days) { return roster.filter(function (m) { return !!(days[m.id] && days[m.id][key]); }); }

function morningAlert(team, roster, days, today) {
  var names = shortNames(roster), out = outOn(dKey(today), roster, days);
  // nobody out: still sent (Ankit, November 18, 2026), so a lead knows the day is clear
  if (!out.length) return ["Everyone's in today" + DOT + team, "Nobody's on leave"];
  return ["On leave today (" + out.length + ")" + DOT + team, out.map(function (m) { return names[m.id]; }).join(", ")];
}

/* Monday: one line per day (or run of days with the same people), working days only. */
function weekAlert(roster, days, monday) {
  var names = shortNames(roster), work = [], rows = [];
  for (var i = 0; i < 6; i++) { var d = addDays(monday, i); if (isWorkingDay(d)) work.push(d); }
  work.forEach(function (d) {
    var who = outOn(dKey(d), roster, days).map(function (m) { return names[m.id]; }).join(", ");
    var last = rows[rows.length - 1];
    if (last && who && last.who === who && d.getTime() - last.e.getTime() === 86400000) last.e = d;
    else rows.push({ s: d, e: d, who: who });
  });
  rows = rows.filter(function (r) { return r.who; });
  var a = work[0], b = work[work.length - 1];
  var span = a.getUTCMonth() === b.getUTCMonth()
    ? a.getUTCDate() + "–" + b.getUTCDate() + " " + MON[b.getUTCMonth()]
    : a.getUTCDate() + " " + MON[a.getUTCMonth()] + DASH + b.getUTCDate() + " " + MON[b.getUTCMonth()];
  if (!rows.length) return ["Everyone's in this week (" + span + ")", "Nobody's on leave"];
  var lines = rows.map(function (r) {
    var when = r.s.getTime() === r.e.getTime() ? WD[weekday(r.s)] + " " + r.s.getUTCDate()
      : WD[weekday(r.s)] + " " + r.s.getUTCDate() + DASH + WD[weekday(r.e)] + " " + r.e.getUTCDate();
    return when + ": " + r.who;
  });
  return ["On leave this week (" + span + ")", lines.join("\n")];
}

function wants(d, key) {
  return !d.off && !d.dead && !!d.token && ((d.prefs || {})[key] !== false);
}

/* One record per push token, the newest. A phone that lost its storage makes a
   new record but may keep its token; it must not get every alert twice. */
function liveDevices(devices) {
  var best = {};
  devices.forEach(function (x) {
    var t = x[1].token;
    if (!t) return;
    if (!best[t] || String(x[1].updatedAt || "") > String(best[t][1].updatedAt || "")) best[t] = x;
  });
  return Object.keys(best).map(function (t) { return best[t]; });
}

/* Phones subscribed to a team as someone still on its roster (and, for lead
   alerts, as that exact person). People removed from a team stop hearing about it. */
function subscribers(devices, tid, rosterIds, mid) {
  return devices.filter(function (x) {
    return (x[1].subs || []).some(function (s) {
      return s && s.tid === tid && rosterIds[s.mid] && (mid == null || s.mid === mid);
    });
  });
}

/* ── Email (January 2, 2027) ───────────────────────────────────────────
   The same alerts by email: nothing on a phone can expire. One email per person
   per run, covering every team they lead. */
function cleanEmail(x) {
  var e = String(x || "").trim().toLowerCase();
  return e.length <= 200 && /^[^\s@<>"',;:()\[\]\\]+@[^\s@<>"',;:()\[\]\\]+\.[a-z]{2,}$/.test(e) ? e : "";
}
function escHTML(x) {
  return String(x == null ? "" : x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
/* blocks: [{team, head, lines:[text], note}] -> {subject, text, html} */
function mailBody(subject, blocks, button, url, foot) {
  var text = blocks.map(function (b) {
    return [b.team, b.head].filter(Boolean).concat(b.lines || []).join("\n");
  }).join("\n\n") + "\n\n" + button + ": " + url + "\n\n" + foot;
  var font = "font-family:Mulish,Arial,sans-serif;";
  var html = '<div style="background:#FFF8F3;padding:20px 12px;' + font + '">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #F1E0D4;border-radius:14px">'
    + '<tr><td style="background:#E3530F;border-radius:13px 13px 0 0;padding:14px 20px;color:#ffffff;font-size:16px;font-weight:bold;' + font + '">Team Leaves</td></tr>'
    + blocks.map(function (b, i) {
        return '<tr><td style="padding:18px 20px ' + (i === blocks.length - 1 ? "4px" : "14px") + ";" + (i ? "border-top:1px solid #F1E0D4;" : "") + font + '">'
          + (b.team ? '<div style="font-size:14px;color:#6B5A4E;padding-bottom:3px">' + escHTML(b.team) + "</div>" : "")
          + (b.head ? '<div style="font-size:18px;line-height:1.35;font-weight:bold;color:#2A1C14">' + escHTML(b.head) + "</div>" : "")
          + (b.lines || []).map(function (l) { return '<div style="font-size:16px;line-height:1.55;color:#2A1C14;padding-top:6px">' + escHTML(l) + "</div>"; }).join("")
          + "</td></tr>";
      }).join("")
    + '<tr><td style="padding:16px 20px 20px"><a href="' + escHTML(url) + '" style="display:inline-block;background:#E3530F;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold;padding:12px 22px;border-radius:12px;' + font + '">' + escHTML(button) + "</a></td></tr>"
    + "</table>"
    + '<div style="max-width:480px;margin:12px auto 0;font-size:13px;line-height:1.5;color:#6B5A4E;text-align:center;' + font + '">' + escHTML(foot) + "</div></div>";
  return { subject: subject, text: text, html: html };
}
var MAIL_FOOT = "You get this because you lead a team in Team Leaves. To stop it, open Team Leaves on your phone, tap your name, then Alerts.";
/* items: [{team, tid, msg:[title, text], week}] for one person */
function morningMail(items, today, appUrl) {
  var wk = items.filter(function (x) { return x.week; }).length, clear = items.every(function (x) { return /^Everyone's in/.test(x.msg[0]); });
  var one = items.length === 1, subject;
  if (one) subject = items[0].msg[0] + (items[0].week ? DOT + items[0].team : "");
  else if (wk) { var span = (items[0].msg[0].match(/\(.*\)$/) || [""])[0];
    subject = (clear ? "Everyone's in this week" : "Who's on leave this week") + (span ? " " + span : ""); }
  else subject = (clear ? "Everyone's in today" : "Who's on leave today") + DOT + dayLabel(today, today.getUTCFullYear());
  return mailBody(subject, items.map(function (x) {
    return { team: x.team, head: x.week ? x.msg[0] : x.msg[0].split(DOT)[0], lines: x.msg[1].split("\n") };
  }), "Open Team Leaves", appUrl + (one ? "?t=" + items[0].tid : ""), MAIL_FOOT);
}
/* items: [{team, tid, msg:["Bilal marked leave", "Thu 19 Nov · Team"]}] for one person */
function changeMail(items, appUrl) {
  var names = []; items.forEach(function (x) { if (names.indexOf(x.team) < 0) names.push(x.team); });
  var subject = (items.length === 1 ? items[0].msg[0] : items.length + " leave updates") + DOT + (names.length === 1 ? names[0] : names.length + " teams");
  return mailBody(subject, items.map(function (x) {
    var tail = DOT + x.team, line = x.msg[1];
    return { team: x.team, head: x.msg[0], lines: [line.slice(-tail.length) === tail ? line.slice(0, -tail.length) : line] };
  }), "Open Team Leaves", appUrl + (names.length === 1 ? "?t=" + items[0].tid : ""), MAIL_FOOT);
}
/* by: who set it up, when that was the app's admin and not the lead. */
function firstMail(appUrl, by) {
  return mailBody("Team Leaves email alerts are on", [{ head: "You'll get your leave alerts here",
    lines: ["At 9 AM on working days: who's on leave. During the day: new and cancelled leaves, as they happen."]
      .concat(by ? [by + " set this up for you. There is nothing you need to do."] : []) }], "Open Team Leaves", appUrl, MAIL_FOOT);
}
function testMail(appUrl) {
  return mailBody("Email alerts are working", [{ head: "Your emails are set up", lines: ["Your leave alerts will arrive like this one."] }], "Open Team Leaves", appUrl, MAIL_FOOT);
}

if (typeof module !== "undefined") module.exports = { cleanEmail: cleanEmail, escHTML: escHTML, morningMail: morningMail,
  changeMail: changeMail, firstMail: firstMail, testMail: testMail, dParse: dParse, dKey: dKey, addDays: addDays, istNow: istNow,
  isWorkingDay: isWorkingDay, stretches: stretches, stretchLabel: stretchLabel, shortNames: shortNames,
  changeAlert: changeAlert, diffTeam: diffTeam, morningAlert: morningAlert, weekAlert: weekAlert,
  wants: wants, liveDevices: liveDevices, subscribers: subscribers };
