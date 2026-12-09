"use client";

import { RootProvider } from "fumadocs-ui/provider/next";
import type { ComponentProps } from "react";
import DocsSearchDialog from "@/components/search-dialog";

export function AppRootProvider({ theme, search, ...props }: ComponentProps<typeof RootProvider>) {
  const scriptType = typeof window === "undefined" ? "text/javascript" : "application/json";

  return (
    <RootProvider
      {...props}
      search={{ SearchDialog: DocsSearchDialog, ...search }}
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
