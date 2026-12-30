# Servox Φ — Complete Features List (Categorized)

A simple-English catalogue of every feature currently built into Servox Φ (`main` branch).
Everything listed here is live in the code — nothing here is just a future plan.

---

## 1. Accounts, Sign-In & Profile

- **Email and password sign-up & login:** New users sign up with email and password and automatically start as a **Reporter**.
- **Google sign-in:** Works both as a popup on desktop browsers and as a redirect-return flow in installed Chrome/PWA apps (so it works inside the installed app window too).
- **Mandatory college & department onboarding:** New reporters must pick both their **college** and their **department** before using the app. The popup cannot be skipped, closed, or escaped until both are chosen.
- **Email verification:** Verification screen (`/verify-email`) with email verification flow and token refresh so permissions update right away after verifying.
- **Forgot & reset password:** Password reset emails (`/reset-password`) using Firebase Auth without revealing whether an email exists.
- **Change password inside Settings:** Logged-in email/password users can change their password in **Settings → Security** by confirming their current password first.
- **Set a password for Google accounts:** Users who originally signed in with Google only can add a password so they can also sign in with email/password later.
- **Safe email address change:** Changing an email uses `verifyBeforeUpdateEmail` — Firebase sends a confirmation link to the **new** address first. Only after clicking it does `POST /api/profile/sync-auth` update the app's user record. People cannot fake an email change by editing requests.
- **Fresh permissions after changes:** Whenever a role, college, department, or email changes, the app forces a fresh login token (`refreshClaims(true)`) so old permissions do not linger.
- **Profile & Settings pages:** View and edit personal details, manage notification/push preferences, and manage security settings (`/profile`, `/settings`).
- **Session persistence & auto token refresh:** Users stay signed in on their device, and if an API call gets a `401` (expired token), the app refreshes the token and retries once automatically.

---

## 2. Multi-College & Department Organization

- **5 campus colleges supported:**
  1. Engineering
  2. Dental
  3. Pharmaceutical
  4. Medical
  5. Nursing
- **College-specific department lists:** Every college has its own accurate list of departments (for example, Dental has Oral Medicine, Orthodontics, Prosthodontics, etc.), validated on the server so nobody can send a made-up college or department name.
- **College-specific location pickers:** Building and floor dropdowns change based on the chosen college (Engineering has Lab, Workshop, Classroom, Seminar Hall, etc.).
- **One college per account:** Admin-managed accounts always belong to exactly one college.
- **College scoping for staff:** Staff can only act on complaints belonging to their own college (Admin is exempt for oversight).
- **Department scoping for screeners:** Validators and HODs additionally only act on complaints from their own department — except that the designated band approver for an `ESCALATED` ticket (Principal for P1, HOD for P2) can decide it across departments within the same college.
- **Category assignment for technical roles:** Maintenance Head, Category Head, Maintenance, and Purchase roles are organized by trade category (Electrical, Plumbing, IT, HouseKeeping, General, or custom categories added by Admin).

---

## 3. Raising a Complaint (Reporting)

- **Easy report form (`/new`):** Reporter picks location (college pre-filled from their profile, building, floor), title, and description.
- **Photo attachments:** Upload up to **5 MB** images in JPEG, PNG, WebP, or HEIC formats.
  - Photos are compressed in the browser before uploading to save data and storage.
  - Server checks real file signatures (magic bytes), scans for hidden embedded scripts, and verifies file integrity when serving them.
- **Automatic background AI processing:** As soon as a complaint is created, AI triage and duplicate detection run in the background without making the user wait.
- **Duplicate warning:** Similar open complaints at the same location are flagged so the user or validator knows a ticket may already exist.
- **Offline submission queue:** If the reporter has no internet, the submission is saved on the device and sent automatically once back online.
- **Automatic complaint numbering:** Every ticket gets a readable issue number plus an internal ID.

---

## 4. Ticket Lifecycle & State Machine (14 Statuses)

Every status change goes through one central rule engine (`applyTransition()` in `src/lib/issueMachine.ts`) inside a safe all-or-nothing database transaction.

- **The 14 statuses:**
  - Main path: `NEW` → `VALIDATED` → `ESCALATED` → `APPROVED` → `ROUTED` → `PENDING_ASSIGN` → `ASSIGNED` → `ONGOING` → `COMPLETED` → `INSPECTED` → `VERIFIED` → `CLOSED`
  - Special states: `REJECTED` (permanently rejected) and `PENDING` (paused by a blocker).
