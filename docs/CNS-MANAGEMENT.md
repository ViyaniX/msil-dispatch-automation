# CNS Management

TLI MSIL Digital opens **CNS Productivity Dashboard**. Use **CNS Management** for the CNS tools. On mobile, open the menu first. Creation in TLI ERP remains manual. Outlook delivery is optional and off by default.

## Historical Dispatch

Local administrators can compare historical BID and TVP-B workbook rows with Monthly Trip Details without changing current CNS entries. The tab is separate from CNS Data Import. A match confirms the trip comparison only. It does not confirm a CNS, determine eligibility or trigger Outlook delivery.

### Historical Imports

Use the separate **Historical Imports** page as a local administrator. Choose IMP-03 for Bangalore Primary, IMP-04 for Nagpur Primary or IMP-05 for Secondary. If available, add monthly trip reports as IMP-01 or IMP-02. Choose up to 36 files for the same source, preview and select **Save and match**. The limit is 25 MB per file and 40 MB per request. You can add files in any order. Saving a monthly file rechecks previously uploaded freight.

Every parsed cell from the first sheet or report table is stored privately, including original headers, extra fields, out-of-period and unlinked rows. Select a saved filename to search those columns. The application deduplicates identical parsed reports per source. Removal excludes a file from matching and retains the source and audit event locally. The workbook contents and file list are restricted to admins. **CNS Data Import** continues to use live retention rules.

**View monthly results** opens **Historical Dispatch**. New uploads use the staged workbook and only the files saved in Historical Imports. **Earlier comparison** accesses the old partial staging data and live monthly lookup separately.

### April–November 2026 reports

Download one month or all eight. Each month contains Primary and Secondary sheets using the December Monthly Trip Details headings. The dispatch sheet's Dispatch Date determines the month. A missing date retains the source month for review. The Review sheet identifies source rows, exceptions and reconstructed records. Empty cells indicate unavailable information.

**Dispatch date and CBU checks** uses the main CNS preparation rules on an isolated copy of historical evidence. Select a movement to compare Trip No, load, registration and separate quantity and date results. 1068 uses direct dealer Monthly Trip Details. 1070 uses the matching stockyard report. 1069 requires a non-TLI handoff and uses the second load and registration. A second leg shares the BID dispatch date and can repeat the same vehicles as 1070. Do not add the 1069 count to physical CBUs. TVPB to Dealer uses SEC_LOAD_NO and SEC_REG_NO. SEC_LOAD_DATE is a load date and may differ from dispatch. INV_DATE and POD_DATE cannot independently confirm dispatch.

The CBU comparison uses distinct nonblank VINs per dispatch trip, with missing or repeated VINs flagged. TVPFret QTY is checked independently of linkage, carrier, date and ERP readiness. Inspect Link checks and Main app issues before operational use. Load quantities compares the workbook's repeated count once per load against distinct VINs in that movement. The load count can span several Trip Nos.

**TVPFret only** identifies trips absent from the entire dispatch workbook in that movement. Each missing trip appears once in the corresponding monthly draft. The provisional month comes from Primary INV_DATE or Secondary SEC_LOAD_DATE. Conflicting months remain in the combined exception list. Check the source evidence before confirming missing VINs and dispatch dates. Provisional trips disappear from this list when the dispatch source contains the trip. This report does not add trips to the live register.

Matched monthly rows supply official fields. Otherwise the export reconstructs available fields from dispatch and unambiguous freight evidence. FOR_CD supplies For. For Primary, T_MODE supplies MODE and TOT_FREIGHT supplies TRIP FREIGHT once per trip. This was checked against 57 linked December Primary records. December's 221 linked Secondary rows had no TRIP FREIGHT. It stays blank unless the monthly file supplies it. Neither leg amount substitutes for total freight. GR Number is never populated from CNS. Check missing fields, direct dealer trips, unlinked records and conflicts against original reports before any operational use.

