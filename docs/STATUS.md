# TLI MSIL Digital

## 31 December 2026 — Static branded login and signature removal

- User requested a still branded carrier scene with all truck motion, wheel overlays and playback controls removed, and removal of the CNS email signature only. Preserve live sign-in, shared mail formatter, sender, schedules, recipients, attachments, CNS business rules and database. Added regression checks for static photo and absence of signature. Preview and Edge delivery release require verification before production.

## 30 December 2026 — Hosted integration of dbe76ae

Preserve the hosted password roles, paged workspace, existing online mail configuration and separate service migration history while integrating the tested local CNS-only workspace and field-wise bulk approval. The production service accepts the new Admin-only operation and rejects the retired bulkReview. The existing hosted mail interface is retained separately; local-only Bcc controls are not exposed until the hosted mail service supports them. No live data migration or mail configuration change is included.

## 27 December 2026 — large hosted command workspace and phone refinement

The migrated database retains 9,100 requirements, including 5,963 active; no operational data is written during synthetic acceptance. A paginated command service has been deployed to Supabase with the same caller-scoped membership, server-side business rules, and transactional revision checks. The new service-only link projection migration was applied without changing existing records. Hosted import/commit/update commands now use the Edge Function rather than the Cloudflare full-workspace request; after atomic save the browser refreshes the paginated workspace. History continues through the existing protected endpoint. Phone refinements cover email settings, compact data tables and easier touch controls. Release is gated by CI and live read-only import preview; synthetic commit/update acceptance must not pollute the production organization. The online mail bridge remains gated until the existing Outlook sender flow and new online pickup/receipt flow pass a synthetic end-to-end test. No paid service was enabled.

## Mobile responsive refinement (26 December 2026)

Improved phone and tablet layouts on the cloud branch: constrained workspace width and independently scrollable large tables, stacked filter controls and forms, readable two-column phone dashboard metrics, wrapped touch-size actions, smaller login hero, safe-area spacing, scrollable account dialogs, and drawer keyboard focus with accessible expanded state. Desktop layout and business rules remain unchanged. Cloudflare deployment 8069b5e8-adde-41da-baa6-675dc9f88197 succeeded after ESLint, TypeScript, 109 Vitest tests in nine files and the static build. The live custom-domain dashboard and CNS Email Reporting page load successfully. The connected browser did not apply its requested 390px viewport; physical-phone and multi-breakpoint Playwright acceptance still need to be run. The current authorized origin is `https://msil.viyanix.com`.

Verified that the Power Automate Request trigger is listed under Built-in tools in the signed-in tenant. No new flow was saved, no license or trial was purchased, and no emails were sent. The operator chose to retain the existing OneDrive/Outlook automation and implement mobile refinements only. Hosted Outlook sending remains unavailable; online monthly and FY Excel download controls remain available. Existing local data/configuration is unchanged.

## Hosted staging verification (26 December 2026)

The Cloudflare Pages staging portal has deployed successfully from the separate cloud branch. The diagnostic build passed ESLint, TypeScript, 109 Vitest tests across nine files, and the hosted build. Supabase schema migrations and Admin login were verified. The `cns_load(uuid,text)` database RPC exists and returned a JSON object in a read-only service-role diagnostic. The initial live 503 was resolved after the authorized operator replaced the encrypted `TLI_DB_SECRET` in Cloudflare and deployment 74bb7b31-5dce-4c63-baff-3f451af79942 succeeded.

Live acceptance: the signed-in dashboard loads with zero CNS requirements; Admin user-management roster loads with precisely Admin and Operations role options; a one-row synthetic Primary pasted report was automatically mapped and previewed with one new row, zero conflicts and zero invalid rows. The preview was cleared without committing. The Reports & Export page loads and its data-dependent downloads are disabled with no records. Monthly and FY CNS Excel buttons triggered browser download events, but workbook opening and populated report contents were not verified in the live browser. No new accounts or customer records were created, and no credentials or customer data were logged.

Production acceptance remains pending: live Operations-role access and isolation tests, actual synthetic Excel-file upload, commit/duplicate/reload and populated export acceptance, recovery/backup review, and organization authorization before importing customer data. Hosted Outlook delivery requires the local server; the existing local CNS data and mail setup are unchanged.

## Cloud staging password authentication (26 December 2026)

Prepared a separate hosting branch with Supabase password login, current organization membership enforcement, Admin and Operations only, administrator-created accounts, and password changes. Work username is the prefix of the @transystem.co.in work email; users with other approved email domains enter the full address. User creation requires the same-origin Cloudflare account endpoint, authenticated Admin membership and a server-only key. Auth identities without a membership cannot access operational data. Keep the Supabase signup switch off and apply the new password migration only in a dedicated cloud project. No local SQLite data or mail settings were migrated. Cloudflare build and live access/Excel acceptance checks are required before operational use. Hosted Outlook mail remains unavailable.



## 30 December 2026 — Earlier CNS interface with bulk mismatch approval

- Restored the eight stylesheets from the CNS-only workspace at a6d75da. The only additional CSS is the bulk approval dialog from 048a818. Kept its Admin checks, audit rules and field selection logic. Updated the operator guide.
- Lint, standalone type checking and the local static build passed. Six unit tests timed out during a concurrent build. A serial rerun with `npm test -- --maxWorkers=1 --testTimeout=30000` passed all 112 tests across 9 files.
- Nine targeted Chrome scenarios passed on the first run. After correcting the new test's dropdown selector, the tenth passed separately. The browser test used synthetic data to approve a consignee name for two trips at phone width and verified that both address differences remained open. The other checks covered the seven pages, sign-in, filters, navigation, reports and motion preferences.
- Hosting is deferred. No live approvals, mail, customer data migration or deployment were performed.

## 30 December 2026 — Field-wise mismatch bulk approval

- Admins can select an eligible mismatch field, inspect exact system/ERP value pairs and affected trip/customer/CNS records across all filtered pages, select pairs, and enter a single reason to approve up to 5,000 differences in one transaction. Name/address equivalence only; carrier, invoice, CNS number/date and customer identity discrepancies still require existing individual correction or ERP resolution. Previously rejected selected differences are explicitly identified.
- The server checks the workspace revision, exact CNS and values, identity guards, role and duplicates, re-verifies all selected requirements, and records individual audit verdicts without changing source evidence. Changing evidence invalidates prior approval. Legacy unrestricted bulkReview remains rejected. Hosted request allowlist includes the new Admin-only operation; deployment of the updated Edge Function and frontend is required for online use.
- Synthetic verification: the new regression scenario ran against the real command/model/verification modules with Node 24 and assertion equivalents, passing selective approval, remaining differences, unrelated record preservation, role/revision/duplicate/stale-value/reason rejection, audit and evidence invalidation. Full lint/typecheck/Vitest/build and browser acceptance remain pending because project dependencies are unavailable in the scratch workspace. No live mail or database operations performed.

## 30 December 2026 — Transystem corporate workspace palette

- Applied a unified neutral white/grey and navy interface with restrained cyan action and selection accents. The existing Transystem logo and carrier photograph are retained; lime remains a small brand detail rather than a dashboard fill. The CNS dashboard, dispatch register, report selectors, email configuration, profile and authentication share the same light/dark tokens. Existing mobile breakpoints, density settings and keyboard interactions remain intact.
- Based on the CNS-only workspace commit a6d75da: no retired Operations trackers restored, no changes to application logic, database, exports, mail or deployment.
- Static validation: all eight modified stylesheets passed balanced delimiter checks; 13 representative light/dark text/surface combinations exceeded 4.5:1 contrast. Full app lint, typecheck, build and browser testing could not run in this partial workspace (dependencies and Chromium binary unavailable). Local visual acceptance is pending.

## 30 December 2026 — CNS Management only

- The portal opens on CNS Productivity Dashboard. The sidebar, desktop and phone shortcuts and page finder now lead only to the seven CNS Management pages. Dispatch Data, reports, email settings, sign-in and role controls remain available.
- Removed the separate Dashboard, Dedicated Fleet, Daily Target vs Achievement, Pending POD, On-Time Delivery and Freight & Billing pages and their tracker write command. Existing local tracker changes stay in the audit database and are excluded from CNS workspace and item history reads. No database migration, data deletion or deployment was performed.
- Lint, standalone type checking and the static build passed. The exported JavaScript contained no retired Operations page labels or save command. Vitest passed 111 tests across 9 files, including a synthetic SQLite check for preserved tracker history and rejected writes from older clients.
- Chrome passed 13 of 14 scenarios on the first run. The page finder assertion counted options from unrelated date filters. After limiting that assertion to the Pages list and removing duplicate header labels, a fresh build passed all 7 navigation and layout scenarios, including the corrected test. All 14 scenarios passed across the two runs. Hosted acceptance remains separate.

## 29 December 2026 — Integrated corporate UI and CNS reporting

- Final verification passed. Lint, standalone typecheck and static Next build succeeded. Vitest passed 113 tests across 10 files. Chrome passed 16 of 16 browser scenarios in 2.6 minutes, including 14 report selections, filtered and all scopes, Excel filenames and filter ranges, billing downloads, desktop, tablet and phone layouts, keyboard and reduced motion. The synthetic report drill-down script passed missing and conflicting evidence, yard and leg matching, row alignment and freight exclusion checks. Simulated mail tests verified both monthly and FY attachments. No live email or cloud acceptance was performed.

- Integrated the concurrent reporting update from 5b47cb2 with the desktop shortcut rail, responsive report categories, navy/cyan/lime controls, compact sticky tables, status messages and motion preferences. Retained the Transystem logo.
- Report IDs 7, 9, 12, 13, 20 and 5 cover pending, created, matched, mismatch, non-eligible and 1069 respectively. Movement and applicable date basis, customer and search filters carry into exports. All bypasses filters and restores them when switched back. Changing a report clears stale KPI keys. Mismatches use one summary row per requirement with field details in a separate worksheet when needed. Pending numbers missing a creation date stay on CNS Date Review to avoid duplicate creation. Excel totals are outside the filtered detail range.
- The read-only local header inspection found IMP-06 INVOICE_NO (mapped trip), TRIP_SHEET_NO and TRIP_DATE, but no explicit TCS field. IMP-03 and IMP-04 contained SEC_LOAD_NO and SEC_REG_NO but lacked SEC_TPT_CODE and SEC_TPTR_NAME. Verified values require matching source evidence. Do not substitute trip sheets, primary transporters or customer codes. Obtain source exports with explicit fields to populate historical gaps.
- The final layout omits TCS. All billing detail sheets place Consignee Name and Consignee Address directly after Consignor Name. Only report 5 and the 1069 billing worksheet carry SEC_TPT_CODE and SEC_TPTR_NAME. Onward transport uses trip, stockyard and available second-leg identifiers. Missing or conflicting evidence is flagged separately. Manual and emailed billing workbooks share freight-free detail headers and the attachment cache discriminator is billing-v4. No sent-ledger reset, live mail, customer data upload or deployment.

## 29 December 2026 — Desktop navigation and report categories

- Added a navy header, module shortcuts, collapsible section navigation, report categories and pointer feedback. Preserved mobile navigation and reduced-motion support. The Dashboard retains its selected-origin POD split and approved MTD and FY calculations.
- Local lint, typecheck and static build passed. All 113 unit tests passed on repeat after an access timeout. Chrome passed 14 of 15 scenarios initially, including keyboard activation, hover and reduced motion. Initial sign-in navigation timed out and both access scenarios passed separately.
- Local change based on 38f6677. The integration above incorporates the additional register, eligibility and ERP options from 5b47cb2.

## Responsive workspace and search development (27 December 2026)

Isolated development branch `development/responsive-ux` based on local `development/business-logic` (610954ad). The existing Transystem palette, logo, light/dark theme, screen labels, permissions, filters, export behavior, CNS/ERP business rules and mail/database services are unchanged. No production deployment was requested or performed.

- Expanded usable workspace width, slimmer desktop header, responsive filter groups, scroll-contained tables, compact phone dashboard, and quick navigation on phones.
- Drawer keyboard focus trapping/restoration, Escape handling, inert background and desktop-resize dismissal; mobile actions retain text labels and 44px targets.
- Cached lowercased search row text and capped suggestion scanning; preserve existing case-insensitive OR semantics and selection precedence.
- Added local Playwright test for 320–1920px, mobile navigation, drawer focus and resize, using ephemeral synthetic local data.

