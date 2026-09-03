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

`npm run smoke` creates an isolated `__smoke_test__` business, exercises every
money and stock path against it, and deletes everything it made. It reads
`.env.local`, so **it runs against whatever project that points at** — check
before running it anywhere near production. `npm run smoke:cleanup` removes any
tenant left behind if a run is interrupted.

It asserts, among other things:

- a client-supplied `unit_price` is ignored and the total comes from
  `products.price` and `businesses.tax_rate`
- `create_sale` exposes no `p_tax_rate` parameter at all
- overselling raises `INSUFFICIENT_STOCK` and leaves stock and the sales table
  untouched — no orphan sale row
- two concurrent sales of the last unit: exactly one succeeds
- an oversized discount floors the total at 0 rather than going negative
- voiding restores stock, reverses customer spend, writes a `return` movement,
  and a second void is rejected
- a cashier cannot void, adjust stock, self-promote or demote an admin, but
  can still ring up a sale
- `top_products` revenue matches the completed-sales total exactly, with
  cancelled sales excluded
- one tenant's queries return only that tenant's rows

Last run: 34/34 assertions passed.

Note that role changes blocked by RLS return success with **zero rows
changed** rather than an error, because the policy filters the row out of the
`UPDATE`. Any test of an authorization boundary has to read the value back
rather than assert on an error being raised.

If you would rather check by hand: ring up a sale and confirm the total, try to
oversell, void it and watch stock return, adjust stock, confirm the dashboard
and reports are non-zero, and sign in as a cashier to confirm
`/dashboard/reports` redirects away.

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

- `npm run lint` reports 5 warnings (two `<img>` usages, a
  `react-hooks/exhaustive-deps` note and two "incompatible library" notices from
  the React Compiler rules). None are errors.
- The `mounted` hydration guard in `TopBar` and the landing `Navbar` carries an
  `eslint-disable` for `react-hooks/set-state-in-effect`. It is the pattern
  next-themes documents.
- The money arithmetic lives in PL/pgSQL, so Vitest cannot reach it. The unit
  suite covers the pure TypeScript logic (cart clamping, validation schemas,
  date windows, formatting); `npm run smoke` covers the SQL.
- `sale_items.product_id` has no `ON DELETE`, so a product that has ever been
  sold cannot be deleted, and deleting a business fails until its sales are
  removed. That is the right default for accounting history, but it means
  `deleteProduct` has to explain itself rather than surface a raw foreign-key
  error — it now does.
