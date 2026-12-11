import type { Metadata } from "next";
import { BlogListPage, getBlogListMetadata } from "@/lib/pages/blog-pages";

export const metadata: Metadata = getBlogListMetadata("zh");

export default function Page() {
  return <BlogListPage lang="zh" />;
}
