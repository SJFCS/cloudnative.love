import { minreadMdast } from "minread/remark";
import type { ReadingStats } from "../reading-stats";

interface MdxFile {
  data: {
    "mdx-export"?: unknown;
  };
}

export function remarkReadingStats() {
  return (tree: unknown, file: unknown) => {
    if (!isMdxFile(file)) return;

    const result = minreadMdast(tree);
    const stats: ReadingStats = {
      words: Math.max(0, Math.round(result.words)),
      minutes: result.minutes > 0 ? Math.max(1, Math.ceil(result.minutes)) : 0,
    };

    const exports = Array.isArray(file.data["mdx-export"]) ? file.data["mdx-export"] : [];
    exports.push({ name: "readingStats", value: stats });
    file.data["mdx-export"] = exports;
  };
}

function isMdxFile(value: unknown): value is MdxFile {
  return (
    typeof value === "object" &&
    value !== null &&
    "data" in value &&
    typeof value.data === "object" &&
    value.data !== null
  );
}
