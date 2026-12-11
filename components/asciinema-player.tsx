"use client";

import type { Options, Player, Source } from "asciinema-player";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export type AsciinemaPlayerProps = Omit<Options, "logger"> & {
  src: Source;
  className?: string;
  "aria-label"?: string;
  chapters?: TerminalChapter[];
};

export interface TerminalChapter {
  time: number;
  command: string;
  label?: string;
}

type PlayerStatus = "loading" | "ready" | "error";

export function AsciinemaPlayer({
  src,
  className,
  "aria-label": ariaLabel = "Terminal recording",
  chapters,
  ...options
}: AsciinemaPlayerProps) {
  const containerRef = useRef<HTMLElement>(null);
  const playerRef = useRef<Player | null>(null);
  const [status, setStatus] = useState<PlayerStatus>("loading");
  const optionsKey = JSON.stringify(options);
  const chaptersKey = JSON.stringify(chapters);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let active = true;
    let player: Player | undefined;
    setStatus("loading");

    function loadPlayer(target: HTMLElement) {
      const chapterList = chaptersKey ? (JSON.parse(chaptersKey) as TerminalChapter[]) : undefined;
      void Promise.all([
        import("asciinema-player"),
        import("asciinema-player/dist/bundle/asciinema-player.css"),
      ])
        .then(([{ create }]) => {
          if (!active) return;
          const playerOptions = JSON.parse(optionsKey) as Omit<Options, "logger">;
          if (chapterList?.length) {
            playerOptions.markers = [
              ...(playerOptions.markers ?? []),
              ...chapterList.map(({ time, command }) => [time, command] as [number, string]),
            ];
          }
          player = create(src, target, playerOptions);
          playerRef.current = player;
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
      playerRef.current = null;
    };
  }, [src, optionsKey, chaptersKey]);

  function jumpTo(time: number) {
    const player = playerRef.current;
    if (!player) return;

    void player.seek(time).then(() => player.play());
  }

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
      {chapters && chapters.length > 0 && (
        <figcaption className="border-t border-white/10 bg-white/[0.035] px-3">
          <ol aria-label="Terminal commands" className="divide-y divide-white/10">
            {chapters.map((chapter) => (
              <li
                key={`${chapter.time}-${chapter.command}-${chapter.label ?? ""}`}
                className="py-1.5"
              >
                <button
                  type="button"
                  onClick={() => jumpTo(chapter.time)}
                  disabled={status !== "ready"}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-md px-1 py-2 text-left text-xs text-white/75 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="w-11 shrink-0 font-mono tabular-nums text-white/45">
                    {formatTime(chapter.time)}
                  </span>
                  <code className="min-w-0 flex-1 truncate font-mono text-[0.95em] text-white/90">
                    {chapter.command}
                  </code>
                  {chapter.label && <span className="shrink-0 text-white/45">{chapter.label}</span>}
                </button>
              </li>
            ))}
          </ol>
        </figcaption>
      )}
      {status === "error" && (
        <figcaption className="flex min-h-48 items-center justify-center px-4 text-center text-sm text-white/70">
          Terminal recording could not be loaded.
        </figcaption>
      )}
    </figure>
  );
}

function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainingSeconds = total % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}
