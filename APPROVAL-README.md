# Approval workflow: how it works and how it was built

This document explains the approval workflow shared by the Minexx dashboard (this repository), the API
(`MinexxAPI-main/functions`, deployed as the Cloud Function `minexx_test`) and the AppSheet apps. Read it before
changing approvals, supervisor editing, approval emails or the AppSheet status display.

The last section has every Claude in Chrome prompt used to configure AppSheet, in the order they were run.

---

## 1. The idea in one paragraph

Trace Agents submit records (purchases, miners, production, exports, KYC documents, assessments…) in AppSheet or on
the dashboard. Each submission gets a row in `approval_workflow_records` with status **Pending Approval**. The company's
**Supervisor** gets an email, then approves or disapproves the record on the dashboard. The **Trace Agent** gets an email
with the outcome. If the record is **Not Approved**, the email includes the reason and the steps to correct and resubmit.

A user with the **supervisor** role (info@minexx.co) can also correct a record's data, images and documents. A corrected
record goes back to Pending.

AppSheet reads the same table, so the Trace Agent sees ✖ / ⏳ / ✔ on every record in the app.

```
 AppSheet / dashboard form
          │ submit
          ▼
 approval_workflow_records  ── status: Pending Approval ──► email to the company's Supervisor (+ CC)
          │
          │ Supervisor decides on the dashboard (Approve / Disapprove with reason)
          ▼
 status: Approved | Not Approved ──► email to the company's Trace Agent (+ CC)
          │
          ├─ Not Approved → Trace Agent corrects in AppSheet ("Correct & resubmit") → Pending again
          ├─ Approved record edited in AppSheet → detected by content fingerprint → Pending again
          └─ Supervisor edits on the dashboard (data / images / documents) → Pending again
```

---

## 2. Roles and access

| Who | How it is decided | What they can do |
|---|---|---|
| **Supervisor** | `roles: ["supervisor"]` on the user's Firestore doc `users/{uid}` | Approve/disapprove every restricted module; edit any record's displayed fields, images and documents; upload missing KYC documents; see unapproved records |
| **Company Supervisor** | The Supervisor email in that company/module's Email Configuration | Approve/disapprove and edit records of that company and module |
| **Trace Agent** | The Trace Agent email in that company/module's Email Configuration | Receives outcome emails and corrects records in AppSheet |
| Everyone else | — | Sees approved records only |

- **No email address is hardcoded.** Access comes from the role or from the company configuration.
- **The API reads roles fresh on each request.** `deserializeUser` calls `withCurrentRoles` (`src/utils/userRoles.js`, 60-second cache), so a role change applies without signing in again.
- **The dashboard refreshes roles on load.** It calls `GET /session/roles` through `refreshUserRoles()` in `src/services/reviewAccess.js`, called from `App.js`.
- **Frontend helpers** in `src/services/reviewAccess.js`:
  - `isSupervisor(user)`
  - `isReviewOwner` (an older name for the same check)
  - `mayReviewModule(moduleKey)`

  They only decide which buttons to show. The API enforces every permission again.

---

## 3. Email configuration

Page: **Email Configuration** (`src/jsx/pages/EmailConfiguration.js`). The admin picks a **Company** and a **Module**
(or adds a module), then fills in:

| Field | Receives |
|---|---|
| **Supervisor** | New submissions, resubmissions, reminders, and records edited after approval: the "please review" emails |
| **Trace Agent** | The outcome: Approved, or Not Approved with the reason and resubmission steps |
| **CC** | A copy of both |

- **Where it is stored:** Firestore `companyModuleEmailConfigurations/{module}__{platform}__{companyId}`.
- **A disabled or missing configuration sends nothing.** There is no global fallback. The Coverage tab shows which company/module pairs are configured.
- **Templates:**
  - One shared template in `src/services/moduleNotifications.js` (`buildApprovalEmailHtml` / `buildApprovalEmailText`). Each email has the company, module, record, status, action, reason when there is one, next steps, and a link to the record.
  - Event types: `submitted`, `resubmitted`, `reminder`, `edited`, `approved`, `disapproved`.
  - Exports (`exportReview.js`, `export.js`) use the same template.

---

## 4. Statuses and where they live

| Module | Status source |
|---|---|
| Most modules (purchase, blending, production, bag, proc_bag, processing, miner, incident, shareholder, beneficial_owner) | `approval_workflow_records.status` |
| Assessment report | The report's own `Status` column (`AssementNew Form`). Each decision is also copied into `approval_workflow_records`, with the reason, so AppSheet can show it. |
| KYC / export company documents | `Company Documents.Status`, kept in step with `approval_workflow_records` |
| 3TS export | Per item (each document and the data) in `export_review_items`, managed by `src/services/exportReview.js` |

Status values: `Pending Approval`, `Approved`, `Not Approved`. Older exports may also hold `Pending Reapproval` or `Disapproved`.
A record with **no row** in `approval_workflow_records` is historical and counts as **Approved**.

Every change is logged in `approval_workflow_history`: submitted, resubmitted, approved, rejected, `edited_after_approval`,
`supervisor_edited`.

---

## 5. Supervisor editing (data, images, documents)

### What the Supervisor sees

| Page | What the Supervisor can do |
|---|---|
| Miners, Purchases (3TS and gold), Reports (production, bags, processing…), incidents on Company/Mine pages, Approval Workflow, Submission decisions | **Edit** button → full edit form (`SupervisorEditModal`) |
| **Export details → Documents** (3TS, not Libya) | **Edit** on each document, **Upload** on missing ones (`ReplaceFileButton`) |
| **KYC → Documents** | **Edit** on each document (`ReplaceFileButton`), **Upload** on each missing document (`AddDocumentButton`) |
| **KYC → Shareholders / Beneficial Owners** | Status badge; **Approve / Disapprove** when Pending; **Edit** on each person (full form, including the ID file); **Upload** when the ID is missing. Users without review rights see approved people only. |

All of these are in `src/jsx/components/SupervisorEdit.js`.

### Which fields the form shows
The form shows **only the fields displayed in that module's dashboard table**, not every database column. For example, Miners
show First Name, Last Name, Contact, Email, Gender, Profile Picture, Mine/Concession Name, Substance to be Mined and Province,
but not Full Name or National ID. The list is in the API file `src/services/editFieldMap.js` (`EDIT_FIELDS`). Image and
document columns are listed in `FILE_FIELDS` and always get a file upload, never a text box. Blending and gold Buy show
every column, so all their columns are editable.

### What happens on save (`supervisorEditRecord` in the API)
1. **Upload first.** New files are uploaded and checked (size and md5). The record still points at the old files during this step.
2. **One database transaction:**
   - The record is updated.
   - If the content changed and the record wasn't Pending, it goes back to **Pending Approval** with the submission cycle increased by 1. The original submitter is kept.
   - For assessments and KYC/export documents, the source `Status` is set to `Pending`.
   - History gets a `supervisor_edited` row with a summary.
