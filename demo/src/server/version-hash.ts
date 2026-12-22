// Synchronous 128-bit record version token (`^v1:[0-9a-f]{32}$`, 35 chars) for optimistic concurrency checks.
// Changes deterministically whenever any stored field, repeater item, or belongs_to_many array changes.
import type { DemoStoredRecord } from "../industries/types";

function canonicalize(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean" || typeof value === "number") return JSON.stringify(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(",")}}`;
  }
  return "null";
}

function mix32(input: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = (h ^ (h >>> 16)) >>> 0;
  return h.toString(16).padStart(8, "0");
}

export function computeRecordVersion(panelId: string, resourceSlug: string, record: DemoStoredRecord): string {
  const payload = `tinoleaf:record-version:v1|${panelId}|${resourceSlug}|${record._key}|${canonicalize(record)}`;
  const a = mix32(payload, 0x811c9dc5);
  const b = mix32(payload, 0x9e3779b9);
  const c = mix32(payload, 0x85ebca6b);
  const d = mix32(payload, 0xc2b2ae35);
  return `v1:${a}${b}${c}${d}`;
}

export function isValidRecordVersionSyntax(token: unknown): token is string {
  return typeof token === "string" && /^v1:[0-9a-f]{32}$/.test(token);
}
