import { localizedLanguages } from "@/lib/i18n-routes";
import { getHomeMetadata, HomePageView } from "@/lib/pages/home-page";

export function generateStaticParams() {
  return localizedLanguages.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return getHomeMetadata(lang);
}

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <HomePageView lang={lang} />;
}
