"use client";

import type { Options, Player, Source } from "asciinema-player";
import { Check, ChevronDown, Copy } from "lucide-react";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { scheduleAfterLoadIdle } from "@/lib/deferred-load";

export type AsciinemaPlayerProps = Omit<Options, "logger"> & {
  src: Source;
  className?: string;
  "aria-label"?: string;
  chapters?: TerminalChapter[];
  collapsed?: boolean;
  maxLines?: number;
};

export interface TerminalChapter {
  time: number;
  command: string;
  label?: string;
}

type PlayerStatus = "loading" | "ready" | "error";

type PlayerWithReady = Player & {
  addEventListener(eventName: "ready", handler: () => void): void;
};

type AdaptiveTerminalTheme = {
  key: string;
  background: string;
  foreground: string;
  playerTheme: "monokai" | "solarized-light";
};

export function AsciinemaPlayer({
  src,
  className,
  "aria-label": ariaLabel = "Terminal recording",
  chapters,
  collapsed = false,
  maxLines = 6,
  ...options
}: AsciinemaPlayerProps) {
  const containerRef = useRef<HTMLElement>(null);
  const playerRef = useRef<Player | null>(null);
  const chaptersId = useId();
  const [status, setStatus] = useState<PlayerStatus>("loading");
  const [expanded, setExpanded] = useState(!collapsed);
  const [hoveredChapter, setHoveredChapter] = useState<number | null>(null);
  const playingRef = useRef(false);
  const resumeRef = useRef<{ src: Source; time: number; playing: boolean } | null>(null);
  const adaptive = options.theme === "auto";
  const adaptiveTheme = useAdaptiveTerminalTheme(adaptive);
  const optionsKey = JSON.stringify(options);
  const chaptersKey = JSON.stringify(chapters);
  const markerOffset = Array.isArray(options.markers) ? options.markers.length : 0;
  const visibleLines = Math.max(1, Math.floor(maxLines));

  useEffect(() => setExpanded(!collapsed), [collapsed]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || status !== "ready") return;

    const markers = container.querySelectorAll<HTMLElement>(".ap-marker-container");
    const activeIndex = hoveredChapter === null ? -1 : markerOffset + hoveredChapter;

    for (const [index, marker] of markers.entries()) {
      if (index === activeIndex) marker.dataset.commandActive = "true";
      else delete marker.dataset.commandActive;
    }

    return () => {
      for (const marker of markers) delete marker.dataset.commandActive;
    };
  }, [hoveredChapter, markerOffset, status]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (adaptive && !adaptiveTheme) return;

    let active = true;
    let player: Player | undefined;
    let cancelScheduledLoad: (() => void) | undefined;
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
          if (playerOptions.theme === "auto" && adaptiveTheme) {
            playerOptions.theme = adaptiveTheme.playerTheme;
          }
          if (chapterList?.length) {
            playerOptions.markers = [
              ...(playerOptions.markers ?? []),
              ...chapterList.map(({ time, command }) => [time, command] as [number, string]),
            ];
          }
          player = create(src, target, playerOptions);
          playerRef.current = player;
          (player as PlayerWithReady).addEventListener("ready", () => {
            if (!active) return;
            window.requestAnimationFrame(() => {
              if (active) setStatus("ready");
            });
          });
          player.addEventListener("playing", () => {
            playingRef.current = true;
          });
          player.addEventListener("pause", () => {
            playingRef.current = false;
          });
          player.addEventListener("ended", () => {
            playingRef.current = false;
          });
          const resume = resumeRef.current;
          resumeRef.current = null;
          if (resume?.src === src) {
            const seek = resume.time > 0 ? player.seek(resume.time) : Promise.resolve();
            if (resume.playing) {
              void seek.then(() => player?.play()).catch(() => {});
            }
          }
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
              cancelScheduledLoad = scheduleAfterLoadIdle(() => loadPlayer(container), 1500);
            },
            { rootMargin: "200px 0px" },
          );

    if (observer) observer.observe(container);
    else cancelScheduledLoad = scheduleAfterLoadIdle(() => loadPlayer(container), 1500);

    return () => {
      active = false;
      observer?.disconnect();
      cancelScheduledLoad?.();
      if (player) {
        const time = player.getCurrentTime();
        if (time > 0) {
          resumeRef.current = { src, time, playing: playingRef.current };
        }
      }
      player?.dispose();
      playerRef.current = null;
    };
  }, [src, optionsKey, chaptersKey, adaptive, adaptiveTheme]);

  function jumpTo(time: number) {
    const player = playerRef.current;
    if (!player) return;

    void player.seek(time).then(() => player.play());
  }

  return (
    <figure
      data-command-hover={hoveredChapter === null ? undefined : "true"}
      style={
        adaptive && adaptiveTheme
          ? ({
              "--terminal-background": adaptiveTheme.background,
              "--terminal-foreground": adaptiveTheme.foreground,
            } as CSSProperties)
          : undefined
      }
      className={cn(
        "not-prose relative my-6 flex flex-col overflow-hidden rounded-xl border",
        adaptive ? "terminal-player-adaptive bg-fd-card" : "bg-[#121314]",
        className,
      )}
    >
      <div className={cn("relative flex-1", status === "error" && "hidden")}>
        <section
          ref={containerRef}
          aria-label={ariaLabel}
          aria-busy={status === "loading" ? true : undefined}
          className={cn(
            "w-full transition-opacity duration-300 motion-reduce:transition-none [&_.ap-player]:rounded-none",
            status === "loading" ? "min-h-48 opacity-0" : "opacity-100",
          )}
        />
        {status === "loading" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex flex-col justify-center gap-3 px-5"
          >
            <div className="flex items-center gap-2">
              <span
                className={cn("font-mono text-xs", adaptive ? "text-fd-primary" : "text-[#67e8f9]")}
              >
                ❯
              </span>
              <span
                className={cn(
                  "h-2 w-24 rounded-full",
                  adaptive ? "bg-fd-muted-foreground/25" : "bg-white/20",
                )}
              />
              <span
                className={cn("h-3 w-1.5", adaptive ? "bg-fd-muted-foreground/50" : "bg-white/40")}
              />
            </div>
            <span
              className={cn(
                "h-2 w-2/3 rounded-full",
                adaptive ? "bg-fd-muted-foreground/15" : "bg-white/12",
              )}
            />
            <span
              className={cn(
                "h-2 w-2/5 rounded-full",
                adaptive ? "bg-fd-muted-foreground/15" : "bg-white/12",
              )}
            />
          </div>
        )}
      </div>
      {chapters && chapters.length > 0 && (
        <figcaption className="border-t border-fd-border bg-fd-card text-fd-card-foreground">
          <button
            type="button"
            onClick={() => {
              setHoveredChapter(null);
              setExpanded((value) => !value);
            }}
            aria-expanded={expanded}
            aria-controls={chaptersId}
            className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-xs font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent/60 hover:text-fd-accent-foreground"
          >
            <span>
              Commands <span className="text-fd-muted-foreground/70">{chapters.length}</span>
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn("size-3.5 transition-transform", !expanded && "-rotate-90")}
            />
          </button>
          {expanded && (
            <ol
              id={chaptersId}
              aria-label="Terminal commands"
              className="overflow-y-auto px-3"
              style={{ maxHeight: `calc(${visibleLines} * 2.75rem)` }}
            >
              {chapters.map((chapter, index) => (
                <li
                  key={`${chapter.time}-${chapter.command}-${chapter.label ?? ""}`}
                  onPointerEnter={() => setHoveredChapter(index)}
                  onPointerLeave={() => setHoveredChapter(null)}
                  className="flex h-11 items-center gap-1 border-b border-fd-border last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={() => jumpTo(chapter.time)}
                    disabled={status !== "ready"}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md px-1 py-2 text-left text-xs text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="w-11 shrink-0 font-mono tabular-nums text-fd-muted-foreground">
                      {formatTime(chapter.time)}
                    </span>
                    <code className="min-w-0 flex-1 truncate font-mono text-[0.95em] text-fd-foreground">
                      {chapter.command}
                    </code>
                    {chapter.label && (
                      <span className="shrink-0 text-fd-muted-foreground">{chapter.label}</span>
                    )}
                  </button>
                  <CopyCommandButton command={chapter.command} />
                </li>
              ))}
            </ol>
          )}
        </figcaption>
      )}
      {status === "error" && (
        <figcaption
          className={cn(
            "flex min-h-48 items-center justify-center px-4 text-center text-sm",
            adaptive ? "text-fd-muted-foreground" : "text-white/70",
          )}
        >
          Terminal recording could not be loaded.
        </figcaption>
      )}
    </figure>
  );
}

