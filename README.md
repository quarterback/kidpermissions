# kidpermissions

kidpermissions is a JavaScript library and command line tool for programs that share information about children. You use it to record what a family agreed to share and with which organizations, which adults may act for each child, and every request to share. Each request gets a yes or no with the reason in a sentence your staff can read.

When a family withdraws consent, kidpermissions keeps a list of every organization that received information under it until each one confirms it deleted that information.

kidpermissions keeps permissions and answers. The records you share stay in the systems you already use.

## What you can use it for

- Check a partner program’s request before you send a child’s attendance or grades.
- Check whether an adult may pick up a child, and see who gave that permission and what proof staff checked.
- Hold a share until every required party approves, such as the family and the program that holds the information.
- Refuse some requests no matter what a consent says, such as any request from a donor database.
- Show a family, funder or school district what you shared, when you shared it and why.
- Follow a withdrawal until every organization that received information confirms it deleted it.

## Install

You need Node.js 20 or later. The library also runs in browsers and has no dependencies.

```
npm install github:quarterback/kidpermissions
```

## How it works

kidpermissions writes everything to a log file. Each line is one entry, and entries are never changed or removed. To change something, you add a new entry.

| Entry | What it records |
| --- | --- |
| `grant` | An adult may act for a child, such as to apply, pick up or be contacted. It names who gave the permission and where it came from, such as a signup form or a referral. |
| `proof` | A staff member checked a document that supports a grant, such as a birth certificate. A grant that requires proof doesn’t count until proof is on file. |
| `revoke` | A grant ends. |
| `consent` | What a family agreed to share: the exact wording they saw, the pieces of information, who may receive them, the purpose, the end date and who must approve. |
| `approve` | One required party approved a consent. Sharing starts when every required party has approved. |
| `withdraw` | A party withdrew a consent. Sharing stops right away. |
| `confirm` | An organization confirmed it deleted what it received under a withdrawn consent. |
| `decision` | A request and its answer, with the reason. |

A request to receive information gets a yes only when one consent covers the organization asking, every piece of information requested and the purpose. Every required party must have approved that consent, and it can’t be withdrawn or expired. Otherwise the answer is no, with the most specific reason, for example:

- Consent hours-C041 is waiting for approval from Building Blocks 2 Success.
- Consent enroll-C041 doesn’t cover school.
- Alex Bell withdrew consent hours-C041 Dec. 15, 2026.

A request about an adult, such as a pickup, gets a yes when the adult has a grant for that action. The organization asking must also have an active consent for the child. If the grant requires proof and nobody has checked it, the answer is not confirmed.

Each entry also holds a fingerprint of itself and of the entry before it. If anyone edits, removes or moves an entry, the `verify` command finds it. `verify` also replays the log against the rules. It catches a recorded yes that the rules wouldn’t have given at that time.

## Use it in your code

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
// answer: "no", rule: "Consent hours-C041 is waiting for approval from BB2S."

ledger.append({ type: "approve", consent: "hours-C041", party: "bb2s", by: "bb2s" });
ledger.decide({ from: "pdxjazz", subject: "C-041", data: ["attendance_hours"] }, "gate");
// answer: "yes", added to the log

ledger.append({ type: "withdraw", consent: "hours-C041", party: "family", by: "A-001" });
ledger.openWithdrawals();
// [{ consent: "hours-C041", waitingOn: ["pdxjazz"], ... }]
```

`check` answers a request without adding anything to the log. Call `decide` at the moment information leaves your system, because it adds the answer to the log. An organization owes a deletion confirmation only if a recorded yes sent it information.

Other methods:

| Method | What it returns |
| --- | --- |
| `status(consentId)` | `waiting`, `active`, `withdrawn` or `expired` |
| `receipt(consentId)` | The consent, its approvals, any withdrawal and where each organization stands |
| `consentsAbout(subject)` | Every consent about a person, newest first |
| `authority(actor, subject)` | The adult’s grants for that child and whether each one counts |
| `verify()` | Problems found in the log, if any |
| `toJSONL()`, `Ledger.fromJSONL(text)` | The log as text, and back |

## Use it from the command line

The log is a text file with one entry per line.

```
kidpermissions verify  log.jsonl
kidpermissions check   log.jsonl --from pdxjazz --subject C-041 --data attendance_hours
kidpermissions check   log.jsonl --from parkside --subject C-301 --action pickup --actor A-009
kidpermissions add     log.jsonl entry.json
kidpermissions about   log.jsonl C-041
kidpermissions receipt log.jsonl hours-C041
kidpermissions open    log.jsonl
```

`check` exits with 0 for yes, 1 for no and 2 for not confirmed, so a script can act on the answer. Add `--record --by NAME` to add the answer to the log. Use `--names` and `--policy` to load display names and refusal rules from JSON files.

## Example

The `examples/cbe` folder holds a log of 20 entries built from the CBE Data Portal prototype. All names and IDs are made up. It includes a pickup permission waiting on proof and a consent that needs two approvals. It also has two requests refused by policy and a withdrawal still waiting on PDX Jazz.

```
npm run build
node examples/cbe/build.mjs
node dist/cli.js open examples/cbe/log.jsonl --names examples/cbe/names.json
```

## Log format

[SPEC.md](SPEC.md) defines the log format, the fingerprints and the rules for answering requests. Other software can read and check a log without this package. The fingerprints use the same method as [authorityy](https://www.npmjs.com/package/authorityy), and authorityy can check a kidpermissions log.

## License

MIT
