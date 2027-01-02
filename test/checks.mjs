// Headless logic checks. Run with: python3 test/run-checks.py
// The app's script is spliced in between the stubs below and the checks.

const store={}; globalThis.localStorage={getItem:k=>k in store?store[k]:null,setItem:(k,v)=>{store[k]=String(v)},clear:()=>{for(const k in store)delete store[k]}};
const el=()=>({style:{},innerHTML:"",textContent:"",outerHTML:"",classList:{add(){},remove(){},toggle(){}},addEventListener(){},querySelectorAll:()=>[],focus(){},select(){}});
globalThis.document={getElementById:()=>el(),addEventListener(){},querySelector:()=>null,createElement:()=>el(),body:{appendChild(){},removeChild(){}},activeElement:null};
globalThis.window={addEventListener(){}}; globalThis.history={pushState(){},replaceState(){},back(){},go(){}};
globalThis.location={origin:"https://x",pathname:"/team-leaves/"};
const NAV={onLine:true}; Object.defineProperty(globalThis,"navigator",{value:NAV,configurable:true});
// firestore stubs
let snapCb=null, writes=[], tx=[];
const collection=(...a)=>({path:a.slice(1).join("/")}); const doc=(...a)=>({path:a.slice(1).join("/")});
const onSnapshot=(ref,a,b)=>{ const cb=typeof a==="function"?a:b; if(ref.path==="teams") snapCb=cb; return ()=>{}; };
let onSet=null; let pend=[]; const setDoc=(ref,data)=>{ if(onSet){ writes.push(ref.path); return onSet(ref,data); } writes.push(ref.path); let r; const p=new Promise(x=>r=x); pend.push(r); return p; };
const runTransaction=async(db,fn)=>{ await fn({get:async ref=>({exists:()=>true,data:()=>({members:[{id:"me1",name:"Old"}]})}), set:(ref,d)=>tx.push([ref.path,d])}); };
const deleteField=()=>"DEL"; const getDocs=async()=>({forEach(){}}); const getDoc=async()=>({exists:()=>false});
const initializeApp=()=>{}, getAuth=()=>{}, signInAnonymously=async()=>{}, onAuthStateChanged=()=>{}, initializeFirestore=()=>{}, persistentLocalCache=()=>{}, persistentMultipleTabManager=()=>{};


let statusDocs={}; const getDocFromServer=async r=>{ const d=statusDocs[r.path.split("/").pop()]; return {exists:()=>!!d,data:()=>d}; };
/*__APP__*/

const ok=(c,m)=>{ if(!c){console.log("FAIL",m); process.exitCode=1;} else console.log("ok  ",m); };
ok(EMAIL_FOR_ALL===true,"email alerts are offered to every lead");
EMAIL_FOR_ALL=false;   // the older checks cover phone alerts, used where email is not offered; the email ones set it themselves
const tick=()=>new Promise(r=>setTimeout(r,0));
let toasts=[]; toast=m=>toasts.push(m);
let opened=[]; const realOpen=openTeam; openTeam=id=>{opened.push(id); tid=id;};
render=()=>{}; renderStatus=()=>{};
const T=(id,name,mem,extra)=>({id,data:()=>Object.assign({name,members:mem.map(x=>({id:x,name:x}))},extra||{})});
db={};

// hidden teams
known=[{id:"tH",name:"Hid"},{id:"tA",name:"A"}]; phase="app"; tid="tA";
watchAllTeams(); snapCb({docs:[T("tA","A",["me1"]),T("tH","Hid",["me1"],{hidden:true}),T("tB","B",["x"])]});
ok(allTeams.map(t=>t.id).join()==="tA,tB","hidden team left out of the list");
ok(known.map(k=>k.id).join()==="tA","hidden team dropped from this phone");
ok(!loadLeft().includes("tH"),"hidden team not marked as left (comes back if un-hidden)");
// the team on screen gets hidden -> move to another known team
subs.all=null; known=[{id:"tA",name:"A"},{id:"tB",name:"B"}]; tid="tA"; opened=[];
watchAllTeams(); snapCb({docs:[T("tA","A",["me1"],{hidden:true}),T("tB","B",["x"])]});
ok(opened[0]==="tB","open team hidden -> moves to the next team");

