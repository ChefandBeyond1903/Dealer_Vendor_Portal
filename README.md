# Dealer Vendor Portal

Sign up and sign in for dealer and vendor companies.

## Run it

```sh
npm install
cp .env.example .env
npm run db:setup   # creates the local database and the sample logins
npm run dev        # http://localhost:3000
```

## Sample logins (local only)

Password for all three: `Portal-demo-2026`

| Email | Company | Lands on |
| --- | --- | --- |
| vendor@example.com | Sample Vendor Co | /vendor |
| dealer1@example.com | North Dealer | /dealer |
| dealer2@example.com | South Dealer | /dealer |

## Dealer approval

A dealer sees a vendor's products only after the vendor approves them. The dealer
asks from /dealer; the vendor approves, declines or later removes them on
/vendor. Sample data: North Dealer is approved by Sample Vendor Co, South
Dealer is waiting.

## Products

Vendors add, edit, delete and search products on /vendor, attach a spec sheet PDF
(10 MB at most) and import a CSV (template: public/product-template.csv). Active
products show for approved dealers straight away.

## Warehouses and stock

Vendors add warehouses on /vendor/warehouses. Each product's Stock page holds
available, on order and estimated arrival per warehouse, and "Receive stock"
moves on-order quantity to available. Every change is kept in
/vendor/stock-history. Approved dealers see the exact available and on-order
quantities and arrival dates per warehouse for active products, but not the history.

## Dealer pricing

On /vendor/pricing a vendor creates buying groups and gives approved dealers a
group (one per vendor) and, if wanted, their own discount off list, which
overrides the group's. Net cost is calculated on the server; dealers never
receive discounts, group names or anyone else's prices.

## Shipping

On /vendor/shipping a vendor chooses whether shipping goes by order quantity or
order amount (at the dealer's net cost), sets flat charges from each level and an
optional free freight level. Dealers enter quantities on a vendor's product page
to see estimated shipping and what is left to reach free freight. It's an
estimate only; there is no ordering yet.

## Dealer catalog and inventory

/dealer/catalog lists active products from every approved vendor with list, MAP,
UMRP, the dealer's cost, spec sheet and stock by warehouse, with search and a
vendor filter. /dealer/inventory is the dealer's own list (add, edit, delete,
search), private to that dealer.

## Orders

A dealer builds a purchase order on /dealer/orders (live stock, their cost and
freight). "Save" keeps a draft. "Save and Send" runs in one database transaction:
it re-prices the order, takes the stock from the chosen warehouse and creates the
vendor's sales order (/vendor/orders); if anything is short, nothing changes.
Either side can cancel until the vendor marks it shipped, which returns the stock.

Overselling and double sends are stopped by conditional updates and unique keys,
not by timing. On Postgres, re-run the tests: SQLite queues transactions.

## Shipping, bills and receiving

The vendor's "Save and Ship" (carrier and tracking number) marks the order shipped
and creates the dealer's bill in one transaction. The due date is the ship date
(America/Chicago) plus the dealer's payment terms, set on /vendor/pricing (Net 30
if unset). Dealers receive shipped items into their inventory once, and mark
bills paid on /dealer/bills.

## Customers, quotes and invoices

Dealers keep customers on /dealer/customers and make quotes and invoices from
their own inventory or approved vendors' products, at prices they set, with an
optional tax %. A quote becomes an invoice in one click. An invoice takes the
quantities out of the dealer's inventory where the model number is in it (and is
refused if there isn't enough); other lines don't touch inventory. Both download
as PDF. Vendors can't see any of it, and PDFs never show the dealer's cost.

## Keeping companies apart

All company data is read through `src/lib/dal.ts`. The company id comes from the
signed-in user's record — never from the URL or the request — and every query for
private data must filter on it. `npm run build && npm test` checks this.

## Before going live

- Move from the local SQLite file to a hosted Postgres database.
- Don't run the seed; its passwords are public.
- Move spec sheets to file storage (e.g. Supabase Storage) uploaded directly from
  the browser. They are in the database now, and hosts such as Vercel reject
  requests over about 4.5 MB.
- Add email verification and password reset.
