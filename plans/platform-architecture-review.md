# Platform Architecture Review: Scaling the Portal to a Multi-School Platform

_Prepared 9 December 2026. Based on the code in this repository at commit `1918699`, and on the requirements and answers given during the review._

## 1. Summary

| Question | Short answer |
| --- | --- |
| Can the current platform scale to this level? | **Load: yes. Architecture: no.** Postgres handles one 2,500-pupil school easily. The blockers are elsewhere: the app has no concept of a school (tenant), the data model fits a weekend supplementary school rather than a secondary school, the free tiers give no failover or point-in-time recovery, and server code runs in the US. |
| Should we move to microservices instead of direct DB access from the web app? | **No to full microservices, yes to an API layer.** One developer cannot run a microservice estate. Build a **modular monolith API**, with licensed modules as internal boundaries, plus a background worker. The staff, parents and trust portals all call that API, and none of them connect to the database directly. |
| Can the database cope with the users, size and query frequency? | **Yes, after targeted fixes.** Expect about 30k attendance marks per school per day and a few requests per second per school at peak. Several current queries will degrade as data grows: unbounded lists, `%term%` searches, OFFSET paging, a missing index on attendance date, and an unpartitioned audit log. See §4. |

**Recommended direction (indicative only; validate before committing):**

- **Hosting:** UK-hosted managed services. Azure (UK South primary, UK West DR) if DR must stay in the UK; otherwise AWS London is equally sound (§9.5).
- **Database cost:** about £7–16 per secondary school per month, depending on resilience. Platform costs are about £200–280 per month in total (§9).
- **API:** a TypeScript/Fastify REST API (OpenAPI) in containers, built from today's `src/db` code (§5.3).
- **Tenancy:** one database per school, packed onto shared high-availability Postgres servers ("cells").
- **Shared services:** a small control-plane database for tenants, licences, branding and identity configuration.
- **Identity:** an identity broker for Microsoft, Google, SAML and parent sign-in.
- **Trust portal:** a separate reporting store.
- **Rollout:** the move happens in phases and keeps today's Next.js, Drizzle and test investment.

---

## 2. Requirements as understood

| Area | Requirement (from review answers) |
| --- | --- |
| Schools | 10–100 schools. Each has up to 200 teachers, 50 admins and 2,500 students. |
| Usage | Teachers stay signed in all day (lesson registers, lessons, events). Admins run reports and contact parents. |
| Secondary model | Form classes, houses, subjects, multi-week timetables. **Statutory AM/PM registers with DfE codes plus lesson-by-lesson registers.** |
| MIS | **Both modes, chosen per school.** Some schools sync from their MIS (SIMS, Arbor, Bromcom, iSAMS). Others use the portal as their system of record. |
| Identity | Microsoft 365 / Entra, Google Workspace, other school IdPs, and optional SSO/Kerberos per school. Parents use **email + password + social sign-in**. |
| Branding | Partial white-label. The school's logo and colours sit inside a platform brand. |
| Trusts (MATs) | Trust portal across that trust's schools for about 30 users. **Read-only cross-school reports plus trust-wide configuration** (branding, licences, policies). |
| Parents portal | Built later, on the same data, deployed and accessed separately. |
| Licensing | Modules are switched on or off per school and must be enforced server-side. |
| Isolation | "Database per school" is a **means to isolation, not a hard requirement**. |
| Resilience | **RTO under 1 hour and RPO under 5 minutes.** Survives loss of a data centre or a database outage. Runs 24/7. |
| Compliance | UK school data rules, DfE standards, and the certifications schools expect from suppliers. |
| Team | **One developer plus AI tools**, so operations must be mostly managed services. |
| Cost | Cost-sensitive. Small schools should stay very cheap, and cost should grow roughly in line with the number of schools. |

---

## 3. Current architecture: what is there

| Layer | Today | Notes |
| --- | --- | --- |
| Web + server | Next.js 16 on Netlify via `@netlify/plugin-nextjs`. Server components and server actions run as Node Lambdas. | `plans/update-edge-functions.md` records that these Lambdas run in **us-east-1**. There are no Edge functions in use. |
| Database | Supabase Postgres, used only as a host. No Supabase Auth, Data API, Storage or Realtime. | Accessed through Drizzle over postgres.js via the Supavisor **transaction pooler** (`src/db/client.ts`: `prepare:false`, `max:10` per function instance). |
| Business logic | TypeScript in `src/db/*.ts`, with one function per query or transaction. | PL/pgSQL functions were removed (`20261005221740_drop_plpgsql.sql`). This is a **clean, extractable domain layer** and a real asset. |
| Authorisation | `requireRole` / `requireRouteAccess` (`src/auth/require.ts`), `runAction` (`src/lib/action.ts`), and a route map (`src/lib/routes.ts`). | The app connects as `postgres` and bypasses RLS. RLS is on with no policies, which only blocks Supabase's public Data API. |
| Identity | Auth.js v5 with **one** Entra tenant from env vars (`src/auth/config.ts`). Uses a JWT session that rechecks the staff record every 5 minutes. | Four fixed roles in `staff.role`: admin, headteacher, teacher, secretary. |
| Tenancy | **None.** No `school_id` or tenant column on any table, and one deployment per database. | |
| Domain model | One teacher per class (`classes.teacherId`) and one register per class per date. Attendance status is `present/absent/late` only. Reports assume **Wednesday/Saturday sessions** (`src/db/attendance-report.ts:113-114`). Timetable slots were dropped (`20260920120000_drop_timetable_slots.sql`). | The model fits a supplementary school, not a secondary one. |
| Audit | `audit_log` row per action, in the same database (`src/lib/action.ts:252`). | Unpartitioned. |
| Resilience | Depends on the Supabase and Netlify plan in use. The free tiers have no point-in-time recovery (PITR), no standby database, and pause when idle. | Does not meet a 1-hour RTO or 5-minute RPO. |

**Strengths to keep:**

- Strict layering: pages → `src/db` → Postgres.
- Zod validation everywhere.
- Integration tests against real Postgres.
- Migrations generated from `schema.ts`.
- A single action wrapper, which is the right place to add licence checks.
- Audit logging.

---

## 4. Database capacity and query review

### 4.1 Expected load for one school (secondary, 2,500 pupils)

| Measure | Estimate | Basis |
| --- | --- | --- |
| Lesson registers per day | ~1,000 | 200 teachers × ~5 taught periods |
| Lesson attendance marks per day | ~25,000 | ~25 pupils per lesson |
| Statutory marks per day | 5,000 | 2,500 pupils × AM + PM |
| Attendance rows per year | **~5.7 million** | ~30k/day × 190 school days |
| Rows across 100 schools per year | ~570 million | Spread across per-school databases |
| Peak requests | ~5–10 req/s per school | Concentrated in the first ~10 minutes of each period |
| **Fleet peak** | **~500–1,000 req/s** | UK schools change period at almost the same times, so peaks coincide across all schools |
| Session rechecks | ~1 query/s per school | 250 staff, one recheck every 5 minutes |

A 4-vCPU Postgres server serves thousands of indexed point queries per second, so **raw capacity is not the problem.** The design point is the synchronised period-change spike across all schools. The two things that break under it are connection handling and unindexed or unbounded queries.

### 4.2 Findings in the current queries

| # | Where | Issue | At 2,500 pupils and ~6M rows/year | Fix |
| --- | --- | --- | --- | --- |
| Q1 | `src/db/dashboard.ts` (`getDashboardStats`) filters `attendance.date = today`. `attendance_registers` is queried by date too. | `attendance` has indexes only on `(class_id, date)` and `(student_id)`. `attendance_registers` has only `(class_id, date)`. **Neither has an index that leads on `date`**, so these filters scan the table. | The dashboard is the landing page for 250 staff. It slows down every week as rows accumulate. | Add indexes on `(date, status)` and `attendance_registers(date)`. Partition attendance by academic year. |
| Q2 | `getStudentsForList`, `getStudentSummaries` (`src/db/students.ts:197,207`; the latter is used by `src/app/incidents/new/page.tsx`), `getAllGuardians` and `getGuardiansWithChildCounts` (`src/db/guardians.ts:83,96`), `getClassEmailRosters` (`src/db/classes.ts:177`), `getStudentsForLinking` | Unbounded lists, some with nested relations. | 2,500 students × classes rendered server-side on each page load, giving large payloads and slow time to first byte. | Keyset-paginated, server-filtered lists. Type-ahead search in place of full dropdowns. |
| Q3 | `searchStudents` (`src/db/students.ts:223`) and guardian matching | `ILIKE '%term%'`, which a B-tree index cannot serve. | Sequential scan on every keystroke. | Enable `pg_trgm` with GIN trigram indexes, or full-text search. |
| Q4 | `src/db/progress-feed.ts:291,539` | `LIMIT/OFFSET` paging. | Cost grows with the page number, and results drift as rows are inserted. | Keyset (cursor) paging on `(created_at, id)`. |
| Q5 | `audit_log` | Every action writes a row. No partitioning, retention or index strategy. | Likely the largest table, competing for I/O and backup size. | Partition monthly, set retention by data class, and consider shipping to log storage. |
| Q6 | `src/db/attendance-report.ts` (938 lines) | Builds the calendar in SQL around **Wed/Sat sessions** and one register per class per day. | Does not fit AM/PM plus periods. Cost grows with pupils × days × classes. | Rewrite against a session and period model, backed by **pre-aggregated daily facts** (one summary row per pupil per day). |
| Q7 | `src/db/client.ts` | Serverless functions plus a transaction pooler, with `max:10` per instance and no prepared statements. | Many cold Lambdas at period change cause a connection storm. Every query pays a re-plan. | Use long-lived API containers with a local pool and PgBouncer per database server. Prepared statements become possible again. |
| Q8 | Netlify Lambdas in us-east-1, database in the EU/UK | Each query makes a transatlantic round trip, and **pupil data is processed in the US**. | Pages with several sequential queries add up to hundreds of milliseconds. Also a compliance problem (§7). | Run all server code in the UK. |
| Q9 | App connects as `postgres` | A bug in any page exposes everything, and the future parents portal would share that blast radius. | — | Use one least-privilege role per service. Parents never get a database path except through the API. |

### 4.3 Verdict on the database

Postgres is the right engine and needs no change. **Once Q1–Q8 are fixed and attendance is partitioned, one 2-vCPU database per school is comfortably enough.** A 4–8 vCPU server can host 20–30 school databases.

---

## 5. Target architecture

### 5.1 Tenancy model

