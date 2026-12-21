import { createHash } from "node:crypto";
import type { AuditEvent, AuditSink } from "./types.js";

/** Short, non-reversible fingerprint of query text for audit logs — never log raw query text by default. */
export function hashQuery(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

export const consoleAuditSink: AuditSink = {
  record(event) {
    console.log("[rag-sentinel:audit]", JSON.stringify(event));
  },
};

/** Handy for tests and demos — collects events in memory instead of printing or shipping them. */
export class InMemoryAuditSink implements AuditSink {
  readonly events: AuditEvent[] = [];

  record(event: AuditEvent): void {
    this.events.push(event);
  }
}
