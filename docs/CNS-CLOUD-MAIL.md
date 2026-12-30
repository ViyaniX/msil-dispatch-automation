# CNS cloud email setup (OneDrive + Power Automate)

## Before enabling

The existing file-created **TLI MSIL - CNS Mail Automation** handles both automatic and fast manual mail. It is now configured with a serial trigger, separate durable delivery claim, and no automatic Outlook send retries. The previous scheduler that moves Scheduled files to Pending is not reliable: the OneDrive file-created trigger does not fire when an existing cloud file is moved. Keep that old scheduler OFF.

This change does not need Microsoft Graph application consent, an HTTP trigger, a Windows scheduled task or a running computer at send time. The app must have saved and synced the latest draft earlier; no cloud flow can read an offline local SQLite database. Use only authorized company OneDrive and Office 365 Outlook connections; do not upload reports to personal storage.

### 1. OneDrive folders

In the existing MSIL_CNS_MAIL folder create **Processing** if missing. Keep Scheduled, Pending, Sent and Failed. Do not delete existing delivery history. This app writes Scheduled/Current.json. The cloud scheduler reads only that exact filename; a previously sent synthetic test payload with its durable claim was left as an idle placeholder until the first app-generated snapshot replaces it.

### 2. Create the new cloud flow

The configured **TLI MSIL - CNS Cloud Delivery** scheduled flow checks every **5 minutes**, with recurrence concurrency control ON and degree of parallelism **1**. The following is the deployed design, which reuses the existing tested sender instead of duplicating its Outlook action:

1. OneDrive for Business — **Get file content using path** named `Get_draft`: /MSIL_CNS_MAIL/Scheduled/Current.json; Infer Content Type = No. If no draft exists, it cannot send.
2. **Parse JSON** named `Parse_draft` uses `json(base64ToString(body('Get_draft')?['$content']))` and the schema below.
3. **Condition**: the expression below equals Boolean true. False does nothing. True checks the claim.
4. **Check claim**: OneDrive Get file metadata using path `concat('/MSIL_CNS_MAIL/Processing/MSIL_CNS_',body('Parse_draft')?['batchId'],'.json')`. Run the next condition after success or failure, and proceed only when `equals(string(outputs('Check_claim')?['statusCode']),'404')` equals true. Existing claim or any other error blocks release.
5. **Reserve batch**: Create file in /MSIL_CNS_MAIL/Processing as `concat('MSIL_CNS_',body('Parse_draft')?['batchId'],'.json')`, content `{"claimed":true}`. Keep claims permanently (or until a formally reviewed retention process can guarantee that batch IDs cannot replay).
6. **Release to mail queue**: Create a NEW file in /MSIL_CNS_MAIL/Pending with the same filename and `base64ToBinary(body('Get_draft')?['$content'])`. Retry policy None. A move of an existing file is not equivalent and will not reliably trigger the sender.
7. Existing **TLI MSIL - CNS Mail Automation** receives the new file, parses, constructs attachments, sends using Office 365 Outlook, and moves the original payload to Sent or Failed. The separate Processing marker remains for deduplication. Do not delete or rerun an uncertain claim. Inspect the sender's run history and Outlook Sent Items; the scheduler does not automatically release a claimed batch again. The sender's retry policy is now None. Its independent delivery guard, described below, protects both paths even if local/cloud OneDrive writes arrive out of order.

Condition expression (India time; dueDate can be earlier if the previous run was missed):

```text
and(
  not(empty(body('Parse_draft')?['itemKeys'])),
  not(empty(body('Parse_draft')?['to'])),
  greater(length(body('Parse_draft')?['attachments']),0),
  or(
    equals(body('Parse_draft')?['manual'],true),
    and(
      equals(body('Parse_draft')?['enabled'],true),
      lessOrEquals(body('Parse_draft')?['dueDate'],formatDateTime(convertTimeZone(utcNow(),'UTC','India Standard Time'),'yyyy-MM-dd')),
      greaterOrEquals(int(formatDateTime(convertTimeZone(utcNow(),'UTC','India Standard Time'),'HHmm')),1730),
      less(int(formatDateTime(convertTimeZone(utcNow(),'UTC','India Standard Time'),'HHmm')),1800)
    )
  )
)
```

Parse JSON schema:

```json
{"type":"object","required":["batchId","enabled","manual","dueDate","itemKeys","to","cc","subject","body","attachments"],"properties":{"batchId":{"type":"string"},"enabled":{"type":"boolean"},"manual":{"type":"boolean"},"dueDate":{"type":"string"},"itemKeys":{"type":"array","items":{"type":"string"}},"to":{"type":"string"},"cc":{"type":"string"},"bcc":{"type":"string"},"subject":{"type":"string"},"body":{"type":"string"},"attachments":{"type":"array","items":{"type":"object","required":["Name","ContentBytes"],"properties":{"Name":{"type":"string"},"ContentBytes":{"type":"string"}}}}}}
```

### Bcc mapping for manual and scheduled reports

