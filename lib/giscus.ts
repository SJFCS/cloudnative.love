export function getGiscusDiscussionKey(section: "docs" | "blog", slugs: readonly string[]) {
  return `${section}/${slugs.join("/") || "index"}`;
}

export const giscusPlaceholderHeight = 96;
export const giscusReservedHeightVariable = "--giscus-reserved-height";

const giscusHeightStoragePrefix = "cloudnative-love:giscus-height:";
const giscusViewportTolerance = 48;
const giscusMaxReservedHeight = 4000;

interface GiscusFrameSize {
  width: number;
  height: number;
}

function getHeightStorageKey(pathname: string) {
  const normalizedPathname = pathname.replace(/\/+$/, "") || "/";
  return `${giscusHeightStoragePrefix}${normalizedPathname}`;
}

export function createGiscusBootstrapScript() {
  return `try {
  const pathname = location.pathname.replace(/\\/+$/, "") || "/";
  const size = JSON.parse(
    sessionStorage.getItem(${JSON.stringify(giscusHeightStoragePrefix)} + pathname) || "null",
  );
  if (
    size &&
    Number.isFinite(size.width) &&
    Number.isFinite(size.height) &&
    Math.abs(window.innerWidth - size.width) <= ${giscusViewportTolerance}
  ) {
    const height = Math.min(
      ${giscusMaxReservedHeight},
      Math.max(${giscusPlaceholderHeight}, size.height),
    );
    document.documentElement.style.setProperty(${JSON.stringify(giscusReservedHeightVariable)}, height + "px");
  }
} catch {}`;
}

export function readGiscusReservedHeight(pathname: string) {
  try {
    const value: unknown = JSON.parse(
      sessionStorage.getItem(getHeightStorageKey(pathname)) ?? "null",
    );
    if (typeof value !== "object" || value === null) return null;

    const size = value as Partial<GiscusFrameSize>;
    if (
      typeof size.width !== "number" ||
      typeof size.height !== "number" ||
      !Number.isFinite(size.width) ||
      !Number.isFinite(size.height) ||
      Math.abs(window.innerWidth - size.width) > giscusViewportTolerance
    ) {
      return null;
    }

    return Math.min(giscusMaxReservedHeight, Math.max(giscusPlaceholderHeight, size.height));
  } catch {
    return null;
  }
}

export function saveGiscusFrameSize(pathname: string, size: GiscusFrameSize) {
  try {
    sessionStorage.setItem(getHeightStorageKey(pathname), JSON.stringify(size));
  } catch {
    // Reserving the previous height is an optimization; comments still load without storage.
  }
}