Verification: `node --test scripts/cns-search.test.mjs` passed 2 tests on Node 24, checking old/new search results on 9,100 synthetic rows plus suggestion ordering/cap/selection. The existing theme tokens were checked unchanged. Full Next.js build/lint/typecheck/Vitest and viewport tests remain pending: the execution workspace has only partial repository files, no installed project dependencies, and the Chromium executable is absent. A standalone CSS viewport check could not launch Chromium. Run the full suite and `npm run test:e2e -- responsive-cns.spec.ts` locally before accepting or merging. No measured rendering-speed claim is made.


## Project cleanup and verification (26 December 2026)

Removed the unreachable ERP page, obsolete billing export, unused styles and fleet artwork, and redundant email summary calculations. Reports & Export and Mismatch Report retain reconciliation results. Manual and scheduled mail now share the attachment builder and queue receipt checks. Next.js generates its ignored type file during typecheck. The Flask and Next.js launchers remain supported.

The initial run had 12 failures, including two workbook timeouts. Updated tests and the operator guide to reflect this branch's existing Primary freight selection, optional 1070 and 1069 freight, six-sheet email reports and navigation. The two workbook tests have 30-second timeouts. No freight calculation or eligibility rule changed during cleanup.

Final local checks passed on Node 24.19.0. ESLint and TypeScript passed, including unused local and parameter checks. Vitest passed 102 tests across eight files. All three standalone cloud mail tests passed. The static build generated three pages and all four local Chrome tests passed, including ERP mismatch review, exports and mobile layout. Python parsed the Flask launcher successfully.

No live email, operational import or deployment took place. Hosted acceptance and live delivery confirmation remain pending. Verify the current freight mapping and report outputs with the operator before rollout.

## Bulk mismatch approval

Added an administrator-only bulk action on the mismatch report. Selection approves all equivalent consignee name and address differences in the chosen trips in one revision; CNS, ERP customer-code and carrier mismatches remain open. The action requires a review reason and is blocked by stale or ineligible selections. Bulk approval has a 500-trip request limit and refreshes ERP reconciliation for each approved trip.

## CNS dashboard month filter

The CNS Productivity Dashboard month dropdown starts at April 2026 (FY 2026–27) and adds each new April–March financial year when it begins in India. Earlier records cannot add older years to the dropdown. A manually entered earlier month displays as Custom dates. It starts on the current month in India and uses Dispatch Date by default. Choosing a month updates both date fields and the filtered totals. All months removes the date limits and retains other filters. Manual date ranges remain available. Only saved CNS requirements appear. No changes were made to import settings or live data.

Lint, TypeScript, 101 unit tests, four Playwright tests and the static build passed. Browser checks covered April boundaries, custom dates, an empty month, a populated month, trip drill-down and mobile layout. The local portal returned HTTP 200. Historical reporting still depends on reviewed imports being committed.

## Imported reports spanning multiple months

Removed manual month selection from CNS Data Import and Dispatch Data source files. Preview import is available below a loaded monthly file. Commit remains explicit. Server-side import identifies each row’s period independently, using matched historical dispatch evidence before an invoice fallback. Unconfirmed dates remain provisional. A unique archive reference lets the register show a held import and its matching historical row once without dropping review flags. Selection of Primary or Secondary remains required because their column headers are identical.

Reproduced the previous rejection on a file with no month. A read-only snapshot and an isolated in-memory SQLite transaction then exercised preview, commit, reload and repeat preview for both April–November reports. The historical total remained 4,675 and both repeated previews returned zero changes. Three Primary and 26 Secondary entries need review, including a repeated VIN. No live commit, mail or deployment took place. Lint, TypeScript, 101 Vitest tests and the three-page static build passed. The local URL returned HTTP 200.

Four Playwright tests passed against the static build, including file selection, drag-and-drop, import review and commit without a month picker.

## Consolidated Monthly Trip Details and CNS review

The private April–November 2026 workbook uses separate Primary and Secondary sheets with the 22 Monthly Trip Details fields in order. Both worksheets were read back and compared with the reconstructed rows. All identifier tuples for the original in-period rows were accounted for. The seven extra freight-only trips remain provisional. Unsupported fields are blank. The file is outside the application bundle and Git.

Dispatch Data includes individual CNS review for historical rows and live requirements. The workspace journal retains the original, decision, reason, actor and timestamp. Server checks cover Admin approval, invalid or stale targets and unchanged proposals. Pending and rejected updates do not replace operational values. The workspace applies approved live changes to the selected requirement and retains historical approvals separately from the workbook. No customer entries were approved during testing. Hosted rollout requires migration 20261224090000 and the updated service.

Verification passed lint, typecheck, 99 Vitest checks, all four Playwright tests and the three-page static build. The first approval browser check identified an absent versus empty CNS comparison in legacy rows. The fixed version passed the submit, admin approval and Approved filter sequence. Local HTTP returned 200. Workbook style, formula, worksheet order, ZIP integrity and full cell readback checks passed. Native desktop Excel was not used. No Git metadata or hosted deployment.

## Dispatch Data · 24 December 2026

The original six CNS screens have one additional sidebar entry, Dispatch Data. Removed the dispatch banner and reporting shortcut from the existing CNS screens. The existing register opens directly on the current Indian financial year through today. Monthly reports, source comparison, file import and field review are available under Dispatch tools. The live workspace refreshes on entry and once a minute while visible without unsaved CNS drafts. Reopen or refresh to reload the local archive.

A permission-checked local read combines the staged workbook and TVPFret evidence with monthly workspace records. The archive response contains projected fields only. The hosted view uses its own organization data. No archive was transferred, committed or rewritten. Existing linked CNS legs do not create extra dispatch rows. Matching origin, VIN and trip can combine history with a current record. Ambiguous and blank VINs stay visible for review. Workbook dates, unconfirmed primary invoice defaults and secondary trips awaiting exit are labeled separately. A secondary attachment can place an undated trip in a provisional month but cannot establish dispatch.

Read-only local verification found nonempty BID and TVPB results for every month from April through December. The primary monthly counts agree with the supplied MSIL report through November. The secondary total agrees only with seven provisional TVPFret trips included. TVPB monthly differences against MSIL are +27 in May, −27 in June, +6 in August and −6 in September. The October and November exit files verified 760 distinct trips with no date conflicts, excluding 29 overlapping records. Missing gate data prevents final certification of the monthly split. No customer identifiers, credentials or original workbooks are included in this change.

Verification on 24 December passed lint, TypeScript, 97 Vitest checks in eight files, the Next.js static build with three pages and all four Playwright tests. The browser suite checks April with BID selected, one additional navigation item, source comparison, changes, dispatch confirmation, Excel and mobile support using synthetic accounts and fixtures. The local portal returned HTTP 200. A read-only check of the current workspace verified the date and origin breakdown separately. Git metadata was unavailable. No production deployment or historical database migration took place.

## Previous monthly dispatch and CNS workflow

The previous navigation included Dispatch & CNS Report, Monthly Trip Import, Dispatch Register and Mismatch Review. Existing CNS screens keep their page identifiers. Staged comparison and exit tools moved inside local admin monthly import. The former navigation entries are gone. No customer files or records were committed, deleted, transferred or migrated.

Monthly evidence is the shared source for the register and CNS preparation. Existing December evidence is projected without rewriting history. Preview and commit use the same period, source, SHA-256 fingerprint, VIN checks and server validation. BID starts provisional. TVPB waits for confirmation. Source cells, original row numbers, merged field flags, proposed values, revision history and manual changes remain separate. A decision changes the approved field, and a separate action resolves the mismatch. Only confirmed eligible VIN rows count as actual CBUs. The former CNS dashboard continues counting requirements, including onward legs.

Both the SQLite transaction and the hosted workspace RPC append changes under one expected revision. Hosted migration 20261224060000 adds a private RLS projection and a current VIN constraint. Rollback is restricted to administrators and archives batch-owned rows only when no later dependent data is found. The reporting view includes fiscal and calendar periods, group trends, distinct confirmed CBUs, separate approved SOB snapshots, Excel and print layouts. The UI uses the existing CSS and Lucide patterns. See [Monthly dispatch and CNS](MONTHLY-DISPATCH.md).

Release checks and next steps

- On 24 December, lint and strict TypeScript passed. The Next.js 16.5.2 build exported three static pages. All 93 Vitest tests passed in seven files with a single worker and 90-second timeout. Four Playwright tests passed against the static export, including monthly file upload, duplicate preview, review, resolution, dispatch confirmation, Excel reconciliation, mobile layout and existing CNS flows. The local development URL returned HTTP 200.
- Initial retries addressed blocked Windows child processes, test timeouts, a missing destination in the synthetic billing fixture and a legacy browser expectation that equated secondary attachment with dispatch. The browser suite now checks a blank TVPB dispatch and the independent suggested CNS date.
- Local synthetic checks include HTML-as-XLS, real XLS/XLSX merges, FY transitions, repeated and missing VINs, cross-origin detection, approval, correction, rejection, bulk confirmation, protected edits, conflict-safe rollback, SOB totals, RLS, stale revisions, authenticated import and workbook output.
- No Git metadata is available for a commit. No live migration, hosting or production acceptance was performed. Apply the Supabase migration and updated backend together in a test organization before authorized rollout. Validate storage, full-workspace response sizes, backup and restore, and large-file performance with the operator. The 25 MB input cap and 40 MB mapped request cap both apply. Confirm missing VINs, historical exits and operator-approved source batches before including the backlog in actuals.

## TVP exit dates and MSIL dispatch trend

Historical Imports accepts TVP load exit reports separately from TVPFret. The historical monthly downloads and audit use the IST calendar date from LOAD_EXIT_DATE or SEC_LOAD_EXIT_DATE when trip, secondary load, carrier and available VIN agree. The original workbook date and attachment date remain visible. Missing or conflicting exits leave the workbook date provisional. TVPFret-only trips without exits stay in their provisional attachment month with a blank dispatch date. Primary and live CNS workflows are unchanged.

Read-only checks against the staged workbook, four TVPFret reports, the MSIL Achievement rows and two local exit workbooks verified the draft total through November. The draft includes seven provisional trips. Gate records covered 760 unique trips after excluding 29 overlapping rows. All 760 dispatch dates agreed. Three workbook VINs were blank. Obtain the remaining exits, especially for May/June and August/September, before confirming the monthly split. No exit files were saved to the database. No live changes, deployment or Git metadata.

Lint, typecheck, static build and all three Playwright tests passed. All 86 Vitest tests passed with two workers and a 60-second timeout after four default timeouts. Synthetic checks cover IST rollover, overlapping exit reports, conflicts, mismatched VINs, upload isolation and December cut-off.

## April–November dispatch and CBU reconciliation

Historical Dispatch now uses the main CNS classifier in isolation. Four saved TVPFret reports supplied 4,515 source rows. The export groups by Dispatch Date, moving 67 secondary rows to their actual dispatch month. Counts are checked against distinct VINs per trip and separately against the repeated workbook count per load. 1069 reuses the BID trip and date but shows the onward load and registration. Never add its volume to the 1070 count.

The private workbook contains 4,668 dispatch rows and seven additional Secondary trips from a single 25 November load, each reporting one CBU. The November Secondary sheet contains 266 rows including those seven. The additions use load month provisionally and have no confirmed VIN or dispatch date. The 104 direct trips have no corresponding TVPFret rows. Primary TVPFret contains no independent dispatch date. Of the original Secondary trips, 693 dispatch dates agree with load dates, 2,378 differ and one lacks a TVPFret record. Review differences, quantity and linkage exceptions, and obtain monthly evidence for 1068. No live changes. Revision 115.

Verified the 23-sheet export, all movement dates and quantities, and the seven unique additions after formatting. Style and formula checks passed. Static build, 84 Vitest tests and 3 Playwright tests passed. Local HTTP 200. No deployment or Git metadata.

## Historical Imports and April–November Monthly Trip Details

Local admins can now upload Monthly Trip Details and TVPFret separately in Historical Imports. The portal stores complete first-sheet tables privately, validates them again on save, skips identical files, and rechecks unmatched trips when more reports arrive. New uploads are isolated from the five earlier comparison files and current CNS data. Historical Dispatch provides individual month and combined Excel downloads for the two movements with a Review sheet.

An offline draft used the staged workbook and eight verified TVPFret originals, without populating the new upload area. Readback after formatting confirmed all 16 data sheets have December's 22 headings in order, 4,668 dispatch rows, 1,059 numeric Primary freight cells, 4,075 reconstructed rows with matched freight and 593 rows flagged for review. Secondary trip freight remains empty without original monthly evidence. The Month column determines dispatch periods. Formula and style checks passed. No live import, deployment or email. CNS revision stayed at 115.

