import "server-only";
import { DEFAULT_TERMS_DAYS } from "@/lib/terms";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { CompanyStatus, CompanyType } from "@prisma/client";
import { db } from "@/lib/db";
import { storeSelect } from "@/lib/store";
import { dealerDetails } from "@/lib/dealerDetails";
import { can, firstPage, rolePermissions, type Permission } from "@/lib/permissions";
import { effectiveDiscount, netCost } from "@/lib/pricing";
import { sessionUserId } from "@/lib/session";

/*
 * Data access layer — the only place pages and API routes read company data.
 *
 * The rule that keeps companies apart: the company id always comes from the
 * signed-in user's record, never from the URL, a form or a request body. Every
 * new query for private data must filter by `viewer.company.id`.
 */

export type Viewer = {
  id: string;
  name: string;
  email: string;
  role: string;
  permissions: string[];
  /** The one warehouse this person works in, or null for all of them. */
  warehouseId: string | null;
  company: { id: string; name: string; type: CompanyType; status: CompanyStatus };
};

const HOMES = { VENDOR: "/vendor", DEALER: "/dealer", ADMIN: "/admin" } as const;

export const homeFor = (type: CompanyType) => HOMES[type];

/** Where a signed-in account belongs, approved or not. */
export const landingFor = (v: Viewer) => (v.company.status === "APPROVED" ? firstPage(v.company.type, v) : "/pending");

/**
 * Whoever is signed in, whether or not their company is approved. Only for the
 * waiting and settings pages — everything else uses getViewer.
 */
export const getAccount = cache(async (): Promise<Viewer | null> => {
  const id = await sessionUserId();
  if (!id) return null;
  const user = await db.user.findUnique({
    where: { id, active: true },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      permissions: true,
      warehouseId: true,
      company: { select: { id: true, name: true, type: true, status: true } },
    },
  });
  return (
    user && {
      ...user,
      permissions: user.permissions.split(",").filter(Boolean),
      // Admins always see every warehouse.
      warehouseId: user.role === "ADMIN" ? null : user.warehouseId,
    }
  );
});

/** The signed-in user of an APPROVED company, or null. Checked on every request. */
export async function getViewer(): Promise<Viewer | null> {
  const account = await getAccount();
  return account?.company.status === "APPROVED" ? account : null;
}

/**
 * For pages and actions: signed in, the right kind of company, and allowed to
 * do this (any one of `need`; null is open to everyone in the company).
 */
export async function requireCompanyType(type: CompanyType, need: Permission | Permission[] | null): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect((await getAccount()) ? "/pending" : "/login");
  if (viewer.company.type !== type) redirect(landingFor(viewer));
  if (need && !can(viewer, ...[need].flat())) redirect("/no-access");
  return viewer;
}

/** For the Users page: the company's admins only. */
export async function requireAdmin(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect((await getAccount()) ? "/pending" : "/login");
  if (viewer.role !== "ADMIN") redirect("/no-access");
  return viewer;
}

export async function getRolePermissions(viewer: Viewer) {
  const saved = await db.company.findUniqueOrThrow({
    where: { id: viewer.company.id },
    select: { managerPermissions: true, salesPermissions: true },
  });
  return rolePermissions(viewer.company.type, saved);
}

export function listUsers(viewer: Viewer) {
  return db.user.findMany({
    where: { companyId: viewer.company.id },
    select: { id: true, name: true, email: true, role: true, permissions: true, active: true, warehouseId: true },
    orderBy: { createdAt: "asc" },
  });
}

/** Vendor side: every dealer that has asked this vendor for access. */
export async function listDealerRequests(viewer: Viewer) {
  const contact = { contactName: true, phone: true, email: true, address: true, city: true, state: true, zip: true } as const;
  const rows = await db.connection.findMany({
    where: { vendorId: viewer.company.id, dealer: { status: "APPROVED" } },
    select: {
      id: true,
      status: true,
      groupId: true,
      discountBps: true,
      termsDays: true,
      group: { select: { discountBps: true } },
      notes: true,
      ...contact,
      // Company contact details only — never its people or other data.
      dealer: { select: { name: true, ...contact } },
    },
    orderBy: { requestedAt: "asc" },
  });
  // A dealer that isn't approved shows its name and nothing else.
  return rows.map((r) =>
    r.status === "APPROVED" ? r : { ...r, dealer: { name: r.dealer.name, contactName: "", phone: "", email: "", address: "", city: "", state: "", zip: "" } },
  );
}

