"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ShopSwitcher } from "@/components/shop-switcher";

/** Sent by the Alerts page so the count here changes at once. */
export const ALERTS_CHANGED = "nx-alerts-changed";

const links = [
  { href: "/merchant", label: "Home" },
  { href: "/merchant/pending", label: "Confirm" },
  { href: "/merchant/payments", label: "Payments" },
  { href: "/merchant/till", label: "Till" },
  { href: "/merchant/alerts", label: "Alerts" },
  { href: "/merchant/reports", label: "Reports" },
  { href: "/merchant/insights", label: "Insights" },
  { href: "/merchant/inventory", label: "Inventory" },
  { href: "/merchant/loyalty", label: "Loyalty" },
  { href: "/merchant/shops", label: "Shops" },
  { href: "/merchant/storage", label: "Storage" },
  { href: "/merchant/receipts", label: "Receipts" },
  { href: "/merchant/tally", label: "Tally" },
  { href: "/merchant/onboarding", label: "Setup" },
];

function NavLinks({
  pathname,
  alertCount,
  className,
}: {
  pathname: string;
  alertCount: number;
  className?: string;
}) {
  return (
    <div className={className}>
      {links.map((l) => {
        const active =
          l.href === "/merchant"
            ? pathname === "/merchant"
            : pathname === l.href || pathname.startsWith(l.href + "/");
        return (
          <Link
            key={l.href}
            href={l.href}
            className={cn(
              "nx-tap inline-flex items-center rounded-md px-3 text-sm whitespace-nowrap md:px-2.5",
              active
                ? "bg-[var(--nx-ink)] text-[var(--nx-paper)]"
                : "text-[var(--nx-muted)] hover:bg-[var(--nx-mist)] hover:text-[var(--nx-ink)]"
            )}
          >
            {l.label}
            {l.href === "/merchant/alerts" && alertCount > 0 && (
              <span className="ml-1.5 rounded-full bg-[#9B2C2C] px-1.5 text-xs font-medium text-white">
                {alertCount}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}

export function MerchantNav() {
  const pathname = usePathname();
  const [alertCount, setAlertCount] = useState(0);

  useEffect(() => {
    const load = () => api.listAlerts().then((r) => setAlertCount(r.toReview)).catch(() => undefined);
    const onChange = (e: Event) => setAlertCount((e as CustomEvent<number>).detail);
    load();
    const timer = setInterval(load, 15_000);
    window.addEventListener(ALERTS_CHANGED, onChange);
    return () => {
      clearInterval(timer);
      window.removeEventListener(ALERTS_CHANGED, onChange);
    };
  }, []);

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
            <NavLinks pathname={pathname} alertCount={alertCount} className="contents" />
          </nav>
        </details>
        <div className="ml-auto">
          <ShopSwitcher />
        </div>
      </div>

      <nav data-merchant-nav className="hidden pb-2 md:block">
        <NavLinks pathname={pathname} alertCount={alertCount} className="flex flex-wrap gap-0.5" />
      </nav>
    </div>
  );
}
