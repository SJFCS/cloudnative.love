const GITHUB_HANDLE_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const GITHUB_PREFIX_PATTERN = /^(?:www\.)?github\.com\/(.+)$/i;
const URL_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i;
const HTTP_URL_PATTERN = /^https?:\/\//i;

export function normalizeResumeGithub(value) {
  if (typeof value !== "string") return undefined;
  const text = value.trim().replace(/^@/, "");
  if (!text) return undefined;

  if (URL_SCHEME_PATTERN.test(text) && !HTTP_URL_PATTERN.test(text)) return undefined;

  if (HTTP_URL_PATTERN.test(text)) {
    try {
      const url = new URL(text);
      if (!url.hostname || url.username || url.password) return undefined;
      return url.href;
    } catch {
      return undefined;
    }
  }

  if (GITHUB_PREFIX_PATTERN.test(text)) {
    try {
      const url = new URL(`https://${text}`);
      if (!url.hostname) return undefined;
      return url.href;
    } catch {
      return undefined;
    }
  }

  return GITHUB_HANDLE_PATTERN.test(text) ? text : undefined;
}

export function normalizeResumeBlog(value) {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (!text) return undefined;
  if (URL_SCHEME_PATTERN.test(text) && !HTTP_URL_PATTERN.test(text)) return undefined;

  const candidate = HTTP_URL_PATTERN.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(candidate);
    if (!url.hostname || url.username || url.password) return undefined;
  } catch {
    return undefined;
  }
  return text;
}

export function buildResumeMetadataItems(metadata) {
  const items = [];

  if (metadata.age !== undefined) {
    items.push({
      key: "age",
      icon: "user",
      label: `${metadata.age}岁`,
    });
  }

  if (metadata.phone) {
    items.push({
      key: "phone",
      icon: "phone",
      label: metadata.phone,
    });
  }

  if (metadata.email) {
    items.push({
      key: "email",
      icon: "mail",
      label: metadata.email,
      href: `mailto:${metadata.email}`,
    });
  }

  if (metadata.github) {
    items.push({
      key: "github",
      icon: "github",
      ...describeGithub(metadata.github),
    });
  }

  if (metadata.blog) {
    items.push({
      key: "blog",
      icon: "globe",
      label: metadata.blog,
      href: HTTP_URL_PATTERN.test(metadata.blog) ? metadata.blog : `https://${metadata.blog}`,
    });
  }

  return items;
}

function describeGithub(value) {
  if (HTTP_URL_PATTERN.test(value)) {
    try {
      const url = new URL(value);
      const pathname = url.pathname.replace(/\/+$/, "");
      const isGithubHost = /(?:^|\.)github\.com$/i.test(url.hostname);
      const host = isGithubHost ? "github.com" : url.hostname.replace(/^www\./i, "");
      return {
        label: `${host}${pathname}`,
        href: url.href,
      };
    } catch {
      // Fall through to the handle mapping below.
    }
  }

  const handle = GITHUB_PREFIX_PATTERN.test(value)
    ? value.replace(GITHUB_PREFIX_PATTERN, "$1")
    : value;
  return {
    label: `github.com/${handle}`,
    href: `https://github.com/${handle}`,
  };
}
