# kidpermissions

Programs that serve children and families share information with each other all the time. A youth program sends attendance to a partner, a school sends grades to an after school tutor, a referral agency sends a parent’s phone number to a soccer league. Each share is supposed to rest on two things: a family that agreed to it, and an adult with the right to act for the child.

Most systems keep those two things as a checkbox and a signature on file. Then someone asks who agreed to a share and when. Or a family pulls out, and someone asks whether the partner deleted the child’s records. The answers live in email threads and memory.

kidpermissions keeps them as a record that can answer those questions. It does four things.

**It records who can act for a child, and how anyone knows.** A permission (a grant) names the adult, the child, what the adult may do, who said so and where that came from. When proof is required, the grant doesn’t count until someone records the proof they checked.

**It records consent the way the family saw it.** Each consent keeps the exact wording, the fields it covers, who receives them, the purpose, the end date and every party that has to approve. A consent that needs both the family and a partner program stays on hold until both approve.

**It answers every request with the rule behind the answer.** Ask whether PDX Jazz can have Mika’s attendance hours and you get yes, no or not confirmed, plus a sentence a person can read: which consent allowed it, who approved it and when it ends, or the most specific reason it doesn’t.

**It follows a withdrawal to the end.** When a family withdraws consent, sharing stops at once. Every recipient that actually received information under that consent owes a confirmation that it deleted its copies, and the withdrawal stays open until each one confirms. Recipients that never received anything owe nothing.

Everything goes into an append only log. Each entry carries a fingerprint of itself and of the entry before it, so editing, removing or reordering an entry shows up when the log is checked. Checking also replays the log against the rules. A recorded “yes” that the rules wouldn’t have given at that moment gets flagged, even when the fingerprints are intact.

## Where it fits

- After school and out of school time programs that pass student data between a school district, a lead agency and partner providers
- Community information exchanges and referral networks, where one consent covers several organizations
- Family resource centers and backbone organizations that hold records on behalf of partners
- Any team that has to show a funder, a district data agreement or a parent exactly what was shared and why

It does not store the information being shared. It stores the permission to share it and the history of every answer.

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