const productFields = {
  id: true,
  modelNumber: true,
  sku: true,
  category: true,
  description: true,
  listPriceCents: true,
  mapPriceCents: true,
  umrpCents: true,
  weightLb: true,
  widthIn: true,
  depthIn: true,
  heightIn: true,
  active: true,
  specSheet: { select: { fileName: true } },
} as const;

const shippingFields = {
  basis: true,
  freeFrom: true,
  rates: { select: { minimum: true, costCents: true }, orderBy: { minimum: "asc" } },
} as const;

/** Vendor side: the viewer's own shipping settings. */
export function getOwnShipping(viewer: Viewer) {
  return db.shippingRule.findUnique({ where: { vendorId: viewer.company.id }, select: shippingFields });
}

// What dealers may know about stock: quantities and arrival date per warehouse —
// not history, notes or addresses.
const dealerStockSelect = {
  where: { OR: [{ available: { gt: 0 } }, { onOrder: { gt: 0 } }] },
  select: { available: true, onOrder: true, eta: true, warehouse: { select: { name: true } } },
  orderBy: { warehouse: { nameKey: "asc" as const } },
};


/** The vendors that have approved this dealer, with what's needed to work out cost. */
function approvedVendorLinks(viewer: Viewer) {
  if (viewer.company.type !== "DEALER") return Promise.resolve([]);
  return db.connection.findMany({
    where: { dealerId: viewer.company.id, status: "APPROVED", vendor: { status: "APPROVED" } },
    orderBy: { vendor: { nameKey: "asc" } },
    select: {
      vendorId: true,
      discountBps: true,
      group: { select: { discountBps: true } },
      vendor: { select: { name: true } },
    },
  });
}

/**
 * Active products of approved vendors, each at this dealer's net cost and
 * selling price. Discounts and groups stay in this function.
 */
async function dealerProducts(viewer: Viewer, id?: string) {
  const links = await approvedVendorLinks(viewer);
  const rows = await db.product.findMany({
    // Always limited to vendors that approved this dealer.
    where: { id, active: true, vendorId: { in: links.map((l) => l.vendorId) } },
    select: {
      ...productFields,
      vendorId: true,
      stock: dealerStockSelect,
      dealerPrices: { where: { dealerId: viewer.company.id }, select: { priceCents: true } },
    },
    orderBy: [{ modelKey: "asc" }, { id: "asc" }],
    take: LIST_LIMIT,
  });
  const products = rows.map(({ vendorId: from, dealerPrices, ...p }) => {
    const link = links.find((l) => l.vendorId === from)!;
    return {
      ...p,
      vendorName: link.vendor.name,
      netCostCents: netCost(p.listPriceCents, effectiveDiscount(link)),
      sellingCents: dealerPrices[0]?.priceCents ?? null,
    };
  });
  return { products, vendors: links.map((l) => ({ id: l.vendorId, name: l.vendor.name })) };
}

export async function getCatalogProduct(viewer: Viewer, id: string) {
  return (await dealerProducts(viewer, id)).products[0] ?? null;
}

/** Everything a dealer sells: approved vendors' products and their own. */
export async function listDealerProducts(viewer: Viewer) {
  const [{ products, vendors }, mine] = await Promise.all([
    dealerProducts(viewer),
    db.dealerItem.findMany({ where: { dealerId: viewer.company.id }, orderBy: { modelKey: "asc" }, take: LIST_LIMIT }),
  ]);
  return { products, vendors, mine };
}

/** Dealer side: the viewer's own inventory. */
export async function searchInventory(viewer: Viewer, q: string) {
  const where = {
    dealerId: viewer.company.id,
    ...(q && { OR: [{ modelNumber: { contains: q } }, { description: { contains: q } }] }),
  };
  const [items, total] = await Promise.all([
    db.dealerItem.findMany({ where, orderBy: { modelKey: "asc" }, take: PRODUCT_PAGE }),
    db.dealerItem.count({ where }),
  ]);
  return { items, total };
}

export function getInventoryItem(viewer: Viewer, id: string) {
  return db.dealerItem.findFirst({ where: { id, dealerId: viewer.company.id } });
}

