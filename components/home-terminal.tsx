"use client";

import type { PointerEvent as ReactPointerEvent } from "react";
import { TerminalPlayer } from "@/components/terminal-player";

const pointerResetTimers = new WeakMap<HTMLDivElement, number>();

export function HomeTerminal({
  lang,
  cast,
  siteTitle,
}: {
  lang: string;
  cast: string;
  siteTitle: string;
}) {
  return (
    <div
      className="home-terminal-card"
      onPointerMove={updatePointer}
      onPointerLeave={resetPointer}
      onPointerCancel={resetPointer}
    >
      <div className="home-terminal-rotator">
        <div className="home-terminal-stage__rail">
          <span className="home-terminal-stage__label">
            <span className="home-terminal-stage__dot" aria-hidden="true" />
            From the workbench
          </span>
          <span className="home-terminal-stage__rule" aria-hidden="true" />
          <span className="home-terminal-stage__cast">{getCastName(cast)}</span>
        </div>
        <div className="home-terminal-player-wrap">
          <TerminalPlayer
            src={cast}
            aria-label={lang === "zh" ? `${siteTitle} 终端演示` : `${siteTitle} terminal demo`}
            autoPlay
            speed={1}
            className="home-terminal-player"
          />
          <span className="home-terminal-glare" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

function getCastName(cast: string) {
  return cast.split(/[/?#]/).filter(Boolean).pop() ?? "recording";
}

function updatePointer(event: ReactPointerEvent<HTMLDivElement>) {
  if (event.pointerType === "touch") return;

  const card = event.currentTarget;
  const pendingReset = pointerResetTimers.get(card);
  if (pendingReset !== undefined) {
    window.clearTimeout(pendingReset);
    pointerResetTimers.delete(card);
  }

  const rect = card.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));

  card.dataset.pointerActive = "true";
  card.style.setProperty("--home-terminal-pointer-x", `${(x * 100).toFixed(1)}%`);
  card.style.setProperty("--home-terminal-pointer-y", `${(y * 100).toFixed(1)}%`);
  card.style.setProperty("--home-terminal-tilt-x", `${((0.5 - y) * 10).toFixed(2)}deg`);
  card.style.setProperty("--home-terminal-tilt-y", `${((x - 0.5) * 14).toFixed(2)}deg`);
  card.style.setProperty("--home-terminal-shadow-x", `${((0.5 - x) * 8).toFixed(1)}px`);
  card.style.setProperty("--home-terminal-shadow-y", `${((0.5 - y) * 6).toFixed(1)}px`);
}

function resetPointer(event: ReactPointerEvent<HTMLDivElement>) {
  const card = event.currentTarget;
  card.dataset.pointerActive = "false";
  card.style.setProperty("--home-terminal-tilt-x", "0deg");
  card.style.setProperty("--home-terminal-tilt-y", "0deg");
  card.style.setProperty("--home-terminal-shadow-x", "0px");
  card.style.setProperty("--home-terminal-shadow-y", "0px");

  const pendingReset = pointerResetTimers.get(card);
  if (pendingReset !== undefined) window.clearTimeout(pendingReset);

  const resetDelay = window.setTimeout(() => {
    pointerResetTimers.delete(card);
    if (card.dataset.pointerActive === "true") return;
    card.style.setProperty("--home-terminal-pointer-x", "50%");
    card.style.setProperty("--home-terminal-pointer-y", "50%");
  }, 260);
  pointerResetTimers.set(card, resetDelay);
}
