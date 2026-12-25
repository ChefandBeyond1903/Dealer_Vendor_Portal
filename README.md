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

Password for all of them: `Portal-demo-2026`

| Email | Company | Lands on |
| --- | --- | --- |
| admin@example.com | Portal Admin | /admin |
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

## Admin and account approval

New sign-ups wait on /pending until an admin approves them on /admin, and an admin
can remove a company's access at any time; it takes effect on their next click.
Companies keep their details on /settings (dealer details print on PDFs). The
admin sees account information only, not prices, stock or orders.

Admins can't sign up. Create one with:

```sh
ADMIN_EMAIL=you@yourcompany.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='long password' npm run create-admin
```

Quotes and invoices follow the POS: Model #, Description, Qty, Price, Discount
($ or %) and Amount, ship-to, shipping (taxed), card fee %, terms and due date,
payments and balance due. Each dealer uploads a logo and writes their own fine
print and quote terms on /settings.

Products list Model #, SKU #, description, category and prices, with search and
filters. Dealers add and edit their own products; on a vendor's product they can
change only their selling price. CSV import accepts sku and category columns.

Purchase orders are laid out like the POS's, with ship-to, ship via, a message to
the vendor and a printable PDF. The memo and each line's customer are only ever
shown to the dealer.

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

## Bills, expenses and rebates (dealers)

- **Bills** works like the POS: search, All / Open / Overdue / Paid, date range (this month by default), sortable columns and pages. Vendor bills and expenses share the list.
- A bill opens in a pop-up: bill number, dates, terms, payment method, paid date, memo, quantities and unit costs, shipping and other fees, early-pay discount, vendor credit, mark paid, reopen, delete.
- Fees are booked as operating expenses. The vendor's original amount is kept.
- Below the list: operating expenses by category, recurring expenses (posted 5 days before they are due, when the page is opened) and rebates received.
- All of it is private to the dealer.

## Vendor invoices

- Shipping a sales order makes the invoice. It is numbered automatically (INV-1001, then one after the last), or type your own on Save and Ship, and change it later on the sales order.
- Vendors find them under **Sales > Invoices**, and open one in the same full-width view the dealer has for quotes and invoices (the POS layout). The dealer downloads the same PDF from the purchase order or the bill, and the bill carries the invoice number.

## Invoice actions

- Dealer quotes and invoices: Edit, Add items, Print receipt, Email, Delete, Download PDF. Editing adjusts inventory; deleting returns the items and removes the payments.
- Invoices list their vendors with **Create PO**, which fills in a purchase order, and show the orders already made.
- Vendor invoices have the same buttons. Editing moves warehouse stock. Deleting cancels the order and returns the stock. The dealer's bill follows only while unpaid and unreceived; otherwise it just records the new billed amount.
- Delivery signatures are not included.

### Email

Set `BREVO_API_KEY` and `EMAIL_FROM` (a sender verified in that Brevo account) in `.env` to send from the portal. Without them, Email offers the PDF and opens your mail app. Each company can send 50 a day.

## Invoice lists

Dealers and vendors share the POS's list: Create invoice, search, Open / Paid / All, Overdue, date range, checkboxes with Print selected (one PDF), and #, Date, Customer, Status, Due, Total. Vendors record payments on their own invoices; this is separate from whether the dealer marked the bill paid. A vendor's Create invoice opens Sales Orders, since shipping an order makes the invoice.

## Users and permissions

- Whoever signs a company up is its **Admin**. Admins add Admins, Managers and Sales people under **Settings > Users**.
- Admins can do everything. For managers and sales people the admin ticks what each may do; **What each role can do** on that page sets this for all managers and all sales people at once; one person can still be adjusted afterwards.
- Checked on the server for every page, action and download. Turning a user off signs them out. Admins can't change their own access.
- Vendor managers and sales people can be tied to one **warehouse**, like a store: they see and act on only its sales orders, invoices, stock and history. Products, pricing and dealers stay company-wide.
- Each warehouse has its own address, phone and email, printed on its invoices and orders, and its own **Purchasing**: purchase orders to suppliers (shown as on order), receiving (moves to available and opens the bill) and paying bills. Orders are received in full.

## Vendor: dealers and products

- **Customers > Dealers**: approve dealers, choose each one's buying group, discount and terms, and keep your own contact details and notes for them. The dealer's account is never changed; your details are used to bill them.
- **Inventory > Products**: the catalog.