// offline write: all teams queued at once, warning shown
subs.all=null; localStorage.clear(); known=[]; tid="tA"; meId="me1"; teamDoc={name:"A",leadId:"me1",members:[{id:"me1",name:"Me"}]};
allTeams=[{id:"tA",name:"A",members:[{id:"me1",name:"Me"}],size:1},{id:"tB",name:"B",members:[{id:"me1",name:"Me"}],size:1}];
localStorage.setItem("tl:meId","me1");
NAV.onLine=false; net.online=false; writes=[]; pend=[]; toasts=[];
const d1=new Date(); d1.setDate(d1.getDate()+3); const k1=key(d1); const d2=new Date(d1); d2.setDate(d2.getDate()+1); const k2=key(d2);
await writeLeaves([k1,k2], true);
ok(writes.length===2 && writes.some(w=>w.startsWith("teams/tA")) && writes.some(w=>w.startsWith("teams/tB")),"offline: both teams queued straight away ("+writes.length+")");
ok(unsynced===2 && net.pending,"offline: 2 changes counted as waiting");
ok(/saved on this phone/.test(toasts.join()),"offline: toast says saved on this phone");
ok(/2 changes waiting to sync/.test(syncWarningHTML()),"offline: warning card shows the count");
pend.forEach(r=>r()); await tick(); await tick(); await tick();
ok(unsynced===0 && !net.pending,"once sent: nothing waiting");
ok(syncWarningHTML()==="","once sent: warning gone");
// online fast path
NAV.onLine=true; net.online=true; writes=[]; pend=[]; toasts=[];
const p=writeLeaves([k1],false); await tick(); pend.forEach(r=>r()); await p;
ok(/Leave removed in all 2 of your teams/.test(toasts.join()),"online: normal toast");
// per-listener pending flag
setPending("year:2026",true); ok(net.pending,"listener pending sets flag"); setPending("year:2026",false); ok(!net.pending,"and clears");

// own name across teams; others blocked
tx=[]; teamDoc={name:"A",leadId:"lead",members:[{id:"me1",name:"Old"},{id:"o",name:"Other"}]};
ok(await renameMember("me1","New Name")===true && tx.length===2,"own name renamed in both teams");
ok(await renameMember("o","X")===false && /Only the team lead/.test(toasts.at(-1)),"non-lead can't rename others");

// confirmations
navStack=[]; let r1=askConfirm({title:"t",ok:"Go"}); ok(navStack.at(-1).s.type==="confirm","confirm sheet pushed");
navStack=[]; navApply(); ok(await r1===false,"leaving the sheet = no");
navStack=[]; let r2=askConfirm({title:"t"}); const rr=confirmAsk.resolve; confirmAsk.resolve=null; rr(true); ok(await r2===true,"button = yes");
ok(/data-act="cf-ok"/.test((navStack=[{screen:"sheet",s:{type:"confirm"}}], confirmAsk={title:"x",ok:"Do"}, confirmSheetHTML())),"sheet has a confirm button");

// Excel stretches
const st=stretches(["2026-11-05","2026-11-06","2026-11-07","2026-11-09","2026-12-31","2027-01-01"]);
ok(st.length===3 && st[0].days===3 && st[2].days===2,"stretches join consecutive days, across years");
ok(excelDate("2026-11-05")===46331,"Excel date serial correct");
// team list from v22 still right
known=[{id:"tB",name:"B"}]; allTeams=[{id:"tA",name:"A",members:[],size:0},{id:"tB",name:"B",members:[],size:0}];
const h=noTeamHTML(); ok(/data-act="team" data-id="tB">Open/.test(h)&&/data-act="join" data-id="tA"/.test(h),"team list: Open and join");
// colours
ok(personColor({color:"#F37E20"})==="#E3530F" && personColor({color:"#8A1538"})==="#94292E" && personColor({color:"#0F766E"})==="#0F766E","old avatar colours map to brand");

// v25: the team list shows the app version; the header name button is hidden there
known=[]; allTeams=[{id:"tA",name:"A",members:[],size:0}];
ok(new RegExp('class="ver">'+APP_VERSION).test(noTeamHTML()),"team list shows the version");
{ const b={style:{}}; const g=document.getElementById; document.getElementById=id=>id==="meBtn"?b:g(id);
  const realRT=renderTop; phase="pick"; teamDoc=null; meId=null;
  try{ realRT(); }catch(e){}
  ok(b.style.visibility==="hidden","name button hidden on the team list");
  // (shown inside a team: checked on the test copy, which runs with a configured app)
  document.getElementById=g; }

