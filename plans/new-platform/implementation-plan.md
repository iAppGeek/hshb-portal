# New Platform: Foundation Implementation Plan

_Version 2 · 9 December 2026. Product name: **Scholio** (by Orama Digital). Derived from `plans/platform-architecture-review.md` (the "review"). Copy this file into the new repository as `docs/plan/implementation-plan.md` when it exists._

**Goal of this plan:** one deployable, multi-school-ready platform skeleton that is:

- running in **staging and production**;
- built, tested and deployed **only by CI**;
- with **infrastructure as code** that can create every environment from nothing and tear it down again;
- with **monitoring** across API, database, front end and logs;
- at **£0 running cost** for up to 5 schools (review §12.12).

Feature work (attendance, timetable, parents portal, MIS sync, migrating HSHB) comes **after** this plan, in later plans.

---

## 1. How agents use this plan

### 1.1 Roles

| Role | Model | Does | Never does |
| --- | --- | --- | --- |
| **Planner** | Opus | Turns each phase into small tasks in `docs/plan/phase-N.md`. Writes ADRs. Raises decision gates. | Writes production code |
| **Implementer** | Sonnet | Takes one task, works on one branch, opens one PR with tests and docs | Changes scope, picks unlisted tools, touches other tasks' files without a note |
| **Reviewer** | Opus | Reviews each PR against the task's acceptance criteria, the ADRs and §1.4 rules. Approves or requests changes. | Implements fixes itself (it sends them back) |
| **Owner (you)** | — | Answers gates. Creates accounts and tokens (Phase 0). Merges PRs. Creates production releases. | — |

### 1.2 Task loop

1. **Planner** writes the task: goal, files, acceptance criteria, tests required, and out-of-scope items.
2. **Implementer** opens a branch `feat/<phase>-<task>` and a PR using the PR template. Each PR stays under ~400 changed lines where practical.
3. **CI** must be green. For infrastructure PRs, an infrastructure plan is posted on the PR.
4. **Reviewer** reviews. At most 2 change rounds, then escalate to the Owner.
5. **Owner** merges, using squash merge with a Conventional Commit title.
6. CI deploys the merge to staging automatically (from Phase 2).

### 1.3 Stop and ask: an agent must pause and raise a gate when

- **Choices and costs:**
  - A choice is needed that isn't in the Decisions Log (§2).
  - The step would add **any paid service** or exceed a free-tier limit.
  - Two documents disagree, or the docs for a tool contradict this plan.
- **Data, security and personal data:**
  - The step affects the data model, tenancy, authentication, authorisation or how personal data is handled.
  - The step needs a credential or a manual action in an external console.
- **Tests and scope:**
  - A test, check or lint rule would need to be skipped, disabled or weakened.
  - The task turns out bigger than planned, or the acceptance criteria can't be met as written.

Raise a gate as `docs/plan/gates/G-<n>-<slug>.md`: the question, the options with trade-offs, a recommendation, and what is blocked. Then stop work on that task.

### 1.4 Rules for all code

- **Language and runtime:** TypeScript strict, Node 24 for tooling. No `any` without a justified comment.
- **SQL:**
  - Postgres only, with no provider-specific SQL features.
  - Aggregation in SQL.
  - **Every school-data table has `school_id`.**
  - RLS stays enabled with no policies, as defence in depth.
- **Config and secrets:** all configuration through validated environment variables (Zod). No secrets in code, logs, test snapshots or PR text.
- **Logs and telemetry:** no personal data (names, emails, dates of birth, notes). Use IDs only, through the redaction helpers in `packages/observability`.
- **Tests:** every PR adds or updates tests at the right level (§6). Coverage may not fall below thresholds.
- **Commits:** Conventional Commits. Each PR updates the docs it affects.
- **Credentials:** agents never hold production credentials and never run infrastructure-as-code `apply` outside CI.

---

## 2. Decisions Log

### 2.1 Decided

