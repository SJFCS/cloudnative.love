import { BookOpenTextIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import type { ReadingStats } from "@/lib/reading-stats";

export function ReadingStatsBadge({
  stats,
  locale,
  className,
}: {
  stats: ReadingStats;
  locale: string;
  className?: string;
}) {
  const chinese = locale === "zh";
  const count = new Intl.NumberFormat(chinese ? "zh-CN" : "en-US").format(stats.words);
  const countLabel = chinese ? `${count} 字` : `${count} ${stats.words === 1 ? "word" : "words"}`;
  const timeLabel = chinese
    ? `${stats.minutes} 分钟阅读`
    : `${stats.minutes} min${stats.minutes === 1 ? "" : "s"} read`;

  return (
    <span
      title={
        chinese
          ? "中文字数按字符统计，代码块不计入字数"
          : "CJK characters count individually; code blocks are excluded from the word count"
      }
      className={cn("inline-flex items-center gap-1.5 text-xs text-fd-muted-foreground", className)}
    >
      <BookOpenTextIcon aria-hidden className="size-3.5 shrink-0" />
      <span>{countLabel}</span>
      <span aria-hidden>·</span>
      <span>{timeLabel}</span>
    </span>
  );
}