Passed lint, typecheck, 82 Vitest tests in six files, static build and all three Playwright tests including the April download and full report search. Local HTTP 200. Next, load the operator's updated reports, check exceptions and missing monthly fields, then obtain review before live migration. No Git metadata available for a commit.

## TVPFret comparison by Trip No

Local admins can add multiple files of the same source through CNS Data Import, Historical dispatch (Mar-Nov 2026). The separate Historical Dispatch tab shows a monthly breakdown by invoice date, one result per movement, yard and trip, with source evidence and Monthly Trip Details fields. VIN checks remain separate from freight comparison.

Replayed verified local reports into comparison only. The three latest reports provided 4,141 trip candidates and two earlier reports provided 21 additional candidates. Reopening the saved comparison confirmed 4,120 matched, 42 needing review and 148 waiting across 4,310 TVPFret trips. The 104 direct dealer trips require monthly reports. The live CNS revision remained 115. No external email, deployment or live promotion.

Passed lint, typecheck, 80 Vitest tests, static build and all 3 Playwright tests. The local portal returned HTTP 200. Obtain the missing March, April, May and November coverage and review conflicts before any migration. No Git metadata for a commit.

## Historical Dispatch

Added a local admin-only staging tab for Primary BID and Secondary TVPB to Dealer. The private workbook snapshot is separate from the current register. The two-sheet reader resolves documented merges, identifies cached formula results and preserves the source row. Monthly files use a separate comparison table. No promotion, automatic CNS updates, billing or email. The static build and public directory contain no workbook, private snapshot or SQLite files.

The default April-November workbook rows total 1,596 Primary and 3,072 Secondary. Seven December rows remain outside that default view. Fifteen March invoices are available under Invoice date. The current monthly evidence yielded 0 matched, 4,632 waiting and 36 VIN reviews. These are rows, not CBU totals. Supply historical monthly reports by movement, check exceptions and obtain migration approval before any transfer to live records.

Passed lint, typecheck, the static build, 78 Vitest tests and 3 Playwright tests. Synthetic checks covered missing and repeated VIN, movement isolation, overlapping downloads, access denial, removal and browser persistence across tab changes. The local portal returned HTTP 200. The staging helper was tested on the supplied workbook. Git metadata remains unavailable.

## CNS import file selection

All six permitted report types share one branded drag-and-drop and Browse files control. A selected report shows the name, row count and column count with Replace file and Clear report. The native file input stays hidden. Validation and the explicit preview and commit process are unchanged.

Passed lint, typecheck, static build, 75 Vitest tests and 3 Playwright tests. Verified both panel states in Chrome screenshots, including a valid CSV drop, invalid extension and multiple-file rejection, clearing, reselecting and the original XLS picker workflow. Tests used synthetic records. No live data changes, deployment or Git commit. Git metadata is unavailable.

## CNS field filters, pending carriers and mismatch review

Pending preparation includes Carrier No after freight, using the second-leg registration for 1069. Field filters cover business columns, imported fields by trip and individual mismatch comparisons. Filtered mismatch exports retain only selected differences. Admin decisions apply to the reviewed consignee name or address pair. Rejected fields remain open. Changes to evidence reopen the affected comparison. Admins can correct consignee, address, invoice date and carrier at CNS level with source preservation and an audit reason. Customer identity, VIN quantities, duplicate records and flags require source or master reconciliation.

Passed npm run lint, npm run typecheck, npm test -- --no-file-parallelism --testTimeout=60000 (75 tests across five files), npm run build and three Playwright tests covering mobile views, rejection, field correction, approval and filtered download. The local portal returned HTTP 200. A read-only in-memory approval simulation for 35 existing name/address cases moved all 35 to Matched after another reconciliation. No real verdicts were saved. Operator review and hosted deployment remain outstanding. No Git metadata is available for commits.

## 22 December 2026

## Pending 1070 freight review

Applied the requested local first-leg freight update in a single audited transaction. Verified trip, yard, load, carrier, invoice, transporter, destination, quantity and gross primary amount against available TVPFret evidence. Confirmed 12 numeric freight entries in the regenerated pending workbook and no changes to other requirements. No code change or external transfer. Another 48 pending trips need additional Primary Bangalore and Nagpur reports. The private follow-up list stays outside version control.

## ERP query revision, billing handoff and operator feedback

- Updated the pending workbook to the nine-column CBBN format with numeric freight. Every mismatch row includes the saved CNS number. Reconciliation requires twelve mapped columns and checks consignee, address and invoice date. Branch warnings identify skipped rows for known trips.
- Added confirmation prompts and popup feedback for CNS changes, exports and review outcomes. Reports & Export offers a filtered four-tab workbook. Admins can opt into local Microsoft Graph delivery for newly recorded ERP matches. Delivery reservations prevent concurrent resubmission and hold uncertain requests for manual review.
- Verification passed with npm run typecheck, npm run lint, npm run build, npm test -- --no-file-parallelism --testTimeout=60000 (73 tests, 5 files) and npm run test:e2e (3 browser tests). The local portal returned HTTP 200. Browser tests used a temporary database. Graph delivery used a mock, including attachment inspection and timeout handling.
- Next steps are to re-upload the revised ERP report after operator review and obtain mailbox approval before enabling Outlook. No live customer data was reprocessed or transmitted. Hosted automatic delivery remains unavailable. This workspace has no Git metadata for a commit.

## ERP customer codes and shared consignments

Matching nonblank customer codes accept a local consignor alias. A shared CNS is valid for distinct trips with the same nonblank normalized ERP consignor. Each trip's CBU count is checked independently unless the ERP rows repeat an exact total for all linked trips. Conflicting names and other discrepancies remain visible. Preview and reconciliation use the same checks.

Lint, typecheck, 71 Vitest tests, the static production build and three Playwright tests passed. The local saved revision 46 already reflected the new rules. Rechecking produced zero additional changes. The only remaining discrepancies were 1069 carrier numbers. SQLite integrity and foreign key checks passed. No hosted deployment was performed.

## ERP Query Details automatic entry and reconciliation

Committing IMP-06 now fills blank CNS records by configured branch, Trip No and ERP customer code, then runs reconciliation. The preview separates proposed updates from unresolved rows. ERP can explicitly report one number against multiple trips. The register highlights invalid shared numbers and field differences while preserving the reported values. Manual duplicate protection remains in place. The local SQLite index is active. Hosted instances require migration 20261222060000 before rollout.

The read-only report replay populated matching movements across all four categories in memory and produced zero further changes on repeat. No live query file was committed. Lint, typecheck, 70 Vitest tests across five files, the static build and all three Playwright tests passed. Coverage includes SQLite upgrade, PostgreSQL migration and a 1069 entry recorded with a carrier mismatch highlighted in reconciliation. Hosted deployment and operator acceptance remain pending.

## Update saved CNS entries

Added an administrator **Update** action for saved rows in 1068, 1070, 1069, Secondary, ERP Query Reconciliation and Mismatch Report. The form starts with the recorded values and uses the existing correction reason, confirmation, audit and ERP checks. Pending entries retain their existing Save workflow. No operational records were edited during development.

Lint, typecheck, all 66 Vitest tests, the static build and all three Playwright tests passed. Browser checks covered opening and cancelling updates, correcting a 1069 date and number, rejecting a duplicate on 1070, preserving the other leg, and reopening saved records after reload and Secondary mapping. The local portal returned HTTP 200. Git metadata is absent in this workspace. Hosted rollout and operator acceptance remain pending.

## Primary TPT mapping import after fresh uploads

Applied only Primary TPT mappings through the local mapping command in one transaction. Matched previous Secondary report details against the current trip, load, carrier and invoice date, and checked additional historical freight and ERP evidence by trip and carrier. The first pass restored 35 mappings from matching report exports and added one supported by ten historical trips. One transporter has two historical codes and remains pending review.

Read-back at revision 42 confirmed 36 mapped transporters and 192 mapped Secondary requirements. Reprocessing in memory produced zero further changes. The mapping revisions changed no source rows or Primary requirements. SQLite integrity and foreign key checks passed. No source files were imported or modified during this operation.

## Fresh local workspace

Completed the operator-requested fresh setup. Cleared all six local import sources, linked CNS records, transporter mappings and batch history. Deleted the pre-reset backup at the operator's request and verified its removal. The CNS read path returned the initial empty workspace with default settings. SQLite integrity and foreign key checks passed after compaction. Accounts, permissions, security audit events and original files remain intact. No hosted data changed. Begin with a fresh monthly import and configure transporter mappings as needed.

## Incremental CNS imports

The monthly preview now blocks a new trip and VIN pair already recorded under the opposite movement. A different trip with a shared VIN still triggers review. Primary TVPFret checks the selected stockyard against the active 1070 and reports skipped rows for the other yard. Monthly and freight imports limit preparation to affected movements and related VIN or load checks. An unchanged file no longer refreshes unrelated CNS requirements. The update register shows pending validation reasons for 1068 and 1069 as well as 1070.

An in-memory replay against read-only local history confirmed that the same Primary upload produced no changes, a repeated copy under Secondary was flagged, and a freight change affected only the two requirements on its trip. Existing source rows, saved CNS numbers and historical warnings were left untouched at the operator's request. Historical duplicate conflicts still require a separate operator decision. No database repair, deployment or external transfer was performed.

Lint, typecheck, 66 Vitest tests across five files and the static production build passed. The CNS browser test passed both runs, including unchanged and wrong-source previews. An initial role confirmation timeout cleared on a full rerun with all three Playwright tests passing. The local portal returned HTTP 200. This workspace has no Git metadata for committing changes.

## 20 December 2026

## Transystem redesign and cloud staging

Reworked sign-in, navigation, light and dark themes, dashboard, import review, registers and report controls with the Transystem cyan and lime palette. Added Ctrl+K page search, filter removal, movement completion rates, empty states, reversed date correction, visible unsaved edits and earlier placement of the editable CNS fields. Existing CNS rules and Dispatch Date defaults remain in place.

Added the Cloudflare Pages Function for CNS commands, shared with the optional Supabase Edge Function. Runtime settings pin the authorized origin and organization. Server-side rights precede privileged data access. The hosted build checks public key settings and generates headers with static script hashes. Local session requests now have an 8 KiB ceiling. The new migration checks OTP and verified phone membership and accepts the current workflow without an automatic deadline.

Lint, strict typecheck, the local static build and all three local Playwright workflows passed. All 62 synthetic tests passed, including PGlite authorization and deadline coverage. The hosted build passed a Chrome smoke test with simulated SMS, Auth and database responses under the generated content security policy. The backend bundled locally as a web ES module. Flask rejected an oversized session request with HTTP 413 and a disallowed host with 403. The build guard refused a synthetic privileged public setting. Local HTTP returned 200. The local build was restored for the workstation launcher.

See [Cloudflare hosting](CLOUDFLARE.md). No cloud project was provisioned, no migration applied to a live database and no customer data transferred. Staging must still verify SMS delivery, live role enforcement, backup recovery, plan limits and realistic import sizes. Full workspace reads and comparisons may exceed free Worker CPU or memory. No Git metadata was available for commits.

## Selective ERP and TVPFret imports

The local workspace and Edge Function share the same import rules. Primary and Secondary TVPFret rows require a trip in the corresponding monthly source. ERP rows require a recorded CNS on an active trip in the configured branch. Existing and incoming exact numbers take priority. Same-trip alternatives remain available for mismatch review when an exact number is missing. Retained rows keep every original column. The preview counts skipped rows. Reupload after adding monthly trips or recording additional CNS numbers.

Lint, typecheck, static build and all three Playwright tests passed. All 59 synthetic tests passed with a 30-second test timeout after a permissions test exceeded five seconds during parallel checks. A temporary SQLite database confirmed excluded values were absent from evidence, changes and batches. The browser workflow saved two matching trips out of 10,001 Secondary freight rows. Local HTTP returned 200.

No existing customer records were removed. No deployment or database migration was performed. Git metadata was unavailable for a commit. Operator acceptance of representative ERP and freight uploads is pending.

## Operations overview deleted

Deleted the overview component, shortcuts, dedicated styles and navigation entry. Sign-in and reload now open CNS Productivity Dashboard under Productivity → CNS Management. Dispatch Date remains the default. A future overview will follow operator guidance.

Lint, typecheck, 57 unit tests, static build and all three browser tests passed. Verified direct dashboard access and absence of the overview from the static output. Local HTTP returned 200. Git metadata was unavailable for a commit.