/**
 * Dealer side: what's needed to build an order with one approved vendor — live
 * stock by warehouse, this dealer's cost and the vendor's freight rule.
 */
export async function getOrderForm(viewer: Viewer, vendorId: string) {
  const vendor = await getApprovedCatalog(viewer, vendorId);
  if (!vendor) return null;
  const [warehouses, stock] = await Promise.all([
    db.warehouse.findMany({ where: { vendorId: vendor.id }, orderBy: { nameKey: "asc" }, select: { id: true, name: true } }),
    db.stock.findMany({
      where: { product: { vendorId: vendor.id, active: true } },
      select: { productId: true, warehouseId: true, available: true, onOrder: true, eta: true },
    }),
  ]);
  const link = await db.connection.findFirst({
    where: { vendorId: vendor.id, dealerId: viewer.company.id },
    select: { termsDays: true },
  });
  return {
    vendorId: vendor.id,
    vendorName: vendor.name,
    termsDays: link?.termsDays ?? DEFAULT_TERMS_DAYS,
    shipping: vendor.shippingRule,
    warehouses,
    products: vendor.products.map((p) => ({
      id: p.id,
      modelNumber: p.modelNumber,
      sku: p.sku,
      description: p.description,
      netCostCents: p.netCostCents,
      stock: Object.fromEntries(
        stock.filter((s) => s.productId === p.id).map((s) => [s.warehouseId, { available: s.available, onOrder: s.onOrder, eta: s.eta }]),
      ),
    })),
  };
}

/** Dealer side: vendors this dealer can order from. */
export function listApprovedVendors(viewer: Viewer) {
  return db.company.findMany({
    where: { type: "VENDOR", status: "APPROVED", dealerLinks: { some: { dealerId: viewer.company.id, status: "APPROVED" } } },
    orderBy: { nameKey: "asc" },
    select: { id: true, name: true },
  });
}

/** Prisma filter for the viewer's warehouse: undefined (no filter) if they see all. */
export const only = (viewer: Viewer) => viewer.warehouseId ?? undefined;

const orderInclude = {
  lines: { orderBy: { modelNumber: "asc" } },
  warehouse: { select: { name: true } },
  // Company names only — never the other side's people.
  vendor: { select: { name: true } },
  dealer: { select: { name: true } },
  salesOrder: { select: { number: true, invoiceNumber: true } },
} as const;

/** Dealer side: the viewer's bills, unpaid first, soonest due first. */
const billInclude = {
  vendor: { select: { name: true } },
  purchaseOrder: { select: { id: true, number: true } },
  lines: { orderBy: { modelNumber: "asc" } },
} as const;

/** Dealer side: everything on the Bills page. */
export async function listBooks(viewer: Viewer) {
  const dealerId = viewer.company.id;
  const [bills, expenses, recurring, rebates] = await Promise.all([
    db.bill.findMany({ where: { dealerId }, include: billInclude, orderBy: [{ status: "asc" }, { dueDate: "asc" }], take: LIST_LIMIT }),
    db.expense.findMany({ where: { dealerId }, orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }], take: LIST_LIMIT }),
    db.recurringExpense.findMany({ where: { dealerId }, orderBy: { nextDate: "asc" } }),
    db.vendorRebate.findMany({ where: { dealerId }, orderBy: { receivedDate: "desc" }, take: LIST_LIMIT }),
  ]);
  return { bills, expenses, recurring, rebates };
}

export function listPurchaseOrders(viewer: Viewer) {
  return db.purchaseOrder.findMany({
    where: { dealerId: viewer.company.id },
    include: orderInclude,
    orderBy: { number: "desc" },
    take: PRODUCT_PAGE,
  });
}

export function getPurchaseOrder(viewer: Viewer, id: string) {
  return db.purchaseOrder.findFirst({ where: { id, dealerId: viewer.company.id }, include: orderInclude });
}

/** What a vendor reads of a dealer's order: never the dealer's memo or customers. */
const vendorOrder = {
  purchaseOrder: {
    omit: { memo: true, documentId: true },
    include: { ...orderInclude, lines: { omit: { customerProject: true }, orderBy: { modelNumber: "asc" } } },
  },
} as const;

