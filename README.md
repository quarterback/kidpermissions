# kidpermissions

**kidpermissions helps schools, camps and the companies that handle their records show what a family agreed to, who gave permission and when it changed.**

Your kid’s summer camp hires a company to host a private photo album for families. You give the camp permission to send your child’s photo to the company.

Months later, the company asks the camp for the same photo to use in an ad. You want to see what you signed.

Camp staff can look up the exact wording on the form and see who approved it and when. For the ad, kidpermissions returns **no** and explains why. You agreed to share the photo only for the private album.

## When a family changes its mind

If you withdraw permission for the album, the next request under that agreement gets a **no**. The camp can still see why it approved the earlier request. It can also see whether the photo service has confirmed deleting its copy.

The photo service has to delete its own copy. kidpermissions records the company’s reply. It can’t independently verify deletion.

## Who can act for a child

Listing a neighbor as an emergency contact gives the camp someone to call. Picking up your child takes separate permission. Staff can check who gave that permission, where it came from and whether it still applies. If the camp requires proof and staff haven’t checked it, the answer is **not confirmed**.

[Install](#install) · [JavaScript example](#use-it-in-your-code) · [Command line](#use-it-from-the-command-line) · [Sample records](#try-the-example-data) · [Log format](SPEC.md)

## Install

Install [kidpermissions from npm](https://www.npmjs.com/package/kidpermissions) with Node.js 20 or later. The library also runs in browsers and has no runtime dependencies.

```sh
npm install kidpermissions
```

## How it works

Developers can add this JavaScript library to registration software. Your application asks kidpermissions to check each request and must enforce the answer before sharing any records.

The log shows which permissions were in effect when staff made a decision. This history is called **consent provenance**. To change a permission, add an entry. Earlier entries stay in the log.

Use IDs and field names in the log. In the camp example, the log contains the field name `photo`. The photo itself stays in the system that stores it.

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

The camp compares two requests from the same company for the same photo. Only the purpose changes. After the family withdraws permission, the camp checks which company still owes a reply.

```js
import { Ledger } from "kidpermissions";

const ledger = new Ledger();

ledger.append({
  type: "consent",
  id: "album-1",
  subject: "child-1",
  recipients: ["photo-service"],
  data: ["photo"],
  purpose: "private album",
  wording: "The camp may send my child’s photo to the photo service only for the private camp album.",
  requires: ["family"],
  by: "camp-registration",
});
ledger.append({
  type: "approve", consent: "album-1", party: "family", by: "parent-1",
});

const request = {
  from: "photo-service",
  subject: "child-1",
  data: ["photo"],
  purpose: "private album",
};

// Preview the answer for an ad.
console.log(ledger.check({ ...request, purpose: "advertising" }).answer); // no

// Record the decision for the album.
console.log(ledger.decide(request, "camp-staff").answer); // yes

ledger.append({
  type: "withdraw", consent: "album-1", party: "family", by: "parent-1",
});
console.log(ledger.check(request).answer); // no
console.log(ledger.openWithdrawals()[0].waitingOn); // ["photo-service"]

// Record the service’s reply after it reports deleting its copy.
ledger.append({
  type: "confirm", consent: "album-1", recipient: "photo-service", by: "service-staff",
});
console.log(ledger.openWithdrawals()); // []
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