## CNS workspace and default date

Updated the CNS launch panel, shortcuts, dashboard counts and creation progress, movement table, filters and import setup. The shared CNS filter starts on Dispatch Date for the current month. Invoice Date remains available. The 1069 update view retains its separate Invoice Date and POD Date options. No stored data changed.

Lint, typecheck, 57 unit tests, static build and three Playwright tests passed. Browser coverage includes the dispatch default after reload, manual invoice selection, completion percentage and report navigation. Reviewed light, dark and mobile layouts. Git metadata was unavailable for a commit.

## Operations portal sign-in

Replaced the split login layout with responsive car carrier artwork and a separate sign-in panel. The generated illustration uses the supplied Transystem and Maruti Suzuki references. Review the rendered decals against approved brand assets before external publication. Authentication and operational data are unchanged.

Lint, typecheck, 57 unit tests, static build and all three browser tests passed. Reviewed synthetic password sign-in screenshots at 1920 × 945, 1280 × 720 and 390 × 844. Both truck logos were visible. Local HTTP returned 200. Git metadata was unavailable for a commit.

## 19 December 2026

## CNS Productivity Summary export

Removed ERP Reconciliation, Dealer Code, POD Date, Secondary Load Date, SEC_CONS and CONS_NAME from Requirements. Both sheets retain Consigner Name. Summary calculations are unchanged.

Lint, typecheck, all 57 unit tests, static build and three browser tests passed. Synthetic checks covered the six exclusions and required count. Git metadata was unavailable for a commit.

## Transystem branding

Applied a 1448 × 1086 reconstruction of the supplied logo to sign-in, navigation, the browser icon and print/PDF report headings. The green appears brighter than the supplied image. Confirm the colors against the official artwork before public release. Spreadsheet layouts remain unchanged.

Lint, typecheck, 57 unit tests, static build and three browser tests passed. Reviewed sign-in and dashboard screenshots. Verified the print header image loaded before printing and both local launchers returned HTTP 200 for the PNG. Git metadata was unavailable for a commit.

## TLI MSIL Digital operations home

Sign-in now opens Operations overview. Productivity contains CNS Management and its six existing tools. The overview counts distinct trip numbers and CNS activity by origin across all active CNS records. Further operational areas need their own approved data sources and workflows.

Lint, typecheck, 57 unit tests, static build and three Playwright tests passed. Browser checks covered login, empty and populated overviews, nested keyboard navigation, shortcuts, mobile navigation and existing CNS operations. Git metadata was unavailable for a commit.

## Consigner Name in all report exports

Added Consigner Name to every report sheet. Summaries retain their original groups and show distinct names. ERP evidence uses its source name. Raw source exports are unchanged.

Lint, typecheck, 57 unit tests, static build and three browser tests passed. Tests checked one Consigner Name column on every report sheet and separate consigner and consignee values in the downloaded 1068 workbook. Git metadata was unavailable for a commit.

## Primary TPT-wise Secondary CNS export

Added Consigner Name to the summary and details using the existing ERP reconciliation fallback. Removed ERP Reconciliation, Dealer Code, POD Date, Secondary Load Date, SEC_CONS and CONS_NAME from this report only. Summary grouping remains unchanged.

Lint, typecheck, 57 unit tests, static build and three browser tests passed. Synthetic Excel and CSV checks covered recorded and fallback names, exclusions and grouped totals. Git metadata was unavailable for a commit.

## CNS report export columns

Removed the 19 requested columns from report exports, including Consignor Name and Customer Name. Also omitted the ERP evidence alias Bill Flag. The register, source exports and underlying records are unchanged. Print selects columns by name. Primary TPT grouping remains in summaries, so check the register if two groups have identical visible labels.

Lint, typecheck, 57 unit tests, static build and all three Playwright tests passed. The downloaded 1068 workbook had 24 columns, with the expected trip, consignee and freight total. Git metadata was unavailable for a commit.

## CNS Data Import activity history

Removed the Activity history panel and its empty message from CNS Data Import. Import previews, saved source rows and audit logging are unchanged.

Lint, typecheck, all 57 unit tests, the static build and all three Playwright tests passed. Browser checks cover the empty tab and completed imports, including 10,001 synthetic rows. The sign-in test now checks the dashboard heading. Local HTTP returned 200. Git metadata was unavailable for a commit.

## CNS Data Import navigation

Renamed Final Data Import to CNS Data Import and placed it last, after Reports & Export. The dashboard shortcut and page heading use the same label. Import behavior and permissions are unchanged.

Lint, typecheck, 57 unit tests, the static build and Playwright passed. Browser checks covered desktop and mobile menu order, the page heading and synthetic imports. Local HTTP returned 200. Git metadata was unavailable for a commit.

## Reports & Export menu

Removed Complete CNS Register, BID Dispatch Register, TVPB Dispatch Register, Pending Billing and Consolidated CNS Management from the dropdown. The 10 remaining options start with 1068 CNS Report. Dashboard drill-downs use CNS Productivity Summary to retain all selected movements. No stored data changed.

Lint, typecheck, all 57 unit tests, static build and the Playwright CNS workflow passed. Browser checks cover the exact option list, default Excel export and dashboard selection. Local HTTP returned 200. Git metadata was unavailable for a commit.

## 1069 POD date

The 1069 update table, date filter, preparation details, dedicated report and 1069-only pending export use TVPFret Primary POD_DATE. The lookup checks trip and yard, checks second-leg load and carrier when available, and leaves ambiguous dates blank. Dispatch history, default CNS dates and manual entries are unchanged.

Read-only verification matched all 46 active 1069 trips to their source rows. All 28 populated dates agreed with the original values. The other 18 await POD dates in a future TVPFret Primary update. Lint, typecheck, all 57 unit tests, static build and the Playwright CNS workflow passed. Local HTTP returned 200. Git metadata remains unavailable for a commit.

## CNS screen cleanup

The sign-in screen and all six CNS sections use shorter labels and a single page title. Removed pilot and revision text, repeated instructions and redundant preparation summaries. Grouped page actions in the header, moved register actions next to the table and kept advanced filters and column choices expandable. Movement routes, validation errors, access checks and confirmations remain available. No operational data or processing rules changed.

Lint, typecheck, 57 unit tests, the static build and Playwright passed. Reviewed the Secondary register at 1280 px and the mismatch report at 390 px after correcting date field widths and mobile button wrapping. Local HTTP returned 200. Git metadata was unavailable for a commit.

## Automatic import date conversion

All CNS imports now recognize short years, month names, numeric and ISO dates, Excel serials and common timestamps. Dates display as DD-MMM-YYYY. Invalid calendar dates remain visible for review. Two-digit years use the 2000s. Numeric dates default to day first, with month-first handling for the portal's slash dates with AM/PM.

Revision 117 reprocessed all 3,610 ERP rows from revision 110. The app accepted 3,608 and held conflicting rows 1828 and 1829 for review outside the current register. Confirm the lorry and trip sheet for that pair before using either row. All 54 saved CNS entries matched, including 15 second-leg carriers. No manual details or eligibility timestamps changed. Original cells, audit history, read-back, database integrity and foreign keys were checked. Repeat preview produced zero changes.

Lint, type checking, static build, Playwright CNS workflow, XLS/XLSX 1904-date checks and 57 unit tests passed. After concurrent test timeouts, the full suite passed with npm test -- --no-file-parallelism. Local HTTP returned 200. Git metadata was unavailable for a commit.

## CNS dispatch dates and reporting

Removed SLA calculations, deadlines, overdue reporting and on-time percentage from the active workflow. The eligibility count and original eligibility timestamps remain. New records receive no deadline. Existing historical values were left intact.

Dispatch Date follows Invoice Date by default on all four movement tabs. Secondary dispatch cells show only the dispatch date. POD dates remain in Details and exports. A read-only check of revision 104 found dispatch dates on all 282 active records and retained POD dates on 109 Secondary records.

Lint, typecheck, 55 unit tests, static build and the Playwright CNS workflow passed. Browser checks covered the date order for all four movements, inline saves and the simplified dashboard. The local app returned HTTP 200. No operational data migration was needed. Git metadata was unavailable for a commit.

## Primary TVPFret amounts

Revision 100 applied PRIM_FRET_AMT to 1070 and verified SEC_FRET_AMT for 1069 in both yard reports. Import, retained source replay and export use the same fields. All 69 stockyard and 44 second-leg requirements were checked against the original cells. Sixteen 1070 records gained freight and first eligibility, bringing the eligible count to 255 of 280. Saved CNS details, prior eligibility timestamps, all 39 ERP matches and raw evidence were preserved.

The remaining 25 trips (14 TVPB and 11 TVPN) had no matching Trip No in the relevant report. Recheck them when updated TVPFret Primary exports cover those trips.

Repeat processing produced zero changes. SQLite integrity and foreign key checks, lint, typecheck, 55 unit tests, static build and the Playwright CNS workflow passed. The app returned HTTP 200 locally. Git metadata was unavailable for a commit.

## ERP Query reconciliation

The nine-field check uses branch and invoice number (Trip No) to find queries. It compares customer code, consignor, saved CNS number and date, package count and movement vehicle. Where the source consignor is blank, the mapped customer name supplies the comparison value. ERP supplies the only billing flag, so verification checks for a recognized status or configured alias. Invoice date no longer affects the result. The mismatch report and dashboard exclude trips awaiting manual entry.

Local revision 95 matched all 39 saved CNS records (35 under 1070 and 4 under 1068). Another 241 awaited manual entry. The previous 39 differences were solely invoice date flags. The audit showed changes only to verification status and differences. Repeat verification found zero changes. SQLite integrity and foreign key checks passed.

Lint, typecheck, 53 unit tests, static build and one Playwright CNS workflow passed. The local app returned HTTP 200. Live verification of 1069 and Secondary awaits saved entries in those categories. Synthetic tests cover both. Git metadata was unavailable for a commit.

## 1070 stockyard consignees

Revision 86 applied the approved TVPB and TVPN consignee names and addresses to 69 existing 1070 requirements. The same defaults apply to new trips. The 27 priced trips became eligible when the addresses were saved. Freight remains pending on 42 trips. Existing records for other movements, source evidence and transporter settings were unchanged.

Read-back and export checks verified both columns on every 1070 trip. A repeat check found zero changes. Database integrity, foreign keys, lint, typecheck, static build, 53 unit tests and the CNS browser test passed. The local app returned HTTP 200.

## Recording a 1070 CNS

Authorized staff can enter the invoice-based or corrected CNS date and manual number for TVPB and TVPN while the stockyard address, freight or invoice date is pending. These warnings remain visible and still affect eligibility. Movement conflicts, duplicate numbers and incomplete CNS pairs remain blocked.

A read-only check confirmed all 69 pending 1070 records allow entry and default to their invoice date. No operational records changed. Lint, typecheck, static build and 51 unit tests passed. The CNS Playwright test verified the 1070 date picker, individual save and saved values. Unit tests covered bulk saves and reimport at both yards. Verified yard addresses and outstanding freight still need to be supplied for preparation.

## CNS movement labels

The update screen shows each Primary code above its route. The 1069 button identifies the second leg by another LSP. Secondary shows TVPB to dealer. Only the button labels and layout changed. Lint, typecheck, 49 unit tests, static build and the CNS browser test passed. The local app returned HTTP 200.

## Permanent Primary customers and Secondary mappings

The three Primary ERP accounts are fixed in the preparation rules and visible in the mapping master. The register and exports also resolve older labels. Revision 84 updated 121 Primary customer names and added 11 verified Secondary mappings. All 159 current Secondary requirements have a code. A second check found zero further changes. Three source-only transporters still need an ERP name and customer code before any future movements. Their review list remains in private local storage.

SQLite integrity, foreign keys and read-back checks passed. Existing CNS entries, active eligibility timestamps, freight and consignee details were preserved. Lint, typecheck, 49 unit tests, static build and the CNS Playwright test passed. The browser check verified the fixed customer panel and Excel customer column. The local app returned HTTP 200.

## Secondary tab label

CNS Created Data Update now labels the Secondary tab “Secondary - TVPB → Dealer”. The CNS browser test opened the renamed tab before and after reload. Lint, typecheck, all 49 unit tests and the static build passed. No data or business rules changed.

## Secondary freight correction

Revision 13 uses TVPFret Secondary SEC_FRET_AMT for each matching TRIP in the register, diagnostics and exports. The new field has a distinct internal key so a previously saved NET_SEC_FRET_AMT cannot fill a missing freight cell. The import keeps original report cells for review.