| Option | Isolation | Restore or export one school | Trust reporting | Ops for one developer | Cost at 100 schools |
| --- | --- | --- | --- | --- | --- |
| A. Shared tables with `school_id` + RLS | Logical only. A bug can leak across schools. | Hard | Easy | Easiest | Lowest |
| B. Schema per school, one database | Medium | Medium | Medium | Medium | Low |
| **C. Database per school, many per HA server ("cells")** | **Strong: separate DB, role and credentials** | **Easy (`pg_dump` / drop one DB)** | Via reporting store | Medium (migrations fan out) | **Low–medium** |
| D. Dedicated server per school | Strongest | Easy | Via reporting store | Hard | High (HA + DR × 100) |

**Recommendation: Option C.**

- **Cells:** each cell is one zone-redundant HA Postgres server with a cross-region replica, hosting about 20–30 school databases.
- **Small schools** (like HSHB) go on a cheaper non-HA "starter" cell.
- **Premium option:** a school or trust can pay for a dedicated cell (Option D).
- **Add `school_id` to every table anyway.** It costs almost nothing. It makes trust reporting, moving a school between cells, and a later move to Option A straightforward. It also makes every row self-describing in exports.

### 5.2 Components

```
                 Cloudflare / Azure Front Door  (WAF, CDN, custom domains, TLS)
                        │
   ┌────────────────────┼─────────────────────┬────────────────────┐
   Staff portal      Parents portal        Trust portal        Platform admin
   (Next.js)         (Next.js, later)      (Next.js)           (Next.js)
   └────────────────────┴──────────┬──────────┴────────────────────┘
                                   │  HTTPS, OIDC tokens
                         Core API (modular monolith)
          modules: people · timetable · attendance · progress · incidents ·
                   finance · HR · comms · reports      ← licence check per module
                   │                       │
         Control-plane DB            Job queue → Worker (MIS sync, email/SMS/push,
   (tenants, cells, licences,                  report builds, exports, DfE returns)
    branding, IdP config, users)          │
                   │                       │
        ┌──────────┴────────┐       Reporting store (per trust)
     Cell 1 (HA)   Cell 2 (HA) …    fed by CDC / scheduled extracts
     school DBs    school DBs
        │ async replica in UK West (DR)
                                   Identity broker
            (Entra multi-tenant, Google Workspace, SAML/AD FS, RM Unify/LGfL USO,
             parent email+password, Google/Apple/Microsoft personal, MFA)
```

| Component | Responsibility | Notes |
| --- | --- | --- |
| **Core API** | All reads and writes, and all authorisation. Resolves tenant → cell → database. Enforces the module licence. | Grows out of today's `src/db/*` + `src/lib/action.ts`. One deployable with internal module boundaries, not separate services. |
| **Web front ends** | UI only. Call the API. | Today's `src/app` becomes the staff portal. Parents and trust portals deploy separately with their own domains and sessions. |
| **Worker** | MIS sync, notifications, bulk email, heavy reports, DfE/CTF files, archival. | Moves slow work out of request paths. Uses a Postgres-backed queue (e.g. pg-boss) to avoid running another service. |
| **Control plane** | Schools, trusts, cell mapping, licences, branding tokens, IdP connections, feature flags. | Small, HA, and backed up like a school database. |
| **Reporting store** | Trust dashboards and cross-school reporting. | Built from **pre-aggregated facts** (daily attendance per pupil, behaviour counts) copied from each school database every 5–15 minutes. Trust users **never** query school databases live. |
| **Identity broker** | Federation per school, parent accounts, MFA, session policy. | See §6. |

### 5.3 Microservices and the API layer

**Microservices: not now.**

- With one developer, each extra service adds deployment, versioning, tracing, retries and on-call load.
- The load doesn't need it either, since the database is not the bottleneck (§4).
- Split a piece out later only when there is a clear reason. MIS sync is the likeliest candidate, because it has different failure modes and vendor rate limits.
- **"Edge functions" are not the issue.** Server actions can't run on the Edge runtime anyway (`plans/update-edge-functions.md`). What matters is running server code **in the UK, next to the database, in long-lived processes**.

#### What the API layer is

A single backend service is the **only** component that holds database credentials. Every front end calls it over HTTPS: the staff portal, the parents portal, the trust portal and the platform admin. Inside, it is one codebase split into modules (people, timetable, attendance, progress, incidents, finance, HR, comms, reports). Each module is one licensable product. This is a **modular monolith**: separate in code, one deployable at runtime.

Today, by contrast, each Next.js page and server action talks to Postgres directly, through `src/db/*`. That logic is not thrown away. It becomes the inside of the API.

| Decision | Recommendation | Why |
| --- | --- | --- |
| **Language** | **TypeScript on Node.js 24**, the same as today | Reuses `src/db/*`, the Drizzle schema, the Zod schemas in `src/lib/schemas.ts` and the integration tests. One language for the whole platform suits a solo developer and works well with AI coding tools. No performance reason to change: the work is I/O-bound database access. |
| **Framework** | **Fastify** with `fastify-type-provider-zod` and `@fastify/swagger` | Mature, fast, long-running Node server. Zod schemas double as request validation **and** the OpenAPI spec. Hono is a fine alternative if a lighter router is preferred. |
| **API style** | **REST + JSON over HTTPS, documented with OpenAPI 3.1, versioned (`/v1/...`)** | Any client can use it: Next.js front ends, a future mobile app, MIS vendors, a trust's BI tool. Caches and rate-limits per route, and is easy to secure resource by resource. |
| Not GraphQL | | Field-level authorisation is harder to get right with parents in the mix, query cost is harder to cap, and it adds tooling for no gain at this scale. |
| Not tRPC | | Excellent inside one TypeScript app, but it ties every client to TypeScript and offers no public contract for third parties. A **typed client generated from the OpenAPI spec** (e.g. `openapi-typescript`) gives the front ends the same type safety. |
| **Auth to the API** | OAuth 2 / OIDC **bearer access tokens** (short-lived JWTs) issued by the identity broker (§6) | The API checks signature, audience and expiry, then reads `school_id`, user id and role claims. Front ends keep Auth.js as the OIDC client and pass the token server-to-server. |
| **Long-running and bulk work** | Return `202 Accepted` with a job id. The **worker** (same codebase, different entry point) runs it from a Postgres-backed queue (`pg-boss`). | MIS sync, bulk email/SMS/push, big reports, CTF/census files and exports never block a request. |
| **Integrations out** | **Webhooks** fed by a transactional outbox table | Lets MIS vendors, trusts or the parents app react to events (register taken, incident logged) without polling. |

**What happens on each request:**

1. **Authenticate:** verify the access token.
2. **Resolve the tenant:** read `school_id` from the token and check it matches the hostname.
3. **Pick the database:** look up the school's cell and database in the control plane (cached in memory), then borrow a pooled connection for that school's database.
4. **Check the licence:** `requireModule('attendance')` against that school's entitlements.
5. **Check permission and scope:** e.g. a teacher can only mark registers for their own teaching groups, and a parent can only read their own linked children.
6. **Validate input:** Zod.
7. **Run the domain function:** today's `src/db/*` style, in a transaction where needed.
8. **Audit:** write the audit entry.
9. **Respond:** JSON, with standard error shapes (`DbError` messages stay user-safe).

**Hosting the API:**

- **Container image (Docker)** on a managed container platform in the UK. On Azure that's Container Apps; on AWS, ECS Fargate; on GCP, Cloud Run.
- **At least 2 replicas across availability zones**, autoscaling on concurrent requests for the 08:45 and period-change spikes.
- **A warm standby in the DR region.**
- **Long-lived processes, not serverless functions.** Each replica keeps a small connection pool per school database, going through the database's built-in PgBouncer. This removes the connection storms and missing prepared statements of today's Lambda + Supavisor setup (Q7).
- **Next.js front ends** run as containers in the same private network. Server components call the API privately, so pages stay fast. The browser never gets near the database.

**Code layout** (monorepo, one repository):

```
packages/domain     ← today's src/db + src/lib rules, schema, migrations
packages/api-client ← generated from the OpenAPI spec
apps/api            ← Fastify; routes are thin wrappers over packages/domain
apps/worker         ← pg-boss jobs; reuses packages/domain
apps/staff-web      ← today's src/app, now calling the API
apps/parent-web     ← later
apps/trust-web      ← later
```

**Migration path** (no big-bang rewrite):

1. Move `src/db` and its rules into `packages/domain`. No behaviour change.
2. Stand up `apps/api` with endpoints mirroring today's server actions, one module at a time.
3. Switch each server action to call the API, then remove direct `db` imports from the web app.
4. Revoke the web app's database credentials.

### 5.4 Licensing and modules

- **Control plane:** holds an `entitlements` table per school (module, tier, valid-from/to, seat limits).
- **API enforcement:** each API module checks `requireModule('finance')` before running. This is a natural extension of `runAction` and `requireRouteAccess`.
- **UI:** reads the same entitlements to hide navigation (`src/lib/routes.ts`).
- **Deactivation:** turning a module off **keeps its data** under a retention policy rather than deleting it, so it can be reactivated or exported.

### 5.5 White-label

- **Branding:** stored per school (and per trust as default) in the control plane: logo, primary and accent colours as CSS variables, display name, email sender name.
- **Platform brand:** stays in the shell (product name, footer, login chrome, support links).
- **Domains:** `schoolname.<platform-domain>` by default, plus an optional custom domain with managed certificates (Cloudflare for SaaS or Front Door).
- **Accessibility:** contrast is checked when a school picks colours, to stay within WCAG 2.2 AA.

### 5.6 Secondary-school domain model (new tables)

These are needed whichever hosting option is chosen, and they are the biggest piece of work:

- **Groups:** `form_groups`, `houses`, `year_groups`, `subjects`, `teaching_groups` (many teachers per group, many groups per pupil).
- **Timetable:** `timetable_cycles` (1- or 2-week), `periods`, `timetable_lessons` (group × period × room × staff), and cover/substitution.
- **Attendance:**
  - `attendance_sessions`: statutory AM/PM using the **DfE codes** from the 2024 Pupil Registration Regulations.
  - `lesson_attendance`: per period.
  - Rules to reconcile the two. A mark is never overwritten silently; every change keeps an audit trail.
- **Identifiers and contacts:** UPN/ULN, contact priority, parental responsibility flags, SEN/medical/safeguarding flags with stricter access control.
- **Permissions:** per-school RBAC replaces the four fixed roles. Permission sets get scopes such as form tutor, head of year, head of department, SENCO, DSL, attendance officer and trust admin.

---

## 6. Identity and authentication

