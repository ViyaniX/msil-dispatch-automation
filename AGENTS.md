# AGENTS.md — TLI MSIL Digital Operations Platform V2.0

## Mission and execution protocol
Build a secure, automation-first, production-oriented dispatch operations web platform for Transystem Logistics International Pvt. Ltd. (TLI), customer MSIL. Target a tested hosted MVP by Saturday 19 December 2026; do not claim full production readiness until acceptance gates pass. Work in incremental commits. Inspect the repository and source fixtures first; preserve existing work. Maintain `docs/STATUS.md` with completed tasks, test evidence, blockers and next steps. Implement actual working features, not placeholder buttons or hardcoded dashboard totals. Run lint, typecheck, tests and build after each milestone. Ask only for genuinely blocking business decisions; use safe defaults and document them. Never silently invent operational data. Do not deploy or transfer real customer data without authorization.

## Stack and architecture
- Next.js App Router + TypeScript strict, static export (`output: 'export'`), React, Tailwind CSS, shadcn/ui, Lucide, Apache ECharts, Framer Motion (respect reduced motion).
- TanStack Table/Query, Zustand for transient UI state, React Hook Form + Zod. Use compatible pinned dependencies and lockfile; avoid unnecessary packages.
- Supabase Auth + PostgreSQL + RLS; browser uses publishable/anon key only. Privileged transactions via carefully permissioned SQL RPC or Supabase Edge Functions. Never expose service-role keys. No Next server actions, runtime SSR, API routes or middleware requiring a server in the static deployment. Use fixed routes with query parameters for dynamic records.
- SheetJS for workbook parsing; HTML table parsing for legacy MSIL exports; ExcelJS for export; jsPDF or print CSS for PDF. Vitest and Playwright. GitHub private repo, Cloudflare Pages static output `out/`. Free-tier target, not guaranteed SLA or perpetual pricing.
- Existing Python/SQLite pilot ZIP is a reference only; reuse validated business logic, not its deployment architecture. Do not commit its seed data.

## Local source fixtures (private, read-only)
User should place originals under `private-data/` (gitignored). Never modify originals or publish them in frontend assets, logs, tests or Git. Use synthetic anonymized fixtures for CI.
1. `MSIL Dispatch Details FY 26-27(2).xlsx`: ONLY first three sheets: `Dashboard`, `TLI Dispatch 26-27(BID)`, `TLI Dispatch 26-27(TVP-B)`.
2. `BID.xls`: MSIL primary master, HTML table masquerading as XLS, 74 rows observed.
3. `TVPB....xls`: MSIL secondary master, same format, 144 rows observed.
4. Optional `image(1).webp` and `image.webp`: SOB screenshot references, not machine-readable production feeds. Actual BID/TVPB SOB exports pending.
5. Optional `TLI_MSIL_Dispatch_Platform.zip`: prior local pilot, inspect only if useful.
Historical workbook BID has 1,656 physical data rows; TVPB worksheet advertises 1,048,576 rows due to formatting; do not iterate the full rectangular used range blindly. Scan actual populated cells/stream rows, skip genuinely empty rows, retain source row references. Historical blank VIN and merged/group-level fields exist; inspect merges and distinguish missing values from group-level values. Do not assume every physical row is a unique CBU or forward-fill blindly. Produce reconciliation report before migration.

## Exact observed source headers
BID internal: `S.No`, `Month`, `Year`, `Invoice_Date`, `Dispatch_Date`, `Dispatched_From`, `Consigner`, `Consignee`, `Load No`, `Trip No`, `CNS_Date`, `CNS_Number`, `Carrier_No`, `CBU's Count`, `VIN_Number`, `Sales_Model`, `Engine No`, `Dealer_Name`, `Destination_City`, `Exclusive Group`, `DATE OF DELIVERY AS PER TT`, `Remarks`.
TVPB internal: same order except `Sl.No` instead of `S.No` and `SEC_TPT_FRET` immediately before `Remarks`.
Both master files: `S.No`, `Dealer`, `For`, `Dealer Name`, `Load No`, `Trip No`, `Regn No`, `Invoice Date`, `Destination City`, `ROUTE`, `Exclusive Group`, `MODE`, `DATE OF DELIVERY AS PER TT`, `DATE OF DELIVERY AS PER TAT`, `TRIP FREIGHT`, `DUIC NO`, `GR Number`, `Engine No`, `VIN Number`, `Sales Model`, `Production Model`, `INVOICE NO.`.
Map matching names explicitly: Regn No -> Carrier_No, VIN Number -> VIN_Number, Sales Model -> Sales_Model, Dealer Name -> Dealer_Name, Destination City -> Destination_City, Invoice Date -> Invoice_Date. Preserve all other master fields separately. Never assume TRIP FREIGHT equals SEC_TPT_FRET or GR Number equals CNS_Number. Consigner/Consignee mappings require confirmation; suggest dealer name for consignee only after review. Serial number generated on export. Preserve identifier strings, leading zeros, original raw values and source provenance. Parse DD-MMM-YYYY and Excel serial dates explicitly; use date-only ISO values and Asia/Kolkata for operational timestamps. Month/year/FY reporting basis must be explicit (dispatch vs invoice); FY April–March.