The transactional update checked all 159 active Secondary trips against source cells and report output, filled 49 pending amounts and preserved Primary jobs, source evidence, CNS details and timestamps. SQLite integrity and foreign key checks passed. A second run found zero changes. Verified ERP customer assignments remain separate from freight.

Lint, typecheck, static build, 49 unit tests and three Playwright tests passed. The browser verified a trip with different values in both freight columns. The local app returned HTTP 200 on port 3000.

## Secondary CNS preparation

Monthly Trip Details Secondary supplies the physical dispatch and distinct VIN count. TVPFret Secondary supplies SEC_FRET_AMT once per matching TRIP. A blank cell stays pending, even when NET_SEC_FRET_AMT is present. Shared loads cannot supply another trip's amount. Repeated trips use SEC_LOAD_NO to disambiguate a movement and conflicting values require review. The matcher checks secondary vehicle, destination, invoice, quantity and available VIN evidence. The retained export has no VIN column. Its SEC_CONS and CONS_NAME identify the transporter, so the dealer code and name come from the monthly report. Secondary dispatch and the suggested editable CNS date use SEC_LOAD_DATE. The Secondary update tab initially filters by dispatch date. Advanced month and FY filters remain invoice-based.

Admin can save verified customer names and codes in Primary TPT Mapping Master under Final Data Import or Secondary CNS updates. Changes apply to existing and future trips. Admin and Operations with update permission can reprocess stored reports. Source diagnostics show individual problems. ERP reconciliation remains a trip-based check of saved CNS values. It cannot fill in customer mappings or manual CNS fields.

Local revision 7 reprocessed the retained Secondary rows under a transaction. The read-back verified every matched load, vehicle, primary TPT, consignee, dealer code, city, source date, POD date and net amount against the retained reports. Primary jobs, original evidence and protected manual fields were unchanged. The SQLite integrity and foreign key checks passed. A second run produced zero changes. Verified customer assignments and outstanding POD dates still need follow-up.

Lint, TypeScript, the static build, 49 unit tests and all three Playwright tests passed. The first browser run timed out at sign-in. The complete rerun passed, including the mapping master, source diagnostics, manual dates and reprocessing. Local HTTP status was 200 on port 3000.

## Editable CNS dates and ERP matching

The update register and Details form use the primary invoice date for 1068 and 1070, primary freight INV_DATE for 1069 and secondary freight SEC_LOAD_DATE for TVPB. Dates display as DD-MMM-YYYY. Suggested dates stay outside saved creation fields. Manual saves and corrections retain source evidence and compare the final pair against any existing query rows for that trip.

ERP comparison now uses Trip No within the configured branch regardless of customer code. Shared trips use the saved number to distinguish legs. Ambiguous comparisons remain visible for review. No database migration is required. Existing journals, roles, preparation checks and approval for corrections remain in place.

Lint, typecheck, static build, 46 unit tests and three Playwright tests passed. Synthetic checks covered missing dates, source changes, primary and secondary suggestions, manual overrides, invalid dates, individual and bulk saves, ERP mismatches and different or missing customer codes. The local server returned HTTP 200 on port 3000. No live imports or operational edits were made. Operator confirmation against the next source reports remains pending.

## Six import sources

Final Data Import and source exports now use IMP-01 through IMP-06. The retired seventh source is rejected by the shared import handler. Removed its register column and kept ERP reconciliation, bill status and ERP bill flag. No operational data changed. Lint, typecheck, static build, 40 unit tests and three browser tests passed. The browser verified six source options ending with ERP Query Details. The local server returned HTTP 200 on port 3000.

## Current month workspace

Removed the historical workbook archive, comparison view, local archive operation and generated reconciliation report. Reset all local operational tables and CNS events at the user's request. Preserved the original source files, two login accounts, roles and authentication data. A fresh read confirmed zero operational rows and zero CNS events. SQLite integrity and foreign key checks passed.

Views and filtered exports open on the current invoice month in India. Clear filters removes the date restriction. This month restores it. Lint, typecheck, static build, 39 unit tests and three browser tests passed. The local app returned HTTP 200 on port 3000. No Git repository was available for a commit. The next import can start with current monthly trips.

## 1069 challan load and carrier

The 1069 challan now uses the second-leg SEC_LOAD_NO and SEC_REG_NO from the same TVPFret Primary record. This applies to existing and newly prepared jobs, detail views, search and exports. ERP LORRY_NO is checked against SEC_REG_NO. The original trip, invoice and Primary classification are preserved. Missing or conflicting second-leg details block preparation. The 1070 and physical dispatch registers keep the BID load and carrier.

Read-only checks compared the 26 existing 1069 requirements with their original TVPFret Primary SEC_LOAD_NO and SEC_REG_NO cells. All 16 TVPB and 10 TVPN entries matched in the register and in-memory Excel report. All 26 companion 1070 records retained the original load and carrier. All 26 trip numbers were unchanged. No live record was edited or reimported. Lint, typecheck, build, 37 Vitest tests and three Playwright tests passed. The browser checked different load and carrier numbers on the 1069 and 1070 tabs for one trip.

## TVPB Secondary manual CNS entry

Both the editor and the save command previously required complete preparation. This hid the CNS date, number and Save button for 151 TVPB trips pending ERP mapping, including 48 also missing freight. A read-only check against local requirements found 151 of 151 now pass the entry rule for authorized users. No live manual entries were made.

The shared rule enables the Secondary inline fields, Details form, Save and Save All for identified movements awaiting a code or freight. Conflicting movements remain blocked. Mapping the same transporter moves the manual details to the trip and code key in one audited transaction. No new table or schema change is needed.

Lint, typecheck, the production static build, 35 Vitest tests and three Playwright tests passed. The browser test saved two unmapped TVPB trips via Save and Save All, reloaded the page and verified both numbers and the date in CNS Created. The SQLite test confirmed corrected entries survive customer mapping. The local development site returned HTTP 200.

## Secondary customer name

TVPFret Report – Secondary supplies the customer name from TRANS_NAME. A missing ERP code no longer hides it. The ERP mapping supplies the code and the optional alias remains a master reference. Existing trips use the TRANS_NAME already recorded as the primary transporter, so no reimport or database rewrite is needed. The consignee still comes from the monthly dealer. Conflicting transporter names stay under review.

Read-only verification compared the register and the in-memory Excel workbook against the original TRANS_NAME cells for 151 active Secondary requirements. Both matched 151 of 151. All dealer consignees were unchanged and no ERP codes were guessed. The workbook loader now supports the Node ExcelJS default export as well as the bundled browser module. The local site returned HTTP 200. Lint, typecheck, static build, 33 Vitest tests and three Playwright tests passed. The Secondary tab check verified the transporter name, separate dealer consignee and pending ERP mapping.

## Direct dealer 1068 correction

After the reset, new imports supplied eight named BID direct dealer trips in GUJ and KT. Monthly Trip Details Primary does not contain a Destination Type column. The importer now recognizes named direct deliveries in GUJ, KT and PUNE and takes the consignee, address and trip freight from the monthly row. TVPB and TVPN remain stockyard destinations. Unknown routes require review. An authorized workspace load automatically rechecks unassigned direct trips and records a revision without reimporting or modifying the source.

A read-only dry run validated all eight consignee names, destination cities and trip amounts. It left the other movements unchanged. Lint, typecheck, static build, 32 Vitest checks and three Playwright checks passed. The updated browser test imports the monthly layout without Destination Type. The local server returned HTTP 200.

## Local project reset

On request, cleared the local CNS requirements, evidence, audit, imports, ERP results, historical dispatch and SOB records, report history, activity and session data. Removed the recovery snapshot and legacy seed from the project. SQLite integrity and foreign-key checks passed. The two local accounts and login configuration were preserved. Subsequent login activity can recreate sessions and sign-in events. Original files outside the project were left untouched. No cloud data was modified.

## Findings before reset

- Of 221 displayed requirements, 70 came from BID and 151 from TVPB. The 151 Secondary trips each had one distinct VIN and matching freight quantity. Several trips shared a load. CBU must stay trip-specific.
- The 151 missing Secondary consignees came from comparing monthly dealer names to the abbreviated freight name. The monthly name now has precedence, and the Secondary join checks load, carrier, city and quantity. No customer codes were configured. Of the 151, 103 had applicable freight.
- Primary had 62 stockyard trips without Primary freight imports or configured yard addresses. Eight other trips needed dealer group confirmation. The old register withheld freight while customer classification was unknown.
- Audit history attributed all 35 previously filled CNS entries to ERP import. The new verification function cannot set creation details. Uncreated cases with ERP evidence are reported separately.
- The file named Monthly Trip Details Secondary in Downloads was a 41-column freight report without VINs. The app now requests the VIN-based monthly file. An older TVPB monthly export did have the expected 22 columns. Sample.xlsx supplied headers only.
- The HTML-as-XLS importer previously applied the 500,000-character paste limit to a file. File and paste limits are now separate. Read-only analysis counted 2,291 rows and 41 columns in the Secondary freight report. Primary freight used month-first AM/PM timestamps, and CONSIGNEE held T-codes. T335 handoffs aligned with TLI's Secondary report. Confirm these interpretations when layouts change.

## Implementation

The existing shell and account services now provide six CNS views under Productivity. See [the operator guide](CNS-MANAGEMENT.md) for source mapping, roles, SLA definitions and dependencies.

- New modules include lib/cns-limits.ts, lib/cns-verify.ts and app/cns-sources.tsx.
- Updated lib/msil-file.ts, lib/cns-model.ts, lib/cns-command.ts, lib/cns-engine.ts, lib/cns-reports.ts and lib/cns-export.ts for complete source rows, independent preparation, manual updates, verification and formatted exports.
- Updated app/cns-shell.tsx, app/cns-management.tsx, app/cns-dashboard.tsx, app/cns-import.tsx and app/cns.css for navigation, editable rows, filters, audit, monthly reporting and drill-down.
- Updated the workspace route, app/ui.tsx, app.py and supabase/functions/cns-workspace/index.ts for request limits. No physical storage allocation or hosting plan was changed.
- Existing private evidence and requirement JSON payloads support the new fields without replacing a table. The SQLite schema and hosted migrations are exercised by tests. No remote migration or deployment was run.
- Updated lib/cns.test.ts and e2e/cns.spec.ts with synthetic fixtures. Git metadata is absent from this workspace, so local commits and historical comparisons were unavailable.

## Test evidence

The initial upload milestone passed lint, typecheck, 24 Vitest tests, static build and three browser tests. The corrected workflow passed lint, typecheck, all 27 Vitest tests across four files, including migration and authorization checks, and the static production build. All three Playwright tests passed against the static build after updating the mobile KPI selector to include the live count. Coverage included a 10,001-row HTML-as-XLS preview and commit, manual CNS persistence after reload, ERP matching, workbook totals and desktop and mobile navigation. The local Next server responded with HTTP 200.

## Before operational release

Provide verified dealer groups, stockyard addresses, TLI aliases, primary transporter customer codes, billing flags and a VIN-based Secondary monthly export. Confirm missing ERP invoice dates. Any hosted rollout still requires approval, environment-specific capacity testing, restore testing and operator acceptance.


## CNS cloud mail staging (2026-12-26)

Added a OneDrive cloud draft mode, opt-in via TLI_MAIL_CLOUD_SCHEDULER=1, and a separate setup guide [CNS-CLOUD-MAIL.md](CNS-CLOUD-MAIL.md). It shares the approved ERP-matched report template, freight-free exports and ledger with legacy manual delivery. A single cloud flow must claim the exact draft and archive its receipt to prevent replay; changing local records does not mark unsent items as sent. Existing manual mode remains the default. Scheduled sender setup and live end-to-end validation are pending. The two standalone synthetic helper tests passed with Node 24; full app dependencies are not installed in this workspace, so lint, typecheck, full Vitest and Next build are not yet verified. No operational data or live billing email was sent.

### Cloud flow configuration and synthetic test (26 December 2026)

Configured and enabled TLI MSIL - CNS Cloud Delivery with five-minute recurrence, IST time gate, durable Processing marker and new Pending file creation, reusing the existing Outlook sender. The old moving scheduler is OFF. A synthetic manual run succeeded and its exact payload was archived in Sent. A second run against the final Current.json path succeeded with the existing claim; no repeat release was needed. A claimed synthetic payload is the idle placeholder until the local app replaces it. No live CNS or billing recipients were used. The project flag and local restart have not been verified on the operator's PC; the actual scheduled-window delivery and native Excel/mail rendering remain to be accepted there. The full app build is still not verified in this workspace. See the updated cloud guide for the deployed configuration.

