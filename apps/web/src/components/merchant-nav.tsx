"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { useRole } from "@/components/auth-gate";
import { ShopSwitcher } from "@/components/shop-switcher";

export const ALERTS_CHANGED = "nx-alerts-changed";

interface NavLink {
  href: string;
  label: string;
  /** Cashiers see it too. */
  staff?: boolean;
  /** Always visible. Everything else sits under More. */
  daily?: boolean;
}

const links: NavLink[] = [
  { href: "/merchant", label: "Home", staff: true, daily: true },
  { href: "/merchant/pending", label: "Confirm", staff: true, daily: true },
  { href: "/merchant/payments", label: "Payments", staff: true, daily: true },
  { href: "/merchant/inventory", label: "Inventory", staff: true, daily: true },
  { href: "/merchant/reports", label: "Reports", daily: true },
  { href: "/merchant/alerts", label: "Alerts", staff: true },
  { href: "/merchant/loyalty", label: "Loyalty", staff: true },
  { href: "/merchant/insights", label: "Insights" },
  { href: "/merchant/tally", label: "Tally" },
  { href: "/merchant/shops", label: "Shops" },
  { href: "/merchant/receipts", label: "Receipts" },
  { href: "/merchant/storage", label: "Backup" },
  { href: "/merchant/devices", label: "Devices" },
  { href: "/merchant/onboarding", label: "Setup" },
];

const isActive = (href: string, pathname: string) =>
  pathname === href || (href !== "/merchant" && pathname.startsWith(`${href}/`));

const entryClass = (active: boolean) =>
  cn(
    "nx-tap inline-flex items-center justify-center rounded-md px-3 text-sm whitespace-nowrap",
    active
      ? "bg-[var(--nx-ink)] text-[var(--nx-paper)]"
      : "text-[var(--nx-muted)] hover:bg-[var(--nx-mist)] hover:text-[var(--nx-ink)]"
  );

function Entry({ link, pathname, className }: { link: NavLink; pathname: string; className?: string }) {
  const active = isActive(link.href, pathname);
  return (
    <Link
      href={link.href}
      aria-current={active ? "page" : undefined}
      className={cn(entryClass(active), className)}
    >
      {link.label}
    </Link>
  );
}

function More({ items, pathname }: { items: NavLink[]; pathname: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="merchant-more"
        className={cn(entryClass(items.some((l) => isActive(l.href, pathname))), "w-full gap-1.5")}
        onClick={() => setOpen(!open)}
      >
        More <span aria-hidden>▾</span>
      </button>
      {open && (
        <div
          id="merchant-more"
          className="absolute right-0 z-30 mt-1 flex w-48 flex-col gap-1 rounded-lg border border-[var(--nx-line)] bg-white p-2 shadow-lg md:left-0 md:right-auto"
          onClick={() => setOpen(false)}
        >
          {items.map((l) => (
            <Entry key={l.href} link={l} pathname={pathname} className="justify-start" />
          ))}
        </div>
      )}
    </div>
  );
}

export function MerchantNav() {
  const pathname = usePathname();
  const owner = useRole() === "owner";
  const allowed = links.filter((l) => l.staff || owner);
  const rest = allowed.filter((l) => !l.daily);
  // A menu holding one page is only an extra tap.
  const visible = rest.length > 1 ? allowed.filter((l) => l.daily) : allowed;

  return (
    <div className="relative z-20 mx-auto w-full max-w-5xl px-4 sm:px-5">
      <div className="mb-2 flex items-center justify-end gap-3">
        <ShopSwitcher />
        <button
          type="button"
          className="nx-tap rounded-md px-2 text-sm text-[var(--nx-muted)] underline"
          onClick={() => api.logout().finally(() => window.location.assign("/merchant"))}
        >
          Log out
        </button>
      </div>

      <nav data-merchant-nav aria-label="Merchant" className="grid grid-cols-3 gap-1 pb-2 md:flex">
        {visible.map((l) => (
          <Entry key={l.href} link={l} pathname={pathname} />
        ))}
        {rest.length > 1 && <More items={rest} pathname={pathname} />}
      </nav>
    </div>
  );
}
