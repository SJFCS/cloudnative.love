const iconCache = new Map<string, Promise<IconifySvg | null>>();

export interface IconifySvg {
  body: string;
  prefix: string;
  viewBox: string;
}

const iconFallback = (
  <svg
    aria-hidden="true"
    className="inline-block shrink-0"
    height="1em"
    viewBox="0 0 1 1"
    width="1em"
  />
);

export function resolveIconifyIcon(name: string | undefined, className?: string) {
  if (!name) return;

  return <IconifyIcon name={name.trim().toLowerCase()} className={className} />;
}

export function loadIconifySvg(name: string | undefined) {
  const normalized = name?.trim().toLowerCase();
  if (!normalized) return Promise.resolve(null);

  return loadIconSvg(normalized);
}

async function IconifyIcon({ name, className }: { name: string; className?: string }) {
  const icon = await loadIconifySvg(name);
  if (!icon) {
    if (!className) return iconFallback;
    return (
      <svg aria-hidden="true" className={className} height="1em" viewBox="0 0 1 1" width="1em" />
    );
  }

  return (
    <svg
      aria-hidden="true"
      className={["iconify", `iconify--${icon.prefix}`, className].filter(Boolean).join(" ")}
      height="1em"
      role="img"
      viewBox={icon.viewBox}
      width="1em"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG is fetched from the trusted Iconify API
      dangerouslySetInnerHTML={{ __html: icon.body }}
    />
  );
}

function loadIconSvg(name: string) {
  const cached = iconCache.get(name);
  if (cached) return cached;

  const request = fetchIconSvg(name).then((icon) => {
    if (!icon) iconCache.delete(name);
    return icon;
  });
  iconCache.set(name, request);
  return request;
}

async function fetchIconSvg(name: string): Promise<IconifySvg | null> {
  const [prefix, iconName, ...rest] = name.split(":");
  if (!prefix || !iconName || rest.length > 0) return null;

  try {
    const response = await fetch(
      `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(iconName)}.svg`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) return null;

    const svg = await response.text();
    const match = /^<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/.exec(svg);
    if (!match) return null;

    return {
      body: match[2],
      prefix,
      viewBox: /\bviewBox="([^"]+)"/.exec(match[1])?.[1] ?? "0 0 16 16",
    };
  } catch {
    return null;
  }
}
