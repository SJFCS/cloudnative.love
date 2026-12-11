export interface ReadingStats {
  words: number;
  minutes: number;
}

export function formatReadingWordCount(words: number, locale: string): string {
  const chinese = locale === "zh";
  const count = new Intl.NumberFormat(chinese ? "zh-CN" : "en-US").format(words);
  return chinese ? `${count} 字` : `${count} ${words === 1 ? "word" : "words"}`;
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