3. **On any error the new uploads are deleted.** Nothing points at a half-saved file.
4. **Audit.** A full before/after diff goes to Firestore `approvalRecordEditAudit`.
5. **Notification.** For a 3TS export the item review is recalculated, and the changed item becomes Pending and is emailed to the Supervisor. For anything else, a "record edited" email goes to the Supervisor.

### Adding a missing KYC document (`createSupervisorDocument` in the API)
- **The row is created the way AppSheet creates it:**
  - an 8-character hex `Unique ID`;
  - `Timestamp` in the format `M/D/YYYY HH:mm:ss`;
  - `Status = Pending`;
  - PDF/Word/Excel files in `Attachment`, images in `Photo`.
- **Type mapping:** "KYC" is stored as `Document = Other`, `Other Document = KYC`. "Other" asks the Supervisor for a document name.
- **Then the normal flow runs:** the row is registered for approval, the Supervisor is emailed, and an audit entry is written.

---

## 6. Files: AppSheet-compatible storage

AppSheet saves the **path** in the database cell and the **file** in Google Cloud Storage. The dashboard does the same,
so both sides show the same file.

| Platform | Bucket | Base path |
|---|---|---|
| 3TS | `minexx3tsfiles` | `appsheet/data/Minexx3Ts_1001173577` |
| Gold | `minexxgoldfiles` | `appsheet/data/Minexx_1001954019` |

- **Database cell:** `Folder/<rowKey>.<Column>.<HHMMSS>.<ext>`. Spaces are kept, e.g. `Company Documents_Files_/7e4eae6b.Attachment.103745.pdf`.
- **Folder:** the one AppSheet already uses for that column. It is found from existing rows (`detectFileColumns`); otherwise it is `<Table>_Images` or `<Table>_Files_`.
- **Object name in the bucket:** `<base>/` plus the cell with every character other than `A-Z a-z 0-9 . _ /` replaced by `_` (`storageKey`).
- **Reading:** older AppSheet files kept spaces in the name or folder. The reader (`openAppSheetFile`) tries three forms, newest first.
- **Uploads never overwrite.** They use `ifGenerationMatch: 0` and retry with a random suffix if the name is taken.
- **Limits:** images (JPG, PNG, GIF, WEBP) up to 10 MB; documents (PDF, DOC, DOCX, XLS, XLSX, or an image) up to 20 MB. The type is checked by file content, not only by extension.
- **Shareholder and beneficial-owner IDs** accept PDFs or images. Existing data has both.
- **Viewing:**
  - Older files open through Google Drive, as before.
  - A file that isn't in Drive (for example one a Supervisor just replaced) is streamed straight from the bucket:
    - `GET /approval-workflow/:platform/:module/:recordId/files/:column` (edit form previews)
    - `GET /exportsfile/:id?field=&country=` (Export page View/Download)

All of this is in the API file `src/services/appSheetFiles.js`.

---

## 7. API endpoints used by the frontend

| Method & path | Purpose |
|---|---|
| `GET /session/roles` | The current user's roles |
| `GET /approval-workflow/:platform/pending`, `/mine` | Review queue; my submissions |
| `GET /approval-workflow/:platform/:module/:recordId` | One record with its status and history |
| `PATCH …/:recordId/decision` | Approve / disapprove (with reason) |
| `PATCH …/:recordId/resubmit` | Resubmit after correction |
| `GET …/:recordId/edit-form` | Fields and files the Supervisor may edit |
| `POST …/:recordId/supervisor-edit` | Save an edit. Multipart: `changes` (JSON), `note`, `file:<Column>`; or plain JSON |
| `GET …/:recordId/files/:column` | Stream a stored file (`{driveFileId}` for files that only exist in Drive) |
| `POST /approval-workflow/:platform/companies/:companyId/documents` | Supervisor uploads a missing company document. Multipart: `document`, `otherDocument`, `note`, `file:File` |
| `GET /exportsfile/:id` | Stream an export document from the bucket |
| `GET /export-review/3ts/:id`, `PATCH /export-review/3ts/:id` | 3TS export per-item review |
| `GET /documentsnoAuth/:id`, `/document/file/:id`, `/shareholdersnoAuth/:id`, `/ownersnoAuth/:id` | KYC page lists. They now use the same API as edits (see §8). |

Frontend clients:
- **`src/services/ApprovalApi.js`** calls the central API (`getAPIEndpoint('DRC')`):
  - locally: `REACT_APP_DRC_API_URL` or `https://minexx-test-p7n5ing2cq-uc.a.run.app/`;
  - on the live site: `/api/`, routed by `vercel.json`.
- **`src/services/AxiosInstance.js`** saves the renewed access token from the `x-access-token` response header. Access tokens last 15 minutes.

---

## 8. Which backend each page talks to

- **The KYC page** (`InnerPages/Kyc.js`) reads Documents, Shareholders and Beneficial Owners through `ApprovalApi`, the same API that saves the edits.
  - Company basic info still comes from the hardcoded `minexxapi-drc` service.
  - Why: `minexxapi-drc` uses the database `minexxDB_3ts`, while `minexx_test` uses `minexxDB_3ts_test`. Reading from one and writing to the other would hide new uploads.
- **`vercel.json` (live site)** sends these paths to `minexx_test`:
  - `/api/exportsfile/*`
  - `/api/documentsnoAuth/*`
  - `/api/document/file/*`
  - `/api/shareholdersnoAuth/*`
  - `/api/ownersnoAuth/*`
  - `/api/approval-workflow/3ts/*`
  - `/api/export-review/3ts/*`
  - the existing export paths

  Every other `/api/*` call goes to the general backend.

---

## 9. AppSheet: showing the status to Trace Agents

Built in the AppSheet editor (see the prompts in §12). In summary:

- **Table `approval_workflow_records`:** added read-only, with the virtual key `Record Key = [module] & "|" & [record_id]`.
- **Virtual columns on every module table:**

  | Column | What it does |
  |---|---|
  | `Approval` | Ref to `approval_workflow_records`: `"<module>|" & [ID]` |
  | `Approval Status` | Approved / Pending Approval / Not Approved. Blank means Approved. Assessments and Company Documents read their own `Status` first. |
  | `Approval Sort` | 1 = Not Approved, 2 = Pending, 3 = Approved |
  | `Review Reason` | The rejection reason, shown only when there is one |
  | `Status Badge` | ✖ / ⏳ / ✔, shown in lists. The full text didn't fit in the top-right spot. |

  Module prefixes:
  - purchase, blending, production, bag, proc_bag, processing, miner
  - incident: `[Incident number/ID]`
  - export: `[Exportation ID]`
  - assessment_report: `[id]`
  - kyc_document or export_documents: `[Unique ID]`
  - shareholder, beneficial_owner: `[Unique ID]`
- **Lists:**
  - The badge goes in the top-right spot, with Not Approved first, then Pending, then Approved.
  - Purchase tracker only: its old top-right value (Lot Status: Paid / Arrival / Blended) moved to the second line (`List Subtitle`).
  - No other module has a payment status.
