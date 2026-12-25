/*
 * Who in a company can do what. Admins can do everything; managers and sales
 * people have exactly what their admin has ticked.
 */

type Kind = "VENDOR" | "DEALER" | "ADMIN";

export const ROLES = { ADMIN: "Admin", MANAGER: "Manager", SALES: "Sales person" } as const;
export type Role = keyof typeof ROLES;

const DEALER = [
  ["quotes", "Quotes: see, create and edit"],
  ["invoices", "Invoices: see, create and edit"],
  ["invoice_delete", "Delete quotes and invoices"],
  ["payments", "Record payments"],
  ["customers", "Customers"],
  ["products", "Products list, with your cost"],
  ["prices", "Change selling prices"],
  ["inventory", "Inventory"],
  ["purchase_orders", "Purchase orders"],
  ["bills", "Bills, expenses and rebates"],
  ["vendors", "Vendors and access requests"],
  ["settings", "Company settings"],
] as const;

const VENDOR = [
  ["sales_orders", "Sales orders: see, ship and cancel"],
  ["invoices", "Invoices: see and edit"],
  ["invoice_delete", "Delete invoices"],
  ["payments", "Record payments"],
  ["products", "Products: add, edit and delete"],
  ["stock", "Warehouses and stock"],
  ["purchasing", "Purchase orders and bills"],
  ["dealers", "Approve dealers"],
  ["pricing", "Dealer pricing and terms"],
  ["shipping", "Shipping rates"],
  ["settings", "Company settings"],
] as const;

export type Permission = (typeof DEALER)[number][0] | (typeof VENDOR)[number][0];

export const permissionsFor = (kind: Kind): readonly (readonly [Permission, string])[] =>
  kind === "DEALER" ? DEALER : kind === "VENDOR" ? VENDOR : [];

/** What a role starts with, before the admin changes anything. */
export function defaultPermissions(role: Role, kind: Kind): Permission[] {
  const all = permissionsFor(kind).map(([key]) => key);
  if (role === "ADMIN") return all;
  if (role === "MANAGER") return all.filter((p) => p !== "invoice_delete" && p !== "settings");
  return all.filter((p) => (kind === "DEALER" ? ["quotes", "invoices", "customers"] : ["sales_orders", "invoices"]).includes(p));
}

/** What each role may do in one company: the admin's choice, else the usual. */
export function rolePermissions(kind: Kind, saved: { managerPermissions: string | null; salesPermissions: string | null }) {
  const pick = (role: Role, list: string | null) =>
    list === null ? defaultPermissions(role, kind) : permissionsFor(kind).map(([key]) => key).filter((key) => list.split(",").includes(key));
  return {
    ADMIN: defaultPermissions("ADMIN", kind),
    MANAGER: pick("MANAGER", saved.managerPermissions),
    SALES: pick("SALES", saved.salesPermissions),
  } satisfies Record<Role, Permission[]>;
}

type Who = { role: string; permissions: string[] };

export const can = (who: Who, ...any: Permission[]) => who.role === "ADMIN" || any.some((p) => who.permissions.includes(p));

/** The menu pages that need a permission (any one of those listed). */
export const PAGE_NEEDS: Record<string, Permission[]> = {
  "/dealer/quotes": ["quotes"],
  "/dealer/invoices": ["invoices"],
  "/dealer/customers": ["customers"],
  "/dealer/catalog": ["products"],
  "/dealer": ["vendors"],
  "/dealer/orders": ["purchase_orders"],
  "/dealer/bills": ["bills"],
  "/dealer/inventory": ["inventory"],
  "/vendor/orders": ["sales_orders"],
  "/vendor/invoices": ["invoices"],
  "/vendor": ["dealers"],
  "/vendor/products": ["products"],
  "/vendor/pricing": ["pricing"],
  "/vendor/shipping": ["shipping"],
  "/vendor/purchasing": ["purchasing"],
  "/vendor/bills": ["purchasing"],
  "/vendor/warehouses": ["stock"],
  "/vendor/stock-history": ["stock"],
};

/** Where someone starts after signing in: their home page, else the first page they can use. */
export function firstPage(kind: Kind, who: Who): string {
  if (kind === "ADMIN") return "/admin";
  const home = kind === "DEALER" ? "/dealer" : "/vendor";
  const mine = Object.keys(PAGE_NEEDS).filter((p) => p.startsWith(home) && can(who, ...PAGE_NEEDS[p]));
  return mine.includes(home) ? home : (mine[0] ?? "/no-access");
}
