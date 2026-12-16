// A ledger of grants, proof, consent and the decisions made with them.
// Entries are only ever added. Every answer is computed from the entries, so
// replaying the same log always gives the same answers.
import { link, verifyChain, type ChainReport } from "./chain.js";
import { apDate } from "./format.js";
import type {
  ActionRequest,
  Body,
  ConsentEntry,
  ConsentStatus,
  DataRequest,
  Decision,
  DecisionEntry,
  Entry,
  GrantEntry,
  Policy,
  ProofEntry,
  Receipt,
  RecipientNotice,
  Request,
} from "./types.js";

export interface LedgerOptions {
  /** Requests to refuse whatever the consent says. */
  policy?: Policy;
  /** Display names for IDs, used in the reasons the ledger gives. */
  names?: Record<string, string>;
  /** Clock for entries that leave out `at`. Defaults to the system clock. */
  clock?: () => Date;
}

type Moment = Date | string;

const isData = (r: Request): r is DataRequest => Array.isArray((r as DataRequest).data);
const day = apDate;
/** A date with no time ends at the close of that day, UTC. */
const endOf = (value: string) => Date.parse(value.length === 10 ? value + "T23:59:59.999Z" : value);
const ms = (when: Moment) => (typeof when === "string" ? Date.parse(when) : when.getTime());
const list = (items: string[]) =>
  items.length <= 1 ? items.join("") : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];

export class LedgerError extends Error {}

export class Ledger {
  readonly entries: Entry[] = [];
  private readonly policy: Policy;
  private readonly names: Record<string, string>;
  private readonly clock: () => Date;

  constructor(entries: Entry[] = [], options: LedgerOptions = {}) {
    this.policy = options.policy ?? {};
    this.names = options.names ?? {};
    this.clock = options.clock ?? (() => new Date());
    this.entries.push(...entries);
  }

  static fromJSONL(text: string, options?: LedgerOptions): Ledger {
    const entries = text
      .split(/\r?\n/)
      .filter((line) => line.trim() !== "")
      .map((line, i) => {
        try {
          return JSON.parse(line) as Entry;
        } catch {
          throw new LedgerError(`Line ${i + 1} isn’t valid JSON.`);
        }
      });
    return new Ledger(entries, options);
  }

  toJSONL(): string {
    return this.entries.map((e) => JSON.stringify(e)).join("\n") + (this.entries.length ? "\n" : "");
  }

  /** The display name for an ID, or the ID when it has none. */
  name(id: string): string {
    return this.names[id] ?? id;
  }

  // ---- Lookups -------------------------------------------------------------

  private of<T extends Entry["type"]>(type: T): Array<Extract<Entry, { type: T }>> {
    return this.entries.filter((e) => e.type === type) as Array<Extract<Entry, { type: T }>>;
  }

  grant(id: string) {
    return this.of("grant").find((g) => g.id === id);
  }
  consent(id: string) {
    return this.of("consent").find((c) => c.id === id);
  }
  private proofFor(grantId: string) {
    return this.of("proof").find((p) => p.grant === grantId);
  }
  private revocationOf(grantId: string) {
    return this.of("revoke").find((r) => r.grant === grantId);
  }
  private approvalsOf(consentId: string) {
    return this.of("approve").filter((a) => a.consent === consentId);
  }
  private withdrawalOf(consentId: string) {
    return this.of("withdraw").find((w) => w.consent === consentId);
  }

  /** Where a consent stands at a given moment. */
  status(consentId: string, now: Moment = this.clock()): ConsentStatus {
    const c = this.consent(consentId);
    if (!c) throw new LedgerError(`No consent with ID ${consentId}.`);
    if (this.withdrawalOf(consentId)) return "withdrawn";
    if (c.expires && endOf(c.expires) < ms(now)) return "expired";
    const approved = new Set(this.approvalsOf(consentId).map((a) => a.party));
    return c.requires.every((p) => approved.has(p)) ? "active" : "waiting";
  }

  /** Consents about a person, newest first, with where each stands. */
  consentsAbout(subject: string, now: Moment = this.clock()) {
    return this.of("consent")
      .filter((c) => c.subject === subject)
      .reverse()
      .map((c) => ({ consent: c, status: this.status(c.id, now) }));
  }

