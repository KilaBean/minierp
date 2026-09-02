# Security & correctness hardening

This note records what changed in the hardening pass, why, and what has to
happen at deploy time. It is the companion to
`supabase/migrations/20260902000000_hardening.sql`.

## ⚠️ Deployment order

**Apply the migration before deploying the application code.** The app now
calls database functions (`create_sale`, `void_sale`, `adjust_stock`, and the
reporting aggregates) that only exist after the migration runs. Deploying the
code first will break checkout, stock adjustment, the dashboard and reports.

```bash
# Supabase SQL editor, or:
psql "$DATABASE_URL" -f supabase/migrations/20260902000000_hardening.sql
```

The migration is idempotent, so it is safe to re-run.

For a brand-new project, run `supabase/schema.sql` first, then the migration.

### Smoke test after applying

1. Ring up a sale in the POS and confirm the total matches the product prices
   and the business tax rate.
2. Try to sell more units than are in stock — it should be refused, not clamped.
3. Void that sale and confirm stock returns and the customer's total drops.
4. Adjust stock on a product and check the movement row.
5. Open the dashboard and reports and confirm the figures are non-zero.
6. Sign in as a cashier and confirm `/dashboard/reports` redirects away.

## What changed

### Authorization

| Problem | Fix |
|---|---|
| `removeMember` had no admin check and no business scoping — any signed-in user could delete **any** user in the project via the service-role key | `authorize("admin")` + the target must be a member of the caller's own business |
| `updateMemberRole` had no admin check, and RLS let any member update any colleague's row including `role` | `authorize("admin")`, business-scoped, plus split RLS policies and a trigger that blocks role changes by non-admins |
| Inventory / Sales / Customers / Expenses / Reports were gated only by hiding sidebar links | `requireRole()` on every page and `authorize()` in every server action |
| Middleware used `getSession()` (decodes the cookie, does not verify it) as the auth gate | `getUser()` in `src/lib/auth/guard.ts` is now authoritative; the middleware call is documented as a cheap pre-filter only |

There is also a new guard against removing or demoting the last admin, which
would otherwise lock a business out of its own settings.

### Money and stock integrity

- **Prices are no longer trusted from the client.** `createSale` used to take
  `unit_price` and `tax_rate` from the browser. It now sends only product ids
  and quantities; `create_sale` reads prices from `products` and the tax rate
  from `businesses`.
- **Checkout is one transaction.** Sale, line items, stock decrements, stock
  movements and the customer's running total now commit together or not at all.
  Previously a failure partway through left a completed sale with no items, or
  stock deducted with no record.
- **Stock is checked and decremented under a row lock**, so two tills selling
  the last unit can no longer both succeed. Overselling is refused rather than
  silently clamped to zero.
- **Voiding reverses everything.** `void_sale` returns stock, writes `return`
  movements and decrements the customer's lifetime spend. It previously only
  flipped the status, permanently corrupting both figures.
- `adjust_stock` closes the same read-modify-write race on manual adjustments.

### Reporting accuracy

Every dashboard and report figure was computed by selecting raw rows and
reducing them in Node, which silently truncated at PostgREST's 1000-row cap —
so revenue, profit and year-to-date totals quietly became wrong once a business
had real volume. These are now SQL aggregates returning a single JSON value,
which is not row-capped.

The dashboard's "top products" also counted line items from cancelled sales;
it now filters to completed sales, like the reports version always did.

### Data model

- `notifications` was used by eight functions but never existed in
  `schema.sql`. It is now defined, indexed and has an RLS policy.
- `products.is_low_stock` is a generated column, so the inventory list filters
  low stock in the database. It used to filter the already-paginated page,
  which produced short pages and a total count that disagreed with the rows.
- `sales.cashier_id` gained a foreign key to `user_profiles` so the cashier can
  actually be embedded on the sale detail page.

### Type safety

`@supabase/ssr@0.5.2` imported types from
`@supabase/supabase-js/dist/module/lib/types`, a path that no longer exists in
supabase-js 2.x. The generic silently collapsed, every query result degraded to
`never`, and the codebase worked around it with 96 `as any` casts.

Upgrading `@supabase/ssr` and giving `Database` the `Relationships` metadata
postgrest-js requires fixed this. The casts are gone, and turning them off
immediately surfaced three real bugs that had been invisible:

- the sale detail page read `sale.user_profiles`, which was never selected;
- the sales list "Items" column read `sale.sale_items`, never selected, so it
  always rendered a dash;
- the receipt read `sale.businesses` for the currency, never selected, so every
  receipt fell back to USD.

## Known remaining items

- `npm run lint` reports 6 warnings (two `<img>` usages, a custom font link, a
  `react-hooks/exhaustive-deps` note and two "incompatible library" notices from
  the React Compiler rules). None are errors.
- The `mounted` hydration guard in `TopBar` and the landing `Navbar` carries an
  `eslint-disable` for `react-hooks/set-state-in-effect`. It is the pattern
  next-themes documents.
- The money arithmetic now lives in PL/pgSQL, so the unit tests cannot cover it.
  The suite covers the pure TypeScript logic (cart clamping, validation
  schemas, date windows, formatting). The SQL paths need the smoke test above,
  or a pgTAP suite against a local Supabase stack.