// v26 alerts
{ allTeams=[{id:"tL",name:"Led",leadId:"meL",members:[{id:"meL",name:"Me"}],size:1}]; known=[];
  localStorage.setItem("tl:meId","meL"); localStorage.setItem("tl:left","[]");
  ok(alertsVisible()===ALERTS_FOR_ALL,"alerts screen follows ALERTS_FOR_ALL for a lead ("+ALERTS_FOR_ALL+")");
  localStorage.setItem("tl:alertsBeta","1"); ok(alertsVisible()===true,"alerts screen shown to a lead after #alerts");
  const p=alertPrefs(); ok(p.morning&&p.week&&p.leads,"all alerts on by default");
  saveAlertPrefs({morning:false}); const q=alertPrefs(); ok(!q.morning&&q.week&&q.leads,"a switched-off alert stays off, others default on");
  ok(/^d[a-z0-9]+$/.test(deviceId()) && deviceId()===deviceId(),"phone id made once and kept");
  ok(alertsState()==="unsupported","no notification support in this test -> 'unsupported'");
  const h=alertsSheetHTML(); ok(/can't show alerts/.test(h),"unsupported phone gets the right explanation");
  allTeams=[{id:"tA",name:"Alpha",leadId:"me1",members:[{id:"me1",name:"Me"}],size:1},{id:"tB",name:"Beta",leadId:"zz",members:[{id:"me1",name:"Me"}],size:1}];
  known=[]; localStorage.setItem("tl:meId","me1"); localStorage.setItem("tl:left","[]");
  ok(teamsILead().join()==="Alpha","lead alerts offered only for teams this person leads");
}

// v30: leads are asked to turn alerts on (pop-up once, then a card); others aren't
{ localStorage.setItem("tl:alertsBeta","1");
  allTeams=[{id:"tA",name:"Alpha",leadId:"me1",members:[{id:"me1",name:"Me"}],size:1},{id:"tB",name:"Beta",leadId:"zz",members:[{id:"me1",name:"Me"}],size:1}];
  known=[]; localStorage.setItem("tl:meId","me1"); localStorage.setItem("tl:left","[]"); meId="me1"; phase="app";
  const realState=alertsState; alertsState=()=>"off";
  ok(leadAlertsPending()===true,"a lead without alerts is asked");
  ok(/Get alerts on this phone/.test(alertAskSheetHTML()) && /New and cancelled leaves in Alpha/.test(alertAskSheetHTML()),"pop-up names the team they lead");
  localStorage.setItem("tl:alertAsked",""); ok(leadAlertCardHTML()==="","no card before the pop-up was shown");
  localStorage.setItem("tl:alertAsked","1"); ok(/Know when your team marks leave/.test(leadAlertCardHTML()),"card after 'Not now'");
  localStorage.setItem("tl:alertCardClosed","1"); ok(leadAlertCardHTML()==="","card gone after closing it");
  localStorage.setItem("tl:alertCardClosed","");
  alertsState=()=>"on"; ok(leadAlertCardHTML()==="" && !leadAlertsPending(),"nothing once alerts are on");
  alertsState=()=>"unsupported"; ok(!leadAlertsPending(),"not asked where the phone can't do alerts");
  alertsState=()=>"off"; allTeams[0].leadId="zz"; ok(!leadAlertsPending() && leadAlertCardHTML()==="","someone who leads no team is never asked");
  alertsState=realState; }

// v30 review fixes
{ localStorage.setItem("tl:alertsBeta","1"); allTeams[0].leadId="me1"; meId="me1"; phase="app";
  const realState=alertsState; alertsState=()=>"off";
  localStorage.setItem("tl:alertsOn","0"); ok(!leadAlertsPending(),"a lead who turned alerts off isn't asked or nagged");
  localStorage.setItem("tl:alertsOn",""); ok(leadAlertsPending(),"a lead who never answered is asked");
  localStorage.setItem("tl:alertAsked",""); let pushed=0; const realNav=navSheet; navSheet=()=>{pushed++;};
  const realST=globalThis.setTimeout; globalThis.setTimeout=f=>{ f(); return 0; };
  openSheet_={type:"manage"}; askingAlerts=false; maybeAskLeadAlerts(); ok(pushed===0 && localStorage.getItem("tl:alertAsked")!=="1","no pop-up over another open screen");
  openSheet_=null; rangeMode=true; askingAlerts=false; maybeAskLeadAlerts(); ok(pushed===0,"no pop-up during Select range");
  rangeMode=false; askingAlerts=false; maybeAskLeadAlerts(); ok(pushed===1 && localStorage.getItem("tl:alertAsked")==="1","pop-up once when the screen is free");
  askingAlerts=false; maybeAskLeadAlerts(); ok(pushed===1,"never a second pop-up");
  globalThis.setTimeout=realST; navSheet=realNav; alertsState=realState; }

// v31: Alerts menu for leads only
{ localStorage.setItem("tl:alertsBeta","1"); localStorage.setItem("tl:meId","me1"); localStorage.setItem("tl:left","[]"); known=[];
  allTeams=[{id:"tA",name:"Alpha",leadId:"me1",members:[{id:"me1",name:"Me"}],size:1}];
  ok(alertsVisible()===true,"a lead sees Alerts in the menu");
  allTeams[0].leadId="someoneElse"; ok(alertsVisible()===false,"someone who leads no team doesn't see Alerts");
  allTeams[0].leadId="me1"; ok(alertsVisible()===true,"made lead: Alerts appears"); }

// v31 review: the team on screen counts as led even before the team list loads
{ allTeams=[]; known=[]; localStorage.setItem("tl:alertsBeta","1"); meId="me1"; tid="tX";
  teamDoc={name:"Xray",leadId:"me1",members:[{id:"me1",name:"Me"}]};
  ok(teamsILead().join()==="Xray" && alertsVisible(),"lead of the open team sees Alerts before the team list arrives");
  teamDoc.leadId="other"; ok(!alertsVisible(),"…and not once they've handed the team over");
  ok(/Alerts are for team leads/.test(alertsSheetHTML()),"Alerts screen opened after handing over says so, no broken line"); }


// v34: alerts repair themselves — when has an accepted alert gone missing?
{ localStorage.setItem("tl:deviceToken","xxxxxxxxABCDEFGHIJKL");
  const tail="ABCDEFGHIJKL", ago=m=>new Date(Date.now()-m*60000).toISOString(), ms=m=>Date.now()-m*60000;
  const S=ago(60), d={sentAt:S,sentTok:tail};
  ok(alertWentMissing(d, null),"accepted an hour ago, nothing ever arrived: missing");
  ok(alertWentMissing(d, {at:ms(3000),sent:ago(3000)}),"accepted an hour ago, newest arrival is days older: missing");
  ok(!alertWentMissing(d, {at:ms(59),sent:S}),"it arrived (same stamp): not missing");
  ok(!alertWentMissing(d, {at:ms(500),sent:S}),"it arrived, phone clock hours off: still not missing");
  ok(!alertWentMissing(d, {at:ms(59)}),"older background part, arrival after the send: not missing");
  ok(!alertWentMissing(d, {at:ms(80)}),"older background part, phone clock 20 minutes off: not missing");
  ok(alertWentMissing(d, {at:ms(3000)}),"older background part, nothing since days: missing");
  ok(!alertWentMissing({sentAt:ago(5),sentTok:tail}, null),"accepted 5 minutes ago: may still be on its way");
  ok(!alertWentMissing({sentAt:S,sentTok:"OLDADDRESS00"}, null),"sent to this phone's previous address: not counted against the new one");
  ok(!alertWentMissing({}, null) && !alertWentMissing(null, null),"nothing sent yet: not missing");
  localStorage.setItem("tl:renewedSent", S);
  ok(!alertWentMissing(d, null),"sent before the last renewal (same address string came back): not counted again");
  ok(alertWentMissing({sentAt:ago(30),sentTok:tail}, null),"a later alert that never arrived still counts");
  lastSentSeen=""; noteRenewal();
  ok(localStorage.getItem("tl:renewedSent")===S,"a renewal with nothing read yet keeps the earlier mark");
  lastSentSeen=ago(10); noteRenewal();
  ok(localStorage.getItem("tl:renewedSent")===lastSentSeen,"a renewal after a newer send moves the mark forward");
  localStorage.setItem("tl:renewedSent",""); lastSentSeen=""; }

// v34: only the lead can delete a team
{ meId="me1"; tid="tA"; teamDoc={name:"Alpha",leadId:"me1",members:[{id:"me1",name:"Me"},{id:"m2",name:"Bo"}]};
  ok(/data-act="tm-delete"/.test(manageSheetHTML()),"the lead sees Delete this team");
  teamDoc.leadId="m2"; ok(!/data-act="tm-delete"/.test(manageSheetHTML()),"a member doesn't"); }

// v37 review: the key used for an address follows the phone's real push registration
{ const kb=keyBytes(VAPID_KEY);
  ok(kb.length===65 && kb[0]===4,"the project's web push key decodes to a 65-byte public key");
  const reg=k=>({pushManager:{getSubscription:async()=>k===undefined?null:{options:{applicationServerKey:k}}}});
  localStorage.setItem("tl:pushKey","");
  ok(await onProjectKey(reg(undefined)),"no registration yet: a new one is made with the project's key");
  ok(await onProjectKey(reg(kb.buffer)) && localStorage.getItem("tl:pushKey")===VAPID_KEY,"registration on the project's key is recognised (and noted), even if the app's own note was lost");
  const other=new Uint8Array(65); other[0]=4;
  localStorage.setItem("tl:pushKey",VAPID_KEY);
  ok(!(await onProjectKey(reg(other.buffer))) && !localStorage.getItem("tl:pushKey"),"registration on the old default key: the old key keeps being used, and a wrong note is cleared so the phone still moves"); }

// v38: a new team adds names before sharing, and a typed name already on another team asks first
{ meId="me1"; tid="tN"; teamDoc={name:"Nova",leadId:"me1",members:[{id:"me1",name:"Lead Person"}]};
  allTeams=[{id:"tN",name:"Nova",leadId:"me1",members:[{id:"me1",name:"Lead Person"}]},
            {id:"tO",name:"Orbit",leadId:"x",members:[{id:"p7",name:"Asha Rao"},{id:"x",name:"Other Lead"}]}];
  ok(teamHasNoOneYet(),"a team with only its lead has nobody on it yet");
  ok(/Add your team/.test(manageSheetHTML()) && !/data-act="share"/.test(manageSheetHTML()),"new team: the lead lands on 'Add your team', with no Share button yet");
  ok(/Add your team's names first/.test(shareSheetHTML()) && /data-act="manage"/.test(shareSheetHTML()),"Share on an empty team asks for names first");
  const h=manageSheetHTML(); ok(h.indexOf('id="amName"') < h.indexOf('id="tmRename"'),"adding people comes before the team name");
  ok(sameNameElsewhere("  asha   RAO ")?.id==="p7","typing a name already on another team is spotted (spaces and capitals ignored)");
  ok(!sameNameElsewhere("Asha"),"a partial name isn't treated as the same person");
  teamDoc.members.push({id:"m2",name:"Bo Day"});
  ok(!teamHasNoOneYet() && /data-act="share"/.test(manageSheetHTML()) && /Share the app/.test(shareSheetHTML()),"once someone is added, Share appears and works");
  teamDoc.members.push({id:"p7",name:"Asha Rao"});
  ok(!sameNameElsewhere("Asha Rao"),"someone already on this team isn't offered again");
  teamDoc.leadId="other"; teamDoc.members=[{id:"me1",name:"Lead Person"}];
  ok(!/Add your team's names first/.test(shareSheetHTML()),"a member who isn't the lead can always share"); }

// v42: alerts by email
{ allTeams=[{id:"tE",name:"Echo",leadId:"me1",members:[{id:"me1",name:"Me"}]}]; known=[]; meId="me1"; tid="tE";
  teamDoc={name:"Echo",leadId:"me1",members:[{id:"me1",name:"Me"}]}; localStorage.setItem("tl:emailBeta",""); localStorage.setItem("tl:mail","");
  ok(!/mailTo/.test(alertsSheetHTML()) || EMAIL_FOR_ALL,"on trial: other leads don't see the email box");
  localStorage.setItem("tl:emailBeta","1");
  ok(/id="mailTo"/.test(mailBoxHTML()) && /mail-save/.test(mailBoxHTML()),"no email yet: the box asks for an address");
  localStorage.setItem("tl:mail",JSON.stringify({to:"a<b>@x.com",on:true,rev:"1",state:"waiting"}));
  ok(/Starting emails to/.test(mailBoxHTML()) && !/[Cc]onfirm|link/.test(mailBoxHTML()) && !/a<b>/.test(mailBoxHTML()),"waiting: says the first email is on its way, nothing to confirm; the address is shown as text");
  localStorage.setItem("tl:mail",JSON.stringify({to:"a@x.com",on:true,rev:"1",state:"on"}));
  ok(mailState()==="on" && /mail-test/.test(mailBoxHTML()) && /mail-off/.test(mailBoxHTML()),"on: test, change and stop are offered");
  ok(cleanEmail(" A@B.in ")==="a@b.in" && !cleanEmail("a@b") && !cleanEmail("a@b.com x"),"app and sender agree on what an address is");
  const as0=alertsState; alertsState=()=>"on"; fillAlertCheck=async()=>{};   // no background part in these tests
  ok(!/[Oo]n this phone|al-on|al-off|al-test|alDiag/.test(alertsSheetHTML()) && /What you'll get/.test(alertsSheetHTML()) && /data-act="close"/.test(alertsSheetHTML()),"email offered: nothing about phone alerts on the Alerts screen");
  alertsStopped=true; ok(alertsStoppedCardHTML()==="","email offered: no phone repair card"); alertsStopped=false;
  localStorage.setItem("tl:mail",""); localStorage.setItem("tl:alertAsked","1"); localStorage.setItem("tl:alertCardClosed","1"); ok(leadAlertCardHTML()==="" && askedKey()==="mailAsked","asked about phone alerts before: still asked once about email"); localStorage.setItem("tl:mailAsked","1"); localStorage.setItem("tl:mailStop",""); phase="app";
  mailKnown=""; ok(!leadAlertsPending() && leadAlertCardHTML()==="","not asked before the app knows whether email is already on"); mailKnown="me1";
  ok(leadAlertsPending() && /email/.test(leadAlertCardHTML()) && /by email\?/.test(alertAskSheetHTML()) && !/phone/.test(alertAskSheetHTML()),"a lead without email is asked about email, not the phone");
  localStorage.setItem("tl:mailStop","m1"); ok(!leadAlertsPending(),"a lead who stopped emails isn't asked again"); localStorage.setItem("tl:mailStop","");
  localStorage.setItem("tl:emailBeta",""); ok(EMAIL_FOR_ALL || /al-off/.test(alertsSheetHTML()),"email not offered yet: phone alerts stay as they were"); localStorage.setItem("tl:emailBeta","1");
  alertsState=as0;
  localStorage.setItem("tl:emailBeta",""); EMAIL_FOR_ALL=true;
  ok(/id="mailTo"/.test(alertsSheetHTML()) && leadAlertsPending(),"every lead is offered email, with no special link"); EMAIL_FOR_ALL=false;
  teamDoc.leadId="other"; allTeams[0].leadId="other";
  ok(mailBoxHTML()==="","not a lead: no email box");
  localStorage.setItem("tl:mail",""); localStorage.setItem("tl:emailBeta",""); }
{ localStorage.setItem("tl:emailBeta","1"); localStorage.setItem("tl:mailStop","");
  db={}; NAV.onLine=true; onSet=async()=>{};
  allTeams=[{id:"tE",name:"Echo",leadId:"me1",members:[{id:"me1",name:"Mina Das"}]},{id:"tO",name:"Omar Said",leadId:"om",members:[{id:"om",name:"Omar Said"}]}];
  meId="me1"; tid="tE"; known=[]; localStorage.setItem("tl:left","[]"); teamDoc=allTeams[0];
  const S=st=>{ statusDocs=st; };
  const M=o=>localStorage.setItem("tl:mail",o?JSON.stringify(o):""), G=()=>lsJSON("mail"), base={to:"a@x.com",on:true,rev:"m5",state:"on",ids:["me1"],prefs:alertPrefs()};
  M(base); S({me1:{state:"on",rev:"m4"}}); await checkMail(); ok(G().rev==="m5" && G().to==="a@x.com","an older answer from the sender changes nothing");
  S({me1:{state:"off",rev:"m6"}}); await checkMail(); ok(!G(),"stopped on another phone: this one shows it too");
  { const wrote=[]; onSet=async(...x)=>{ wrote.push(JSON.stringify(x)); }; localStorage.setItem("tl:alertsOn","1");
    M(Object.assign({},base,{state:"waiting"})); S({}); await checkMail(); await deviceChain; ok(lsGet("alertsOn")==="1","phone alerts stay on until email is on");
    S({me1:{state:"on",rev:"m5"}}); await checkMail(); await deviceChain; ok(lsGet("alertsOn")==="0" && wrote.some(w=>/"off":true/.test(w)),"email on: the phone's own alerts go off: "+wrote.join().slice(0,120));
    onSet=async()=>{ throw new Error("x"); }; localStorage.setItem("tl:alertsOn","1"); await checkMail(); await deviceChain; ok(lsGet("alertsOn")==="1","couldn't save that: tried again next time");
    onSet=async()=>{};
    const T0=allTeams, two=T0.concat([{id:"tX",name:"Xtra",leadId:"mx",members:[{id:"mx",name:"M Das-Roy"}]}]);
    allTeams=two; known=[{id:"tE",name:"Echo"},{id:"tX",name:"Xtra"}]; localStorage.setItem("tl:me:tE","me1"); localStorage.setItem("tl:me:tX","mx");
    M(base); localStorage.setItem("tl:alertsOn","1"); S({me1:{state:"on",rev:"m5"}}); mailKnown="";
    allTeams=[]; await checkMail(); await deviceChain; ok(mailKnown==="" && lsGet("alertsOn")==="1","team list not loaded yet: email isn't checked and phone alerts stay on"); allTeams=two;
    await checkMail(); await deviceChain;
    ok(myLeadIds().length===2 && lsGet("alertsOn")==="1","email covers one of two teams they lead: phone alerts stay on");
    allTeams=T0; known=[]; localStorage.setItem("tl:me:tX",""); localStorage.setItem("tl:me:tE","");
    M(null); localStorage.setItem("tl:mailStop",""); S({me1:{state:"on",rev:"m6"}}); await checkMail(); await deviceChain;
    ok(G().to==="" && lsGet("alertsOn")==="1" && /on another phone/.test(mailBoxHTML()),"email set up by someone else's phone: never silences this phone");
    M(null); S({me1:{state:"on",rev:"m7-set"}}); await checkMail(); await deviceChain;
    ok(lsGet("alertsOn")==="0" && /already set up for you/.test(mailBoxHTML()) && !/another phone/.test(mailBoxHTML()) && !leadAlertsPending(),"set up by the admin: shown as on, not asked, no double alerts");
    localStorage.setItem("tl:alertsOn",""); localStorage.setItem("tl:mailSeen",""); }
  M(base); S({me1:{state:"on",rev:"m7"}}); await checkMail(); ok(G().rev==="m7" && G().to==="" && G().ids.join()==="me1","changed on another phone: this one follows, without showing a stale address");
  M(null); localStorage.setItem("tl:mailStop","m9"); S({me1:{state:"on",rev:"m8"}}); await checkMail(); ok(!G(),"just stopped here: the sender's earlier 'on' is ignored");
  S({me1:{state:"on",rev:"n1"}}); await checkMail(); ok(G() && G().state==="on","set up again later on another phone: shown"); localStorage.setItem("tl:mailStop","");
  // tapping "I'm Omar" on this phone must not take over Omar's emails
  localStorage.setItem("tl:me:tO","om"); known=[{id:"tE",name:"Echo"},{id:"tO",name:"Omar Said"}]; localStorage.setItem("tl:me:tE","me1");
  M(base); writes=[]; S({om:{state:"on",rev:"a1"}}); await syncMail();
  ok(myLeadIds().includes("om") && !writes.includes("mail/om"),"another lead's email set-up is never overwritten");
  writes=[]; S({}); await syncMail(); ok(!writes.includes("mail/om"),"…nor claimed when that lead has no email yet");
  M(null); S({om:{state:"on",rev:"a1"}}); await checkMail(); ok(!G(),"…nor shown as this person's own");
  writes=[]; await saveMail("a@x.com"); ok(writes.includes("mail/me1") && !writes.includes("mail/om"),"…nor written when this phone sets up its own email: "+writes.join());
  M(null); localStorage.setItem("tl:mailStop",""); writes=[]; S({me1:{state:"on",rev:"b1"}}); ok(!(await saveMail("b@x.com")) && !writes.length && G().to==="","set up on another phone already: shown first, not overwritten");
  ok(/Mina Das/.test(mailBoxHTML()),"…and it says whose address it is");
  M(null); localStorage.setItem("tl:mailSeen","zzzzzz00abc"); ok(newRev()>"zzzzzz00abc","a phone whose clock is behind still makes the later request"); localStorage.setItem("tl:mailSeen","");
  // opened Alerts once as Omar, then back as herself: Omar's set-up must be out of reach
  { const S0=teamDoc; S({om:{state:"on",rev:"a1"}}); M(null); localStorage.setItem("tl:mailStop","");
    meId="om"; tid="tO"; teamDoc=allTeams[1]; await checkMail(); ok(G() && G().ids.join()==="om","as Omar: his set-up shows");
    meId="me1"; tid="tE"; teamDoc=S0; ok(mailState()==="" && /Send me emails/.test(mailBoxHTML()),"back as herself: her own empty box, not Omar's");
    writes=[]; await saveMail("a@x.com"); ok(writes.join()==="mail/me1" && G().ids.join()==="me1","…and setting up writes only her own record: "+writes.join()); }
  // two switches tapped quickly
  { const sentPrefs=[]; M({...base,prefs:{morning:true,week:true,leads:true}}); S({});
    localStorage.setItem("tl:alerts",JSON.stringify({morning:false,week:true,leads:true}));
    onSet=async(r,d)=>{ sentPrefs.push(d.prefs); if(sentPrefs.length===1) localStorage.setItem("tl:alerts",JSON.stringify({morning:false,week:true,leads:false})); };
    await syncMail(); onSet=null; localStorage.setItem("tl:alerts","");
    ok(JSON.stringify(sentPrefs)==='[{"morning":false},{"leads":false}]',"two switches tapped quickly both reach the sender, and only those: "+JSON.stringify(sentPrefs)); }
  localStorage.setItem("tl:mail",""); localStorage.setItem("tl:emailBeta",""); localStorage.setItem("tl:mailSeen",""); localStorage.setItem("tl:mailStop",""); localStorage.setItem("tl:me:tO",""); known=[]; }

// v42: the list in a big team (its search box stays in view: needs `clip`, as `hidden` breaks sticky)
{ const P=(id,name)=>({id,name}); tid="tB"; meId="boss"; listQ="";
  teamDoc={name:"Region",leadId:"boss",members:[P("boss","Manisha Goel"),P("a","Asha Rao"),P("v2","Vikram Shah"),P("s2","Sunil"),P("k","Tara"),P("v","Vikram"),P("d","Dinesh"),P("b","Bilal Khan"),P("x","Nobody Yet")]};
  allTeams=[{id:"tB",name:"Region",leadId:"boss",members:teamDoc.members},
    {id:"t1",name:"One",leadId:"a",members:[P("a","Asha Rao"),P("k","Tara"),P("v","Vikram")]},
    {id:"t2",name:"Two",leadId:"s1",members:[P("s1","Sunil Verma"),P("d9","Dinesh K"),P("b","Bilal Khan"),P("k","Tara")]},
    {id:"t3",name:"Three",leadId:"q",members:[P("q","vikram  shah"),P("zz","Not Here")]},
    {id:"t4",name:"Four",leadId:"out",members:[P("out","Outside Lead"),P("x","Nobody Yet")]},
    {id:"t5",name:"Five",leadId:"boss",members:[P("boss","Manisha Goel"),P("x","Nobody Yet")]}];
  const g=leadGroups(), show=g.groups.map(z=>z.lead.name+":"+z.people.slice(1).map(m=>m.name).join("+")).join(" | ");
  ok(show==="Asha Rao:Tara+Vikram | Sunil:Bilal Khan+Dinesh+Tara","team leads worked out by id, full name or a one-word name: "+show);
  ok(g.rest.map(m=>m.name).join()==="Manisha Goel,Nobody Yet,Vikram Shah","everyone else is still listed, nobody is lost: "+g.rest.map(m=>m.name).join());
  const all=new Set(g.groups.flatMap(z=>z.people.map(m=>m.id)).concat(g.rest.map(m=>m.id))); ok(all.size===teamDoc.members.length,"by team lead shows every person on the team");
  ok(findPeople("vik").length===2 && findPeople("SHAH vik")[0].id==="v2" && findPeople("khan")[0].id==="b","search by any part of a name, in any order");
  ok(bigTeam() && /id="pq"/.test(peopleHTML()) && (view="people",chipsHTML()===""),"a big team gets the search box instead of the long row of names");
  listQ="khan"; ok(/Bilal Khan/.test(bigListHTML()) && /Sunil(&#39;|')s team/.test(bigListHTML()),"search shows the person with their lead"); listQ="";
  // the planner: dates in the boxes, runs, paging
  { const k0=todayKey(), k=n=>addDays(k0,n), day=n=>parse(k(n)).getDate(), L=leaves; listBy="lead";
    leaves={k:{[k(0)]:"full",[k(1)]:"full",[k(5)]:"full",[k(20)]:"full"},v:{[k(13)]:"full"}};
    openLeads.add("a"); openLeads.add("s2"); gridAt.clear(); let h=bigListHTML(), a=plannerHTML("a",[member("a"),member("k"),member("v")]);
    ok(h.includes(a),"opening a lead shows the two-week planner");
    const box=[...a.matchAll(/<i class="([^"]*)">(\d+)<\/i><\/td>/g)].map(x=>x[1].trim()+":"+x[2]).join(" ");
    ok(box===`s:${day(0)} e:${day(1)} s e:${day(5)} s e:${day(13)}`,"each orange box carries its own date: "+box);
    ok(/data-d="-1"[^>]*disabled/.test(a) && !/data-d="1"[^>]*disabled/.test(a),"back is off at today; next is on while someone has later leave");
    ok(/No leaves coming up/.test(a) && a.split("sub").length===4,"every person has a row, with their dates written under the name");
    leaves.k[k(14)]="full"; leaves.v[k(14)]="full"; ok(plannerHTML("a",[member("v")]).includes(`class="s">${day(13)}</i>`),"a leave that runs past the two weeks keeps a square end"); delete leaves.k[k(14)]; delete leaves.v[k(14)];
    gridAt.set("a",1); a=plannerHTML("a",[member("k"),member("v")]); ok(a.includes(`e">${day(20)}</i>`) && /data-d="1"[^>]*disabled/.test(a) && !/class="t"/.test(a),"the next two weeks");
    ok(shortRuns("k").split(", ").length===3,"consecutive days read as one leave: "+shortRuns("k")); gridAt.clear(); openLeads.clear();
    const two=shortNames([{name:"Vikram"},{name:"Vikram Shah"},{name:"Asha Rao"}]); ok(two({name:"Vikram Shah"})==="Vikram S" && two({name:"Asha Rao"})==="Asha","two people with the same first name stay apart");
    listBy="name"; h=bigListHTML(); ok(teamDoc.members.every(m=>h.includes(m.name)) && /None coming up/.test(h) && /Today<\/b>/.test(h),"A–Z: everyone, with all their dates"); leaves=L; }
  listQ='<img src=x>'; ok(!/<img/.test(bigPeopleHTML()) && /No one called/.test(bigListHTML()),"a search with no match says so, as text"); listQ="";
  { const off=[]; for(let m=0;m<12;m++) for(let x=1;x<=new Date(2027,m+1,0).getDate();x++){ const D=new Date(2027,m,x); if(D.getDay()===6 && isDayOff(D)) off.push(x); ok(D.getDay()!==0||isDayOff(D),"Sundays are days off"); if(D.getDay()>0&&D.getDay()<6&&isDayOff(D)) ok(false,"a weekday shaded: "+D); }
    ok(off.length===24 && off.every(x=>(x>7&&x<15)||(x>21&&x<29)),"only the 2nd and 4th Saturdays are days off, all through 2027"); ok(!isDayOff(new Date(2027,0,2)) && isDayOff(new Date(2027,0,9)) && !isDayOff(new Date(2027,0,16)) && isDayOff(new Date(2027,0,23)) && !isDayOff(new Date(2027,0,30)),"January 2027: 9 and 23 off; 2, 16 and 30 working"); }
  teamDoc={name:"Small",leadId:"k",members:teamDoc.members.slice(0,5)}; listQ="left over"; listBy="name";
  { const h=peopleHTML(); ok(!/id="pq"/.test(h) && /class="gr"/.test(h) && (h.match(/class="sub"/g)||[]).length===5,"a small team opens straight on the two-week planner, everyone in it");
    ok(/<th scope="row"[^>]*>Tara ★/.test(h) && h.indexOf("Tara ★")<h.indexOf("Asha"),"…with its lead first"); ok((view="people",chipsHTML()==="") && (view="calendar",/Whole team/.test(chipsHTML())),"the row of names is for the calendar only"); }
  teamDoc={name:"Big, no leads",leadId:"zz",members:Array.from({length:9},(_,i)=>({id:"n"+i,name:"Person "+i}))}; listQ=""; ok(/id="pq"/.test(peopleHTML()) && /class="gr"/.test(peopleHTML()) && !/data-act="listby"/.test(peopleHTML()),"a big team with no leads inside: search and one planner");
  listBy="lead"; view="calendar"; }
