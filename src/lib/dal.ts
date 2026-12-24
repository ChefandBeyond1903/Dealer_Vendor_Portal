import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { CompanyType } from "@prisma/client";
import { db } from "@/lib/db";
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
  company: { id: string; name: string; type: CompanyType };
};

export const homeFor = (type: CompanyType) => (type === "VENDOR" ? "/vendor" : "/dealer");

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const id = await sessionUserId();
  if (!id) return null;
  return db.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      company: { select: { id: true, name: true, type: true } },
    },
  });
});

/** For pages: signed in AND the right kind of company, or redirected away. */
export async function requireCompanyType(type: CompanyType): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  if (viewer.company.type !== type) redirect(homeFor(viewer.company.type));
  return viewer;
}

/** Vendor side: every dealer that has asked this vendor for access. */
export function listDealerRequests(viewer: Viewer) {
  return db.connection.findMany({
    where: { vendorId: viewer.company.id },
    // Only the dealer's name crosses over — never its people or other data.
    select: { id: true, status: true, dealer: { select: { name: true } } },
    orderBy: { requestedAt: "asc" },
  });
}

/** Vendor side: the viewer's own catalog. */
export function listOwnProducts(viewer: Viewer) {
  return db.product.findMany({ where: { vendorId: viewer.company.id }, orderBy: { name: "asc" } });
}

/**
 * Dealer side: the vendor directory (names only, so access can be requested)
 * with where this dealer stands with each.
 */
export async function listVendorsFor(viewer: Viewer) {
  const vendors = await db.company.findMany({
    where: { type: "VENDOR" },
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
  return db.company.findFirst({
    where: {
      id: vendorId,
      type: "VENDOR",
      dealerLinks: { some: { dealerId: viewer.company.id, status: "APPROVED" } },
    },
    select: {
      id: true,
      name: true,
      products: {
        select: { id: true, sku: true, name: true, description: true, priceCents: true },
        orderBy: { name: "asc" },
      },
    },
  });
}

/** The people in the viewer's own company. */
export function listColleagues(viewer: Viewer) {
  return db.user.findMany({
    where: { companyId: viewer.company.id },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  });
}
