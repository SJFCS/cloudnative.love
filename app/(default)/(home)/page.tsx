import { getHomeMetadata, HomePageView } from "@/lib/pages/home-page";

export const metadata = getHomeMetadata("zh");

export default function Page() {
  return <HomePageView lang="zh" />;
}
