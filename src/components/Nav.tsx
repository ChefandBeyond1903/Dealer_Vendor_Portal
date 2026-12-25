"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logout } from "@/app/actions";
import { can, PAGE_NEEDS } from "@/lib/permissions";

/* The POS's menu: workflow groups on top, the active group's pages underneath, a drawer on phones. */

type Item = { href: string; label: string };
type Group = { label: string; items: Item[] };

const DEALER: Group[] = [
  {
    label: "Sales",
    items: [
      { href: "/dealer/quotes", label: "Quotes" },
      { href: "/dealer/invoices", label: "Invoices" },
    ],
  },
  { label: "Customers", items: [{ href: "/dealer/customers", label: "Customers" }] },
  {
    label: "Inventory & Vendors",
    items: [
      { href: "/dealer/catalog", label: "Products" },
      { href: "/dealer", label: "Vendors" },
      { href: "/dealer/orders", label: "Purchase Orders" },
      { href: "/dealer/bills", label: "Bills" },
      { href: "/dealer/inventory", label: "Inventory" },
    ],
  },
  { label: "Settings", items: [{ href: "/settings", label: "Settings" }] },
];

const VENDOR: Group[] = [
  {
    label: "Sales",
    items: [
      { href: "/vendor/orders", label: "Sales Orders" },
      { href: "/vendor/invoices", label: "Invoices" },
    ],
  },
  {
    label: "Customers",
    items: [
      { href: "/vendor", label: "Dealers" },
      { href: "/vendor/pricing", label: "Pricing & Terms" },
      { href: "/vendor/shipping", label: "Shipping" },
    ],
  },
  {
    label: "Purchasing",
    items: [
      { href: "/vendor/purchasing", label: "Purchase Orders" },
      { href: "/vendor/bills", label: "Bills" },
    ],
  },
  {
    label: "Inventory",
    items: [
      { href: "/vendor/products", label: "Products" },
      { href: "/vendor/warehouses", label: "Warehouses" },
      { href: "/vendor/stock-history", label: "Stock History" },
    ],
  },
  { label: "Settings", items: [{ href: "/settings", label: "Settings" }] },
];

const MENUS = { DEALER, VENDOR, ADMIN: [{ label: "Accounts", items: [{ href: "/admin", label: "Accounts" }] }] };

const IDLE_MS = 10 * 60 * 1000;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /^[a-z0-9]/i.test(w) && w.toLowerCase() !== "and")
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";

const icon = (path: string) => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
    <path d={path} />
  </svg>
);

