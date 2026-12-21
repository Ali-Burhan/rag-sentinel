import type { Chunk, Subject } from "./types.js";
import { isWithinClearance } from "./policy.js";

export interface GuardResult {
  allowed: Chunk[];
  blocked: Chunk[];
  /** True when the allowed set spans more than one sensitivity level — a signal worth logging or prompting around. */
  mixedSensitivity: boolean;
}

/**
 * Defense-in-depth: re-checks each chunk's sensitivity against the subject's clearance
 * after retrieval, independent of whatever SQL-level filtering already ran. A chunk
 * that reaches this guard without a sensitivity label is treated as "public".
 */
export function applySensitivityGuard(chunks: Chunk[], subject: Subject): GuardResult {
  const clearance = subject.clearance ?? "public";
  const allowed: Chunk[] = [];
  const blocked: Chunk[] = [];

  for (const chunk of chunks) {
    const level = chunk.sensitivity ?? "public";
    if (isWithinClearance(level, clearance)) {
      allowed.push(chunk);
    } else {
      blocked.push(chunk);
    }
  }

  const distinctLevels = new Set(allowed.map((chunk) => chunk.sensitivity ?? "public"));
  return { allowed, blocked, mixedSensitivity: distinctLevels.size > 1 };
}
