import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./resume.css";

export const metadata: Metadata = {
  title: "加密简历 · cloudnative.love",
  description: "通过静态密文与浏览器端 Web Crypto 解锁的个人简历。",
  icons: {
    icon: "/icon.svg",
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