- **Smart automatic steps (no extra clicks needed):**
  - Validating a **P1–P2** ticket auto-escalates it to leadership (`ESCALATED`).
  - Validating a **P3–P5** ticket auto-routes it straight to the Maintenance Head (`ROUTED`).
  - Approving an escalated ticket automatically sends it onward to the Maintenance Head (`ROUTED`).
  - A Category Head's passing inspection moves `COMPLETED` → `INSPECTED` → `VERIFIED` automatically in one step.
- **Rejection with reason:** Invalid, spam, or duplicate tickets can be rejected with a written reason (kept permanently on the ticket).
- **Blocker pause (`PENDING`):** Assigned or ongoing work can be paused with a reason (e.g., waiting for parts, locked room), and resumed/reassigned later.
- **Send-back for rework:** If the Category Head is unhappy with a completed repair, they send it from `COMPLETED` back to `ONGOING` with instructions.
- **Unassign / re-forward:** Heads and validators can pull a job back to `PENDING_ASSIGN` if it went to the wrong category or team.
- **Permanent audit timeline:** Every single status change and action appends an entry with timestamp, actor name/UID, old/new status, and note. Timeline entries are never overwritten.
- **Star-rating feedback & closure:** Only the original reporter can close a verified ticket by rating it **0.5 to 5 stars** (in half-star steps), or an admin can close it.
- **Automatic 24-hour auto-close:** If the reporter does not rate within the grace period after verification (default **24 hours**, configurable), a daily scheduled job closes it automatically.
- **Downloadable PDF receipt:** Closed issues can generate an official branded PDF receipt on the spot using `pdfmake`, including ticket details and the timeline.
- **Comments on tickets:** Users and staff can discuss a ticket in its comments thread, stored alongside the issue.
- **Holder & visibility badges:** Tickets show who currently holds the ball (e.g., "With HOD" or "With Principal" based on priority band), plus board/tracking visibility controls.

---

## 5. Approvals & Escalation Bands

- **Severity-based approvers (exact band owners):**
  - **P1 (Critical)** → **Principal** approves or rejects.
  - **P2 (High)** → **HOD** approves or rejects.
  - Admin can always override.
- **Severity revision on approval:** An approver can change the priority (for example, downgrade P1 to P2) while approving, with the revision recorded on the timeline.
- **Safety hazard escalation & routing:**
  - Issues flagged with an AI-detected safety hazard can be fast-tracked straight from `NEW` to `ESCALATED` and are marked `escalation.safetyHazard: true`.
  - **Hazards never go to validator-band approval**, even if their priority is P3–P5 or not yet stored.
  - **Hazard bands:** P1 hazards (and unset-priority hazards) route to the **Principal**; P2 hazards route to the **HOD** (Admin always included).
  - **Hazard priority floor:** Safety escalation persists the AI-suggested priority immediately with a floor of P2 (never less severe than P2; AI-suggested P1 stays P1) so the band is always clear.
  - **Band-only alerts:** Safety escalation notifications go only to the responsible band owner (Principal for P1, HOD for P2) plus Admin, avoiding confusion about who must act.
  - **Cross-department band approval:** The band owner can approve or reject an `ESCALATED` hazard from another department within the same college (college scope still enforced) so hazards never get stuck out of reach.
- **Automatic stale-critical escalation:** Scheduled jobs catch P1/P2 tickets stuck too long without action and push them through escalation, notifying leadership.

---

## 6. Dispatch & Field Execution

- **Maintenance Head dispatch (`/dispatch`):**
  - Receives `ROUTED` jobs, selects the work category, and forwards them (`PENDING_ASSIGN`).
  - Jobs are spread across heads using least-loaded assignment so one person doesn't get overloaded.
- **Category Head assignment:**
  - Receives `PENDING_ASSIGN` jobs in their category and assigns a **team** and specific **workers**.
  - Works on-site inspection (`COMPLETED` → `INSPECTED`/`VERIFIED` or send back).
