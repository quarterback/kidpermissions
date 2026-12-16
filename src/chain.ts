// Hash-chained log entries. The scheme matches authorityy's chain.js: sorted-key
// JSON, SHA-256 as lowercase hex, 64 zeros before the first entry. A log written
// by either tool passes the other's check.
import { sha256Hex } from "./sha256.js";

export const GENESIS = "0".repeat(64);

/** JSON with sorted keys and no spaces, so the same entry always hashes the same way. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonical(obj[k])).join(",") + "}";
}

export function entryHash(entry: Record<string, unknown>): string {
  const { hash: _drop, ...rest } = entry;
  return sha256Hex(canonical(rest));
}

export interface Linked {
  seq: number;
  prev: string;
  hash: string;
}

/** Add seq, prev and hash to a new entry that follows `last`. */
export function link<T extends object>(body: T, last?: Linked): T & Linked {
  const draft = { ...body, seq: last ? last.seq + 1 : 1, prev: last ? last.hash : GENESIS };
  return { ...draft, hash: entryHash(draft as Record<string, unknown>) };
}

export interface ChainReport {
  ok: boolean;
  count: number;
  problems: string[];
  head?: string;
}

export function verifyChain(entries: Array<Record<string, unknown>>): ChainReport {
  const problems: string[] = [];
  let prev = GENESIS;
  entries.forEach((e, i) => {
    const where = `Entry ${i + 1}`;
    if (e.seq !== i + 1) problems.push(`${where} has number ${String(e.seq)}; expected ${i + 1}. An entry was removed or reordered.`);
    if (e.prev !== prev) problems.push(`${where} doesn’t point at the entry before it. The history was changed.`);
    if (e.hash !== entryHash(e)) problems.push(`${where} doesn’t match its own fingerprint. Its contents were edited.`);
    prev = String(e.hash);
  });
  const last = entries[entries.length - 1];
  return { ok: problems.length === 0, count: entries.length, problems, head: last ? String(last.hash) : undefined };
}
