import { HomeLayout } from "fumadocs-ui/layouts/home";
import { baseOptions } from "@/lib/layout.shared";
import "../../home.css";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <HomeLayout {...baseOptions("zh")} className="min-h-0 overflow-hidden">
      {children}
    </HomeLayout>
  );
}
