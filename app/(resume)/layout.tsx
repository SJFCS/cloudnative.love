import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getContentConfig } from "@/lib/content-config";
import "./resume.css";

const { site } = getContentConfig();

export const metadata: Metadata = {
  title: `加密简历 · ${site.title}`,
  description: "通过静态密文与浏览器端 Web Crypto 解锁的个人简历。",
  icons: {
    icon: site.favicon,
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default function ResumeRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="resume-body">{children}</body>
    </html>
  );
}
