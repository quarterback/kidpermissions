# AAR: kidpermissions 0.1.0, pulled out of the CBE Data Portal

Dec. 16, 2026 · `main`

## What Ron asked for

Most of the CBE Data Portal prototype is useful to CBE but not new: records, households, program lists and a tracker. The part that is new is the trust layer, where the portal keeps proof of who can act for a child, keeps dated consent in the family’s own wording, answers every request with the rule behind it and follows a withdrawal until every service confirms it deleted its copies. Ron asked for that part as a package he can publish and point to as the thing he built. He named it kidpermissions and it lives in quarterback/kidpermissions.

## What changed

- **SPEC.md.** An open format for the log, so another tool can read and check it without this package. It defines eight entry types (grant, proof, revoke, consent, approve, withdraw, confirm, decision), the fingerprint scheme and the rules for answering a request.
- **Ledger.** Records entries after checking that each one fits the entries before it, answers data and action requests, lists consents about a person, prints a full receipt for one consent and lists withdrawals still waiting on a recipient.
- **Answers carry their reasons.** Each answer names the consent or grant behind it, who approved it and when it ends, or the most specific reason it fails: no consent for that recipient, a field the consent doesn’t cover, a different purpose, waiting on a named party, withdrawn by a named person on a date, ended, refused by policy, or proof not yet checked and where the permission came from.
- **Withdrawal follows the data.** A recipient owes a confirmation only if a recorded yes sent it information under that consent. Recipients that never received anything owe nothing, and a confirmation from them is refused.
- **Fingerprints match authorityy.** Same canonical JSON and SHA-256 chain, so authorityy’s `verifyChain` accepts a kidpermissions log and catches an edited one. SHA-256 is built in so the library runs in the browser with no dependencies.
- **Checking goes past fingerprints.** `verify` replays the whole log against the rules. A recorded yes that the rules wouldn’t have given at that moment is flagged even when every fingerprint is intact.
- **Command line.** verify, check, add, about, receipt and open. `check` exits 0 for yes, 1 for no and 2 for not confirmed.
- **CBE example.** `examples/cbe` rebuilds the prototype’s fictional story as a log of 20 entries.
- **README.** Plain language explanation of who it is for and how to use it.

## Checks

- `npm test`: 10 of 10.
- The README code sample runs and prints the answers the README shows.
- authorityy 0.2.0 `verifyChain` accepts a kidpermissions log and rejects one with an edited entry.
- Built-in SHA-256 matches Node’s crypto on empty, ASCII, non-ASCII and 1,000 character inputs.
- Library code imports nothing from Node; only the command line does. Browser bundle is 12 KB minified.
- Prosekeep, public service profile: 0 findings on README and SPEC. plain-language-default flagged two long sentences in the README, now split. Red Pen Editor flagged repetition only inside the code sample.
- npm name `kidpermissions` was free on Dec. 16.

## Open

- Ron publishes to npm.
- The CBE prototype’s `public/trust.js` still runs its own logic. Moving it onto this package is a separate step.

## Follow up: README explains what it’s for

Ron asked that the README say plainly what the tool does and what it can be used for.

- The README now opens with a one-sentence definition and a line on what kind of software it is.
- New sections: The problem it solves, What it does and What you can use it for. The last one replaces the short Where it fits list with seven situations: sharing between schools and after school programs, partner referrals, pickup and authorized adults, shares that need two approvals, keeping child records out of the wrong systems, answering families, funders and auditors, and community information exchanges.
- The reasons a request can be refused are now a list.
- Prosekeep, public service profile: 0 findings. Long sentences that plain-language-default flagged were split. Its remaining flags come from bold labels being read as part of the next sentence.

## Follow up: install from GitHub

- Added a `prepare` script that builds the package, so `npm install github:quarterback/kidpermissions` works before the npm release. ronbronson.dev uses that command until 0.1.0 is on npm.
