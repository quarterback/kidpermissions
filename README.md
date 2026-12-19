# kidpermissions

**kidpermissions helps youth programs check who can receive a child’s information, what they can receive and why.**

Suppose you sign your child up for soccer and tutoring on the same form. You want the coach to have your phone number in case of an emergency. You want the tutor to see your child’s reading scores. The coach has no reason to see those scores.

## What staff can check

Here’s how kidpermissions would answer three requests based on those choices.

| Request | Answer | Why |
| --- | --- | --- |
| The coach asks for your phone number in an emergency. | Yes | You agreed to share it with the team for emergencies. |
| The tutor asks for reading scores to plan lessons. | Yes | You agreed to share the scores for tutoring. |
| The coach asks for the same scores. | No | You gave that permission to the tutor only. |

If you stop sharing reading scores, the coach can still call you in an emergency. The next time the tutor asks for scores, the answer is **no**. Staff can also see whether the tutor has confirmed deleting any copies they already have.

Staff can also check who may pick up a child. If the program requires proof and no one has checked it yet, the answer is **not confirmed**. Staff can see what they still need to verify.

## Who can use it

Developers can add kidpermissions to the registration software schools, camps and nonprofits already use. The tool records permissions and explains each decision. The program’s software controls access to the records. Recipients delete their own copies and report back.

[Install](#install) · [JavaScript example](#use-it-in-your-code) · [Command line](#use-it-from-the-command-line) · [Sample records](#try-the-example-data) · [Log format](SPEC.md)

## Install

Install [kidpermissions from npm](https://www.npmjs.com/package/kidpermissions) with Node.js 20 or later. The library also runs in browsers and has no runtime dependencies.

```sh
npm install kidpermissions
```

## How it works

The library keeps a log of permissions and decisions. To change a permission, add a new entry. The earlier entries show what staff knew when they made a decision.

| Entry | What it records |
| --- | --- |
| `grant` | Who may act for a child, what they may do and who gave permission. |
| `proof` | What a staff member checked to verify an adult’s permission. |
| `revoke` | An adult’s permission to act for the child has ended. |
| `consent` | The wording the family saw, what information may go to whom, why, who must approve and when permission ends. |
| `approve` | One of the people or organizations whose approval is required has agreed. |
| `withdraw` | Someone who gave approval has withdrawn it. |
| `confirm` | A recipient says it deleted the copies it received under that agreement. |
| `decision` | What someone requested, the answer and the reason. |

For a **data request**, one active agreement must cover the recipient and every item requested. Include `purpose` in the request so the library also checks why the recipient wants the information. If you omit it, the library skips that comparison. All required parties must approve. Your program can also set rules that always block certain requests, such as sending a child’s records to a donor database.

For a **pickup request**, the adult needs permission to pick up that child. The organization asking must also have an active agreement for the child. If required proof is missing, the library returns `not_confirmed`.

The `verify` command checks the links between log entries and replays decisions against the rules. It can flag a recorded approval that the rules would have denied.

## Use it in your code

This example uses the soccer and tutoring form above. It records both choices, checks a request from the coach and shows what staff need to follow up on when the family withdraws one permission.

```js
import { Ledger } from "kidpermissions";

const ledger = new Ledger();

function givePermission(id, recipient, field, purpose, wording) {
  ledger.append({
    type: "consent",
    id,
    subject: "child-1",
    recipients: [recipient],
    data: [field],
    purpose,
    wording,
    requires: ["family"],
    by: "registration",
  });
  ledger.append({ type: "approve", consent: id, party: "family", by: "parent-1" });
}

givePermission("soccer", "coach", "phone", "emergencies",
  "Share my phone number with the soccer coach for emergencies.");
givePermission("tutoring", "tutor", "reading_scores", "lesson planning",
  "Share my child’s reading scores with the tutor to plan lessons.");

const emergency = {
  from: "coach", subject: "child-1", data: ["phone"], purpose: "emergencies"
};
const scores = {
  from: "tutor", subject: "child-1", data: ["reading_scores"], purpose: "lesson planning"
};

console.log(ledger.check(emergency).answer); // yes
console.log(ledger.check({ ...scores, from: "coach" }).answer); // no

// Simulate the program sharing scores with the tutor.
console.log(ledger.decide(scores, "staff-1").answer); // yes

ledger.append({ type: "withdraw", consent: "tutoring", party: "family", by: "parent-1" });
console.log(ledger.check(scores).answer); // no
console.log(ledger.check(emergency).answer); // yes
console.log(ledger.openWithdrawals()[0].waitingOn); // ["tutor"]
```

Use `check` to preview an answer without recording it. Use `decide` when your application is ready to share. It records the decision and the reason. Your application must check the answer before sending anything. The library treats a recorded yes for a data request as a transfer when it tracks deletion confirmations.

### Other methods

| Method | What it returns |
| --- | --- |
| `status(consentId)` | `waiting`, `active`, `withdrawn` or `expired` |
| `receipt(consentId)` | The consent, its approvals, any withdrawal and where each organization stands |
| `consentsAbout(subject)` | Every consent about a person, newest first |
| `authority(actor, subject)` | The adult’s grants for that child and whether each one counts |
| `verify()` | Problems found in the log, if any |
| `toJSONL()`, `Ledger.fromJSONL(text)` | The log as text, and back |

## Use it from the command line

These examples assume you have a log named `log.jsonl`. To use the fictional records in this repository, [try the sample data](#try-the-example-data).

```sh
npx kidpermissions verify  log.jsonl
npx kidpermissions check   log.jsonl --from pdxjazz --subject C-041 --data attendance_hours --purpose "program planning"
npx kidpermissions check   log.jsonl --from parkside --subject C-301 --action pickup --actor A-009
npx kidpermissions add     log.jsonl entry.json
npx kidpermissions about   log.jsonl C-041
npx kidpermissions receipt log.jsonl hours-C041
npx kidpermissions open    log.jsonl
```

`check` exits with 0 for yes, 1 for no and 2 for not confirmed, so a script can act on the answer. Add `--record --by NAME` to add the answer to the log. Use `--names` and `--policy` to load display names and refusal rules from JSON files.

## Try the example data

The [sample log](examples/cbe/log.jsonl) contains 20 fictional entries from the CBE Data Portal prototype. In this example, a family and a youth program both have to approve sharing attendance hours with a partner. The family later withdraws permission.

From a local copy of this repository, run these commands to see which partner still needs to confirm deletion.

```sh
npm install
npm run build
node dist/cli.js open examples/cbe/log.jsonl --names examples/cbe/names.json
```

## Log format

The [log format spec](SPEC.md) defines the log, the fingerprints and the rules for answering requests. Other software can read and check a log without this package. The fingerprints use the same method as [authorityy](https://www.npmjs.com/package/authorityy), and authorityy can check a kidpermissions log.

## License

MIT
