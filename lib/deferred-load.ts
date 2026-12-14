type IdleWindow = Window & {
  requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
  cancelIdleCallback?: (handle: number) => void;
};

export function scheduleAfterLoadIdle(callback: () => void, timeout = 1200) {
  let cancelled = false;
  let idleHandle: number | undefined;
  let timer: number | undefined;

  const run = () => {
    if (!cancelled) callback();
  };

  const schedule = () => {
    if (cancelled) return;

    const idleWindow = window as IdleWindow;
    if (idleWindow.requestIdleCallback) {
      idleHandle = idleWindow.requestIdleCallback(run, { timeout });
    } else {
      timer = window.setTimeout(run, 200);
    }
  };

  if (document.readyState === "complete") {
    schedule();
  } else {
    window.addEventListener("load", schedule, { once: true });
  }

  return () => {
    cancelled = true;
    window.removeEventListener("load", schedule);
    if (idleHandle !== undefined) {
      (window as IdleWindow).cancelIdleCallback?.(idleHandle);
    }
    if (timer !== undefined) window.clearTimeout(timer);
  };
}