## Faster manual CNS mail (26 December 2026)

The original 14:05 IST delivery had one successful sender run, one Outlook Send action and one exact Sent archive; Outlook self-mail can show sent and received copies together. The manual path now creates a new Pending file immediately, uses cached attachments when the exact snapshot matches, and retains the automatic 17:30–18:00 IST schedule. The shared sender was configured and saved with serial concurrency, separate Processing/Delivery_ claim and no automatic Send retries. No existing batch was resent. Three Node 24 synthetic helper tests passed and stripped server syntax checks passed. Full app lint/typecheck/build and end-to-end direct delivery after the local branch update remain unverified; OneDrive synchronization and trigger latency cannot be guaranteed instant. Pull the updated branch and restart locally, then test the next new eligible record to the operator's address only before using the billing distribution list.

## Local responsive preview – performance pass

The signed-in local preview passed the previous viewport smoke check at 390, 768 and 1440 px with no page-level horizontal overflow. This follow-up caches CNS filtering/sorting and export selections, avoids raw-source scans when standard fields suffice, pages filter options (100 per page with selection preserved), and caches dispatch search strings, filter values, date scopes, sorting, review lists and reporting calculations. Numeric collation and existing OR-based search semantics remain unchanged. No changes to authentication, mail, persistence, business rules or the production branch. 

`node --test scripts/cns-search.test.mjs`: four passing tests using 9,100 synthetic records (search equivalence, suggestion order, numeric sorting equivalence, and complete paged options). Actual Windows operational records were not accessible within this workspace, and the full Next dependencies are not installed here; full lint, typecheck, build and populated browser acceptance remain pending on the isolated preview. Fleet master, official targets and POD/delivery feeds require verified operational inputs before implementing their status metrics.

## Local Operations Management expansion

Added a separate Operations Management menu for Operations Overview, Dedicated Fleet, Daily Target vs Achievement, Pending POD, On-Time Delivery and Freight & Billing. These pages use the same read-only merged dispatch projection and active CNS jobs; they include search, origin/date/status filters, paginated registers, editable verified tracking data and Excel exports. The overview offers cross-register trip/carrier/VIN/dealer/CNS search and drill-down. Existing CNS reporting, account permissions and styles are retained.

- Fleet registration/status/capacity are explicitly maintained by the operator. Observed carrier registrations are unverified until added to the dedicated master, and retired carriers are excluded from current dedicated totals. No GPS status is inferred.
- Daily targets are manual internal dispatch targets with an approved reference, separately by origin and date. Actuals count confirmed CBU rows only; FY actuals are separate from attainment on configured origin-days. Official SOB snapshots remain separate.
- Delivery and POD are recorded per physical origin/trip. A single consistent source TT date may be suggested, not assumed actual. Matched TVPB POD dates may populate the tracker view; no second-leg/primary date is assumed. Unresolved movement conflicts are excluded from OTD and overdue POD classification. POD age starts at recorded actual delivery, strictly over 30 days. Missing delivery or expected dates are unknown, not on-time.
- Freight uses stored CNS requirements and existing ERP billing flags; no rate calculation or invoice issuance is added. Only Admin can record/replace cumulative verified receipts for a current ERP-matched CNS. Receipt totals are distinct from available freight/billing flags, and a corrected CNS number cannot inherit an old receipt.
- Tracker entries persist in the existing versioned dispatch audit ledger. Server-side permission checks restrict fleet/target/delivery changes to Admin or Operations with update permission, and payment changes to Admin. Inputs are validated; stale revision commands fail. Existing source evidence, CNS jobs and master settings are unchanged. Local operations saves explicitly skip the CNS cloud-mail post-commit hook; old operations retain their original behavior. Pages are local-only, not enabled for the hosted backend.

Tests: 11 standalone Node checks passed (four existing search/sort tests, six pure operations validation/reporting tests, one real runCns command integration test). Stripped TypeScript server modules passed syntax parsing. An isolated browser persistence and mobile smoke test has been added, but not run: Next/React/Playwright dependencies are unavailable in this workspace. Full lint/typecheck/build and real operational-data acceptance remain pending on the Windows preview; do not call this a production deployment. No source fixtures, billing recipients, live database, or existing Power Automate flow were changed.

## Consolidated Overall Overview (local preview)

Promoted the previous Operations Overview to a top-level Overall Overview, now the default landing page for local sign-in only, including the mobile Overview shortcut. The online site's default page and CNS dashboard remain unchanged. The overview presents selected-period confirmed dispatch CBUs, CNS required/created/matched/exception counts, OTD, a BID/TVPB monthly dispatch trend, current-day and FY dispatch figures, internal plan coverage, CNS movement breakdown, fleet availability, POD ageing, freight/bill flags and recorded receipts. Today/month/FY shortcuts and origin filters work on actual data; CNS detail links carry the selected dispatch-date cohort and origin into the existing dashboard/mismatch report. Unknown/undated records are called out, official SOB is not inferred, and archive failures show a partial-data warning with retry instead of fabricated values. The overview avoids building inactive CNS register indexes. No changes to persistence, mail, authentication or the hosted deployment.

Two new standalone regression checks validated CNS grouping/denominators, date/origin filtering, and monthly trend counts including zero months. All 13 standalone tests passed. Updated existing browser smoke specifications for the local landing page; Next/React/Playwright dependencies remain unavailable in this workspace, so actual build, browser rendering, and Windows preview application must still be verified.

### 28 Dec 2026 — CNS insight dashboard (local development branch)
- Replaced the previous CNS scorecard with a responsive Transystem-themed insight workspace: completion progress, total/created/pending counts, action centre, six clickable indicators, movement bars with All/Primary/Secondary switch, ranked eligible pending queues, recorded creation-date activity with Daily/Weekly/Monthly periods, ERP reconciliation and the original detailed drill-down table.
- Existing eligibility, CNS creation, pending and mismatch predicates are preserved. All metrics derive solely from the selected live requirements; no sample data, new target assumptions, external chart dependency, database, auth or email automation changes. The activity chart uses the latest valid recorded creation date in the selected cohort and shows 14 calendar days / 12 Monday-based weeks / 12 calendar months (zero-filled), not a fabricated time series. Other ERP statuses are not treated as matched or mismatched.
- Added synthetic tests for count partitions, unknown primary code grouping, ready backlog, creation date/window boundaries and cross-year week/month behavior. Ran `node --test scripts/*.test.mjs`: 16 passed, 0 failed. No full lint/typecheck/build or app-level Playwright test in this scratch environment (project dependencies absent; Chromium executable unavailable). Visual preview is a separate mock-up using screenshot totals, not a live app verification. Branch only; production and Windows installation remain unchanged.

### 28 Dec 2026 — Portal-wide interface refinement
- Shared screen styles cover login, light/dark navigation, mobile dock, account dialogs, search, CNS, monthly, import, email settings, reports and operations. Hosted navigation limits and business data processing remain unchanged.
- Added keyboard page search with multi-word matching, skip link, device-local compact tables above 740px, and Volume/Share controls for confirmed monthly dispatch. Share normalizes each month with data and displays BID percentage. No data shows a dash.
- 16/16 available Node tests passed. Playwright Babel transformed layout, shell, operations, dashboard and responsive spec successfully. Extended the responsive spec for search, chart controls and density. Full browser execution pending. npm lint/typecheck/test/build could not start because eslint, Next and Vitest are absent here. Run these plus npm run test:e2e with project dependencies before rollout.
- Development branch only. No production deployment, migration or email send.

### 28 Dec 2026 — Sign-in and workspace refinement
- Retained the existing carrier image, company logo and authentication paths. Added a responsive access card, touch-friendly inputs, keyboard Caps Lock feedback and progress indicators. Refined the account panel and sidebar controls.
- Added searchable standard/source columns without changing their original indices, an accessible creation-activity table with drill-down, and separate billing download, Outlook routing and manual delivery panels. Existing email configuration requests, delivery confirmations and filters are unchanged.
- Available Node tests passed (16/16). Playwright Babel transformed the edited components and responsive spec. CSS braces checked. Added browser scenarios for login breakpoints, password visibility and the column picker. Full npm lint/typecheck/test/build unavailable (eslint, Next and Vitest missing). Browser scenarios pending because there is no Chromium binary in the workspace.
- Only development/responsive-ux was updated. Windows installation and hosted release remain separate.

### 29 Dec 2026 — Local workspace and filter redesign

- Updated sign-in, theme-aware navigation, dashboard summary, CNS movement tabs, register actions and mobile spacing. Movement bars show the created and pending shares within each movement. The counts still show volume. An empty trend links to Dispatch Data.
- Added one-click origin and period controls, visible date labels, a mobile date disclosure, field value selection by visible page, removable dispatch criteria and live result counts. Search and status on operations pages apply to the register. Date and origin scope carry from Overall Overview to the CNS dashboard.
- Calendar shortcuts use the IST day. The seven-day window includes today. Operations ends at today, CNS retains full calendar months and FY-to-date starts on 1 April. Pending POD covers all dispatch dates, so only relevant controls appear. Clearing dispatch filters restores all financial years in registers. Monthly reports retain the reporting year and as-of date.
- Local verification with synthetic records passed. `npm run lint`, `npm run typecheck` and `npm run build` succeeded with static output in `out/`. `npm test` passed 110 tests across 9 files and `node --test scripts/*.test.mjs` passed 19 tests. `npm run test:e2e` passed 12 tests in Chrome including 13 modules at 320, 390, 768, 1024 and 1440 pixels, role/session checks, imports, reports, dark mode, mobile navigation, date presets and filtered drill-down across the FY boundary.
- After shortening the laptop search hint, rebuilt and reran the five portal and quick filter browser checks. All passed, including a measured 1280px search hint fit check.
- These results cover the local working tree including pre-existing UI edits. The dashboard, sign-in, operations and portal test edits overlapping prior work remain in the working tree. No deployment, live imports, customer data transfer or external messaging. Hosted verification and operator acceptance on representative workloads remain open.

### 29 Dec 2026 — Bcc and CNS Productivity Dashboard

