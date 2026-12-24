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

## Keeping companies apart

All company data is read through `src/lib/dal.ts`. The company id comes from the
signed-in user's record — never from the URL or the request — and every query for
private data must filter on it. `npm run build && npm test` checks this.

## Before going live

- Move from the local SQLite file to a hosted Postgres database.
- Don't run the seed; its passwords are public.
- Add email verification and password reset.
