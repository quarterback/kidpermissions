# kidpermissions

kidpermissions keeps track of who is allowed to share information about a child, with whom, for what, and on whose say so. Organizations that work with the same children and families use it to decide each request to share information. It also shows later why each answer was given, and it makes sure a family’s withdrawal reaches everyone who got their information.

It is a small JavaScript library and command line tool. It runs in Node and in the browser with no dependencies. Everything goes into a plain log file that follows an open format.

## The problem it solves

Programs that serve children share information with each other all the time. A youth program sends attendance to a partner, a school sends grades to a tutoring program, a referral agency sends a parent’s phone number to a soccer league. Each share is supposed to rest on two things: a family that agreed to it, and an adult with the right to act for the child.

Most systems keep those two things as a checkbox and a signature on file. Later someone asks who agreed to a share and when. A family pulls out, and someone asks whether the partner deleted the child’s records. A grandparent shows up for pickup and someone asks who said she could. The answers live in email threads and in the memory of whoever was at the front desk that day.

## What it does

**Records who can act for a child, and how anyone knows.** A permission (a grant) names the adult, the child, what the adult may do (apply, pick up, be contacted), who gave the permission and where it came from, such as a signup form or a partner’s referral. When proof is required, the permission doesn’t count until someone records the proof they checked, like a school enrollment form or a birth certificate.

**Records consent the way the family saw it.** Each consent keeps the exact wording the family agreed to, the pieces of information it covers, which organizations may receive them, the purpose, the end date and every party that has to approve. A consent that needs both the family and a partner program stays on hold until both approve.

**Answers every request with the reason.** Ask whether PDX Jazz can have Mika’s attendance hours and you get yes, no or not confirmed, plus a sentence a person can read. A yes names the consent behind it, who approved it and when it ends. A no gives the most specific reason it can, such as:

- no consent covers that organization
- the consent doesn’t cover a piece of information asked for
- the request is for a different purpose
- the consent is still waiting on someone’s approval
- the family withdrew it on a given date
- it expired
- your own policy refuses it
- nobody has checked proof for the adult yet

**Follows a withdrawal to the end.** When a family withdraws consent, sharing stops at once. Every organization that actually received information under that consent owes a confirmation that it deleted its copies, and the withdrawal stays open until each one confirms. Organizations that never received anything owe nothing.

**Keeps a record that shows tampering.** Everything goes into a log that only grows. Each entry carries a fingerprint of itself and of the entry before it, so editing, removing or reordering an entry shows up when the log is checked. Checking also replays the log against the rules. A recorded yes that the rules wouldn’t have given at that moment gets flagged, even when the fingerprints are intact.

kidpermissions stores the permissions and the history of every answer. The children’s records themselves stay in the systems you already use.

## What you can use it for

**Sharing attendance and grades between schools and after school programs.** A district shares attendance and grades with a lead agency, which passes some of it to partner programs. kidpermissions checks each pass against what the family agreed to and keeps a record that matches the district’s data sharing agreement.

**Partner referrals.** A family signs up through one organization and gets referred to three others. One consent can cover several organizations, each request is checked against it, and a withdrawal reaches all of them.

**Pickup and authorized adults.** Front desk staff can check whether an adult may pick up a child, and see who gave that permission and what proof was checked. An adult who came in through a referral stays unconfirmed until someone checks proof.

**Information that needs two approvals.** Some shares need the family and the program that holds the information to both agree, such as one partner passing a child’s hours to another. The share stays on hold until both have approved.

**Keeping child records out of the wrong systems.** Your own rules can refuse certain requests no matter what a consent says. For example, child records never go to the donor database, or nothing goes to a district without a signed agreement.

**Answering families, funders and auditors.** For any child you can print every consent, who approved it and when, every request and its answer, and whether each organization confirmed deletion after a withdrawal.

**Community information exchanges and referral networks.** Networks where many organizations share one family’s information can use the open format to keep a single history of consent and every request against it.

## Install

```
npm install kidpermissions
```

It has no runtime dependencies and runs in Node 20 or later and in the browser.

## Use it in code

```js
import { Ledger } from "kidpermissions";

const ledger = new Ledger([], {
  names: { "A-001": "Alex Bell", "C-041": "Mika Bell", pdxjazz: "PDX Jazz", bb2s: "BB2S" },
  policy: { never: [{ recipients: ["lgl"], reason: "Child records never go to the donor CRM." }] },
});

ledger.append({
  type: "consent",
  id: "hours-C041",
  subject: "C-041",
  data: ["attendance_hours"],
  recipients: ["pdxjazz"],
  purpose: "program planning",
  wording: "BB2S may share Mika’s attendance hours with PDX Jazz. Both Alex Bell and BB2S must agree.",
  requires: ["family", "bb2s"],
  expires: "2027-06-12",
  by: "dana",
});
ledger.append({ type: "approve", consent: "hours-C041", party: "family", by: "A-001" });

ledger.check({ from: "pdxjazz", subject: "C-041", data: ["attendance_hours"] });
// { answer: "no", rule: "Consent hours-C041 is waiting for approval from BB2S.", ... }

ledger.append({ type: "approve", consent: "hours-C041", party: "bb2s", by: "bb2s" });
ledger.decide({ from: "pdxjazz", subject: "C-041", data: ["attendance_hours"] }, "gate");
// answer: "yes", recorded in the log

ledger.append({ type: "withdraw", consent: "hours-C041", party: "family", by: "A-001" });
ledger.openWithdrawals();
// [{ consent: "hours-C041", waitingOn: ["pdxjazz"], ... }]
```

`check` answers without recording anything. `decide` answers and records the answer, which is what makes a recipient owe a confirmation later. Use `decide` at the point where information actually leaves.

Other methods: `status`, `receipt`, `consentsAbout`, `authority`, `verify`, `toJSONL` and `Ledger.fromJSONL`.

## Use it from the command line

The log is a JSON Lines file, one entry per line.

```
kidpermissions verify  log.jsonl
kidpermissions check   log.jsonl --from pdxjazz --subject C-041 --data attendance_hours
kidpermissions check   log.jsonl --from parkside --subject C-301 --action pickup --actor A-009
kidpermissions add     log.jsonl entry.json
kidpermissions about   log.jsonl C-041
kidpermissions receipt log.jsonl hours-C041
kidpermissions open    log.jsonl
```

`check` exits with 0 for yes, 1 for no and 2 for not confirmed, so a script can act on the answer. Add `--record --by NAME` to record it. `--names` and `--policy` take JSON files.

## The example

`examples/cbe` holds a fictional run of the CBE Data Portal prototype: a family signup with checked proof, a partner referral waiting on proof, a consent that needs both a family and a partner program, two requests refused by policy and a withdrawal still waiting on PDX Jazz. All names and IDs are made up.

```
npm run build
node examples/cbe/build.mjs
node dist/cli.js open examples/cbe/log.jsonl
```

## The format

[SPEC.md](SPEC.md) defines the log format, the fingerprints and the answering rules, so other tools can read and check a log without this package. The fingerprints use the same scheme as [authorityy](https://www.npmjs.com/package/authorityy), and authorityy’s checker verifies a kidpermissions log as written.

## License

MIT