/**
 * An order with what its printed copy needs, for the dealer who wrote it or the
 * vendor it was sent to.
 */
export function getOrderForPdf(viewer: Viewer, id: string) {
  return db.purchaseOrder.findFirst({
    where:
      viewer.company.type === "VENDOR"
        ? { id, vendorId: viewer.company.id, warehouseId: only(viewer), status: { not: "DRAFT" } }
        : { id, dealerId: viewer.company.id },
    omit: { memo: true },
    include: {
      lines: { omit: { customerProject: true }, orderBy: { modelNumber: "asc" } },
      dealer: { select: { name: true, address: true, city: true, state: true, zip: true, phone: true, email: true, logo: true } },
      warehouse: { select: storeSelect },
      vendor: { select: { name: true, contactName: true, address: true, city: true, state: true, zip: true, phone: true } },
    },
  });
}

/** Vendor side. Drafts have no sales order, so a vendor can never see one. */
export function listSalesOrders(viewer: Viewer) {
  return db.salesOrder.findMany({
    where: { vendorId: viewer.company.id, purchaseOrder: { warehouseId: only(viewer) } },
    include: vendorOrder,
    orderBy: { number: "desc" },
    take: PRODUCT_PAGE,
  });
}

export function getSalesOrder(viewer: Viewer, id: string) {
  return db.salesOrder.findFirst({
    where: { id, vendorId: viewer.company.id, purchaseOrder: { warehouseId: only(viewer) } },
    include: vendorOrder,
  });
}

/** Vendor side: the invoices for shipped orders, newest first. */
export function listVendorInvoices(viewer: Viewer) {
  return db.salesOrder.findMany({
    where: { vendorId: viewer.company.id, invoiceNumber: { not: null }, purchaseOrder: { warehouseId: only(viewer) } },
    include: {
      purchaseOrder: {
        select: { number: true, subtotalCents: true, freightCents: true, dealer: { select: { name: true } }, warehouse: { select: { name: true } } },
      },
    },
    orderBy: [{ invoiceDate: "desc" }, { number: "desc" }],
    take: LIST_LIMIT,
  });
}

/** A shipped order as an invoice, for the vendor who shipped it or the dealer who ordered. */
function findVendorInvoice(viewer: Viewer, orderId: string) {
  return db.purchaseOrder.findFirst({
    where: {
      id: orderId,
      status: "SHIPPED",
      ...(viewer.company.type === "VENDOR"
        ? { vendorId: viewer.company.id, warehouseId: only(viewer) }
        : { dealerId: viewer.company.id }),
    },
    omit: { memo: true },
    include: {
      lines: { omit: { customerProject: true }, orderBy: { modelNumber: "asc" } },
      salesOrder: { include: { payments: { orderBy: { createdAt: "asc" } } } },
      warehouse: { select: storeSelect },
      dealer: { select: { name: true, address: true, city: true, state: true, zip: true, phone: true, email: true } },
      vendor: {
        select: {
          name: true, address: true, city: true, state: true, zip: true, phone: true, email: true, website: true,
          invoiceFinePrint: true, quoteFinePrint: true, quoteTerms: true, logo: true,
        },
      },
    },
  });
}

/** The invoice, billed to the dealer as this vendor has them on record. */
export async function getVendorInvoice(viewer: Viewer, orderId: string) {
  const order = await findVendorInvoice(viewer, orderId);
  if (!order) return null;
  const own = await db.connection.findUnique({
    where: { vendorId_dealerId: { vendorId: order.vendorId, dealerId: order.dealerId } },
    select: { phone: true, email: true, address: true, city: true, state: true, zip: true },
  });
  return { ...order, dealer: dealerDetails(order.dealer, own) };
}

/** Dealer side: an invoice's items by the vendor that sells them, and the orders already made for it. */
export async function getInvoiceOrders(viewer: Viewer, documentId: string, models: string[]) {
  const dealerId = viewer.company.id;
  const [products, orders] = await Promise.all([
    db.product.findMany({
      where: {
        active: true,
        modelKey: { in: models.map((m) => m.toLowerCase()) },
        vendor: { status: "APPROVED", dealerLinks: { some: { dealerId, status: "APPROVED" } } },
      },
      select: { modelKey: true, vendor: { select: { id: true, name: true } } },
      orderBy: { vendor: { nameKey: "asc" } },
    }),
    db.purchaseOrder.findMany({
      where: { dealerId, documentId },
      select: { id: true, number: true, status: true, vendorId: true, vendor: { select: { name: true } } },
      orderBy: { number: "asc" },
    }),
  ]);
  return { products, orders };
}

