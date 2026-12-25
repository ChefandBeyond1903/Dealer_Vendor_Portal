/*
 * A vendor's own record of a dealer. The dealer's account is never changed:
 * what the vendor types is kept on the connection, and a blank field means
 * "use what the dealer entered".
 */
export const DEALER_FIELDS = ["contactName", "phone", "email", "address", "city", "state", "zip"] as const;
type Field = (typeof DEALER_FIELDS)[number];

export function dealerDetails<D extends Partial<Record<Field, string>>>(dealer: D, own: Partial<Record<Field, string>> | null): D {
  const changed = DEALER_FIELDS.filter((f) => f in dealer && own?.[f]).map((f) => [f, own![f]]);
  return { ...dealer, ...Object.fromEntries(changed) };
}