## Confirmed business rules
- BID origin = Primary; TVPB origin = Secondary. BID group TVPN or TVPB = Stockyard subtype. Remaining known groups proposed Dealer subtype; unknown groups go to review, not silently classified.
- VIN is the user-confirmed duplicate identifier within applicable dispatch records. Use normalized VIN (trim, uppercase) + cluster uniqueness for valid VINs; flag cross-cluster matches for review, do not automatically discard. Historical missing VINs retain surrogate IDs and review state. Do not fabricate VINs.
- BID invoice date equals dispatch date about 90% of the time: default new dispatch date to invoice date, mark provisional until confirmed; allow correction. TVPB dispatch date stays blank until manually/bulk confirmed. Never overwrite historical dispatch dates, CNS, remarks or freight on reimport.
- CNS grouping unresolved: support explicit selected-row bulk updates, preview affected VINs, permit individual CNS. Do not infer same CNS per carrier/trip. Actual master sample shows multiple Trip Nos within one Load No; never equate carrier, trip and load blindly. Count unique confirmed CBU rows, not sum repeated load counts. Group-level counts and historical layout need reconciliation.
- Official SOB and internal actual dispatch are distinct metrics. Do not calculate official target from TLI dispatch volume. Stockyard groups appear in official SOB; allow effective-dated eligibility configuration, not blanket exclusion. Unknown eligibility stays pending.

## SOB configuration
Transport code T335. BID company BANGALORE-E; TVPB company BNGR. Percent values are percentage points (0.2 means 0.2%, not 20%). Effective-dated configuration:
| Cluster | Group | Subtype | SOB % | Reference target | Reference achievement |
|---|---|---|---:|---:|---:|
| BID | TVPN | Stockyard | 1.7 | 18 | 20 |
| BID | KT | Dealer* | 8.4 | 1 | 6 |
| BID | TVPB | Stockyard | 4.2 | 27 | 35 |
| BID | GUJ | Dealer* | 3.1 | 13 | 13 |
| BID | PUNE | Dealer* | 2.7 | 3 | 0 |
| TVPB | KERL | Dealer* | 0.2 | 9.020 | 126 |
| TVPB | KRNT | Dealer* | 0.3 | 14.181 | 25 |
*Proposed subtype. Reference values are from prior project discussion of screenshots dated 16 Dec 2026, not verified export data. Do not seed as official production records without user review. Reporting period unresolved. Store period start/end, as-of date, snapshot type (daily/cumulative/unknown), source, approval, revision. Never sum cumulative daily snapshots; use latest approved snapshot per group and period. Combine clusters only for compatible periods. Exclude subtotal rows; decimal numeric targets (at least 3 decimal places), variance = achievement − target; achievement % = achievement/target × 100, zero target = N/A. Weighted overall ratio from sums, not mean of percentages. Manual entry with approval until real SOB export schema is available; provide configurable mapping preview, not invented parser guarantees.

## Database and security
Create versioned `supabase/migrations/` and synthetic seed. Tables: organizations, profiles/memberships, locations, group_codes, sob_allocations, dispatch_records, carrier_trips, consignments, delivery_records, operational_exceptions, import_batches, import_rows, sob_snapshots, freight_rates, billing_records, audit_logs, report_history. Add org_id, UUID PKs, timestamps, created_by, appropriate foreign keys, indexes (org/cluster/VIN/date/status), constraints, numeric precision and optimistic versioning. Keep raw source payload private. Model dispatch confirmation independently of invoice status. Use nullable fields where facts unknown. Import batch hash/idempotency key; transactionally commit reviewed rows; concurrency-safe unique index; record before/after audit. Rollback only batch-owned changes when no later edits conflict, otherwise review. No destructive cascade on operational history.
Enable RLS on every exposed table and storage bucket. Roles Admin, Operations, Billing, Management; all authorized roles read within org; Admin manages users/config/rollback; Operations imports and edits dispatch/SOB; Billing updates permitted CNS/billing fields; Management read-only. Enforce column-level restrictions via RPC/grants, not just UI. Disable public signup; admin invitation workflow. No self-assigned roles. Test cross-org and anonymous denial, privilege escalation, and direct API writes. Audit logs append-only to clients. Private storage, signed URLs, no secrets or real data in Git. Sanitize HTML imports, reject oversized files, prevent formula injection on export, avoid rendering raw HTML. Document backup/restore and retention; free-tier backups not assumed.

