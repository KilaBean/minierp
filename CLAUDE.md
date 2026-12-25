# MiniERP — Claude Code Guide

## Project Overview

MiniERP is a production-ready, multi-tenant ERP system for small businesses. Built with Next.js App Router, Supabase, and shadcn/ui. Phase 6 complete and deployed on Vercel.

## Tech Stack

- **Framework:** Next.js 16.2 (App Router, Server Components, Server Actions)
- **Language:** TypeScript 5 (strict mode)
- **Database & Auth:** Supabase (PostgreSQL + Auth, RLS, multi-tenant via `business_id`)
- **State:** Zustand 5 (useAuthStore, useCartStore, useUIStore) + TanStack Query 5
- **UI:** shadcn/ui (Radix UI) + Tailwind CSS 3.4 + Lucide React + Framer Motion
- **Forms:** React Hook Form 7 + Zod 3
- **Charts:** Recharts 2.14
- **PDF:** jsPDF + jspdf-autotable
- **Deployment:** Vercel

## Project Structure

```
src/
├── app/                    # Next.js App Router
│   ├── page.tsx            # Landing page (public)
│   ├── auth/               # Login, register, forgot-password, callback
│   └── dashboard/          # Protected routes (requires session)
│       ├── layout.tsx      # Sidebar + TopBar shell
│       ├── page.tsx        # KPI overview
│       ├── inventory/
│       ├── pos/
│       ├── sales/
│       ├── customers/
│       ├── expenses/
│       ├── reports/
│       └── settings/       # Admin-only
├── components/
│   ├── ui/                 # shadcn/ui primitives
│   ├── dashboard/          # Sidebar, TopBar, charts
│   ├── inventory/
│   ├── pos/                # Cart, ProductGrid, Checkout
│   ├── sales/
│   ├── customers/
│   ├── expenses/
│   ├── reports/
│   ├── settings/
│   └── landing/            # Hero, Features, Pricing sections
├── lib/
│   ├── actions/            # Server actions (NO API routes — direct Supabase)
│   │   ├── auth.ts
│   │   ├── dashboard.ts
│   │   ├── sales.ts
│   │   ├── products.ts
│   │   ├── customers.ts
│   │   ├── expenses.ts
│   │   ├── categories.ts
│   │   ├── reports.ts
│   │   ├── settings.ts
│   │   ├── notifications.ts
│   │   └── search.ts
│   ├── supabase/
│   │   ├── server.ts       # createClient (server), createAdminClient
│   │   ├── client.ts       # Browser client
│   │   └── middleware.ts   # updateSession
│   ├── utils/
│   │   ├── index.ts        # formatCurrency, generateSaleNumber, slugify
│   │   └── pdf.ts          # PDF generation helpers
│   ├── validations/index.ts # Zod schemas for all entities
│   └── dashboard-range.ts  # Date range utilities
├── store/
│   ├── useAuthStore.ts     # User id, email, role, business_id
│   ├── useCartStore.ts     # POS cart: items, customer, discount, payment method
│   └── useUIStore.ts
└── types/
    ├── index.ts            # App types (UserProfile, Business, Product, Sale…)
    └── database.ts         # Supabase auto-generated DB types
```

## Architecture Rules

### Server-First
- All data fetching happens in **Server Components** or **Server Actions** (`lib/actions/`)
- Never call Supabase directly from Client Components — use server actions
- No API routes (`/api/`) — all mutations go through server actions

### Money and stock live in the database
- Checkout goes through the `create_sale` Postgres function, **not** TypeScript.
  The client sends only `{ product_id, quantity, discount_amount }`; unit price
  comes from `products` and the tax rate from `businesses`. Never accept a price
  from the client.
- `void_sale` and `adjust_stock` are RPCs for the same reason: they need a
  transaction and a row lock. Do not reimplement them as multi-step TS.
- Dashboard and report figures are SQL aggregates (`dashboard_stats`,
  `report_summary`, `top_products`, …). Do not `select()` raw rows and reduce in
  Node — PostgREST caps responses at 1000 rows and the totals silently go wrong.

### Authorization
- `src/lib/auth/guard.ts` is the single entry point:
  - `requireAuth()` / `requireRole(...roles)` in **pages** — they redirect.
  - `authorize(...roles)` in **server actions** — returns `{ ok, profile | error }`.
- Both call `getUser()` (verified) and are `cache`d per request. Never derive a
  user id from `getSession()` — it only decodes the cookie.
- Every new server action starts with an `authorize()` call. Hiding a sidebar
  link is not authorization.