| # | Decision | Source |
| --- | --- | --- |
| D1 | New project and new GitHub organisation. HSHB moves across once the features it uses are rebuilt. | Owner |
| D2 | **Private repo on a free GitHub organisation.** `main` protection isn't enforced, so the process is followed by convention; upgrade to Team when needed. | Owner, review §12 |
| D3 | **Cloudflare** for DNS, CDN, WAF, static front ends, the API (Workers), R2 storage and Turnstile | Owner, review §12.12 |
| D4 | **Neon Free, London (AWS eu-west-2).** One project for the control plane and one project per school. | Review §12.9–12.12 |
| D5 | API in **TypeScript + Hono on Cloudflare Workers**: REST + JSON, OpenAPI 3.1, `/api/v1`, served on the **same hostname** as the front end | Review §5.3, §12.5, §12.12 |
| D6 | Front ends are **React + Vite static apps** (staff first). Public forms are pre-rendered. | Review §12.5 |
| D7 | Drizzle ORM. Migrations generated from schema; a custom fan-out runner applies them to every database. | Review §8, §12.9 |
| D8 | **OpenTofu** for all infrastructure. Environments can be created from nothing and destroyed. | Owner |
| D9 | **CI does all deployments.** Agents never hold production credentials. | Owner |
| D10 | Monitoring: **OpenTelemetry → Grafana Cloud Free (EU)**, **Sentry Developer (EU)**. PostHog later, with masking. | Review §12.12 |
| D11 | **No reliance on a paid identity provider.** First sign-in method is built in (§D12). Microsoft and Google sign-in are added later. | Owner |
| D12 | Built-in auth library **Better Auth**. It supports Workers, Postgres/Drizzle, email + password, passkeys, TOTP MFA, organisations and invites. **Confirm at gate G2.** | Planner proposal |
| D13 | Email: **Resend Free** (100/day) for invites and resets | Review §12.12 |
| D14 | Starting cost **£0**. Domain names are the only spend. | Owner |
| D15 | Product name **Scholio** (repo `scholio`, npm scope `@scholio`), "by Orama Digital" | Owner (G1) |
| D16 | Domains, all registered at **Cloudflare Registrar** (zones already in Cloudflare): `oramadigital.dev` for dev, staging and previews; `oramadigital.co.uk` for production schools (`{school}.oramadigital.co.uk`); `orama-digital.com` reserved (see G8) | Owner (G3) |
| D17 | New schools are set up **by the Owner**. Short term: a manually run CI workflow (`provision-school`). Long term: a platform admin portal calling the same code. | Owner (G4) |
| D18 | **The Owner merges every PR.** | Owner (G5) |
| D19 | System email is sent as **`system@oramadigital.dev`**, with the school's contact as reply-to | Owner (G6) |
| D20 | Card on file at Cloudflare; R2 is used for infrastructure state and backups (spend alerts on) | Owner (G7) |

### 2.2 Open gates

| Gate | Question | Needed by | Planner's recommendation |
| --- | --- | --- | --- |
| **G2** | Confirm Better Auth, and the first sign-in methods | Phase 4 | Email + password with breached-password check. TOTP MFA required for admins. Passkeys optional. No magic link for staff. |
| **G8** | What is `orama-digital.com` for? | Phase 3 | 301-redirect it to a company page (`oramadigital.co.uk`). Add email auth records (SPF `-all`, DMARC `p=reject`) so nobody can send mail as it. |
| **G9** | System email for **production** is `system@oramadigital.dev`, while schools use `.co.uk` addresses | Phase 4 | Accept as decided (D19). Optionally revisit before the first paying school, because recipients and spam filters trust mail more when the sender domain matches the site domain. |

Answered gates G1, G3, G4, G5, G6 and G7 are recorded as D15–D20.

---

## 3. Target repository layout

```
scholio/
├─ apps/
│  ├─ api/                 Hono on Workers: routes, middleware (tenant, auth, entitlements, errors), cron jobs
│  └─ staff-web/           React + Vite + TanStack Router/Query; static build
│     (later: admin-web, parent-web, trust-web; not created in this plan)
├─ packages/
│  ├─ domain/              Pure business rules (no I/O); unit-tested
│  ├─ db/                  Drizzle schemas: control-plane/ and school/; migrations; fan-out runner; seed factories
│  ├─ api-contract/        Zod request/response schemas → OpenAPI 3.1 document
│  ├─ api-client/          Typed client generated from OpenAPI (build step, never hand-edited)
│  ├─ auth/                Better Auth configuration, RBAC (roles → permissions), invite flow
│  ├─ ui/                  Shared components, design tokens, tenant theming (CSS variables)
│  ├─ observability/       OTel setup, structured logger, redaction, Sentry wrappers, error reference IDs
│  └─ config/              tsconfig, ESLint, Prettier, Vitest presets
├─ infra/
│  ├─ modules/             cloudflare-site, cloudflare-api, neon-project, grafana-stack, sentry-project, github-repo
│  └─ envs/                staging/, production/   (previews are made by CI, not by long-lived infrastructure state)
├─ e2e/                    Playwright tests, fixtures, seeded-tenant helpers
├─ tools/                  provision-school, migrate-all, backup, restore, teardown scripts
├─ docs/
│  ├─ adr/                 Architecture Decision Records (one per D-entry, plus new ones)
│  ├─ plan/                This plan, phase task lists, gates
│  └─ runbooks/            Deploy, rollback, restore, rebuild an environment, incident
├─ .github/                workflows/, PR template, CODEOWNERS, dependabot.yml
├─ CLAUDE.md / AGENTS.md   Agent rules (from §1.3–1.4)
└─ package.json            npm workspaces + Turborepo task pipeline
```