- **Technician Jobs page (`/jobs`):**
  - Assigned technicians see their queue and must be on the assigned staff/team to start (`ASSIGNED` → `ONGOING`).
  - **Pre-job briefing card** shows probable cause, safety precautions, tools needed, and estimated time before they start.
  - **Pause / complete flow:** Pause with a blocker note, or complete with a required closure report (at least a short written summary).
- **Flexible assignment mode:** Admin can set system-wide assignment mode to `"claim"` or `"assign"` in configuration.

---

## 7. Artificial Intelligence (9 AI Capabilities)

Powered by **Genkit 1.40** using **Google Gemini** models (model fallback chain starting from `gemini-3.1-flash-lite`) and **Groq** fast models (`llama-3.3-70b-versatile`, `llama-3.1-8b-instant`) when a Groq API key is configured.

1. **Auto-Triage & Photo Inspection (`/api/ai/triage`):** Suggests category and priority from the text *and* looks at the uploaded photo. Flags safety hazards and spam (spam is suggested a low P5 priority). While a ticket is `NEW`, AI-suggested priority is pre-applied until a human validator sets it.
2. **Duplicate Detection (`/api/ai/duplicates`):** Finds similar open issues at the same location and college using keyword/token overlap scoring (works offline without AI keys) plus AI confirmation support.
3. **Technician Assignment Suggestions (`/api/ai/suggest-assign`):** Recommends who to assign a job to, with an explanation.
4. **Materials Extraction & Pre-Job Briefing (`/api/ai/extract-requirements`):** Drafts a list of needed materials `{item, qty, needsApproval}` and generates a safety/cause/tools/ETA briefing. Staff confirm before materials are saved.
5. **AI Closure Report Draft (`/api/ai/draft-closure`):** Writes a clean resolution summary from the technician's notes to paste into the completion report.
6. **Weekly Governance Insights (`/api/ai/weekly-insights`):** Summarizes weekly maintenance volume, bottlenecks, and performance for managers.
7. **Root-Cause Analysis (`/api/ai/root-cause`):** Suggests underlying reasons behind recurring or complex issues.
8. **At-Risk / Predictive Maintenance (`/api/ai/at-risk`):** Highlights locations or assets showing patterns of repeated breakdowns.
9. **Plain-Language SLA Explanation (`/api/ai/sla-explain`):** Explains why a ticket's SLA status looks the way it does in simple words.

**Built-in AI safety & reliability rules:**
- **AI never moves a ticket:** AI output only writes into a separate suggestions field (`aiSuggestion`). Status only moves through human-authorized transitions.
- **Keyword fallback engine:** Every AI helper has a non-AI rule/keyword fallback so features keep working if AI keys are missing, quota runs out, or models fail.
- **Admin AI controls:** Admin can turn AI on/off system-wide (`config.ai.enabled`), change triage/routing models, and tune the confidence threshold.
- **Run-once cost protection:** Tickets are marked `aiProcessed` / `duplicatesProcessed` so background AI does not re-run repeatedly and waste quota.

---

## 8. SLA Deadlines & Scheduled Automation

- **5-tier priority SLA targets (defaults, configurable by Admin):**

  | Priority | Name | Response target | Resolution target |
  |---|---|---|---|
  | P1 | Critical | 1 hour | 24 hours |
  | P2 | High | 4 hours | 48 hours |
  | P3 | Medium | 12 hours | 72 hours |
  | P4 | Low | 24 hours | 168 hours (7 days) |
  | P5 | Minor | 48 hours | 336 hours (14 days) |

- **Clock starts at assignment:** The SLA clock starts when the job is `ASSIGNED` to a team, not while it is sitting in approvals.
- **Pause & extend on blockers:** Setting a job to `PENDING` records `pausedAt`. When resumed (`ASSIGNED`), total paused time is added to the record and the **resolution deadline** is extended by that exact duration.
- **Breach flagging:** Breached deadlines are flagged on the ticket so overdue queues and badges highlight them.

**Automated background schedules (no human clicks needed):**
- **Vercel Cron jobs** (protected by a secret key):
  - `/api/cron/escalate-stale` — daily at 08:30 UTC (escalates stale critical jobs).
  - `/api/cron/sla-reminders` — daily at 09:00 UTC (deadline reminders).
  - `/api/cron/auto-close` — daily at 10:00 UTC (closes verified tickets past the grace period).
