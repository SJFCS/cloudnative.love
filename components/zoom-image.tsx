"use client";

import { Image, type ImageProps } from "fumadocs-core/framework";
import {
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn";
import { getSiteScrollContainer, getSiteScrollTop } from "../lib/site-scroll";

const OFFSET = 80;
const TRANSITION_MS = 300;
const SCROLL_CLOSE_DISTANCE = 40;
const WHEEL_CLOSE_DISTANCE = 8;
const TOUCH_CLOSE_DISTANCE = 10;
const DEFAULT_SIZES = "(max-width: 768px) 100vw, (max-width: 1200px) 70vw, 900px";
const OVERLAY_HOST_SELECTOR = "[data-site-panel], main";

type Phase = "enter" | "open" | "closing";

interface ZoomState {
  phase: Phase;
  translateX: number;
  translateY: number;
  scale: number;
  duration: number;
}

/**
 * Markdown image with a zoom.js-style in-place zoom. The real image is
 * transformed in document flow, so it follows page scroll and returns to
 * its exact place when dismissed. The overlay is portaled into the same
 * stacking context so page chrome (header, mobile TOC) stays above it.
 */
export type ZoomImageProps = ComponentProps<"img">;

function resolveImageSource(src: ZoomImageProps["src"]): ImageProps["src"] {
  if (typeof src === "string") return src;
  if (src && typeof src === "object" && "src" in src) return src as unknown as ImageProps["src"];
  return undefined;
}

export function ZoomImage({ src, alt = "", sizes, className, ...props }: ZoomImageProps) {
  const imageRef = useRef<HTMLImageElement>(null);
  const [zoom, setZoom] = useState<ZoomState | null>(null);
  const [overlayHost, setOverlayHost] = useState<HTMLElement | null>(null);
  const scrollAtOpen = useRef(0);
  const wheelDistance = useRef(0);
  const touchStartY = useRef<number | null>(null);
  const imageSrc = resolveImageSource(src);

  useEffect(() => {
    const image = imageRef.current;
    if (!image?.closest("a")) return;
    image.removeAttribute("role");
    image.removeAttribute("data-action");
    image.tabIndex = -1;
  }, []);

  const close = useCallback(() => {
    setZoom((current) => {
      if (!current || current.phase === "closing") return current;
      return { ...current, phase: "closing" };
    });
  }, []);

  function open(image: HTMLImageElement) {
    if (zoom) return;
    if (image.closest("a")) return;

    const rect = image.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const naturalWidth = image.naturalWidth;
    const naturalHeight = image.naturalHeight;
    if (!naturalWidth || !naturalHeight) return;

    const offset = window.innerWidth < 768 ? 16 : OFFSET;
    const viewportWidth = window.innerWidth - offset;
    const viewportHeight = window.innerHeight - offset;
    const maxScaleFactor = naturalWidth / rect.width;
    let scaleFactor = maxScaleFactor;

    if (naturalWidth >= viewportWidth || naturalHeight >= viewportHeight) {
      scaleFactor =
        naturalWidth / naturalHeight < viewportWidth / viewportHeight
          ? (viewportHeight / naturalHeight) * maxScaleFactor
          : (viewportWidth / naturalWidth) * maxScaleFactor;
    }
    // Never shrink an image that is already at or near full width.
    scaleFactor = Math.max(1, scaleFactor);

    scrollAtOpen.current = getSiteScrollTop();
    wheelDistance.current = 0;
    touchStartY.current = null;
    setOverlayHost(image.closest<HTMLElement>(OVERLAY_HOST_SELECTOR) ?? document.body);
    setZoom({
      phase: "enter",
      translateX: window.innerWidth / 2 - (rect.left + rect.width / 2),
      translateY: window.innerHeight / 2 - (rect.top + rect.height / 2),
      scale: scaleFactor,
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : TRANSITION_MS,
    });
  }

  function handleClick(event: MouseEvent<HTMLImageElement>) {
    if (zoom) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }

    const image = event.currentTarget;
    if (image.closest("a")) return;

    if (event.metaKey || event.ctrlKey) {
      const href = image.dataset.original || image.currentSrc || image.src;
      if (href) window.open(href, "_blank", "noopener,noreferrer");
      event.preventDefault();
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    open(image);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLImageElement>) {
    if (event.currentTarget.closest("a")) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (zoom) {
      close();
      return;
    }
    open(event.currentTarget);
  }

  // Start the transition on the next frame so the image animates from its inline position.
  useEffect(() => {
    if (zoom?.phase !== "enter") return;

    const frame = requestAnimationFrame(() => {
      setZoom((current) => (current?.phase === "enter" ? { ...current, phase: "open" } : current));
    });

    return () => cancelAnimationFrame(frame);
  }, [zoom]);

  useEffect(() => {
    if (!zoom) return;

    function handleDocumentKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") close();
    }

    function handleScroll() {
      if (Math.abs(getSiteScrollTop() - scrollAtOpen.current) >= SCROLL_CLOSE_DISTANCE) close();
    }

    function handleWheel(event: globalThis.WheelEvent) {
      const delta =
        event.deltaY *
        (event.deltaMode === globalThis.WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === globalThis.WheelEvent.DOM_DELTA_PAGE
            ? window.innerHeight
            : 1);
      wheelDistance.current += Math.abs(delta);
      if (wheelDistance.current >= WHEEL_CLOSE_DISTANCE) close();
    }

    function handleTouchStart(event: TouchEvent) {
      touchStartY.current = event.touches[0]?.pageY ?? null;
    }

    function handleTouchMove(event: TouchEvent) {
      const startY = touchStartY.current;
      const currentY = event.touches[0]?.pageY;
      if (startY === null || currentY === undefined) return;
      if (Math.abs(currentY - startY) > TOUCH_CLOSE_DISTANCE) close();
    }

    function handleResize() {
      close();
    }

    window.addEventListener("keydown", handleDocumentKeyDown);
    const scrollContainer = getSiteScrollContainer();
    if (scrollContainer) {
      scrollContainer.addEventListener("scroll", handleScroll, { passive: true });
    } else {
      window.addEventListener("scroll", handleScroll, { passive: true });
    }
    window.addEventListener("wheel", handleWheel, { passive: true });
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("keydown", handleDocumentKeyDown);
      scrollContainer?.removeEventListener("scroll", handleScroll);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("resize", handleResize);
    };
  }, [close, zoom]);

  useEffect(() => {
    if (zoom?.phase !== "closing") return;
    const timer = window.setTimeout(() => setZoom(null), zoom.duration);
    return () => window.clearTimeout(timer);
  }, [zoom]);

  const active = zoom?.phase === "open";

  return (
    <>
      <Image
        ref={imageRef}
        src={imageSrc}
        alt={alt}
        sizes={sizes ?? DEFAULT_SIZES}
        {...props}
        className={cn("rounded-lg", className)}
        data-action="zoom"
        role="button"
        tabIndex={0}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        style={{
          ...props.style,
          position: zoom ? "relative" : props.style?.position,
          // below the sticky page header (z-10) and mobile TOC/header (z-30)
          zIndex: zoom ? 9 : props.style?.zIndex,
          transform: active
            ? `translate3d(${zoom.translateX}px, ${zoom.translateY}px, 0) scale(${zoom.scale})`
            : undefined,
          transformOrigin: active ? "center center" : props.style?.transformOrigin,
          transitionDuration: zoom ? `${zoom.duration}ms` : props.style?.transitionDuration,
          willChange: active ? "transform" : props.style?.willChange,
          cursor: zoom ? "zoom-out" : props.style?.cursor,
        }}
      />
      {zoom &&
        overlayHost &&
        createPortal(
          <div
            aria-hidden
            className={cn("zoom-overlay", active && "zoom-overlay-open")}
            onClick={close}
          />,
          overlayHost,
        )}
    </>
  );
}