**Multi-school model:**

| Concept | Where it lives |
| --- | --- |
| `schools`, `school_domains` (hostname → school), `placements` (school → Neon project/branch, encrypted connection reference), `entitlements` (modules on/off), `branding`, platform admins | **Control-plane database** (its own Neon project) |
| All school data, each row with `school_id` | **School database**: one Neon project per school |
| Request flow | Host header → control plane (cached) → school database connection → auth → entitlement → permission → handler → audit |
| Schema version | Each database records its own migration version. `tools/migrate-all` brings every database to the release's version. |

---

## 4. Environments

| Environment | Domain (G3) | Created by | Database | Deploys when |
| --- | --- | --- | --- | --- |
| **Local** | `localhost` | Developer | Postgres in Docker (`docker compose`) | — |
| **Preview** (per PR) | `pr-<n>.preview.oramadigital.dev` or a Workers preview URL | CI on PR open; deleted on close | **Neon branch** of the staging projects | Every push to the PR |
| **Staging** | `*.staging.oramadigital.dev` | OpenTofu (`infra/envs/staging`) | Neon projects (staging control plane + 2 demo schools) | Every merge to `main` |
| **Production** | `*.oramadigital.co.uk` | OpenTofu (`infra/envs/production`) | Neon projects (control plane + real schools) | Owner pushes a release tag `v*` |

Without paid GitHub, protected deployment environments aren't available on private repos. So **production deploys only run from a signed release tag**, and only you can push tags.

---

## 5. Phases

Each phase lists **tasks** (Planner may split them further), **acceptance criteria** (the Reviewer checks these) and **gates**.

### Phase 0: Accounts and bootstrap (Owner, guided by the Planner)

**Goal:** every account exists with least-privilege tokens stored as GitHub secrets. Nothing else is created by hand after this phase.

