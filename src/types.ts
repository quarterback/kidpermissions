// Entry and request shapes for the kidpermissions/0.1 record format. See SPEC.md.

export const FORMAT = "kidpermissions/0.1";

interface Base {
  /** When it happened, ISO 8601 in UTC. Filled in when left out. */
  at?: string;
  /** Who recorded it. */
  by: string;
}

export interface GrantEntry extends Base {
  type: "grant";
  id: string;
  actor: string;
  subject: string;
  scopes: string[];
  grantedBy: string;
  source: string;
  proof: "required" | "not_required";
  expires?: string;
}
export interface ProofEntry extends Base {
  type: "proof";
  grant: string;
  evidence: string;
  checkedBy: string;
}
export interface RevokeEntry extends Base {
  type: "revoke";
  grant: string;
  reason?: string;
}
export interface ConsentEntry extends Base {
  type: "consent";
  id: string;
  subject: string;
  data: string[];
  recipients: string[];
  purpose: string;
  wording: string;
  requires: string[];
  expires?: string;
}
export interface ApproveEntry extends Base {
  type: "approve";
  consent: string;
  party: string;
}
export interface WithdrawEntry extends Base {
  type: "withdraw";
  consent: string;
  party: string;
}
export interface ConfirmEntry extends Base {
  type: "confirm";
  consent: string;
  recipient: string;
}

export interface DataRequest {
  from: string;
  subject: string;
  data: string[];
  purpose?: string;
}
export interface ActionRequest {
  from: string;
  subject: string;
  action: string;
  actor: string;
}
export type Request = DataRequest | ActionRequest;

export type Answer = "yes" | "no" | "not_confirmed";

export interface Decision {
  request: Request;
  answer: Answer;
  rule: string;
  consent?: string;
  grant?: string;
}
export interface DecisionEntry extends Base, Decision {
  type: "decision";
}

export type Body =
  | GrantEntry
  | ProofEntry
  | RevokeEntry
  | ConsentEntry
  | ApproveEntry
  | WithdrawEntry
  | ConfirmEntry
  | DecisionEntry;

/** An entry as stored: its body plus its place in the chain. */
export type Entry = Body & { at: string; seq: number; prev: string; hash: string };

/** Requests a ledger refuses whatever the consent says. */
export interface PolicyRule {
  /** Recipients this rule covers. */
  recipients: string[];
  /** Fields it covers. Leave out to cover every field and every action. */
  data?: string[];
  /** Plain words, shown as the reason for the refusal. */
  reason: string;
}
export interface Policy {
  never?: PolicyRule[];
}

export type ConsentStatus = "waiting" | "active" | "withdrawn" | "expired";

export interface RecipientNotice {
  recipient: string;
  /** received: got information and owes a confirmation. confirmed: deleted its copies. nothing_sent: never received any. */
  status: "received" | "confirmed" | "nothing_sent";
  confirmedAt?: string;
  confirmedBy?: string;
}

export interface Receipt {
  consent: ConsentEntry & { at: string };
  status: ConsentStatus;
  approvals: Array<{ party: string; by: string; at: string }>;
  waitingFor: string[];
  withdrawn?: { party: string; by: string; at: string };
  notices: RecipientNotice[];
}
