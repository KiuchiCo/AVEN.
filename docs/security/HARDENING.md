# AVEN. hardening guide (network, hosting and operations)

The application cannot be its own network firewall. This guide covers what has to sit around it in production, and what is already built in. It goes with `deploy/nginx.example.conf`, `docker-compose.production.example.yml`, `.env.production.example` and `docs/release/OWNER-ACTIONS.md`. It was written during the December 2026 security review (`docs/security/SECURITY-REVIEW.md`).

Nothing here makes the service "hack proof". It narrows what an attacker can reach and how fast they can try things, and makes problems visible sooner.

## 1. Shape of a production deployment

```
internet ──443──> CDN/WAF (optional) ──> nginx (TLS, rate limits) ──> web :3000 ─┐
                                                          └──────────> api :4000 <┘  (web → api on the private network, API_INTERNAL_URL)
                                                                         │
                                                                   PostgreSQL :5432 (private network only)
```

- Only nginx (or the CDN in front of it) listens on the internet, on 80 (redirect only) and 443.
- `api` and `web` are `expose`d to the compose network and never `ports`-published. PostgreSQL has no published port at all. The development `docker-compose.yml` binds Postgres to `127.0.0.1` only.
- The web server calls the API directly on the private network (`API_INTERNAL_URL=http://api:4000/api/v1`) and passes on each visitor's address. Without this, every server-side call (sign-in bootstrap, shared-link pages) reaches the API as the web server's address. The API's per-address limits would then count all visitors together, and one person could lock everyone out of share links. This was a finding of the review, fixed in `99eec63`.
- `TRUST_PROXY=1` on the API: it trusts exactly one hop, which is nginx for browser calls and the web server for server-side calls. Both overwrite `X-Forwarded-For`, so a client cannot choose its own address. **This only holds while nothing else can reach the api and web ports.** If either is ever reachable directly, a client could set its own address and get fresh allowances.

## 2. What the reference nginx file does

`deploy/nginx.example.conf` (review it, replace the example names and run `nginx -t`; it has not been run through nginx yet):

| Area | Setting |
|---|---|
| TLS | TLS 1.2 and 1.3, Mozilla "intermediate" ciphers, no session tickets, HSTS 180 days with subdomains (the same value the API and web app send). Requests that name none of our hosts are refused at the handshake. |
| Rate limits (per client address) | API in general 20/s (burst 80); live typing 60/s; signed-out secret-bearing paths (share links, invitations, client-space invitations, workflow webhooks) 2/s (burst 30); contact form and browser error reports 10/min; web pages 30/s; sign-in pages 5/s. Answers 429. |
| Connections | At most 100 in flight per address (under HTTP/2 every request in flight counts). |
| Internal callers | Only this host (loopback) is exempt by default. Add the container range only if the web server must reach the API through nginx, and never behind a load balancer without `real_ip` (every visitor would then look internal and be exempt). |
| Timeouts | Headers 10 s, body 20 s between reads, ordinary API answers 120 s, account export and deletion 300 s, assistant streams 300 s, live update streams 3600 s (the API ends them earlier and the browser reconnects). |
| Body sizes | Web 1 MB; API 5 MB (the API refuses over 4 MB itself); uploads 64 MB on the upload route only (keep it at or above `MAX_UPLOAD_BYTES`); contact and telemetry 64 KB. |
| Paths | API host: only `/api/v1/` is forwarded. Web host: dotfiles and `*.map` are refused. `/api/v1/metrics` and `/api/v1/health/ready` are only reachable from the private range. |
| Logs | Access log format `aven_safe`: the secret part of share, invitation and webhook paths is masked and the query string is never written. |

The API keeps its own limits behind this: a global 600 per minute per address (IPv6 counted per /64), stricter per-route limits (AI 90/min, exports, uploads, invitations, contact), a per-address lockout after 30 wrong share links in 10 minutes, a per-person cap on live streams and assistant runs, and AI credit budgets. nginx counts each IPv6 address on its own; if you see abuse from rotating IPv6 addresses, do the /64 grouping at the CDN.

## 3. Behind a CDN, WAF or cloud load balancer

If a CDN (Cloudflare, Fastly, CloudFront, ...) or a cloud load balancer (AWS ALB/NLB with proxy protocol, GCP, Azure ...) is put in front of nginx:

1. Restore the real client address in nginx with `real_ip_header` (`CF-Connecting-IP`, `X-Forwarded-For`, `proxy_protocol` ...) and `set_real_ip_from` for **only** the CDN's published ranges or the load balancer's subnet. Without this, every visitor has the load balancer's address: all of them share one allowance, and the address passed to the API is the load balancer's. Then `$remote_addr`, which the rate limits and the forwarded header use, is the visitor again.
2. Refuse connections to nginx that do not come from the CDN or load balancer (host firewall or security group), or anyone can bypass the CDN rules.
3. Keep `TRUST_PROXY=1` on the API: the API still sees one hop (nginx or web).
4. Suggested CDN rules, in addition to nginx: rate limit `/api/v1/shared/`, `/api/v1/invitations/`, `/api/v1/hooks/`, `/api/v1/contact` and `/sign-in` per IP (and per IPv6 /64); a managed bot and "known bad" rule set in log-only mode first; block countries only if you have a reason to; cache nothing under `/api/` (the API sends `Cache-Control: private, no-store`).

