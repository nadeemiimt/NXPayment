"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { useRole } from "@/components/auth-gate";
import { ShopSwitcher } from "@/components/shop-switcher";

export const ALERTS_CHANGED = "nx-alerts-changed";

const links = [
  { href: "/merchant", label: "Home", staff: true },
  { href: "/merchant/pending", label: "Confirm", staff: true },
  { href: "/merchant/alerts", label: "Alerts", staff: true },
  { href: "/merchant/payments", label: "Payments", staff: true },
  { href: "/merchant/inventory", label: "Inventory", staff: true },
  { href: "/merchant/loyalty", label: "Loyalty", staff: true },
  { href: "/merchant/reports", label: "Reports" },
  { href: "/merchant/insights", label: "Insights" },
  { href: "/merchant/tally", label: "Tally" },
  { href: "/merchant/shops", label: "Shops" },
  { href: "/merchant/receipts", label: "Receipts" },
  { href: "/merchant/storage", label: "Backup" },
  { href: "/merchant/devices", label: "Devices" },
  { href: "/merchant/onboarding", label: "Setup" },
];

function NavLinks({
  pathname,
  className,
}: {
  pathname: string;
  className?: string;
}) {
  const role = useRole();
  return (
    <div className={className}>
      {links.filter((l) => l.staff || role === "owner").map((l) => {
        const active =
          l.href === "/merchant"
            ? pathname === "/merchant"
            : pathname === l.href || pathname.startsWith(l.href + "/");
        return (
          <Link
            key={l.href}
            href={l.href}
            className={cn(
              "nx-tap inline-flex items-center rounded-md px-3 text-sm whitespace-nowrap",
              active
                ? "bg-[var(--nx-ink)] text-[var(--nx-paper)]"
                : "text-[var(--nx-muted)] hover:bg-[var(--nx-mist)] hover:text-[var(--nx-ink)]"
            )}
          >
            {l.label}
          </Link>
        );
      })}
    </div>
  );
}

export function MerchantNav() {
  const pathname = usePathname();
  const activeLabel =
    links.find((l) =>
      l.href === "/merchant"
        ? pathname === "/merchant"
        : pathname === l.href || pathname.startsWith(l.href + "/")
    )?.label ?? "Menu";

  return (
    <div className="relative z-20 mx-auto w-full max-w-5xl px-4 sm:px-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <details className="md:hidden">
          <summary className="nx-tap list-none inline-flex cursor-pointer items-center gap-2 rounded-md border border-[var(--nx-line)] bg-white/70 px-3 text-sm font-medium text-[var(--nx-ink)] [&::-webkit-details-marker]:hidden">
            <span className="text-[var(--nx-muted)]">Nav</span>
            <span>{activeLabel}</span>
            <span aria-hidden className="text-[var(--nx-muted)]">
              ▾
            </span>
          </summary>
          <nav
            id="merchant-mobile-nav"
            data-merchant-nav
            className="mt-2 grid grid-cols-2 gap-1 rounded-lg border border-[var(--nx-line)] bg-white/90 p-2 backdrop-blur-sm"
          >
            <NavLinks pathname={pathname} className="contents" />
          </nav>
        </details>
        <div className="ml-auto flex items-center gap-3">
          <ShopSwitcher />
          <button
            type="button"
            className="nx-tap rounded-md px-2 text-sm text-[var(--nx-muted)] underline"
            onClick={() => api.logout().finally(() => window.location.assign("/merchant"))}
          >
            Log out
          </button>
        </div>
      </div>

      <nav data-merchant-nav className="hidden gap-1 overflow-x-auto pb-2 md:flex">
        <NavLinks pathname={pathname} className="flex gap-1" />
      </nav>
    </div>
  );
}