- **Firebase Scheduled Cloud Functions:**
  - `checkSlaBreaches` — every **10 minutes** (scans for overdue tickets).
  - `sendDeadlineReminders` — every **60 minutes** (alerts for upcoming deadlines).
  - `sendWeeklyDigest` — every **Monday at 08:00 IST** (weekly summary for Admin, HOD, and Principal roles in their notification inbox, with push alerts).

---

## 9. Procurement & Materials Management

- **Requirements list on tickets:** Technicians, category heads, or AI drafts can list materials needed to finish a repair, with item name, quantity, and whether purchase approval is needed.
- **Purchase Team portal (`/purchase`):**
  - Dedicated queue of every material item flagged `needsApproval` (tracked by a counter `pendingPurchaseCount` on the ticket).
  - Approves an item by entering a **unit price** (total calculated automatically as `price × qty`), or rejects it with a written reason.
- **Price limit & Senior Approval queue:**
  - Purchases up to the configured limit (default **₹5,000**, editable by Admin) are finalized by the Purchase Team.
  - Totals **above the limit** are automatically sent to the **senior queue** for **HOD, Principal, or Admin** (tracked via `seniorApprovalRequired` and `pendingSeniorApprovalCount`).
  - Separate senior endpoints (`senior-approve`, `senior-reject`) finalize over-limit requests.
- **Hard completion gate:** A technician **cannot** mark a job `COMPLETED` while any material item flagged `needsApproval` is still unresolved (`resolved` is false). Approved or properly handled items unblock completion.
- **Expense records & audit:** Every final approval writes a `purchases` expense record inside the same database transaction (item, qty, unit price, total, category, college, department, ticket number, approver, and whether it was a senior approval).
- **Purchase history & analytics:** Dedicated endpoints (`/api/purchases/history`, `/api/purchases/analytics`) power spending history and analysis.

---

## 10. Notifications, Emails & Announcements

- **In-app notification inbox:** Bell icon and a full `/notifications` page with unread badges and color-coded icons by type (Issue update, Escalation, Assignment, Verification, Pending, Flagged/Spam, Purchase, Announcement).
- **Web Push notifications (FCM):** Real browser push notifications via Firebase Cloud Messaging using a service worker, with per-user opt-out (`pushEnabled`). Invalid/expired device tokens are cleaned up automatically.
- **Operational alert emails (Nodemailer + Gmail SMTP):** Sends branded warm-terracotta themed HTML emails for operational events (new issues, escalations, dispatches, SLA warnings, etc.), independent of Firebase login emails.
- **Identity emails (Firebase Auth + Custom SMTP support):** Email verification, password reset, and email-address change emails are sent by Firebase Auth, which supports connecting a custom SMTP server in the Firebase console.
- **Smart role-based notification routing:** Each status event notifies the exact people who need to act next (for example: P1 escalations notify Principal; P2 notifies HOD; `ROUTED` notifies Maintenance Head; `PENDING_ASSIGN` notifies Category Head + Maintenance Head; `COMPLETED` notifies Category Head for inspection).
- **Campus Announcements (`/announcements`):** Admin, Principal, and HOD can post official campus announcements with notification fan-out, plus edit/manage existing posts.

---

## 11. Public Tracking & Reporting

- **Public tracking links (`/track/[token]`):**
  - Guests can check a complaint's live status, basic details, and progress **without logging in**.
  - Uses a long, random, unguessable token — not the ticket ID.
- **Tracking link privacy controls:**
  - Per-ticket tracking visibility toggle.
  - Admin or Principal can **revoke** a tracking link at any time (the revocation is recorded on the audit trail).
  - Links **automatically expire 30 days after closure** (returning a `410 Gone` response).
  - Rate-limited per IP to prevent guessing tokens.
- **Analytics dashboard (`/analytics`):**
  - Recharts visualizations of issue volumes, status breakdowns, mean time to resolution, department responsiveness, and SLA compliance.
  - Access restricted to HOD, Principal, Validator, and Admin.
- **Issue history page (`/issue-history`):** Searchable historical record of tickets for Admin, Principal, and Validator.
- **Role-specific boards and dashboards:**
  - Reporter → `/dashboard`
  - Validator → `/board`
  - HOD & Principal → `/approvals` (and `/escalations`)
  - Maintenance Head & Category Head → `/dispatch`
  - Maintenance staff → `/jobs`
  - Purchase Team → `/purchase`
  - Admin → `/admin`