| # | Task (Owner does in console; Planner writes the checklist `docs/runbooks/bootstrap.md`) |
| --- | --- |
| 0.1 | Done: name, domains and card decided (D15, D16, D20). Set Cloudflare billing/usage notifications to alert on any spend. |
| 0.2 | **GitHub:** create the organisation and the private repo `scholio`. Require 2FA for the organisation. Turn on Dependabot alerts and secret scanning (whichever is available on the free tier). |
| 0.3 | **Cloudflare:** the account and zones already exist (domains registered there). Enable R2 (card on file, D20). Create the R2 bucket `scholio-tofu-state`. Create **scoped API tokens**: one for CI deploys, one for OpenTofu. |
| 0.4 | **Neon:** create the organisation in London. Create an API key for CI/OpenTofu. |
| 0.5 | **Grafana Cloud:** create a free stack in an EU region. Create an access-policy token for OTLP ingest and one for OpenTofu. |
| 0.6 | **Sentry:** create the organisation **in the EU region** (it can't be changed later). Create an auth token for CI. |
| 0.7 | **Resend:** create an account. Add the sending domain `oramadigital.dev` for `system@oramadigital.dev` (DNS records added by OpenTofu in 3.8). |
| 0.8 | Add every token to the GitHub org/repo secrets using the names in `docs/runbooks/bootstrap.md`. Keep a **secret inventory** (name, scope, owner, rotation date) with no values. |

**Done when:**

- The Planner runs a "bootstrap check" workflow (Phase 2) that calls each API read-only and passes.
- The secret inventory exists.

### Phase 1: Repository skeleton and developer tooling (agents)

| # | Task | Acceptance criteria |
| --- | --- | --- |
| 1.1 | Monorepo setup (npm workspaces + Turborepo), `packages/config` presets, strict TS | `npm ci && npm run build` works from a clean clone. Turborepo caches tasks. |
| 1.2 | Lint, format and type-check; Husky + lint-staged; commitlint | `npm run lint`, `format:check` and `typecheck` pass. A bad commit message is rejected locally. |
| 1.3 | Vitest workspace (unit + component with Testing Library + jsdom) and coverage thresholds (start at 80% lines for `domain`, `api`) | `npm test` runs all packages. Coverage report produced. |
| 1.4 | Playwright set-up in `e2e/` with a trivial smoke test against local | `npm run test:e2e` passes locally |
| 1.5 | `docker-compose.yml` for local Postgres; `.env.example` files; Zod-validated env loaders | A new developer runs three documented commands and gets a running local stack |
| 1.6 | `CLAUDE.md`/`AGENTS.md` (rules §1.3–1.4), PR template (summary, tests, risks, screenshots), CODEOWNERS, issue templates, ADR template; ADRs for D1–D14 | Files exist. ADRs are numbered and linked from `docs/adr/README.md`. |
| 1.7 | Dependabot (npm, GitHub Actions) weekly, grouped | Config valid |

### Phase 2: Continuous integration (agents)

**Workflows** (`.github/workflows/`):

| Workflow | Trigger | Jobs |
| --- | --- | --- |
| `ci.yml` | PR, push to `main` | install (cached) → lint → typecheck → unit + component tests (coverage) → build all → **DB tests** against a Postgres service container (migrations apply cleanly from empty, schema check, integration tests) → OpenAPI generation check (generated client up to date) |
| `preview.yml` | PR opened or updated | Create a Neon branch for the PR → run migrations → seed a demo school → deploy the API Worker as a preview version and staff-web as a preview → run **Playwright E2E** against the preview → comment the URLs on the PR |
| `preview-cleanup.yml` | PR closed | Delete the Neon branch and preview deployments |
| `infra-plan.yml` | PR touching `infra/` | `tofu fmt -check`, `validate`, `plan` for staging (and production, read-only) → post the plan as a PR comment |
| `deploy-staging.yml` | Push to `main` | `tofu apply` staging → migrate-all (staging) → deploy API + front end → smoke tests → Grafana deploy annotation + Sentry release |
| `release.yml` | Tag `v*` | Build once → `tofu apply` production → backup production databases → migrate-all (expand-only migrations) → deploy using **gradual rollout** (Workers versions) → smoke tests → automatic rollback on failure → release notes |
| `nightly.yml` | Schedule | Encrypted `pg_dump` of every database → R2. Full E2E against staging. `npm audit` / OSV scan. Free-tier usage report. |
| `drill.yml` | Manual / monthly | **Restore drill:** latest backup → scratch Neon branch → verify row counts. **Rebuild drill:** destroy and recreate staging from nothing. |
| `bootstrap-check.yml` | Manual | Read-only calls to each provider API with the stored tokens |

**Required before merge:**

- Checks: `ci`, `preview` (E2E) and, for infrastructure PRs, `infra-plan`.
- Free private repos can't *enforce* this, so the PR template has a checklist and the Reviewer refuses to approve while any check is red.
- The Owner merges every PR (D18).

**Acceptance criteria:**

- A PR with a failing unit test, lint error, type error, E2E failure or stale OpenAPI client is visibly red.
- Preview URLs are commented on the PR.
- Closing a PR deletes its preview database branch.
- All workflows use pinned action versions, least-privilege `permissions:`, concurrency groups, and dependency caching.

### Phase 3: Infrastructure as code (agents write it; CI applies it)

| # | Task | Acceptance criteria |
| --- | --- | --- |
| 3.1 | OpenTofu backend on R2 (state encryption on; locking approach confirmed or gated) | `tofu init` works in CI only. State is encrypted. |
| 3.2 | Module `cloudflare-site` (zone records, static assets, `/api/*` route to the API Worker on the same host, WAF managed rules, Turnstile widget) | Staging hostnames serve the app over HTTPS, and `/api` reaches the Worker |
| 3.3 | Module `cloudflare-api` (Worker, secrets bindings, cron triggers, R2 bindings) | Worker deploys from CI. Secrets come from GitHub secrets, never from state outputs. |
| 3.4 | Module `neon-project` (control-plane project, demo school projects for staging, roles, pooled endpoints) | Staging databases created from nothing. Connection strings go to Worker secrets. |
| 3.5 | Module `grafana-stack` (folders, dashboards as JSON, alert rules, contact point = Owner email, synthetic checks) | Dashboards and alerts exist after apply (Phase 5 fills them) |
| 3.6 | Module `sentry-project` (api + staff-web projects, alert rules) | Projects exist with DSNs passed to apps |
| 3.7 | Module `github-repo` (repo settings, labels, Actions variables): optional, decide in an ADR | — |
| 3.8 | Email DNS (SPF, DKIM, DMARC for Resend) | Resend domain shows as verified |
| 3.9 | Runbook and scripts: `tools/env-up staging` and `tools/env-down staging` (destroy → recreate → seed) | **Staging can be destroyed and recreated from nothing by one workflow run.** A demo school is seeded. Documented time taken. |

### Phase 4: Walking skeleton application (agents)

**Answer G2 first** (G4 and G6 were decided as D17 and D19).

| # | Task | Acceptance criteria |
| --- | --- | --- |
| 4.1 | Control-plane schema: `schools`, `school_domains`, `placements`, `entitlements`, `branding`, `platform_admins`, `audit_log` | Migrations apply from empty. Integration tests cover each table's constraints. |
| 4.2 | School schema (first slice): `staff`, `roles`, `role_permissions`, `staff_roles`, `classes`, `students`, `class_members`, `audit_log`. **All with `school_id`.** | Same, plus a test that every table has `school_id` and RLS enabled (like today's `schema.spec.ts`) |
| 4.3 | `tools/migrate-all`: applies pending migrations to the control plane, then every school database (batched, stop on failure, records version) | Integration test with 3 school databases at different versions. Idempotent. |
| 4.4 | Tenant middleware: Host → school (cached, short TTL) → school DB connection via **Neon serverless driver** (or Hyperdrive, chosen in an ADR) | Unknown host gives 404. Suspended school gives a branded "unavailable" response. Tests use two schools to prove isolation. |
| 4.5 | Auth with Better Auth: invite-only staff accounts, email + password, email verification, password reset, TOTP MFA (required for admin roles), session in **httpOnly, Secure, SameSite=Lax cookie**, CSRF protection, rate limits on auth routes, Turnstile on login after failures | E2E: invite → accept → set password → MFA → sign in → sign out. Expired or used invite rejected. Brute-force limit works. |
| 4.6 | RBAC + entitlements middleware: `requirePermission('students.read')`, `requireModule('core')` | Unit tests for the permission matrix. API test: a disabled module returns 403 with a clear error. |
| 4.7 | API endpoints: `GET /api/v1/health`, `GET /api/v1/tenant` (branding + modules), `GET /api/v1/me`, students CRUD (paginated, keyset), classes list. Every write audited. | OpenAPI doc generated. Typed client used by the front end. Errors follow one shape with a **reference ID**. |
| 4.8 | staff-web: sign-in, MFA, tenant theming (logo/colours from `/tenant`), dashboard placeholder, students list/detail/create/edit, sign-out, 404/error pages showing the reference ID | Component tests. E2E covers the main flow. Accessibility checks (axe) pass. Works on a 360 px-wide screen. |
| 4.9 | `tools/provision-school` (D17, run manually by the Owner as a CI workflow): create Neon project → migrate → add control-plane rows → add hostname → send first admin invite | Workflow run creates a working new school on staging in one go |
| 4.10 | Platform-admin minimal API (list schools, suspend/unsuspend, toggle module) guarded by `platform_admins` + MFA | Tests prove a school admin can't call it |

### Phase 5: Monitoring and alerting (agents)

| # | Task | Acceptance criteria |
| --- | --- | --- |
| 5.1 | `packages/observability`: structured JSON logger (level, trace ID, school ID, route, status, duration; **no personal data**), redaction tests | A test fails if an email or name pattern reaches a log line |
| 5.2 | OpenTelemetry traces + metrics from the API Worker to Grafana (OTLP). Method decided in an ADR (Cloudflare's native OTLP export or an OTel library for Workers). | Traces visible per request with the database span. Metrics: requests, errors, latency p50/p95/p99, by route and school. |
| 5.3 | Sentry in the API and staff-web. Source maps uploaded in CI. Release + environment tags. User context limited to staff ID. | A forced test error appears in Sentry with a readable stack trace and the release version |
| 5.4 | Front-end performance metrics (Web Vitals) → Grafana (Faro or OTel web, chosen in an ADR) | LCP/INP/CLS dashboard per environment |
| 5.5 | Database metrics cron Worker: connections, size per school database (vs the 1 GB free limit), slow queries (`pg_stat_statements`), migration version → Grafana | Dashboard shows every school database |
| 5.6 | Free-tier usage collector: Workers requests per day, Neon CU-hours and storage, Resend sends, Sentry events, Grafana usage | **Alerts at 70% and 90% of each free limit** |
| 5.7 | Synthetic checks every 5 min: staging + production `/api/v1/health`, sign-in page, one tenant page | Uptime dashboard. Alert after 2 consecutive failures. |
| 5.8 | Dashboards as code: **Platform overview** (uptime, error rate, latency, deploys), **Per school**, **Database**, **Logs: errors and warnings across all services**, **Free-tier usage** | All five exist after `tofu apply` on a fresh stack |
| 5.9 | Alert rules: error rate > 2% for 5 min, p95 > 1.5 s for 10 min, synthetic failure, backup job failure, migration failure, free-tier threshold. Contact: Owner email. | Each alert tested by a drill (forced failure) and documented in `docs/runbooks/alerts.md` |

### Phase 6: Testing completeness (agents)

| Level | Tooling | Scope | Runs in |
| --- | --- | --- | --- |
| Unit | Vitest | `domain`, `auth` RBAC, utilities | `ci.yml` |
| Component | Vitest + Testing Library | `ui`, `staff-web` components | `ci.yml` |
| API / Worker | Vitest with the Workers runtime pool (`@cloudflare/vitest-pool-workers`) | Routes, middleware, tenant isolation, auth | `ci.yml` |
| Database integration | Vitest against the Postgres service container | Constraints, migrations, `migrate-all`, queries | `ci.yml` |
| End-to-end | Playwright against the preview deployment | Sign-in, MFA, students flow, tenant theming, a11y (axe) | `preview.yml`, nightly on staging |
| Smoke | Playwright or HTTP checks | Health, sign-in page, `/tenant` | After each staging and production deploy |

**Acceptance criteria:**

- Test data comes from factories, never shared mutable fixtures.
- Flaky-test policy: quarantine needs an Owner-approved gate and an issue. Never silently skipped.
- Coverage thresholds are enforced in CI.

### Phase 7: Release and operations (agents + Owner)

| # | Task | Acceptance criteria |
| --- | --- | --- |
| 7.1 | Versioning from Conventional Commits (e.g. release-please, chosen in an ADR); changelog | Tagging creates release notes |
| 7.2 | Production release pipeline (from Phase 2) with gradual rollout + automatic rollback + manual rollback runbook | A deliberately broken release rolls back automatically on staging |
| 7.3 | Migration policy: **expand → deploy → contract** across releases; `migrate-all` takes a backup first | Documented, and enforced by a check that flags destructive SQL (`DROP`, `ALTER … TYPE`) without an approved label |
| 7.4 | Backups: nightly encrypted dumps → R2 (retention 35 days); monthly restore drill | Drill report in `docs/runbooks/` with timings |
| 7.5 | Rebuild drill: destroy and recreate **staging** from nothing, plus restore | Completed and timed. Production rebuild documented (not run). |
| 7.6 | Security baseline: security headers + CSP, dependency scanning, secret scanning, OWASP ASVS L1 self-check for auth, data processing notes per vendor (region, DPA link) | Checklist complete. Vendor table in `docs/compliance/vendors.md`. |
| 7.7 | First production release `v0.1.0` with one demo school in production | **Exit criteria met** (§6) |

---

## 6. Exit criteria for this plan

- [ ] **Merging to `main` deploys to staging automatically; a `v*` tag deploys to production.** Nothing is deployed by hand.
- [ ] Every PR gets: lint, typecheck, unit, component, API, DB integration tests, a **preview deployment with its own database branch**, and E2E against it.
- [ ] **Staging can be destroyed and recreated from nothing by CI**, and a school can be provisioned by a workflow.
- [ ] Two schools on staging prove tenant isolation: different hostnames, branding and data.
- [ ] Staff can sign in with built-in auth (MFA for admins) and manage students.
- [ ] Grafana shows the five dashboards with live data. Sentry receives errors from the API and the front end. Synthetic checks and alerts work, including free-tier threshold alerts.
- [ ] Nightly backups run, and a restore drill has passed.
- [ ] Running cost is **£0**, shown by the free-tier usage dashboard.
- [ ] ADRs exist for every decision, and runbooks exist for deploy, rollback, restore, rebuild and incident.

## 7. After this plan (not in scope)

Each of these becomes its own plan:

- Microsoft and Google sign-in, and SAML.
- Secondary-school model: forms, houses, timetable, AM/PM + lesson attendance.
- Supplementary model with configurable sessions; fees; registration forms.
- Parents portal.
- Trust portal and reporting store.
- MIS sync.
- **HSHB migration**: feature checklist, import script, cutover.
- Paid-tier upgrades when the triggers in review §12.12 fire.