- **Related lists** (Mine details: assessments and incidents; Company details: documents, shareholders and beneficial owners over 25%) get the same badge and sort.
- **Detail screens** show Approval Status and Review Reason first.
- **Colour rules:** amber #F0AD4E (pending), red #E5534B (not approved), green #2FB344 (approved).
- **Actions** (they keep each table's existing edit rule):
  - **Correct & resubmit:** prominent, on Not Approved records.
  - **Edit approved record:** asks "This will send the record back for approval. Continue?"
  - **Edit pending record:** no confirmation.
  - The built-in Edit is hidden. The admin "Edit <Table>" actions are unchanged.
- **Deliberately not built:** a "To correct" tab, a Review section, push alerts.
- **What the configuration run reported:**
  - AppSheet doesn't allow two actions with the same name, so most actions carry a table suffix and use the plain label as their display name.
  - Miners and Incident Form detail views now use a manual field order. A column added to those tables later must be added to their detail views too.

### How an AppSheet edit reaches the workflow
AppSheet bots call the API (`registerAppSheetSubmission`). The API compares a content fingerprint, stored in Firestore,
with the last submitted content. If an **approved** record changed, it reopens it to Pending (`edited_after_approval`),
so the warning in AppSheet is true.

---

## 10. Build, test and deploy

**Frontend (this repo)**
```bash
CI=true npx react-scripts test --watchAll=false   # unit tests (SupervisorEdit, EmailConfiguration, ExportReview…)
npm run build                                      # production build
```
Changes go live when the frontend is deployed to Vercel, which also applies `vercel.json`.

**API** (`/home/yves/Minexx/MinexxAPI-main/functions`)
```bash
npx jest --forceExit
gcloud functions deploy minexx_test --gen2 --region=us-central1 --project=minexx-dashboard \
  --source=. --runtime=nodejs22 --entry-point=minexx_test --trigger-http --quiet
```
`.gcloudignore` keeps `.env` out of the upload. The deployed environment uses `DB_NAME_3TS=minexxDB_3ts_test` and `DB_NAME_GOLD=minexxDB_gold`.

Main tests:
- `__tests__/supervisorEdit.test.js`: editing, file replacement, rollback, adding documents
- `__tests__/approvalEmailTemplate.test.js`
- moduleNotifications, approvalWorkflow, export review and assessment notification suites
- Two `/assessments` route tests failed before this work (they return 401) and still fail.

**Granting the Supervisor role:** add `"supervisor"` to the `roles` array of the user's Firestore doc `users/{uid}`.
It takes effect within a minute, with no new sign-in.

---

## 11. Known gaps

- **Live-site approve/disapprove on the KYC page:** `approve/document` and `disapprove/document` still go to the general `/api` backend, not `minexx_test`.
- **No sign-in on two endpoints:** `shareholdersnoAuth` and `ownersnoAuth` return personal data to anyone. This was already the case.
- **The Togo clone service** (`minexxapi-togo-clone`) doesn't have the `findUser` date fix that stopped the 403 errors after 15 minutes.
- **No admin page for granting roles.** They are set in Firestore.

---

## 12. Claude in Chrome prompts (AppSheet configuration), in the order they were run

These are the exact prompts pasted into Claude in Chrome. Each one starts with the AppSheet editor open in the browser.

### Prompt 1: approval table, status columns, badges, colours, actions (Parts 1–6)

```
You are helping me configure my AppSheet app (the 3TS app: Purchase tracker, Blending, Suppliers, Export, Report) so that
Trace Agents can see the approval status of each record they submitted. Work in the AppSheet editor that is open in my browser.

CONTEXT
- The app's data comes from the MySQL database "minexxDB_3ts_test".
- A web dashboard writes approval decisions into the existing MySQL table `approval_workflow_records` in that same database.
  Columns used: `id`, `module`, `record_id`, `status`, `rejection_reason`, `reviewed_by_name`, `reviewed_at`.
- `status` values: "Pending Approval", "Approved", "Not Approved" (exports may also use "Pending Reapproval" and "Disapproved").
- A record with no row in `approval_workflow_records` is historical and counts as "Approved".
- Payment status ("Paid") exists ONLY in Purchase tracker. Do NOT add any payment column or payment text to any other table or view.

SAFETY RULES (follow strictly)
- Do NOT delete or rename any existing table, column, view, slice, action, bot or format rule.
- Do NOT change existing column types, formulas or the data source of existing tables.
- Do NOT "Regenerate structure" on existing tables. Only add the new table described below.
- Do NOT edit, disable or run any existing bot/automation.
- Add only what is listed here. If a step is unclear or a name below doesn't exist in the app, stop and ask me.
- Save after each part and tell me what you changed.

PART 1 – Add the approval table (read-only)
1. Data > Tables > Add table: from the SAME MySQL data source the app already uses, add table `approval_workflow_records`.
2. Set table "Are updates allowed?" to Read-Only.
3. In this table add a virtual column:
   - Name: Record Key
   - Type: Text
   - App formula: [module] & "|" & [record_id]
4. Make "Record Key" the table KEY (and the Label). Keep all other columns as AppSheet suggests.

PART 2 – Add approval columns to each module table
Do this for every table below that exists in the app (skip any that doesn't exist and tell me):

| AppSheet table   | Module prefix | ID column               |
|------------------|---------------|-------------------------|
| Purchase Tracker | purchase      | ID                      |
| Blending         | blending      | ID                      |
| Production       | production    | ID                      |
| Bags             | bag           | ID                      |
| Proc Bags        | proc_bag      | ID                      |
| Processing       | processing    | ID                      |
| Miners           | miner         | ID                      |
| Incident         | incident      | Incident number/ID      |
| Export           | export        | Exportation ID          |

In each table add these VIRTUAL columns (replace <prefix> and <ID column> using the row of the table above;
example for Purchase Tracker: "purchase|" & [ID]):

a) Name: Approval
   Type: Ref -> table approval_workflow_records
   App formula: "<prefix>|" & [<ID column>]
   Show: OFF

b) Name: Approval Status
   Type: Text
   App formula:
   IFS(
     ISBLANK([Approval].[status]), "Approved",
     IN([Approval].[status], LIST("Not Approved", "Disapproved")), "Not Approved",
     IN([Approval].[status], LIST("Pending Approval", "Pending Reapproval", "Pending")), "Pending Approval",
     TRUE, [Approval].[status]
   )

c) Name: Approval Sort
   Type: Number
   App formula: IFS([Approval Status] = "Not Approved", 1, [Approval Status] = "Pending Approval", 2, TRUE, 3)
   Show: OFF

d) Name: Review Reason
   Type: LongText
   App formula: [Approval].[rejection_reason]
   Show_If: ISNOTBLANK([Review Reason])

PART 3 – Status badge on each list row
For the list (deck) view of every table above (Purchase tracker, Blending, Export, and any other listed table that has a list view):
1. Keep the Primary header and the Secondary header exactly as they are now
   (e.g. Blending keeps blend name + date; Purchase tracker keeps mineral + lot number).
2. Set the Summary column (top-right spot) to: Approval Status.
3. Sorting: Sort by "Approval Sort" ascending FIRST, then keep the view's existing sort after it.
   (Do NOT group by status and do NOT create any new "To correct" tab or view.)

EXCEPTION – Purchase tracker only (its Summary column currently shows the payment status "Paid"):
- Before changing its Summary column, note which column shows "Paid" and tell me its name.
- Create ONE virtual column in the Purchase Tracker table only:
  - Name: List Subtitle, Type: Text
  - App formula: [<column currently used as Secondary header, e.g. Lot Number>] & " · " & [<the column that showed "Paid">]
- In the Purchase tracker deck view set Secondary header = List Subtitle, Summary column = Approval Status.
- Do NOT do this for Blending or any other table: they have no payment status.

PART 4 – Format rules (colour + icon) on Approval Status, for each table above
Create three format rules (UX > Format rules), each "For this data" = the table, "Format these columns" = Approval Status:
- Name: "<Table> – Pending"      Condition: [Approval Status] = "Pending Approval"   Text color: #F0AD4E (amber), Icon: hourglass
- Name: "<Table> – Not approved" Condition: [Approval Status] = "Not Approved"       Text color: #E5534B (red),   Icon: times / x-circle
- Name: "<Table> – Approved"     Condition: [Approval Status] = "Approved"           Text color: #2FB344 (green), Icon: check / check-circle
Text should be bold.

PART 5 – Correct & resubmit button, and a warning before editing an approved record (for each table above)
IMPORTANT: editing is already restricted on some records (e.g. in Blending some rows show no edit icon).
Before creating the actions, find the CURRENT edit rule of the table and keep it:
- Check the system "Edit" action's "Only if this condition is true", and the table's update settings / any Editable_If.
- Call that existing condition <EXISTING EDIT RULE> (use TRUE if there is none) and tell me what it is.

1. Behavior > Actions: create action
   - Name: Correct & resubmit
   - For a record of this table: <table>
   - Do this: App: edit this row
   - Prominence: Display prominently
   - Icon: pencil / edit
   - Only if this condition is true: AND(<EXISTING EDIT RULE>, [Approval Status] = "Not Approved")
2. Create action
   - Name: Edit approved record
   - For a record of this table: <table>
   - Do this: App: edit this row
   - Prominence: Display inline
   - Icon: edit (same icon as the current edit icon)
   - Only if this condition is true: AND(<EXISTING EDIT RULE>, [Approval Status] = "Approved")
   - Needs confirmation?: ON
   - Confirmation message: "This will send the record back for approval. Continue?"
3. Create action
   - Name: Edit pending record
   - Same as (2) but condition AND(<EXISTING EDIT RULE>, [Approval Status] = "Pending Approval") and Needs confirmation OFF.
4. On the built-in system action "Edit" of this table: set Prominence to "Do not display" ONLY if the app allows it
   (so each row shows a single edit icon). If the system Edit action cannot be hidden, leave it unchanged and tell me.
   Do not delete it and do not change its condition.

PART 6 – Check, then report
1. Save the app.
2. In the app preview, check Purchase tracker AND Blending:
   - Each row shows Approval Status at the top-right with the right colour/icon.
   - Purchase tracker's second line shows lot number · payment status; Blending's rows still show name + date (no payment text).
   - "Not Approved" rows appear first, then "Pending Approval", then "Approved".
   - A "Not Approved" record shows the "Correct & resubmit" button and its Review Reason.
   - Tapping edit on an "Approved" record asks "This will send the record back for approval. Continue?" first.
   - Rows that had no edit icon before (e.g. Mit-Sn 0013 in Blending) still have no edit icon.
   Do NOT actually save any edit during testing; cancel out of the form.
3. Report back: every table/column/view/action/format rule you added, the <EXISTING EDIT RULE> found for each table,
   the payment column name in Purchase tracker, anything you skipped and why,
   and any table from the list that doesn't exist in this app.
```

Result: Parts 1–4 were built. Part 5 was skipped. The "Paid" column turned out to be **Lot Status**. The status text was cut off,
and detail screens didn't show the status. Prompt 2 fixes these.

### Prompt 2: detail screens, short badge, List Subtitle, actions (Parts A–E)

```
Follow-up on the approval-status setup in my AppSheet 3TS app. Same SAFETY RULES as before: do not delete, rename or
change any existing table, column, view, action, bot or format rule except where stated below. Save after each part
and report what you changed.

PART A – Show status and reason when a record is opened
For each table that got the Approval columns (Purchase Tracker, Blending, Production, Bags, Proc Bags, Processing,
Miners, Incident Form, Export), open its detail view(s) (UX > Views, and any system "_Detail" view):
- Add "Approval Status" and "Review Reason" as the FIRST two fields in the column order. Keep every other field
  exactly where it is.
- "Review Reason" already has Show_If ISNOTBLANK([Review Reason]), so it appears only when there is a reason.

PART B – A short badge in the list spot (the text is currently cut off)
In each of the 9 tables add a virtual column:
  Name: Status Badge   Type: Text
  App formula: IFS([Approval Status] = "Not Approved", "✖", [Approval Status] = "Pending Approval", "⏳", TRUE, "✔")
  Show: OFF
- In the 7 list views (Purchase tracker, Blending, Export, Production, Processing, Miners, Incident), set the
  Summary column (top-right) to "Status Badge" instead of "Approval Status". Keep the sort on "Approval Sort".
- Add 3 format rules per table on the "Status Badge" column, same conditions and colours as the existing ones
  (Pending #F0AD4E, Not approved #E5534B, Approved #2FB344, bold, NO icon, because the badge is already the icon).
  Name them "<Table> – Badge Pending" / "– Badge Not approved" / "– Badge Approved".
- Leave the existing Approval Status format rules in place: they colour the full text in the detail view.

PART C – Hide List Subtitle from the record form/detail
In the Purchase Tracker table set "List Subtitle" Show = OFF. It must stay as the Secondary header of the
Purchase tracker list view.

PART D – Correct & resubmit + warning on editing an approved record
For each of the 9 tables, take its EXISTING edit rule you reported (the condition on the built-in "Edit" action;
TRUE for Miners) and call it <EXISTING EDIT RULE>. Copy it exactly.
1. Action "Correct & resubmit": Do this = App: edit this row; Prominence = Display prominently; Icon = pencil;
   Only if: AND(<EXISTING EDIT RULE>, [Approval Status] = "Not Approved"); Needs confirmation OFF.
2. Action "Edit approved record": App: edit this row; Prominence = Display inline; Icon = same as current edit icon;
   Only if: AND(<EXISTING EDIT RULE>, [Approval Status] = "Approved");
   Needs confirmation ON, message: "This will send the record back for approval. Continue?"
3. Action "Edit pending record": as (2) but Only if AND(<EXISTING EDIT RULE>, [Approval Status] = "Pending Approval")
   and Needs confirmation OFF.
4. Built-in system "Edit" action: set Prominence to "Do not display" only if the app allows it. Do not change its
   condition and do not delete it. If it can't be hidden, leave it and tell me.
Do NOT touch the admin actions "Edit <Table>"; leave them as they are.

PART E – Check (do not save any edit)
In the preview check Purchase tracker and Blending:
- The top-right shows ✖ / ⏳ / ✔ in red / amber / green, not cut off.
- Opening TEST/003 (Not Approved) shows Approval Status and Review Reason at the top, plus a "Correct & resubmit" button.
- Opening an approved record and tapping edit asks "This will send the record back for approval. Continue?" first. Cancel.
- No record shows two edit icons.
- Purchase Tracker's record view no longer lists "List Subtitle".
Report everything you added or changed, and anything you could not do.
```

Result: everything was built.
- Status Badge and List Subtitle use `Show_If CONTEXT("ViewType") = "Deck"` instead of Show OFF.
- Most action names carry a table suffix.
- With Edit hidden, list rows could lose the edit icon. Prompt 3 fixes that.

### Prompt 3: restore the row edit icon, test as a Trace Agent (Parts F–G)

```
Final step for the approval-status setup in my AppSheet 3TS app. Same SAFETY RULES as before. Save and report.

PART F – Restore the row edit icon in list views
For each list (deck) view that shows a table with the new actions (Purchase tracker, Blending, Export, Production,
Processing, Miners, Incident):
- In the view's row action buttons, add that table's three new actions: "Correct & resubmit", "Edit approved record",
  "Edit pending record" (the versions with that table's suffix).
- Keep any action buttons that are already there and keep their order; put the new ones where the old Edit icon was.
- Do not change any action's condition.

PART G – Test as a Trace Agent (do not save any edit)
In the editor's preview, use "Preview app as" with a Trace Agent email of a company that has data
(ask me for the email if you can't tell which one to use; do NOT use admin@minexx.co).
Check Purchase tracker and Blending:
1. List rows show ✖ / ⏳ / ✔ at top-right in red / amber / green, with ✖ rows first, then ⏳, then ✔.
2. Each row shows exactly ONE edit icon (or none, where the user isn't allowed to edit).
3. A ✖ record: opening it shows Approval Status "Not Approved", the Review Reason text, and a prominent
   "Correct & resubmit" button. Tap it: the form opens. Cancel.
4. A ✔ record: tap edit, which must ask "This will send the record back for approval. Continue?". Tap No/Cancel.
5. A ⏳ record: tap edit, which opens the form directly. Cancel.
6. Purchase tracker second line reads "<Lot Number> · <Lot Status>"; Blending rows show name + date only.
If there is no ✖ or ⏳ record for that user, say so and don't create one.
Report results per check (pass / fail / couldn't test and why).
```

### Prompt 4: assessments + related assessment and incident lists (Parts H–J)

```
Continue the approval-status setup in my AppSheet 3TS app. Same SAFETY RULES as before: do not delete or rename
anything, do not change existing formulas, column types or data sources, do not touch bots. Save after each part
and report what you changed.

PART H – Add Assessment (table "AssementNew Form", shown as "Related AssementNew Forms") to the approval setup
Module prefix: assessment_report   ID column: id
(If the table or the "id" / "Status" column has a different name, stop and tell me.)
Note: for assessments the dashboard writes the decision into the table's own [Status] column
("Approved", "Disapproved", "Pending"), so read that column first.

In table "AssementNew Form" add these VIRTUAL columns:
a) Approval – Ref -> approval_workflow_records – App formula: "assessment_report|" & [id] – Show OFF
b) Approval Status – Text – App formula:
   IFS(
     [Status] = "Approved", "Approved",
     IN([Status], LIST("Disapproved", "Not Approved")), "Not Approved",
     IN([Status], LIST("Pending", "Pending Approval")), "Pending Approval",
     ISBLANK([Approval].[status]), "Approved",
     IN([Approval].[status], LIST("Not Approved", "Disapproved")), "Not Approved",
     IN([Approval].[status], LIST("Pending Approval", "Pending Reapproval", "Pending")), "Pending Approval",
     TRUE, [Approval].[status]
   )
c) Approval Sort – Number – IFS([Approval Status] = "Not Approved", 1, [Approval Status] = "Pending Approval", 2, TRUE, 3) – Show OFF
d) Review Reason – LongText – [Approval].[rejection_reason] – Show_If: ISNOTBLANK([Review Reason])
e) Status Badge – Text – IFS([Approval Status] = "Not Approved", "✖", [Approval Status] = "Pending Approval", "⏳", TRUE, "✔")
   – Show_If: the same rule you used for Status Badge in the other tables.
Then, exactly as done for the other 9 tables:
- Format rules: "AssementNew Form – Pending / – Not approved / – Approved" on Approval Status (amber #F0AD4E hourglass,
  red #E5534B times-circle, green #2FB344 check-circle, bold) and "AssementNew Form – Badge Pending / Badge Not approved /
  Badge Approved" on Status Badge (same colours, bold, no icon).
- Detail view: Approval Status and Review Reason as the first two fields; keep everything else in place.
- Any list (deck) view of this table: Summary column = Status Badge, sort by Approval Sort ascending first, keep the existing sort after it.
- Actions: read the built-in "Edit" condition of this table (= <EXISTING EDIT RULE>, TRUE if none, tell me what it is),
  then create "Correct & resubmit (AssementNew Form)", "Edit approved record (AssementNew Form)" and
  "Edit pending record (AssementNew Form)" with display names and settings identical to the other tables
  (including the confirmation "This will send the record back for approval. Continue?" on the approved one).
  Hide the built-in Edit the same way as on the other tables. Do not change its condition.

PART I – Show the status in the RELATED lists inside parent records
The "Related AssementNew Forms" and "Related Incident Forms" lists on a parent record (e.g. a Mine's Details screen)
use AppSheet's system inline views (e.g. "AssementNew Form_Inline", "Incident Form_Inline"); they are not the main list views.
For the inline view of EVERY table in the approval setup (the 9 tables + AssementNew Form), wherever such an inline view exists:
1. Keep its Primary and Secondary header as they are (e.g. "Testing Approval" / 46, "Rwanda test" / 11/25/2026).
2. Set Summary column (top-right) = Status Badge.
3. Sort by Approval Sort ascending first, then keep its existing sort.
4. Row action buttons: add that table's three new actions (Correct & resubmit / Edit approved record / Edit pending record)
   where the old edit icon was; keep the other buttons (delete etc.) and their order.
5. If Status Badge doesn't appear because of its Show_If, change that Show_If to also allow this view type
   (e.g. IN(CONTEXT("ViewType"), LIST("Deck", "Table"))), and tell me what you changed.
6. In "Related Incident Forms" each row currently shows TWO ">" icons next to the delete icon. Tell me which actions these are.
   Do not change or remove them unless they were created by this approval setup with a missing icon; in that case give them
   the correct icon (pencil for Correct & resubmit, edit icon for the other two).

PART J – Check (do not save any edit)
Open a Mine's Details screen that has related Assessments and Incidents (e.g. the one with "Testing Approval", "TEST TEST",
"TEST" assessments and "Rwanda test", "TEST TEST" incidents):
- Each related row shows ✖ / ⏳ / ✔ at top-right in red / amber / green, with ✖ rows first.
- Each row shows at most ONE edit icon.
- Opening an assessment shows Approval Status first (and Review Reason if there is one).
- Tapping edit on an approved assessment asks "This will send the record back for approval. Continue?". Cancel.
Report pass / fail / couldn't test for each check, and list everything you added or changed.
```

### Prompt 5: related assessments and incidents, also behind "View" (Steps 1–5)

```
Fix in my AppSheet 3TS app: the approval status does not show in the RELATED lists on a parent record's Details
screen ("Related AssementNew Forms" and "Related Incident Forms"), nor in the full list that opens when the user
taps "View" under those lists. Make the approval status show in all of them.

SAFETY RULES: do not delete or rename any table, column, view, action, slice, bot or format rule. Do not change
existing formulas, column types or data sources. Do not touch bots. Do not save any record edit while testing.
Save the app after each step and tell me what you changed. If a name below doesn't exist, stop and ask me.

STEP 1 – Make sure table "AssementNew Form" has the approval columns
Check whether "AssementNew Form" already has the virtual columns Approval, Approval Status, Approval Sort,
Review Reason and Status Badge. If any is missing, add it:
a) Approval – Ref -> approval_workflow_records – App formula: "assessment_report|" & [id] – Show OFF
b) Approval Status – Text – App formula:
   IFS(
     [Status] = "Approved", "Approved",
     IN([Status], LIST("Disapproved", "Not Approved")), "Not Approved",
     IN([Status], LIST("Pending", "Pending Approval")), "Pending Approval",
     ISBLANK([Approval].[status]), "Approved",
     IN([Approval].[status], LIST("Not Approved", "Disapproved")), "Not Approved",
     IN([Approval].[status], LIST("Pending Approval", "Pending Reapproval", "Pending")), "Pending Approval",
     TRUE, [Approval].[status]
   )
c) Approval Sort – Number – IFS([Approval Status] = "Not Approved", 1, [Approval Status] = "Pending Approval", 2, TRUE, 3) – Show OFF
d) Review Reason – LongText – [Approval].[rejection_reason] – Show_If: ISNOTBLANK([Review Reason])
e) Status Badge – Text – IFS([Approval Status] = "Not Approved", "✖", [Approval Status] = "Pending Approval", "⏳", TRUE, "✔")
Also make sure these format rules exist (add any that are missing):
- On Approval Status: "AssementNew Form – Pending" amber #F0AD4E + hourglass; "– Not approved" red #E5534B + times-circle;
  "– Approved" green #2FB344 + check-circle; bold.
- On Status Badge: "AssementNew Form – Badge Pending / Badge Not approved / Badge Approved", same colours, bold, no icon.
And make sure the AssementNew Form detail view shows Approval Status and Review Reason as its first two fields.
"Incident Form" should already have all of these from the earlier setup; confirm it does.

STEP 2 – Let Status Badge show in related lists
Status Badge (in BOTH "AssementNew Form" and "Incident Form") currently has a Show_If limited to deck views.
Related lists and the "View" list may use a different view type, which hides the badge.
Change Status Badge's Show_If in these two tables to:
  IN(CONTEXT("ViewType"), LIST("Deck", "Table", "Gallery"))
so it still stays hidden on record Detail screens and forms (the full Approval Status shows there instead).

STEP 3 – Related list on the parent's Details screen (the few rows shown)
These lists come from the system inline views: "AssementNew Form_Inline" and "Incident Form_Inline"
(UX > Views > show system views; if the names differ, use the inline views of these two tables).
For EACH of the two inline views:
1. Keep the Primary header and Secondary header exactly as they are
   (assessments: name + number, e.g. "Testing Approval" / 46; incidents: name + date, e.g. "Rwanda test" / 11/25/2026).
2. Set Summary column (top-right) = Status Badge.
3. Sort by Approval Sort ascending first, then keep the view's existing sort after it.
4. Keep the existing image column of Incident Form_Inline (the empty space on the left) as it is.
5. Row action buttons: keep delete and the others in their order. Replace the plain edit icon with that table's three
   approval actions: "Correct & resubmit", "Edit approved record", "Edit pending record" (create them for AssementNew
   Form first if they don't exist yet: same settings as the other tables, Only if = AND(<built-in Edit condition>,
   [Approval Status] = "..."), the approved one with confirmation "This will send the record back for approval. Continue?").
   Then each row shows at most ONE edit icon.
6. Incident rows show TWO ">" icons next to delete. Tell me which actions they are; leave them unless they come from
   this approval setup with a missing icon, in which case give them the right icon.

STEP 4 – The full list that opens from "View" (all related rows)
Tap "View" under "Related AssementNew Forms" and under "Related Incident Forms" in the preview and note which view opens
(often the same _Inline view, or the table's main list view). Apply the same 4 settings to that view:
Summary column = Status Badge; sort by Approval Sort first; keep Primary/Secondary headers; same row actions.
Also do the same for the main list views of Assessment and Incident in the app menu, if they exist and don't already have it.

STEP 5 – Check in the preview (do not save edits)
Open a Mine's Details screen that has related assessments ("TEST TEST" 68, "Test test" 346, "Testing Approval" 46)
and incidents ("TEST TEST", "Rwanda test"):
- Each related assessment and incident row shows ✖ / ⏳ / ✔ at top-right in red / amber / green, ✖ rows first.
- Tap "View" on each list: the full list shows the same badges and order.
- Open an assessment and an incident: Approval Status shows first, with Review Reason when there is one.
- Each row shows at most one edit icon; tapping edit on an approved record asks
  "This will send the record back for approval. Continue?". Cancel.
Report pass / fail / couldn't test for each check, the names of the views you changed, what the two ">" incident
actions are, and everything you added or changed.
```

### Prompt 6: the same, with the navigation to the Mine details screen (Steps 0–5)

```
Fix in my AppSheet 3TS app: the approval status must show in "Related AssementNew Forms" and "Related Incident Forms"
on a Mine's Details screen, and in the full list that opens from their "View" link.

SAFETY RULES: do not delete or rename any table, column, view, action, slice, bot or format rule. Do not change existing
formulas, column types or data sources. Do not touch bots. Never save a record edit while testing (always Cancel).
Save the app after each step and tell me what you changed. If a name below doesn't exist, stop and ask me.

STEP 0 – Open the screen in the app preview
1. In the app preview, open the menu (☰) > Settings.
2. Select the company "COMicvde" (if the exact name isn't listed, tell me which names are there) and Save.
3. Open the menu > "Mine info" (or the mine view with this name), and select a Mine.
4. You are now on "MinerRM-Details" (the Mine Details screen). Scroll down to "Related AssementNew Forms" and
   "Related Incident Forms". Note which rows are listed (name + number / name + date) and that no approval status
   shows. This is the screen to fix.
5. Find the views used here: in the editor, open UX > Views > show system views and find the inline views of
   tables "AssementNew Form" and "Incident Form" (usually "AssementNew Form_Inline" and "Incident Form_Inline").
   Also check the "MinerRM-Details" / Mine detail view, to confirm these related lists come from those inline views.
   Tell me the view names.

STEP 1 – Make sure both tables have the approval columns
In table "AssementNew Form", add any of these virtual columns that are missing:
a) Approval – Ref -> approval_workflow_records – App formula: "assessment_report|" & [id] – Show OFF
b) Approval Status – Text – App formula:
   IFS(
     [Status] = "Approved", "Approved",
     IN([Status], LIST("Disapproved", "Not Approved")), "Not Approved",
     IN([Status], LIST("Pending", "Pending Approval")), "Pending Approval",
     ISBLANK([Approval].[status]), "Approved",
     IN([Approval].[status], LIST("Not Approved", "Disapproved")), "Not Approved",
     IN([Approval].[status], LIST("Pending Approval", "Pending Reapproval", "Pending")), "Pending Approval",
     TRUE, [Approval].[status]
   )
c) Approval Sort – Number – IFS([Approval Status] = "Not Approved", 1, [Approval Status] = "Pending Approval", 2, TRUE, 3) – Show OFF
d) Review Reason – LongText – [Approval].[rejection_reason] – Show_If: ISNOTBLANK([Review Reason])
e) Status Badge – Text – IFS([Approval Status] = "Not Approved", "✖", [Approval Status] = "Pending Approval", "⏳", TRUE, "✔")
In table "Incident Form", confirm these 5 columns already exist (from the earlier setup). If any is missing, add it the
same way, with Approval formula "incident|" & [Incident number/ID] and Approval Status reading only [Approval].[status]
(i.e. without the three [Status] lines at the top).

Format rules (add any that are missing, for both tables):
- On Approval Status: "<Table> – Pending" amber #F0AD4E + hourglass; "<Table> – Not approved" red #E5534B + times-circle;
  "<Table> – Approved" green #2FB344 + check-circle; bold.
- On Status Badge: "<Table> – Badge Pending / Badge Not approved / Badge Approved", same colours, bold, no icon.
Detail views of both tables: Approval Status and Review Reason are the first two fields (keep the rest in place).

STEP 2 – Let the badge show in related lists
In both tables set Status Badge's Show_If to:  IN(CONTEXT("ViewType"), LIST("Deck", "Table", "Gallery"))
(it stays hidden on Detail screens and forms, where the full Approval Status shows).

STEP 3 – The related lists on the Mine Details screen (the inline views found in Step 0)
For BOTH inline views:
1. Keep Primary and Secondary header as they are (assessment name + number; incident name + date).
2. Summary column (top-right) = Status Badge.
3. Sort by Approval Sort ascending first, then the view's existing sort.
4. Keep Incident's image column as is.
5. Row actions: keep delete and the other buttons in their order; replace the plain edit icon with the table's three
   approval actions "Correct & resubmit", "Edit approved record", "Edit pending record". For AssementNew Form create
   them first if missing: App: edit this row; Only if = AND(<condition of its built-in Edit action, TRUE if none>,
   [Approval Status] = "Not Approved" / "Approved" / "Pending Approval"); Correct & resubmit prominent with pencil icon;
   Edit approved record with confirmation "This will send the record back for approval. Continue?"; then hide the
   built-in Edit (don't change its condition). Each row must show at most ONE edit icon.
6. Incident rows show TWO ">" icons. Tell me which actions they are; don't change them unless they come from this
   approval setup with a missing icon.

STEP 4 – The full list behind "View"
On the Mine Details screen tap "View" under each of the two related lists, note which view opens, and apply the same
settings (Summary = Status Badge, sort by Approval Sort first, same headers, same row actions).

STEP 5 – Check (repeat Step 0 to get back to the Mine Details screen; do not save edits)
- In "Related AssementNew Forms" and "Related Incident Forms", every row shows ✖ / ⏳ / ✔ at top-right in
  red / amber / green, ✖ rows first.
- "View" on each list shows the same badges and order.
- Opening an assessment and an incident shows Approval Status first (and Review Reason when there is one).
- At most one edit icon per row; edit on an approved record asks "This will send the record back for approval.
  Continue?". Cancel.
Report pass / fail / couldn't test per check, the view names, what the two ">" incident actions are, and everything
you added or changed.
```

### Prompt 7: company documents, shareholders and beneficial owners (Steps 0–5)

```
Add the approval status to three more related lists in my AppSheet 3TS app, for ALL companies (COMICVDE is just the
example to check with): "Related Company Documents", "Related Shareholders" and "Related Beneficial Owners"
(the beneficial owners list that shows owners with over 25%).

SAFETY RULES: do not delete or rename any table, column, view, slice, action, bot or format rule. Do not change existing
formulas, column types, data sources or slice filters (keep the "over 25%" filter exactly as it is). Do not touch bots.
Never save a record edit while testing (always Cancel). Save after each step and report what you changed.
If a name below doesn't exist, stop and ask me.

STEP 0 – Find the screen
1. In the app preview: menu (☰) > Settings > Company, select "COMICVDE" (if the exact name isn't listed, tell me which
   names are there) and Save.
2. Open the Company details screen and scroll to "Related Company Documents", "Related Shareholders" and
   "Related Beneficial Owners". Note that no approval status shows.
3. In the editor (UX > Views, show system views) find the views behind these three lists, usually the inline views
   "Company Documents_Inline", "Shareholders_Inline", "Beneficial Owners_Inline", or a slice view for the over-25%
   owners. Tell me the view names, and the slice and its filter if the beneficial owners list uses one.

STEP 1 – Add the approval columns (virtual columns, in each table)
The approval table "approval_workflow_records" (key "Record Key" = [module] & "|" & [record_id]) already exists from the
earlier setup.

A) Table "Company Documents" (key column: Unique ID). It also has its own [Status] column written by the dashboard
   ("Approved", "Not Approved"/"Disapproved", "Pending"), so read that first:
   - Approval – Ref -> approval_workflow_records – Show OFF – App formula:
     IF(CONTAINS([Document] & " " & [Other Document], "export"), "export_documents|", "kyc_document|") & [Unique ID]
   - Approval Status – Text – App formula:
     IFS(
       [Status] = "Approved", "Approved",
       IN([Status], LIST("Not Approved", "Disapproved")), "Not Approved",
       IN([Status], LIST("Pending", "Pending Approval")), "Pending Approval",
       ISBLANK([Approval].[status]), "Approved",
       IN([Approval].[status], LIST("Not Approved", "Disapproved")), "Not Approved",
       IN([Approval].[status], LIST("Pending Approval", "Pending Reapproval", "Pending")), "Pending Approval",
       TRUE, [Approval].[status]
     )

B) Table "Shareholders" (key column: Unique ID) and C) table "Beneficial Owners" (key column: Unique ID):
   - Approval – Ref -> approval_workflow_records – Show OFF – App formula:
     "shareholder|" & [Unique ID]          (Shareholders)
     "beneficial_owner|" & [Unique ID]     (Beneficial Owners)
   - Approval Status – Text – App formula:
     IFS(
       ISBLANK([Approval].[status]), "Approved",
       IN([Approval].[status], LIST("Not Approved", "Disapproved")), "Not Approved",
       IN([Approval].[status], LIST("Pending Approval", "Pending Reapproval", "Pending")), "Pending Approval",
       TRUE, [Approval].[status]
     )

In ALL THREE tables also add:
   - Approval Sort – Number – Show OFF – IFS([Approval Status] = "Not Approved", 1, [Approval Status] = "Pending Approval", 2, TRUE, 3)
   - Review Reason – LongText – [Approval].[rejection_reason] – Show_If: ISNOTBLANK([Review Reason])
   - Status Badge – Text – IFS([Approval Status] = "Not Approved", "✖", [Approval Status] = "Pending Approval", "⏳", TRUE, "✔")
     – Show_If: IN(CONTEXT("ViewType"), LIST("Deck", "Table", "Gallery"))
(If a column with one of these names already exists in a table, don't add it again; tell me.)

STEP 2 – Format rules (for each of the three tables)
- On Approval Status: "<Table> – Pending" amber #F0AD4E + hourglass; "<Table> – Not approved" red #E5534B + times-circle;
  "<Table> – Approved" green #2FB344 + check-circle; bold.
- On Status Badge: "<Table> – Badge Pending" / "– Badge Not approved" / "– Badge Approved", same colours, bold, no icon.

STEP 3 – Detail views
In each table's detail view put Approval Status and Review Reason as the first two fields; keep every other field where it is.

STEP 4 – The related lists (the views found in Step 0) and the full list behind their "View" link
For each of the three:
1. Keep the Primary and Secondary header as they are.
2. Summary column (top-right) = Status Badge.
3. Sort by Approval Sort ascending first, then keep the view's existing sort.
4. Beneficial owners: keep the existing over-25% filter/slice unchanged. Only add the badge and sort.
5. Tap "View" under each list in the preview, note which view opens, and apply the same settings there.
Do not add, remove or change any row action buttons in this step.

STEP 5 – Check (repeat Step 0 to get back to COMICVDE's Company details; do not save edits)
- Every row in Related Company Documents, Related Shareholders and Related Beneficial Owners shows ✖ / ⏳ / ✔ at top-right
  in red / amber / green, with ✖ rows first.
- The over-25% beneficial owners list still shows the same owners as before (same count).
- "View" on each list shows the same badges and order.
- Opening a document, a shareholder and an owner shows Approval Status first, and Review Reason when there is one.
- Switch Settings > Company to one other company and confirm the badges show there too (the setup applies to all companies).
Report pass / fail / couldn't test per check, the view names, the beneficial-owner slice and filter, and everything you added
or changed.
```

### Prompt 8: bots that send new Shareholders and Beneficial Owners for approval (Steps 1–4)

Without these bots, a new shareholder or owner has no approval record, so AppSheet shows it as Approved. The API endpoint
`POST /appsheet/submissions/3ts/shareholder` (and `/beneficial_owner`) already exists. The bots copy the URL and token of
an existing approval bot.

```
Make new Shareholders and Beneficial Owners in my AppSheet 3TS app go to "Pending Approval" when they are submitted,
like the other modules already do. Today they have no approval record, so the app shows them as "Approved".

SAFETY RULES: do not delete, rename, disable or change any existing bot, table, column, view, action, slice or format
rule. Only ADD the two bots described below. Never show, copy into your report, or change the Authorization token:
say "same as the existing bot" instead. Do not save any record edit while testing except the one test record in Step 3,
and only if I confirm. Save after each step and report what you changed. If something doesn't match, stop and ask me.

STEP 1 – Find the existing approval bot to copy
1. In Automation > Bots, find an existing bot that sends records to the approval API, e.g. the one for Purchase Tracker
   (or Miners / Production). Its task is "Call a webhook" with a URL ending in
   "/appsheet/submissions/3ts/<module>" (e.g. ".../appsheet/submissions/3ts/purchase"), method POST, an
   "Authorization" header, and a body like {"recordId": "<<[ID]>>"}.
2. Tell me which bot you found, its event (e.g. "Adds and updates" on the table), and the URL with the token hidden.
   If there is no such bot, stop and ask me.

STEP 2 – Add two bots (copies of that bot's settings)
A) Bot "Approval – Shareholders"
   - Event: Data change, table "Shareholders", type "Adds and updates" (same type as the existing bot).
   - Task: Call a webhook, POST, the SAME base URL as the existing bot but ending in
     /appsheet/submissions/3ts/shareholder
   - Headers: exactly the same as the existing bot (same Authorization), Content-Type: application/json.
   - Body: {"recordId": "<<[Unique ID]>>"}
B) Bot "Approval – Beneficial Owners"
   - Event: Data change, table "Beneficial Owners", type "Adds and updates".
   - Task: Call a webhook, POST, same base URL ending in
     /appsheet/submissions/3ts/beneficial_owner
   - Headers: same as the existing bot. Body: {"recordId": "<<[Unique ID]>>"}
Keep every other bot setting (retry, run as, etc.) the same as the existing bot. Make sure both new bots are enabled.

STEP 3 – Check the approval columns already exist
In tables "Shareholders" and "Beneficial Owners" confirm the virtual columns from the earlier setup exist:
Approval ("shareholder|" & [Unique ID] / "beneficial_owner|" & [Unique ID]), Approval Status, Approval Sort,
Review Reason, Status Badge, and that "Related Shareholders" and "Related Beneficial Owners" (over 25%) show Status Badge
at top-right. If any is missing, tell me (don't add it in this step).

STEP 4 – Test (ask me before saving)
Ask me whether to add a test shareholder to company "COMICVDE". Only if I say yes:
1. Add a shareholder (name "TEST Approval", 30%, any nationality/address) and save.
2. Open Automation > Monitor (or the bot's run history) and confirm "Approval – Shareholders" ran successfully (HTTP 200).
3. Sync the app, open COMICVDE's Company details: the new shareholder in "Related Shareholders" shows ⏳ (amber), and
   opening it shows Approval Status "Pending Approval".
4. If the test owner is over 25%, do the same check for a test beneficial owner in "Related Beneficial Owners".
Report: the bot you copied, the two bots you added (URLs with the token hidden), the bot run results, and pass/fail
for each check.
```

After the bots run:
- The Supervisor is emailed if the company has the **Shareholder** / **Beneficial Owner** modules set up on the Email Configuration page.
- The Supervisor approves or disapproves on the dashboard (KYC page → Shareholders / Beneficial Owners).
- The decision shows in AppSheet as ✔ or ✖, with the Review Reason when there is one.

**Tip for testing:** before running a check, disapprove one test record of that company on the dashboard. That gives
the ✖ badge and Review Reason something to show.