  /** Grants for an actor and subject, with whether proof is on file and whether each still counts. */
  authority(actor: string, subject: string, now: Moment = this.clock()) {
    return this.of("grant")
      .filter((g) => g.actor === actor && g.subject === subject)
      .map((g) => {
        const proof = this.proofFor(g.id);
        const revoked = this.revocationOf(g.id);
        const expired = !!g.expires && endOf(g.expires) < ms(now);
        return {
          grant: g,
          proof,
          revoked,
          expired,
          counts: !revoked && !expired && (g.proof === "not_required" || !!proof),
        };
      });
  }

  /** Recipients that received information under a consent, from the yes decisions that relied on it. */
  private received(consentId: string): Set<string> {
    return new Set(
      this.of("decision")
        .filter((d) => d.consent === consentId && d.answer === "yes" && isData(d.request))
        .map((d) => d.request.from),
    );
  }

  /** The full record of one consent: wording, approvals, withdrawal and each recipient’s status. */
  receipt(consentId: string, now: Moment = this.clock()): Receipt {
    const c = this.consent(consentId);
    if (!c) throw new LedgerError(`No consent with ID ${consentId}.`);
    const approvals = this.approvalsOf(consentId).map((a) => ({ party: a.party, by: a.by, at: a.at }));
    const done = new Set(approvals.map((a) => a.party));
    const w = this.withdrawalOf(consentId);
    const got = this.received(consentId);
    const confirms = this.of("confirm").filter((x) => x.consent === consentId);
    const notices: RecipientNotice[] = c.recipients.map((r) => {
      const confirm = confirms.find((x) => x.recipient === r);
      if (confirm) return { recipient: r, status: "confirmed", confirmedAt: confirm.at, confirmedBy: confirm.by };
      return { recipient: r, status: got.has(r) ? "received" : "nothing_sent" };
    });
    return {
      consent: c,
      status: this.status(consentId, now),
      approvals,
      waitingFor: c.requires.filter((p) => !done.has(p)),
      withdrawn: w ? { party: w.party, by: w.by, at: w.at } : undefined,
      notices,
    };
  }

  /** Withdrawals still waiting on a recipient to confirm it deleted its copies. */
  openWithdrawals() {
    return this.of("withdraw")
      .map((w) => ({
        consent: w.consent,
        withdrawnAt: w.at,
        withdrawnBy: w.by,
        waitingOn: this.receipt(w.consent).notices.filter((n) => n.status === "received").map((n) => n.recipient),
      }))
      .filter((x) => x.waitingOn.length > 0);
  }

  // ---- Answering requests --------------------------------------------------

  private refused(req: Request): string | undefined {
    const fields = isData(req) ? req.data : undefined;
    const rule = (this.policy.never ?? []).find(
      (r) =>
        r.recipients.includes(req.from) &&
        (!r.data || (fields ? fields.some((f) => r.data!.includes(f)) : false)),
    );
    return rule?.reason;
  }

  /** Answer a request without recording it. */
  check(req: Request, now: Moment = this.clock()): Decision {
    const policy = this.refused(req);
    if (policy) return { request: req, answer: "no", rule: policy };
    return isData(req) ? this.checkData(req, now) : this.checkAction(req, now);
  }

  private describe(c: ConsentEntry): string {
    const approvals = this.approvalsOf(c.id);
    const who = list([...new Set(approvals.map((a) => this.name(a.by)))]);
    const when = approvals.length ? day(approvals[approvals.length - 1].at) : day((c as Entry).at);
    return `Consent ${c.id} allows this. ${who} approved it ${when}. ${c.expires ? "It ends " + day(c.expires) : "It lasts until someone withdraws it"}.`;
  }