export function Nav({
  kind,
  approved,
  company,
  person,
  role,
  permissions,
}: {
  role: string;
  permissions: string[];
  kind: keyof typeof MENUS;
  approved: boolean;
  company: string;
  person: string;
}) {
  const pathname = usePathname();
  // Which page the drawer was opened on, so moving anywhere closes it.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;

  useEffect(() => {
    if (!open) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [open]);

  // Signs out after 10 minutes with no activity, like the POS.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => logout(), IDLE_MS);
    };
    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel", "paste", "input", "focus"];
    for (const e of events) window.addEventListener(e, reset, { passive: true });
    reset();
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, reset);
    };
  }, []);

  // Pages for approved companies only are left out until then.
  const allowed = (approved ? MENUS[kind] : MENUS[kind].filter((g) => g.label === "Settings"))
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => !PAGE_NEEDS[i.href] || can({ role, permissions }, ...PAGE_NEEDS[i.href])),
    }))
    .filter((g) => g.items.length);
  // Admins also manage their company's users.
  const users = { href: "/users", label: "Users" };
  const groups =
    role !== "ADMIN" || !approved
      ? allowed
      : allowed.some((g) => g.label === "Settings")
        ? allowed.map((g) => (g.label === "Settings" ? { ...g, items: [users, ...g.items] } : g))
        : [...allowed, { label: "Users", items: [users] }];
  // "/dealer" and "/vendor" are pages of their own, not parents of every page below them.
  const isActive = (href: string) =>
    href === "/dealer"
      ? pathname === href || pathname.startsWith("/dealer/vendors")
      : href === "/vendor"
        ? pathname === href
        : pathname.startsWith(href);
  const active = groups.find((g) => g.items.some((i) => isActive(i.href)));

  const badge = (
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-indigo-600 text-xs font-bold text-white">
      {initials(company)}
    </span>
  );

  return (
    <>
      <header className="no-print sticky top-0 z-40 border-b border-zinc-200 bg-white">
        <div className="flex h-14 items-center px-2 lg:hidden">
          <button
            onClick={() => setOpenedOn(pathname)}
            className="flex min-w-0 items-center gap-2 rounded-md py-1.5 pl-2 pr-3 font-semibold tracking-tight hover:bg-zinc-50"
            aria-label="Open menu"
          >
            {icon("M2 4.5h14M2 9h14M2 13.5h14")}
            {badge}
            <span className="truncate">{company}</span>
          </button>
        </div>

        <div className="hidden w-full flex-col px-4 lg:flex">
          <div className="flex h-14 items-center gap-1">
            <span className="mr-4 flex shrink-0 items-center gap-2 font-semibold tracking-tight">
              {badge}
              {company}
            </span>
            <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
              {groups.map((g) => (
                <Link
                  key={g.label}
                  href={g.items[0].href}
                  className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    g === active ? "bg-zinc-100 text-zinc-900" : "text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800"
                  }`}
                >
                  {g.label}
                </Link>
              ))}
            </nav>
            <div className="flex shrink-0 items-center gap-3 pl-2 text-sm">
              <span className="whitespace-nowrap text-zinc-500">{person}</span>
              <form action={logout}>
                <button className="btn-secondary whitespace-nowrap">Sign out</button>
              </form>
            </div>
          </div>
          {active && active.items.length > 1 && (
            <div className="-mt-px flex flex-wrap items-center gap-1 border-t border-zinc-100 py-2">
              {active.items.map((i) => (
                <Link
                  key={i.href}
                  href={i.href}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    isActive(i.href) ? "bg-indigo-50 text-indigo-700" : "text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800"
                  }`}
                >
                  {i.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="portal-overlay absolute inset-0 bg-black/50" onClick={() => setOpenedOn(null)} aria-hidden="true" />
          <div className="portal-drawer absolute inset-y-0 left-0 flex w-[82%] max-w-xs flex-col bg-zinc-900 text-zinc-100 shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-zinc-800 px-4 pb-3 pt-5">
              <div className="flex min-w-0 items-center gap-2.5">
                {badge}
                <p className="truncate font-semibold tracking-tight">{company}</p>
              </div>
              <button
                onClick={() => setOpenedOn(null)}
                className="shrink-0 rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                aria-label="Close menu"
              >
                {icon("M3.5 3.5l11 11M14.5 3.5l-11 11")}
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-2">
              {groups.map((g) => (
                <div key={g.label} className="py-1.5 first:pt-0">
                  {g.items.length > 1 && (
                    <p className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{g.label}</p>
                  )}
                  {g.items.map((i) => (
                    <Link
                      key={i.href}
                      href={i.href}
                      onClick={() => setOpenedOn(null)}
                      className={`block border-l-[3px] px-4 py-2.5 text-[15px] font-medium ${
                        isActive(i.href)
                          ? "border-indigo-500 bg-zinc-800 text-white"
                          : "border-transparent text-zinc-300 hover:bg-zinc-800/60 hover:text-white"
                      }`}
                    >
                      {i.label}
                    </Link>
                  ))}
                </div>
              ))}
            </nav>
            <div className="border-t border-zinc-800 px-4 py-3">
              <p className="truncate text-sm font-semibold">{person}</p>
              <form action={logout}>
                <button className="mt-0.5 text-xs text-zinc-400 hover:text-white">Sign out</button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