Under **Historical Dispatch**, choose the movement and **TVPFret by Trip No**. Expand **Monthly breakdown by invoice date** or filter by month and status. Select a Trip No to compare the monthly-style records with the source file and freight rows. This projection uses the dispatch workbook and staged monthly files. It does not create an official monthly file. December dispatches with November invoices are included in the November invoice view.

TVPFret joins by movement, stockyard and Trip No. Primary uses TRIP NO, LOAD_NO, REGN_NO, PRIM_FRET_AMT and separate SEC_FRET_AMT. Secondary uses TRIP, SEC_LOAD_NO, SEC_REG_NO and SEC_FRET_AMT. Conflicting amounts and differences in invoice date, load, carrier, quantity or supplied VINs require review. One trip is counted once even across repeated files and VINs. Direct dealer trips use Monthly Trip Details instead. A freight match does not confirm the monthly VIN audit or ERP reconciliation.

### Monthly Trip Details verification

1. Choose **Historical Dispatch** and select Primary BID or Secondary TVPB to Dealer. Confirm the movement yourself because the monthly reports share headers.
2. Add the original reports in **Historical Imports** and review the projected matches. The comparison uses March through November 2026 invoices. Remove an incorrect report under **Saved files**.
3. **Workbook month** uses the historical Month column. **Dispatch date** and **Invoice date** use the corresponding dates independently. A March invoice dispatched in April appears under March by invoice date and April by dispatch date. December dispatches with November invoices may appear under the invoice view. The period never limits the VIN lookup. Monthly-only rows use invoice month.
4. Review Waiting, Review, Matched and Monthly only. Select a workbook row number to compare identifiers and inspect historical dates, CNS, formula fields and merge anchors. Counts represent physical rows. Never sum repeated vehicle counts or infer shared CNS numbers.
5. Match by Trip No within the movement, then check the normalized VIN. A VIN found under another trip is flagged for review. Trip, load, carrier and invoice date must agree. Compare engine numbers when present on both sides. Missing, ambiguous or cross-movement VINs require review. Identical overlap across monthly downloads is counted once. Correct source discrepancies before migration.

For initial local setup, run `python scripts/stage-dispatch.py "path-to-workbook.xlsx" --stage` from the project root. Omit --stage to inspect only. The local helper reads only the two expected sheets. It uses saved formula values, skips trailing styling and resolves explicit vertical merges. Blank cells outside merges remain blank. It refuses to overwrite the private snapshot at data/access/dispatch-history.json. Keep the workbook and local access directory private. Staging does not expose the workbook on Cloudflare or promote data into the CNS register.

## Adding a report

Open **CNS Data Import** and choose **Import source**. Drop one XLS, XLSX, CSV or HTML report onto the dashed area, or choose **Browse files**. The portal reads the first sheet and shows the filename, row count and detected columns. Choose **Replace file** or drop another report to switch files. **Clear report** removes the current selection and preview. Check the mapping and select **Preview import**. Review the changes before choosing **Commit import**. Dropping a file alone never changes saved records.

## Pending CNS and reconciliation

**Export pending Excel** and **Reports & Export → Pending CNS Preparation** use CNS Date, Customer Name, CBU Quantity, Branch Code, Consignee Name, Consignee Address, Invoice Date, Trip No, Freight Amt and Carrier No in that order. Carrier No uses the second-leg registration for 1069. CNS Date is the proposed entry date. Exporting leaves the CNS unsaved. The configured branch defaults to CBBN. Freight is an Excel number with two decimal places. Unknown freight stays blank. The portal displays rupees with Indian digit grouping. Every difference in the mismatch export includes the saved CNS number.

Upload a fresh ERP Query Details file after upgrading. Older evidence may lack consignee and invoice details. Preview the mapping and review held rows, rejected values and branch warnings before committing. Check the reconciliation status in **Reports & Export** and review differences in **Mismatch Report**. Existing CNS numbers and dates remain protected. Rows outside the configured branch cannot supply a CNS or match.

## Field filters and mismatch decisions

