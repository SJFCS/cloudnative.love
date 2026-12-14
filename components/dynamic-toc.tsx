"use client";

import type { TOCItemType } from "fumadocs-core/toc";
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  use,
  useMemo,
  useState,
} from "react";

interface DynamicTOCContextValue {
  items: TOCItemType[];
  setItems: Dispatch<SetStateAction<TOCItemType[]>>;
}

const DynamicTOCContext = createContext<DynamicTOCContextValue | null>(null);

export function DynamicTOCProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<TOCItemType[]>([]);
  const value = useMemo(() => ({ items, setItems }), [items]);
  return <DynamicTOCContext.Provider value={value}>{children}</DynamicTOCContext.Provider>;
}

export function useDynamicTOC() {
  return use(DynamicTOCContext);
}
