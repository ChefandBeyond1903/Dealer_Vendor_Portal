/* Payment terms and due dates. */

export const TERMS_DAYS = [0, 15, 30, 45, 60, 90];
export const DEFAULT_TERMS_DAYS = 30;

export const termsLabel = (days: number) => (days === 0 ? "Due on receipt" : `Net ${days}`);

/** A calendar day `plusDays` after `from` (today in the business's time zone), as YYYY-MM-DD. */
export function businessDay(plusDays = 0, from?: string): string {
  const start = from ?? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
  return new Date(Date.parse(start) + plusDays * 86_400_000).toISOString().slice(0, 10);
}
