import test from "node:test";
import assert from "node:assert/strict";
import { Ledger, LedgerError, verifyChain } from "../dist/index.js";

const T = (d) => `2026-${d}T12:00:00.000Z`;
const policy = {
  never: [{ recipients: ["lgl"], reason: "Child records never go to the donor CRM." }],
};

function base() {
  const l = new Ledger([], { policy, names: { "A-001": "Alex Bell", "C-041": "Mika", bb2s: "BB2S", pdxjazz: "PDX Jazz" } });
  l.append({ type: "grant", id: "g1", actor: "A-001", subject: "C-041", scopes: ["apply", "pickup"], grantedBy: "A-001", source: "family signup form F-14", proof: "required", by: "dana", at: T("09-08") });
  l.append({ type: "proof", grant: "g1", evidence: "School enrollment form", checkedBy: "dana", by: "dana", at: T("09-08") });
  l.append({ type: "consent", id: "enroll", subject: "C-041", data: ["name", "grade", "emergency_contact"], recipients: ["bb2s"], purpose: "program enrollment", wording: "CBE may share Mika’s name, grade and emergency contact with BB2S.", requires: ["family"], expires: "2027-06-12", by: "dana", at: T("09-08") });
  l.append({ type: "approve", consent: "enroll", party: "family", by: "A-001", at: T("09-08") });
  return l;
}

test("a covered request gets yes with the consent behind it", () => {
  const l = base();
  const d = l.check({ from: "bb2s", subject: "C-041", data: ["name", "grade"] }, T("12-15"));
  assert.equal(d.answer, "yes");
  assert.equal(d.consent, "enroll");
  assert.match(d.rule, /allows this\. Alex Bell approved it Sept\. 8, 2026\. It ends June 12, 2027\./);
});

test("requests outside the consent get the most specific no", () => {
  const l = base();
  assert.match(l.check({ from: "pdxjazz", subject: "C-041", data: ["name"] }, T("12-15")).rule, /No consent covers sharing Mika’s information with PDX Jazz/);
  assert.match(l.check({ from: "bb2s", subject: "C-041", data: ["name", "school"] }, T("12-15")).rule, /doesn’t cover school/);
  assert.match(l.check({ from: "bb2s", subject: "C-041", data: ["name"], purpose: "fundraising" }, T("12-15")).rule, /allows sharing for program enrollment only/);
  assert.match(l.check({ from: "bb2s", subject: "C-041", data: ["name"] }, T("12-31")).answer, /yes/);
  assert.match(l.check({ from: "bb2s", subject: "C-041", data: ["name"] }, "2027-06-13T00:00:00Z").rule, /ended June 12, 2027/);
});

test("policy refusals win over consent", () => {
  const l = base();
  l.append({ type: "consent", id: "crm", subject: "C-041", data: ["name"], recipients: ["lgl"], purpose: "donor outreach", wording: "x", requires: ["family"], by: "dana" });
  l.append({ type: "approve", consent: "crm", party: "family", by: "A-001" });
  const d = l.check({ from: "lgl", subject: "C-041", data: ["name"] });
  assert.equal(d.answer, "no");
  assert.equal(d.rule, "Child records never go to the donor CRM.");
});

test("two-party consent waits until both approve", () => {
  const l = base();
  l.append({ type: "consent", id: "hours", subject: "C-041", data: ["attendance_hours"], recipients: ["pdxjazz"], purpose: "program planning", wording: "BB2S may share Mika’s attendance hours with PDX Jazz.", requires: ["family", "bb2s"], by: "dana", at: T("12-15") });
  l.append({ type: "approve", consent: "hours", party: "family", by: "A-001", at: T("12-15") });
  const req = { from: "pdxjazz", subject: "C-041", data: ["attendance_hours"] };
  assert.match(l.check(req, T("12-15")).rule, /waiting for approval from BB2S/);
  l.append({ type: "approve", consent: "hours", party: "bb2s", by: "bb2s-staff", at: T("12-15") });
  assert.equal(l.check(req, T("12-15")).answer, "yes");
});

test("withdrawal stops sharing and waits for recipients that received data", () => {
  const l = base();
  l.decide({ from: "bb2s", subject: "C-041", data: ["name"] }, "gate", T("12-15"));
  l.append({ type: "withdraw", consent: "enroll", party: "family", by: "A-001", at: T("12-16") });
  const d = l.check({ from: "bb2s", subject: "C-041", data: ["name"] }, T("12-16"));
  assert.equal(d.answer, "no");
  assert.match(d.rule, /Alex Bell withdrew consent enroll Dec\. 16, 2026/);
  assert.deepEqual(l.openWithdrawals().map((w) => w.waitingOn), [["bb2s"]]);
  assert.throws(() => l.append({ type: "approve", consent: "enroll", party: "family", by: "A-001" }), LedgerError);
  l.append({ type: "confirm", consent: "enroll", recipient: "bb2s", by: "bb2s-staff", at: T("12-17") });
  assert.equal(l.openWithdrawals().length, 0);
  assert.equal(l.receipt("enroll").notices[0].status, "confirmed");
  assert.throws(() => l.append({ type: "confirm", consent: "enroll", recipient: "bb2s", by: "x" }), /already confirmed/);
});