  private checkData(req: DataRequest, now: Moment): Decision {
    const from = this.name(req.from);
    const subject = this.name(req.subject);
    const mine = this.of("consent").filter((c) => c.subject === req.subject && c.recipients.includes(req.from));
    if (!mine.length)
      return { request: req, answer: "no", rule: `No consent covers sharing ${subject}’s information with ${from}.` };

    const covers = (c: ConsentEntry) => req.data.every((f) => c.data.includes(f));
    const fits = (c: ConsentEntry) => !req.purpose || !c.purpose || c.purpose === req.purpose;
    const usable = mine.filter((c) => covers(c) && fits(c));

    if (!usable.length) {
      const best = [...mine].sort(
        (a, b) => req.data.filter((f) => b.data.includes(f)).length - req.data.filter((f) => a.data.includes(f)).length,
      )[0];
      if (!covers(best)) {
        const missing = req.data.filter((f) => !best.data.includes(f));
        return { request: req, answer: "no", rule: `Consent ${best.id} doesn’t cover ${list(missing)}.`, consent: best.id };
      }
      return {
        request: req,
        answer: "no",
        rule: `Consent ${best.id} allows sharing for ${best.purpose} only.`,
        consent: best.id,
      };
    }

    const active = usable.find((c) => this.status(c.id, now) === "active");
    if (active) return { request: req, answer: "yes", rule: this.describe(active), consent: active.id };

    const latest = usable[usable.length - 1];
    const state = this.status(latest.id, now);
    if (state === "withdrawn") {
      const w = this.withdrawalOf(latest.id)!;
      return { request: req, answer: "no", rule: `${this.name(w.by)} withdrew consent ${latest.id} ${day(w.at)}.`, consent: latest.id };
    }
    if (state === "expired")
      return { request: req, answer: "no", rule: `Consent ${latest.id} ended ${day(latest.expires!)}.`, consent: latest.id };
    const waiting = this.receipt(latest.id, now).waitingFor.map((p) => this.name(p));
    return { request: req, answer: "no", rule: `Consent ${latest.id} is waiting for approval from ${list(waiting)}.`, consent: latest.id };
  }

  private checkAction(req: ActionRequest, now: Moment): Decision {
    const from = this.name(req.from);
    const subject = this.name(req.subject);
    const actor = this.name(req.actor);
    const linked = this.of("consent").some(
      (c) => c.subject === req.subject && c.recipients.includes(req.from) && this.status(c.id, now) === "active",
    );
    if (!linked)
      return {
        request: req,
        answer: "no",
        rule: `${from} has no active consent for ${subject}.`,
      };

    const grants = this.authority(req.actor, req.subject, now).filter((a) => a.grant.scopes.includes(req.action));
    const live = grants.filter((a) => !a.revoked && !a.expired);
    if (!live.length) {
      const ended = grants.find((a) => a.revoked);
      if (ended)
        return {
          request: req,
          answer: "no",
          rule: `${this.name(ended.revoked!.by)} revoked grant ${ended.grant.id} ${day(ended.revoked!.at)}.`,
          grant: ended.grant.id,
        };
      return { request: req, answer: "no", rule: `${actor} doesn’t have ${req.action} permission for ${subject}.` };
    }
    const ok = live.find((a) => a.counts);
    if (!ok) {
      const g = live[0].grant;
      return {
        request: req,
        answer: "not_confirmed",
        rule: `No one has checked proof that ${actor} can act for ${subject}. The permission came from ${g.source}.`,
        grant: g.id,
      };
    }
    const g = ok.grant;
    const proof = ok.proof
      ? ` ${this.name(ok.proof.checkedBy)} checked proof ${day(ok.proof.at)}: ${ok.proof.evidence}.`
      : "";
    return {
      request: req,
      answer: "yes",
      rule: `Grant ${g.id} allows this. ${this.name(g.grantedBy)} gave it through ${g.source}.${proof}`,
      grant: g.id,
    };
  }

  /** Answer a request and record the answer. */
  decide(req: Request, by: string, at?: string): DecisionEntry & Entry {
    const now = at ?? this.clock().toISOString();
    const d = this.check(req, now);
    return this.append({ type: "decision", by, at: now, ...d }) as DecisionEntry & Entry;
  }

  // ---- Recording -----------------------------------------------------------

  /** Check an entry against the log, then add it. Throws LedgerError when it doesn’t fit. */
  append(body: Body): Entry {
    this.validate(body);
    const at = body.at ?? this.clock().toISOString();
    const entry = link({ ...body, at }, this.entries[this.entries.length - 1]) as Entry;
    this.entries.push(entry);
    return entry;
  }

