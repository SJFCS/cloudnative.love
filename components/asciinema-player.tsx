"use client";

import type { Options, Player, Source } from "asciinema-player";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export type AsciinemaPlayerProps = Omit<Options, "logger"> & {
  src: Source;
  className?: string;
  "aria-label"?: string;
};

type PlayerStatus = "loading" | "ready" | "error";

export function AsciinemaPlayer({
  src,
  className,
  "aria-label": ariaLabel = "Terminal recording",
  ...options
}: AsciinemaPlayerProps) {
  const containerRef = useRef<HTMLElement>(null);
  const [status, setStatus] = useState<PlayerStatus>("loading");
  const optionsKey = JSON.stringify(options);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let active = true;
    let player: Player | undefined;
    setStatus("loading");

    function loadPlayer(target: HTMLElement) {
      void Promise.all([
        import("asciinema-player"),
        import("asciinema-player/dist/bundle/asciinema-player.css"),
      ])
        .then(([{ create }]) => {
          if (!active) return;
          player = create(src, target, JSON.parse(optionsKey) as Omit<Options, "logger">);
          setStatus("ready");
        })
        .catch((error: unknown) => {
          if (!active) return;
          console.error("Failed to load terminal recording", error);
          setStatus("error");
        });
    }

    const observer =
      typeof IntersectionObserver === "undefined"
        ? undefined
        : new IntersectionObserver(
            (entries) => {
              if (!entries.some((entry) => entry.isIntersecting)) return;
              observer?.disconnect();
              loadPlayer(container);
            },
            { rootMargin: "200px 0px" },
          );

    if (observer) observer.observe(container);
    else loadPlayer(container);

    return () => {
      active = false;
      observer?.disconnect();
      player?.dispose();
    };
  }, [src, optionsKey]);

  return (
    <figure
      className={cn(
        "not-prose relative my-6 overflow-hidden rounded-xl border bg-[#121314]",
        className,
      )}
    >
      <section
        ref={containerRef}
        aria-label={ariaLabel}
        aria-busy={status === "loading" ? true : undefined}
        className={cn("w-full [&_.ap-player]:rounded-none", status === "loading" && "min-h-48")}
      />
      {status === "error" && (
        <figcaption className="flex min-h-48 items-center justify-center px-4 text-center text-sm text-white/70">
          Terminal recording could not be loaded.
        </figcaption>
      )}
    </figure>
  );
}
