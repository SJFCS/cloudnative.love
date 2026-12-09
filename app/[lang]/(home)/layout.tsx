import { HomeLayout } from "fumadocs-ui/layouts/home";
import { HomeThemeCycleButton } from "@/components/theme-cycle-button";
import { baseOptions } from "@/lib/layout.shared";

export default async function Layout({ params, children }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  const options = baseOptions(lang);

  return (
    <HomeLayout
      {...options}
      slots={{
        ...options.slots,
        themeSwitch: HomeThemeCycleButton,
      }}
    >
      {children}
    </HomeLayout>
  );
}
