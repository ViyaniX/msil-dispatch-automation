# TLI MSIL Digital on Cloudflare

## Architecture

Cloudflare Pages serves the static Next.js frontend in `out/`. The [Pages Function](https://developers.cloudflare.com/pages/functions/get-started/) in `functions/api/cns.ts` runs the CNS backend at `POST /api/cns` on the same hostname. It uses the shared import, validation, reconciliation and change rules. [Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security) provides phone authentication, PostgreSQL, row-level security and transactional SQL functions. The browser also calls Supabase for its own membership, team management, grants and historical lookup. The Cloudflare setup does not require deploying a separate Supabase Edge Function.

The hosted system starts with a separate database. Local usernames, passwords, spreadsheets, sessions and SQLite records stay on the workstation. Use synthetic fixtures until the organization approves hosting and migration. Do not publish the project directory as static assets.

## 1. Prepare a private staging environment

1. Use a company-controlled private Git repository. Check `git status --short` and review the staged file list before any push. Exclude `.env*` except `.env.example`, `.dev.vars*`, `data/`, `private-data/`, customer files, logs, credentials, backups and test outputs. No customer data is required for a build.
2. Pick a dedicated Pages staging hostname and a separate staging Supabase project. The example below uses `https://tli-msil-stage.pages.dev`. Use your actual assigned origin with HTTPS and no trailing slash. Each environment allows one origin. Do not share production secrets with branch previews.
3. Use Node 24 with npm and the committed lockfile. From the folder containing `package.json`, verify the local app in PowerShell.

```powershell
npm ci
npm run lint
npm run typecheck
npm test -- --no-file-parallelism --testTimeout=30000
npm run build
npm run test:e2e
```

## 2. Prepare Supabase

Create an organization-approved Supabase project in the approved region. Keep the public API URL, publishable key and a separate server secret in their appropriate locations. See [Supabase key types](https://supabase.com/docs/guides/getting-started/api-keys).

Apply all files in `supabase/migrations/` in ascending filename order through `20261222060000_cns_erp_shared_numbers.sql`. Use a linked Supabase CLI project after reviewing [migration deployment](https://supabase.com/docs/guides/deployment/database-migrations). On an existing installation back up first and apply only outstanding migrations. Stop on any error. The latest migration permits shared ERP numbers across distinct trip and customer records while retaining a unique index for manual entries.

```powershell
supabase login
supabase link --project-ref <your-project-ref>
supabase migration list
supabase db push --dry-run
# Only after authorization and review of the target and pending migrations
supabase db push
```

Replace the project reference placeholder before running these commands. Use `supabase init` first if the CLI requests a local config. Keep schema changes under migration control. For an SQL Editor-only setup on a new database, run each file in order and maintain a private migration record. Reconcile migration history before switching to the CLI.

Enable [phone OTP](https://supabase.com/docs/guides/auth/phone-login) and configure the approved SMS provider. Disable public sign-up, anonymous sign-ins and other sign-in providers. Set the site URL to the portal origin, limit redirect URLs and configure SMS rate limits. Authorize SMS spending separately. Test numbers and fixed codes belong only in an isolated staging project.

Create a verified phone account through the trusted Supabase administrator workflow. Copy its Auth UUID. Run the following once in the SQL Editor after replacing both placeholders. Retain the returned organization UUID.

```sql
with org as (
  insert into public.organizations(name) values ('<approved organization name>') returning id
)
insert into public.memberships(org_id,user_id,role)
select id, '<verified Auth UUID>'::uuid, 'Admin' from org returning org_id;
```

Create other authorized members privately in Auth and add each membership with the correct organization UUID and least-privileged role. Use **My account → Team roles** for subsequent changes. Grant Operations import permissions separately in **CNS Data Import**. Disable departed users in both Auth and the membership directory.

## 3. Configure Cloudflare Pages

In Workers & Pages, create a Pages application through Git integration and select the private repository. Use the project folder containing `functions/` and `package.json` as the root. Choose no framework preset. Use [Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) with build command **npm run build:cloudflare** and output **out**. This guide uses dashboard settings. Leave `wrangler.example.toml` as a reference unless you explicitly switch to [Wrangler-managed configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/). A file-only upload omits the API.

In Settings → Variables and Secrets, set these values for the intended environment before building. Make the public values available to the build and runtime. Use [encrypted secret bindings](https://developers.cloudflare.com/pages/functions/bindings/) for the database secret. Verify these bindings after the first deployment. If using Wrangler configuration to manage variables, keep non-secret values in the correct environment and secrets in the dashboard or secret manager.

| Name | Value | Visibility |
|---|---|---|
| NODE_VERSION | 24 | Build |
| NEXT_PUBLIC_AUTH_MODE | supabase | Public |
| NEXT_PUBLIC_CNS_BACKEND | cloudflare | Public |
| NEXT_PUBLIC_SUPABASE_URL | https://your-project-ref.supabase.co | Public |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | Project publishable key, or legacy anon key | Public |
| NEXT_PUBLIC_TLI_ORG_ID | The organization UUID returned above | Public identifier |
| TLI_ORIGIN | Exact HTTPS address of the Pages site or custom domain | Runtime |
| TLI_DB_SECRET | Dedicated Supabase secret key, or legacy service_role key | Encrypted runtime secret only |

Never add the secret to a NEXT_PUBLIC variable, build argument, Git file, screenshot or chat. Use a dedicated project and rotate the server key after any suspected exposure. Leave LOCAL_PILOT unset. Do not copy local SMS or password configuration. Changes to public variables require a rebuild. For a custom domain, update TLI_ORIGIN and Supabase Site URL together and redeploy.

The build checks the public configuration, exports the application and generates `out/_headers` with script hashes and `out/_routes.json` for the API. Disable HTML rewriting, script injection and Rocket Loader on this application. Modified scripts can invalidate the [content security policy](https://developers.cloudflare.com/pages/configuration/headers/). Do not cache API responses. Configure Cloudflare rate limits for /api/cns appropriate to actual traffic. Avoid logging request bodies, tokens or customer records.

## 4. Verify before release

After authorization, deploy staging through the connected branch. First use only synthetic data. Verify the real URL on desktop and mobile.

- Confirm HTTPS, the expected application name, SMS sign-in and sign-out. Unregistered users cannot self-register.
- Check that `/api/cns` returns JSON for the authenticated read, the response is marked no-store and the browser sends no privileged key. A direct GET must be rejected. A response containing HTML indicates missing Function routing. A 503 may indicate missing runtime settings. A 403 can indicate an origin mismatch, inactive membership or missing permission.
- Verify disabled and cross-organization users are denied. Test Management read-only access, Operations grants, Admin changes, Billing and Accounting separately.
- Import a small synthetic monthly report, add matching TVPFret, create CNS, preview ERP and export Excel. Check reload, duplicate imports, skipped rows and conflicting revisions. Confirm an eligible record with no deadline saves. Test a large representative synthetic workbook and concurrent users before choosing a plan.
- Verify the initial backup and restore on an isolated project. Agree on retention, recovery objectives, access reviews, monitoring and an operator acceptance checklist before approving customer data. To roll back a frontend or Function deployment, restore a known-good Pages deployment with compatible public variables. Database rollback requires a separately tested migration or restore.

## Capacity and cost

[Pages Functions](https://developers.cloudflare.com/pages/functions/pricing/) share the Workers Free quota of 100,000 requests per day. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) currently list 10 ms of CPU per free invocation and 128 MB of memory. [Supabase pricing](https://supabase.com/pricing) lists 500 MB of database space on Free. Recheck these limits before launch. SMS providers can charge separately.

The backend currently reads the organization workspace into memory, compares records and returns the updated workspace. Revisions add history. The local 25 MB file and 40 MB request limits do not guarantee that large imports fit hosted CPU or memory limits. Split by complete trips and measure resource usage. If normal workloads exceed the limits, keep production blocked until batching, database-side processing or an approved alternative is available. No paid plan is enabled by this repository.

## Optional backend alternative

For a Supabase Edge Function deployment instead, set NEXT_PUBLIC_CNS_BACKEND=edge and use a separate static build with `npm run build`. Deploy `supabase/functions/cns-workspace` with JWT verification and set TLI_ORIGIN and TLI_ORG_ID in its runtime. The same request handler uses the project-provided Supabase keys. Configure equivalent security headers for that host. The Pages build command above is specifically for the Cloudflare backend.
