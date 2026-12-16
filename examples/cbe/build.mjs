// Builds log.jsonl: the fictional CBE Data Portal story from the prototype.
// Run from the package folder after npm run build: node examples/cbe/build.mjs
import fs from "node:fs";
import { Ledger } from "../../dist/index.js";
const here = new URL(".", import.meta.url).pathname;
const names = JSON.parse(fs.readFileSync(here + "names.json", "utf8"));
const policy = JSON.parse(fs.readFileSync(here + "policy.json", "utf8"));
const l = new Ledger([], { names, policy });
const at = (d, t = "09:00") => `${d}T${t}:00.000Z`;

// Mika's family signed up in September. Dana checked the signup form.
l.append({ type: "grant", id: "G-041-A001", actor: "A-001", subject: "C-041", scopes: ["apply", "pickup", "contact"], grantedBy: "A-001", source: "family signup form F-14", proof: "required", by: "dana", at: at("2026-09-08") });
l.append({ type: "proof", grant: "G-041-A001", evidence: "School enrollment form signed by the parent", checkedBy: "dana", by: "dana", at: at("2026-09-08", "09:05") });
l.append({ type: "consent", id: "enroll-C041-bb2s", subject: "C-041", data: ["name", "grade", "emergency_contact", "program_id"], recipients: ["bb2s"], purpose: "program enrollment", wording: "CBE may share Mika’s name, grade and emergency contact with Building Blocks 2 Success so Mika can join Circuits and electronics. BB2S may not share them with anyone else.", requires: ["family"], expires: "2027-06-12", by: "dana", at: at("2026-09-08", "09:10") });
l.append({ type: "approve", consent: "enroll-C041-bb2s", party: "family", by: "A-001", at: at("2026-09-08", "09:12") });

// Jayden came through a Parkside Soccer referral. No one has checked proof yet.
l.append({ type: "grant", id: "G-301-A009", actor: "A-009", subject: "C-301", scopes: ["apply", "pickup"], grantedBy: "parkside", source: "Parkside Soccer referral REF-406", proof: "required", by: "morgan", at: at("2026-10-02") });
l.append({ type: "consent", id: "enroll-C301-parkside", subject: "C-301", data: ["name", "grade", "parent_phone", "program_id"], recipients: ["parkside"], purpose: "program enrollment", wording: "CBE may share Jayden’s name, grade and a parent phone number with Parkside Soccer for the fall and spring seasons.", requires: ["family"], expires: "2027-06-12", by: "morgan", at: at("2026-10-02", "09:05") });
l.append({ type: "approve", consent: "enroll-C301-parkside", party: "family", by: "A-009", at: at("2026-10-02", "09:06") });

// December 15: Mika's attendance at BB2S, shared with PDX Jazz. Both Alex and BB2S must agree.
l.append({ type: "consent", id: "hours-C041", subject: "C-041", data: ["attendance_hours"], recipients: ["pdxjazz"], purpose: "program planning", wording: "BB2S may share Mika’s attendance hours with PDX Jazz. Both Alex Bell and BB2S must agree.", requires: ["family", "bb2s"], expires: "2027-06-12", by: "dana", at: at("2026-12-15", "09:00") });
l.append({ type: "approve", consent: "hours-C041", party: "family", by: "A-001", at: at("2026-12-15", "09:03") });
l.decide({ from: "pdxjazz", subject: "C-041", data: ["attendance_hours"] }, "gate", at("2026-12-15", "09:04"));
l.append({ type: "approve", consent: "hours-C041", party: "bb2s", by: "bb2s", at: at("2026-12-15", "09:06") });
l.decide({ from: "pdxjazz", subject: "C-041", data: ["attendance_hours"] }, "gate", at("2026-12-15", "09:07"));

// Programs ask about pickup.
l.decide({ from: "bb2s", subject: "C-041", action: "pickup", actor: "A-001" }, "gate", at("2026-12-15", "09:10"));
l.decide({ from: "parkside", subject: "C-301", action: "pickup", actor: "A-009" }, "gate", at("2026-12-15", "09:12"));
l.append({ type: "proof", grant: "G-301-A009", evidence: "Birth certificate", checkedBy: "morgan", by: "morgan", at: at("2026-12-15", "09:20") });
l.decide({ from: "parkside", subject: "C-301", action: "pickup", actor: "A-009" }, "gate", at("2026-12-15", "09:21"));

// The donor CRM and the district ask for things they never get.
l.decide({ from: "lgl", subject: "C-041", data: ["name"] }, "gate", at("2026-12-15", "09:25"));
l.decide({ from: "district", subject: "C-041", data: ["attendance_hours"] }, "gate", at("2026-12-15", "09:26"));

// Alex withdraws the attendance consent. PDX Jazz received hours, so it owes a confirmation.
l.append({ type: "withdraw", consent: "hours-C041", party: "family", by: "A-001", at: at("2026-12-15", "09:30") });
l.decide({ from: "pdxjazz", subject: "C-041", data: ["attendance_hours"] }, "gate", at("2026-12-15", "09:31"));

fs.writeFileSync(here + "log.jsonl", l.toJSONL());
for (const d of l.entries.filter((e) => e.type === "decision"))
  console.log(`${d.answer.padEnd(13)} ${d.request.from} asks about ${d.request.subject}: ${d.rule}`);
console.log(`\n${l.entries.length} entries written to examples/cbe/log.jsonl`);