- Admin Outlook settings support Bcc with the existing 30-address total cap. Saving rejects Bcc overlap with To or Cc. Existing configurations open with empty Bcc. Direct Graph requests and manual and scheduled OneDrive payloads carry separate blind recipients.
- The dashboard pairs creation progress with created, pending and ERP discrepancy counts. The work queue ranks movements for ready, on-hold and ERP records. On hold means pending and currently ineligible. These are display categories only. Existing summary, activity, filters and drill-downs remain available.
- Local verification passed with the current working tree. Lint, typecheck and static build succeeded, Vitest passed 110 tests and Playwright passed 13 tests. Simulated Graph and temporary queue tests verified separate Bcc routing. Browser checks covered Bcc persistence and queue switching.
- No live mail, flow changes or deployment. Before relying on OneDrive Bcc, complete and verify the [Power Automate sender mapping](CNS-CLOUD-MAIL.md#bcc-mapping-for-manual-and-scheduled-reports).

### 29 Dec 2026 — Removed bulk selection

- Removed record checkboxes, page selection, selected-only exports, bulk mismatch approval and the field filter’s Select visible shortcut. Dispatch edits now accept one record per request. Individual reviews, filtered exports, imports and saving individually edited CNS drafts remain available.
- Local lint, typecheck and static build passed. Vitest passed 110 tests and Playwright passed 13 tests, including checks for rejected multi-record edits, rejected bulk approvals, absent row selectors and working single-record updates. No data migration or deployment. Hosted verification remains pending.

### 29 Dec 2026 — Operations Dashboard

- Renamed Overall Overview to Dashboard in the local operations workspace, sidebar, mobile navigation and page search. Added an April–March selector with five recent years and a custom date indicator. Current FY ends at today in IST.
- The summary covers origin scope, period trips and active dedicated fleet. The nine KPIs use approved monthly SOB as of the end date, internal plans, dispatch, all-period aged PODs, comparable delivery trips and CNS records. Verified damage and returns feeds remain unavailable. No action panel, freight payment, proximity, GPS, training or invoice-to-exit metrics. The billing register remains separate.
- Local working tree passed lint, typecheck, static build and 110 Vitest tests. A two-worker browser run timed out on the session-expiry alert. All 13 Playwright tests passed with the default single worker, including that check, FY boundary, exclusion checks and responsive navigation. Reviewed synthetic 1440px and 390px screenshots.
- Dashboard integration shares previously modified workspace files. Review those changes together before release. No deployment or external messages.

### 29 Dec 2026 — Second Dashboard KPI

- Target vs Achievement now shows official selected FY attainment through the last completed month, including March for closed years. It uses the approved cumulative period when available, otherwise the ratio of summed approved monthly achievements to targets. Missing months and zero targets show a dash with an explanation. The end date determines the FY for custom ranges.
- Synthetic records produced 462.33% in the weighted calculation test. Local lint, typecheck, static build, 113 Vitest tests and 13 Playwright tests passed. Verified the mobile missing-month message. Actual percentages depend on approved SOB data. No deployment.
- Matched the attachment’s FY caption exactly and moved missing-data explanations to an information button. Seven targeted browser checks passed, including a 462.33% synthetic screenshot and a switch to an origin without snapshots. Lint, typecheck and static build passed. One report test timed out during the concurrent build. All 113 tests passed on rerun with two workers.

### 29 Dec 2026 — Report selection and CNS billing Excel

- Dashboard metrics select their matching report and retain the selected requirement keys. Report preview and export share the same scope; selecting All removes the drill-down. Pending preparation separates existing CNS numbers missing dates into a date-review sheet, avoiding duplicate creation.
- Billing Excel includes consignee name/address and TCS No from matching ERP evidence; 1069 exports include SEC_TPT_CODE and SEC_TPTR_NAME from matching onward-leg evidence. Missing/conflicting values stay blank. No changes to CNS classification, amount calculation, mail recipients, send ledger, scheduler or live data. Existing drafts are regenerated with the new attachment schema when next prepared.
- Report controls use a restrained corporate layout and responsive sizing. Other screen themes are unchanged.
- Synthetic checks: `node --experimental-strip-types scripts/test-report-drilldown.mjs` passed. Full lint/typecheck/Vitest/build and real XLSX/browser acceptance remain pending because this isolated workspace has no installed project dependencies. No live email sent.

### 30 Dec 2026 — Hosted CNS response and Excel export performance

- Authenticated in-memory workspace reuse is keyed by organization, database revision, current caller rights and exact section counts; every read still checks fresh metadata. Initial loads and changed revisions retain complete paged reads and revision validation. Session logout clears the snapshot.
- Export-only audit transaction uses caller membership, workspace metadata and the existing optimistic `cns_save` transaction. No source/job/work rows are read or changed. The browser applies only the returned audit version and log to the exact cached revision; older clients and mismatched revisions fall back to a full reload. Other mutations and Outlook automation are unchanged.
- Excel generation reuses alternating fills and precomputed column classifications, preserving existing workbook format, totals, headers and filters; report sorting is memoized.
- `node --experimental-strip-types scripts/test-hosted-performance.mjs` passed: synthetic 9,100 jobs and 15,069 evidence rows, 28 page/metadata RPC requests to one on unchanged refresh, export audit three RPCs. Tested changed revision, permission changes, partial pages, stale version and access denial. Baseline live refresh approximately 8.7 seconds measured by UI automation. Full app build and live performance verification follow deployment; installed dependencies unavailable in this workspace.


## 30 December 2026 — SOB dashboard UX and reporting filters
- Redesigned only the Target vs Achievement view with FY/month/quarter and report cutoff, movement/group filters, a monthly trend drill-down, movement comparison, performance/search/sort detail filters, selected-period KPIs, scoped revision history and filtered Excel export. Existing import/API/ledger semantics are unchanged.
- Confirmed CBUs and dated provisional records are separate; provisional rows are not confirmed CBUs. Unknown MSIL snapshots and group percentages remain unknown; incomplete movement-month coverage is explicit.
- Local dependency-free Node assertions passed for latest/cumulative snapshots, origin fallback, quarter/cutoff, filters, provisional separation and prior revision context. Added Vitest regression coverage; full dependency-based checks and hosted UI verification await deployment.

- Cloudflare Pages deployed `f85e2f8` successfully. Live administrator smoke test verified FY through November (1,272 target, 4,675 achievement; 16/16 movement-month reports), Q3 movement filter, group filter, portal coverage and reset. Visual review prompted compact chart labels and one-decimal displayed attainment; exports retain source and calculated precision. No production records modified.


## 30 December 2026 — Simplified SOB dashboard
- Removed confirmed/provisional dispatch metrics from all SOB dashboard sections and Excel export sheets at operator request. Four official performance KPI cards now occupy one desktop row and two columns on mobile. Underlying data, group filtering, SOB revision history, CNS workflows and email automation unchanged.
- Static regression checks passed: four KPI cards, responsive four/two-column grid, all six export sheets have matching headers and row lengths, no confirmed/provisional columns or dashboard labels. Hosted build/visual checks pending.


### 30 Dec 2026 — isolated SOB dashboard read
- Cold navigation baseline: 7.3 s (live browser click to SOB overview; earlier observed workspace stall). SOB was gated by the complete CNS workspace and built an unused VIN dispatch register.
- Hosted read now uses an authenticated, organization-pinned, approved-SOB-only projection through the existing Pages Function; bounded pagination includes archived revisions and fallback reads only work pages. No schema migration or data write. The browser holds only session-instance snapshots and revalidates on entry or refresh, clearing the cache after a successful SOB import. 
- Dashboard calculation and six-sheet Excel output retain official cumulative snapshot semantics. FY/group choices derive from official snapshots, not unrelated dispatch-only data. No changes to CNS generation/reconciliation, mail, other export or SOB import commands.
- Synthetic Node regression harness passed 31 assertions/cases (projection, 501-row pagination, access/organization checks, work-only fallback, 27 filter parity combinations and cutoff semantics). Vitest, ESLint, Next typecheck/build not installed in this runner; automated Vitest cases added; deployment build and live smoke pending.
- Follow-up: installed development dependencies, restored migration fixtures, verified all 139 Vitest tests (14 files), TypeScript, and static Cloudflare build using synthetic public configuration. Fixed the React lint warning in the SOB effect. The first Cloudflare build failed without accessible logs; retrying deployment with corrected effect.

### 31 Dec 2026 — SOB incremental reads and analytical charts
- Existing authorization and approved snapshot source remain unchanged. Added optional immutable SOB revision cursor to the dedicated read; incremental reads omit existing archives, full reads remain available and fallback returns a complete work-only projection. Browser session cache deduplicates overlapping authorized requests, reuses data within 15 seconds, performs a full read after five minutes or on explicit refresh, and invalidates after SOB import. Prefetch starts after CNS dashboard paint; no database schema/data or email changes.
- Added server timing for the SOB projection; grouped snapshots by report month before calculating the latest official rows. Archived history renders only when expanded, paginated 50 per page; all rows remain available in the Excel export.
- Added full-width chart with common labeled axis, volume / achievement percent (100% reference) / signed variance modes, hover/focus detail, selected-month drill-down, and shared movement scales. Four KPI layout and filtering/export logic retained. Zero targets remain N/A for attainment; missing reports distinct from zero.
- Before release browser navigation baseline 2.04 s. Synthetic tests: 146 Vitest tests across 16 files passed; ESLint, TypeScript and Cloudflare static build passed using local synthetic public configuration. Live release verification pending.

### 31 Dec 2026 — Chart.js dashboard visualization
- Integrated Chart.js 4.6.4 with a shared, lazy-loaded, selectively registered runtime and responsive, theme-aware canvas charts. Existing data and accessible record actions remain available independently of canvas loading.
- Official SOB trend supports grouped volume bars, achievement percentage line with 100% reference, and signed variance bars; missing data stays null, zero targets have no attainment, and selected periods are highlighted. Monthly keyboard/touch drill-downs and two-movement comparisons retain the existing filter and snapshot logic.
- CNS dashboard uses stacked activity and movement charts, a completion ring, and an ERP-status doughnut. Existing record actions, activity table, filters, and control-tower calculations remain intact. No API, schema, data, import, export, or mail automation changes.
- Regression tests: 148 Vitest tests across 17 files passed, including chart dataset null/zero, signed variance, and movement/activity count parity. ESLint and TypeScript passed. Hosted deployment and browser acceptance pending.

### 31 Dec 2026 — Enhanced Chart.js presentation
- Kept the verified registry version Chart.js 4.6.4; no package or lockfile updates. Shared native Chart.js presentation adds restrained responsive gradients, themed tooltips, readable collision-aware direct values, activity/movement stack totals, and a centered ERP requirements count. Dense labels are omitted instead of overlapping; exact values remain in tables and tooltips. SOB month chips also display official target and achievement, with missing reports distinct from zero.
- Existing three SOB chart modes, selected-month drill-down, data/cache paths, four KPIs, Excel exports, history, CNS treatment, and mail automation remain unchanged. No database migration/write.
- Validation: 151 Vitest tests in 18 files, ESLint, TypeScript, local static production build and Cloudflare production build passed. Synthetic Chromium Playwright test passed at 1440px and 390px; verified painted charts, all SOB chart modes, exact filtered KPI totals, movement, activity, ERP and completion chart states, dark theme, and no page errors. Visually inspected desktop/mobile screenshots. Browser test-only Chromium was installed outside the repository; no runtime dependency added. Live authenticated verification pending.

### 31 Dec 2026 — Motion UI interaction polish
- Pinned Motion 15.0.4 and lazily imported the native Web Animations API mini entry point (motion/mini). Existing React UI remains native; short 160–220ms compositor-only cues for page/heading changes, drawer and overlay, dialogs, chart mode switches, KPI value feedback, and selected controls. No count-up of operational figures, layout remounts, animation-driven loading, or added database requests.
- Reduced-motion preference is checked before loading/playing, and active cues cancel on preference change, hidden tab or unmount; slow arrivals skip the cue rather than interrupt the visible page. Initial and interactive content stays usable if the module or browser animation fails. Existing drawer focus trap, native dialog, filters and keyboard actions are preserved.
- Package-lock comparison confirmed only Motion and its three required packages added, with no unrelated package upgrades. No DB/API, SOB history, Chart.js calculations, Excel export, CNS logic or mail automation edits.
- Tests: 153 Vitest tests (19 files), ESLint, TypeScript, local static build and Cloudflare build passed. Synthetic Chromium: chart-presentation regression passed; new Motion interaction regression passed separately (1440px/390px, chart/dialog/drawer cues, focus restoration, no horizontal overflow, reduced-motion cancellation, no page errors). Temporary test Chromium outside repository. Live authenticated visual acceptance pending.

### 31 Dec 2026 — Branded login interaction polish
- Extended the existing lazy Motion mini runtime to the sign-in panel, introductory text, validation notices and password/OTP controls. Short, interruptible effects honor reduced motion; no animation blocks authentication or form interaction.
- Refined sign-in focus styling, logo, primary button, dark-mode treatment and mobile touch targets. Corrected hosted sign-in help to describe the actual username/password flow. Authentication, permissions, session handling, database, reporting and email workflows unchanged.
- Validation: 153 Vitest tests, ESLint, TypeScript, local and Cloudflare production builds passed. Synthetic Chromium login regression covered 320–1440px, password visibility, failed sign-in, help dialog, theme, reduced motion and no page errors. Existing local admin/operations successful sign-in regression passed with synthetic accounts. No production credentials used.

### 31 Dec 2026 — Monthly-report-only Dispatch Data
- Replaced the default Dispatch Data register with a source-only projection of current IMP-01 (Primary) and IMP-02 (Secondary) evidence. It never joins CNS jobs, ERP, TVPFret-only evidence or legacy CNS decisions; no job-driven date guessing. Existing historical operational reconciliation and archive/CNS review are retained separately under CNS Data Import. Imported archived monthly report rows use the same 22 official header positions plus additional non-CNS source columns discovered from evidence. Raw identifiers and values are retained, and legacy normalized monthly fields are used only to recover available data.
- Added movement, month, all-field search, exact-field/blank filters, historical April–November 2026 shortcut, missing-cell counts, configurable columns, sorting, 25-row pages and filtered Excel export with separate Primary/Secondary sheets. The period uses recorded dispatch date, otherwise invoice date; missing data remains blank. Archive-only or TVPFret-only rows are not represented as monthly report rows.
- Added permission-checked, optimistic-versioned completion of blank historical fields with mandatory source note, immutable original raw/normalized evidence and per-field audit. The supplement lives in the existing evidence JSON, is report-only and does not rebuild CNS, change SOB, or trigger local mail preparation. No schema migration required. Unavailable original monthly files must be imported before their records can appear; actual April–November completeness has not been independently verified.
- Validation: all 156 Vitest tests (20 files), targeted hosted service and register tests (13 tests), ESLint, TypeScript, local and Cloudflare production builds passed. Synthetic Chromium browser regression passed for monthly-only filtering, field completion, preserved identifiers, two-sheet Excel export and 390px layout. Live authenticated acceptance pending.

## 31 December 2026 — Animated login carrier

- Reused the existing Motion mini runtime and carrier artwork; added native transform-based camera movement, a running truck/road detail and a pause/play control. Respects reduced motion and hidden tabs; animation is cleaned up on sign-in. No login, database, or mail settings changed.
- Local lint, typecheck, 159 unit tests and static build passed. Local Chromium executable is incomplete; login browser acceptance is included in the branch CI before release.

## 31 December 2026 — Full-size photo carrier drive animation

- Use the exact existing carrier photograph with a CSS silhouette, independent vehicle motion, projected spinning wheel hubs, landscape parallax and scrolling lane markings. No generated replacement logos or vehicle artwork. Keeps pause/play, reduced-motion and hidden-tab cleanup.
- Browser acceptance checks the photo loads, vehicle transform changes, wheels and road animate, and stopping disables animations. Production release gated on CI and hosted preview inspection. No database/authentication/mail changes.

## 31 December 2026 — CNS email signature

- Added approved business signature to the shared CNS email HTML, preserving report tables, scope, attachments and recipient settings. Local Outlook and online Edge source use the same formatter. Tests assert signature presence once, valid contact links and continued freight exclusion. No message sent, database migration or automation change. Live Edge runtime must receive a signature-only release separately from the Pages frontend.

### Restore original pre-truck-animation login — 31 Dec 2026
- Restore login markup, styles, original static carrier image and shared motion implementation from production commit b8ab0ff; remove later truck scene assets. Authentication code unchanged. Retain current email signature removal, automation and business logic.
- Restore responsive login regression with additional still-image assertions. Production release gated by verification.

### 31 Dec 2026 — All-section workspace warm-up and read reuse
- Start dashboard independently of activity; the chart retains its own refresh and error handling. After the first paint, fetch the authorized requirements projection and prepare a full workspace in the background. On early navigation, share the same in-flight requirements/workspace read instead of duplicating it; after warm-up, ordinary section navigation uses the in-memory verified state.
- The full read skips already loaded jobs only if fresh database metadata confirms identical actor, rights, revision and job count; final metadata and complete page checks remain. No persistent customer data cache, no changes to writes, authentication, RLS, database data or email processing. The original 2500-row fast RPC and 1000-row fallback remain.
- Synthetic Node benchmark (9100 jobs, 15069 evidence rows, 20 work rows; artificial 50 ms RPC latency): 14 cold full RPCs, 10 after requirement projection, 1 unchanged refresh. Complete record parity, revision invalidation and caller/permission checks verified; simulated timing is not a production SLA. Vitest regression added. Live signed-in performance remains subject to connection and database response.

### 31 Dec 2026 — Derived-view speed and local navigation timing
- Cache immutable CNS value/search/date-suggestion indexes and monthly dispatch columns/rows/search for each verified snapshot. Warm the indexes in idle time after the dashboard is ready. Memoize source header mapping and layout instead of re-normalizing it for every row. Synthetic parity benchmark with 5117 monthly records: 2113 ms before, 139 ms after on the same runtime; columns and rows deep-equal. Existing deduplication, missing field checks, report rules and raw payload exclusion unchanged.
- Email status reads use the existing Admin-authorized Edge read path without redundant browser auth/membership round trips; save/send unchanged. Local DOM attributes report click-to-ready-render timing without transmitting telemetry. All changes are read-only presentation/request-flow optimizations; no database changes or email operations.

## 2027-01-01 — Retire Dispatch Data and Target vs Achievement

Removed their navigation, page components, SOB import selector, SOB client reads/prefetch, and Dispatch Data idle processing/polling. The six CNS sections retain existing trip/VIN evidence, freight evidence, ERP matches, reports and email. Dedicated target and dispatch data must be inspected separately before database deletion; shared source records and immutable audits are not disposable. Regression tests cover six-section navigation and absent retired requests.

Production release `1c41fc0`: GitHub Actions run 53114428405 passed lint, typecheck, unit tests, email-format tests, build, and desktop/mobile Playwright. Live signed-in portal verified all six sections, absent retired shortcuts, and six CNS-only import source options. Production database cleanup on 1 January 2027 backed up all 32 SOB records in the restricted, RLS-enabled `private_retired_modules.sob_dispatch_work_20270101` table with zero missing records; removed all 32 from `public.dispatch_work`, and added a check constraint blocking new SOB records. Post-operation counts: 0 active SOB, 32 recovery rows, 9,291 CNS requirements, 15,543 evidence rows, 8 batch journals and 390 import reviews. Legacy dispatch_records and sob_snapshots were already empty. No shared data, immutable journals, mail configuration or authentication was deleted. The equivalent idempotent migration is documented in 20270101090000_retire_sob_projection.sql; no permanent purge of the recovery copy was performed.

## 2027-01-01 — security and usability hardening (candidate)

Audit of live branch 1c41fc0: existing same-origin API checks, scoped database rights, strict static CSP, Admin-only account management, session storage, and versioned writes are good foundations. Findings: sign-out failure or expiry could leave a re-openable local authentication session; visible-page restoration should re-check permissions and expiry; hosted account form offered unsupported password resets and bulk account reset; the workspace lacked last-checked and offline state; manual billing workbook downloads lacked the standard export audit. The online mail POST endpoint previously buffered a whole request before checking its character count. The dedicated query-string pull capability and old JWT validity until expiry remain deployment-level risks; migrate the OneDrive connector to header-based authorization only after a coordinated flow test. No test of production credential guessing or mail sending was performed.

Candidate changes: local fail-closed sign-out latch, active visibility/restore membership check, password masking on hidden tabs, correct hosted account fields and confirmation for Admin elevation, consistent account and CNS API headers/declared size guards, bounded mail POST body, additional browser isolation headers, compact workspace verification and offline display, and standard audit for monthly/FY billing workbook downloads. No new business calculations, automatic database refreshes, schema changes, email scheduling changes, or login visual redesign. Added synthetic tests for local lock, streamed UTF-8 limits, preflight rejection, and offline status. Requires CI and production approval; mail function changes require a separate approved Edge Function deployment and verification of the existing scheduled flow. Server-enforced session timeout/MFA policies, dependency advisories, RLS cross-org tests against hosted environment, backups, and credential rotation require operator review. No security guarantee is asserted.


### Production release verification — 1 January 2027
- Release commit `cc3fd3413ba8616b7d14c55167d5b1b580d5c888` fast-forwarded `deployment/cloud-staging`. Cloudflare Pages dashboard confirmed production points at that commit (deployment `c0deb23d-f25f-438d-a8e2-8bd9c7f18159`); custom domain login rendered. GitHub Actions 53150464876 passed lint, TypeScript, mail-format tests, 168 unit tests, build and 5 Playwright scenarios.
- Through authenticated Supabase dashboard, read existing generated Edge bundles and applied only the exact tested security deltas. `cns-online-mail`: preserved the live rotating RSS capability flow (not present in the versioned source) and existing GET handler verbatim, added streamed UTF-8 request limit, content-type/length preflight and JSON syntax error handling; deployed code re-read before deployment. `cns-workspace`: preserved other bundled modules, added early declared request size check and response security headers; removed retired Dispatch/SOB operations from the accepted command set in line with the versioned service. Supabase Overview independently confirmed fresh deployment timestamps on both. No live records, schedules, recipients, secrets, JWT settings or automation flow were modified, and no email was sent to test.
- Important source drift: the deployed mail GET/RSS handler differs from repository source. Do not overwrite the live function with a repository-only rebuild until the existing rotating-key RSS flow and report behavior are reconciled in a tested, versioned source patch. This release intentionally preserved the deployed variant. Signed-in production workflow and scheduled Outlook delivery were not exercised in this release; frontend regression tests used synthetic data. Dependency installation reported 6 advisories (3 moderate, 3 high) still to classify and remediate.

### Remove Excel clipboard CNS entry — 1 January 2027
Removed the shared paste panel across all four CNS movements, its draft parser and paste-only styling/tests. Preserved manual row edits, Save all, file-based imports, pending Excel export, authentication, database, report calculations and mail automation. Added regression assertions across the six workspace pages and all four movement tabs, plus mobile checks at 360, 390 and 768 pixels. Requires verification before production release.

### Workspace copy cleanup — 1 January 2027
Removed redundant instructional sentences and shortened operational context in dashboard, imports, mismatch review, email reporting and navigation. Preserved labels, required status/validation, permission and action-specific confirmation warnings, dates and limits, source requirements, login design, workflows, data and automation. UI copy only; added desktop regression assertions across six sections and existing mobile suite.

### Per-user feature switches — 1 January 2027 (development candidate)
Admin > My account > User Management > Feature access: select any active Operations member and independently switch new-record import, imported-record updates, manual CNS/remarks, ERP import/reconciliation, and report downloads/printing on or off. Existing account role/disable controls remain. New Operations users start read-only; existing Operations retain their historically available permissions on migration. ERP requires update permission; ERP imports may populate blank CNS entries, and permitted operations retain automatic derived reconciliation. Admin-only role changes, masters, correction, mismatch approval, and email settings are not delegated. Dashboard and shared operational record viewing remain available; these action controls are not a data-loss-prevention or per-record confidentiality layer.
Role, permission and account changes are scoped to the organization and audited. Both SQLite and hosted workspace service validate feature rights, and the hosted write RPC locks and verifies the current membership and feature snapshot before calling the unchanged privileged save function. Operations cannot assign switches. Session verification refreshes the capability fingerprint; backend revocation is enforced immediately on subsequent writes, including stale clients. Browser reports await authorized export audit before downloading.
Release sequence: back up the production database, verify the actual deployed function signatures and existing cns_save grants, test the additive migration on a staging database, apply it before promoting the frontend, and reconcile/deploy the cns-workspace Edge bundle without overwriting deployed-only code. No production DB migration, account changes, or live deployment are authorized by this development candidate. CI uses a disposable PostgreSQL fixture (not full production schema) and synthetic local and API tests. 

Verification: GitHub Actions run 53178713265 succeeded at functional commit 4570e0374bdc5741b0fa726f423c6a622701944e: lint, typecheck, email-format tests, 172 unit tests across 26 files, production build, 5 Playwright scenarios (including mobile Admin switch ON/OFF), and disposable PostgreSQL access-control migration tests. The first run exposed a standalone SQLite email fixture incompatibility; fixed by keeping account-role triggers in the complete account schema. Production remains at 7a278f5; no live changes, no actual user permission changes, and no customer data was used.


### Independent ERP Query permission (02 Jan 2027)
ERP Query preview, import/commit and explicit reconciliation now use the dedicated Operations feature switch independently of dispatch import/update permissions. Admin-only mismatch approvals, existing automatic reconciliation after permitted operations and manual CNS permissions retain their original controls. Added a versioned migration replacing only the permission wrapper (no data changes), tests for real synthetic ERP import/reconciliation and database grants/revocation; CI run 53277749512 passed lint, typecheck, mail regression, 173 unit/integration tests, static build, browser tests, and PostgreSQL feature checks. Production migration applied with guarded replacement and a private definition backup; live Edge Function redeployed; Cloudflare production commit ef309fa published and the authenticated Admin Feature access screen verified. Existing user switch selections were not modified.


### Hosted login recovery (02 Jan 2027)
Session verification now separates expired/changed sessions, confirmed membership denials, unverified email, invalid credentials and temporary service failures. Temporary read-only checks retry once; persistent failures close the local session and reveal the normal sign-in form with a safe explanation. Concurrent checks are coalesced and superseded responses cannot restore old access. Existing authentication expiry policy, ERP feature permissions, database, email automation and static login design remain unchanged. Added hosted-adapter and session-classification regression tests. GitHub Actions run 53293556148 at adf3f6b70d15cbb9912e1f39f54466985a801b7f passed lint, typecheck, mail regression, 183 unit/integration tests, static build, 6 Playwright tests and disposable PostgreSQL permission checks. Production deployment/cloud-staging advanced from ef309fa to adf3f6b without force. After publication the public portal served changed frontend assets and rendered the expected sign-in form; no application console errors were observed. Authenticated production login and the Cloudflare dashboard commit identity could not be independently verified (browser connection unavailable). No database migration, permission modification or email changes were made.
