import { Icon, type IconifyIcon } from "@iconify/react/offline";
import catppuccinFolderKubernetes from "@iconify-icons/catppuccin/folder-kubernetes";
import catppuccinRocket from "@iconify-icons/catppuccin/rocket";
import iconmindBookOpen from "@iconify-icons/iconmind/book-open-outline-thin";
import iconmindServiceK8s from "@iconify-icons/iconmind/service-k8s-outline-thin";

export const iconifyIcons = {
  "catppuccin:folder-kubernetes": catppuccinFolderKubernetes,
  "catppuccin:rocket": catppuccinRocket,
  "iconmind:book-open-outline-thin": iconmindBookOpen,
  "iconmind:service-k8s-outline-thin": iconmindServiceK8s,
} satisfies Record<string, IconifyIcon>;

export type IconifyId = keyof typeof iconifyIcons;

export function resolveIconifyIcon(name: string | undefined) {
  if (!name) return;

  const icon = iconifyIcons[name as IconifyId];
  if (!icon) {
    console.warn(`[iconify] Unknown icon "${name}". Add it to lib/iconify.tsx.`);
    return;
  }

  return <Icon icon={icon} />;
}
