# Record format, version 0.1

This document defines the log that kidpermissions reads and writes, so any program can read and check one. The format string is `kidpermissions/0.1`.

## The log

A log is a list of entries stored as JSON Lines, with one JSON object per line and the oldest first. Each entry records one event. Entries are never edited or removed. To change something, add a new entry.

Every entry has these fields:

| Field | Meaning |
| --- | --- |
| `type` | One of the entry types below. |
| `at` | When it happened, as an ISO 8601 date and time in UTC. |
| `by` | Who recorded it: a person, an organization or a system. |
| `seq` | The entry’s position in the log, starting at 1. |
| `prev` | The `hash` of the entry before it. The first entry uses 64 zeros. |
| `hash` | The entry’s fingerprint, described below. |

Whoever keeps the log chooses the IDs for people, organizations and systems, such as `C-041` or `bb2s`. The format has no directory of names.

### Fingerprints

To compute `hash`, write the entry without its `hash` field as JSON, with every object’s keys sorted and no spaces. The hash is the SHA-256 of that text in 64 lowercase hexadecimal characters. Editing, removing or moving any entry breaks every fingerprint after it. authorityy uses the same method, so either tool can check the other’s logs.

## Entry types

### `grant`: someone may act for a person

| Field | Meaning |
| --- | --- |
| `id` | Grant ID, unique in the log. |
| `actor` | Who may act, such as a parent or caregiver. |
| `subject` | The person they act for, usually a child. |
| `scopes` | What they may do, such as `apply`, `pickup`, `contact` or `emergency`. |
| `grantedBy` | Who gave the permission. |
| `source` | Where it came from, such as a signup form or a referral. |
| `proof` | `required` or `not_required`. When required, the grant counts only after a `proof` entry. |
| `expires` | Optional end date and time. |

### `proof`: someone checked a document

| Field | Meaning |
| --- | --- |
| `grant` | The grant this proof supports. |
| `evidence` | The kind of document checked, such as a birth certificate or a court order. Keep the document itself somewhere else. |
| `checkedBy` | The person who checked it. |

### `revoke`: a grant ends

| Field | Meaning |
| --- | --- |
| `grant` | The grant that ends. |
| `reason` | Optional. Why the grant ends. |

### `consent`: an agreement to share information

| Field | Meaning |
| --- | --- |
| `id` | Consent ID, unique in the log. |
| `subject` | The person the information is about. |
| `data` | The information covered, as a list of field names, such as `name`, `grade` or `attendance_hours`. |
| `recipients` | Who may receive it. |
| `purpose` | Why it’s shared. |
| `wording` | The exact words the person agreeing saw. |
| `requires` | The parties who must approve before sharing starts, such as `["family"]` or `["family", "provider"]`. |
| `expires` | Optional end date and time. |

A consent starts with no approvals. Each party in `requires` adds an `approve` entry.

### `approve`: one party agrees

| Field | Meaning |
| --- | --- |
| `consent` | The consent being approved. |
| `party` | Which required party this is, matching an item in `requires`. |

The entry’s `by` names the person who approved.

### `withdraw`: a party takes back consent

| Field | Meaning |
| --- | --- |
| `consent` | The consent being withdrawn. |
| `party` | Which party withdrew. |

Any required party may withdraw. Sharing stops at once. Every recipient that received information under this consent now owes a `confirm` entry.

### `confirm`: a recipient deleted its copies

| Field | Meaning |
| --- | --- |
| `consent` | The withdrawn consent. |
| `recipient` | The recipient confirming. |

### `decision`: an answer to a request

| Field | Meaning |
| --- | --- |
| `request` | The request, described below. |
| `answer` | `yes`, `no` or `not_confirmed`. |
| `rule` | The reason, in plain words. |
| `consent` | The consent the answer relied on, when there is one. |
| `grant` | The grant the answer relied on, when there is one. |

A request is one of two kinds:

- A data request asks to receive information: `{ "from", "subject", "data": [...], "purpose" }`.
- An action request asks whether an adult may act for a person, such as pick up a child: `{ "from", "subject", "action", "actor" }`.

## How requests are answered

A data request gets `yes` only when one consent meets every condition:

1. It’s about the request’s `subject`.
2. `recipients` includes the request’s `from`.
3. `data` includes every field requested.
4. Its `purpose` matches, when the request names one.
5. Every party in `requires` has approved.
6. No party has withdrawn it.
7. It hasn’t expired.

Otherwise the answer is `no`, and the rule gives the most specific reason. It names who withdrew the consent and when, when it expired, which party hasn’t approved, which field it doesn’t cover or that no consent covers that recipient. Dates in rules use AP style, such as Sept. 8, 2026.

An action request gets:

- `no` when the organization asking has no active consent for the subject. A program can ask only about children whose families share with it.
- `no` when no active grant gives the actor that scope.
- `not_confirmed` when the grant requires proof and no proof is on file.
- `yes` otherwise. The rule names the grant, who gave it, where it came from and who checked proof.

Whoever keeps the log can also set a policy that refuses some requests no matter what a consent says, such as any request from a donor database. A policy refusal is a `no`, and its rule is the policy’s reason.

## Withdrawals

When a consent is withdrawn, a recipient owes a `confirm` entry if at least one `yes` decision sent it information under that consent. A recipient that received nothing owes no confirmation.

A withdrawal stays open until every recipient that received information has confirmed.

## Checking a log

A log passes when every fingerprint matches, every `seq` follows the one before it and every entry follows the rules for the entries before it. Each `decision` must give the answer that the rules give for the log up to that entry.

## Versioning

Software that reads a log ignores fields it doesn’t know. A later version may add entry types. Software that finds an unknown type keeps it in the log and skips it when answering requests.
