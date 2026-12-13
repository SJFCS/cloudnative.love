import {
  ArrowUpRight,
  BookOpenText,
  Code2,
  ExternalLink,
  House,
  Link2,
  Mail,
  Newspaper,
  Rss,
  SquareTerminal,
} from "lucide-react";
import { GitHubIcon } from "./github-icon";

const iconProps = {
  "aria-hidden": true,
  className: "size-4",
} as const;

export function HomeActionIcon({ name }: { name?: string }) {
  const icon = name
    ?.trim()
    .toLowerCase()
    .replace(/^[^:]+:/, "");

  switch (icon) {
    case "book":
    case "book-open":
    case "book-open-text":
    case "docs":
      return <BookOpenText {...iconProps} />;
    case "newspaper":
    case "blog":
    case "notes":
      return <Newspaper {...iconProps} />;
    case "github":
    case "git":
      return <GitHubIcon {...iconProps} />;
    case "rss":
    case "subscribe":
      return <Rss {...iconProps} />;
    case "terminal":
    case "square-terminal":
      return <SquareTerminal {...iconProps} />;
    case "code":
    case "code-2":
      return <Code2 {...iconProps} />;
    case "external":
    case "external-link":
      return <ExternalLink {...iconProps} />;
    case "home":
    case "house":
      return <House {...iconProps} />;
    case "link":
      return <Link2 {...iconProps} />;
    case "mail":
    case "email":
      return <Mail {...iconProps} />;
    default:
      return <ArrowUpRight {...iconProps} />;
  }
}