### Multi-Tenancy
- Every query MUST filter by `business_id` explicitly — never fetch across
  tenants and never rely on RLS alone. Take the id from `authorize()`.
- RLS policies on all tables enforce this at the DB level as a safety net
- `get_my_business_id()` Supabase function used in RLS policies
- Auth store (`useAuthStore`) holds `business_id` after login

### Auth & Routing
- Middleware (`middleware.ts`) validates session on every request
- Public routes: `/`, `/auth/*`
- Protected routes: `/dashboard/*` → redirects to `/auth/login` if no session
- Admin-only: `/dashboard/settings` — checked via `user_profiles.role`
- Roles: `admin` | `manager` | `cashier`

### State Management
- **Server state** (DB data): TanStack Query
- **Client state** (auth, cart, UI toggles): Zustand
- POS cart is fully client-side with `useCartStore`

## Database Schema

| Table | Key Columns |
|-------|-------------|
| `businesses` | id, name, currency, tax_rate, logo_url |
| `user_profiles` | id, business_id, role (admin/manager/cashier) |
| `categories` | id, business_id, name |
| `products` | id, business_id, sku, price, cost_price, quantity, low_stock_threshold |
| `customers` | id, business_id, name, email, phone, total_purchases |
| `sales` | id, business_id, sale_number, subtotal, discount, tax, total, payment_method, status |
| `sale_items` | id, sale_id, product_id, quantity, unit_price, discount, total |
| `expenses` | id, business_id, title, amount, date, category, created_by |
| `expense_categories` | id, business_id, name, color |
| `stock_movements` | id, product_id, type (in/out/adjustment/sale/return), quantity |
| `notifications` | id, business_id, user_id, title, body, type, read, link |

- UUID primary keys, `created_at`/`updated_at` on all tables
- RLS enabled on all tables. `user_profiles` uses **split** policies per
  operation — a blanket `FOR ALL` policy let any member edit a colleague's role.
- Unique: `products.sku`, `sales.sale_number`
- `products.is_low_stock` is a generated column — filter low stock with it
  rather than post-filtering a paginated page
- Schema lives in `supabase/schema.sql`; functions and later changes in
  `supabase/migrations/`. **Apply migrations before deploying code that uses
  them.** See `docs/security-hardening.md`.

## Environment Variables

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=      # server-side only, never expose to client
NEXT_PUBLIC_APP_URL=            # for auth callbacks
NEXT_PUBLIC_APP_NAME=
```

## Key Conventions

### Naming
- Components: PascalCase (`ProductGrid.tsx`)
- Server actions: camelCase verbs (`getProducts`, `createSale`, `updateProduct`)
- DB columns: snake_case
- Types: PascalCase (`Product`, `Sale`, `UserProfile`)

### File Patterns
- New module → add folder under `src/app/dashboard/` + `src/components/<module>/` + `src/lib/actions/<module>.ts`
- All Zod schemas live in `src/lib/validations/index.ts`
- Utility functions go in `src/lib/utils/index.ts`

### Theming & Colour
- Colour lives in `src/app/globals.css` as HSL tokens and is exposed through
  `tailwind.config.ts`. **Never use Tailwind's named palette** (`sky-500`,
  `emerald-600`, …) in a component, and no raw `#hex` or `rgb()` either —
  that is how the theme drifted before. Check both: an `rgba()` literal
  survived a sweep that only looked for `#hex`.
- Any new colour must clear WCAG AA against `card`, `background` **and**
  `muted` — a value can pass on white cards and still fail as text on the
  grey canvas.
- **Never put an opacity modifier on a foreground token** for text —
  no `text-foreground/70`, `text-muted-foreground/50`,
  `text-primary-foreground/80`, `hover:text-info/80`. Every foreground
  token is tuned to sit just above AA, so *any* alpha drops it under:
  `muted-foreground` goes 5.07 → 2.46 at `/60`, and
  `primary-foreground` on the brand green goes 5.48 → 3.54 at `/70`.
  Use the designed token at full strength and let weight or a different
  token carry the emphasis; for a link hover use `hover:underline`.
  Reduced opacity is fine on decorative icons, which carry no text.
- `primary` is the brand green and is **brand only** — logo, primary CTA,
  active nav, the income chart series. Anything interactive (links, sort
  controls, focus rings, secondary actions) uses `info`, the blue.
- Use `positive` / `negative` / `warning` / `neutral` for status and
  `chart-1`…`chart-5` for series. Each token already adapts between light
  and dark, so `text-positive` needs no `dark:` twin.
