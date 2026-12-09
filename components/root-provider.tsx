"use client";

import { RootProvider } from "fumadocs-ui/provider/next";
import type { ComponentProps } from "react";

export function AppRootProvider({ theme, ...props }: ComponentProps<typeof RootProvider>) {
  const scriptType = typeof window === "undefined" ? "text/javascript" : "application/json";

  return (
    <RootProvider
      {...props}
      theme={{
        ...theme,
        scriptProps: {
          ...theme?.scriptProps,
          type: scriptType,
        },
      }}
    />
  );
}
