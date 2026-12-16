export interface BlogReturnLocation {
  postUrl: string;
  listUrl: string;
  scrollY: number;
}

const storageKey = "cloudnative-love:blog-return:v1";

function normalizeLocation(location: BlogReturnLocation): BlogReturnLocation {
  return {
    postUrl: location.postUrl,
    listUrl: location.listUrl,
    scrollY: Math.max(0, location.scrollY),
  };
}

function isBlogReturnLocation(value: unknown): value is BlogReturnLocation {
  if (typeof value !== "object" || value === null) return false;

  const location = value as Partial<BlogReturnLocation>;
  return (
    typeof location.postUrl === "string" &&
    location.postUrl.startsWith("/") &&
    typeof location.listUrl === "string" &&
    location.listUrl.startsWith("/") &&
    typeof location.scrollY === "number" &&
    Number.isFinite(location.scrollY)
  );
}

export function readBlogReturnLocation(): BlogReturnLocation | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    return isBlogReturnLocation(value) ? normalizeLocation(value) : null;
  } catch {
    return null;
  }
}

export function writeBlogReturnLocation(location: BlogReturnLocation) {
  if (!isBlogReturnLocation(location)) return;

  try {
    sessionStorage.setItem(storageKey, JSON.stringify(normalizeLocation(location)));
  } catch {
    // Return navigation still works when storage is unavailable.
  }
}
