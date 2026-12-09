"use client";

export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      // biome-ignore lint/security/noDangerouslySetInnerHtml: the caller passes static script content
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
