# Hosted CNS acceptance checkpoint — 27 December 2026 (IST)

## Verified status
- Hosted CNS workspace migration: 9,100 requirement rows (5,963 active; 3,137 inactive), 15,069 source evidence rows, 5,341 ERP-matched CNS at migration reconciliation. These are migration checkpoint counts, not a live count after subsequent imports.
- The operator confirmed online import testing. No synthetic import rows were committed to production in this session.
- The mobile responsive changes and hosted workspace changes passed the earlier GitHub CI run 52059245862 (112 tests, lint, typecheck, build, Chromium checks at 360/390/768 CSS px).
- The existing business OneDrive and Outlook connections were retained. No premium connector, paid plan, or new sender was configured.

## Synthetic cloud email experiment
1. Kept TLI_ONLINE_MAIL_LIVE=0 throughout. Temporarily enabled an isolated synthetic response on the deployed cns-online-mail Edge Function: two fake CNS records (one Primary, one Secondary), operator-only recipient, explicitly labelled TEST subject/body, and synthetic monthly/FY XLSX attachments. No operational rows or real recipients were exposed.
2. Supabase Test returned HTTP 200, creating the approved subject and both generated workbook names. The next Power Automate invocation also reached the Edge Function and received HTTP 200.
3. The copied TLI MSIL - CNS Online Cloud Delivery flow was saved in the classic designer using a one-time synthetic-only filename outside Pending and an upload with overwrite disabled. The flow checker reported zero errors and one warning (flow off). The new designer had repeatedly stalled on saving.
4. A controlled run started at approximately 14:51 IST. The standard OneDrive Upload file from URL action remained running for more than seven minutes even though the backend returned 200. Get draft, Parse draft, claim/release, and Outlook delivery were not confirmed. The test run was canceled and cancellation confirmed. The copied flow is OFF.
5. The Supabase request log records the full URL including query parameters, despite Power Automate secure action inputs/outputs. The synthetic pull capability was rotated and the temporary synthetic test settings disabled. The original production-disabled Edge Function bundle was restored. Do not reuse any old test URL, key or filename. No credential is included in this document.

## Release decision
**NO-GO for online automatic or manual real billing mail.** This is not a successful end-to-end sending test. Do not enable the copied test flow or set TLI_ONLINE_MAIL_LIVE=1. The existing local sender/scheduler are unchanged; the online-only cutover must occur only after successful verification. The copied flow currently has a one-time test filename and a revoked capability, not a recurring production configuration.

## Remaining work
- Resolve the standard OneDrive connector upload latency/hang. Run a synthetic-only transfer with a bounded timeout and validate actual file content and readback, a valid opened XLSX, then the Outlook send/archive. Do not retry uncertain delivery.
- Establish a tenant-approved secret transport that does not log a reusable operational pull capability. The standard URL-upload connector does not provide header authentication; a direct query-key URL is not acceptable for real billing data until the logging risk is resolved. Investigate an approved header-authenticated connector or a properly tested single-use, short-lived capability design. Do not enable paid services without authorization.
- Complete the production recurrence with serial execution, unique per-run staging paths, no stale file reuse, full payload validation, exact permanent claim, independent Sent/Failed archive verification and receipt acknowledgement, and staging-file cleanup. See CNS-ONLINE-MAIL-MIGRATION.md and CNS-CLOUD-MAIL.md. Secure report data in all applicable connector runs.
- Verify manual, scheduled 17:30–18:00 IST, no-new-CNS, ERP mismatch, repeated pulls/double-click, uncertain delivery hold and duplicate avoidance using synthetic inputs. Manual latency is bounded by recurrence and connector availability; instant sending has not been demonstrated.
- Only after successful synthetic testing and approved security/recipient checks, disable local-only sending and the legacy local scheduler, reconcile pending claims, initialize the hosted baseline, then enable online sending. Keep the local workspace as backup without sending.
