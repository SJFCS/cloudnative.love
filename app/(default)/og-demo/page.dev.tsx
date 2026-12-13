import type { Metadata } from "next";
import { SitePage } from "@/components/site-page";
import { ogDemoContent, ogDemoVariants, ogPaletteNames } from "@/lib/og/demo";

export const metadata: Metadata = {
  title: "OG 图片预览",
  robots: {
    index: false,
    follow: false,
  },
};

export default function Page() {
  return (
    <SitePage contentWidth="full">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-12">
        <header className="flex max-w-3xl flex-col gap-3">
          <p className="text-xs font-medium tracking-[0.18em] text-fd-primary uppercase">
            Development preview
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">OG 图片预览</h1>
          <p className="text-fd-muted-foreground">
            同一组标题、描述和站点信息，展示全部 {ogDemoVariants.length} 种背景构图。点击可打开
            `1200×630` 原图。
          </p>
          <p className="text-sm text-fd-muted-foreground">
            示例内容：{ogDemoContent.title} · {ogDemoContent.description} · {ogDemoContent.site}
          </p>
        </header>

        <div className="grid gap-6 md:grid-cols-2">
          {ogDemoVariants.map((variant) => {
            const src = `/og-demo/image/?composition=${variant.composition}&palette=${variant.palette}`;

            return (
              <section
                key={variant.composition}
                className="overflow-hidden rounded-2xl border bg-fd-card shadow-sm"
              >
                <a href={src} target="_blank" rel="noreferrer" className="block bg-fd-muted/30">
                  {/* biome-ignore lint/performance/noImgElement: Development-only OG preview. */}
                  <img
                    src={src}
                    alt={`${variant.label} OG 图片预览`}
                    width={1200}
                    height={630}
                    loading="lazy"
                    className="aspect-[1200/630] w-full object-cover"
                  />
                </a>
                <div className="flex items-start justify-between gap-4 p-4">
                  <div className="flex flex-col gap-1">
                    <h2 className="font-medium">{variant.label}</h2>
                    <p className="text-sm text-fd-muted-foreground">{variant.description}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-fd-muted-foreground">
                    <span className="rounded-full border px-2 py-1 font-mono">
                      {variant.composition}
                    </span>
                    <span>{ogPaletteNames[variant.palette]}</span>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </SitePage>
  );
}
