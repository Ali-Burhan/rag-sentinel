export type SensitivityLevel = "public" | "internal" | "confidential" | "restricted";

export interface Subject {
  /** Stable identifier for the requesting principal (user, service account, etc). */
  id: string;
  tenantId?: string;
  roles: string[];
  /** Arbitrary attributes a PolicyFn may key off (department, region, project ids, ...). */
  attributes?: Record<string, unknown>;
  /** Maximum sensitivity level this subject may see. Defaults to "public" if omitted. */
  clearance?: SensitivityLevel;
}

export interface Chunk {
  id: string;
  content: string;
  metadata: Record<string, unknown>;
  sensitivity?: SensitivityLevel;
  /** Similarity score from the vector search (higher is more similar), when available. */
  score?: number;
}

export interface RetrievalQuery {
  /** Raw query text, used for audit hashing and (optionally) re-embedding upstream. */
  text: string;
  /** Pre-computed query embedding, same dimensionality as the indexed column. */
  embedding: number[];
  topK?: number;
}

/** A parameterized SQL fragment: `sql` uses $1, $2... referring to `params` positionally. */
export interface SqlPredicate {
  sql: string;
  params: unknown[];
}

/** Builds the WHERE-clause predicate for a given subject. Never trust string concatenation here. */
export type PolicyFn = (subject: Subject) => SqlPredicate;

export interface AuditEvent {
  timestamp: string;
  subjectId: string;
  tenantId?: string;
  queryHash: string;
  mode: "rls" | "policy";
  returnedChunkIds: string[];
  blockedChunkIds: string[];
  latencyMs: number;
}

export interface AuditSink {
  record(event: AuditEvent): void | Promise<void>;
}
