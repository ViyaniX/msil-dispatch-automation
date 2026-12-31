# Staged hosted CNS cutover

**Do not enable live mail merely because the code builds.** The Microsoft 365 standard OneDrive for Business "Upload file from URL" action successfully imported the hosted portal's public test logo into business OneDrive on 27 December IST. No actual CNS data was transferred or emailed in that test. The existing Outlook sender and production flows remain unchanged. The HTTP request trigger requires separate licensing/tenant permissions; this design uses the verified standard connector instead.

## 1. Restore the local CNS workspace to an empty cloud organization

This is a one-time migration, not bidirectional synchronization. Stop local editing and local email sending only at the agreed cutover, back up the full local access database privately, verify SQLite integrity on the backup, and do a dry-run inventory.

From the local project folder, Node 24:
```powershell
node scripts/migrate-local-cns.mjs
```

Apply the two new SQL migrations in filename order after validating them on an isolated test database. The restore RPC is service-role only and refuses to overwrite an existing hosted CNS workspace, or a previously initialized online mail baseline. It stages small batches, validates totals, inserts the four CNS tables in a single database transaction, keeps their original versions and timestamps, and deletes staging rows after successful commit. The cloud admin UUID is used as the database audit actor for imported history; the original local actor is retained within each migrated log. It does not migrate passwords, users, sessions, local import grants, local Outlook config or old OneDrive mail files. Legacy operations.json/operations.db, external dispatch-history files, and independently stored trip reports are outside this CNS restore scope and require a separate mapped migration. The local backup remains intact.

Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_TLI_ORG_ID, TLI_MIGRATION_ADMIN_ID (active cloud Admin Auth UUID) and TLI_DB_SECRET using your approved local secret manager/environment. Never commit these credentials, print the server secret or send it in chat. The script validates the destination and only opens the local database read-only. Confirm completed backup and exclusive cutover at the prompt.
```powershell
node scripts/migrate-local-cns.mjs --apply
```
If an upload fails, retain the displayed migration run ID in the local console and set TLI_MIGRATION_RUN_ID to that ID before retrying the unchanged snapshot. Do not retry with changed local records. Staging has no effect on the hosted CNS register until finalization; if abandoning a staging run, the authorized DBA must call cns_local_migrate with op=abort for that run. Do not delete a completed run to rerun it. Confirm all-month requirements, created/matched counts, dispatch details, workbook results and history on the hosted portal before releasing for operations. Free-tier database space must cover both staging and final rows during import. If it cannot, stop and review capacity.

## 2. Deploy Edge Function (not the Pages worker)

The Edge Function generates the monthly and FY Excel workbooks server-side. The free Cloudflare Pages Functions CPU budget is not appropriate for large Excel workloads. Deploy the checked-in `supabase/functions/cns-online-mail` with its Deno import map, using the organization's linked project and Supabase CLI. Gateway JWT verification must be disabled for this *one* function because the standard OneDrive URL connector cannot supply an Auth JWT; the function independently requires a verified active Admin via cns_rights for every portal operation, or a dedicated 256-bit random pull capability for the flow. Keep the rest of the project's auth configuration unchanged.

```powershell
supabase functions deploy cns-online-mail --no-verify-jwt
```

Provide the Edge Function's TLI_ORIGIN (exact custom portal origin), TLI_ORG_ID, TLI_ONLINE_MAIL_SENDER (same official Outlook connection), and TLI_ONLINE_MAIL_PULL_SECRET (64 random hex chars; dedicated, revocable secret). Set TLI_ONLINE_MAIL_LIVE=0 until synthetic end-to-end testing and approved cutover. Use isolated synthetic environment for sending tests. Use Supabase-managed service role and anon secrets; never add them to frontend variables or URLs. Keep all URL capabilities in approved secret storage, not GitHub, browser history, or chat. The standard connector uses URL-only authentication; verify the organization permits a capability URL in its connector and request logs, use secure inputs and outputs on all sensitive flow actions, and rotate the pull capability after tests or any suspected exposure. If an organization requires header-based authentication or disallows capability URLs, stop and obtain an approved alternative rather than exposing report data.

The portal route is Admin-only, with To/Cc, auto ON/OFF, and manual queue. First settings save must be after migration: it takes the current cloud revision as a baseline. Only a blank-to-issued transition following that baseline can qualify, and only current ERP-matched active records. Report body and attachment names reuse the approved template; files contain no freight amounts. Unique item ledger key is [trip, ERP code, CNS number]. Failed or uncertain items remain held for review, not silently resent.