Update the sender flow's Parse JSON schema to include the optional string property `bcc`. If the scheduler rebuilds the Pending payload, carry `bcc` through unchanged. In the existing Outlook send action, map **Bcc** to `coalesce(body('Parse_JSON')?['bcc'], '')` using the actual sender parse step name. Older drafts omit this property. Never concatenate it into To, Cc, the subject or the body. Restrict queue files and flow history to authorized staff because they contain all addresses.

Verify the mapping with authorized synthetic mailboxes before using Bcc. Confirm that the blind recipient gets a copy and that the address is absent from the visible recipients' messages. Local app changes do not update deployed flows.

### 3. Activate local app

A synthetic draft addressed only to the operator was processed successfully on 26 December 2026. Its exact payload was archived in Sent; its Processing marker remained. A subsequent scheduler test using the actual Current.json path succeeded with the existing claim, preventing a second release. Native Excel opening and the operator's mailbox appearance were not independently inspected. No live billing data was used.

Then add to the local .env.local (retain the existing sender and existing queue path):

```dotenv
TLI_MAIL_CLOUD_SCHEDULER=1
```

Restart Next: `npm run dev -- --port 3002`. Open Outlook Email Setup, save recipients and Auto Mail ON; confirm Current.json exists on the OneDrive website with current date and eligible items after matching a CNS. If no new records, it deliberately contains no items. The new scheduler and existing sender are ON after the synthetic test; the old scheduler is OFF. Confirm the local app is updated and the recipient test passes before enabling Auto Mail in the project. Do not turn on the outdated moving scheduler. Manual Send Mail Now creates a new Pending/MSIL_CNS_<batchId>.json directly, with a local Processing claim, instead of waiting for the five-minute recurrence. The app reuses already prepared matching Excel attachment bytes when the saved settings/date/record fingerprint matches, and otherwise rebuilds them. File-created trigger/OneDrive sync and Outlook processing still determine actual delivery time; instant delivery is not guaranteed. With flag unset, legacy manual delivery is unchanged.

### 4. Acceptance

- Manual: enable flag, Auto Mail OFF, and request mail to your own address with new eligible test data. Confirm one email, attachments open, no freight amount, no dashboard/monthly summary tabs.
- Auto: enable Auto Mail, create/match new eligible CNS before 17:30 IST, verify OneDrive sync and close the local app/computer. Verify cloud flow sends between 17:30 and 18:00 and a subsequent run does not repeat the batch. Reports prepared at/after 17:30 are staged for the next day's automatic window; manual remains available.
- No new CNS: no mail. Unmatched/inactive records excluded. If a new version of a draft arrives while cloud is sending, receipt contains only the exact sent item keys; remaining records belong to the next batch.
- OFF: save Auto Mail OFF while connected; inspect synced Current.json to verify enabled false. A cloud claim already made cannot be canceled. Changes offline or not yet synced cannot revoke an earlier cloud snapshot.
- Failures: no automated retry for uncertain submission; review Processing/Failed/Sent and flow history. Do not run concurrent copies of this flow or revert to legacy sender with a staged batch outstanding.

This is a staged OneDrive snapshot, not live cloud database access. Microsoft cloud/OneDrive delays or outages can miss the intended window; a delayed eligible draft is considered next window. Keep the OneDrive folder private; its JSON includes reports and billing email addresses. Restrict Power Automate run history access and follow company retention policies.

Microsoft connector documentation: https://learn.microsoft.com/en-us/connectors/onedriveforbusiness/

## Direct manual queue and independent sender guard (26 December 2026)

Manual requests create a new Pending file exclusively (`wx`) with the same batch ID used by the automatic draft. The local Processing marker blocks restaging; the cloud sender adds a different `Processing/Delivery_<batchId>.json` marker before Outlook. Any uncertain local queue write leaves the marker for manual review. The sender trigger concurrency is set to one and Outlook Send retry policy is None. After Parse JSON, `Check sender claim` uses Get file metadata by path `concat('/MSIL_CNS_MAIL/Processing/Delivery_',body('Parse_JSON')?['batchId'],'.json')`. A condition runs on lookup success/failure: if the batch ID is missing or status is not 404, terminate before Send with DeliveryClaimBlocked. The other branch creates the independent marker; only successful completion proceeds to Select and Send. Keep both claim types. The old scheduler remains disabled; auto schedule is unchanged. Do not manually delete claims or replay a blocked file. Review connector and Sent history first.

At 14:05 IST the original live batch had one successful sender run and one Send email action; the user's self-addressed conversation displayed two copies. The updated sender configuration was saved afterward; its new guard has not been tested with a new live batch. The direct-queue helper passes three synthetic tests (exclusive new Pending file, receipt and duplicate blocking, IST cutoff), and the two server files passed stripped syntax checks. Full app lint, typecheck and build remain unverified in this partial workspace. Pull the updated app and restart; leave the existing cloud flag and login settings unchanged. Check the next newly eligible CNS batch to verify actual latency and one sender action. No existing batch was resent.
