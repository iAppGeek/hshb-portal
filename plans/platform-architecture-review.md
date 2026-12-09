# Platform Architecture Review: Scaling the Portal to a Multi-School Platform

_Prepared 9 December 2026. Based on the code in this repository at commit `1918699`, and on the requirements and answers given during the review._

## 1. Summary

| Question | Short answer |
| --- | --- |
| Can the current platform scale to this level? | **Load: yes. Architecture: no.** Postgres handles one 2,500-pupil school easily. The blockers are elsewhere: the app has no concept of a school (tenant), the data model fits a weekend supplementary school rather than a secondary school, the free tiers give no failover or point-in-time recovery, and server code runs in the US. |
| Should we move to microservices instead of direct DB access from the web app? | **No to full microservices, yes to an API layer.** One developer cannot run a microservice estate. Build a **modular monolith API**, with licensed modules as internal boundaries, plus a background worker. The staff, parents and trust portals all call that API, and none of them connect to the database directly. |
| Can the database cope with the users, size and query frequency? | **Yes, after targeted fixes.** Expect about 30k attendance marks per school per day and a few requests per second per school at peak. Several current queries will degrade as data grows: unbounded lists, `%term%` searches, OFFSET paging, a missing index on attendance date, and an unpartitioned audit log. See §4. |

**Recommended direction (indicative only; validate before committing):**

- **Hosting:** UK-hosted managed services, with Azure UK South as primary and UK West for disaster recovery.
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

### 5.3 Microservices: the answer in detail

- **Do not split into microservices now.** With one developer, each extra service adds deployment, versioning, tracing, retries and on-call load. The load does not need it either, since the database is not the bottleneck.
- **Do introduce an API boundary.** It brings four concrete benefits:
  1. The parents portal must not have database credentials. Parent authorisation (only my children, only published data) belongs in one place.
  2. Licence enforcement must be server-side and in one place. Hiding modules in the UI does not enforce anything.
  3. The trust and platform admin portals reuse the same rules.
  4. MIS sync, push and DfE returns become worker jobs rather than code in request paths.
- **Split out later, only when there is a clear reason:** MIS sync (different failure modes, vendor rate limits), and possibly notifications. Each would split along an existing module boundary, so the modular monolith keeps this cheap.
- **"Edge functions" are not the issue.** Server actions cannot run on the Edge runtime anyway (see `plans/update-edge-functions.md`). What matters is running server code **in the UK, next to the database, in long-lived processes**.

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

## 9. Hosting options and indicative cost

All figures are **indicative monthly GBP, excluding VAT**. Check them in each provider's UK pricing calculator before deciding.

### 9.1 Option 1: Stay on Supabase + Netlify, one project per school

| Item | Per school |
| --- | --- |
| Supabase Pro project + small compute | ~£20–35 |
| PITR add-on (7 days) | ~£80 |
| Netlify Pro (team seats + function usage, region set to London) | Shared, ~£20–100 total |
| **Approx. per school** | **~£100–120** |

- **Pros:** least change.
- **Cons:** no multi-AZ automatic failover on standard plans, no managed cross-region standby, 100 separate projects to manage, and the function region and data-flow fixes are still needed.
- **Verdict:** **fine as a stop-gap for HSHB today, not the target.**

### 9.2 Option 2 (recommended): Azure UK South / UK West, cells

| Item | Per cell (~25 schools) |
| --- | --- |
| Postgres Flexible Server, General Purpose 4 vCore, zone-redundant HA (×2 compute) | ~£400–450 |
| Cross-region read replica (UK West) | ~£200–230 |
| Storage + backups (~0.5–1 TB across primary, standby and replica) | ~£100–200 |
| **Cell subtotal** | **~£700–900 → ~£30–35 per school** |

| Shared platform item | Per month |
| --- | --- |
| Container Apps: API, worker, 3–4 front ends, 2+ replicas, UK South + warm UK West | ~£150–400 |
| Front Door or Cloudflare Pro/Business (WAF, custom domains) | ~£20–300 |
| Control-plane database (small HA) | ~£100–150 |
| Monitoring and logging (Log Analytics/Grafana, retention-capped) | ~£100–300 |
| Identity broker (Entra External ID: free allowance, then per MAU) | ~£0–200 |
| Email/SMS | Usage-based, pass-through |

| Scale | Approx. total | Approx. per school |
| --- | --- | --- |
| 10 schools (1 cell, under-filled) | ~£1.3–2.0k | ~£130–200 |
| 50 schools (2 cells) | ~£2.5–3.5k | ~£50–70 |
| 100 schools (4 cells) | ~£4–5.5k | **~£40–55** |

**Starter tier for small schools:**

- A burstable, non-HA cell with PITR only: ~£50–100 per month for 20+ small schools, so **~£3–5 per school**.
- RTO is hours, not minutes, and this should be sold explicitly as a different SLA.
- This replaces the free-tier approach. Free tiers should not host pupil data in production: no SLA, no PITR, and the database is paused when idle.

**Why Azure:**

- It is not because other clouds can't do it; AWS (Aurora/RDS Multi-AZ + ECS/App Runner, eu-west-2) is equivalent.
- Schools already run Microsoft 365 and Entra.
- UK South/UK West is a UK region pair.
- Microsoft for Startups credits can offset year-one costs.

**Suggested commercial guide:** price at least £100–250 per school per month for HA tiers so hosting stays under about 25% of revenue. Starter tiers can sit much lower.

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
- Repository: `plans/update-edge-functions.md` (function region), `src/db/*`, `src/db/schema.ts`, `src/auth/*`, `netlify.toml`
