---

title: 图标元数据
description: 使用 Iconify 图标 ID 设置页面图标
icon: "catppuccin:folder-kubernetes"
---

本页通过 frontmatter 指定 Iconify 图标：

```yaml
icon: "catppuccin:folder-kubernetes"
```

Iconify 的 ID 格式是 `图标集:图标名`。不同图标集的命名不同，必须使用完整 ID：

| 图标              | ID                                  |
| ----------------- | ----------------------------------- |
| Kubernetes 文件夹 | `catppuccin:folder-kubernetes`      |
| Kubernetes 服务   | `iconmind:service-k8s-outline-thin` |
| Rocket            | `catppuccin:rocket`                 |
| Book              | `iconmind:book-open-outline-thin`   |

可以在 [Iconify 图标搜索](https://icon-sets.iconify.design/?query=k8s) 中搜索，然后复制图标详情页上的完整 ID。

## 静态打包

本站使用 `@iconify/react/offline`，不会在运行时请求 Iconify API。图标数据通过 `@iconify-icons/*` 中的单个模块导入，并由 `lib/iconify.tsx` 注册：

```tsx
import catppuccinFolderKubernetes from "@iconify-icons/catppuccin/folder-kubernetes";

export const iconifyIcons = {
  "catppuccin:folder-kubernetes": catppuccinFolderKubernetes,
};
```

只有注册并被打包引用的图标会进入构建产物。要新增图标，先复制 Iconify ID，再安装对应图标集并添加到 `lib/iconify.tsx`。未注册的 ID 不会远程加载，会输出警告并显示为空。
