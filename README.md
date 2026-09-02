# MiniERP — Phase 6: Settings, Polish & Deployment

## What's included

- ✅ Business Settings page (profile, currency, tax rate)
- ✅ Team management (view members, change roles, remove)
- ✅ Role-based access guard on settings page (admin only)
- ✅ `loading.tsx` skeleton screens for every dashboard route
- ✅ `error.tsx` error boundary for dashboard
- ✅ `not-found.tsx` global 404 page
- ✅ SVG favicon
- ✅ Complete SEO metadata + Open Graph + Twitter card
- ✅ Viewport theme color (dark/light)
- ✅ `vercel.json` with security headers
- ✅ Updated `next.config.ts` (removed deprecated experimental flag)
- ✅ Updated root `layout.tsx` with Toaster `closeButton`

## Files to merge

```
src/
├── app/
│   ├── layout.tsx                        ← REPLACE
│   ├── not-found.tsx                     ← NEW
│   └── dashboard/
│       ├── error.tsx                     ← NEW
│       ├── loading.tsx                   ← NEW
│       ├── settings/
│       │   ├── page.tsx                  ← REPLACE placeholder
│       │   └── loading.tsx               ← NEW
│       ├── inventory/loading.tsx         ← NEW
│       ├── pos/loading.tsx               ← NEW
│       ├── sales/loading.tsx             ← NEW
│       ├── customers/loading.tsx         ← NEW
│       ├── expenses/loading.tsx          ← NEW
│       └── reports/loading.tsx           ← NEW
├── components/settings/
│   ├── BusinessProfileForm.tsx           ← NEW
│   └── TeamMembers.tsx                   ← NEW
└── lib/actions/
    └── settings.ts                       ← NEW

vercel.json                               ← NEW (project root)
next.config.ts                            ← REPLACE
public/favicon.svg                        ← NEW
```

## Database setup

New project:

```bash
# 1. supabase/schema.sql       — tables, RLS, indexes
# 2. supabase/migrations/*.sql — functions, in filename order
```

Existing deployment: apply everything in `supabase/migrations/` **before**
deploying the matching application code. The app calls `create_sale`,
`void_sale`, `adjust_stock` and the reporting aggregates, which only exist once
the migration has run. See `docs/security-hardening.md` for the full rationale
and a post-migration smoke test.

## Deploying to Vercel

1. Push to GitHub:
```bash
git init
git add .
git commit -m "MiniERP initial commit"
git remote add origin https://github.com/your-username/minierp.git
git push -u origin main
```

2. Go to [vercel.com/new](https://vercel.com/new) → Import repository

3. Add environment variables in Vercel dashboard:
```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
NEXT_PUBLIC_APP_URL   (your vercel URL, e.g. https://minierp.vercel.app)
```

4. In Supabase Dashboard → Auth → URL Configuration, add:
   - Site URL: `https://your-app.vercel.app`
   - Redirect URLs: `https://your-app.vercel.app/auth/callback`

5. Apply any pending SQL migrations to the production database **first**

6. Deploy — Vercel auto-deploys on every `git push`

## Checks

```bash
npm run type-check
npm run lint
npm run test
npm run build
```

## All 6 phases complete ✓

| Phase | Status | Description |
|-------|--------|-------------|
| 1 | ✅ | Project setup, auth, landing page |
| 2 | ✅ | Dashboard shell, sidebar, navigation |
| 3 | ✅ | Inventory management |
| 4 | ✅ | POS, sales, customers |
| 5 | ✅ | Reports, analytics, expenses |
| 6 | ✅ | Settings, polish, deployment |