Open **Filters**, choose a field and search its values. Tick one or more values, including Blank where available. Choices in one field are alternatives. Choices across fields must all match. The list includes register fields, Branch Code, mismatch comparisons and imported source columns linked by trip. The serial number is generated after filtering. Use **Clear field** for a single field or **Clear filters** to reset the view. Mismatch filters apply to the same difference row in the table and filtered mismatch export.

In **Mismatch Report**, select **Review** or **Update**. Compare the displayed system and ERP values for the entire trip and customer code, including other differences outside the current filter. An administrator can select decisions for multiple fields and save them with a reason.

- **Approve** accepts equivalent consignee names or addresses for this CNS and preserves both originals. Approving one field does not clear another. The record moves to ERP Matched only after every discrepancy is resolved.
- **Reject** keeps the difference open with its review decision. Review again to approve or correct it. Reconciliation discards decisions if the compared values or identifying ERP evidence change.
- **Update field** proposes the ERP value for consignee name, address, carrier or invoice date. Check or edit the proposed portal value before saving. The change applies only to this requirement. An unchanged source preserves the correction on reprocessing. A changed source field replaces it. Original evidence remains available in linked source rows.
- Correct the CNS number and date in the CNS correction form. Resolve customer identity, duplicate numbers, VIN counts and billing flags at their source or in the applicable master. Reimport the corrected evidence. Those controls cannot be bypassed through address approval.

For repeated differences, an administrator can use **Mismatch Report → Bulk approve field**. Filter the report first, choose the consignee name or address, and expand each value pair to check the affected trips, customer codes and CNS numbers. Selecting a pair includes every matching record across the filtered pages. Check any previously rejected differences, enter a reason and approve up to 5,000 differences at a time. Other fields remain open for review.

Review changes may qualify eligible records for configured Outlook automation. The change history shows the reason, actor and values.

## Outlook billing workbook

Open **CNS Email Reporting** to download the current monthly or financial year workbook. Each download contains active, ERP-matched CNS for the period, including previously submitted records. The six tabs are **Customer Summary**, **Consolidated Data**, **1068**, **1070**, **1069** and **Secondary**. Shared workbooks exclude freight and remarks. Downloading a file sends no email.

Automatic submission runs on the local server only. Cloudflare Pages users can download the workbook manually. Keep secrets out of browser builds and source control.

