"use client";

import { type ComponentProps, useSyncExternalStore, ViewTransition } from "react";

let suspended = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setSuspended(value: boolean) {
  if (suspended === value) return;
  suspended = value;
  for (const listener of listeners) listener();
}

export function setSiteViewTransitionsSuspended(value: boolean) {
  setSuspended(value);
}

export function SiteViewTransition({ children, ...props }: ComponentProps<typeof ViewTransition>) {
  const isSuspended = useSyncExternalStore(
    subscribe,
    () => suspended,
    () => false,
  );

  return (
    <ViewTransition
      {...props}
      {...(isSuspended && {
        default: "none",
        enter: "none",
        exit: "none",
        share: "none",
        update: "none",
      })}
    >
      {children}
    </ViewTransition>
  );
}

export function SiteRouteTransitionTrigger() {
  return (
    <SiteViewTransition
      name="site-transition-trigger"
      default="none"
      update={{
        default: "none",
        "to-docs": "trigger",
        "to-blog": "trigger",
        "to-home": "trigger",
      }}
    >
      <span aria-hidden className="pointer-events-none fixed top-0 left-0 size-px opacity-0" />
    </SiteViewTransition>
  );
}
