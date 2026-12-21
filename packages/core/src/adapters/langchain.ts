import type { SentinelRetriever } from "../retriever.js";
import type { Subject } from "../types.js";

/** Minimal shape LangChain.js (and most other RAG frameworks) expect from a Document. */
export interface LangChainDocument {
  pageContent: string;
  metadata: Record<string, unknown>;
}

export interface LangChainCompatibleRetriever {
  getRelevantDocuments(query: string): Promise<LangChainDocument[]>;
}

export interface ToLangChainRetrieverOptions {
  retriever: SentinelRetriever;
  subject: Subject;
  /** Must produce the same embedding space as the indexed column. */
  embedQuery: (text: string) => Promise<number[]>;
  topK?: number;
}

/**
 * Wraps a SentinelRetriever as a duck-typed LangChain.js retriever so it drops into
 * existing chains without pulling `langchain` in as a hard dependency of this package.
 */
export function toLangChainRetriever(options: ToLangChainRetrieverOptions): LangChainCompatibleRetriever {
  return {
    async getRelevantDocuments(query: string): Promise<LangChainDocument[]> {
      const embedding = await options.embedQuery(query);
      const result = await options.retriever.retrieve(options.subject, {
        text: query,
        embedding,
        topK: options.topK,
      });
      return result.chunks.map((chunk) => ({
        pageContent: chunk.content,
        metadata: { ...chunk.metadata, id: chunk.id, sensitivity: chunk.sensitivity, score: chunk.score },
      }));
    },
  };
}
