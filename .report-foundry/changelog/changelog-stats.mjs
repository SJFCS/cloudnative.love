#!/usr/bin/env node

/**
 * 从 git-cliff 的 JSON 上下文生成单个版本的统计 SVG，并可把统计卡嵌入 CHANGELOG。
 *
 * 数据流：
 *   命令行参数 -> readArgs()
 *   git-cliff --context -> loadContext()（只取返回数组中的第一个 release）
 *   release -> collectStats()（归一化为模板可直接使用的扁平统计对象）
 *   SVG 模板 + stats -> renderSvg()（替换 {{TOKEN}} 占位符）
 *   stats -> embedStats()（可选，仅处理已发布 tag）
 *
 * 关键口径：
 *   - 提交数、贡献者数、问题链接数和 conventional 比例都基于当前 release 的 commits。
 *   - 代码增删行数和变更文件数来自每个 commit 的 statistics，再在版本级别求和。
 *   - 时间戳沿用 git-cliff 的 Unix 秒；只有展示日期和计算发布间隔时才转换为本地 Date。
 *   - 所有 SVG 文本都必须先转义 XML；由代码拼接出来的 SVG 片段则直接作为模板内容注入。
 *
 * 模板契约：
 *   - 模板占位符只匹配 {{大写字母、数字、下划线}}。
 *   - 出现 replacements 中不存在的 token 时会立即报错，避免生成带未替换占位符的 SVG。
 *   - 布局常量对应 CHANGELOG/assets/release-stats-template.svg 的固定画布坐标系。
 *
 * 脚本默认以仓库根目录为工作目录解析路径，但所有 git 命令都显式传入 cwd=ROOT_DIR，
 * 因此从仓库外调用时，相对路径参数仍然相对于仓库根目录，而不是当前 shell 目录。
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// 本文件位于 <repo>/.report-foundry/changelog/，向上两层正好是仓库根目录。
// 先通过 import.meta.url 取得模块自身的绝对路径，避免依赖启动脚本时的 process.cwd()。
const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DEFAULT_CONFIG = resolve(ROOT_DIR, ".cliff.toml");
const DEFAULT_TEMPLATE = resolve(ROOT_DIR, "CHANGELOG/assets/release-stats-template.svg");

/**
 * 打印命令行帮助。
 *
 * 帮助文本同时充当参数速查表；真正的默认值和互斥校验仍以 readArgs() 为准。
 */
function printHelp() {
  console.log(`Usage:
  .report-foundry/changelog/changelog-stats.mjs --latest [options]
  .report-foundry/changelog/changelog-stats.mjs --tag v1.2.3 --range v1.2.2..v1.2.3 [options]

Options:
  --latest            Use the latest tagged release
  --unreleased        Use commits after the latest tag
  --tag <tag>         Override the version used in the SVG
  --range <range>     Git range passed to git-cliff (for example v1.2.2..v1.2.3)
  --config <path>     git-cliff config (default: .cliff.toml)
  --template <path>   SVG template (default: CHANGELOG/assets/release-stats-template.svg)
  --output <path>     Output SVG (default: CHANGELOG/assets/stats/CHANGELOG-<version>.svg)
  --embed <path>      Insert or refresh the stats card in a CHANGELOG Markdown file
  --online            Allow git-cliff to query the remote provider
  -h, --help          Show this help
`);
}

/**
 * 解析并校验命令行参数。
 *
 * 支持三类版本选择方式：
 *   - --latest：由 git-cliff 决定最新 tag；
 *   - --unreleased：统计最新 tag 之后的提交；
 *   - --range：直接传入任意 git range。
 *
 * 除 --help 外，配置、模板、输出和嵌入路径都会相对仓库根目录解析。这样无论用户在
 * 哪个目录执行脚本，结果都写到仓库内，而不会意外依赖当前工作目录。
 *
 * @param {string[]} argv 已去掉 node 可执行文件和脚本路径的参数列表
 * @returns {object} 包含默认值且已经过互斥与存在性校验的选项对象
 */
