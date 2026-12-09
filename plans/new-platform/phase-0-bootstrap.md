# Phase 0: Account Bootstrap Checklist (Owner)

_Copy to `scholio/docs/runbooks/bootstrap.md`._

**Purpose:**

- Every account exists, in the right region, with **least-privilege tokens** stored as GitHub Actions secrets in `OramaDigital/scholio`.
- After this, nothing is created by hand: OpenTofu and CI do it.

**Rules:**

- **One token per purpose.** Name each token in the provider's console with the same name as its GitHub secret.
- **Record every token in the inventory (§8): name, scope, expiry, rotation date. Never record the value.**
- **No GitHub Environments here.** Environments aren't available for private repos on the free plan, so values that differ by environment use `STAGING_` / `PRODUCTION_` prefixes.
- **Variables vs secrets:** non-secret values go in **Actions variables**; everything else goes in **Actions secrets**.

---

## 1. Status of accounts

| Service | Account | Status | Check still needed |
| --- | --- | --- | --- |
| GitHub | org `OramaDigital`, repo `scholio` (private) | Created | Require 2FA for the org. **Install the Claude GitHub App on the org/repo** (claude.ai → connect GitHub) so agent sessions can reach it. |
| Cloudflare | Account with `oramadigital.dev`, `oramadigital.co.uk`, `orama-digital.com` | Created, card on file | Enable R2. Set billing notifications. |
| Neon | org `org-falling-cake-00578474` | Created. One default project `my-first-project` (London `aws-eu-west-2`, Postgres 18, 1 GB limit, 6 h history) | **Delete `my-first-project`** once OpenTofu creates the real projects, or delete now |
| Sentry | org `orama-digital` (one project exists) | Created | **Confirm the data region is EU:** Settings → General shows "Data Storage Location", or the project DSN contains `ingest.de.sentry.io`. If it is US, recreate the org now, because the region can't be changed later. |
| Grafana Cloud | stack `snazzyprotea723` | Created | **Confirm the stack region is EU** (grafana.com → My Account → stack → Details) |
| Resend | — | **Not created** | Create the account (§6) |

---

## 2. GitHub (`OramaDigital/scholio`)

| Setting | Value |
| --- | --- |
| Default branch | `main` |
| Merge options | Squash merge only. Auto-delete head branches. |
| Actions permissions | Allow GitHub-authored and verified actions + an explicit allow-list. Default `GITHUB_TOKEN` read-only. |
| Security | Dependabot alerts + security updates on. Secret scanning and push protection on, where offered on the free plan. |
| Variables | `CLOUDFLARE_ACCOUNT_ID`, `NEON_ORG_ID` = `org-falling-cake-00578474`, `SENTRY_ORG` = `orama-digital`, `GRAFANA_URL` = `https://snazzyprotea723.grafana.net` |

## 3. Cloudflare

| GitHub secret / variable | How to create | Permissions (least privilege) |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN_TOFU` (secret) | My Profile → API Tokens → Custom token | Zone: DNS Edit, Zone Settings Edit, Page Rules/Rulesets Edit (3 zones). Account: Workers Scripts Edit, Workers Routes Edit, Workers R2 Storage Edit, Turnstile Edit, Account Settings Read |
| `CLOUDFLARE_API_TOKEN_DEPLOY` (secret) | Custom token | Account: Workers Scripts Edit. Zone: Workers Routes Edit (the 2 app zones) |
| R2 bucket `scholio-tofu-state` | R2 → Create bucket (location hint: Western Europe) | — |
| R2 bucket `scholio-backups` | Same | — |
| `R2_STATE_ACCESS_KEY_ID` / `R2_STATE_SECRET_ACCESS_KEY` (secrets) | R2 → Manage API tokens → Object Read & Write, **only** `scholio-tofu-state` | — |
| `R2_BACKUP_ACCESS_KEY_ID` / `R2_BACKUP_SECRET_ACCESS_KEY` (secrets) | Same, **only** `scholio-backups` | — |
| Notifications | Notifications → Billing/usage alerts to your email | — |

## 4. Neon

| GitHub secret | How to create | Notes |
| --- | --- | --- |
| `NEON_API_KEY` | Organization settings → API keys → **organization** key | Used by OpenTofu, preview branches and `provision-school`. Never given to app runtime. |

The app's database connection strings are **created by OpenTofu/CI and written straight into Worker secrets.** They are never stored in GitHub.

## 5. Grafana Cloud

| GitHub secret / variable | How to create | Scope |
| --- | --- | --- |
| `GRAFANA_SA_TOKEN` (secret) | Grafana → Administration → Service accounts → `scholio-tofu` (Admin) → token | Folders, dashboards, alert rules, contact points (OpenTofu) |
| `GRAFANA_CLOUD_ACCESS_POLICY_TOKEN` (secret) | grafana.com → Access policies → `scholio-tofu-cloud` | `stacks:read`, synthetic monitoring set-up |
| `GRAFANA_OTLP_ENDPOINT` (variable), `GRAFANA_OTLP_INSTANCE_ID` (variable) | Stack → OpenTelemetry → Configure | — |
| `GRAFANA_OTLP_TOKEN` (secret) | Access policy `scholio-otlp-write` | `metrics:write`, `logs:write`, `traces:write` **only**. This goes into Worker secrets. |

## 6. Sentry

| GitHub secret | How to create | Scope |
| --- | --- | --- |
| `SENTRY_AUTH_TOKEN_CI` | Settings → Developer Settings → **Organization token** | Releases + source-map upload |
| `SENTRY_AUTH_TOKEN_TOFU` | Settings → Custom integration `scholio-tofu` | Project: Admin, Team: Read, Org: Read (OpenTofu creates projects and alerts) |

The existing project can be **imported** into OpenTofu (`tofu import`) or deleted and recreated. The Planner decides in Phase 3.

## 7. Resend (email)

1. Create the account.
2. Domains → Add `oramadigital.dev`. Note the DNS records shown; **OpenTofu adds them** in Phase 3.8.
3. API keys → `scholio-send-staging` and `scholio-send-production`, each with **sending access only, restricted to `oramadigital.dev`**.
4. Store them as GitHub secrets `STAGING_RESEND_API_KEY` and `PRODUCTION_RESEND_API_KEY`.

Sender: `system@oramadigital.dev` (D19).

## 8. Generated secrets (create locally, store in GitHub)

| GitHub secret | Generate with | Purpose |
| --- | --- | --- |
| `TOFU_STATE_PASSPHRASE` | `openssl rand -base64 48` | OpenTofu state encryption |
| `BACKUP_AGE_PUBLIC_KEY` (variable) / `BACKUP_AGE_PRIVATE_KEY` (secret) | `age-keygen` | Encrypt nightly backups. The private key is needed by restore drills. **Also keep an offline copy** (password manager). |

App secrets such as the auth secret, Turnstile keys and Sentry DSNs are **generated by OpenTofu** and written to Worker secrets. They don't go in GitHub.

## 9. Secret inventory (keep in the repo, values never recorded)

| Name | Type | Scope | Created | Expires / rotate by | Owner |
| --- | --- | --- | --- | --- | --- |
| … | secret/variable | … | YYYY-MM-DD | YYYY-MM-DD | Owner |

## 10. Done when

- [ ] All checks in §1 confirmed: Sentry EU, Grafana EU, Claude GitHub App installed, 2FA required.
- [ ] Every secret and variable above exists in `OramaDigital/scholio`.
- [ ] The inventory is filled in.
- [ ] Phase 2's `bootstrap-check.yml` (added by agents) passes. It makes read-only calls to Cloudflare, Neon, Grafana, Sentry and Resend.
