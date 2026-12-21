import type { AuditSink, Chunk, RetrievalQuery, Subject } from "./types.js";
import { applySensitivityGuard } from "./guard.js";
import { hashQuery } from "./audit.js";
import { PgRetriever, type PgRetrieverOptions } from "./adapters/pg.js";

export interface SentinelRetrieverOptions {
  backend: PgRetrieverOptions;
  auditSink?: AuditSink;
}

export interface RetrievalResult {
  /** Chunks the subject is cleared to see, ranked by similarity. */
  chunks: Chunk[];
  /** Chunks that matched the query but were withheld by the sensitivity guard. */
  blocked: Chunk[];
  mixedSensitivity: boolean;
}

export class SentinelRetriever {
  private readonly backend: PgRetriever;
  private readonly auditSink?: AuditSink;

  constructor(options: SentinelRetrieverOptions) {
    this.backend = new PgRetriever(options.backend);
    this.auditSink = options.auditSink;
  }

  async retrieve(subject: Subject, query: RetrievalQuery): Promise<RetrievalResult> {
    const start = Date.now();
    const rows = await this.backend.retrieve(subject, query);
    const { allowed, blocked, mixedSensitivity } = applySensitivityGuard(rows, subject);

    await this.auditSink?.record({
      timestamp: new Date().toISOString(),
      subjectId: subject.id,
      tenantId: subject.tenantId,
      queryHash: hashQuery(query.text),
      mode: this.backend.mode,
      returnedChunkIds: allowed.map((chunk) => chunk.id),
      blockedChunkIds: blocked.map((chunk) => chunk.id),
      latencyMs: Date.now() - start,
    });

    return { chunks: allowed, blocked, mixedSensitivity };
  }
}

export function createRetriever(options: SentinelRetrieverOptions): SentinelRetriever {
  return new SentinelRetriever(options);
}
