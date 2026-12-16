#!/usr/bin/env node
// Command-line access to a ledger stored as a JSON Lines file.
import fs from "node:fs";
import { Ledger, LedgerError, type LedgerOptions } from "./ledger.js";
import type { Body, Request } from "./types.js";

const HELP = `kidpermissions: record consent to share information and answer requests with it.

Usage:
  kidpermissions verify  <log>                       Check fingerprints and replay every entry
  kidpermissions check   <log> --from ID --subject ID --data a,b [--purpose P]
  kidpermissions check   <log> --from ID --subject ID --action NAME --actor ID
  kidpermissions add     <log> <entry.json | ->      Add one entry after checking it
  kidpermissions about   <log> <subject>              List consents about a person
  kidpermissions receipt <log> <consent>              Show one consent in full
  kidpermissions open    <log>                        List withdrawals waiting on a recipient

Options:
  --record --by NAME   With check: record the answer in the log
  --at TIME            Answer as of this ISO 8601 time
  --policy FILE        JSON policy of requests to refuse
  --names FILE         JSON map of IDs to display names
  --json               Print JSON

Exit codes for check: 0 yes, 1 no, 2 not confirmed. Other commands: 0 success, 1 problems found.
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
      out(r, r.ok ? `OK: ${r.count} entries. Fingerprints match and every entry fits the ones before it.` : r.problems.join("\n"));
      return r.ok ? 0 : 1;
    }
    case "check": {
      const base = { from: String(opt.from ?? ""), subject: String(opt.subject ?? "") };
      if (!base.from || !base.subject) throw new LedgerError("check needs --from and --subject.");
      let req: Request;
      if (typeof opt.data === "string")
        req = { ...base, data: opt.data.split(",").map((s) => s.trim()).filter(Boolean), ...(typeof opt.purpose === "string" ? { purpose: opt.purpose } : {}) };
      else if (typeof opt.action === "string" && typeof opt.actor === "string")
        req = { ...base, action: opt.action, actor: opt.actor };
      else throw new LedgerError("check needs --data, or --action with --actor.");
      const at = typeof opt.at === "string" ? opt.at : undefined;
      let d;
      if (opt.record) {
        if (typeof opt.by !== "string") throw new LedgerError("--record needs --by.");
        d = ledger.decide(req, opt.by, at);
        save(file, ledger);
      } else d = ledger.check(req, at);
      out(d, `${d.answer.toUpperCase().replace("_", " ")}: ${d.rule}`);
      return d.answer === "yes" ? 0 : d.answer === "no" ? 1 : 2;
    }
    case "add": {
      if (!arg) throw new LedgerError("add needs a JSON file, or - to read standard input.");
      const e = ledger.append(readJson(arg) as Body);
      save(file, ledger);
      out(e, `Added entry ${e.seq}: ${e.type}.`);
      return 0;
    }
    case "about": {
      if (!arg) throw new LedgerError("about needs a subject ID.");
      const rows = ledger.consentsAbout(arg);
      out(
        rows,
        rows.length
          ? rows.map(({ consent: c, status }) => `${c.id}  ${status}  ${c.data.join(", ")} to ${c.recipients.join(", ")}`).join("\n")
          : `No consents about ${arg}.`,
      );
      return 0;
    }
    case "receipt": {
      if (!arg) throw new LedgerError("receipt needs a consent ID.");
      const r = ledger.receipt(arg);
      const c = r.consent;
      const lines = [
        `Consent ${c.id}: ${r.status}`,
        `About: ${c.subject}`,
        `Shares: ${c.data.join(", ")}`,
        `With: ${c.recipients.join(", ")}`,
        `Purpose: ${c.purpose}`,
        `Wording: ${c.wording}`,
        `Approvals: ${r.approvals.map((a) => `${a.party} by ${a.by} at ${a.at}`).join("; ") || "none"}`,
        r.waitingFor.length ? `Waiting for: ${r.waitingFor.join(", ")}` : "",
        r.withdrawn ? `Withdrawn by ${r.withdrawn.by} (${r.withdrawn.party}) at ${r.withdrawn.at}` : "",
        `Ends: ${c.expires ?? "when withdrawn"}`,
        ...r.notices.map((n) => `  ${n.recipient}: ${n.status.replace("_", " ")}${n.confirmedAt ? " at " + n.confirmedAt : ""}`),
      ].filter(Boolean);
      out(r, lines.join("\n"));
      return 0;
    }
    case "open": {
      const rows = ledger.openWithdrawals();
      out(
        rows,
        rows.length
          ? rows.map((w) => `${w.consent}  withdrawn ${w.withdrawnAt} by ${w.withdrawnBy}. Waiting on ${w.waitingOn.join(", ")}.`).join("\n")
          : "No withdrawals are waiting on a recipient.",
      );
      return rows.length ? 1 : 0;
    }
    default:
      throw new LedgerError(`Unknown command ${command}. Run kidpermissions --help.`);
  }
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(err instanceof LedgerError ? err.message : err);
  process.exitCode = 3;
}
