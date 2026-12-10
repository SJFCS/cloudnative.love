export interface ReadingStats {
  words: number;
  minutes: number;
}

export function readReadingStats(value: unknown): ReadingStats | null {
  if (typeof value !== "object" || value === null) return null;

  const stats = value as Partial<ReadingStats>;
  if (
    typeof stats.words !== "number" ||
    typeof stats.minutes !== "number" ||
    !Number.isFinite(stats.words) ||
    !Number.isFinite(stats.minutes)
  ) {
    return null;
  }

  return {
    words: Math.max(0, Math.round(stats.words)),
    minutes: Math.max(0, Math.round(stats.minutes)),
  };
}