function readArgs(argv) {
  // 集中声明默认值，后续每个分支只覆盖用户显式提供的字段。
  const options = {
    config: DEFAULT_CONFIG,
    embed: "",
    latest: false,
    online: false,
    output: "",
    range: "",
    tag: "",
    template: DEFAULT_TEMPLATE,
    unreleased: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    // 读取需要跟随一个值的参数。以 "--" 开头的值被视为缺失，避免把下一个选项误当参数值。
    // index 在这里前移一格，外层 for 循环结束时的自增会继续处理下一个独立选项。
    const nextValue = () => {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`Missing value for ${arg}`);
      }
      index += 1;
      return value;
    };

    switch (arg) {
      case "--latest":
        options.latest = true;
        break;
      case "--unreleased":
        options.unreleased = true;
        break;
      case "--online":
        options.online = true;
        break;
      case "--tag":
        options.tag = nextValue();
        break;
      case "--range":
        options.range = nextValue();
        break;
      case "--config":
        options.config = resolve(ROOT_DIR, nextValue());
        break;
      case "--template":
        options.template = resolve(ROOT_DIR, nextValue());
        break;
      case "--output":
        options.output = resolve(ROOT_DIR, nextValue());
        break;
      case "--embed":
        options.embed = resolve(ROOT_DIR, nextValue());
        break;
      case "-h":
      case "--help": {
        printHelp();
        // --help 是唯一允许在没有版本选择参数时退出的路径，成功退出码为 0。
        process.exit(0);
        break;
      }
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  // --latest 和 --unreleased 表达的是两种互斥的“起始边界”，无法同时成立。
  if (options.latest && options.unreleased) {
    throw new Error("--latest and --unreleased cannot be used together");
  }
  // 必须提供一种版本范围来源；仅给 --tag 不足以确定要统计哪些提交。
  if (!options.latest && !options.unreleased && !options.range) {
    throw new Error("Choose --latest, --unreleased, or provide --range");
  }
  // 配置和模板是生成 SVG 的必需输入，提前检查可以把错误定位到参数阶段。
  if (options.config && !existsSync(options.config)) {
    throw new Error(`Config not found: ${options.config}`);
  }
  if (!existsSync(options.template)) {
    throw new Error(`Template not found: ${options.template}`);
  }

  return options;
}

/**
 * 推断并规范化 GitHub 仓库地址。
 *
 * 优先级：
 *   1. CHANGELOG_REPO 环境变量（适合 CI 或没有 origin 的环境）；
 *   2. `git remote get-url origin`。
 *
 * 常见 remote 写法会转换为浏览器可访问的 https 形式：
 *   git@github.com:owner/repo.git -> https://github.com/owner/repo
 *   https://github.com/owner/repo.git -> https://github.com/owner/repo
 *
 * 非 GitHub 地址不会被拒绝，而是尽量去掉末尾斜杠和 .git；真正的 GitHub 专用限制
 * 只出现在需要构造 raw 图片链接的 embedStats() 中。
 *
 * @returns {string} 去掉末尾斜杠和 .git 后缀的仓库 URL
 */
function repositoryUrl() {
  // 环境变量既支持 CI 注入，也支持脚本在非 origin 仓库中运行。
  let remote = process.env.CHANGELOG_REPO?.trim() || "";
  if (!remote) {
    remote = execFileSync("git", ["remote", "get-url", "origin"], {
      cwd: ROOT_DIR,
      encoding: "utf8",
    }).trim();
  }

  // SSH 的短格式（scp-like）并不是 URL，需要显式转换为 GitHub HTTPS 地址。
  const scpMatch = remote.match(/^git@github\.com:(.+?)(?:\.git)?$/);
  if (scpMatch) {
    return `https://github.com/${scpMatch[1].replace(/\.git$/, "")}`;
  }

  // 保留原有 HTTPS 形式，只统一去掉可能存在的 .git 后缀。
  const httpMatch = remote.match(/^https:\/\/github\.com\/(.+?)(?:\.git)?$/);
  if (httpMatch) {
    return `https://github.com/${httpMatch[1].replace(/\.git$/, "")}`;
  }

  // 其他协议或托管平台按“尽量可用”处理，不在此处强制退出。
  return remote.replace(/\/$/, "").replace(/\.git$/, "");
}

/**
 * 调用 git-cliff 获取结构化 changelog 上下文。
 *
 * --context 让 git-cliff 输出 JSON，而不是渲染后的 Markdown。默认追加 --offline，
 * 防止普通生成流程因网络或远端 API 不可用而失败；--online 才允许远端查询。
 *
 * 参数组合规则：
 *   - --latest 本身已经指定版本边界，不再追加 --unreleased 或 --tag；
 *   - --unreleased 和 --tag 可以与 --range 组合，--range 作为位置参数传给 git-cliff；
 *   - --tag 只影响版本标签/模板内容，不单独定义提交范围。
 *
 * git-cliff 的 context 输出是一个 release 数组；当前命令每次只生成一个版本，
 * 因此数组应当恰好有一个元素。这里主动校验空结果，避免后续访问 undefined。
 *
 * @param {object} options readArgs() 返回的选项
 * @returns {object} 第一个 release 的 git-cliff 上下文对象
 */