test("recipients that received nothing owe no confirmation", () => {
  const l = base();
  l.append({ type: "withdraw", consent: "enroll", party: "family", by: "A-001" });
  assert.equal(l.receipt("enroll").notices[0].status, "nothing_sent");
  assert.equal(l.openWithdrawals().length, 0);
  assert.throws(() => l.append({ type: "confirm", consent: "enroll", recipient: "bb2s", by: "x" }), /never received anything/);
});

test("action requests need a link, a grant with the scope and proof when required", () => {
  const l = base();
  l.append({ type: "grant", id: "g2", actor: "A-009", subject: "C-041", scopes: ["pickup"], grantedBy: "parkside", source: "Parkside Soccer referral REF-406", proof: "required", by: "dana" });
  const ask = (from, actor, action = "pickup") => l.check({ from, subject: "C-041", action, actor }, T("12-15"));
  assert.match(ask("pdxjazz", "A-001").rule, /has no active consent for Mika/);
  assert.equal(ask("bb2s", "A-001").answer, "yes");
  assert.match(ask("bb2s", "A-001").rule, /dana checked proof Sept\. 8, 2026: School enrollment form/);
  assert.equal(ask("bb2s", "A-009").answer, "not_confirmed");
  assert.match(ask("bb2s", "A-009").rule, /came from Parkside Soccer referral REF-406/);
  assert.match(ask("bb2s", "A-777").rule, /doesn’t have pickup permission/);
  l.append({ type: "proof", grant: "g2", evidence: "Birth certificate", checkedBy: "dana", by: "dana" });
  assert.equal(ask("bb2s", "A-009").answer, "yes");
  l.append({ type: "revoke", grant: "g2", by: "A-001" });
  assert.match(ask("bb2s", "A-009").rule, /Alex Bell revoked grant g2/);
});

test("entries that don’t fit the log are refused", () => {
  const l = base();
  assert.throws(() => l.append({ type: "proof", grant: "nope", evidence: "x", checkedBy: "y", by: "z" }), /No grant with ID nope/);
  assert.throws(() => l.append({ type: "approve", consent: "enroll", party: "school", by: "x" }), /isn’t a required party/);
  assert.throws(() => l.append({ type: "consent", id: "enroll", subject: "C-041", data: ["x"], recipients: ["y"], purpose: "p", wording: "w", requires: ["family"], by: "z" }), /already used/);
  assert.throws(() => l.append({ type: "grant", id: "g9", actor: "a", subject: "s", scopes: [], grantedBy: "g", source: "s", proof: "required", by: "x" }), /at least one scope/);
});

test("the chain catches edits, removals and answers that don’t follow the rules", () => {
  const l = base();
  l.decide({ from: "bb2s", subject: "C-041", data: ["name"] }, "gate", T("12-15"));
  assert.equal(l.verify().ok, true);

  const edited = Ledger.fromJSONL(l.toJSONL().replace("emergency_contact", "home_address"));
  assert.match(edited.verify().problems.join(" "), /doesn’t match its fingerprint/);

  const lines = l.toJSONL().trim().split("\n");
  const removed = Ledger.fromJSONL([lines[0], ...lines.slice(2)].join("\n"));
  assert.equal(removed.verify().ok, false);

  // An answer recorded as yes before the family approved is flagged, even with valid fingerprints.
  const early = new Ledger();
  early.append({ type: "consent", id: "c", subject: "s", data: ["name"], recipients: ["r"], purpose: "p", wording: "w", requires: ["family"], by: "x", at: T("12-01") });
  early.append({ type: "decision", request: { from: "r", subject: "s", data: ["name"] }, answer: "yes", rule: "trust me", by: "gate", at: T("12-02") });
  const report = early.verify();
  assert.equal(verifyChain(early.entries).ok, true);
  assert.match(report.problems.join(" "), /records the answer yes\. The entries before it give no/);
});

test("dates read in AP style", async () => {
  const { apDate, apDateTime } = await import("../dist/index.js");
  assert.equal(apDate("2026-09-08T12:00:00Z"), "Sept. 8, 2026");
  assert.equal(apDate("2027-06-12"), "June 12, 2027");
  assert.equal(apDateTime("2026-12-15T09:03:00.000Z"), "Dec. 15, 2026, 9:03 a.m. UTC");
  assert.equal(apDateTime("2026-12-15T15:00:00Z"), "Dec. 15, 2026, 3 p.m. UTC");
  assert.equal(apDateTime("2026-12-15T12:00:00Z"), "Dec. 15, 2026, noon UTC");
});

test("logs round-trip through JSON Lines and replay to the same answers", () => {
  const l = base();
  l.decide({ from: "bb2s", subject: "C-041", data: ["grade"] }, "gate", T("12-15"));
  const again = Ledger.fromJSONL(l.toJSONL(), { policy });
  assert.equal(again.toJSONL(), l.toJSONL());
  assert.deepEqual(again.check({ from: "bb2s", subject: "C-041", data: ["grade"] }, T("12-15")).answer, "yes");
});