| Need | Approach |
| --- | --- |
| Microsoft 365 schools | Multi-tenant Entra app registration. Each school's tenant ID is stored in the control plane. Replaces today's single `AZURE_AD_TENANT_ID`. |
| Google Workspace schools | Google OIDC, restricted to the school's hosted domain. |
| Kerberos / on-prem AD "SSO" | Kerberos is not exposed to web apps directly. Schools get it through **AD FS (SAML/WS-Fed)** or **Entra Seamless SSO**, and the platform accepts SAML/OIDC from either. Offer it as a per-school toggle. |
| UK school IdPs | SAML/OIDC connections, e.g. RM Unify, LGfL USO, Wonde SSO, configured per school. |
| Parents | Email + password with verification, plus Google/Apple/Microsoft personal sign-in. Accounts are linked to pupils by a school-issued invite code. |
| MFA | Required for admin and sensitive roles (DfE cyber security standard expects MFA). Optional for teachers when the school IdP already enforces it. |
| All-day sessions | Short-lived access tokens with refresh tokens. Sliding idle timeout configured per school. **Server-side session revocation** for leavers (today's 5-minute recheck is a good starting point). |

**Broker options.** Pricing changes often, so verify each against current price lists.

| Option | Fit | Watch-outs |
| --- | --- | --- |
| **Microsoft Entra External ID** | Low cost per monthly active user, with a free allowance. Federates OIDC/SAML, Google and social providers. Familiar to schools. | Check data location and current SAML federation limits. |
| Auth0 / Okta CIC, WorkOS | Excellent B2B SSO tooling. | Per-connection enterprise pricing gets expensive at 100 schools. |
| Keycloak / Zitadel (self-hosted) | No licence cost, full control. | One more critical system to run and patch. Hard to justify for a solo developer. |

**Recommendation:** shortlist **Entra External ID** first and **Zitadel Cloud** second. Prove each with one Microsoft school, one Google school and one SAML IdP before choosing. Keep Auth.js in the front ends as the OIDC client.

---

## 7. UK school data: regulations and certifications

DfE does publish relevant standards, but no single DfE "certification" exists. In procurement, schools (as data controllers) need evidence against the items below.

| Area | What applies | What the platform needs |
| --- | --- | --- |
| UK GDPR / Data Protection Act 2018 | The school is the **controller** and the platform is a **processor**. Pupil data includes special category data (health, SEN, ethnicity). | Article 28 data processing agreement, sub-processor list, records of processing, breach process ("without undue delay"), DPIA pack for school DPOs, retention schedule, subject access request and erasure tooling. |
| Data location | The law does not require UK-only hosting, but transfers abroad need safeguards, and **schools strongly expect UK hosting**. | **Move server code out of us-east-1** (today pupil data is processed in the US). Host in UK regions and list them in the data processing agreement. |
| DfE *Meeting digital and technology standards*: cloud solutions | Schools must get assurance from suppliers that data is handled lawfully, run DPIAs, and use identity and access management. | Assurance pack (security, hosting, backups, DR) and SSO/IAM. |
| DfE cyber security standard | MFA, patching and vulnerability fixes, backups and recovery, supplier assurance. | MFA, a documented patching SLA, tested restores, penetration test reports. |
| DfE MIS core principles (updated July 2026) | Apply when the portal is a school's **system of record** (MIS mode). | Data portability, interoperability, statutory returns. |
| School Attendance (Pupil Registration) (England) Regulations 2024 and *Working together to improve school attendance* | Electronic register, statutory national codes, AM/PM sessions, register retention, daily attendance data sharing with DfE. | For MIS-mode schools: code set, audit of every change, long retention, and DfE daily attendance feed plus School Census / CTF support. **This is substantial scope; plan it as its own programme.** |
| Children's Code (ICO Age Appropriate Design Code) | Applies to services likely to be used by children (any student or parent-facing features). | Privacy by default, minimal data collection, no nudging. |
| KCSIE (safeguarding) | Safeguarding records. | Restricted access (DSL), audit, retention. |
| Certifications schools ask for | **Cyber Essentials Plus** (commonly expected), **ISO 27001** (strong differentiator for trusts), NCSC Cloud Security Principles self-assessment, annual **CREST penetration test**, WCAG 2.2 AA accessibility statement. | Budget roughly £2–5k for Cyber Essentials Plus and £10–25k+ for ISO 27001 in year one (indicative). |

---

## 8. Resilience: meeting RTO under 1 hour and RPO under 5 minutes

| Failure | Design | RTO / RPO achieved |
| --- | --- | --- |
| Single app instance | ≥2 container replicas across zones behind the load balancer. | Seconds / 0 |
| **Data-centre (availability zone) loss** | **Zone-redundant HA Postgres** (synchronous standby in another zone, automatic failover). App replicas run across zones. | ~1–2 min / 0 |
| Database corruption or bad deploy | Point-in-time restore (continuous WAL, 7–35 days). Per-school logical exports nightly. | <1 h / minutes (for one school DB) |
| **Whole region loss** (UK South) | **Asynchronous cross-region read replica** in UK West per cell, promoted by a runbook. A warm app stack in UK West, plus DNS/Front Door failover. | <1 h / seconds–minutes |
| Identity broker outage | Choose a broker with multi-region SLA. Existing sessions keep working (refresh tolerant). | Provider-dependent |
| MIS or vendor outage | Sync jobs queued and retried. The portal keeps working on its last synced data. | No user downtime |

Notes:

- **Zero-downtime deploys:** expand/contract migrations (add → backfill → switch → remove) run per school database by a migration runner. Use rolling container deploys.
- **Fan-out migrations** across 100 databases need a runner that tracks a migration version per database, runs in batches and halts on failure.
- **Run a DR drill every term:** restore one school database and promote one replica in a test cell.
- **Offline fallback:** the existing PWA work (`plans/offline-read-only-mode.md`) gives teachers read-only registers during an outage. Consider queued offline register submission later.
- **Geo-backups alone do not meet RPO under 5 minutes.** Azure's geo-restore RPO is up to about 1 hour, so the cross-region replica is required.

---

## 9. Hosting options and cost breakdown

### 9.0 Assumptions behind every figure

| Assumption | Value |
| --- | --- |
| Exchange rate | **$1 = £0.79.** Most providers price in USD. Figures exclude VAT. |
| Cell size | **25 secondary schools** per database server, each school its own database. Small schools (HSHB-sized) go in a separate "starter" cell, ~40 per server. |
| Server size | **2 vCPU / 8 GB RAM** per 25-school cell. Peak ~125–250 req/s per cell (§4.1). Only valid once the §4.2 query fixes are done. Load-test it; moving up one size is a minutes-long change. |
| Storage | ~3 GB per secondary school per year, so **128 GB per cell** covers year one with headroom. |
| Billing basis | On-demand monthly, and **1-year reserved** where the provider offers it. Reserved suits a permanent production database and saves ~35–40%. |
| Status of prices | **Verified** = taken from provider docs or a dated price tracker found during this review. **Unverified** = from general knowledge, because the live pricing APIs are blocked from this environment. Check the unverified figures in the provider's calculator before deciding. |

**Why these are lower than the first draft:** the first draft assumed 4 vCPU and 0.5–1 TB of storage per 25 schools, at list price. That was oversized for the load worked out in §4.1. The database cost now comes out at **about £7–16 per secondary school per month**, depending on how much resilience is bought.

### 9.1 Separate databases inside one Supabase project

**This is possible.** A Supabase project is a normal Postgres cluster, and `CREATE DATABASE` works in it. The caveats:

| Point | Impact |
| --- | --- |
| Extra databases **don't appear in the Supabase dashboard**, and Supabase's integrated services target only the default `postgres` database. | Low. The portal doesn't use Supabase Auth, the Data API or Storage. Use a SQL client for admin. |
| Whether the **Supavisor pooler** routes to non-default databases is not documented. | **Test before relying on it.** The fallback is direct connections from long-lived API containers. |
| The Supabase CLI (`supabase db push`) applies migrations to the `postgres` database only. | A per-database migration runner is needed anyway for the cell model (§8). |
| **PITR restores the whole project.** | Undoing a mistake in one school means restoring to a *new* project and copying that one database back. Otherwise every school on the project is rolled back. |
| **No zone-redundant HA.** Supabase's HA (Multigres) is still alpha, single-region and without cross-region failover. | **Doesn't meet "survive a data-centre loss within 1 hour"** until Multigres is generally available. |
| Supabase's only UK region is London (on AWS). | A DR replica would sit outside the UK (e.g. Ireland). |

**Verdict:** this works as a **stepping stone** (Phases 0–1) and as the **starter tier**. It is not the end state for paying secondaries that expect the RTO/RPO target.

### 9.2 Database cell: one 25-school server, by provider

#### Supabase: one Pro project, 25 databases

| Line item | Package | $/month | Status |
| --- | --- | --- | --- |
| Plan | Pro (includes $10 compute credit) | 25 | Verified |
| Compute | **Large**: 2 dedicated vCPU, 8 GB | 110 − 10 credit = 100 | Verified |
| Disk | 128 GB (8 GB included, 120 GB × $0.125) | 15 | Unverified rate |
| Point-in-time recovery | PITR add-on, 7 days (needs ≥ Small compute) | 100 | Verified (secondary source) |
| **Subtotal: single server + PITR** | | **240 → £190** | **≈ £7.60 / school** |
| DR read replica | Same compute as primary (Large) + disk, priced like a normal database | 125 | Verified pricing model |
| **Subtotal: with replica** | | **365 → £288** | **≈ £11.50 / school** |
| No zone-redundant HA available | | — | |

#### Azure Database for PostgreSQL – Flexible Server, UK South (DR in UK West)

| Line item | Package | $/month on-demand | $/month 1-yr reserved | Status |
| --- | --- | --- | --- | --- |
| Primary compute | General Purpose **D2ds_v5** (2 vCore, 8 GB) | 150 | 91 | Verified (price tracker, July 2026) |
| Zone-redundant HA standby | Same SKU in a second zone, automatic failover | 150 | 91 | Same rate as primary |
| Storage | 128 GB Premium SSD × 2 (primary + standby) | ~30 | ~30 | Unverified |
| Backups + PITR | **PITR included** (7–35 days); backup storage up to provisioned size free; geo-redundant copy extra | ~10 | ~10 | Unverified |
| **Subtotal: HA only** (region DR via geo-restore, RPO up to ~1 h) | | **340 → £269** | **222 → £175** | **£7.00–10.80 / school** |
| DR read replica | D2ds_v5 in **UK West** + 128 GB | 165 | 106 | Assumes UK West ≈ UK South |
| **Subtotal: HA + UK West replica** (meets RTO under 1 h, RPO under 5 min) | | **505 → £399** | **328 → £259** | **£10.40–16.00 / school** |

#### AWS RDS for PostgreSQL, London (eu-west-2), DR in Ireland

| Line item | Package | $/month on-demand | $/month 1-yr reserved | Status |
| --- | --- | --- | --- | --- |
| Primary compute | **db.m7g.large** (2 vCPU, 8 GB) | 142 | 104 | Verified (price tracker, July 2026) |
| Multi-AZ standby | One standby, automatic failover | 142 | 104 | Multi-AZ = 2× compute |
| Storage | gp3 128 GB × 2 | ~32 | ~32 | Unverified |
| Backups + PITR | **Included** up to database size | 0 | 0 | Unverified |
| **Subtotal: Multi-AZ only** | | **316 → £250** | **240 → £190** | **£7.60–10.00 / school** |
| DR read replica | db.m7g.large in **Ireland**: outside the UK; no second UK region | ~163 incl. storage + transfer | ~125 | Assumes Ireland ≈ London |
| **Subtotal: Multi-AZ + replica** | | **479 → £378** | **365 → £288** | **£11.50–15.10 / school** |

#### Google Cloud SQL, London (europe-west2)

- **Not verified:** London rates didn't render from the pricing page.
- **Pricing model:** per vCPU-hour + per GiB-hour. HA doubles the compute, and read and failover replicas cost the same as a standalone instance.
- Expect the same order of magnitude as Azure and AWS. Get a calculator quote if Google is shortlisted.
- **Only one UK region**, so DR would sit in the EU.

#### Starter cell (small schools, ~40 per server, no zone failover)

| Provider | Package | $/month | Per small school | Status |
| --- | --- | --- | --- | --- |
| Supabase | Pro + Small compute, daily backups only | ~35 → £28 | ~£0.70 | Verified |
| Supabase | as above + PITR 7 days | ~135 → £107 | ~£2.70 | Verified |
| AWS RDS | db.t4g.medium (2 vCPU, 4 GB) single-AZ + 50 GB, **PITR included** | ~60 on-demand / ~42 reserved → £33–47 | ~£0.80–1.20 | Compute verified, storage unverified |
| Azure | Burstable B2s single-zone + 50 GB, **PITR included** | likely similar to RDS | ~£1 | **Unverified** |

On Azure and AWS, PITR is part of the base service. On Supabase it is a $100/month add-on per project. That makes Supabase cheapest for a tiny school without PITR and comparable or dearer with it.

### 9.3 Shared platform costs (fixed, not per school), Azure version

| Item | Setup | £/month | Status |
| --- | --- | --- | --- |
| API | Azure Container Apps, 2 replicas × 0.5 vCPU / 1 GiB, always on, across zones | ~60 | Unverified rate |
| Staff portal (Next.js) | Container Apps, 2 replicas × 0.5 vCPU / 1 GiB | ~60 | Unverified rate |
| Worker | Container Apps, 1 replica × 0.5 vCPU / 1 GiB | ~30 | Unverified rate |
| DR stack in UK West | Same images, scaled to 0–1 replica until failover | 0–60 | Unverified |
| Control-plane database | Extra database on cell 1 (shares its HA and replica) | 0 | — |
| CDN / WAF / DNS / custom school domains | Cloudflare Pro + Cloudflare for SaaS custom hostnames | ~20 | Unverified |
| Container registry + Key Vault | ACR Basic + Key Vault | ~5 | Unverified |
| Logs + metrics | Log Analytics, capped at ~10–20 GB/month ingest, 30-day retention | ~20–45 | Unverified |
| Identity | Entra External ID: **first 50,000 monthly active users free**. Staff at 100 schools ≈ 25,000. | 0 | Verified (free tier) |
| Email / SMS | Pass-through, usage-based | varies | — |
| **Total** | | **~£200–280** | |

Container Apps also gives a monthly free allowance (180,000 vCPU-seconds and 360,000 GiB-seconds), which knocks a few pounds off.

**Parents are the identity cost to watch.** At ~2 parents per pupil, 100 schools is up to ~500,000 parent accounts. Monthly active parents above 50,000 are charged per user, and the current rate couldn't be verified. Get a quote before launching the parents portal. If the rate is high, a self-hosted broker (Keycloak or Zitadel) becomes worth running for parents alone.

### 9.4 Fleet totals

Azure, 1-year reserved, HA + UK West replica (£259 per cell), plus platform (~£250) and one starter cell (~£40):

| Secondary schools | Cells | Approx. total / month | Approx. per secondary school |
| --- | --- | --- | --- |
| 10 | 1 (part-filled) | ~£550 | ~£55 |
| 25 | 1 | ~£550 | ~£22 |
| 50 | 2 | ~£810 | ~£16 |
| 100 | 4 | ~£1,330 | **~£13** |

If **HA without the UK West replica** is acceptable (survives a data-centre loss; a whole-region loss recovers from geo-backup with RPO up to ~1 hour), 100 schools comes to **~£1,000 per month, about £10 per school.**

For comparison, Supabase at 100 schools is 4 × £288 plus hosting for the API and front ends, about **£1,250–1,350 per month**. That is a similar cost, but without zone failover and with whole-project restores.

### 9.5 Why Azure rather than AWS or Google Cloud

On price and core services the three are within about 10% of each other. Each offers managed Postgres with automatic zone failover, managed containers and UK hosting. The choice comes down to the items below.

| Factor | Azure | AWS | Google Cloud |
| --- | --- | --- | --- |
| UK regions | **Two (UK South, UK West)**, so **DR stays inside the UK** | One (London, 3 zones); DR goes to Ireland | One (London, 3 zones); DR goes to the EU |
| Managed Postgres | Flexible Server, zone-redundant HA, built-in PgBouncer, PITR included | RDS / Aurora, the most mature; Aurora fails over fastest | Cloud SQL / AlloyDB |
| Containers for a solo developer | Container Apps: simple | ECS Fargate: more setup | **Cloud Run: simplest of the three** |
| School identity | **Entra is the identity most UK schools already use.** External ID covers federation + parents in one product | Cognito: weaker for multi-tenant B2B SSO | Identity Platform: fine for Google schools, weaker for Microsoft |
| Procurement familiarity | Many trusts already have Microsoft agreements and Azure tenants | Neutral | Strong only in Google-first trusts |
| Path from Supabase | Dump/restore or logical replication | **Easiest: Supabase London runs on AWS London** | Dump/restore |
| Start-up credits | Microsoft for Startups | AWS Activate | Google for Startups |

**Recommendation:**

- **Azure,** if keeping disaster recovery inside the UK matters to your schools or your data processing agreement. That is its one decisive advantage, and it also fits Microsoft-first schools.
- **AWS is an equally sound choice** if a DR copy in Ireland is acceptable. The UK has an adequacy arrangement with the EU, but the DPA and sub-processor list must say so. AWS is also the smoothest move from Supabase.
- Google Cloud is the nicest developer experience (Cloud Run) but has the fewest advantages for UK schools.

This is worth a direct question to two or three prospective schools or trusts: "Is a disaster-recovery copy in Ireland acceptable?"

---

## 10. Phased roadmap

| Phase | Goal | Key work | Notes |
| --- | --- | --- | --- |
| **0. Immediate (weeks)** | Make today's HSHB deployment safe | Move server functions to a London region (or the API to Azure). Supabase Pro + PITR. Fix Q1–Q5 (indexes, pagination, trigram search, keyset paging, audit partitioning). | Cheap, low risk, worthwhile whatever comes next. |
| **1. Tenancy foundations** | Multi-school ready | Control-plane database. `school_id` on every table. Tenant resolution by hostname. Per-school RBAC. Entitlements + `requireModule`. Branding tokens. Migration runner for many databases. | Still one codebase. |
| **2. Identity** | Any school, any IdP | Identity broker. Per-school Microsoft/Google/SAML connections. MFA policy. Session revocation. | Prove with three real school types. |
| **3. Secondary domain model** | Secondary-ready | Forms, houses, subjects, teaching groups, timetable, statutory + lesson attendance, rebuilt reports on daily fact tables. MIS sync via an aggregator (Wonde/Groupcall/Xporter) instead of one integration per MIS. | Biggest piece of work. |
| **4. Platform move** | Resilience target met | Extract the Core API and worker. Azure cells with HA + cross-region replica. Front Door/Cloudflare. Observability. First DR drill. | Cut over school by school. |
| **5. Trust portal** | MAT view | Reporting store, trust-level config and licence management. | About 30 users, read-mostly. |
| **6. Parents portal** | Parent access | Separate deployment on the same API. Parent auth, published-data rules, notification preferences. | Needs the API boundary from Phase 4. |
| **7. MIS mode** | Portal as system of record | DfE daily attendance feed, School Census, CTF import/export, UPN management, statutory retention. | Treat as its own programme, with the MIS core principles. |
| Ongoing | Assurance | Cyber Essentials Plus (before the first paying secondary), pen test, DPA/DPIA pack, then ISO 27001. | Needed to win procurement. |

---

## 11. Risks and open points

- **MIS-mode scope.** Statutory returns and census are large and heavily regulated. Consider launching with sync-only and adding MIS mode later.
- **Solo-developer bus factor.** Managed services, infrastructure as code (Bicep/Terraform), runbooks and automated DR drills reduce it but do not remove it.
- **Migration fan-out.** One bad migration can affect many databases. Use expand/contract migrations, batch rollout and per-cell canaries.
- **Correlated peaks.** Load-test the 08:45 and period-change pattern across a full cell before going live with secondaries.
- **Costs above are estimates.** Validate them in the providers' UK calculators, and pricing for the identity broker especially.

## Sources

- [DfE: Meeting digital and technology standards: cloud solutions](https://www.gov.uk/guidance/meeting-digital-and-technology-standards-in-schools-and-colleges/cloud-solutions)
- [DfE: Cyber security core standard](https://www.gov.uk/guidance/meeting-digital-and-technology-standards-in-schools-and-colleges/cyber-security-core-standard)
- [DfE: Standards updates log](https://www.gov.uk/guidance/meeting-digital-and-technology-standards-in-schools-and-colleges/updates)
- [DfE: Core principles for school MIS procurement](https://www.gov.uk/government/publications/choosing-a-school-management-information-system-mis/core-principles-school-mis-procurement)
- [DfE Cyber Security Hub: third-party suppliers](https://cyber-security-hub.education.gov.uk/third-party-suppliers)
- [The School Attendance (Pupil Registration) (England) Regulations 2024](https://www.legislation.gov.uk/uksi/2024/208)
- [Supabase: manually created databases are not visible in the Dashboard](https://supabase.com/docs/guides/troubleshooting/manually-created-databases-are-not-visible-in-the-supabase-dashboard-4415aa)
- [Supabase: compute and disk](https://supabase.com/docs/guides/platform/compute-add-ons), [PITR usage](https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery), [read replicas](https://supabase.com/docs/guides/platform/read-replicas), [Multigres (HA) docs](https://supabase.com/docs/guides/database/multigres)
- [Bytebase price tracker: Azure D2ds_v5](https://www.bytebase.com/dbcost/azure-flexible/instance/D2ds_v5/), [RDS db.m7g.large](https://www.bytebase.com/dbcost/rds/instance/db.m7g.large/), [RDS db.t4g.medium](https://www.bytebase.com/dbcost/rds/instance/db.t4g.medium/)
- [Azure Database for PostgreSQL pricing](https://azure.microsoft.com/en-gb/pricing/details/postgresql/flexible-server/), [Azure Container Apps billing](https://learn.microsoft.com/en-us/azure/container-apps/billing), [Entra External ID pricing](https://learn.microsoft.com/en-gb/entra/external-id/external-identities-pricing)
- [Amazon RDS for PostgreSQL pricing](https://aws.amazon.com/rds/postgresql/pricing/), [Google Cloud SQL pricing](https://cloud.google.com/sql/pricing)
- Repository: `plans/update-edge-functions.md` (function region), `src/db/*`, `src/db/schema.ts`, `src/auth/*`, `netlify.toml`

---

## 12. Follow-up decisions (review round 2)

### 12.1 One Supabase project per school, daily backups

**Model:** your company is the Supabase organisation, and each school gets its own project. This removes the "restore rolls back every school" problem from §9.1, because each project restores on its own.

| Line item | $/month | £/month |
| --- | --- | --- |
| Pro plan, **once per organisation** (includes $10 compute credit) | 25 | 20 |
| Small school: **Micro** compute (shared CPU, 1 GB) | 10 | 8 |
| Secondary school: **Small** compute (2 GB), the minimum to start with | 15 | 12 |
| Large secondary or trust: **Medium** compute (4 GB), if load tests need it | 60 | 47 |
| Optional PITR, 7 days, per project | 100 | 79 |

- Each project includes 8 GB of disk and **daily backups kept for 7 days**.
- **100 secondaries on Small:** ~£1,220 per month, about **£12 per school**, with no PITR.
- A project inside a paid organisation is always billed. The free tier only allows 2 projects per organisation, so small schools cost ~£8 each rather than £0.

**What daily backups mean in practice:**

- **Up to 24 hours of data can be lost (RPO ≤ 24 h).** If the database fails at 3 pm, everything since last night's backup is gone: that day's statutory registers, incidents and notes.
- This replaces the earlier target of **RPO under 5 minutes**. That is your call to make. Record it in the SLA and in what you tell schools.
- **There is no automatic failover.** If the server or its data centre fails, the school is down until Supabase recovers it, and that time is not guaranteed.

**Why restore a database, other than for a bad release?**

| Cause | Example | Would daily backups be enough? |
| --- | --- | --- |
| Infrastructure failure | Disk or instance loss, or a provider incident | Only if losing a day of registers is acceptable |
| Admin mistake | Wrong class migration (`migrateClass`), year-end rollover, bulk delete or merge | Restores lose everyone else's work since the backup. It is better to fix it in the app. |
| MIS sync error | A bad Wonde/MIS import overwrites contacts or class lists | Same as above |
| Slow-burning bug | A bug corrupts some data for days before anyone notices | You need the older backups. 7 days may be too short. |
| Security incident | A compromised admin account or malicious insider deletes data. Ransomware. | You need a copy **outside** the platform's own account |
| Legal duty | Attendance registers are statutory records. Losing them is a personal-data breach (availability/integrity) that may need reporting to the ICO. | Depends on the loss |

**Recommended low-cost setup, without PITR:**

1. **Make mistakes undoable in the app, so restores are rarely needed.** This follows the existing approach of leavers instead of deletes and Undo on progress:
   - soft deletes;
   - before/after values in the audit log;
   - one "undo this import/migration" per batch job.
2. **Nightly `pg_dump` of every school** by the worker, to storage in a *different* account with immutable retention, e.g. 35 days. This meets the DfE cyber standard's expectation of a separate backup copy. It also allows one school to be restored without touching Supabase. Cost: pennies per school.
3. **Offer PITR (+£79 per month) as a paid option** to schools that want "no lost registers".
4. Test a restore every term.

### 12.2 Parent accounts tied to the school-held email

**Principle:** a parent's access does **not** come from signing up. It comes from a **link between a platform account and the guardian record held by the school.** Only the school can create that link. Nobody can self-register into a school.

**Recommended activation flow** (most secure while still practical):

1. **School triggers the invite** from the guardian record. The email comes from the school's data, never typed by the parent.
2. **One-time invite link** sent to that email. It must be single-use, valid for 72 hours, high-entropy, and stored only as a hash. It is bound to that guardian record and that email. It is cancelled automatically if the school changes the email.
3. **Second channel at activation:**
   - a 6-digit code by SMS to the mobile number held by the school, **or**
   - a printed or verbally given code, e.g. at admission or parents' evening.
   This protects against a mistyped email in the MIS, a shared family mailbox, or a hacked mailbox. It is the step that turns "acceptable" into "secure".
4. **Parent chooses a sign-in method:**
   - **Local account:** email = the school-held email (fixed, not editable), password checked against known breached passwords. Passkeys optional and encouraged.
   - **Social (Google / Microsoft / Apple):** allowed **only if the provider returns a *verified* email that exactly matches the school-held email.** The provider's stable user ID (`sub`) is then stored, and later sign-ins match on that ID, not on the email.
   - **Apple "Hide My Email"** returns a relay address that will never match. Reject it with a clear message suggesting a local account.
5. **Ongoing rules:**
   - **No email change in the parents portal.** Only the school changes it. That ends all sessions, unlinks social sign-ins, notifies the old address and sends a fresh invite to the new one.
   - **Password reset** goes only to the school-held email.
   - **Step-up MFA** for sensitive actions, e.g. changing contact or medical details, or consent.
   - The school can **suspend** any parent link instantly, e.g. for court orders, no-contact restrictions or parental-responsibility changes. Access is granted **per guardian–child link**, not per family.

| Option | Security | Verdict |
| --- | --- | --- |
| Open sign-up, matched by email | Weak: anyone controlling or spoofing a matching address gets in | **Don't** |
| One-time invite link only | Acceptable: email possession is proven | OK as a minimum. Many school apps do this. |
| **Invite link + SMS/printed code** | **Strong: two channels from school-held data** | **Recommended** |
| Direct account linking done in person by the school | Strongest, but high admin effort | Fallback for disputed or safeguarding cases |

**Decision for you:** two guardians often share one email address. Either require a distinct email per guardian (more secure, clearer audit), or allow one account linked to both guardian records.

**Cost note:** local + social accounts can be built **inside the parents portal** with an open-source library such as Better Auth, using the platform's own tables. That avoids per-user identity fees for ~500k parents. Staff keep the broker for school SSO (§6).

### 12.3 One container pair per school?

**Recommendation: no, not by default.** Separating data does not require separate compute. One school's load or faults can be kept away from others more cheaply.

| | Shared app tier with isolation controls | Container pair per school |
| --- | --- | --- |
| Cost at 100 schools | ~£150–250 per month in total | API + web × 2 replicas ≈ £120 per school → **~£12,000 per month** |
| Deploys per release | 1 (rolled out in rings) | 100. Version drift and 100 sets of logs for one developer to watch. |
| Data isolation | Separate project/database per school (already planned) | Same |
| Busy-school isolation | Per-school rate limits, concurrency caps and DB pools (bulkheads); autoscaling | Full |
| Bad release | **Ring deploys:** test school → pilot schools → everyone, with per-school feature flags and instant rollback | Contained per school, but has to be rolled out 100 times |
| Peak load | The 08:45 / period-change spike hits **every school at once**, so separate containers don't reduce it | Same spike, just split up |

**Controls that stop one school affecting others in a shared tier:**

- **Separate connection pool per school database**, with a hard cap. A slow or failed database for school A can't use up the connections school B needs.
- **Per-school rate limits and request-concurrency caps** at the API, so one school's runaway script or report is queued, not everyone's.
- **Timeouts and circuit breakers per school database.** If a school's database is down, its requests fail fast, and every other school carries on.
- **Heavy work in the worker** with fair queuing per school: reports, exports, MIS sync, bulk email.
- **Autoscaling** on concurrent requests, at least 2 replicas across zones.

**Middle ground, if stronger separation is wanted later: "stamps".**

- A stamp is one shared app pool serving a group of ~25–30 schools.
- A fault is then limited to one group.
- A **dedicated stamp** can be sold as a premium option to a large school or trust.
- Same images and configuration, so it adds little work.
- Start with one stamp and add more past ~30 schools, or when a customer pays for their own.

### 12.4 Netlify, serverless and Next.js: what actually has to change

**The portal is not a static React site today.** It uses Next.js App Router. Pages are **server components** and forms are **server actions**, so every page view and save runs a **Netlify Function (AWS Lambda)**, and that function queries Postgres. Only JS, CSS and images come from the CDN. The free tier's function allowance (check the current plan) is far below one secondary school's usage: ~250 staff × ~200 page views and saves a day ≈ **~1 million function calls per school per month**.

**Front-end hosting options** (all keep the API from §5.3):

| Option | How it works | Hosting cost | Change needed | Watch-outs |
| --- | --- | --- | --- | --- |
| **A. Next.js on Netlify (as today), calling the API** | Pages still render in Netlify Functions, which call the API instead of the database. | Paid Netlify plan + function usage | Small: swap `src/db` calls for API calls | **Set the functions region to London** (today: us-east-1). Netlify becomes a sub-processor of pupil data (rendered pages contain it), so it goes in the DPA. |
| **B. Next.js in a container next to the API** | Same app, run with `next start` in the same UK network as the API. | Part of the ~£150–250 shared tier | Small | One platform to run. Lowest latency. |
| **C. Static React app (SPA) on Netlify or Cloudflare Pages free** | Browser downloads a static app, then calls the API directly with the user's token. | **~£0** | **Large:** rewrite every server component and server action as client-side code | Netlify then serves only files and never sees pupil data. More JavaScript on school devices. The API is public-facing (normal for SPAs). |

**Recommendation:**

- **A or B. Both are fine.** Keep Netlify if you like it. The required fixes are the London region and the DPA.
- **C is only worth it if a front-end rewrite is happening anyway,** e.g. for the parents portal, which could start as an SPA.

**Why containers for the API rather than Lambda or Edge functions?**

| | Edge functions | Lambda / Netlify Functions | Managed containers (Cloud Run, Container Apps, Fargate) |
| --- | --- | --- | --- |
| Where it runs | Nearest point of presence worldwide, **possibly outside the UK** | One chosen region | One chosen region |
| Database connections | Limited or no raw Postgres connections. Every query still travels to the London database, so no latency gain. Server actions can't run there. | **Each concurrent call is its own instance with its own connections.** The 08:45 spike across 100 schools opens thousands, so a pooler (Supavisor/RDS Proxy) is mandatory. `src/db/client.ts` already documents a request hang caused by exactly this setup. | **A few long-lived processes** each keep a small pool per school database. Prepared statements work. |
| Cold starts | Minimal | **Yes, at the morning spike**, when teachers need it most (paid "provisioned concurrency" avoids it) | None with a minimum of 1–2 instances |
| In-memory caching (tenant routing, permissions, licences) | Per isolate, short-lived | Only while an instance stays warm | Kept for the process lifetime |
| Background jobs (MIS sync, bulk email, exports) | No | Time-limited; needs a separate queue service | Same image runs the worker |
| Cost at ~100M requests/month (100 schools) | Low compute, but adds database round-trips | Roughly £300–400 (requests + compute + API gateway; unverified) | ~£150–250 |
| Portability | Vendor-specific | Vendor-specific wrappers | **The same Docker image runs locally, on Azure, AWS or GCP** |

"Docker" here only means **packaging**. Cloud Run and Container Apps are themselves serverless: no servers to manage, they scale on requests, and you pay per second. Containers win on **steady database connections, no cold starts and one image for API + worker**, not on raw cost.

**Lambda remains a valid choice** if you prefer to stay fully function-based. Use AWS Lambda + RDS Proxy (or Supavisor) + provisioned concurrency for 08:30–09:00, plus a separate queue (SQS) for worker jobs. It is more moving parts for the same result.

**Is Next.js still the right choice?** Yes. Next.js stays as the staff, trust and parents front end. The only change is that its server code **calls the API instead of the database.**

**A cheaper interim step than a separate API service:**

- Move `src/db` into a **shared package** that each Next.js app imports directly ("library, not service"). Each app gets its own least-privilege database role; e.g. the parents portal can only read specific views.
- This works for the staff and trust portals in Phases 1–3.
- Move to the API service before the parents portal and before MIS/third-party integrations. Then parent-facing code never holds database credentials, and outside systems need a stable REST contract.

### 12.5 Static app calling the API directly (no Next.js server)

**Yes, that is a valid target architecture.** Once all logic lives in the API, the Next.js server layer is optional.

**What the Next.js server layer would still give you:**

| Benefit | Why it matters here | Can a static app get it another way? |
| --- | --- | --- |
| Faster first page on weak devices | Pages arrive as HTML; less JavaScript to download and run on old school laptops and Chromebooks | Partly: code-splitting and a small bundle |
| Fewer round trips on poor school Wi-Fi | A page needing 4–5 API calls makes them server-to-server in the same data centre; the browser makes one request | Add "page-shaped" API endpoints that return everything a screen needs in one call |
| Tokens never in the browser | Session is an httpOnly cookie on the Next.js server (a "backend-for-frontend") | **Yes:** the API issues the httpOnly session cookie itself (see below) |
| Server-built printouts and PDFs | e.g. the full attendance report | Build them in the API/worker instead |
| Reuse of today's code | 54 pages, 144 server-rendered files and 19 server-action files | **No: this is the real cost of going static** |

**What a static app gives you:**

- **~£0 hosting** on Netlify or Cloudflare Pages free tiers; static files are within free limits.
- **No pupil data passes through Netlify**, so it isn't a data sub-processor (unless it proxies the API, below).
- **One back end** that must be complete. This suits a future mobile app or third-party integrations.
- **Simpler offline/PWA:** cache the app shell; this fits `plans/offline-read-only-mode.md`.
- **Simpler deploys:** front end and API release independently.

**How to do it securely:**

- **Never keep access tokens in JavaScript.** The API runs the sign-in flow and sets a **`Secure`, `HttpOnly`, `SameSite=Lax` session cookie.**
  - Add CSRF protection on writes, and a strict Content Security Policy.
  - XSS can then make calls while the page is open, but cannot steal a token to use elsewhere.
- **Serve the API on the same hostname as the app,** e.g. `school.platform.co.uk/api/*`.
  - Schools with their own custom domains (`portal.school.org.uk`) would otherwise make the API cookie a blocked third-party cookie.
  - Do this with a CDN rule: a Netlify proxy rewrite or a Cloudflare route.
  - Doing this through Netlify puts API traffic back through Netlify, so list it in the DPA. Cloudflare in front of both is the cleaner option.
- **Read branding from the hostname at start-up**, via one API call (`/api/v1/tenant`) that returns logo, colours and enabled modules.

**Is Next.js still better for performance or management? Not for this product.**

- **Performance.** Server rendering helps the *first* page load. Staff open the portal once and keep it open all day. After that, a static app is usually *faster*: no server render on each navigation, cached data with TanStack Query, and the app bundle cached by the browser.
- **Round trips.** The round-trip advantage disappears with **screen-shaped API endpoints**, e.g. `GET /v1/lessons/{id}/register-view` returning the roster, existing marks, alerts and the previous lesson in one call. Independent calls also run in parallel over HTTP/2. Only dependent "waterfall" calls cost extra round trips.
  - Keep screen endpoints thin: they compose the same domain functions as the resource endpoints (`/v1/students`, `/v1/attendance`), which integrations and the mobile app use.
- **SEO** is irrelevant behind a login.
- **Management.** A static app has fewer moving parts: static files plus the API. Next.js server hosting adds server functions, a region setting and a data-processor entry.

**Conclusion:** the target for **all three portals is a static app calling the API.** Next.js server hosting is kept only as a transition tool while the staff portal is converted.

**Tooling:**

- React + Vite + React Router + TanStack Query, with the API client generated from OpenAPI (§5.3).
- Or Next.js with `output: 'export'`, which keeps the routing and components but has no server.

**Recommendation:**

| Portal | Recommendation |
| --- | --- |
| **Parents portal** (new) | **Static app from day one.** |
| **Trust portal** (new) | **Static app from day one.** |
| **Staff portal** | **Static is the end state.** Move to static **module by module** as each module moves onto the API, rather than in one big rewrite. Each converted page swaps a server component for a client component calling the API, which reuses the existing 91 client components. Keep Next.js on Netlify (London region) until the last server page is gone. |

### 12.6 Plans for different school sizes: supplementary vs full schools

**One codebase and one API serve every plan.** Plans differ in only three things, all set per school in the control plane:

1. **Where the data lives** ("placement").
2. **Which modules are switched on** (entitlements, §5.4).
3. **Which school model is used:** weekly sessions versus daily AM/PM + periods.

#### Why "free" stops working once there is more than one school

| Supabase Free tier limit | Impact |
| --- | --- |
| **2 free projects per organisation**, and projects inside your paid organisation are always billed | Free covers HSHB plus one other school, not a product line |
| **Pauses after ~7 days without activity** | Supplementary schools are used once or twice a week, and not at all in holidays, so half-term and summer leave paused databases |
| No backups you can restore, and no SLA (check current terms) | Not acceptable for a paying customer's pupil data |
| One free org per school to work around the limits | Likely to breach Supabase's fair-use terms. **Not recommended.** |

The answer is not "free per school". It is a **shared low-cost tier where many small schools share one paid server**, which costs well under £1 per school.

#### Plans and placement

| Plan | Typical school | Data placement | Resilience | Your hosting cost per school/month |
| --- | --- | --- | --- | --- |
| **Supplementary** | Up to ~300 pupils, weekly sessions (like HSHB) | **Shared project:** one Supabase Pro project on Small compute, ~40 schools, **each its own database** | Daily backups (7 days) + nightly export to separate storage | **~£0.30–1** (one ~£12 project ÷ ~40) |
| **Supplementary Free** (optional, marketing) | Very small schools, limited modules | Same shared project | Same, with no SLA | ~£0.30. A loss-leader you can afford. |
| **School** | Primary or secondary, up to ~2,500 pupils | **Own project** on Small compute | Daily backups; **PITR as a paid add-on** | ~£12 (~£91 with PITR) |
| **Trust / Enterprise** | Large school or MAT | Own project on Medium + PITR + DR read replica; optionally a dedicated app stamp (§12.3) | Lowest data loss, fastest recovery | ~£170–250 |

#### Shared fixed platform cost (paid once, not per school)

| Item | Launch (≤10 schools) | ~100 schools |
| --- | --- | --- |
| Supabase Pro organisation | £20 | £20 |
| API + worker containers (1–2 replicas at launch, autoscaling later) | £25–60 | £150–250 |
| Static front ends on Cloudflare / Netlify | £0 | £0–20 |
| Logs, email, domains | £5–20 | £50–100 |
| **Total** | **~£50–100** | **~£220–390** |

**Moving from today's £0 to ~£50–100 per month at launch** is the real step up. It buys backups, the UK region, no pausing, and an SLA you can sell. A handful of paying supplementary schools covers it.

#### Upgrading a school between plans

- Every school is its own database and every row carries `school_id`. Moving a school from the shared project to its own project is a **`pg_dump` → restore → update its placement in the control plane**.
- That is minutes for a supplementary school, in a short maintenance window. The worker can run it as a job.
- Downgrades work the same way in reverse.
- The app never changes; it looks up where the school's data lives on each request.

#### Same product, two school models

| Setting | Supplementary | Full school |
| --- | --- | --- |
| Session pattern | Weekly sessions on set days, e.g. Wed + Sat. **Today this is hard-coded in `src/db/attendance-report.ts`; make it a per-school setting.** | Daily statutory AM/PM + timetabled periods |
| Attendance codes | Present / absent / late (+ optional reasons) | Full DfE codes |
| Grouping | Classes by year group | Forms, houses, subjects, teaching groups |
| Typical modules | Attendance, classes, parents, **fees and payments**, registration forms, staff/HR | Attendance, timetable, behaviour, progress, incidents, comms, MIS sync |
| Sign-in | Microsoft or Google; magic link for volunteer staff without school accounts | School SSO per §6 |

#### Pricing

Set prices from value and the market, not from hosting cost: hosting is a small share of either plan. As a floor:

- **Supplementary:** a flat monthly fee or per-pupil bands. Hosting is ~£1. Most of the real cost is support and your time.
- **School:** per pupil per year, as is usual for school software, with PITR, extra modules and dedicated resources as paid add-ons.
- **Trust:** a trust platform fee plus each school's plan.

Check competitor pricing (supplementary-school management tools and secondary school add-ons) before setting numbers. This review hasn't researched market prices.

### 12.7 Autoscaling small containers

**Yes, but you don't run all 10 replicas through the school day.** The platform adds replicas when load rises (concurrent requests or CPU) and removes them a few minutes after it falls. You set a **minimum** and a **maximum**, not a timetable.

Assumptions:

- Small replica: **0.25 vCPU / 0.5 GB**.
- Rate: **~£0.021 per replica-hour**, from Azure Container Apps' active rate. Unverified; idle replicas are billed at a lower rate. Cloud Run is similar.
- Capacity: ~50–100 req/s per replica for this I/O-bound Node API. So **~10 replicas cover the ~500–1,000 req/s fleet peak** at 100 schools (§4.1).

| Pattern | Replica-hours/month | ~£/month |
| --- | --- | --- |
| 10 replicas, 24/7 | 7,300 | ~£155 |
| 10 replicas 07:00–19:00 on weekdays, 2 otherwise | ~3,570 | ~£75 |
| **Autoscale: minimum 2 always, up to 10 for the spikes** (on average ~3 extra across the school day) | **~2,000** | **~£42** |
| Minimum 0 overnight (scale to zero) | lower | **Not recommended:** cold starts, and nothing to fail over to |

**How the scaling should be set up:**

- **Minimum 2 replicas, in different zones.** This is the price of surviving a data-centre loss. It is ~£31 per month for small replicas.
- **Maximum ~10–12.** Scale on concurrent requests per replica, e.g. a target of 30–50.
- **Pre-warm before known spikes.** A new replica takes ~5–30 seconds to start, and the 08:45 register rush is sudden. Add a **scheduled minimum** (a cron scale rule), e.g. 6 replicas from 08:15–09:15 on weekdays, before afternoon registration, and around period changes. Autoscaling handles everything else.
- **Weekends and holidays:** stay at the minimum of 2. Nothing to schedule.

**Database connections must be capped to match.**

- The databases don't autoscale: Supabase compute is a fixed size.
- Each replica keeps a small pool per school database, e.g. **at most 2 connections per school per replica**.
- At 10 replicas that is ≤ 20 connections per school database, within the Supabase Small connection limit.
- Set the cap in the API config so scaling up can never exhaust a school's database.

**Containers, not Kubernetes pods.**

- On a managed Kubernetes service (AKS/EKS/GKE) you pay for the **nodes** (VMs) whether the pods use them or not, plus cluster upkeep.
- Pod autoscaling only saves money if the node autoscaler also removes VMs.
- **Container Apps / Cloud Run bill per replica-second**, so scaling down saves money directly with nothing to manage. Kubernetes is not worth it for a solo developer at this scale.

**Scale of saving:** the app tier is already the small part of the bill, at ~£40–75 per month for the API. The databases dominate. Autoscaling's main value is **handling the 08:45 spike without paying for peak capacity all day**, rather than large savings.

### 12.8 Staying up: outages of 10 minutes at most, with recovery in another data centre

**Revised target from review:**

- **Availability:** an outage lasts **≤ 10 minutes**, and the portal can be brought up in another data centre.
- **Data loss:** daily backups are enough. Data-loss events (bad migration, admin mistake) are handled by restoring from backup and by undo tooling in the app (§12.1).

#### How Supabase handles failure today

| Failure | What happens on Supabase (Pro/Team) | Meets ≤ 10 min? |
| --- | --- | --- |
| Database process crash | Restarted automatically on the same instance | Usually |
| Instance or host failure | Supabase recovers the instance. Recovery time is not committed. | Not guaranteed |
| **Availability-zone (data-centre) outage** | Each project is a **single instance in one zone**. Supabase's status history shows zone outages taking down every project in that zone until the zone recovers. Your option is restoring a backup into a new project, if the dashboard allows it at the time. | **No** |
| Region outage | As above, into another region (Supabase has no second UK region) | No |
| SLA | **99.9% SLA on Enterprise only.** Pro/Team have none. | — |
| Read replicas | Read-only. No documented promotion to primary. | — |
| **Multigres (HA)** | 3 nodes across zones, automatic failover in seconds. **Alpha**, single-region, not all features supported. | **Yes, once generally available** |

**Conclusion:** Supabase does not currently *ensure* a ≤ 10-minute recovery from a data-centre outage on the plans you would use. It is fine for supplementary schools, which use the portal once or twice a week. For school and trust plans, use a database with failover across zones until Multigres is generally available.

**Switching is cheap.** The app already treats Supabase as plain Postgres: Drizzle + postgres.js, with no Supabase Auth, Data API, Storage or Realtime (see README "Database"). Moving to another provider is a connection string, the migration runner, and a `pg_dump`/restore per school.

#### Databases that meet ≤ 10 minutes

| Option (London / UK) | How it survives a data-centre loss | Failover time | Cost model | Fit |
| --- | --- | --- | --- | --- |
| **Neon** (AWS London, GA) | Storage replicated across zones. Compute is stateless and is **rescheduled to a healthy zone**. No standby to pay for. Cross-zone hot-standby compute is on their roadmap. | **1–10 min** (Neon's docs) | Per compute-hour + storage. **Scales to zero when idle.** Many databases per project. | **Closest to the current model.** Cheap per-school databases. Ideal for supplementary schools (idle most of the week). Check SLA terms (cover compute endpoints only) and run a failover test. |
| **Azure Database for PostgreSQL**, zone-redundant HA (UK South) | Synchronous standby in another zone, automatic failover, zero data loss | **60–120 s** (Microsoft's docs) | Standby doubles compute (§9.2) | **Strongest guarantee.** Use "cells": one HA server hosting ~25 school databases ≈ **£6–7 per school** on 1-yr reserved. UK West available for region loss. |
| **AWS RDS Multi-AZ** (London) | Synchronous standby in another zone, automatic failover | Typically 60–120 s | Standby doubles compute | Same as Azure. Easiest move from Supabase (same AWS region). Region DR goes to Ireland. |
| Google Cloud SQL HA (London) | Regional HA | ~1 min | HA doubles compute | Equivalent; fewer advantages here (§9.5) |

A cell costs about the same as one project per school, and gets failover for every school on it:

| Approach | Per-school DB cost | ≤ 10 min failover |
| --- | --- | --- |
| Supabase, one Small project per school | ~£12 | No |
| Azure/AWS HA server, ~25 schools per cell | **~£6–10** | **Yes (1–2 min)** |
| Neon, one database per school | Usage-based, lowest for low-use schools | Yes (1–10 min) |

The same HA cell model would also work on Neon, Azure or AWS.

#### The rest of the stack must not become the weak point

| Component | Requirement for ≤ 10 min |
| --- | --- |
| API / worker containers | ≥ 2 replicas in different zones (§12.7) |
| Static front ends | CDN (Cloudflare/Netlify) is multi-region by default |
| DNS / CDN / WAF | Cloudflare in front, with health checks |
| Identity broker | Multi-region provider. Existing sessions keep working during a short outage. |
| Region-wide outage (rare) | **Not covered by the 10-minute target at this budget.** Runbook: restore last night's backups into the second region (UK West or Ireland), deploy the same images, switch DNS. ~1 hour for small databases. Rehearse once a year. |

#### Recommendation by plan

| Plan | Database | Failover |
| --- | --- | --- |
| **Supplementary** (incl. free) | Shared Supabase project (as today), **or Neon** | Supabase: best effort. Neon: 1–10 min. |
| **School** | **HA cell** (Azure zone-redundant or AWS Multi-AZ, ~25 schools per server) **or Neon** | 1–2 min (HA cell) / 1–10 min (Neon) |
| **Trust / Enterprise** | Dedicated HA server, optional replica in a second region | 1–2 min, plus region DR |

**Next step:** a one-week spike.

1. Load one school's data into **Neon London** and into an **Azure zone-redundant HA** server (and/or AWS Multi-AZ).
2. Trigger a forced failover on each and time the outage the portal actually experiences.
3. Compare the bills.
4. Re-check Supabase Multigres status at the same time; if it is generally available, it may remove the need to move.

### 12.9 Moving the current single school from Supabase Free to Neon Free

| | Supabase Free (today) | Neon Free |
| --- | --- | --- |
| Cost | £0 | £0 |
| Database size | 0.5 GB per project | 1 GB per project |
| Projects | 2 active | 100 |
| Idle behaviour | **Paused after ~7 days inactive, until resumed by hand.** Risky over school holidays. | **Sleeps after 5 min idle and wakes on the next query** (~a few hundred ms). Never stays paused. |
| Backups | **None** | 6-hour restore window (no daily backups) |
| Data-centre outage | Down until the zone recovers | Compute restarts in another zone: 1–10 min |
| London region | Yes | Yes |
| Compute allowance | n/a | 100 CU-hours per project per month (ample for weekly use) |

**Verdict:** worth doing. It costs nothing and removes Supabase Free's two real risks: holiday pausing and having no backups. It is also the trial run for the Neon option in §12.8. It is not urgent, and it needs ~1–2 days of work.

**Do this first, whichever host you use:**

- A **nightly `pg_dump` to separate storage**, e.g. a scheduled GitHub Action writing to private storage.
- Neither free tier gives a week of daily backups.

**What has to change in this repo:**

| Item | Change |
| --- | --- |
| Moving the data | `pg_dump --no-owner --no-privileges` from Supabase → restore into Neon London. Switch `DATABASE_URL` in Netlify to Neon's **pooled** connection string (PgBouncer, transaction mode). `prepare: false` in `src/db/client.ts` stays. |
| Supabase-only roles in migrations | 69 lines across 6 migrations reference Supabase's `anon` / `authenticated` roles (Data API lockdown). Those roles don't exist on Neon, so **replaying the migrations from scratch on Neon fails.** Squash them into a baseline migration for non-Supabase targets, or guard the grants. Agree this before writing code, since `AGENTS.md` forbids editing applied migrations. |
| Applying migrations to production | `supabase db push --remote` only targets Supabase. Replace it with a small CI step that applies new SQL files with `psql` and records them (`drizzle-kit migrate` is ruled out by `AGENTS.md`). |
| Local dev, integration tests, E2E | Can keep using the Supabase CLI's local Postgres (`npm run supabase:start`, `.github/workflows/e2e.yml`). It's plain Postgres, so tests stay valid. |
| `src/db/data-api.int.spec.ts`, RLS notes | Still pass locally. On Neon there is no Supabase Data API to lock out, so update README/AGENTS wording. RLS with no policies is harmless and can stay. |
| Netlify functions in us-east-1 | **Unchanged and still the bigger latency/data-location issue** (§4.2 Q8), whichever database host is used |

### 12.10 Is Neon the right database from free up to 100 schools?

**Neon vs Lakebase:**

- **Neon** (neon.com) is the standalone serverless Postgres service; Databricks bought it in 2025.
- **Databricks Lakebase** is Databricks' own Postgres product built on Neon's technology, sold inside the Databricks platform.
- Use **Neon directly.** Lakebase only makes sense for a business already running on Databricks.

**Neon at each stage:**

| Stage | Neon fit | Notes |
| --- | --- | --- |
| Free / 1 school | **Good** | Better than Supabase Free (§12.9) |
| Supplementary schools (any number) | **Very good** | Used a few hours a week. Scale-to-zero means paying only for those hours, ~£1–2 per school per month. |
| 1–20 secondary schools | **Good** | No fixed server cost, so it's cheaper than an HA server at this size |
| 100 secondary schools | **Works technically, but dearer and with weaker guarantees** than Azure/AWS HA servers | See below |

**Neon cost estimate for one secondary school**

Assumptions (rates verified from Neon's pricing page; usage is an estimate to replace with real figures from a pilot):

- Launch plan: $0.106 per CU-hour. Scale plan: $0.222 per CU-hour.
- Storage: $0.35 per GB-month. Restore history: $0.20 per GB-month.
- Usage: ~0.5 CU through a 10-hour school day, plus evening admin. That is ~150 CU-hours a month, with no compute overnight, at weekends or in holidays.

| Plan | Compute | Storage + history | Per school/month | 100 secondaries |
| --- | --- | --- | --- | --- |
| Launch | ~$16 | ~$1.50 | **~£14** | ~£1,400 |
| Scale (needed for SLA, longer restore, compliance reports) | ~$33 | ~$1.50 | **~£27** | ~£2,700 |
| Compare: Azure/AWS HA server, ~25 schools each, 1-yr reserved | — | — | **~£6–7** | **~£650–700** |

Neon's per-school cost is driven by **all-day use, which scale-to-zero can't remove.** Azure/AWS reservations make constant use much cheaper.

- **Possible middle way:** put several schools' databases in **one Neon project sharing one compute**, like an HA cell. This lowers the cost.
- **Its trade-off:** restores and branches are per project, so restoring one school is harder.

**Guarantees compared:**

| | Neon | Azure Flexible Server (zone-redundant HA) / AWS RDS Multi-AZ |
| --- | --- | --- |
| Data-centre loss | Compute rescheduled to another zone in **1–10 min**. Cross-zone hot-standby compute is still on the roadmap. | Standby takes over automatically in **1–2 min** |
| SLA | Covers compute endpoints only | Formal service SLA (check current figures) |
| Second UK region for DR | No (AWS London only) | Azure yes (UK West). AWS no (Ireland). |
| Certifications | SOC 2 Type 1 & 2, ISO 27001/27701, GDPR DPA (per Neon's docs; some pages credit Databricks' ISO cover, so verify) | Extensive, and familiar to school procurement |
| Vendor risk | Recently acquired; free and paid terms have changed several times | Low |

**Is a non-Postgres database worth considering?** No. The code is Postgres throughout: Drizzle schema, SQL aggregates, ~30 database integration test files. Postgres is offered by every provider, so **the database host can be changed later by copying data**, and that portability is itself a major resilience control.

| Alternative | Why not |
| --- | --- |
| Azure SQL Database elastic pools | Built for database-per-tenant SaaS and zone-redundant, but it's SQL Server: queries and migrations would need rewriting, and Drizzle's SQL Server support is limited |
| MySQL / PlanetScale | Rewrite for no gain |
| Distributed SQL (CockroachDB, YugabyteDB, Aurora DSQL, Spanner) | Built for multi-region active-active. Overkill, costlier, and not fully Postgres-compatible. |
| NoSQL (DynamoDB, Cosmos DB, Firestore) | A poor fit for relational school data and reporting |

**Recommendation:**

1. **Now:** move the current school to **Neon Free**.
2. **Supplementary plan:** stay on **Neon** permanently. This is where scale-to-zero pays off.
3. **School plan, first ~20 secondaries:** use **Neon** on Launch or Scale.
4. **At ~20–30 secondaries:** compare real Neon bills with an **Azure or AWS HA server** on 1-year reservation. If the saving is worth it, move School and Trust plans there. It's a per-school copy, with no code change.
5. Keep the code portable: plain Postgres only, with no provider-specific features.

### 12.11 How UK school platforms handle addresses and sign-in

Schools almost never host these systems on their own domain. The vendor's domain is used, in one of two patterns:

| Pattern | Examples (from vendor and school guidance) | How the school is identified |
| --- | --- | --- |
| **Vendor subdomain per school** | Arbor staff MIS: `https://[schoolname].uk.arbor.sc` | The address itself |
| **One shared vendor address or app** | Bromcom parents: `mychildatschool.com` or the MyChildAtSchool app. Parents sign up by entering the school's postcode or School ID, or follow an emailed invite. Edulink One: one app for staff, parents and pupils. | School picked at sign-up/login, or from the invite |

School websites simply link to these addresses. Schools also tell parents to contact the **school**, not the vendor, about logins, because the school manages accounts. This matches the invite model in §12.2.

**Recommended pattern for the new platform:**

| Audience | Address | Why |
| --- | --- | --- |
| Staff | `{school}.oramadigital.co.uk` (Arbor pattern) | School is clear from the address. Per-school branding. SSO per school. |
| Parents | **One address/app**: `parents.oramadigital.co.uk` | A parent with children at two schools (common within a trust) sees them all after one sign-in. One app to install. |
| Trust staff | `trust.oramadigital.co.uk` (or `{trust}.oramadigital.co.uk`) | Cross-school view |
| Platform admin | `admin.oramadigital.co.uk` | Kept apart from school traffic |
| Custom school domains, e.g. `portal.hshb.org.uk` | **Optional extra**, set up as a redirect | Not something the market expects; continuity only |

**For HSHB:** make **`hshb.oramadigital.co.uk` the main address** and redirect `portal.hshb.org.uk` to it. This replaces the earlier suggestion in this review to keep `portal.hshb.org.uk` as the main address.

- The move to the new platform is a new app anyway, so staff re-install the PWA and re-allow notifications once, whichever address is kept.
- Using the standard address from the start avoids a special case.

### 12.12 A £0 stack for up to 5 schools

**Goal:** no running costs until there are paying schools. Domain names (~£10–15 per year each) are the only unavoidable cost.

**This changes the API hosting from containers (§5.3) to Cloudflare Workers.** Containers always have a minimum running cost, and no UK container platform is free without cold starts. Workers run across Cloudflare's network with no servers and no cold starts, and are free up to the limits below.

- Write the API with **Hono**, which runs both on Workers and on Node.
- If you later need containers, the same code moves across.

| Need | Free service | Free limit (verify before relying on it) | Fits 5 schools? |
| --- | --- | --- | --- |
| API | **Cloudflare Workers** (Hono) | 100,000 requests/day; **10 ms CPU per request**; 128 MB memory; 50 subrequests | Yes for supplementary schools. A full secondary uses ~50k requests/day on its own. |
| Database connection from Workers | Neon serverless driver (WebSocket pool) directly, or Hyperdrive | Hyperdrive Free: **100,000 queries/day**, which 5 busy schools could exceed. Use Neon's driver to avoid that limit. | Yes |
| Database | **Neon Free**, London | 100 projects; **1 GB** and 100 CU-hours per project per month; scale to zero; 6-hour restore window; 10 branches per project | Yes for supplementary schools. A secondary passes 1 GB within months. |
| Preview database per pull request | Neon branches | 10 per project | Yes |
| Staff / parent / trust / admin front ends | **Cloudflare static assets (Workers/Pages)** | Static requests free and unmetered | Yes. Netlify Free (300 credits/month) counts page views, so it is tighter. |
| DNS, CDN, WAF, TLS, bot checks | Cloudflare Free (Turnstile is already used) | — | Yes. Workers custom domains need the domain's DNS on Cloudflare. |
| Scheduled jobs | Workers Cron Triggers (+ Queues if on the free plan: check) | — | Yes. Nightly backups, data exports, metrics collection. |
| Backups | GitHub Action or Cron → encrypted `pg_dump` → **Cloudflare R2** | 10 GB free | Yes |
| Infrastructure code state | OpenTofu with an **R2** backend | as above | Yes |
| Errors | **Sentry Developer**, EU (Frankfurt) data region | 5k errors/month, 1 user | Yes |
| Metrics, logs, traces, dashboards, alerts | **Grafana Cloud Free** (EU region) via OpenTelemetry | 10k series; 50 GB logs; 50 GB traces; 14-day retention | Yes |
| Worker logs | Cloudflare Workers Logs / analytics | Free tier with short retention (check) | Yes |
| Database metrics | Neon console. Neon's metric export is a paid feature (check), so add a Cron Worker that reads `pg_stat_*` and pushes to Grafana. | — | Yes |
| Uptime checks | Grafana synthetic monitoring free allowance, or UptimeRobot Free | — | Yes |
| Email (invites, resets) | **Resend Free** | 3,000/month, **100/day** | Yes for small schools. A secondary's parent invite wave would exceed it. |
| Staff sign-in | Microsoft Entra multi-tenant app; Google OAuth | Free | Yes |
| Parent sign-in | Built in (e.g. Better Auth) | Free | Yes |
| CI/CD | GitHub Actions | Free org: $12 of compute/month (~1,500 Linux minutes); **unlimited for public repos** | Tight with E2E on a private repo |
| Branch protection / required checks | GitHub | **Private repos need GitHub Team (~$4/user/month);** free for public repos | Decision needed |

**What "free" doesn't give you:**

- **No SLAs.** Free tiers are best effort.
  - Neon's recovery from a data-centre loss (1–10 min) still applies.
  - Cloudflare's network is multi-data-centre by design.
- **Where Workers run:** in the Cloudflare location receiving the request (UK users → UK locations). A UK-only guarantee needs Cloudflare Enterprise. Data at rest stays in Neon London.
  - State both in the DPA.
- **10 ms CPU per request:**
  - Keep work in SQL and keep responses paginated.
  - Heavy reports and exports move to the paid tier or background jobs.

**Upgrade triggers:** pay only when a limit is reached, which should coincide with paying schools.

| Trigger | Upgrade | Approx. cost |
| --- | --- | --- |
| >100k requests/day, or CPU limits hit | Workers Paid | ~£4/month + usage |
| A school's data passes 1 GB, or it needs longer restores | That school's Neon project → Launch | ~£14/month for a secondary (§12.10) |
| Monitoring past free limits | Grafana Pro / Sentry Team | ~£15 / ~£21 per month |
| Email past 100/day | Resend Pro | ~£16/month |
| More than one maintainer, or private repo protection | GitHub Team | ~£3 per user/month |