## 3. New Standard Power Automate hosted pull flow

Keep the existing `TLI MSIL - CNS Mail Automation` file-created Outlook sender and its serialized durable delivery claim intact. Set the local-only scheduled draft flow OFF at the final verified cutover, and do not let the local portal write Pending or Scheduled mail files afterward. Retain Sent/Failed/Processing history. Create a separate serialized cloud recurrence (every 5 minutes; shorter only if the existing license allows and capacity is tested). Use a private isolated OnlineInbox folder. Do not upload directly into Pending.

1. OneDrive for Business **Upload file from URL**, source = privately configured function endpoint with query action=pull and key=the dedicated pull capability; destination is a unique per-run JSON path under OnlineInbox. Verify the download succeeded by reading the exact new file (no stale file reuse).
2. Get file content, parse the existing sender-compatible payload. Empty itemKeys means idle; no message. Validate exact UUID batchId and receipt, expected subject, recipients and attachments. Suppress sensitive action input/output logging.
3. For nonempty payload, look for the exact existing `Sent/MSIL_CNS_[batchId].json` and `Failed/MSIL_CNS_[batchId].json`. Verify the archived batch ID. If found, request the protected receipt acknowledgement endpoint using Upload file from URL to a unique harmless acknowledgement file under OnlineInbox; action=receipt, dedicated key, exact batch, receipt token and status = Sent or Review required. The receipt is idempotent; the database deletes the stored package but keeps item keys.
4. Otherwise, only release if manual=true or enabled=true and the current IST time is 09:00–09:30 or 17:30–18:00 (the existing Power Automate release condition must also be updated and tested before enabling the morning window) with dueDate reached. Check the permanent Processing claim exactly as in CNS-CLOUD-MAIL.md, proceed only on genuine 404, create claim first, then create a **new** `Pending/MSIL_CNS_[batchId].json` containing the exact validated package. Never auto-retry uncertain sends. A subsequent pull returns the *same* reserved batch until its exact receipt is acknowledged. If claim exists with neither Sent nor Failed archive, hold for investigation. Never delete claims to clear a stuck batch.
5. Delete only the unique temporary OnlineInbox transfer/ack files after a verified result. Do not delete durable claims or archives. Keep the flow on the existing authorized business OneDrive/Outlook connections.

No guarantee of instant manual delivery on the free plan: portal manual requests wait for the next cloud recurrence and connector processing, not a desktop PC. No premium trigger or paid plan was purchased. A claimed queued message cannot be recalled by turning Auto Mail off; stop new automatic batches and review the outstanding claim.

## Release gates

- Full app lint, typecheck, test and hosted build; SQL migrations tested on isolated PostgreSQL; Edge deployment and resource benchmarking at representative FY volume; verify unauthorized callers receive no operational data.
- Synthetic manual and scheduled test to the operator only: repeated pulls and manual clicks, simultaneous requests, no-new-data day, ERP mismatch, missing receipts, valid XLSX opened, no freight, and actual Outlook archive.
- Review OneDrive/Power Automate run history and capability URL logging policy. Confirm the original Outlook sender and recipient list. Verify old local queue has no undispatched claims; disable local mail and old local draft flow before production activation.
- Actual local migration, count reconciliation, mobile/desktop user acceptance, then configure and turn on online mail. No real data should enter a test environment.

At the initial staging milestone, only Node syntax checks, synthetic template and dry-run inventory checks have passed; full dependency installation, SQL execution, Edge runtime, flow wiring, production migration, and live activation remain pending.

### Online administrator login option

After applying `20261227012000_cns_migration_admin.sql`, the workstation does not need a service secret. The authenticated wrapper resolves the active Admin via the existing workspace_role policy and restricts the migration to that organization and original migration actor. The script still refuses to overwrite a nonempty CNS target. With Node 24 and PowerShell, stop the local server and run in the project root:

```powershell
\.\\scripts\\migrate-local-cns.ps1 -ProjectUrl 'https://your-project-ref.supabase.co' -PublishableKey 'your-public-publishable-key'
```

The launcher privately prompts for the existing online username/password and removes the password from the child process environment after use. On apply, it generates and integrity-checks a private local SQLite backup before transferring any operational data. Do not upload the backup or expose credentials. Keep it under the ignored local data directory. Review the migration count summary and type MIGRATE only after confirming the target. The authenticated wrapper can be revoked after successful migration.

