"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:h-16 sm:px-6">
        <Link href="/" className="group flex items-baseline gap-2">
          <span className="text-[17px] font-semibold tracking-tight text-foreground">BillSheet</span>
          <span className="hidden text-xs text-muted-foreground sm:inline">on this device</span>
        </Link>
        <nav className="flex items-center gap-1">
          <Link
            href="/"
            className={cn(
              "rounded-full px-3 py-1.5 text-sm transition-colors",
              pathname === "/" ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
            )}
          >
            Scan
          </Link>
          <Link
            href="/settings"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors",
              pathname === "/settings"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Settings2 className="size-3.5" />
            Settings
          </Link>
        </nav>
      </div>
    </header>
  );
}
