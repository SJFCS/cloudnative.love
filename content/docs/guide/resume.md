---
title: 简历页面
description: 维护 /resume/ 简历与证书墙、开发编辑器、加密 PDF 和分享链接
---

[resume](/resume/) （#key=6qs3h8KzOK7mEPEEaS8QQ9149h5Iu3hz-dnV7N41QB4）是一个独立加密页面：同一张卡片可在“简历”和“证书墙”两面之间翻转。简历正文来自 `content/resume.yaml`，个人简介、证书和页脚来自 `content/certificates.yaml`。页面与 PDF 默认使用构建期加密，只有持有 `#key=` 分享链接或在页面中输入密钥的读者才能查看内容。

加密原理与通用配置见[静态加密页面](./encrypted-pages.mdx)。

## 源文件

| 文件                            | 作用                                     |
| ------------------------------- | ---------------------------------------- |
| `content/certificates.yaml`     | `encrypted.id`、个人资料、证书列表和页脚 |
| `content/resume.yaml`           | 简历 metadata、经历章节、结语和版式样式  |
| `content/assets/resume/images/` | 头像、证书扫描图等本地图片               |

源 YAML 和源图片以明文保存在仓库中；只有生成的密文和公开 metadata 会发布到站点。源码目录、备份和仓库权限仍需按私密内容管理。

## `content/certificates.yaml`

```yaml
encrypted:
  id: resume

profile:
  name: 示例用户
  latin: Demo User
  role: DevOps Engineer
  intro: 简短的个人介绍。
  avatar: assets/resume/images/avatar.png
  avatarAlt: 示例用户的头像
  focus:
    - Cloud Native
    - Linux
  links:
    - icon: lucide:mail
      label: demo@example.com
      href: mailto:demo@example.com

certificates:
  - title: 示例证书
    subtitle: 演示占位
    date: 2026-01
    image: assets/resume/images/cert-placeholder.jpg
    url: https://example.com/cert

footer:
  label: Let's Chat.
  email: demo@example.com
  note: 感谢阅读。
```

字段说明：

- `encrypted.id`：必填，1–63 位小写字母、数字或内部连字符；当前固定使用 `resume`。
- `profile`：必填。`name` 和 `role` 必填；`latin`、`intro`、`avatar`、`avatarAlt` 可选；`focus` 最多 12 项；`links` 最多 10 个。
- `profile.links[]`：`label` 和 `href` 必填；`icon` 可选，默认 `lucide:link`；`href` 支持 `http`、`https`、`mailto` 和 `tel`。
- `certificates`：最多 200 条。`title` 和 `image` 必填；`subtitle`、`date`、`url` 可选；`url` 只允许 `http` / `https`。
- `footer`：可选，支持 `label`、`email`、`note`。
- 不允许出现 `sections` 或 `next`；简历正文必须写在 `content/resume.yaml` 中。
- 未知字段会被校验拒绝，不会静默忽略。

## `content/resume.yaml`

```yaml
metadata:
  name: 示例用户
  email: demo@example.com
  github: example
  blog: example.com
  # phone: ${PHONE}
  # photo: assets/resume/images/avatar.png

sections:
  - title: 工作经历
    icon: lucide:briefcase
    entries:
      - title: 示例科技
        subtitle: 云原生工程师
        date: 2022 年 7 月 - 至今
        items:
          - label: 平台建设
            children:
              - 使用 Kubernetes 与 Helm 管理测试环境。
          - 编写交付脚本，减少重复部署操作。

closing:
  text: 感谢阅读。

style:
  pageWidth: 840
  fontFamily:
    zh: "PingFang SC"
    en: "Helvetica Neue"
```

字段说明：

- `metadata`：必填。`name` 必填；`age` 为 1–150 的整数；`phone`、`email`、`photo` 可选；`github` 支持用户名或 `http(s)` URL；`blog` 支持域名/路径或 `http(s)` URL。
- `sections`：最多 30 个章节。每项 `title` 必填；`description`、`icon` 可选；`entries` 和 `items` 二选一。
- `entries`：最多 50 条。每项可用 `title`、`subtitle`、`date`、`description`、`icon`、`items`、`url`、`image`；`url` 只允许 `http` / `https`。
- `items`：层级列表；每项可以是字符串、`{ text: "..." }` 或 `{ label: "...", children: [...] }`；嵌套最多 5 层。
- `closing`：可选；写了 `closing` 时 `text` 必填，会居中显示在简历末尾。
- 根级只接受 `metadata`、`sections`、`closing` 和 `style`，未知字段会报错。

### 版式 style

