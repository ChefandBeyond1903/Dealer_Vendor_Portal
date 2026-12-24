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

/** The people in the viewer's own company. */
export function listColleagues(viewer: Viewer) {
  return db.user.findMany({
    where: { companyId: viewer.company.id },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  });
}
