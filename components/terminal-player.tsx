"use client";

import { AsciinemaPlayer, type AsciinemaPlayerProps } from "@/components/asciinema-player";
import { useSiteConfig } from "@/components/site-config-provider";

export function TerminalPlayer(props: AsciinemaPlayerProps) {
  const { terminal } = useSiteConfig();

  return <AsciinemaPlayer {...terminal} {...props} />;
}