## 4. Database

- PostgreSQL 17, managed if possible, `sslmode=require` in `DATABASE_URL`, a long random password, no development password (the API refuses the known ones).
- Network: reachable only from the api and migrate containers (security group or `pg_hba.conf`). Never `0.0.0.0/0`.
- Separate roles if the provider allows it: a migration role that owns the schema, and an application role with data rights only. (Today one role does both; see "Needs the owner".)
- Backups: `scripts/backup.sh` encrypted with `BACKUP_GPG_RECIPIENT`, copied off-site by `OFFSITE_COMMAND`, restore drill every quarter (`OWNER-ACTIONS.md` item 7). Backups hold everyone's private data: keep the decryption key off the host and limit who can read the bucket.

## 5. Secrets

- Only in the host's secret store and `.env.production` on the server (mode 600, owned by the deploy user). Never in images: `.dockerignore` excludes `.env*` and `.git`, and the web image only takes the public `NEXT_PUBLIC_*` values as build arguments.
- `npm run check:env -- .env.production` checks a file and prints names, never values.
- `node scripts/secret-scan.mjs history` runs in CI over every line ever committed; it found nothing in this review.
- Rotation: `TOKEN_ENCRYPTION_KEY` protects stored calendar tokens (AES-256-GCM); rotate it with the re-encrypt script (`token-reencrypt-script` test). Rotate `METRICS_TOKEN`, `CLERK_SECRET_KEY`, `STRIPE_*`, `EMAIL_API_KEY` and AI keys on staff changes and at least yearly. Revoke workspace API keys that are no longer used (they are stored as hashes; a lost key cannot be recovered, only replaced).

## 6. Containers and host

- Images run as the unprivileged `node` user. The compose example adds `read_only` (api), `no-new-privileges` and `cap_drop: ALL`.
- Pin base images by digest in real use (the files use tags).
- Keep the host patched; enable unattended security updates; SSH by key only, from an allow-listed address or a bastion; no password login.
- Host firewall: allow 80 and 443 (from the CDN only, if there is one) and SSH from the admin range; deny the rest.

## 7. Monitoring and alerts

- Error tracking (`ERROR_TRACKING_DSN`): reports are scrubbed of tokens and tenant text.
- Scrape `/api/v1/metrics` with `METRICS_TOKEN` from the private network. Alert on: `rate_limit_rejections_total` rising fast (a flood or a guessing run), `auth_failures_total` spikes, `rate_limit_store_failures_total` above zero, 5xx rate, job health failures in `/api/v1/health/ready`.
- Keep nginx access logs (format `aven_safe`) 30 to 90 days and the API's JSON logs for the same period; both are free of tokens and query strings by design.

## 8. Operator checklist

- [ ] Only 80/443 reachable from the internet; api, web and Postgres ports not published.
- [ ] `API_INTERNAL_URL` set on web; `TRUST_PROXY=1` on the API; `RATE_LIMIT_STORE=postgres` and `REALTIME_BUS=postgres`.
- [ ] `nginx -t` passes with the hardened example; the `geo` range matches the container network; HSTS tested over https.
- [ ] CDN in front (optional): `set_real_ip_from` limited to its ranges; origin refuses everything else.
- [ ] Database: private network only, TLS, strong password, encrypted off-site backups with a tested restore.
- [ ] Secrets only in the secret store / `.env.production`; `check:env` reports no ERROR.
- [ ] Metrics and readiness reachable only from the private network; alerts set up for the signals above.
- [ ] Clerk production instance settings done (below).

## Needs the owner

These need an account, a decision or outside setup, so they were not changed in code:

1. **Clerk production settings:** keep the default short session-token lifetime (60 s); do not create long-lived JWT templates for this app. Set the allowed redirect origins to the app domain only, so `redirect_url` on the sign-in pages cannot send people elsewhere. Turn on email verification (the API refuses unverified emails), bot protection on sign-up, and decide on MFA for owners and administrators. Enable session revocation on password change.
2. **CDN/WAF:** whether to use one, and which rules (section 3).
3. **Free-plan abuse policy:** each workspace has its own AI credits and storage allowance. The review capped how many workspaces one person may own at 20 (`MAX_OWNED_WORKSPACES` in `apps/api/src/auth/auth.service.ts`). Choose the number. Also decide whether free AI credits should be pooled per person instead of per workspace, because deleting and recreating workspaces, or using several accounts, still multiplies them.
4. **HSTS preload:** only once every subdomain of the domain is https-only; it is hard to undo.
5. **Database roles:** split migration and application roles if the provider supports it.
6. **Key rotation schedule** for the secrets in section 5, and who holds them.
7. **Desktop app dependency:** `electron-updater` pulls a `semver` version with a moderate ReDoS advisory (GHSA-rfgr-cjwv-66j6). It only parses version strings from your own update feed, so the risk is low. The `npm audit fix --force` suggestion is a breaking downgrade; an `overrides` entry for `semver` under `electron-updater` is the safer route when the desktop app is next released.
8. **Backups and retention:** where backups live, who can read them, and how long deleted accounts stay in them (`OWNER-ACTIONS.md` items 7 and 14).