- **Money going up is not green.** With a green brand, a green delta reads
  as "brand" rather than "good". Direction is carried by a caret with
  neutral text; only the decline is coloured. `positive` is reserved for
  genuine state (a completed sale, in-stock) and is a deep forest kept
  well away from the brand green.
- Charts take real colour strings, so read the token:
  `fill="hsl(var(--chart-1))"`.
- On a token-filled surface use that token's foreground
  (`bg-primary text-primary-foreground`), never `text-white` — `primary`
  lightens in dark mode and white text drops below AA.
- Series colour follows the accounting convention: `chart-1` is the income
  green, `chart-2`–`chart-5` a blue-to-slate ramp. No rainbow palettes.
- One type family (IBM Plex Sans, loaded via `next/font`). No display face.

### Density
The app is dense; the marketing pages are not. Keep that split.

- Radius comes from `--radius` (6px). Cards use `rounded-lg` (6px), controls
  `rounded-md` (4px), pills and avatars `rounded-full`. Do not reintroduce
  `rounded-xl` / `rounded-2xl`.
- Table cells are `px-3 py-2`, which lands rows at ~41px. Card bodies are
  `p-4`, card headers `px-4 py-2.5`.
- Data surfaces sit flat: no `hover:shadow-*`, no `hover:-translate-y-*`.
  Only the border reacts, via `.card-hover`. Marketing cards may still lift.
- `src/components/landing/**` keeps its generous spacing deliberately —
  apply density changes to app surfaces only.

### Typography & Motion
- Weight carries hierarchy, so spend it sparingly. Body text is regular
  (no class). `font-medium` is for labels and the one identifier in a row,
  `font-semibold` for headings and table headers, `font-bold` for display
  sizes only. **Never `font-bold` below `text-base`** — bold at 12-14px
  reads muddy rather than emphatic.
- A muted colour with a medium weight contradicts itself. Pick one.
- Never `transition-all`: it animates every property including layout.
  Use `transition-colors` for hover/focus, `transition-transform` for
  movement, and an explicit `transition-[width]` / `transition-[margin]`
  when a layout property really is animating.
- One curve for everything, set as the Tailwind default
  (`cubic-bezier(0.2, 0, 0, 1)`, 150ms). Do not add per-component easing.
- Every dashboard route has a `loading.tsx`. Add one with the route.
- IBM Plex Sans has **tabular figures by default** — every digit carries an
  identical 600/1000em advance, so money columns align with no class and no
  `font-variant-numeric`. The `tabular-nums` classes on numeric cells are
  kept as a guard against a future font swap, not because they do anything
  today. Before changing the type family, check the replacement's digit
  advances in the font binary: DM Sans sat here previously and set `1` at
  312 against `0` at 684 with no `tnum` lookup, which made every
  `tabular-nums` in the codebase a silent no-op that still *computed*
  correctly in the inspector.

### Currency & Formatting
- Always use `formatCurrency(amount, currency)` from `src/lib/utils/index.ts`
- Business currency is stored in `businesses.currency`. On the server read it
  via `getBusinessContext()`; on the client, from the auth store.
- Defaults live in `src/lib/constants.ts` (`DEFAULT_CURRENCY`). Never hardcode
  a currency code or symbol in a string.

### Error Handling
- Server actions return `{ data, error }` — never throw
- Client components use Sonner toasts (`import { toast } from "sonner"`)
- Loading states: use `loading.tsx` (route-level) or Skeleton components

### Forms
- React Hook Form + Zod resolver (`@hookform/resolvers/zod`)
- Schemas in `src/lib/validations/index.ts`
- Submit via server action, show toast on success/error

## Commands

```bash
npm run dev          # Start development server
npm run build        # Production build
npm run type-check   # TypeScript check
npm run lint         # ESLint (flat config; `next lint` was removed in Next 16)
npm run test         # Vitest unit tests
npm run test:watch   # Vitest in watch mode
```

## Modules Summary

Access below is enforced server-side in both the page and the action, not
just in the sidebar.

| Module | Route | Access |
|--------|-------|--------|
| Dashboard | `/dashboard` | All roles |
| Inventory | `/dashboard/inventory` | Admin, Manager |
| POS | `/dashboard/pos` | All roles |
| Sales | `/dashboard/sales` | All roles |
| Customers | `/dashboard/customers` | All roles |
| Expenses | `/dashboard/expenses` | Admin, Manager |
| Reports | `/dashboard/reports` | Admin, Manager |
| Settings | `/dashboard/settings` | Admin only |