function loadContext(options) {
  const args = ["--context", "--config", options.config];

  // 默认不访问远端；需要 GitHub 贡献者/关联信息时由调用方显式传入 --online。
  if (!options.online) {
    args.push("--offline");
  }
  if (options.latest) {
    args.push("--latest");
  } else {
    if (options.unreleased) {
      args.push("--unreleased");
    }
    if (options.tag) {
      args.push("--tag", options.tag);
    }
  }
  if (options.range) {
    args.push(options.range);
  }

  let output;
  try {
    // 使用 execFileSync 而不是 shell 字符串，避免 tag/range 中的 shell 元字符被解释。
    output = execFileSync("git-cliff", args, {
      cwd: ROOT_DIR,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    // git-cliff 的实际诊断在 stderr，先原样转发，再抛出对用户更友好的高层错误。
    const stderr = error.stderr?.toString().trim();
    if (stderr) {
      console.error(stderr);
    }
    throw new Error("git-cliff could not produce a changelog context");
  }

  const context = JSON.parse(output);
  if (!Array.isArray(context) || context.length === 0) {
    throw new Error("git-cliff returned an empty changelog context");
  }
  return context[0];
}

/**
 * 转义插入 XML 文本节点或属性值的动态字符串。
 *
 * 不能把该函数应用到已经构造好的 SVG 片段（例如 renderChurnBar 的返回值），否则
 * `<rect>` 等标签会被当作普通文本转义。调用方必须区分“文本值”和“可信 SVG 片段”。
 *
 * @param {unknown} value 任意待转义值
 * @returns {string} 可安全放入 XML 文本/属性的字符串
 */
function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * 按 en-US 规则输出千分位数字，保证不同机器的 locale 不会改变 SVG 文案。
 *
 * @param {number} value 待格式化数字
 * @returns {string} 带逗号分隔符的展示文本
 */
function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(value);
}

/**
 * 输出带符号的净值。
 *
 * 负号使用排版用减号 U+2212，而不是 ASCII 连字符，以便与统计卡中的增删行样式一致。
 *
 * @param {number} value 正数、负数或零
 * @returns {string} 例如 "+12"、"−3" 或 "0"
 */
function formatSigned(value) {
  if (value > 0) return `+${formatNumber(value)}`;
  if (value < 0) return `−${formatNumber(Math.abs(value))}`;
  return "0";
}

/**
 * 清理 git-cliff 分组名，得到适合放进图例的纯文本标签。
 *
 * .cliff.toml 中的分组通常形如 "✨ Features"。这里去掉开头的 emoji、变体选择符和
 * 空白，然后折叠中间连续空白。空值或清理后为空时统一回退为 "Other"，确保 Map 的
 * 键和颜色判断始终有值。
 *
 * @param {unknown} value git-cliff commit.group
 * @returns {string} 去除前导图形符号后的分组名
 */
function cleanGroupName(value) {
  const label = String(value ?? "Other")
    .replace(/^(?:\p{Extended_Pictographic}|\uFE0F|\s)+/u, "")
    .replace(/\s+/g, " ")
    .trim();
  return label || "Other";
}

/**
 * 根据分组语义选择固定颜色。
 *
 * 匹配使用不区分大小写的英文关键词，因此依赖 .cliff.toml 中稳定的英文分组名；
 * 未识别的分组回退为中性灰蓝色，而明确的 Other 使用更浅的灰色。
 *
 * @param {string} label 已清理的分组名
 * @returns {string} SVG 可用的十六进制颜色
 */
function groupColor(label) {
  if (/feature/i.test(label)) return "#22d3ee";
  if (/fix|bug/i.test(label)) return "#fb7185";
  if (/doc/i.test(label)) return "#a78bfa";
  if (/refactor|refactoring/i.test(label)) return "#60a5fa";
  if (/perf/i.test(label)) return "#fbbf24";
  if (/test/i.test(label)) return "#34d399";
  if (/security/i.test(label)) return "#f97316";
  if (/revert/i.test(label)) return "#f472b6";
  if (/chore|misc/i.test(label)) return "#64748b";
  if (/^other$/i.test(label)) return "#cbd5e1";
  return "#94a3b8";
}

/**
 * 将文本截断到指定显示长度，超长时用省略号替换最后一个字符。
 *
 * @param {string} value 原文本
 * @param {number} length 包含省略号在内的最大长度
 * @returns {string} 不超长的展示文本
 */
function truncate(value, length) {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

/**
 * 把 git-cliff 分组名映射为图例中的短标签。
 *
 * bug/fix 优先于其他规则，因为 "Bug Fixes" 同时包含可用于分类的关键词。未命中
 * 已知类型的标签会走 truncate()，以防图例文字挤压相邻列。
 *
 * @param {string} label 已清理的分组名
 * @returns {string} 图例短标签
 */
function legendLabel(label) {
  if (/bug|fix/i.test(label)) return "Fixes";
  if (/doc/i.test(label)) return "Docs";
  if (/feature/i.test(label)) return "Features";
  if (/refactor/i.test(label)) return "Refactor";
  if (/chore|misc/i.test(label)) return "Chores";
  if (/test/i.test(label)) return "Tests";
  if (/perf/i.test(label)) return "Perf";
  return truncate(label, 12);
}

/**
 * 计算版本状态徽标。
 *
 * 优先级为：存在 breaking change > 预发布版本 > 稳定版本。预发布判断以版本字符串
 * 中是否含 "-" 为准，例如 v1.2.3-rc.1；这一规则与语义化版本的常见写法一致。
 *
 * @param {string} displayVersion 展示用版本号
 * @param {number} breaking breaking change 数量
 * @returns {{color: string, label: string}} 徽标颜色和文字
 */
function releaseStatus(displayVersion, breaking) {
  if (breaking) return { color: "#fb7185", label: "BREAKING" };
  if (/-/.test(displayVersion)) return { color: "#fbbf24", label: "PRE-RELEASE" };
  return { color: "#34d399", label: "STABLE" };
}

/**
 * 计算右上角状态徽标的右对齐布局。
 *
 * 模板画布固定为 1200×400，右边界是 1146。这里用近似字符宽度估算文字尺寸，
 * 不依赖运行时字体测量，从而保证同一版本在 CI 和本地生成完全一致的 SVG。
 *
 * 宽度包含起始缩进、文字估算宽度和右侧内边距；x 再由右边界反推，使徽标贴右。
 *
 * @param {string} label 状态文字
 * @returns {{dotX: number, textX: number, width: number, x: number}} 徽标坐标
 */
function statusLayout(label) {
  const rightEdge = 1146;
  const horizontalPadding = 18;
  const textStart = 30;
  const glyphWidth = 10 * 0.602;
  const letterSpacing = 1.35;
  const textWidth = label.length * glyphWidth + Math.max(0, label.length - 1) * letterSpacing;
  const width = Math.ceil(textStart + textWidth + horizontalPadding);
  const x = rightEdge - width;

  return {
    dotX: x + 18,
    textX: x + textStart,
    width,
    x,
  };
}

/**
 * 计算右下角“新增 / 删除 / 净值”文本的横向布局。
 *
 * 这块区域从 x=810 延伸到 x=1130，右侧还要为 "NET <值>" 预留空间。数字位数
 * 可能很大，因此先按 22px 字号估算总宽度；如果超出可用区域，就按相同比例缩小
 * 正文字号，避免文本穿过左边界或覆盖 NET 标签。
 *
 * 所有返回的坐标/字号都以两位小数字符串返回，直接进入 SVG 模板。monospace 字体
 * 的宽度仍使用近似 glyphRatio，目的是生成稳定、可预测的布局，而不是做精确排版。
 *
 * @param {object} stats collectStats() 的统计对象
 * @returns {object} 删除值起点、斜杠位置及各文本字号
 */
function churnLayout(stats) {
  const startX = 810;
  const rightEdge = 1130;
  const groupGap = 12;
  const netLabelWidth = 26;
  const slashGap = 5;
  const valueFontSize = 22;
  const netScale = 0.85;
  const glyphRatio = 0.602;
  const additions = `+${formatNumber(stats.additions)}`;
  const deletions = `−${formatNumber(stats.deletions)}`;
  const net = formatSigned(stats.net);
  const textWidth = (value, fontSize) => [...value].length * fontSize * glyphRatio;
  const available = rightEdge - startX - slashGap * 2 - netLabelWidth - groupGap;
  const scaledGlyphWidth =
    textWidth(additions, valueFontSize) +
    textWidth("/", valueFontSize) +
    textWidth(deletions, valueFontSize) +
    textWidth(net, valueFontSize * netScale);
  const scale = Math.min(1, available / scaledGlyphWidth);
  const valueSize = valueFontSize * scale;
  const additionsWidth = textWidth(additions, valueSize);
  const slashWidth = textWidth("/", valueSize);
  const slashX = startX + additionsWidth + slashGap;
  const deletionsX = slashX + slashWidth + slashGap;

  return {
    deletionsX: deletionsX.toFixed(2),
    netFontSize: (valueSize * netScale).toFixed(2),
    slashFontSize: (valueSize * 0.82).toFixed(2),
    slashX: slashX.toFixed(2),
    valueFontSize: valueSize.toFixed(2),
  };
}

/**
 * 渲染新增/删除行数比例条。
 *
 * 两个数值同时大于 0 时保留 2px 间隔，避免绿/红两段直接相接；只有一种变更时
 * 占满整条。总数为 0 时绘制模板背景色作为空轨道。
 *
 * 返回值是可信的 SVG `<rect>` 片段，会作为 {{CHURN_BAR}} 原样插入模板，
 * 因此不经过 escapeXml()。
 *
 * @param {object} stats collectStats() 的统计对象
 * @returns {string} 一个或多个 SVG rect 的串联结果
 */
function renderChurnBar(stats) {
  const additions = stats.additions;
  const deletions = stats.deletions;
  const total = additions + deletions;
  const barWidth = 320;
  const gap = additions > 0 && deletions > 0 ? 2 : 0;

  if (total === 0) {
    return '<rect x="810" y="336" width="320" height="5" fill="#30363d"/>';
  }

  const fillWidth = barWidth - gap;
  const additionsWidth = fillWidth * (additions / total);
  const deletionsWidth = fillWidth - additionsWidth;
  const segments = [];

  if (additions > 0) {
    segments.push(
      `<rect x="810" y="336" width="${additionsWidth.toFixed(2)}" height="5" fill="#3fb950"/>`,
    );
  }
  if (deletions > 0) {
    segments.push(
      `<rect x="${(810 + additionsWidth + gap).toFixed(2)}" y="336" width="${deletionsWidth.toFixed(2)}" height="5" fill="#f85149"/>`,
    );
  }

  return segments.join("");
}

/**
 * 计算增删比例条下方的百分比文案和删除侧圆点位置。
 *
 * 百分比以新增行数 + 删除行数为分母；总数为 0 时两者都显示 0.0%。删除文案使用
 * 右对齐文本，圆点则根据估算文本宽度向左偏移，确保它与文案起点保持固定间距。
 *
 * @param {object} stats collectStats() 的统计对象
 * @returns {{additions: string, deletions: string, deletionsDotX: string}} 展示数据
 */
function churnPercentages(stats) {
  const total = stats.additions + stats.deletions;
  const additions = total ? (stats.additions / total) * 100 : 0;
  const deletions = total ? 100 - additions : 0;
  const deletionsLabel = `${deletions.toFixed(1)}% deletions`;
  const glyphRatio = 0.52;
  const fontSize = 8.5;
  const dotGap = 7;
  const deletionsDotX = 1130 - [...deletionsLabel].length * fontSize * glyphRatio - dotGap;

  return {
    additions: `${additions.toFixed(1)}% additions`,
    deletions: deletionsLabel,
    deletionsDotX: deletionsDotX.toFixed(2),
  };
}

/**
 * 将数字和单位组成英文单复数文案。
 *
 * @param {number} value 数值
 * @param {string} unit 单数形式的单位
 * @returns {string} 例如 "1 day" 或 "3 days"
 */
function formatDuration(value, unit) {
  return `${value} ${unit}${value === 1 ? "" : "s"}`;
}

/**
 * 计算版本时间窗口的展示文本。
 *
 * 优先读取 git-cliff 的 statistics：
 *   - days_passed_since_last_release；
 *   - 若不存在，再使用 commits_timespan。
 *
 * 如果上下文同时提供了 previous.timestamp，则进一步用当前 release 与该时间戳
 * 的实际差值修正短周期展示：
 *   - 满 24 小时：显示天数，优先采用 git-cliff 给出的 days 值；
 *   - 不足 1 小时：显示分钟，最少为 1；
 *   - 其余情况：显示小时。
 *
 * 没有前一个版本时间戳时，只能信任 git-cliff 的天数；没有大于 0 的天数则显示
 * "same day"。这使一天内多次发布也能看出间隔，而不是全部写成 "0 days"。
 *
 * @param {object} statistics git-cliff release.statistics
 * @param {object} release git-cliff release
 * @param {number} timestamp 当前 release 的 Unix 秒时间戳
 * @returns {string} 人类可读的时间窗口
 */
function releaseWindow(statistics, release, timestamp) {
  const days = statistics.days_passed_since_last_release ?? statistics.commits_timespan ?? 0;
  const previousTimestamp = release.previous?.timestamp;
  if (previousTimestamp && timestamp >= previousTimestamp) {
    const elapsed = timestamp - previousTimestamp;
    if (elapsed >= 24 * 60 * 60) {
      return formatDuration(days || Math.ceil(elapsed / (24 * 60 * 60)), "day");
    }

    const minutes = Math.round(elapsed / 60);
    if (minutes < 60) {
      return formatDuration(Math.max(1, minutes), "minute");
    }

    return formatDuration(Math.round(elapsed / (60 * 60)), "hour");
  }

  return days > 0 ? formatDuration(days, "day") : "same day";
}

/**
 * 将 git-cliff release 上下文转换为固定的模板统计对象。
 *
 * 设计原则是“有结构化统计就优先使用，没有则从 commits 回退计算”：
 *   - commits：优先 statistics.commit_count，缺失时数 commits 数组；
 *   - additions/deletions/files：逐 commit 汇总 statistics，避免依赖顶层字段；
 *   - contributors：从 commits 的 GitHub 用户名、邮箱、姓名依次回退后去重；
 *   - issueRefs：从 commit.links 中解析 issue 编号，没有编号时用链接本身兜底；
 *   - conventionalPercent：用 git-cliff 标记的 conventional 布尔值四舍五入到整数。
 *
 * 注意这些口径与 GitHub 页面的“仓库总贡献者”不完全相同：这里只统计当前 release
 * 范围内出现过的提交者，且不额外调用远端 API。文件数也是每个 commit 变更文件数的
 * 求和，同一文件在多个 commit 中被修改会被重复计数。
 *
 * 版本相关字段：
 *   - isUnreleased 由 --unreleased 或“没有 release.version”决定；
 *   - displayVersion 允许用 --tag 覆盖展示名称，但不改变 git-cliff 选的提交范围；
 *   - normalizedVersion 去掉前导 v，并让未发布版本固定为 "unreleased"，用于输出文件名。
 *
 * 分组行按提交数降序排列，数量相同时按标签字典序，保证输出可复现。
 *
 * @param {object} release git-cliff 返回的单个 release 上下文
 * @param {object} options readArgs() 返回的选项
 * @returns {object} renderSvg() 和 embedStats() 共用的扁平统计对象
 */
function collectStats(release, options) {
  const commits = release.commits ?? [];
  const statistics = release.statistics ?? {};
  // Map 保存每个清理后分组的提交数；用 Map 而不是普通对象可避免特殊分组名触发原型键冲突。
  const groups = new Map();
  // Set 用于去重：同一贡献者可能以 username、email 或 name 出现在不同 commit 中。
  const contributors = new Set();
  // 同一个 issue 可能在多个 commit 中被引用，展示数量按去重后的引用计。
  const issueRefs = new Set();

  for (const commit of commits) {
    const label = cleanGroupName(commit.group);
    groups.set(label, (groups.get(label) ?? 0) + 1);

    // 贡献者标识按“最稳定且最可读”的顺序回退；最后使用固定字符串，避免 undefined 进入 Set。
    const contributor =
      commit.github?.username || commit.author?.email || commit.author?.name || "unknown";
    contributors.add(contributor);

    // issue 链接的 href 通常以 /issues/123 结尾；仅有 "#123" 文本时也能提取。
    // 若链接格式不受支持，则退化为完整链接字符串，至少保证去重行为仍然成立。
    for (const link of commit.links ?? []) {
      const match = String(link.href ?? link.text ?? "").match(/(?:issues\/|#)(\d+)/);
      issueRefs.add(match?.[1] ?? link.href ?? link.text);
    }
  }

  const groupRows = [...groups.entries()]
    .map(([label, count]) => ({ count, label }))
    .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label));
  const breaking = commits.filter((commit) => commit.breaking).length;

  // git-cliff 的 commit.statistics 描述单个提交的 diff；版本行数需要自行求和。
  // 缺失字段按 0 处理，使部分离线上下文仍能生成统计卡。
  const additions = commits.reduce(
    (total, commit) => total + (commit.statistics?.additions ?? 0),
    0,
  );
  const deletions = commits.reduce(
    (total, commit) => total + (commit.statistics?.deletions ?? 0),
    0,
  );
  const net = additions - deletions;
  const files = commits.reduce(
    (total, commit) => total + (commit.statistics?.files_changed ?? 0),
    0,
  );
  const conventional = commits.filter((commit) => commit.conventional).length;
  const conventionalPercent = commits.length
    ? Math.round((conventional / commits.length) * 100)
    : 0;

  // git-cliff 的 timestamp 是 Unix 秒；转换为 Date 后再生成 ISO 日期。
  const timestamp = release.timestamp ? new Date(release.timestamp * 1000) : new Date();
  const releaseDate = timestamp.toISOString().slice(0, 10);
  const previousVersion = release.previous?.version ?? "";
  const isUnreleased = options.unreleased || !release.version;
  const displayVersion = options.tag || release.version || "Unreleased";

  // 文件名不保留 v 前缀，和 .cliff.toml、changelog-gen.sh 的约定保持一致。
  const normalizedVersion = isUnreleased ? "unreleased" : displayVersion.replace(/^v/, "");
  const status = releaseStatus(displayVersion, breaking);
  const windowText = releaseWindow(statistics, release, timestamp.getTime() / 1000);

  return {
    additions,
    breaking,
    commits: statistics.commit_count ?? commits.length,
    conventionalPercent,
    contributors: contributors.size,
    deletions,
    displayVersion,
    files,
    groupRows,
    isUnreleased,
    issueRefs: issueRefs.size,
    net,
    normalizedVersion,
    previousVersion,
    releaseDate,
    status,
    windowText,
  };
}

/**
 * 渲染左下角的提交类型构成条和图例。
 *
 * 构成条最多保留前 7 个分组；第 8 个及之后会合并为 "Other"，避免颜色和提示信息
 * 无限增长。图例规则不同：分组多于 4 类时只展示前 3 类，否则展示前 4 类，剩余
 * 数量统一记为 "+N other"，以适配固定宽度画布。
 *
 * 每个色块都带 `<title>`，浏览器悬停时可看到原始分组名和提交数。标签文本经过
 * XML 转义；颜色由 groupColor() 产生，不允许外部输入直接拼入属性。
 *
 * @param {Array<{count: number, label: string}>} groups 已按数量降序的分组
 * @returns {{bar: string, legend: string}} 构成条和独立图例的 SVG 片段
 */
function renderComposition(groups) {
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  const barWidth = 688;

  // 空 release 仍绘制灰色轨道和 "no commits" 图例，保持卡片布局稳定。
  if (total === 0) {
    return {
      bar: '<rect x="70" y="314" width="688" height="12" fill="#334155"/>',
      legend:
        '<circle cx="74" cy="341" r="3.5" fill="#64748b"/><text x="85" y="345" fill="#94a3b8" font-size="10.5">no commits</text>',
    };
  }

  const visibleGroups =
    groups.length <= 7
      ? groups
      : [
          // 前 6 类保留各自颜色，其余类别合并成一个 Other 段。
          ...groups.slice(0, 6),
          {
            count: groups.slice(6).reduce((sum, group) => sum + group.count, 0),
            label: "Other",
          },
        ];

  let offset = 0;
  // 按提交数占比计算横向宽度；offset 累加前一段宽度，形成连续色带。
  const segments = visibleGroups
    .map((group) => {
      const width = (group.count / total) * barWidth;
      const x = 70 + offset;
      offset += width;
      return `<g><title>${escapeXml(group.label)}: ${group.count} commits</title><rect x="${x.toFixed(2)}" y="314" width="${width.toFixed(2)}" height="12" fill="${groupColor(group.label)}"/></g>`;
    })
    .join("");

  const legendGroups = groups.slice(0, groups.length > 4 ? 3 : 4);
  const extraCount = groups.slice(legendGroups.length).reduce((sum, group) => sum + group.count, 0);
  // 图例列距固定为 170px；短标签有助于避免相邻列文字重叠。
  const legendItems = legendGroups.map((group, index) => {
    const x = 74 + index * 170;
    return `<circle cx="${x}" cy="341" r="3.5" fill="${groupColor(group.label)}"/><text x="${x + 10}" y="345" fill="#94a3b8" font-size="9.5">${escapeXml(legendLabel(group.label))} ${group.count}</text>`;
  });

  if (extraCount > 0) {
    const x = 74 + legendGroups.length * 170;
    legendItems.push(
      `<circle cx="${x}" cy="341" r="3.5" fill="${groupColor("Other")}"/><text x="${x + 10}" y="345" fill="#94a3b8" font-size="9.5">+${extraCount} other</text>`,
    );
  }

  return { bar: segments, legend: legendItems.join("") };
}

/**
 * 将统计对象注入 SVG 模板。
 *
 * 除布局与已预渲染的 SVG 片段外，所有来自 git-cliff/命令行的文本都经过 escapeXml()。
 * 这既防止非法 XML，也避免提交分组、版本号或仓库名意外闭合元素。
 *
 * replacements 同时充当模板 token 白名单：模板引用了未知 token 时直接抛错，而不是
 * 在输出中留下 {{TOKEN}}。主流程还会在替换完成后做一次兜底检查。
 *
 * @param {string} template SVG 模板原文
 * @param {object} stats collectStats() 返回的统计对象
 * @returns {string} 已完成变量替换的 SVG 文本
 */
function renderSvg(template, stats) {
  const composition = renderComposition(stats.groupRows);
  const churn = churnLayout(stats);
  const churnPercent = churnPercentages(stats);
  const repository = repositoryUrl();
  const repositoryDisplay = repository.replace(/^https?:\/\//, "").replace(/\.git$/, "");
  const statusLayoutValues = statusLayout(stats.status.label);

  // 副标题根据“已发布/未发布”和“是否存在前一个版本”选择不同文案。
  const range = stats.isUnreleased
    ? stats.previousVersion
      ? `since ${stats.previousVersion}`
      : "unreleased changes"
    : stats.previousVersion
      ? `${stats.previousVersion} → ${stats.displayVersion}`
      : "initial release";

  // 供屏幕阅读器读取的完整摘要；拼接后再统一做 XML 转义。
  const a11y = [
    `${stats.displayVersion} release statistics.`,
    `${stats.commits} commits from ${stats.contributors} contributors.`,
    `${stats.issueRefs} linked issues and ${stats.breaking} breaking changes.`,
    `${formatNumber(stats.additions)} additions and ${formatNumber(stats.deletions)} deletions across ${formatNumber(stats.files)} changed files.`,
  ].join(" ");

  // 键名必须与模板中的占位符完全一致。值分为三类：
  //   1. 纯文本/数字 -> 需要 escapeXml()；
  //   2. 颜色、坐标、字号 -> 由本脚本生成，可直接写入属性；
  //   3. COMPOSITION_*、CHURN_BAR -> 已构造好的可信 SVG 片段。
  const replacements = {
    A11Y_DESC: escapeXml(a11y),
    ADDITIONS: formatNumber(stats.additions),
    BREAKING: formatNumber(stats.breaking),
    BREAKING_COLOR: stats.breaking > 0 ? "#fb7185" : "#34d399",
    CHURN_ADDITIONS_PERCENT: churnPercent.additions,
    CHURN_BAR: renderChurnBar(stats),
    CHURN_DELETIONS_PERCENT: churnPercent.deletions,
    CHURN_DELETIONS_DOT_X: churnPercent.deletionsDotX,
    CHURN_DELETIONS_X: churn.deletionsX,
    CHURN_FILES_TEXT: `${formatNumber(stats.files)} ${stats.files === 1 ? "file" : "files"} changed`,
    CHURN_NET_FONT_SIZE: churn.netFontSize,
    CHURN_SLASH_FONT_SIZE: churn.slashFontSize,
    CHURN_SLASH_X: churn.slashX,
    CHURN_VALUE_FONT_SIZE: churn.valueFontSize,
    COMMITS: formatNumber(stats.commits),
    COMPOSITION_BAR: composition.bar,
    COMPOSITION_LEGEND: composition.legend,
    CONTRIBUTORS: formatNumber(stats.contributors),
    CONVENTIONAL: `${stats.conventionalPercent}%`,
    DAYS_TEXT: stats.windowText,
    DELETIONS: formatNumber(stats.deletions),
    ISSUES: formatNumber(stats.issueRefs),
    NET: formatSigned(stats.net),
    NET_COLOR: stats.net > 0 ? "#3fb950" : stats.net < 0 ? "#f85149" : "#8b949e",
    PREVIOUS_RANGE: escapeXml(range),
    RELEASE_DATE: escapeXml(stats.isUnreleased ? "Unreleased" : stats.releaseDate),
    REPO_DISPLAY: escapeXml(repositoryDisplay),
    REPO_URL: escapeXml(repository),
    STATUS: stats.status.label,
    STATUS_BG: stats.breaking ? "#2a1620" : "#101f2a",
    STATUS_COLOR: stats.status.color,
    STATUS_DOT_X: statusLayoutValues.dotX,
    STATUS_TEXT_X: statusLayoutValues.textX,
    STATUS_WIDTH: statusLayoutValues.width,
    STATUS_X: statusLayoutValues.x,
    VERSION: escapeXml(stats.displayVersion),
  };

  // 使用单次正则替换实现模板渲染：只有大写 token 会被识别，普通文本中的花括号保持原样。
  // 未知 token 立即失败，避免模板和脚本悄悄漂移。
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, key) => {
    if (!(key in replacements)) {
      throw new Error(`Unknown template token: {{${key}}}`);
    }
    return replacements[key];
  });
}

/**
 * 在 CHANGELOG Markdown 中插入或刷新统计卡图片。
 *
 * 仅已发布版本会嵌入；未发布版本没有稳定的 release/tag 页面，因此直接返回 false。
 * 图片地址固定指向仓库 main 分支下的 assets/stats，这也意味着脚本假设统计 SVG 已随
 * 该文件一起提交到主分支。
 *
 * 行为：
 *   - 已存在 "[![Release statistics](" 行：原地更新（内容相同则不写文件）；
 *   - 不存在：插入到第一个二级发布标题 "## [" 之后；
 *   - 使用临时文件 + rename 覆盖，尽量让读取者只看到完整文件而不是半写入状态。
 *
 * @param {string} markdownPath CHANGELOG Markdown 路径
 * @param {object} stats collectStats() 返回的统计对象
 * @returns {boolean} 文件是否实际发生变化
 */
function embedStats(markdownPath, stats) {
  if (!existsSync(markdownPath)) {
    throw new Error(`CHANGELOG not found: ${markdownPath}`);
  }
  if (stats.isUnreleased) {
    return false;
  }

  // raw.githubusercontent.com 的路径只能从标准 GitHub HTTPS 仓库地址推导。
  // 对非 GitHub 或自定义 URL 明确报错，避免生成不可访问的图片链接。
  const repo = repositoryUrl();
  if (!repo.startsWith("https://github.com/")) {
    throw new Error(`Unsupported GitHub repository URL: ${repo}`);
  }
  const rawRepo = repo.replace("https://github.com/", "https://raw.githubusercontent.com/");
  // alt 文本保持固定，便于后续按前缀查找并原地刷新；外链指向该版本的 GitHub Release。
  const image = `[![Release statistics](${rawRepo}/main/CHANGELOG/assets/stats/CHANGELOG-${stats.normalizedVersion}.svg)](${repo}/releases/tag/${stats.displayVersion})`;
  const lines = readFileSync(markdownPath, "utf8").split("\n");
  const imageIndex = lines.findIndex((line) => line.startsWith("[![Release statistics]("));

  if (imageIndex >= 0) {
    // 内容完全一致时不做无意义的写入，避免触发下游文件监听和 hook。
    if (lines[imageIndex] === image) {
      return false;
    }
    lines[imageIndex] = image;
  } else {
    const headingIndex = lines.findIndex((line) => line.startsWith("## ["));
    if (headingIndex < 0) {
      throw new Error(`Release heading not found in ${markdownPath}`);
    }
    // 在标题后保留一个空行，再插入图片，符合现有 CHANGELOG 的 Markdown 排版。
    lines.splice(headingIndex + 1, 0, "", image);
  }

  // 先写同目录临时文件，再原子替换目标文件；临时文件与目标文件同盘，rename 才能保持原子性。
  const temporary = `${markdownPath}.tmp`;
  writeFileSync(temporary, lines.join("\n"), "utf8");
  renameSync(temporary, markdownPath);
  return true;
}

try {
  // 主流程保持线性：解析选项 -> 获取上下文 -> 归一化统计 -> 渲染 -> 原子写出。
  const options = readArgs(process.argv.slice(2));
  const release = loadContext(options);
  const stats = collectStats(release, options);
  const output =
    options.output ||
    resolve(ROOT_DIR, `CHANGELOG/assets/stats/CHANGELOG-${stats.normalizedVersion}.svg`);
  const template = readFileSync(options.template, "utf8");
  const svg = renderSvg(template, stats);

  // renderSvg() 已对未知 key 抛错；这里再检查最终文本，兜底发现模板中不合法的 token 形态
  // 或被替换值意外带入的未处理占位符。
  if (/\{\{[A-Z0-9_]+\}\}/.test(svg)) {
    throw new Error("Unresolved template token left in SVG");
  }

  // 输出目录可能首次创建；临时写入再 rename，避免生成半截 SVG。
  mkdirSync(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  writeFileSync(temporary, svg, "utf8");
  renameSync(temporary, output);
  console.log(`stats: ${relative(ROOT_DIR, output)}`);
  // embedStats() 返回 false 表示无需修改（未发布或内容已一致），因此不打印 embedded。
  if (options.embed && embedStats(options.embed, stats)) {
    console.log(`embedded: ${relative(ROOT_DIR, options.embed)}`);
  }
} catch (error) {
  // CLI 场景下只保留一行可操作错误；详细信息已由各函数在需要时输出。
  console.error(`error: ${error.message}`);
  process.exit(1);
}