function useAdaptiveTerminalTheme(enabled: boolean) {
  const [theme, setTheme] = useState<AdaptiveTerminalTheme | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const root = document.documentElement;
    let frame: number | undefined;

    function update() {
      frame = undefined;
      const isDark = root.classList.contains("dark");
      const styles = getComputedStyle(root);
      const background = resolveCssColor(
        styles.getPropertyValue("--color-fd-card"),
        isDark ? "#0a0a0a" : "#ffffff",
      );
      const foreground = resolveCssColor(
        styles.getPropertyValue("--color-fd-card-foreground"),
        isDark ? "#fafafa" : "#0a0a0a",
      );
      const next: AdaptiveTerminalTheme = {
        key: `${isDark ? "dark" : "light"}:${background}:${foreground}`,
        background,
        foreground,
        playerTheme: isDark ? "monokai" : "solarized-light",
      };
      setTheme((current) => (current?.key === next.key ? current : next));
    }

    function scheduleUpdate() {
      if (frame !== undefined) return;
      frame = window.requestAnimationFrame(update);
    }

    update();
    const observer = new MutationObserver(scheduleUpdate);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["class", "data-dev-theme"],
    });

    return () => {
      observer.disconnect();
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, [enabled]);

  return theme;
}

function resolveCssColor(value: string, fallback: string) {
  const probe = document.createElement("span");
  probe.style.color = value;
  probe.style.display = "none";
  document.documentElement.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();

  const match = resolved.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  if (!match) return fallback;

  return `#${match
    .slice(1, 4)
    .map((channel) => Math.round(Number(channel)).toString(16).padStart(2, "0"))
    .join("")}`;
}

function CopyCommandButton({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;

    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
    } catch {}
  }

  const label = copied ? "Copied" : "Copy command";

  return (
    <button
      type="button"
      onClick={copyCommand}
      aria-label={label}
      title={label}
      className="shrink-0 cursor-pointer rounded-md p-2 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
    >
      {copied ? (
        <Check aria-hidden="true" className="size-3.5" />
      ) : (
        <Copy aria-hidden="true" className="size-3.5" />
      )}
    </button>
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
