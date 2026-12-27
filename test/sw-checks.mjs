// Checks for the alert display in sw.js: loads the worker with a fake `self`.
// Run by test/run-checks.py.
import fs from "node:fs";
const H = {}; let shown = null, opened = null;
const self = { addEventListener:(t,f)=>{ H[t]=f; }, registration:{ scope:"https://x/team-leaves/",
  showNotification:(t,o)=>{ shown={t,o}; return Promise.resolve(); } },
  clients:{ matchAll:async()=>[], openWindow:async u=>{ opened=u; } }, skipWaiting(){} };
const store = {};
let names = []; const deleted = [];
const caches = { open:async()=>({ addAll:async()=>{}, put:async(k,r)=>{ store[k]=await r.text(); }, match:async k=> store[k] ? { json:async()=>JSON.parse(store[k]) } : null }), keys:async()=>names, delete:async k=>{ deleted.push(k); }, match:async()=>null };
new Function("self","caches","location","fetch", fs.readFileSync(process.argv[2],"utf8"))(self, caches, {origin:"https://x"}, async()=>({ok:true}));
const ok=(c,m)=>{ console.log((c?"ok   ":"FAIL ")+m); if(!c) process.exitCode=1; };
let wait=null;
const ev = data => ({ data: data===undefined?null:{ json:()=>JSON.parse(data) }, waitUntil:p=>{ wait=p; } });
H.push(ev(JSON.stringify({ data:{ title:"On leave today (2) · Alpha", body:"Asha, Bilal", tag:"day-tA", url:"./?t=tA" }, from:"x" })));
await wait;
ok(shown && shown.t==="On leave today (2) · Alpha" && shown.o.body==="Asha, Bilal", "push: shows the alert's title and text");
ok(shown.o.tag==="day-tA" && shown.o.renotify===true, "push: a newer alert of the same kind replaces the old one");
H.push(ev(undefined)); await wait;
ok(shown.t==="Team Leaves", "push with no content still shows something (iPhone requires it)");
H.notificationclick({ notification:{ close(){}, data:{ url:"./?t=tA" } }, waitUntil:p=>{ wait=p; } }); await wait;
ok(opened==="https://x/team-leaves/?t=tA", "tapping an alert opens the app on that team");

ok(store["last-alert"] && JSON.parse(store["last-alert"]).title==="Team Leaves", "an arriving alert is noted for the phone check");
let reply=null;
H.message({ data:{ type:"alert-status" }, ports:[{ postMessage:m=>{ reply=m; } }], waitUntil:p=>{ wait=p; } }); await wait;
ok(reply && /^v\d+$/.test(reply.version) && reply.last && reply.last.title==="Team Leaves", "phone check reports version and last alert: "+JSON.stringify(reply));
// v34: the sender's own send stamp is kept (the newest), so the app can tell a lost alert exactly
H.push(ev(JSON.stringify({ data:{ title:"A", body:"", sent:"2026-11-18T03:30:00.000Z" } }))); await wait;
H.push(ev(JSON.stringify({ data:{ title:"B", body:"", sent:"2026-11-18T03:29:00.000Z" } }))); await wait;
ok(JSON.parse(store["last-alert"]).sent==="2026-11-18T03:30:00.000Z", "the newest send stamp is kept even when an older alert arrives last");
H.push(ev(JSON.stringify({ data:{ title:"C", body:"" } }))); await wait;
ok(JSON.parse(store["last-alert"]).sent==="2026-11-18T03:30:00.000Z" && JSON.parse(store["last-alert"]).title==="C", "an alert without a stamp keeps the stamp and still notes the arrival");

// v39: Chrome replacing the push registration on its own is noted for the phone check
H.pushsubscriptionchange({ newSubscription: {}, waitUntil: p => { wait = p; } }); await wait;
const sc = JSON.parse(store["sub-change"] || "null");
ok(sc && sc.hasNew === true && Math.abs(Date.now() - sc.at) < 5000, "a registration swapped by Chrome is noted (with whether a new one came)");
let reply2 = null;
H.message({ data:{ type:"alert-status" }, ports:[{ postMessage: d => { reply2 = d; } }], waitUntil: p => { wait = p; } }); await wait;
ok(reply2 && reply2.subChange && reply2.subChange.hasNew === true && reply2.last, "the phone check gets both the last alert and the registration change");

// v40: every app at this address shares one cache store; an update clears only our own old copies
self.clients.claim = async () => {};
const now = "team-leaves-" + reply.version;
names = ["team-leaves-v1", "team-leaves-v39", now, "team-leaves-meta", "gym-v23", "attendance-v11", "sg-attendance-v4", "other"];
H.activate({ waitUntil: p => { wait = p; } }); await wait;
ok(deleted.join() === "team-leaves-v1,team-leaves-v39", "an update deletes only this app's old copies: " + deleted.join(", "));
