"""All automatic checks: the app (index.html), the alert display (sw.js) and the
alert sender (alerts/). For index.html: syntax check, then the app's own functions
run in Node against stubbed Firebase and browser objects (test/checks.mjs).

    python3 test/run-checks.py

Every line should start with "ok". Add a check here for every bug fixed."""
import os, re, subprocess, sys, tempfile
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
s = open(os.path.join(root, "index.html"), encoding="utf-8").read()
js = s.split('<script type="module">', 1)[1].split('</script>', 1)[0]
tmp = tempfile.mkdtemp()
app = os.path.join(tmp, "app.mjs"); open(app, "w", encoding="utf-8").write(js)
if "overflow-x:clip}" not in s: sys.exit("FAIL .wrap needs overflow-x:clip, or the list's search box stops staying in view")
if subprocess.run(["node", "--check", app]).returncode: sys.exit("Syntax error in index.html")
js = re.sub(r'import[\s\S]*?from "https://[^"]+";\n', '', js).replace('apiKey:            "AIza', 'apiKey:            "PASTE_AIza')
js = js.split('/* ═══════════════════════════════════════════════════════════\n   ⑩  Boot')[0]
checks = open(os.path.join(root, "test", "checks.mjs"), encoding="utf-8").read().replace("/*__APP__*/", js)
run = os.path.join(tmp, "run.mjs"); open(run, "w", encoding="utf-8").write(checks)
r = subprocess.run(["node", run], capture_output=True, text=True)
print(r.stdout, r.stderr, sep="")
w = subprocess.run(["node", os.path.join(root, "test", "sw-checks.mjs"), os.path.join(root, "sw.js")], capture_output=True, text=True)
print(w.stdout, w.stderr, sep="")
a = subprocess.run(["node", os.path.join(root, "alerts", "test-alerts.mjs")], capture_output=True, text=True)
print(a.stdout, a.stderr, sep="")
# Every field written to a phone's alert record (by the app or by the sender) must be
# in the rules' list: the list covers the whole record, so one missing field blocks
# every later save from the phone (caught in review, v34).
rules = open(os.path.join(root, "firestore.rules"), encoding="utf-8").read()
blk = rules.split("match /devices/{deviceId}", 1)[1].split("allow get", 1)[0]
allowed = set(re.findall(r"'(\w+)'", blk.split("hasOnly(", 1)[1].split(")", 1)[0]))
code = open(os.path.join(root, "alerts", "apps-script", "Code.js"), encoding="utf-8").read()
def obj_keys(body):
    """Top-level keys of a JS object literal body, shorthand ({ token, subs }) included."""
    prev = None
    while prev != body: prev, body = body, re.sub(r'\([^()]*\)|\[[^\[\]]*\]|\{[^{}]*\}', '', body)
    keys = set()
    for part in body.split(","):
        k = re.match(r'\s*(\w+)\s*(:|$)', part)
        if k: keys.add(k.group(1))
    return keys
written = set()
for m in re.finditer(r'patchDoc_\("devices/"[^{]*\{([^}]*)\}', code): written |= obj_keys(m.group(1))
app_js = s.split('<script type="module">', 1)[1]
for m in re.finditer(r'setDoc\(doc\(db,\s*"devices",\s*deviceId\(\)\),\s*(\w+|\{[^}]*\})', app_js):
    body = m.group(1)
    if body.startswith("{"): written |= obj_keys(body[1:-1])
    else:   # a variable: find where it is built (const name = { ... })
        d = re.search(r'(?:const|let)\s+' + body + r'\s*=\s*\{([^;]*?)\};', app_js, re.S)
        if d: written |= obj_keys(d.group(1))
for m in re.finditer(r'rec\.(\w+)\s*=', app_js): written.add(m.group(1))
written -= {"merge", "tid", "mid"}
missing = sorted(written - allowed)
print(("ok " if not missing else "FAIL ") + "phone alert record: every field written is allowed by the rules"
      + ("" if not missing else " — missing: " + ", ".join(missing)) + " (" + ", ".join(sorted(written)) + ")")
# The project's own web push key (v37): Firebase's default key is refused by Chrome's
# push service in time, so every phone kept losing its address. A new address must
# always be made with the project's key, and phones on the old key must move to it.
vk = re.search(r'const VAPID_KEY = "([A-Za-z0-9_-]+)";', s)
fresh = s.split("async function freshPushToken", 1)[1].split("\n}\n", 1)[0] if "async function freshPushToken" in s else ""
sync = s.split("async function doSyncDevice", 1)[1].split("\n}\n", 1)[0] if "async function doSyncDevice" in s else ""
vchecks = [
  (bool(vk) and len(vk.group(1)) == 87 and vk.group(1).startswith("B"), "the project's own web push key is set (87-character public key)"),
  ("vapidKey: VAPID_KEY" in fresh, "a new alert address is always made with the project's own key"),
  ('lsGet("pushKey") !== VAPID_KEY' in sync and "renew = true" in sync and "navigator.onLine" in sync, "a phone on the old key renews to the new one (only when online)"),
  ('lsSet("pushKey", VAPID_KEY)' in fresh, "a new registration records the new key straight away"),
]
for c, m in vchecks: print(("ok " if c else "FAIL ") + m)
missing = missing or [m for c, m in vchecks if not c]
# Email addresses: writable, never readable; the same test for an address in app and sender.
mail_rule = rules.split("match /mail/{memberId}", 1)[1].split("\n    }", 1)[0]
stat_rule = rules.split("match /mailstatus/{memberId}", 1)[1].split("\n    }", 1)[0]
logic = open(os.path.join(root, "alerts", "apps-script", "logic.js"), encoding="utf-8").read()
mail_ok = set(re.findall(r"'(\w+)'", mail_rule.split("hasOnly([", 1)[1].split("]", 1)[0]))
mail_used = {"to", "on", "rev", "prefs", "testAt", "code", "updatedAt"}
rx = lambda t: re.search(r"<= 200 && (/.+?\$/)\.test", t).group(1)
mchecks = [
  ("allow read, delete: if false" in mail_rule and "allow get" not in mail_rule, "email addresses can't be read from the database"),
  ("allow list, write: if false" in stat_rule, "only the sender writes an email's status"),
  (mail_used <= mail_ok, "every email field the app writes is allowed by the rules"),
  (rx(s) == rx(logic), "app and sender use the same test for an email address"),
  ("script.send_mail" not in open(os.path.join(root, "alerts", "apps-script", "appsscript.json")).read(), "the alert sender has no email permission (only the mailer does)"),
  (open(os.path.join(root, "alerts", "mailer", "appsscript.json")).read().count("googleapis.com/auth") == 1, "the mailer can only send email"),
]
for c, m in mchecks: print(("ok " if c else "FAIL ") + m)
missing = missing or [m for c, m in mchecks if not c]
bad = r.returncode or w.returncode or a.returncode or "FAIL" in (r.stdout + w.stdout + a.stdout) or bool(missing)
sys.exit(1 if bad else 0)