---

## 12. Offline Mode & Progressive Web App (PWA)

- **Installable PWA:** Web app manifest (`manifest.json`) lets users install Servox Φ to their desktop or home screen (plus AdSense/ad integration support configured safely alongside CSP).
- **App-shell offline caching:** `public/firebase-messaging-sw.js` handles both push notifications and caching the app shell, so pages load even without internet (network-first for pages with offline fallback, careful cache-busting so code chunks never go stale).
- **Per-user IndexedDB read cache (`src/lib/offlineStore.ts`):**
  - Stores recently fetched API data in a local browser database (`servox-offline`) keyed by user ID and path.
  - When offline, screens read from this cache so previously viewed lists and tickets still display.
  - Data is namespaced per user and cleared on sign-out or account switch so accounts never leak each other's data.
- **Offline write queue with auto-sync:**
  - Non-GET requests made while offline (or that fail with a network error) are saved into an IndexedDB `writes` queue and raise a typed `QueuedOfflineError` so the UI knows it was safely queued.
  - When connectivity returns, the queue automatically drains and syncs pending writes to the normal server APIs.
- **Friendly offline errors:** A dedicated `NetworkError` message ("You're offline — check your connection and try again.") replaces the confusing browser `TypeError: Failed to fetch`.

---

## 13. Admin Panel & System Configuration (`/admin`)

- **User management:**
  - Create new user accounts directly, assign any of the 9 roles, and set their college & department (or category).
  - Edit existing users' roles, college, department, and active status. Deactivated users are rejected by `requireAuth()` immediately.
  - Validator and HOD role assignments always keep college and department consistent together.
- **Category management:** Add, rename, activate/deactivate categories and link category heads (`headUid`).
- **Team management:** Create and manage repair teams and their members (`/api/admin/teams`).
- **System settings (stored in `config/general`):**
  - SLA hours per priority level (`slaDefaults`).
  - Feedback grace period in hours (`feedbackGraceHours`, default 24).
  - Purchase approval limit in ₹ (`purchaseApprovalLimit`, default 5000).
  - Assignment mode (`claim` or `assign`).
  - AI master switch (`ai.enabled`), triage/routing model names, and confidence threshold.
- **Principal portal mode:** An admin account with a special `portal: "principal"` claim (for example `admin@gmail.com`) gets combined Principal + HOD + Admin navigation and permissions.
- **System health & error monitoring:**
  - `GET /api/health` health check endpoint for uptime checks.
  - Central error logger (`logError`) writes unexpected server errors into a Firestore `logs/errors` collection with daily counters.

---

## 14. Security, Privacy & Hardening

- **Server-side authentication gateway (`requireAuth` / `requireAdmin`):** Every protected API verifies the signed Firebase ID token using the Firebase Admin SDK and checks the user's role from secure custom claims (not from user-editable request data).
- **Single write door:** Clients never write ticket status directly to Firestore — all status writes go through Next.js API route handlers and the transition state machine. Firestore security rules act as a second line of defense.
- **Input validation with Zod:** Request bodies and settings are validated with strict Zod schemas (priority ranges, minimum reason lengths, valid colleges/departments, etc.). Password hashes and raw tokens are never returned in API responses.
- **College & department guards:** Server-side checks block staff from acting on issues belonging to another college or department, and `POST /api/issues` takes `college` from the verified ID token, never from the request body.
- **Rate limiting:** Sliding-window rate limits on sensitive endpoints (user provisioning, public tracking links, image serving, requirement approvals, etc.) to block abuse and brute-force attacks.
- **Image security:** File-type allowlist, size cap, magic-byte signature verification, embedded-script scanning, SHA-256 verification on serve, and safe serving through `/api/images/[id]`.
- **Content Security Policy (CSP) & security headers:**
  - Strict CSP limiting scripts, styles, images, connections, frames, and workers to approved origins.
  - Explicitly allows the Firebase Auth handler origin (`https://campus-maintenance-2820d.firebaseapp.com` in `frame-src`) so Google popup and redirect sign-in work, plus Google FCM, Maps/auth scripts, and AdSense origins.
- **Smoke-test safety:** Test scripts are tagged (`smoke: true`) and refuse to run against production unless an explicit `SMOKE_ALLOW_PROD=1` flag is set, protecting live data.
