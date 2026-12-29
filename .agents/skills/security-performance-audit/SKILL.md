---
name: security-performance-audit
description: >-
  Audits and verifies cybersecurity (OWASP Top 10), performance, caching, and
  deployment hardening across the Restaurant Manager frontend (React + Vite)
  and API (NestJS + Fastify + PostgreSQL + Socket.IO + Coolify). Use when
  reviewing new features, preparing a release, auditing security/performance,
  or checking that regressions were not introduced.
---

# Security & Performance Audit Skill

Use this checklist before releasing changes or when auditing the frontend
(`app-restaurant-manager`) and API (`api-restaurant-manager`).

## 1. API Security Checklist (NestJS + Fastify)

1. **Controller access control (`@Public()` vs `@RequireModules()`):**
   - Run a quick scan over all `*.controller.ts` files and verify that **only**
     explicitly public controllers carry `@Public()`:
     - `public-menu.controller.ts` (digital menu)
     - `auth.controller.ts` (login, register, password reset, activation, refresh, logout)
     - `locations.controller.ts` (read-only catalogs needed by `/registro`)
   - Every other controller **must** require JWT (`JwtAuthGuard` is global) and
     declare `@RequireModules(...)` (except `user-profile.controller.ts`, which
     is personal to the authenticated user).
   - Never trust `companyId`, `headquarterId`, or `userId` from the request body;
     always read them from `@CurrentUser()`.

2. **Rate limiting & payload limits:**
   - Verify `@fastify/rate-limit` is registered in `src/app.setup.ts`:
     - Sensitive auth endpoints (`/auth/login`, `/auth/register`,
       `/auth/forgot-password`, `/auth/reset-password`,
       `/auth/resend-activation`, `/auth/activate`): strict limit (`10/min` per IP).
     - Public read endpoints (`/public/*`, `/locations/*`): moderate (`60/min`).
     - Authenticated API routes: `200/min`.
   - Verify `FastifyAdapter({ bodyLimit: 1024 * 1024 })` in `src/main.ts` and
     `limits: { fileSize, files: 1 }` on multipart image uploads.

3. **Session cookies & JWT:**
   - `refresh_token` and `refresh_scope` must be `httpOnly: true`,
     `sameSite: 'strict'`, `path: '/api/v1/auth'`, and `secure: true` when
     `NODE_ENV === 'production'`.
   - `POST /auth/refresh` must preserve `refresh_scope=session` (no `maxAge`)
     when the user logged in with `rememberMe: false`.
   - `POST /auth/logout` must clear both cookies.

4. **Headers, Swagger, Socket.IO & SQL:**
   - Verify security headers hook in `src/app.setup.ts`:
     `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
     `Referrer-Policy`, `X-DNS-Prefetch-Control: off`,
     `X-Permitted-Cross-Domain-Policies: none`,
     `Cross-Origin-Opener-Policy: same-origin-allow-popups`,
     `Permissions-Policy`, and `Strict-Transport-Security` in production.
   - Verify Swagger (`/docs`, `/docs-json`) is disabled when
     `NODE_ENV === 'production'` unless `ENABLE_SWAGGER=true`.
   - Verify Socket.IO CORS is fail-closed in production when `CORS_ORIGINS` /
     `FRONTEND_URL` are unset.
   - Verify all `.query(...)` calls use positional parameters (`$1`, `$2`) and
     never interpolate user input.
   - Verify optional telemetry modules (e.g., `ObserveModule`) are only enabled
     when real env credentials are configured (no placeholder keys).

## 2. Frontend Security & UX Checklist (React + Vite)

1. **Auth & network (`src/services/useFetch.ts`, `src/store/auth-store.ts`):**
   - Access token lives **only in memory** (never `localStorage`/`sessionStorage`).
   - `NON_REFRESHABLE_AUTH_PATHS` excludes only public/session-lifecycle auth
     routes so `auth/profile` and `auth/password` still auto-refresh on `401`.
   - `apiFetch` handles `204`/non-JSON responses safely and sets a default
     timeout (`AbortSignal.timeout`).
   - `order-events.ts` refreshes session on `connect_error` auth failures with
     cooldown.

2. **XSS, CSV Injection & Production Hygiene:**
   - Zero `dangerouslySetInnerHTML`, `document.write`, or unescaped HTML
     interpolation.
   - CSV exports (`src/utils/export.ts`) neutralize leading `=`, `+`, `-`, `@`,
     `\t`, `\r` (preserving plain negative numbers).
   - Global `<ErrorBoundary>` wraps the app in `src/App.tsx`.
   - Demo/test routes (`/demo/*`) are gated behind `import.meta.env.DEV`.
   - `<html lang="es">` in `index.html`, semantic theme tokens for Dark Mode,
     and `aria-label`/`aria-expanded`/`Escape` on custom menus/icon buttons.

## 3. Performance & Caching Checklist

1. **Frontend:**
   - `React.lazy(...)` imports page files directly (never barrel `index.ts`).
   - Realtime pages (`KitchenPage`, `DeliveryPage`) apply Socket.IO payloads
     directly in memory instead of triggering full HTTP reloads.
   - `KitchenPage` loads in **1 request** (`GET /orders?status=pending,preparing,ready,delivered,paid`)
     and uses `item.productName` from the API.
   - `productService.listAll()` uses short in-memory TTL + in-flight
     deduplication and invalidates on mutations and logout.

2. **API:**
   - `GET /orders` supports comma-separated `status` and attaches `productName`
     in one batched query.
   - `ProfileAccessCache` caches both module access and `GET /menus/mine` with
     in-flight coalescing, invalidated on profile/permission/menu/submenu mutations.
   - `DashboardReportCache` caches `GET /reports/dashboard` (15 s TTL +
     in-flight coalescing) and invalidates by `headquarterId` in
     `OrdersEventsGateway` before emitting order events.

## 4. Coolify Production Verification

- **API (`api-restaurant-manager`):** set `NODE_ENV=production` as a
  **Runtime-only** env var (not Buildtime, so `devDependencies` install for
  `nest build`) and set `CORS_ORIGINS` / `FRONTEND_URL`.
- **Frontend (`app-restaurant-management`):** do **not** set `NODE_ENV=production`
  at build time (Vite builds for production automatically). Configure CSP +
  security headers in Coolify Active Labels (Traefik/Caddy), including
  `worker-src 'self' blob:` for PWA and Web Worker image compression.

## 5. Verification Commands

Frontend:
```bash
pnpm exec tsc -b && pnpm lint && pnpm build
```

API:
```bash
pnpm lint && pnpm test && pnpm build
```

Controller guard audit (API):
```bash
for f in $(find src -name "*.controller.ts" | sort); do
  echo "pub=$(grep -c '@Public(' "$f") req=$(grep -c '@RequireModules(' "$f") | $(basename "$f")"
done
```