## Functional modules and acceptance
1. Authentication and app shell: login, logout, session expiry, authorized navigation, role enforcement.
2. Dashboard: daily/weekly/MTD/YTD/FY, cluster/group/subtype filters, official vs internal metrics, target/actual/variance/attainment, pending confirmations/CNS, trend charts, movement distribution. No mock data in production. Empty/unknown states distinct from zero.
3. Import centre: select historical workbook or master source explicitly (identical master headers cannot reliably identify origin), inspect file signature, parse HTML/XLS/XLSX, normalize headers, preview new/existing/changed/invalid rows, approve and commit, batch history and safe rollback. Reupload same file creates zero duplicates. Changed master fields require review. Preserve operational edits. Chunk large imports; show progress and row-level errors.
4. Dispatch register: paginated/searchable VIN, load/trip/carrier/dealer, filters by date basis/FY/cluster/status, column visibility, sorting, bulk selection, individual edit, confirmation, audit. Primary/Secondary/Stockyard views share same data model. Export selected or filtered data explicitly.
5. Carrier placement/loading/dispatch and CNS: record status transitions and timestamps; manual fields where source absent; explicit bulk CNS/date updates with preview. Do not assume carrier capacity or consignment grouping.
6. SOB management: allocation master, snapshot entry/import preview, period approval, reconciliation vs internal confirmed counts, shortfall alerts and revision history.
7. Delivery/exception management: expected and actual delivery, delay/damage/shortage, remarks, resolution. No invented transit times. POD optional pending scope confirmation.
8. Billing: readiness checks, freight fields and export; no automatic invoice or freight calculations until approved rates/rules. Keep TLI/TCI data separate if added later; current scope TLI only.
9. Reports: daily MIS, monthly/FY, group/cluster/movement, exceptions, billing readiness; three-sheet Excel export using exact sheet names and headers/order above, preserve original workbook separately. Reproduce Dashboard layout/formulas only after inspection and validation; reconcile counts with exported rows. A4 landscape print/PDF. Escape spreadsheet formulas from untrusted text.
10. Admin: users, effective-dated group rules, import audit, backup export/restore instructions, in-app notifications for pending/shortfall. No external messaging without approval.

## UI/UX design system
Corporate premium, desktop-first responsive. Midnight navy #0F172A, royal blue #2563EB, background #F8FAFC, emerald #10B981, amber #F59E0B, red #EF4444; Inter or local fallback. Collapsible sidebar, topbar with FY/date/cluster, breadcrumbs, light/dark mode, accessible contrast, keyboard navigation, visible focus, responsive tables, skeletons and actionable errors. Dense operational table with sticky header, no excessive decorative cards. Charts have units, labels, tooltips and accessible tabular alternatives. All controls functional; label unfinished modules clearly. Design reports for A4 landscape. Use TLI name, no invented official logo.

## Implementation order / release gates
A. Inspect repository, source fixtures and merges; document data mapping and decisions. Scaffold static Next app, lint/typecheck/test/build scripts, env example, gitignore, CI.
B. SQL migrations, RLS, auth and synthetic seed. Test authorization before real data.
C. Pure parser/mapping/reconciliation functions and unit tests; historical migration dry run with counts, missing VINs, duplicate groups, raw vs normalized comparison. Do not commit real data until approved.
D. Dispatch register, import commit/rollback, bulk updates, movement filters. Test duplicate reimport and preservation of manual fields.
E. SOB snapshot management, dashboard, report generation and reconciliation tests.
F. Carrier/CNS/delivery/exceptions/billing readiness/admin, then premium polish. Prioritize A–E for Saturday MVP if time constrained; do not mislabel incomplete modules.
G. Playwright smoke tests, security tests, production static build, deployment docs and user acceptance. Verify real report against original workbook with operator approval.

## Required tests
HTML-as-XLS and genuine XLS/XLSX; malformed headers; wrong source; blank VIN; repeated VIN; cross-cluster VIN; same file reimport; changed existing row; concurrent imports; historical merged fields; leading zeros; date parsing/FY boundary; BID provisional and TVPB blank date; Stockyard classification; decimal SOB and zero target; cumulative snapshot non-additivity; mixed period exclusion; multiple trips per load; bulk selected-row update; rollback conflict; RLS anonymous/cross-org/role checks; formula injection; Excel sheet names/headers and totals; responsive UI and static deployment routing. Use anonymized fixtures in repo. Record actual test output, not assertions of success without running.

## Local setup and deployment deliverables
Provide README with Windows PowerShell commands, prerequisites Node LTS/Git, `npm ci`, `npm run dev`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e` (implement scripts). Provide `.env.example` with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY placeholders; no real secrets. Document Supabase project creation, migrations via CLI or SQL editor, initial admin invitation/membership, local synthetic testing, private GitHub push and Cloudflare Pages build command `npm run build`, output `out`, public env vars, HTTPS URL and post-deploy smoke test. Verify current free-tier limits before deployment; do not enable paid services automatically. Document manual backup and restore. No external portal automation until approved access and interface feasibility verified; manual downloads + automated import are MVP. Do not request passwords in chat or bypass portal controls.

## Definition of done
Working code, migrations, tests, setup/deployment guide, source mapping, security review, report reconciliation, known limitations and user acceptance checklist. No claim of hosted deployment without actual URL and verification. Pending decisions: SOB reporting period and exports; CNS grouping; dealer subtype confirmation; historical blank/merged field interpretation; billing rates; cloud authorization; portal access. Continue nonblocked tasks with safe defaults and clearly identify pending rules.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
