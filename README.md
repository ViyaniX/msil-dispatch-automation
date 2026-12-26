# TLI MSIL Digital

Open **Productivity → CNS Management → Dispatch Data** for fiscal April through today. Dispatch tools provides monthly reports, source files and field review. See the [monthly workflow and rollout notes](docs/MONTHLY-DISPATCH.md).

The portal opens on **CNS Productivity Dashboard** with Dispatch Date selected.

Open **Productivity → CNS Management** for the dashboard, CNS Created Data Update, Mismatch Report, Reports & Export, CNS Email Reporting, CNS Data Import and Dispatch Data. An administrator can assign roles from My account and grant import access in CNS Data Import. Committing **ERP Query Details** fills uniquely matched pending CNS entries and reconciles saved entries in one step. A clean local installation starts empty.

See the [operator guide and source mapping](docs/CNS-MANAGEMENT.md) and [implementation status](docs/STATUS.md).

## Larger report uploads

In CNS Data Import, choose the source and select the original file. HTML-formatted XLS downloads work directly. Files up to 25 MB and pastes up to 5,000,000 characters are supported with [sheet and request limits](docs/CNS-MANAGEMENT.md#import-capacity). Review the row count and column assignments before committing.

## Next.js development

Install Node.js 24 LTS with npm and Git. Run these commands in PowerShell from the project folder.

```powershell
npm ci
npm run dev
```

Open [the workspace](http://127.0.0.1:3000). CNS uses the existing accounts database. Historical trip lookup is optional. A fresh installation needs no dispatch file.

## Local admin and user login

This workstation is set up for local username and password sign-in. Open [the app](http://127.0.0.1:3000) and use the initial passwords in `data/access/local-logins.txt`. Keep the file private. The two usernames are `admin` (Admin) and `user` (Management, read-only). Only share a person's own initial credentials through a private channel. Both users can change their password under **My account → Change password**. This signs out all sessions for that account. Delete the initial credentials file after both passwords have been changed.

Admins can use **My account → Team roles** to change the second user's role, disable access, reset another user's password or add a new account using a work email and password. New members sign in using their work email. Local passwords must be at least 12 characters. Five failed sign-in attempts lock the username for up to 15 minutes.

On a fresh installation only, set `TLI_LOCAL_LOGIN=password` in the private `.env.local` and run `npm run setup:local` once before starting the app. The setup script requires an empty database or exactly one enabled administrator. It preserves the existing administrator identity, generates new credentials and refuses to overwrite existing logins. Keep the account folder out of Git and restrict access to the Windows operator. This local mode works in both launchers and is independent of hosted authentication.

## Optional SMS login and role settings

Set `TLI_LOCAL_LOGIN=sms` and restart to switch the local pilot to SMS. This mode requires an approved [Twilio Verify service](https://www.twilio.com/docs/verify/api/verification) configured for six-digit SMS codes. The application has no universal code or password fallback. Sending a code shares the phone number with the provider and may incur charges. Configure only with approval.

1. Copy `.env.example` to `.env.local` if you have no local configuration. Keep `NEXT_PUBLIC_AUTH_MODE=local`. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID` privately. Never add a public prefix to these fields or send credentials in chat.
2. Set `TLI_ADMIN_EMAIL` to an existing enabled administrator's exact work email, or the first administrator's email for a new database. Set `TLI_ADMIN_PHONE` to that administrator's mobile in international format, including +91 for India. The initial binding is made on the first SMS request. Changing these variables later cannot override an existing binding.

## Windows launcher

Run START.bat to use the local Flask launcher on port 8050 with Python and Node 24. Rebuild with npm run build before opening a previously built installation. The Next development server uses data/operations.json for optional historical matching. The Flask launcher reads operations.db when present. Both use the same CNS records and users. Use the launcher that holds your historical trips.

## Verification

Run npm run lint, npm run typecheck, npm test, npm run build and npm run test:e2e. Playwright uses Chrome and a Python static server on port 4183 with synthetic data. For a hosted build, set the public Supabase variables before building. Keep private customer reports, backups, account data and credentials outside source control.

## Hosted configuration

Follow the [Cloudflare deployment guide](docs/CLOUDFLARE.md) for the Pages frontend, Pages Functions backend, Supabase database, verified phone login, access controls and staged acceptance tests. Use **npm run build:cloudflare** for the documented hosted setup. The local launcher continues to use **npm run build**.

For the offline hosted browser test, build with the following synthetic public settings in a separate PowerShell window. No cloud credentials are needed. Close the window after testing and run `npm run build` in the original local environment to restore the Flask assets.

```powershell
$env:NEXT_PUBLIC_AUTH_MODE='supabase'
$env:NEXT_PUBLIC_CNS_BACKEND='cloudflare'
$env:NEXT_PUBLIC_SUPABASE_URL='https://project.example.org'
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY='sb_publishable_fixture'
$env:NEXT_PUBLIC_TLI_ORG_ID='10000000-0000-4000-8000-000000000001'
$env:TLI_CF_TEST='1'
npm run build:cloudflare
npm run test:e2e
```