`style` 可选，未写的项使用默认值。它主要控制网页和长页 PDF（`original`、`card`）；A4 PDF 保持固定的纸张尺寸和紧凑字号，但会应用选定的字体族。

| 字段            | 默认值           | 范围 / 说明                                                      |
| --------------- | ---------------- | ---------------------------------------------------------------- |
| `pageWidth`     | 840              | 720–920 的整数，作用于网页和长页 PDF                             |
| `fontFamily.zh` | `PingFang SC`    | 具体字体族名称，不是 `sans-serif` 等通用 CSS 关键字              |
| `fontFamily.en` | `Helvetica Neue` | 具体字体族名称，不能使用旧的语义 ID（如 `yahei`、`system-mono`） |

`lineHeight` 支持 `name`、`meta`、`sectionTitle`、`entryTitle`、`body`、`list`：

| 键             | 默认值 | 范围    |
| -------------- | ------ | ------- |
| `name`         | 1.15   | 0.5–1.8 |
| `meta`         | 1.5    | 0.5–2.2 |
| `sectionTitle` | 1.3    | 0.5–2   |
| `entryTitle`   | 1.5    | 0.5–2   |
| `body`         | 1.75   | 0.5–2.4 |
| `list`         | 1.75   | 0.5–2.4 |

`fontSize` 单位为像素：

| 键              | 默认值 | 范围  |
| --------------- | ------ | ----- |
| `name`          | 36     | 24–60 |
| `meta`          | 16     | 11–24 |
| `sectionTitle`  | 22     | 16–36 |
| `entryTitle`    | 18     | 13–28 |
| `entrySubtitle` | 15     | 11–24 |
| `entryDate`     | 13     | 9–18  |
| `body`          | 16     | 11–24 |
| `description`   | 14     | 10–22 |
| `list`          | 16     | 11–24 |
| `closing`       | 14     | 10–20 |

在开发环境中，页面右下角的“字体字号”和“间距滑块”可以直接预览并保存这些值。

## 图片、图标与富文本

- **图片**：只能放在 `content/assets/resume/images/` 下，并在 YAML 中写成 `assets/resume/images/...`。支持 PNG、JPEG、GIF、WebP、AVIF；单张不超过 4 MiB，总计不超过 24 MiB；远程图片和目录外路径会被拒绝。图片按文件签名校验后嵌入加密载荷。
- **图标**：YAML 中的 `icon` 字段和富文本中的 `<icon prefix:name>` 都使用完整 Iconify ID，例如 `lucide:terminal`、`simple-icons:go`。图标会在准备或构建时从 Iconify API 获取、校验并嵌入密文，缓存在 `.sealed/resume-icon-cache.json`；新增未缓存的图标需要网络。
- **富文本**：标题、描述和条目文本支持 `**粗体**`、`[label](url)` 和 `<icon prefix:name>`；除 `<icon>` 外的原始 HTML 会被拒绝。
- **环境变量**：`content/resume.yaml` 中的字符串支持 `${VAR}`（例如 `phone: ${PHONE}`）。开发预览、编辑器和 `pnpm types:check` 会保留缺失的占位符；`pnpm build` 和 `pnpm sealed:prepare` 在缺少变量时直接失败。

## 开发与编辑

```sh
pnpm dev
```

`pnpm dev` 会为缺失的 `resume` key 自动生成密钥，准备密文并生成 PDF，然后打印带密钥的预览地址：

```text
http://localhost:3000/resume/#key=<base64url>
```

需要预览真实联系方式时，把变量传给命令，例如 `PHONE=+86-... pnpm dev`。

### 页面内开发工具

解锁后的 `/resume/` 页面右下角只在开发环境显示三个工具：

- `编辑 YAML`：打开 YAML 源码编辑器。
- `字体字号`：选择中英文字体并调整各类字号。
- `间距滑块`：调整行高、页面宽度等版式参数。

这些工具会立即预览改动，但只有点击保存后才写入 `content/resume.yaml`；生产页面和 PDF 不会显示它们。

### 独立编辑器

开发环境下也可以打开 `http://localhost:3000/resume/edit/`：

- 默认编辑 `content/resume.yaml`，并可切换到 `content/certificates.yaml`。
- 打开 `http://localhost:3000/resume/edit/?file=certificates` 会直接显示 `content/certificates.yaml`。
- 保存前会校验 YAML、图片引用和 SHA-256 revision（检测并发修改），校验通过后原子写回并保留原有注释。
- `Ctrl/Command + /` 切换注释；`Tab` / `Shift+Tab` 以两个空格缩进或反缩进；支持撤销和重做。
- `/resume/edit/` 与 `/api/dev-resume/*` 只在开发环境存在，不会进入静态导出。