1. Obtain approval from the mailbox administrator and billing team. Use a dedicated Microsoft Entra application with application-level Mail.Send authorization restricted to the designated sender mailbox. Have the Microsoft 365 administrator verify effective mailbox scope before use. See [application authentication](https://learn.microsoft.com/en-us/graph/auth-v2-service) and [Graph sendMail](https://learn.microsoft.com/en-us/graph/api/user-sendmail?view=graph-rest-1.0).
2. Set the four server-only variables in the local .env.local file using the placeholders in .env.example. TLI_GRAPH_TENANT_ID and TLI_GRAPH_CLIENT_ID are directory and application GUIDs. TLI_GRAPH_CLIENT_SECRET is the secret value. TLI_OUTLOOK_SENDER is the sender mailbox UPN. Restart the local server. The settings screen checks their presence and format. Only submission verifies Microsoft authorization.
3. As Admin, open **CNS Email Reporting**. Enter billing recipients and optional Cc and Bcc addresses. Separate addresses with commas or semicolons. The limit is 30 unique recipients in total. Keep Bcc separate from To and Cc. For OneDrive, verify the sender flow Bcc mapping before use. Review the subject and sender. Keep **Auto Mail** off for manual delivery. For scheduled delivery, follow the [cloud queue setup guide](CNS-CLOUD-MAIL.md) and test with an approved mailbox and synthetic records first.
4. The initial settings save sets the eligibility cutoff. The email body lists newly reportable CNS, and the attached workbooks include consolidated monthly and financial year records. Changing the Auto Mail setting preserves the cutoff. Verify the delivery status before retrying.
5. Check the popup and the last submission under Outlook settings. Graph acceptance means submission for processing. Confirm delivery separately. The local database tracks Trip No, code and CNS number so repeated reconciliation skips accepted submissions. A corrected number on an eligible trip can qualify again. Preparation failures and explicit rejection are retryable on a subsequent update. For uncertain submissions, including interrupted requests, check Sent Items and confirm with billing before manual delivery. Reserved or uncertain entries stay blocked from automatic resubmission. Verify the ledger before re-enabling automation after restoring a database.

The direct Graph path limits combined base64 attachment content to 3,700,000 characters. If the limit is exceeded, review the downloaded workbooks and recipients before sending manually. The saved CNS update survives a mail failure.

## Current month

The dashboard, 1068, 1070 and Secondary registers, ERP comparison, mismatch report and filtered exports default to **Dispatch Date** for the current month in India. The 1069 update register keeps its separate Invoice Date and POD Date choices and defaults to Invoice Date. **Clear filters** includes records without a dispatch date. **This month** restores the current calendar month for the selected date basis. Changing the filter does not modify stored dates.

## Operating procedure

1. Open **CNS Data Import → Masters, addresses & import permissions**. An administrator can review the default TVPB and TVPN addresses, add approved BID dealer groups and set TLI aliases. Check the CBBN branch and billing flags. Enter a change reason to save and revalidate. The standard direct delivery groups are GUJ, KT and PUNE. A new installation has no Secondary customer mappings. Use **Primary TPT Mapping Master** to enter the ERP customer names and codes.
2. Choose the monthly source explicitly. Select a report or paste a table, confirm its header and review the column mapping. Confirm VIN coverage and movement origin. The optional historical trip lookup is read-only. Preview changes and resolve conflicts before committing. Upload the corresponding TVPFret reports. Updated sources retain previous omitted records. The portal disables **Commit import** when the preview finds only unchanged or skipped rows and no changes to apply.

   Use **IMP-01 · Monthly Trip Details · Primary** for 1068, 1070 and 1069. A stockyard trip can have both 1070 and 1069 from the same Primary record. Select **IMP-02** only for a separate Secondary movement. If a new monthly row has the same trip and VIN as a row in the other source, preview flags a conflict. Verify the source and remove incorrect copies from the upload before committing. A VIN appearing on different trips still requires review.

   Reimporting monthly or freight reports recalculates affected movements and their dependencies. A serial number change alone is ignored. Changes to original monthly columns such as DUIC NO are retained even when they do not affect CNS preparation. Existing conflicts stay in place until reviewed. For locked pending rows in **CNS Created Data Update**, check the reason below **CNS Status**.
3. For CNS numbers already issued in ERP, go directly to **CNS Data Import → IMP-06 · ERP Query Details**. Choose the query file, select **Preview import** and review **Fill and reconcile** and **Held** rows. **Commit import** saves the matched CNS entries and runs ERP reconciliation together. Preview alone leaves the database unchanged.

   **CNS Created Data Update** remains available for manual entry in 1068, 1070, 1069 and Secondary. Check the suggested date against the actual ERP creation date, enter the CNS number and save one row or use **Save all**. A valid date and number are both required. Reimports preserve saved values.

   To correct an entry in **1068**, **1070**, **1069** or **Secondary**, select **CNS Created** or **All statuses**. Administrators can select **Update** in the Action column to open the saved number, date, time and remarks. Enter a correction reason of at least five characters, select **Save correction** and confirm. **Cancel** discards the changes. **Details → Change history** shows the previous values and reason. The same **Update** action is available on saved records in **Mismatch Report**. Each update applies only to the selected trip and customer code.

   | Movement | Suggested CNS date |
   |---|---|
   | 1068 and 1070 | Primary monthly invoice date, also the initial dispatch date |
   | 1069 | INV_DATE in the corresponding Bangalore or Nagpur TVPFret Primary report |
   | TVPB Secondary | SEC_LOAD_DATE in TVPFret Secondary |

   A missing or ambiguous source date leaves the input blank. Enter the actual date manually. This field never changes the invoice, dispatch or freight report dates. Open Details for the source date, original rows and dependencies.

   For Primary 1069, prepare the challan in ERP using the second-leg Load No and Carrier No from the same TVPFret Primary row (SEC_LOAD_NO and SEC_REG_NO). Keep the original MSIL trip number and invoice date. Resolve missing or conflicting second-leg details before creating the challan. The related 1070 keeps the BID load and carrier.

   For 1070 plant-to-TVP trips, an authorized user can record a CNS already issued in ERP while the TVPB or TVPN address, freight or invoice date is pending. Check the suggested invoice date against ERP, change it if needed and enter the CNS number. If there is no suggestion, enter the date manually. A missing address or invoice date still affects eligibility. Freight is optional for Primary 1070 and 1069. Resolve any movement conflicts before saving.

   For TVPB Secondary, an authorized user can record a CNS already created in ERP while the customer code, freight or both are pending. The trip must have an identified primary transporter and no conflicting or incomplete movement details. Use the inline fields or open Details. Save applies to one row and Save all validates the entire group before writing. Check the CNS Created filter to see the saved number and any outstanding dependencies.

   Verification can run while customer mapping is pending. When the transporter receives its code, the saved details and audit history follow the same trip. A changed transporter or conflicting movement is held for review. Recording the number leaves preparation eligibility unchanged.
4. Open **Reports & Export** to see the result. Within the configured branch, **INVOICE_NO (Trip No) and CUSTOMER_CUST_CODE (ERP customer code)** select the movement. The same trip may have separate 1070 and 1069 entries. Secondary uses its mapped customer code. Each matching blank entry receives CNS_NO, CNS_DATE and the ERP issue time if supplied. Existing entries keep their saved details. A matching nonblank customer code accepts a difference between the local and ERP consignor names. Carrier, quantity, date, number and billing checks still apply.

   A CNS number may cover several distinct trips when each trip is explicitly listed and all ERP consignor names agree after ignoring case, punctuation and spaces. Blank or conflicting names require review. For these trips, the portal accepts each trip's own CBU count or a repeated ERP total that exactly equals the sum of their individual counts. Stored trip quantities stay unchanged. The portal never extends a number to another trip based on load or carrier alone. Manual entries must still use a unique number.

   Conflicting candidates for one trip and code, missing mappings and invalid dates stay pending. Admin, Billing and Operations with update permission can fill entries from ERP. Accounting can reconcile existing entries only. Re-running reconciliation checks saved records without assigning new numbers.
5. Open **Mismatch Report** to review CNS date and number, customer code, consignor, package count, carrier and billing flag differences. Trips awaiting manual CNS entry stay in the reconciliation view and are excluded from mismatch totals. For trips with multiple legs, the app looks for the saved number first and reserves other legs' numbers. Ambiguous results require review. Add remarks or have an administrator correct a saved date or number with a reason.
6. Use **Reports & Export** for movement, CNS preparation, created CNS, ERP and productivity reports. The menu opens with the 1068 CNS Report. Dashboard totals open the CNS Productivity Summary for the matching records across movements. Choose **Filtered** or **All** for exports. Use the individual record action for dispatch edits and mismatch reviews. **Source exports** includes original columns, with separate sheets for differing headers. The final data view shows the latest source version, with previous versions retained by the change audit. Pre-upgrade records without raw cells need the original report reimported.

## Source mapping and checks

The 1070 register and exports use the stockyard as consignee. The following addresses are the defaults. An administrator can update them in Masters. The original dealer remains available for the separate 1069 leg.

| TVP | Consignee Name | Consignee Address |
|---|---|---|
| TVPB | MSIL TVP, Bangalore(TVPB) | Dabaspet |
| TVPN | MSIL TVP, Nagpur(TVPN) | Nagpur |

Open **Primary TPT Mapping Master → Permanent Primary ERP customers** to check the three fixed MSIL customer accounts. The register uses NF for direct dealers (1068), KB BF for the separate onward leg (1069) and KB AF for the plant-to-TVP movement (1070). Secondary mappings cannot use these codes. The customer name does not change the dealer, TVP address, vehicle or load.

All report sheets include **Consigner Name**. They use the recorded consignor first, then the ERP customer name or Primary TPT when available. ERP evidence retains the name supplied in the ERP row. Summary rows list distinct names within the existing groups. Consignee Name remains separate. The duplicate Customer Name column stays excluded. Source exports keep their original headers.

The detail sheets in **Primary TPT-wise Secondary CNS** and **CNS Productivity Summary** omit ERP Reconciliation, Dealer Code, POD Date, Secondary Load Date, SEC_CONS and CONS_NAME. CSV contains the summary only.

| Source | Use |
|---|---|
| IMP-01 | Monthly Trip Details Primary, BID. Trip No, Load No, VIN Number, Regn No, Invoice Date, Dealer Name, Destination City, Exclusive Group and TRIP FREIGHT. For direct BID deliveries in GUJ, KT and PUNE, Dealer Name identifies the 1068 consignee without a Destination Type column. Destination City supplies the address and TRIP FREIGHT supplies one trip amount. Explicit DEALER or DIRECT DEALER destinations and additional approved groups are also supported. TVPB and TVPN identify 1070 even when Dealer Name is present. Unknown routes and conflicting evidence stay under review. |
| IMP-02 | Monthly Trip Details Secondary, TVPB. Same VIN layout. Use the monthly dealer name over abbreviated freight names. A freight file with TRIP and no VIN cannot substitute for the monthly report. |
| IMP-03 / IMP-04 | TVPFret Primary Bangalore / Nagpur. Match TRIP NO against the monthly trip, checking supplied load, carrier, destination, date and quantity. For CNS reporting, 1070 uses NET_PRIM_FRET_AMT when available and falls back to PRIM_FRET_AMT. 1069 uses SEC_FRET_AMT from the same yard report. Reprocessing reads the original cells by trip. Missing amounts stay blank. Monthly trip freight cannot substitute for either leg. In the inspected layout CONSIGNEE contains an onward transporter code. T335 identifies TLI. Another identified transporter with applicable SEC_LOAD_NO, SEC_REG_NO and SEC_FRET_AMT supports a separate Primary 1069. Confirm the mapping when the portal layout changes. TRANS_NAME here describes the primary leg. A missing handoff never blocks 1070. |
| IMP-05 | TVPFret Secondary. Match TRIP and check SEC_LOAD_NO and SEC_REG_NO. TRANS_NAME supplies Customer Name and Primary TPT even while the ERP code is pending. Only a verified transporter mapping supplies the ERP customer code. The consignee stays the monthly dealer. Conflicting transporter names require review. SEC_FRET_AMT supplies freight once per trip. A missing amount stays pending. SEC_CONS identifies TLI in the inspected layout. |
| IMP-06 | Required fields are BRANCH_BRANCH_CODE, CUSTOMER_CUST_CODE, CONSIGNOR_NAME, CNEE_NAME, CNEE_ADDRESS, CNS_DATE, CNS_NO, INVOICE_NO (Trip No), INVOICE_DTAE, NO_OF_PKGS, BILL_FLAG and LORRY_NO. CONSIGNEE_NAME, CONSIGNEE_ADDRESS and INVOICE_DATE are accepted aliases. A valid matching code allows consignor spelling differences. Consignor is still required and shared CNS must agree on ERP consignor. Compare consignee name, address, invoice date, quantity and vehicle. For 1069 use SEC_REG_NO. BILL_FLAG must be Bill Prepared, Bill Not Prepared, Not to Bill or a configured alias. A pending bill can match. Trip sheet dates are reference only. |

When an administrator or Operations user with update access opens the workspace, unassigned direct trips in the standard groups are rechecked from saved monthly evidence. The app logs the revision and retains the original source rows. Existing assigned jobs and manually recorded CNS details are preserved.

Sample.xlsx supplied layout references only. Its two header rows guided the extended register. GR Number is never a CNS number. SEC_TPT_FRET remains distinct from portal freight. Dispatch defaults provisionally to invoice for BID and stays blank for TVPB unless supplied. Never use TVPN as a TLI origin.

The key is normalized MSIL trip plus ERP customer code. CBU is the distinct VIN count for the applicable movement. One trip can have one VIN even where its load has several trips. Repeated equal trip freight is counted once per requirement. Conflicting freight values require review. For Primary 1070 and 1069, freight alone does not block CNS eligibility. The 1069 leg is excluded from physical registers. Consolidated CNS quantity totals can include the same VIN in two requirements.

## Eligibility and dispatch dates

The first revision with complete preparation data records the eligibility timestamp. Reimports preserve it. POD, billing and ERP checks do not gate eligibility. Operations timestamps display in IST.

In CNS Created Data Update, 1069 shows POD Date after Invoice Date. The date comes from POD_DATE in TVPFret Primary for the trip and yard (Bangalore for TVPB, Nagpur for TVPN). Second-leg load and carrier must agree when provided. Missing or conflicting dates display as a dash and export as blank. The 1069 report and 1069-only pending export follow the same rule. INV_DATE still supplies the default CNS Date.

1068, 1070, Secondary and mixed registers keep Dispatch Date after Invoice Date. Secondary POD dates remain available in Details and report exports.

## Import capacity

Use the first sheet of values-only XLS or XLSX, one HTML table including HTML-as-XLS, or delimited CSV. Keep long identifiers as text. A rounded number cannot be recovered. Limits are 25 MB per file, 5 million pasted characters, 50,000 data rows plus header, 128 columns, 2.5 million cells, 512 characters per field and 40 MB per serialized request. Split larger reports by whole trips. Actual capacity depends on browser memory and local disk or hosting quotas.

## Access and persistence

Admin manages accounts, permissions, mappings and corrections. Operations can enter manual CNS details and needs the applicable import grants. Billing may enter CNS details. Billing and Accounting can import ERP Query Details. Management is read-only apart from logged exports. The local SQLite service and the hosted Edge Function share the TypeScript rules. Existing cns_evidence stores original headers and values alongside a separate normalized projection. cns_requirements stores operational jobs and differences. cns_batches and cns_changes hold actor, source and revisions. No schema replacement is required.

Before release, validate transporter mappings, dealer groups, addresses, ERP completeness and representative outputs with an operator. For local backup, stop both launchers, copy the access database and any active historical store to approved private storage, then verify SQLite integrity on a separate restore before resuming. Treat backups as sensitive. Never upload private fixtures to static hosting.
## Import dates

The importer converts dates to calendar dates internally and displays them as DD-MMM-YYYY. Text dates can use two- or four-digit years, English month names, day-first numbers, year-first dates or common timestamps. Two-digit years mean 2000–2099. Ambiguous numeric dates use day first except for the portal's month-first slash timestamps with AM/PM. Explicit time zones convert to IST. Excel dates support the 1900 and 1904 date systems. Invalid calendar dates remain available for review.

Excel source exports use date cells formatted as DD-MMM-YYYY.

## Which rows are saved

Monthly imports work as before. For each retained row the portal keeps all original columns, the file name and the row number. Preview shows the count skipped. Skipped rows leave no source record or row-level audit copy. Existing records and their history stay intact.

| Report | When a row is needed |
|---|---|
| TVPFret Primary Bangalore or Nagpur | Its Primary monthly trip has an active 1070 for the selected stockyard. Use IMP-03 for Bangalore (TVPB) and IMP-04 for Nagpur (TVPN). Rows belonging to the other yard are skipped and reported in preview. |
| TVPFret Secondary | Its trip number exists in Monthly Trip Details · Secondary. A shared load or VIN alone does not qualify. |
| ERP Query Details | Keep the evidence for new trip and code matches and reconciliation of existing CNS records in the configured branch. Exact saved numbers take priority. If a recorded number is absent, same-trip alternatives support mismatch and ambiguity checks. |

Upload TVPFret again after adding monthly trips. Upload a new ERP report when more CNS numbers are issued. Previously saved rows are checked for duplicates. Skipped rows must be supplied again. Held pending entries do not block unrelated exact matches. Contradictory evidence for the same saved identifier still blocks the import.

