# BillSplitter — Product & Technical Plan

A production bill-splitting app (Splitwise-style): groups, shared expenses, flexible splits, balances, settle-up — plus receipt scanning, multi-currency, activity feed, and notifications.

**Targets:** iOS + Android + Web from day one, single codebase.

---

## 1. Tech Stack

| Layer | Choice | Why |
|---|---|---|
| App (all 3 platforms) | **Expo SDK (React Native + RN Web) + expo-router + TypeScript** | One codebase for iOS/Android/Web; file-based routing works on all platforms; OTA updates via EAS Update |
| Backend | **Supabase** (Postgres, Auth, Realtime, Storage, Edge Functions) | Split/balance data is relational; Row-Level Security enforces group privacy at the DB layer; realtime for activity feed |
| Server state | **TanStack Query** | Caching, optimistic updates (add expense feels instant), retry logic |
| Client state | **Zustand** | Lightweight; only for UI state (forms, modals) |
| Receipt OCR | **Claude API (vision)** via Supabase Edge Function | Photo → itemized line items + total + suggested category in one call; far better than raw OCR |
| Push notifications | **Expo Push Notifications** | Free, works iOS+Android; web gets in-app notifications |
| Email | **Resend** | Group invites to non-users, weekly balance digests |
| Currency rates | **exchangerate.host** (or similar) cached daily | Rate snapshotted at expense creation time |
| Monitoring | **Sentry** (expo plugin) | Crash + error tracking on all platforms |
| CI/CD | **GitHub Actions + EAS Build/Submit** (mobile), **Vercel or EAS Hosting** (web) | Automated builds, store submission, preview deploys |

Repo layout: single Expo app at root (no monorepo needed — RN Web covers web). Supabase migrations in `supabase/migrations/`.

---

## 2. Data Model (Postgres)

Money is **always integer minor units** (`amount_cents`) — never floats.

```
profiles        id (=auth.users.id), display_name, avatar_url, default_currency
groups          id, name, created_by, default_currency, emoji, created_at
group_members   group_id, member_id → members.id, role (admin|member), joined_at
members         id, group_id, display_name, linked_user_id (nullable)   -- supports "phantom" members with no account yet
invites         id, group_id, email, token, status, expires_at

expenses        id, group_id, description, amount_cents, currency,
                fx_rate_to_group_currency (numeric, snapshotted),
                paid_by → members.id, category, expense_date,
                receipt_path (storage), notes, created_by, created_at, updated_at, deleted_at
expense_splits  expense_id, member_id, amount_cents        -- always sums exactly to expense.amount_cents
settlements     id, group_id, from_member, to_member, amount_cents, currency, method, note, created_at

activity        id, group_id, actor, verb (expense.created|updated|deleted, settlement.created,
                member.joined, …), payload jsonb, created_at
```

Key decisions:
- **Members vs users**: a `member` is a seat in a group; it may or may not link to a real account. Lets people add "Mom" before Mom signs up; invite links later claim the seat. (This is Splitwise's killer onboarding feature.)
- **Balances are derived, never stored**: computed from `expense_splits` + `settlements` via SQL views. No drift, no reconciliation bugs. Materialize later only if profiling demands it.
- **Soft-delete expenses** (`deleted_at`) — activity feed and audit history stay intact.
- **RLS on every table**: you can only read/write rows in groups you belong to. Security lives in the DB, not just the app.

---

## 3. Core Algorithms (get these right early)

### Split math with exact cents
Equal/percent/share splits rarely divide evenly. Rule: floor each share, then distribute leftover cents one at a time in deterministic order (e.g. by member id). Invariant enforced by a DB check + app assertion: `SUM(splits) == expense total`, always.

### Balances
Per member per group: `paid − owed + settlements_received_adjustments`. One SQL view; positive = is owed, negative = owes.

### Simplify debts (min-cash-flow)
Greedy: repeatedly match the largest creditor with the largest debtor, transfer `min(|credit|, |debt|)`, repeat. Reduces N² pairwise debts to ≤ N−1 payments. Pure function, heavily unit-tested.

### Multi-currency
Every expense keeps its **original currency** + an **fx rate snapshotted at creation**. Balances shown in the group's default currency; original amounts always visible. Never retroactively re-rate.

---

## 4. Feature Scope

### Phase A — Foundations
- Repo setup: Expo + TypeScript + expo-router, ESLint/Prettier, Sentry
- Supabase project, initial schema + RLS policies, typed client (`supabase gen types`)
- Auth: email/password + Apple + Google sign-in; profile setup
- App shell: tab navigation (Groups / Activity / Account), light+dark theme

### Phase B — Core loop (the MVP)
- Create group, add members (with or without accounts), invite via link/email
- Add expense: amount, payer, date, category, notes, split by **equal / exact amounts / percentages / shares**
- Edit & delete expenses (soft delete)
- Balances screen per group + overall "you owe / you are owed" dashboard
- Settle up: record a payment (cash/other), simplify-debts suggestions
- Optimistic updates so adding an expense feels instant offline-ish

### Phase C — The extras
- **Activity feed**: per-group + global, realtime via Supabase Realtime
- **Receipt scanning**: photo → Edge Function → Claude vision → prefilled expense with line items; assign items to people for itemized splits
- **Multi-currency**: per-expense currency picker, snapshotted rates, converted balances
- **Notifications**: push (added to expense, settle-up request, invite accepted) + notification preferences; email digest via Resend

### Phase D — Production hardening & launch
- Test suite: unit (split math, simplify-debts — exhaustive), integration (RLS policies!), E2E happy path (Maestro for mobile, Playwright for web)
- Performance pass: list virtualization, image compression before upload, query pagination
- Error states, empty states, loading skeletons everywhere
- CI/CD: GitHub Actions → EAS Build → TestFlight/Play internal track; web previews per PR
- App Store assets, privacy policy, account deletion flow (store requirement)
- Beta with real users → fix → submit to stores

### Explicitly deferred (v2+)
Payment integrations (Stripe/Venmo deep links), recurring expenses, budgets/charts, expense comments, CSV export, group expense import from Splitwise.

---

## 5. Screens (v1)

1. Onboarding / auth
2. Groups list (with net balance per group)
3. Group detail — expense list + balances tab + totals
4. Add/edit expense (the most-used screen — polish this hardest)
5. Split editor (equal/exact/percent/shares, itemized from receipt)
6. Settle up flow (suggested payments → record)
7. Activity feed
8. Receipt camera/scan review
9. Invite/join group
10. Account & settings (currency, notifications, delete account)

---

## 6. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Split rounding bugs destroy trust | Integer cents + deterministic remainder distribution + property-based tests (`sum(splits) === total` for random inputs) |
| RLS policy holes leak other groups' data | Dedicated integration tests that assert cross-group access fails |
| RN Web rough edges on complex screens | Keep UI primitives platform-agnostic early; test web weekly, not at the end |
| Phantom-member → real-user merge conflicts | `linked_user_id` claim flow is append-only; a seat can be claimed once |
| OCR cost/latency | Cache by image hash, compress images client-side, make scan optional-fast-path not blocking |

---

## 7. Definition of Done (v1 launch)

- A group of friends can: sign up, form a group, add a phantom member, log expenses in 2 currencies (one via receipt scan), see correct balances to the cent, settle up with simplified debts, and get pushed/emailed about it — on iPhone, Android, and web.
- Zero known rounding discrepancies; RLS test suite green; crash-free rate > 99.5% in beta.
