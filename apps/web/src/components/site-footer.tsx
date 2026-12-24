import { Link } from "@tanstack/react-router";

import { APP_VERSION } from "@/lib/app-info";

const FOOTER_LINK_CLASS =
  "rounded px-1.5 py-0.5 transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

export function SiteFooter() {
  return (
    <footer className="relative z-10 shrink-0 border-t border-border/50 bg-background/60 backdrop-blur-sm">
      <div className="mx-auto flex h-10 w-full max-w-6xl items-center justify-between gap-4 px-3 text-xs text-muted-foreground sm:px-6">
        <span className="truncate font-mono">Modern OJ · v{APP_VERSION}</span>
        <nav aria-label="页脚导航" className="flex shrink-0 items-center gap-2 sm:gap-3">
          <Link
            to="/changelog"
            className={FOOTER_LINK_CLASS}
            activeProps={{ className: "font-medium text-foreground" }}
          >
            更新日志
          </Link>
          <span aria-hidden="true" className="text-border">
            ·
          </span>
          <Link
            to="/about"
            className={FOOTER_LINK_CLASS}
            activeProps={{ className: "font-medium text-foreground" }}
          >
            关于
          </Link>
        </nav>
      </div>
    </footer>
  );
}