/** What this company has emailed about one document or order. */
export function listEmails(viewer: Viewer, ref: string) {
  return db.emailLog.findMany({ where: { companyId: viewer.company.id, ref }, orderBy: { createdAt: "desc" }, take: 20 });
}

/** Vendor side: what can be added to an invoice. */
export function listOwnChoices(viewer: Viewer) {
  return db.product.findMany({
    where: { vendorId: viewer.company.id, active: true },
    select: { id: true, modelNumber: true, description: true, listPriceCents: true },
    orderBy: { modelKey: "asc" },
    take: LIST_LIMIT,
  });
}

/* A dealer's own customers, quotes and invoices. Always filtered by dealerId. */

export function listCustomers(viewer: Viewer) {
  return db.customer.findMany({ where: { dealerId: viewer.company.id }, orderBy: { name: "asc" } });
}

export function listDocuments(viewer: Viewer, kind: "QUOTE" | "INVOICE") {
  return db.document.findMany({
    where: { dealerId: viewer.company.id, kind },
    include: { invoice: { select: { id: true, number: true } } },
    orderBy: { number: "desc" },
    take: 500,
  });
}

export function getDocument(viewer: Viewer, id: string) {
  return db.document.findFirst({
    where: { id, dealerId: viewer.company.id },
    include: {
      lines: { orderBy: { position: "asc" } },
      payments: { orderBy: { createdAt: "asc" } },
      invoice: { select: { id: true, number: true } },
      convertedFrom: { select: { id: true, number: true } },
    },
  });
}

/**
 * What a dealer can put on a quote or invoice: their own inventory, and active
 * products of vendors that approved them (priced at list to start with).
 */
export async function listSellable(viewer: Viewer) {
  const dealerId = viewer.company.id;
  const [mine, theirs] = await Promise.all([
    db.dealerItem.findMany({ where: { dealerId }, orderBy: { modelKey: "asc" } }),
    db.product.findMany({
      where: { active: true, vendor: { status: "APPROVED", dealerLinks: { some: { dealerId, status: "APPROVED" } } } },
      select: {
        id: true, modelNumber: true, modelKey: true, sku: true, description: true, listPriceCents: true,
        dealerPrices: { where: { dealerId }, select: { priceCents: true } },
        vendor: { select: { name: true } },
        stock: dealerStockSelect,
      },
      orderBy: { modelKey: "asc" },
    }),
  ]);
  const onHand = new Map(mine.map((i) => [i.modelKey, i.quantity]));
  return [
    ...mine.map((i) => ({
      ref: `own:${i.id}`,
      modelNumber: i.modelNumber,
      sku: i.sku,
      description: i.description,
      priceCents: i.priceCents ?? 0,
      source: "My inventory",
      onHand: i.quantity as number | null,
      vendorStock: null,
    })),
    ...theirs.map((p) => ({
      ref: `vendor:${p.id}`,
      modelNumber: p.modelNumber,
      sku: p.sku,
      description: p.description,
      priceCents: p.dealerPrices[0]?.priceCents ?? p.listPriceCents,
      source: p.vendor.name,
      onHand: onHand.get(p.modelKey) ?? null,
      vendorStock: p.stock.map((s) => ({ warehouse: s.warehouse.name, available: s.available, onOrder: s.onOrder, eta: s.eta })),
    })),
  ];
}

export const PRODUCT_PAGE = 200;
/** The most the product lists load; they search and page in the browser, like the POS. */
export const LIST_LIMIT = 5000;

/** Vendor side: the viewer's own catalog. */
export function listOwnProducts(viewer: Viewer) {
  return db.product.findMany({
    where: { vendorId: viewer.company.id },
    select: productFields,
    orderBy: { modelKey: "asc" },
    take: LIST_LIMIT,
  });
}

/** Vendor side: one of the viewer's own products, or null. */
export function getOwnProduct(viewer: Viewer, id: string) {
  return db.product.findFirst({ where: { id, vendorId: viewer.company.id }, select: productFields });
}

