# Resend DNS records for `oramadigital.dev` (input for Phase 3.8)

Provided by the Owner from Resend on 9 December 2026. The sending region is **EU (Ireland, `euw1`)**. These values are public, not secrets.

OpenTofu manages them in the `oramadigital.dev` Cloudflare zone. **DNS-only (grey cloud), never proxied.**

| Purpose | Type | Name | Value | Manage in OpenTofu? |
| --- | --- | --- | --- | --- |
| DKIM | TXT | `resend._domainkey` | `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCqOJQVZG9Z8B6J7x6GJEsrfhk0p2Hc2qiXenXNJ8iJ+EVrBcB6jRZ9j22nq39E6zzL8Q31idNJrj+0GWy5bA01zk6WS5SJADgu6c+sqPH8ONRqF0neyHhfojvVtyw8CeQLBgMnuHEro7S7/XNge1OVLV1IeQGTeU9eUyfc/0e65wIDAQAB` | Yes |
| SPF / return path | CNAME | `rsend` | `rsend-euw1.forge.rmta.net` | Yes |
| SPF / return path | CNAME | `send` | `send.forge.rmta.net` | Yes |
| DMARC | TXT | `_dmarc` | Resend suggests `v=DMARC1; p=none;` | Yes, but see below |
| Click tracking | CNAME | `links` | `links2.resend-dns.com` | **No: tracking stays off** (see below) |

## Decisions the Planner proposes (confirm with the Owner)

1. **Turn off click and open tracking in Resend, and don't add the `links` record.**
   - Click tracking rewrites every link through a third-party domain, including **one-time invite and password-reset links**. That leaks those tokens to the tracking service and makes the links look suspicious to spam filters.
   - Open tracking adds a tracking pixel to emails sent to parents and staff, which is unnecessary personal data processing.
2. **Set DMARC in stages:**
   - **Start:** `v=DMARC1; p=none; rua=mailto:<reports mailbox>` to collect reports.
   - **After 2–4 weeks of clean reports:** move to `p=quarantine`.
   - **Then:** move to `p=reject`.
   - The reports mailbox is an **open point for the Owner** (e.g. `dmarc@oramadigital.dev`, or a free DMARC report service).
3. **Existing records.** If any of these records are added by hand before Phase 3 (to verify early), OpenTofu must **import** them rather than create duplicates.
