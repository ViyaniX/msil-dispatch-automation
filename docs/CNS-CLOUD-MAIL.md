# CNS cloud email setup (OneDrive + Power Automate)

## Before enabling

The existing file-created **TLI MSIL - CNS Mail Automation** remains unchanged for legacy manual mail. The previous scheduler that moves Scheduled files to Pending is not reliable: the OneDrive file-created trigger does not fire when an existing cloud file is moved. Keep that old scheduler OFF.

This change does not need Microsoft Graph application consent, an HTTP trigger, a Windows scheduled task or a running computer at send time. The app must have saved and synced the latest draft earlier; no cloud flow can read an offline local SQLite database. Use only authorized company OneDrive and Office 365 Outlook connections; do not upload reports to personal storage.

### 1. OneDrive folders

In the existing MSIL_CNS_MAIL folder create **Processing** if missing. Keep Scheduled, Pending, Sent and Failed. Do not delete existing delivery history. This app will create Scheduled/Current.json. Do not place other files in Scheduled for this flow.

### 2. Create the new cloud flow

Create a **Scheduled cloud flow** named **TLI MSIL - CNS Cloud Delivery**. Start with Recurrence every **5 minutes**. In trigger settings turn concurrency control ON and set degree of parallelism **1**. Keep this flow OFF until actions are configured and tested. Set Send an email (V2) retry policy **None**: an ambiguous mail submission must not be retried automatically.

Add these actions, using the exact action names in the expressions or update expressions if the designer assigns different names:

1. OneDrive for Business — **Get file content using path**: /MSIL_CNS_MAIL/Scheduled/Current.json. Rename it `Get_draft`. If the file doesn't exist yet, stop without sending (first run before app preparation is expected).
2. **Parse JSON** named `Parse_draft`. Content expression `json(base64ToString(body('Get_draft')?['$content']))`. Use the schema below.
3. **Condition**: advanced expression below equals boolean true. False: do nothing. True: proceed to the duplicate guard.
4. In True, OneDrive for Business **List files in folder** for each of /MSIL_CNS_MAIL/Processing, /MSIL_CNS_MAIL/Sent, /MSIL_CNS_MAIL/Failed, with pagination enabled if necessary. For each list use a Filter array on its body value: `equals(item()?['Name'], concat('MSIL_CNS_',body('Parse_draft')?['batchId'],'.json'))`. Only proceed when all three filtered arrays are empty. If listing fails, stop; never send.
5. OneDrive for Business **Create file** (folder /MSIL_CNS_MAIL/Processing, File Name expression `concat('MSIL_CNS_',body('Parse_draft')?['batchId'],'.json')`, File Content = File content from Get_draft). This is the durable pre-send claim. Do not continue if create fails. Keep one flow instance only and never manually delete claims just to retry.
6. Data Operations **Select**. From: `body('Parse_draft')?['attachments']`. Map Name to `item()?['Name']`, ContentBytes to `base64ToBinary(item()?['ContentBytes'])`.
7. Office 365 Outlook **Send an email (V2)** (exactly once, outside loops). To = `body('Parse_draft')?['to']`, Cc = `body('Parse_draft')?['cc']`, Subject = `body('Parse_draft')?['subject']`, HTML Body = `body('Parse_draft')?['body']` (use HTML/source/code view). Under Attachments, switch to input entire array and use `body('Select')`. Set retry None.
8. OneDrive for Business **Move or rename a file** on success only: use the Identifier/Id returned by Create file (Processing claim); destination expression `concat('/MSIL_CNS_MAIL/Sent/MSIL_CNS_',body('Parse_draft')?['batchId'],'.json')`; Overwrite = No.
9. Parallel failure branch: move the same claim to /MSIL_CNS_MAIL/Failed/MSIL_CNS_<batchId>.json only after email action failed, skipped or timed out; do not overwrite. If any action fails before or after mail such that the claim remains in Processing, inspect flow history and Outlook Sent Items. Never rerun a send without confirming that it did not happen. The application suppresses Failed and Processing batches pending reconciliation.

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
{"type":"object","required":["batchId","enabled","manual","dueDate","itemKeys","to","cc","subject","body","attachments"],"properties":{"batchId":{"type":"string"},"enabled":{"type":"boolean"},"manual":{"type":"boolean"},"dueDate":{"type":"string"},"itemKeys":{"type":"array","items":{"type":"string"}},"to":{"type":"string"},"cc":{"type":"string"},"subject":{"type":"string"},"body":{"type":"string"},"attachments":{"type":"array","items":{"type":"object","required":["Name","ContentBytes"],"properties":{"Name":{"type":"string"},"ContentBytes":{"type":"string"}}}}}}
```

### 3. Activate local app

First test the cloud with an explicitly authorized synthetic draft addressed only to yourself, not the live billing list. Verify attachment opens, HTML appears correctly, one email only, and Processing claim moves to Sent. Verify a second recurrence does not send the same batch again.

Then add to the local .env.local (retain the existing sender and existing queue path):

```dotenv
TLI_MAIL_CLOUD_SCHEDULER=1
```

Restart Next: `npm run dev -- --port 3002`. Open Outlook Email Setup, save recipients and Auto Mail ON; confirm Current.json exists on the OneDrive website with current date and eligible items after matching a CNS. If no new records, it deliberately contains no items. Turn on the new cloud flow only when the setup and recipient test pass. Do not turn on the outdated moving scheduler. Manual Send Mail Now uses the same draft and cloud flow (typically picked up within a five-minute recurrence plus sync/connector delays). With flag unset, legacy manual delivery is unchanged.

### 4. Acceptance

- Manual: enable flag, Auto Mail OFF, and request mail to your own address with new eligible test data. Confirm one email, attachments open, no freight amount, no dashboard/monthly summary tabs.
- Auto: enable Auto Mail, create/match new eligible CNS before 17:30 IST, verify OneDrive sync and close the local app/computer. Verify cloud flow sends between 17:30 and 18:00 and a subsequent run does not repeat the batch. Reports prepared at/after 17:30 are staged for the next day's automatic window; manual remains available.
- No new CNS: no mail. Unmatched/inactive records excluded. If a new version of a draft arrives while cloud is sending, receipt contains only the exact sent item keys; remaining records belong to the next batch.
- OFF: save Auto Mail OFF while connected; inspect synced Current.json to verify enabled false. A cloud claim already made cannot be canceled. Changes offline or not yet synced cannot revoke an earlier cloud snapshot.
- Failures: no automated retry for uncertain submission; review Processing/Failed/Sent and flow history. Do not run concurrent copies of this flow or revert to legacy sender with a staged batch outstanding.

This is a staged OneDrive snapshot, not live cloud database access. Microsoft cloud/OneDrive delays or outages can miss the intended window; a delayed eligible draft is considered next window. Keep the OneDrive folder private; its JSON includes reports and billing email addresses. Restrict Power Automate run history access and follow company retention policies.

Microsoft connector documentation: https://learn.microsoft.com/en-us/connectors/onedriveforbusiness/
