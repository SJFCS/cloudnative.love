import { Clock3Icon, GitCommitHorizontalIcon, SquarePenIcon } from "lucide-react";
import { getGitFileInfo } from "@/lib/git-file-info";
import type { GitHubContentSource } from "@/lib/github";

const dateFormatters = {
  zh: new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeZone: "UTC" }),
  en: new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }),
};

export function PageGitInfo({
  absolutePath,
  locale,
  source,
}: {
  absolutePath: string | undefined;
  locale: string;
  source: GitHubContentSource;
}) {
  const info = getGitFileInfo(absolutePath, source);
  if (!info) return null;

  const chinese = locale === "zh";
  const labels = chinese
    ? {
        edit: "在 GitHub 编辑",
        updated: "更新于",
        commit: "查看提交",
      }
    : {
        edit: "Edit on GitHub",
        updated: "Updated",
        commit: "View commit",
      };

  return (
    <div className="not-prose mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4 text-xs text-fd-muted-foreground">
      <a
        href={info.editUrl}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex items-center gap-1.5 font-medium text-fd-foreground/80 transition-colors hover:text-fd-primary"
      >
        <SquarePenIcon aria-hidden className="size-3.5 shrink-0" />
        {labels.edit}
      </a>
      {info.date && (
        <span className="inline-flex items-center gap-1.5 sm:ms-auto">
          <Clock3Icon aria-hidden className="size-3.5 shrink-0" />
          {labels.updated} {formatCommitDate(info.date, chinese ? "zh" : "en")}
        </span>
      )}
      {info.hash && info.shortHash && info.commitUrl && (
        <a
          href={info.commitUrl}
          target="_blank"
          rel="noreferrer noopener"
          aria-label={`${labels.commit} ${info.shortHash}`}
          title={info.hash}
          className="inline-flex items-center gap-1.5 font-mono text-fd-foreground/70 transition-colors hover:text-fd-primary"
        >
          <GitCommitHorizontalIcon aria-hidden className="size-3.5 shrink-0" />
          {info.shortHash}
        </a>
      )}
    </div>
  );
}

function formatCommitDate(value: string, locale: keyof typeof dateFormatters) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;

  return dateFormatters[locale].format(new Date(Date.UTC(year, month - 1, day)));
}
