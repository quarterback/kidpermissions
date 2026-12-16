#!/usr/bin/env node
// Command-line access to a ledger stored as a JSON Lines file.
import fs from "node:fs";
import { Ledger, LedgerError, type LedgerOptions } from "./ledger.js";
import { apDateTime } from "./format.js";
import type { Body, Request } from "./types.js";

const HELP = `kidpermissions records who may share information about a child and answers requests to share it.

Usage:
  kidpermissions verify  <log>             Check that no entry was edited, removed or moved
  kidpermissions check   <log> --from ID --subject ID --data name,grade [--purpose TEXT]
  kidpermissions check   <log> --from ID --subject ID --action pickup --actor ID
  kidpermissions add     <log> <file.json>   Add one entry. Use - to read from standard input.
  kidpermissions about   <log> <subject>     List the consents about a person
  kidpermissions receipt <log> <consent>     Show one consent in full
  kidpermissions open    <log>               List withdrawals still waiting on a recipient

Options:
  --record --by NAME   With check, add the answer to the log
  --at TIME            Answer as of this time (ISO 8601)
  --policy FILE        Requests to refuse, as JSON
  --names FILE         Display names for IDs, as JSON
  --json               Print JSON

check exits with 0 for yes, 1 for no and 2 for not confirmed.
open exits with 1 when a withdrawal is waiting. verify exits with 1 when it finds a problem.
`;

function parse(argv: string[]) {
  const pos: string[] = [];
  const opt: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (["record", "json", "help"].includes(key) || next === undefined || next.startsWith("--")) opt[key] = true;
      else {
        opt[key] = next;
        i++;
      }
    } else pos.push(a);
  }
  return { pos, opt };
}

function readJson(file: string) {
  try {
    return JSON.parse(fs.readFileSync(file === "-" ? 0 : file, "utf8"));
  } catch (err) {
    throw new LedgerError(`Couldn’t read ${file === "-" ? "standard input" : file} as JSON: ${(err as Error).message}`);
  }
}

function open(file: string, opt: Record<string, string | boolean>): Ledger {
  const options: LedgerOptions = {};
  if (typeof opt.policy === "string") options.policy = readJson(opt.policy);
  if (typeof opt.names === "string") options.names = readJson(opt.names);
  if (!fs.existsSync(file)) return new Ledger([], options);
  return Ledger.fromJSONL(fs.readFileSync(file, "utf8"), options);
}

function save(file: string, ledger: Ledger) {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, ledger.toJSONL());
  fs.renameSync(tmp, file);
}

function main(argv: string[]): number {
  const { pos, opt } = parse(argv);
  const [command, file, arg] = pos;
  const out = (value: unknown, text: string) => console.log(opt.json ? JSON.stringify(value, null, 2) : text);
  if (!command || opt.help || command === "help") {
    console.log(HELP);
    return 0;
  }
  if (!file) throw new LedgerError("Name the log file.");
  const ledger = open(file, opt);

  switch (command) {
    case "verify": {
      const r = ledger.verify();
      out(r, r.ok ? `No problems found in ${r.count} entries.` : r.problems.join("\n"));
      return r.ok ? 0 : 1;
    }
    case "check": {
      const base = { from: String(opt.from ?? ""), subject: String(opt.subject ?? "") };
      if (!base.from || !base.subject) throw new LedgerError("Add --from and --subject to check a request.");
      let req: Request;
      if (typeof opt.data === "string")
        req = { ...base, data: opt.data.split(",").map((s) => s.trim()).filter(Boolean), ...(typeof opt.purpose === "string" ? { purpose: opt.purpose } : {}) };
      else if (typeof opt.action === "string" && typeof opt.actor === "string")
        req = { ...base, action: opt.action, actor: opt.actor };
      else throw new LedgerError("Add --data, or --action and --actor, to check a request.");
      const at = typeof opt.at === "string" ? opt.at : undefined;
      let d;
      if (opt.record) {
        if (typeof opt.by !== "string") throw new LedgerError("Add --by NAME to record the answer.");
        d = ledger.decide(req, opt.by, at);
        save(file, ledger);
      } else d = ledger.check(req, at);
      out(d, `${d.answer.toUpperCase().replace("_", " ")}: ${d.rule}`);
      return d.answer === "yes" ? 0 : d.answer === "no" ? 1 : 2;
    }
    case "add": {
      if (!arg) throw new LedgerError("Name a JSON file to add, or use - to read from standard input.");
      const e = ledger.append(readJson(arg) as Body);
      save(file, ledger);
      out(e, `Added entry ${e.seq} (${e.type}).`);
      return 0;
    }
    case "about": {
      if (!arg) throw new LedgerError("Name the person’s ID.");
      const rows = ledger.consentsAbout(arg);
      out(
        rows,
        rows.length
          ? rows.map(({ consent: c, status }) => `${c.id}: ${status}. ${c.data.join(", ")} to ${c.recipients.map((x) => ledger.name(x)).join(", ")}`).join("\n")
          : `No consents about ${arg}.`,
      );
      return 0;
    }
    case "receipt": {
      if (!arg) throw new LedgerError("Name the consent ID.");
      const r = ledger.receipt(arg);
      const c = r.consent;
      const lines = [
        `Consent ${c.id}: ${r.status}`,
        `About: ${ledger.name(c.subject)}`,
        `Shares: ${c.data.join(", ")}`,
        `With: ${c.recipients.map((x) => ledger.name(x)).join(", ")}`,
        `Purpose: ${c.purpose}`,
        `Wording: ${c.wording}`,
        `Approved: ${r.approvals.map((a) => `${ledger.name(a.party)}, by ${ledger.name(a.by)}, ${apDateTime(a.at)}`).join("; ") || "not yet"}`,
        r.waitingFor.length ? `Waiting for: ${r.waitingFor.join(", ")}` : "",
        r.withdrawn ? `Withdrawn: ${ledger.name(r.withdrawn.party)}, by ${ledger.name(r.withdrawn.by)}, ${apDateTime(r.withdrawn.at)}` : "",
        `Ends: ${c.expires ? apDateTime(c.expires) : "when someone withdraws it"}`,
        ...r.notices.map((n) => `  ${ledger.name(n.recipient)}: ${n.status === "received" ? "received information, deletion not confirmed" : n.status === "confirmed" ? "confirmed deletion " + apDateTime(n.confirmedAt!) : "received nothing"}`),
      ].filter(Boolean);
      out(r, lines.join("\n"));
      return 0;
    }
    case "open": {
      const rows = ledger.openWithdrawals();
      out(
        rows,
        rows.length
          ? rows.map((w) => `${w.consent}: ${ledger.name(w.withdrawnBy)} withdrew it ${apDateTime(w.withdrawnAt)}. Waiting on ${w.waitingOn.map((x) => ledger.name(x)).join(", ")} to confirm deletion.`).join("\n")
          : "No withdrawals are waiting on a recipient.",
      );
      return rows.length ? 1 : 0;
    }
    default:
      throw new LedgerError(`${command} isn’t a command. Run kidpermissions --help to see the commands.`);
  }
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(err instanceof LedgerError ? err.message : err);
  process.exitCode = 3;
}
