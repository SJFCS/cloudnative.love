import type { Metadata } from "next";
import { BlogTagsPage, getBlogTagsMetadata } from "@/lib/pages/blog-pages";

export const metadata: Metadata = getBlogTagsMetadata("zh");

export default function Page() {
  return <BlogTagsPage lang="zh" />;
}