  private validate(b: Body): void {
    const need = (ok: unknown, message: string) => {
      if (!ok) throw new LedgerError(message);
    };
    need(typeof b.by === "string" && b.by.length > 0, "Every entry needs `by`, the person or system that recorded it.");
    switch (b.type) {
      case "grant":
        need(b.id && !this.grant(b.id), `Grant ID ${b.id} is missing or already used.`);
        need(b.actor && b.subject && b.grantedBy && b.source, "A grant needs actor, subject, grantedBy and source.");
        need(Array.isArray(b.scopes) && b.scopes.length, "A grant needs at least one scope.");
        need(b.proof === "required" || b.proof === "not_required", "Set a grant’s `proof` to `required` or `not_required`.");
        return;
      case "proof": {
        const g = this.grant(b.grant);
        need(g, `No grant with ID ${b.grant}.`);
        need(!this.proofFor(b.grant), `Grant ${b.grant} already has proof on file.`);
        need(b.evidence && b.checkedBy, "Proof needs evidence and checkedBy.");
        return;
      }
      case "revoke":
        need(this.grant(b.grant), `No grant with ID ${b.grant}.`);
        need(!this.revocationOf(b.grant), `Grant ${b.grant} was already revoked.`);
        return;
      case "consent":
        need(b.id && !this.consent(b.id), `Consent ID ${b.id} is missing or already used.`);
        need(b.subject && b.purpose && b.wording, "A consent needs subject, purpose and wording.");
        need(Array.isArray(b.data) && b.data.length, "A consent needs at least one data field.");
        need(Array.isArray(b.recipients) && b.recipients.length, "A consent needs at least one recipient.");
        need(Array.isArray(b.requires) && b.requires.length, "A consent needs at least one party in `requires`.");
        return;
      case "approve": {
        const c = this.consent(b.consent);
        need(c, `No consent with ID ${b.consent}.`);
        need(c!.requires.includes(b.party), `${b.party} isn’t a required party for consent ${b.consent}.`);
        need(!this.withdrawalOf(b.consent), `Consent ${b.consent} was withdrawn. Add a new consent instead.`);
        need(!this.approvalsOf(b.consent).some((a) => a.party === b.party), `${b.party} already approved consent ${b.consent}.`);
        return;
      }
      case "withdraw": {
        const c = this.consent(b.consent);
        need(c, `No consent with ID ${b.consent}.`);
        need(c!.requires.includes(b.party), `${b.party} isn’t a party to consent ${b.consent}.`);
        need(!this.withdrawalOf(b.consent), `Consent ${b.consent} was already withdrawn.`);
        return;
      }
      case "confirm": {
        need(this.withdrawalOf(b.consent), `Consent ${b.consent} hasn’t been withdrawn.`);
        const n = this.receipt(b.consent).notices.find((x) => x.recipient === b.recipient);
        need(n, `${b.recipient} isn’t a recipient of consent ${b.consent}.`);
        need(n!.status === "received", n!.status === "confirmed" ? `${b.recipient} already confirmed.` : `${b.recipient} never received anything under consent ${b.consent}.`);
        return;
      }
      case "decision":
        need(b.request && b.answer && b.rule, "A decision needs request, answer and rule.");
        return;
      default:
        throw new LedgerError(`Unknown entry type ${(b as { type: string }).type}.`);
    }
  }

  /** Check the chain, then replay every entry against the rules. */
  verify(): ChainReport {
    const report = verifyChain(this.entries as unknown as Array<Record<string, unknown>>);
    const replay = new Ledger([], { policy: this.policy, names: this.names });
    this.entries.forEach((e, i) => {
      const { seq: _s, prev: _p, hash: _h, ...body } = e;
      try {
        if (e.type === "decision") {
          // A recorded answer has to match what the rules give for the log up to that point.
          const again = replay.check(e.request, e.at);
          if (again.answer !== e.answer)
            report.problems.push(
              `Entry ${i + 1} records the answer ${e.answer}. The entries before it give ${again.answer}: ${again.rule}`,
            );
        }
        if (["grant", "proof", "revoke", "consent", "approve", "withdraw", "confirm", "decision"].includes(e.type))
          replay.append(body as Body);
        else replay.entries.push(e);
      } catch (err) {
        report.problems.push(`Entry ${i + 1} (${e.type}) breaks a rule: ${(err as Error).message}`);
        replay.entries.push(e);
      }
    });
    report.ok = report.problems.length === 0;
    return report;
  }
}

export type { GrantEntry, ProofEntry };