/**
 * A spec sheet, for the vendor that owns it, or for an approved dealer while
 * the product is active. Null for everyone else.
 */
export function getSpecSheet(viewer: Viewer, productId: string) {
  return db.specSheet.findFirst({
    where: {
      productId,
      product:
        viewer.company.type === "VENDOR"
          ? { vendorId: viewer.company.id }
          : {
              active: true,
              vendor: { status: "APPROVED", dealerLinks: { some: { dealerId: viewer.company.id, status: "APPROVED" } } },
            },
    },
  });
}

/**
 * Dealer side: the vendor directory (names only, so access can be requested)
 * with where this dealer stands with each.
 */
export async function listVendorsFor(viewer: Viewer) {
  const vendors = await db.company.findMany({
    where: { type: "VENDOR", status: "APPROVED" },
    select: {
      id: true,
      name: true,
      dealerLinks: { where: { dealerId: viewer.company.id }, select: { status: true } },
    },
    orderBy: { name: "asc" },
  });
  return vendors.map((v) => ({ id: v.id, name: v.name, status: v.dealerLinks[0]?.status ?? null }));
}

/**
 * Dealer side: one vendor's catalog, or null unless that vendor has approved
 * this dealer. The approval is part of the query, so it can't be skipped.
 */
export async function getApprovedCatalog(viewer: Viewer, vendorId: string) {
  if (viewer.company.type !== "DEALER") return null;
  const vendor = await db.company.findFirst({
    where: {
      id: vendorId,
      type: "VENDOR",
      status: "APPROVED",
      dealerLinks: { some: { dealerId: viewer.company.id, status: "APPROVED" } },
    },
    select: {
      id: true,
      name: true,
      shippingRule: { select: shippingFields },
      // Only this dealer's row, used here to price and then dropped.
      dealerLinks: {
        where: { dealerId: viewer.company.id },
        select: { discountBps: true, group: { select: { discountBps: true } } },
      },
      // Read live, so a product shows up as soon as the vendor makes it active.
      products: {
        where: { active: true },
        select: {
          ...productFields,
          stock: dealerStockSelect,
        },
        orderBy: { modelKey: "asc" },
      },
    },
  });
  if (!vendor) return null;
  // What leaves this function carries the net cost, never the discount or group.
  const { dealerLinks, products, ...rest } = vendor;
  const bps = effectiveDiscount(dealerLinks[0]);
  return {
    ...rest,
    products: products.map((p) => ({ ...p, netCostCents: netCost(p.listPriceCents, bps) })),
  };
}

/** Vendor side: buying groups with how many approved dealers are in each. */
export function listBuyingGroups(viewer: Viewer) {
  return db.buyingGroup.findMany({
    where: { vendorId: viewer.company.id },
    orderBy: { nameKey: "asc" },
    select: {
      id: true,
      name: true,
      discountBps: true,
      _count: { select: { dealers: { where: { status: "APPROVED" } } } },
    },
  });
}

/* The functions below are for the vendor; dealers get stock only via getApprovedCatalog. */

/** A vendor's purchase orders, optionally for one warehouse. */
export function listPurchases(viewer: Viewer, warehouseId?: string) {
  return db.supplierPurchase.findMany({
    // Staff tied to a warehouse stay on theirs, whatever is asked for.
    where: { vendorId: viewer.company.id, warehouseId: only(viewer) ?? (warehouseId || undefined) },
    include: { warehouse: { select: { name: true } }, lines: true },
    orderBy: { number: "desc" },
    take: LIST_LIMIT,
  });
}

export function getPurchase(viewer: Viewer, id: string) {
  return db.supplierPurchase.findFirst({
    where: { id, vendorId: viewer.company.id, warehouseId: only(viewer) },
    include: { warehouse: true, lines: { orderBy: { modelNumber: "asc" } } },
  });
}

export async function listSuppliers(viewer: Viewer) {
  const rows = await db.supplierPurchase.findMany({
    where: { vendorId: viewer.company.id, warehouseId: only(viewer) },
    select: { supplier: true },
    distinct: ["supplier"],
    orderBy: { supplier: "asc" },
  });
  return rows.map((r) => r.supplier);
}

