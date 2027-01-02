/* Team Leaves mailer. Runs in its own Google Apps Script project, in the Gmail
   account the emails come from (Ankit's choice, January 2, 2027; the address is in
   his private index, not here). It can only send email: no database, no inbox.

   The alert sender (../apps-script/Code.js) posts one email at a time to this
   script's web address. Only that sender is served: the first caller's key is
   remembered (as a fingerprint), and every other key is refused. To pair again,
   delete "key" under Project Settings → Script properties, then run mailerCheck in
   the sender. */

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var b = JSON.parse(e.postData.contents), props = PropertiesService.getScriptProperties();
    var key = String(b.key || "");
    if (key.length < 64) return answer_({ ok: false, error: "refused" });
    var print = fingerprint_(key), known = props.getProperty("key");
    if (!known && b.hello) { props.setProperty("key", print); known = print; }
    if (print !== known) return answer_({ ok: false, error: "refused" });
    if (b.hello) return answer_({ ok: true, left: MailApp.getRemainingDailyQuota() });

    // An answer can get lost on the way back: the same email asked for again isn't sent twice
    var id = String(b.id || ""), cache = CacheService.getScriptCache();
    if (!id || !b.to || !b.subject) return answer_({ ok: false, error: "incomplete" });
    if (cache.get(id)) return answer_({ ok: true, again: true });
    MailApp.sendEmail({ to: b.to, subject: b.subject, body: b.text, htmlBody: b.html, name: "Team Leaves" });
    try { cache.put(id, "1", 21600); } catch (x) {}   // it has gone: never report that as a failure
    return answer_({ ok: true });
  } catch (x) {
    return answer_({ ok: false, error: String(x && x.message || x).slice(0, 200) });
  } finally { try { lock.releaseLock(); } catch (x) {} }
}

function fingerprint_(s) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s)); }
function answer_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
