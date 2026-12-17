---
title: 图标元数据
description: 使用 Iconify 图标 ID 设置页面图标
icon: "catppuccin:folder-kubernetes"
---

本页通过 frontmatter 指定 Iconify 图标：

```yaml
icon: "catppuccin:folder-kubernetes"
```

::terminal[neofetch 终端录屏]{src=../../../assets/casts/neofetch.cast}

Iconify 的 ID 格式是 `图标集:图标名`。不同图标集的命名不同，必须使用完整 ID：

| 图标              | ID                                  |
| ----------------- | ----------------------------------- |
| Kubernetes 文件夹 | `catppuccin:folder-kubernetes`      |
| Kubernetes 服务   | `iconmind:service-k8s-outline-thin` |
| Rocket            | `catppuccin:rocket`                 |
| Book              | `iconmind:book-open-outline-thin`   |

可以在 [Iconify 图标搜索](https://icon-sets.iconify.design/?query=k8s) 中搜索，然后复制图标详情页上的完整 ID。

## 在线渲染

文档图标支持任意 Iconify 图标集的完整 ID，不需要安装图标集、生成文件或维护白名单。

页面在服务端按需请求 Iconify 的 SVG，并直接内联到首屏 HTML；不会写入项目目录。图标会在当前服务进程内缓存，刷新页面时无需重新请求，也不会出现图标消失后再出现的情况。

开发时直接使用 `pnpm dev` 启动 Next.js。Next 的文件监听会触发页面刷新，Fumadocs 会重新生成导航树并读取最新 frontmatter。因此保存 Markdown 后图标会直接更新，不需要手动刷新或重启开发服务器。
