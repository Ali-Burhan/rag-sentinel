export const EMBEDDING_DIM = 64;

function hashToken(token: string): number {
  let hash = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Deterministic bag-of-hashed-words embedding so the demo runs with zero API keys.
 * This is NOT a real embedding model — swap in OpenAI/Anthropic/local embeddings
 * for anything beyond this demo. rag-sentinel itself is embedding-agnostic; it
 * takes a vector in and never computes one.
 */
export function embed(text: string): number[] {
  const vector = new Array(EMBEDDING_DIM).fill(0) as number[];
  const tokens = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  for (const token of tokens) {
    vector[hashToken(token) % EMBEDDING_DIM] += 1;
  }
  const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vector.map((v) => v / norm);
}