/** For assigning staff: an admin's choice of warehouses. */
export function listWarehouseNames(viewer: Viewer) {
  return db.warehouse.findMany({ where: { vendorId: viewer.company.id }, orderBy: { nameKey: "asc" }, select: { id: true, name: true } });
}

export async function listWarehouses(viewer: Viewer) {
  const vendorId = viewer.company.id;
  const [warehouses, totals] = await Promise.all([
    db.warehouse.findMany({ where: { vendorId, id: only(viewer) }, orderBy: { nameKey: "asc" }, select: { id: true, name: true, address: true, city: true, state: true, zip: true, phone: true, fax: true, email: true } }),
    db.stock.groupBy({ by: ["warehouseId"], where: { warehouseId: only(viewer), warehouse: { vendorId } }, _sum: { available: true, onOrder: true } }),
  ]);
  return warehouses.map((w) => {
    const sum = totals.find((t) => t.warehouseId === w.id)?._sum;
    return { ...w, available: sum?.available ?? 0, onOrder: sum?.onOrder ?? 0 };
  });
}

/** Totals across warehouses for some of the vendor's own products. */
export async function stockTotals(viewer: Viewer, productIds: string[]) {
  const rows = await db.stock.groupBy({
    by: ["productId"],
    where: { productId: { in: productIds }, warehouseId: only(viewer), product: { vendorId: viewer.company.id } },
    _sum: { available: true, onOrder: true },
  });
  return new Map(rows.map((r) => [r.productId, { available: r._sum.available ?? 0, onOrder: r._sum.onOrder ?? 0 }]));
}

/** One product's stock in every warehouse, including the empty ones. */
export function listProductStock(viewer: Viewer, productId: string) {
  return db.warehouse.findMany({
    where: { vendorId: viewer.company.id, id: only(viewer) },
    orderBy: { nameKey: "asc" },
    select: {
      id: true,
      name: true,
      stock: {
        where: { productId, product: { vendorId: viewer.company.id } },
        select: { available: true, onOrder: true, eta: true },
      },
    },
  });
}

export const HISTORY_PAGE = 100;

/** Newest first. */
export async function listStockHistory(viewer: Viewer, { productId, page = 1 }: { productId?: string; page?: number }) {
  const rows = await db.stockChange.findMany({
    where: { vendorId: viewer.company.id, productId, warehouseId: only(viewer) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * HISTORY_PAGE,
    take: HISTORY_PAGE + 1,
  });
  return { changes: rows.slice(0, HISTORY_PAGE), more: rows.length > HISTORY_PAGE };
}

/** The people in the viewer's own company. */
export function listColleagues(viewer: Viewer) {
  return db.user.findMany({
    where: { companyId: viewer.company.id },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  });
}

/** The viewer's own company information. */
export function getCompanyProfile(viewer: Viewer) {
  return db.company.findUniqueOrThrow({
    where: { id: viewer.company.id },
    select: {
      name: true, contactName: true, phone: true, email: true, address: true,
      city: true, state: true, zip: true, website: true, taxId: true,
    },
  });
}

/**
 * Admin only: the accounts themselves — who they are and whether they may sign
 * in. Deliberately no prices, stock, orders or other business data.
 */
export function listAccounts(viewer: Viewer) {
  if (viewer.company.type !== "ADMIN") return Promise.resolve([]);
  return db.company.findMany({
    where: { type: { not: "ADMIN" } },
    orderBy: [{ nameKey: "asc" }],
    select: {
      id: true, name: true, type: true, status: true, createdAt: true,
      contactName: true, phone: true, email: true, address: true, city: true,
      state: true, zip: true, website: true, taxId: true,
      users: { select: { id: true, name: true, email: true } },
    },
  });
}

/** What the viewer's own quotes and invoices show about them. */
export function getInvoiceSettings(viewer: Viewer) {
  return db.company.findUniqueOrThrow({
    where: { id: viewer.company.id },
    select: {
      name: true, phone: true, email: true, address: true, city: true, state: true, zip: true, website: true,
      invoiceFinePrint: true, quoteFinePrint: true, quoteTerms: true, defaultTaxBps: true,
      logo: { select: { companyId: true } },
    },
  });
}

export function getOwnLogo(viewer: Viewer) {
  return db.companyLogo.findUnique({ where: { companyId: viewer.company.id } });
}
