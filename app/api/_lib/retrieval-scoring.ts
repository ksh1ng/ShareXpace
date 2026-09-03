const STOP_WORDS = new Set(["a", "an", "and", "are", "best", "do", "for", "how", "i", "is", "of", "our", "the", "to", "we", "what", "which", "with"]);

export const SYNONYMS: Record<string, string> = {
  affordable: "moderate",
  eight: "8",
  five: "5",
  four: "4",
  jr: "rail",
  nine: "9",
  one: "1",
  railway: "rail",
  seven: "7",
  six: "6",
  ten: "10",
  three: "3",
  ticket: "pass",
  tickets: "pass",
  train: "rail",
  trains: "rail",
  travelling: "travel",
  two: "2",
};

function terms(value: string) {
  return new Set(value.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean).map((term) => SYNONYMS[term] ?? term).filter((term) => !STOP_WORDS.has(term)));
}

export function lexicalSimilarity(left: string, right: string) {
  const a = terms(left);
  const b = terms(right);
  if (!a.size || !b.size) return 0;
  const intersection = [...a].filter((term) => b.has(term)).length;
  return Math.min(0.98, (intersection / Math.min(a.size, b.size)) * 0.82 + (intersection / new Set([...a, ...b]).size) * 0.18);
}

function clamp(value: number) {
  return Math.max(0, Math.min(1, value));
}

export function recencyScore(createdAt: string, now = Date.now(), halfLifeDays = 30) {
  const age = Math.max(0, now - new Date(createdAt).getTime());
  if (!Number.isFinite(age)) return 0;
  return Math.exp(-Math.LN2 * age / (halfLifeDays * 86_400_000));
}

export function hybridMemoryScore(input: {
  semantic: number;
  lexical: number;
  entity?: number;
  confidence?: number;
  importance?: number;
  createdAt: string;
  now?: number;
}) {
  const relevance = clamp(input.semantic) * 0.68 + clamp(input.lexical) * 0.22 + clamp(input.entity ?? 0) * 0.1;
  const quality = clamp(input.confidence ?? 0.7) * 0.6 + clamp(input.importance ?? 0.5) * 0.4;
  const recency = recencyScore(input.createdAt, input.now);
  // Relevance remains dominant so existing cache thresholds retain their
  // meaning; memory quality and recency only rerank otherwise similar records.
  return clamp(relevance * (0.82 + quality * 0.13 + recency * 0.05));
}
