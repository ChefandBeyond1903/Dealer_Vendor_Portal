/* Discounts are whole hundredths of a percent, so there are no float surprises. */

export const BPS = 10_000;

/** The dealer's own discount if they have one (even 0), else their group's. */
export function effectiveDiscount(link?: { discountBps: number | null; group: { discountBps: number } | null }) {
  return link?.discountBps ?? link?.group?.discountBps ?? 0;
}

export const netCost = (listCents: number, discountBps: number) =>
  Math.round((listCents * (BPS - discountBps)) / BPS);

export const formatPercent = (bps: number) => `${bps / 100}%`;