## 页面与 PDF

解锁后的 `/resume/` 是一张可翻转的卡片：

- `?view=01` 打开简历面；`?view=02` 打开证书墙。
- 不带 `view` 时默认打开简历面；如果 `resume.yaml` 没有章节，则默认打开证书墙。

`pnpm build` 在构建站点后生成三种加密 PDF，只包含简历正文，不包含证书墙、站点工具栏、页面控件或卡片头：

- `original`：单页长图，使用网页配色，不带卡片边框。
- `card`：单页长图，保留卡片圆角、阴影和背景。
- `a4`：A4 纸张，12 mm 边距，使用紧凑打印排版。

PDF 使用同一个 `resume` 密钥加密，发布在 `/sealed-resume-pdf/v1/...`；浏览器解锁后才下载并解密，不会把明文 PDF 写入 `public/` 或 `out/`。

相关命令：

```sh
pnpm build:site     # 生成 out/ 静态站点与密文
pnpm sealed:pdf     # 基于 out/ 单独重新生成三份 PDF
pnpm sealed:pdf:stats  # 检查已发布 PDF 的字体、Type 3、图片和体积统计
```

生成 PDF 需要 Chrome 或 Chromium；默认会自动查找常见路径，也可以用 `CHROME_PATH` 指定可执行文件。

`/resume/` 不进入 `sitemap.xml` 和 `llms.txt`，页面带有 `noindex, nofollow`。部署时请保留 `public/_headers` 中为 `/resume`、`/sealed-resume-pdf/*` 等路径配置的 `X-Robots-Tag` 与 `Referrer-Policy: no-referrer`。

## 密钥与分享

默认 keyring 是 `.sealed/keys.json`（已被 Git 忽略）。`pnpm dev` 会自动补齐缺失的 `resume` key；手动创建或轮换：

```sh
pnpm sealed:key -- --page resume
pnpm sealed:key -- --page resume --replace
```

`--replace` 会生成新密钥并使旧分享链接失效；已有密文会随下一次构建更新，旧链接无法解锁新构建。

`pnpm build` 默认读取 `.sealed/keys.json`。缺少密钥时构建会直接失败，不会退回到明文；要用其他 keyring 可以显式指定：

```sh
SEALED_PAGES_KEYRING=.sealed/keys.json pnpm build
```

通常应使用持久 keyring；如果每次构建都临时生成密钥，后续构建将无法与已分享的链接匹配。

生成分享链接或列出全部加密页面地址：

```sh
pnpm sealed:link -- --page resume --path /resume/ --url https://cloudnative.love
pnpm dev:sealed-list                 # 本地地址，使用开发语义
pnpm sealed:list                     # 生产地址
pnpm sealed:list --current --no-key  # 脱敏检查当前 out/ 导出
```

分享链接中的 `#key=` 只存在于 URL Fragment，不会随 HTTP 请求发送到服务器；浏览器读取后会通过 `history.replaceState` 立即从地址栏移除。密钥只在页面内存中使用，不写入 Cookie、`localStorage` 或 IndexedDB。刷新或点击“锁定”后需要重新输入密钥。分享链接等同于密码，不要粘贴到公开日志或公开仓库。

## 开关

在 `content/config.yaml` 中控制加密和简历功能：

```yaml title="content/config.yaml"
site:
  encryption:
    enabled: true # 全局加密开关
  resume:
    enabled: true # /resume/、PDF、编辑器和相关 API
```

- `resume.enabled: true` 要求 `encryption.enabled: true`；关闭加密时必须同时设置 `resume.enabled: false`。
- `encryption.enabled: false` 时，带 `encrypted` 的普通文档会按明文构建，简历准备也会跳过。
- 只关闭 `resume.enabled: false` 时，普通加密文档不受影响；`/resume/`、PDF、开发编辑器和相关 API 会被跳过，旧的简历产物会被清理。

## 安全边界

- 加密前公开的内容：`/resume/` 路由、通用页面 metadata、密文 URL、页面身份和 build ID。
- 加密的内容：个人资料、联系方式、头像、简历正文、证书标题与扫描图、页脚、PDF 正文。
- 仓库中的 `content/resume.yaml`、`content/certificates.yaml` 和 `content/assets/resume/images/` 始终是明文，请按私密源码管理。
- 已经解锁的读者仍然可以复制或保存明文；轮换密钥只能阻止旧链接继续解锁，无法收回已保存的内容。
- 静态导出中不会包含 `/resume/edit`、`/api/dev-resume`、源码 YAML、明文源图片或明文 PDF。
