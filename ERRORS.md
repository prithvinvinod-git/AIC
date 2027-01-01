# Error & Bug Tracker — Servox (AIC)

Single place to track every error/bug we hit — current open ones, previous ones from session context, and older ones from git/doc history — plus what actually fixed them and how often each issue **repeats**.

---

## How to use / update (simple rule)

1. **New, never-seen bug** → add a new entry with the next ID (`E-0xx` for active/open, `E-1xx` for new fixed entries) and **`Repeats: [1]`**. Add a matching row in the **Index**. Write `#### Fix [1]` when you debug/fix it (or `Pending fix` if still open).
2. **An already-listed error happens again (or comes back after a fix)** → **do NOT create a duplicate entry**:
   - Change `Repeats: [n]` → **`Repeats: [n+1]`** in **both** the entry header block **and** the Index row.
   - Update `Status` (`Open` while broken again, `Fixed` once solved) and `Last seen` date.
   - Append a new **`#### Fix [n+1]`** block **below** the previous fix blocks in that entry. **Never delete old `[1]`, `[2]`… fix blocks.**
   - In `Fix [n+1]`, record: **date · what happened on this repeat · real root cause · exact fix applied · files changed · commit hash · why the earlier fix didn't hold** (if known).
3. **Status labels**: `Open` (not fixed yet) · `Partial` (partly done / workaround exists, core still broken) · `Mitigated` (workaround/convention prevents it, root cause still present) · `Fixed` (verified fixed).
4. Search tip: to find an error fast, `Ctrl+F` either its **ID** (`E-101`) or the exact console error text inside its `Symptoms` block.

> **Project baseline when this file was created:** branch `main` at commit `94d79f3` (local, unpushed), `npx tsc --noEmit` = 0 errors, `npx eslint src` = 0 errors / 16 warnings (see `E-007`).
> **Next IDs to use:** next Open ID = `E-008` · next Fixed ID = `E-130`.

---

## Index

### Active / Open / Partial

| ID | Error / Issue | Area | Status | Repeats | Last seen / update |
|---|---|---|---|---|---|
| E-005 | "Complete your profile" onboarding pops up before email verification / closes abruptly | Auth / onboarding | Partial | [1] | 2027-01-01 |
| E-006 | Profile photo upload (pen icon on avatar) + Google `photoURL` persistence not finished | Profile / auth | Open | [1] | 2027-01-01 |

### Fixed / Resolved (with full repeat & fix history)

| ID | Error / Issue | Area | Status | Repeats | Last update |
|---|---|---|---|---|---|
| E-101 | Category head / Category dropdowns empty (only defaults) or stuck on "Loading…" | Maintenance forward / validator route | Fixed | [4] | 2027-01-01 |
| E-102 | Firestore console errors: `WebChannelConnection RPC 'Listen' stream transport errored` / `Could not reach Cloud Firestore backend` | Client Firestore / notifications | Fixed | [2] | 2027-01-01 |
| E-103 | `api()` GETs & mutations hang forever behind IndexedDB (blocked/virtualized by Session Isolator) | `offlineStore.ts` / `clientApi.ts` | Fixed | [1] | 2027-01-01 |
| E-104 | Comments section icons wrong size/alignment on desktop (perfect on mobile) | `CommentsSection.tsx` | Fixed | [1] | 2027-01-01 |
| E-105 | Desktop Tailwind spacing tokens shrink sizes (`h-5`→5px, `-mt-10`→-10px) & `.btn` border override | Tailwind `@theme` / global CSS | Mitigated | [3] | 2027-01-01 |
| E-106 | `LastUsedBadge` hydration mismatch | Auth login badge | Fixed | [1] | 2027-01-01 |
| E-107 | ESLint `react-hooks/set-state-in-effect` error on modal form reset | Modal forms / eslint | Mitigated | [1] | 2027-01-01 |
| E-108 | Admin disabled buttons glowing instead of plain red; user delete UI exposed to principal | Admin UI | Fixed | [1] | 2027-01-01 |
| E-109 | Issue History mobile overflow/scroll, column widths, popup button colors & widths | Issue History | Fixed | [3] | 2027-01-01 |
| E-110 | Admin Teams/Categories/Users tables: hidden Edit buttons, white focus bg, search placeholder/padding | Admin panel tables | Fixed | [1] | 2027-01-01 |
| E-111 | Validator couldn't edit priority & category (locked to AI suggestion) | Validation / triage | Fixed | [1] | 2027-01-01 |
| E-112 | AI triage failing / retired model / hangs / weak fallback | AI triage (Genkit/Gemini) | Fixed | [2] | 2027-01-01 |
| E-113 | Comment like not optimistic (slow feedback) | Comments UI | Fixed | [1] | 2027-01-01 |
| E-114 | Google sign-in blocked by CSP, popup/redirect loops (esp. installed Chrome app) | Auth / CSP | Fixed | [4] | 2026-10 (commits) |
| E-115 | FCM push setup `TypeError: Failed to fetch` + dev `module factory is not available` crash | FCM / service worker / CSP | Fixed | [1] | 2026-10 (commits) |
| E-116 | White screen on auth restore (`firebase@12.17.1` IndexedDB "closing/hidden" bug) | Firebase Auth SDK | Fixed | [1] | 2026-09 (commits) |
| E-117 | Firebase client config empty / layout runtime error (`process.env[name]` not inlined) | `src/lib/firebase.ts` | Fixed | [1] | 2026-09 (commits) |
| E-118 | Admin SDK credential failures hidden behind generic `401 Unauthorized` | Server auth (`requireAuth`) | Fixed | [1] | 2026-10 (commits) |
| E-119 | Production board 500 + index errors / undeployed Firestore composite indexes | Firestore queries / indexes | Fixed | [1] | 2026-10 (commits) |
| E-120 | Verify/reset/change-email links mishandled (`mode` string) + email mirror drift | Auth emails / profile mirror | Fixed | [1] | 2026-09 (commits) |
| E-121 | Security/RBAC audit gaps (unauth provision minting admin, stale tokens, scoping, headers) | Auth / RBAC / CSP / rules | Fixed | [3] | 2027-01-01 |
| E-122 | Analytics report validation & reload state bug | Analytics | Fixed | [1] | 2026-09 (commits) |
| E-123 | Mobile horizontal overflow (issue board, job cards) & signup panel sizing | Mobile responsive UI | Fixed | [3] | 2026-10–2027-01 |
| E-124 | Escalation / priority-band routing & maintenance/category head scope mismatches | State machine / routing | Fixed | [2] | 2026-10–2027-01 |
| E-125 | `issue.id` missing on `applyTransition` return → `/issues/undefined` notification links & broken email/cron links | Workflow / notifications / emails | Fixed | [1] | 2027-01-01 |
| E-126 | Issue ID popup position drifts on scroll (`fixed` + `scrollY`), fragile outside-click selector | Issue detail page (admin/principal) | Fixed | [1] | 2027-01-01 |
| E-127 | Principal permissions revoked (delete users, edit role/college/dept/category) except `isActive` toggle on non-admin | Admin panel / users API | Fixed | [1] | 2027-01-01 |
| E-128 | Requirement / Purchase flow overhaul (tick→modal→qty/unit/total, Approval→Principal, no purchase approvals, optimistic tick, Principal approve/reject UI) | Requirements / purchase | Fixed | [1] | 2027-01-01 |
| E-129 | ESLint warnings in `src` cleaned — 0 errors, only 2 pre-existing `onam.tsx` warnings remain | Lint / code hygiene | Fixed | [1] | 2027-01-01 |

### Fixed / Resolved (with full repeat & fix history)

| ID | Error / Issue | Area | Status | Repeats | Last update |
|---|---|---|---|---|---|
| E-101 | Category head / Category dropdowns empty (only defaults) or stuck on "Loading…" | Maintenance forward / validator route | Fixed | [4] | 2027-01-01 |
| E-102 | Firestore console errors: `WebChannelConnection RPC 'Listen' stream transport errored` / `Could not reach Cloud Firestore backend` | Client Firestore / notifications | Fixed | [2] | 2027-01-01 |
| E-103 | `api()` GETs & mutations hang forever behind IndexedDB (blocked/virtualized by Session Isolator) | `offlineStore.ts` / `clientApi.ts` | Fixed | [1] | 2027-01-01 |
| E-104 | Comments section icons wrong size/alignment on desktop (perfect on mobile) | `CommentsSection.tsx` | Fixed | [1] | 2027-01-01 |
| E-105 | Desktop Tailwind spacing tokens shrink sizes (`h-5`→5px, `-mt-10`→-10px) & `.btn` border override | Tailwind `@theme` / global CSS | Mitigated | [3] | 2027-01-01 |
| E-106 | `LastUsedBadge` hydration mismatch | Auth login badge | Fixed | [1] | 2027-01-01 |
| E-107 | ESLint `react-hooks/set-state-in-effect` error on modal form reset | Modal forms / eslint | Mitigated | [1] | 2027-01-01 |
| E-108 | Admin disabled buttons glowing instead of plain red; user delete UI exposed to principal | Admin UI | Fixed | [1] | 2027-01-01 |
| E-109 | Issue History mobile overflow/scroll, column widths, popup button colors & widths | Issue History | Fixed | [3] | 2027-01-01 |
| E-110 | Admin Teams/Categories/Users tables: hidden Edit buttons, white focus bg, search placeholder/padding | Admin panel tables | Fixed | [1] | 2027-01-01 |
| E-111 | Validator couldn't edit priority & category (locked to AI suggestion) | Validation / triage | Fixed | [1] | 2027-01-01 |
| E-112 | AI triage failing / retired model / hangs / weak fallback | AI triage (Genkit/Gemini) | Fixed | [2] | 2027-01-01 |
| E-113 | Comment like not optimistic (slow feedback) | Comments UI | Partial | [1] | 2027-01-01 |
| E-114 | Google sign-in blocked by CSP, popup/redirect loops (esp. installed Chrome app) | Auth / CSP | Fixed | [4] | 2026-10 (commits) |
| E-115 | FCM push setup `TypeError: Failed to fetch` + dev `module factory is not available` crash | FCM / service worker / CSP | Fixed | [1] | 2026-10 (commits) |
| E-116 | White screen on auth restore (`firebase@12.17.1` IndexedDB "closing/hidden" bug) | Firebase Auth SDK | Fixed | [1] | 2026-09 (commits) |
| E-117 | Firebase client config empty / layout runtime error (`process.env[name]` not inlined) | `src/lib/firebase.ts` | Fixed | [1] | 2026-09 (commits) |
| E-118 | Admin SDK credential failures hidden behind generic `401 Unauthorized` | Server auth (`requireAuth`) | Fixed | [1] | 2026-10 (commits) |
| E-119 | Production board 500 + index errors / undeployed Firestore composite indexes | Firestore queries / indexes | Fixed | [1] | 2026-10 (commits) |
| E-120 | Verify/reset/change-email links mishandled (`mode` string) + email mirror drift | Auth emails / profile mirror | Fixed | [1] | 2026-09 (commits) |
| E-121 | Security/RBAC audit gaps (unauth provision minting admin, stale tokens, scoping, headers) | Auth / RBAC / CSP / rules | Fixed | [3] | 2027-01-01 |
| E-122 | Analytics report validation & reload state bug | Analytics | Fixed | [1] | 2026-09 (commits) |
| E-123 | Mobile horizontal overflow (issue board, job cards) & signup panel sizing | Mobile responsive UI | Fixed | [3] | 2026-10–2027-01 |
| E-124 | Escalation / priority-band routing & maintenance/category head scope mismatches | State machine / routing | Fixed | [2] | 2026-10–2027-01 |

---

# 1. Active / Open / Partial Issues

## E-125 — `issue.id` missing on `applyTransition` return → `/issues/undefined` notification links & broken email/cron links

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** 2027-01-01
- **Severity:** High — links in notifications and emails can point to `/issues/undefined`, and transition API responses return an issue object without `id`.

### Symptoms
- Clicking a notification created by a status transition can navigate to `/issues/undefined`.
- Emails built via `issueUrl(issue.id)` (`src/lib/email/templates.ts:41` when no `trackingToken`) can contain `/issues/undefined`.
- Any client code using the `issue` returned directly by a transition POST gets `issue.id === undefined`.

### Root cause (verified 2027-01-01)
Firestore `snap.data()` **does not contain an `id` field** (`id` is on `snap.id`). Several places cast `snap.data() as Issue` / `doc.data() as Issue` without adding `id`:
- `src/lib/issueMachine.ts:647` → `const issue = snap.data() as Issue;` inside `applyTransition`, returned at **line 1091** as `{ ...issue, ...patches, status: finalStatus } as Issue` (**no `id`**).
- `src/lib/transition.ts:42,44-58,80` (`handleTransition` — used by all POST transition routes): passes that `issue` (without `id`) to `notifyRecipientsForIssue` at line 57, and returns `json({ issue: out })` at line 80 where `out = { ...issue }` also lacks `id`.
- `src/lib/notifications.ts:116`: `const link = `/issues/${issue.id}`;` → produces `/issues/undefined` for every transition notification.
- Other reads missing `id`:
  - `src/lib/autoClose.ts:24` — `const issue = doc.data() as Issue;`
  - `src/lib/staleCritical.ts:60` — `const issue = doc.data() as Issue;`
  - `src/lib/ai/slaExplain.ts:54` — `const issue = snap.data() as Issue;`
  - `src/lib/issueMachine.ts:1112` — `escalateForSafety` `const issue = snap.data() as Issue;` (its local `link` uses `issueId` so its own link is safe, but `applyTransition` inside it still returns `updated` without `id`).

### Fix log
#### Fix [1] — 2027-01-01
- Applied explicit `id` at every server-side read/return of `Issue` objects:
  - `src/lib/issueMachine.ts` (L647, L1091, L1112) — merged `id: snap.id` into the issue object before passing to notifiers/returns.
  - `src/lib/transition.ts` — `before`/`issue`/`out` objects now include `id: snap.id` / `id: issueId` so `notifyRecipientsForIssue` and API responses carry it.
  - `src/lib/autoClose.ts:24` — `const issue = { ...(doc.data() as Issue), id: doc.id };`
  - `src/lib/staleCritical.ts:60` — same pattern with `doc.id`.
  - `src/lib/ai/slaExplain.ts:54` — `const issue = { ...(snap.data() as Issue), id: snap.id };`
  - `src/lib/notifications.ts:116` — fallback link for notifications now safe.
  - Purchase-record `id` handled via the new `E-004` routes (`principal-approve`/`principal-reject`/PATCH `[reqId]`).
- Files changed: `src/lib/issueMachine.ts`, `src/lib/transition.ts`, `src/lib/autoClose.ts`, `src/lib/staleCritical.ts`, `src/lib/ai/slaExplain.ts`, `src/lib/notifications.ts`, `src/lib/email/index.ts`.
- Commit: local (unpushed) — follows the `E-004` batch commit.

---

## E-126 — Issue ID popup position drifts on scroll (`fixed` + `scrollY`), fragile outside-click selector

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** 2027-01-01

### Symptoms
- Admin/principal clicks the issue title on the full issue page (`/issues/[id]`) to see Firestore doc ID + copy icon.
- Popup position drifts / appears in wrong place when page is scrolled ("try to change the position property without affecting its actual position").
- Outside-click detection relies on a broad CSS class check.

### Root cause (verified in source 2027-01-01)
In `src/app/(app)/issues/[id]/page.tsx`:
- Lines **44-47** compute **document coordinates**: `top: rect.bottom + window.scrollY`, `left: rect.left + window.scrollX`.
- Line **175** renders popup with **`className="fixed z-50 pointer-events-none"`** (viewport-relative!). Mixing document coords into a `fixed` element adds `scrollY` twice when the user is already scrolled down.
- Line **60** outside-click check uses `!(target as Element).closest(".fixed.z-50")`:
  - Any *other* `.fixed.z-50` overlay on the page stops outside-click from closing it.
  - `target as Element` can throw if `target` is not an `Element` (e.g. non-Element node).
- Also `window` scroll listener only listens on window scroll (`{ passive: true }`) — inner scroll containers won't bubble `scroll` on `window` unless capture phase is used.

### Fix log
#### Fix [1] — 2027-01-01
- Rewrote popup in `src/app/(app)/issues/[id]/page.tsx` to use pure fixed viewport coordinates:
  - Position: `top: rect.bottom + 6`, `left: Math.max(8, Math.min(rect.left, window.innerWidth - 280))` — no `window.scrollY`/`scrollX`.
  - Size: `w-fit max-w-[calc(100vw-16px)]` (not hardcoded `w-64`).
  - Copy: icon-only (`h-[14px] w-[14px]`), no label; toast `"Issue ID copied to clipboard"` on success; closes on copy / outside click / touch / Escape / **any scroll**.
  - Outside-click: `popupRef.current?.contains(event.target as Node)` guarded with `event.target instanceof Node`.
  - Scroll close: capture-phase `window.addEventListener("scroll", ..., { passive: true, capture: true })` closes on inner scroll containers too.
  - Only mounts when `issue.id` is truthy.
- Files changed: `src/app/(app)/issues/[id]/page.tsx`.
- Commit: local (unpushed) — follows the `E-004` batch commit.

---

## E-127 — Principal permissions revoked (delete users, edit role/college/dept/category) except `isActive` toggle on non-admin

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** 2027-01-01

### Requirement (clarified by user — do not mix up roles)
- Revoke **Principal's** permission to **delete users** and to **update user info** (role, college, department, etc.).
- **Exception 1:** Principal **can enable/disable users** (`isActive`).
- **Exception 2:** Principal & Admin keep **full permissions for Teams and Categories** (do NOT restrict teams/category management).
- **Admin keeps ALL permissions** (full user CRUD). User explicitly corrected: *"i only asked to revoke principa's permission, admin account will have all permisssions"*.

### What was done
- **Server layer** (`src/lib/auth.ts`):
  - Added `assertPrincipalUserPatchAllowed(actorUid, body)` — only allows `{ uid, isActive }` patches on non-admin users; rejects any other fields (role, college, department, categoryId, name, email, phone).
  - `assertMayManageRole` already blocks non-admin from managing `admin`-role accounts.
- **API routes** (`src/app/api/admin/users/route.ts`):
  - `DELETE` → `requireAdmin` (principal gets 403).
  - `PATCH` → calls `assertPrincipalUserPatchAllowed` + `assertMayManageRole` on `body.role` and effective role (adminUserUpdateSchema confirmed to have zero `.default()`s).
- **Admin UI** (`src/app/(app)/admin/page.tsx` `UsersTab`):
  - Hides **Add-user** form for principal.
  - Disables **Role**, **College**, **Category**, **Department** selects for principal.
  - Keeps **Active/Disabled** toggle enabled for non-admin users only (sends `{ uid, isActive }`).
  - Admin sees all controls unchanged; full Teams & Categories management remain for both.

### Fix log
#### Fix [1] — 2027-01-01
- Implemented server enforcement in `src/lib/auth.ts` (`assertPrincipalUserPatchAllowed`, used by `/api/admin/users` PATCH) and `src/app/api/admin/users/route.ts` (DELETE → admin-only, PATCH → validated).
- Admin UI (`src/app/(app)/admin/page.tsx`) now conditionally disables/hides controls for principal while keeping `isActive` toggle for non-admin users.
- Files changed: `src/lib/auth.ts`, `src/app/api/admin/users/route.ts`, `src/app/(app)/admin/page.tsx`.
- Commit: local (unpushed) — follows the `E-004` batch commit.

---

## E-128 — Requirement / Purchase flow overhaul (tick→modal→qty/unit/total, Approval→Principal, no purchase approvals, optimistic tick, Principal approve/reject UI)

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** 2027-01-01

### Target flow (user requirements)
1. **Worker and purchase team can both tick requirements**, **unless** it needs higher approval (Principal).
2. Ticking a requirement opens a **popup to edit details** (qty, unit price / total price) and **Save** — replaces the old inline default cash/price input on purchase board.
3. If worker checks **Approval** OR total price **exceeds max purchase limit from Config** → requires **Principal approval** (approve or reject **with reason**). **No approval goes to purchase team** — purchase team sees the same requirement approval status as worker.
4. Remove unnecessary approvals routed to purchase team.
5. **Optimistic tick**: tick + animation/state show **instantly** on click; server call runs in background; **revert on failure**. (Large UI changes depending on a button should avoid blind optimistic updates.)

### Fix log
#### Fix [1] — 2027-01-01
- **Shared pure logic** (`src/lib/requirements.ts` — client-safe, no `server-only`, no Admin imports):
  - `RequirementError` with `statusCode`; `handleError` maps numeric `statusCode` 400–599 via `err(e.message, code)` without logging 4xx.
  - `roundMoney`, `requirementTotal(r)`, `isApprovedRequirement`, `isRejectedRequirement`, `isPendingPrincipalRequirement(r)` (`!r.resolved && !approved && !rejected && !!(needsPrincipalApproval || needsApproval || seniorApprovalRequired || approvalStatus === "pending")` — legacy `needsApproval` items count as Principal-pending), `isRequirementLocked(r)` (`isApprovedRequirement || isPendingPrincipalRequirement`).
  - `computeRequirementUpdate(current, input, limit, actor?, now)` returns `{ next, routedToPrincipal, newlyResolved }`:
    - Locked items throw `RequirementError` 400.
    - Toggle-only `resolved:false` allowed on unlocked; toggle-only `resolved:true` on `rejected` throws 400; toggle-only `resolved:true` routes to Principal if `requirementTotal(current) > limit`, else sets `resolved: true`.
    - Modal save (`item`/`qty`/`price`/`needsApproval` present) validates item ≥2 chars, qty ≥1, price ≥0; `requiresPrincipal = wantsApproval || total > limit`; if true sets `needsApproval: true`, `needsPrincipalApproval: true`, `approvalStatus: "pending"`, `resolved: false`, `seniorApprovalRequired: false`, `submittedBy`/`submittedAt`, deletes reject/approval keys; else sets `needsApproval: false`, `needsPrincipalApproval: false`, `seniorApprovalRequired: false`, `resolved: targetResolved` (default `true`), and **deletes** `approvalStatus`, reject/approval/submit keys (never `undefined` to Firestore).
  - Note: `MachineError` (`issueMachine.ts`) and `purchase.ts` are `server-only` — never import them client-side.
- **API design** (routes created/updated):
  - `updateRequirementSchema` (`item` trim min 2, `qty` min 1, `price` min 0, `needsApproval` bool, `resolved` bool — all `.optional()` with no defaults, `.refine` at least one field).
  - `[reqId]` PATCH: `ALLOWED_ROLES = ["maintenance","purchase","admin"]`, `limit = await loadPurchaseLimit(db)` **before** transaction; `data = { ...snap.data(), id: snap.id }` passed to `writePurchaseRecord` when `newlyResolved && (next.price ?? 0) > 0` (source `"purchase"`); updates `pendingPurchaseCount`, `pendingSeniorApprovalCount` (both `seniorPendingCount` = count of `isPendingPrincipalRequirement`, `pendingCount` = count `!r.resolved` now), `updatedAt`; notifies `["principal","admin"]` when `routedToPrincipal`; returns `{ ok: true, needsPrincipalApproval, requirement }`. DELETE blocks `isRequirementLocked` (routine or `rejected` removable), keeps assigned-staff check for maintenance.
  - POST `requirements`: `requirementSchema` adds optional `price`, `qty` `z.number().min(1).default(1)`; `needsPrincipal = body.needsApproval || (price !== undefined && qty*price > limit)`; builds `Requirement` object omitting undefined keys; notifies `["principal","admin"]` if flagged else `["purchase"]` for routine.
  - `principal-approve`: `approveRequirementSchema.partial().safeParse` on body (fallback `{}` on empty/invalid JSON); checks `isApprovedRequirement`/`resolved` → 400 "already approved", `isRejected` → 400 must resubmit, `!isPendingPrincipalRequirement` → 400 not submitted; `price = roundMoney(body.price ?? current.price ?? 0)`; sets `needsApproval: false`, `approvalStatus: "approved"`, `resolved: true`, `needsPrincipalApproval: false`, `seniorApprovalRequired: false`, `approvalBy`/`approvalAt`, deletes reject keys; calls `writePurchaseRecord(..., "principal")`; notifies staff+reporter+purchase.
  - `principal-reject`: `parseBody(req, seniorRejectRequirementSchema)`; sets `needsApproval: true`, `approvalStatus: "rejected"`, `resolved: false`, `rejectReason`, `rejectedBy`/`rejectedAt`, `needsPrincipalApproval: false`, `seniorApprovalRequired: false`, **keeps `price`**.
  - `issueMachine.ts` COMPLETED gate: uses `isPendingPrincipalRequirement` for `unresolved`, copy mentions awaiting **Principal** approval (not purchase team).
  - `/api/config/purchase-limit` GET: `READ_ROLES` removed — any authenticated user can read (workers + issue page viewers never 403); `WRITE_ROLES` unchanged `["admin","principal"]`.
  - `/api/issues` GET: removed `pendingSenior` branch; added `pendingPrincipal=true` (`principal`/`admin` else `200 { issues: [] }`, college-scoped `orderBy("createdAt","desc").limit(500)` filtered by `isPendingPrincipalRequirement`, excludes `CLOSED`, `.slice(0,100)`) and `approvalQueue=true` (same gate, filter `(status === "ESCALATED" && canApproveEscalation("principal", i.priority)) || requirements.some(isPendingPrincipalRequirement)`); purchase branch filter changed to `i.requirements.some((r) => !r.resolved)` `.slice(0,100)`.
  - Retired & **already deleted** via PowerShell: `requirements/[reqId]/{approve,reject,senior-approve,senior-reject}` folders and `src/components/purchases/SeniorPurchaseApprovalCard.tsx`. Removed `resolveRequirementSchema`, `editRequirementSchema`, `rejectRequirementSchema` from `schemas.ts`; kept `approveRequirementSchema`, `seniorRejectRequirementSchema`.
- **Client UI architecture**:
  - `RequirementDetailModal.tsx` rewrite: props `{ open, onClose, onSave(values: { item: string; qty: number; price: number; needsApproval: boolean; resolved: boolean; total: number }): void | Promise<void>, requirement, canEdit?, purchaseLimit? }`; drop `issueId`, `onSaved`, `userRole`, `isPurchaseTeam`, `isSaving`, and internal `api()` call. Lazy `useState` string states (`qtyText`, `unitPriceText` init `requirement.price ? String(requirement.price) : ""`, `totalText` init `roundMoney(price*qty)`); unit change updates total; total change updates unit `roundMoney(t/qty)`; qty change recomputes total. Show qty, unit price, total, Approval checkbox (initial `true` for pending Principal or `rejected` items, else `!!requirement.needsApproval`), limit warning when `total > purchaseLimit`, status + rejectReason. On Save validate, call `await onSave({ item, qty, price, needsApproval, resolved: true, total })` and `onClose()`. Mount via `{editingReq && <RequirementDetailModal key={editingReq.id} open ... />}`.
  - New `src/components/issues/RequirementStatusBadge.tsx` shared by job card, `RequirementsPanel`, `QueueTab`: `approved` → `Approved · ₹{total}` (`bg-success-soft text-success`), `rejected` → `Rejected` (`bg-danger-soft text-danger`, title `rejectReason`), `isPendingPrincipalRequirement` → `Awaiting Principal approval` (`bg-warning-soft text-warning`), `resolved` → `Resolved` (`bg-success-soft text-success`), else `Open` (paper/slate). Identical badges for worker and purchase.
  - New `src/hooks/useOptimisticRequirements.ts`: self-invalidating overrides `Record<key, { base: string; req: Requirement }>` keyed `` `${issue.id}:${r.id}` `` with `base = String(issue.updatedAt ?? "")`; `getReq(issue, r)` applies override only while `o.base === String(issue.updatedAt ?? "")` (no `useEffect`, no flash back while refreshing). `patchReq(issue, r, patch)` computes optimistic `next` via `computeRequirementUpdate(r, patch, limit, ...)` (fallback simple merge if needed) → set override immediately → `api(PATCH)` in background → on success call `onSynced()` (non-blocking reload); on `QueuedOfflineError` keep optimistic + info toast (`useToast().show`); on other error clear override + `showError(e)` + `onSynced()`.
  - `usePurchaseLimit.ts` hook: cached `api<{ purchaseApprovalLimit: number }>("/api/config/purchase-limit")` with safe default `DEFAULT_CONFIG.purchaseApprovalLimit` (5000) fallback.
  - `MaintenanceJobCard.tsx`: remove `<span onClick>` wrapper around `RequirementCheck` (double-toggle bug — `RequirementCheck` `<label>`/`<input>` already fires `onToggle` once). Single `editingReq` state (replace `selectedReq`/`modalOpen`). Locked (`isRequirementLocked(r)`) or `readOnly` or `issue.status === "CLOSED"` → disabled static `RequirementCheck`. Untick resolved routine → immediate `patchReq(issue, r, { resolved: false })`; tick unresolved routine or `rejected` → open modal **only** (no immediate PATCH); `Resubmit` button on rejected items opens modal. `RequirementStatusBadge` on every item; `X` remove shown only for `canRemove && !isRequirementLocked(r)`; update copy to Principal approval (`unresolvedApproval` count uses `isPendingPrincipalRequirement`, warning text "awaiting Principal approval", add-form + AI draft checkbox label "Needs Principal approval"). Keep `showError` in all `useCallback` deps (fixes its eslint warning).
  - `RequirementsPanel` (`IssueActions.tsx` L719–903): `canEdit` includes `"purchase"` (`["maintenance","purchase","admin"]`); replace `localReqs` with optimistic hook (`getReq` over `issue.requirements`); same tick/modal/`RequirementStatusBadge`/Resubmit rules; `canRemove` gated by `!isRequirementLocked(r)`; add inline Principal approve/reject for `["principal","admin"].includes(claims.role)` via shared `RequirementApprovalControls` on `isPendingPrincipalRequirement` items.
  - New `src/components/purchases/RequirementApprovalControls.tsx`: unit price input (`priceText` init `r.price ? String(r.price) : ""`) + Approve (`POST .../principal-approve` `{ price: Number(priceText) || 0 }` JSON body — busy state, non-optimistic, `onDone()`) + Reject toggle form (reason ≥3 chars → `POST .../principal-reject` `{ reason }`).
  - New `src/components/purchases/PrincipalPurchaseApprovalCard.tsx` (replaces deleted `SeniorPurchaseApprovalCard`): card header (issue link, badges, tags like old card) + `requirements.filter(isPendingPrincipalRequirement)` rows with item, qty, total (`inr`), unit price, submittedBy/submittedAt + `RequirementApprovalControls`.
  - `purchase/page.tsx`: delete `prices`, `rejecting`, `reason`, `busy`, `approve`, `submitReject`, reject `Modal`, page-level `selectedReq`/`modalOpen`/`RequirementDetailModal`, unused icons (`CheckCircle2`, `XCircle`, `Clock`, `Modal`) and `<span onClick>` wrapper. Banner copy → `"Items with Approval ticked or total above ₹{limit} go to the Principal for approval."`; queue subtitle/empty text updated ("Approvals are handled by the Principal…"). `QueueTab` receives `purchaseLimit` (via `usePurchaseLimit` or `limit` prop from page) + uses optimistic hook + `editingReq` modal + `RequirementStatusBadge` on all requirements; tick logic same as job card (untick routine → immediate `patchReq({resolved:false})`, tick routine or rejected → open modal).
  - `approvals/page.tsx`: `useIssues({ pendingPrincipal: true })` replaces `pendingSenior`; compute `effectiveRole = claims.portal ?? claims.role`; render purchase section **only for `effectiveRole === "principal"`** (`pendingPrincipal` returns `[]` for non-principals so no 403 for HOD/validator); header subtitle for principal `"Approve critical (P1) escalations and purchase requirements, and track approved work."`; HOD subtitle remove "and over-limit purchases"; section title `"Purchase requirements"` and empty text about Principal-flagged/limit-exceeding requirements; render `PrincipalPurchaseApprovalCard`.
- **Role home-board feeds** — implemented in `roleFeeds.ts` / `useIssues.ts` / `/api/issues` / `AppShell.tsx`:
  - `roleFeeds.ts`: exports `IssuesQueryParams` (`status`, `mine`, `pendingPrincipal`, `approvalQueue`). `category_head`: `title: "To assign & verify"`, `params: {}` (omit `status` — root cause of missing verifications was `status=PENDING_ASSIGN` filtered server-side), `pick` filters `PENDING_ASSIGN`, `COMPLETED`, `INSPECTED` sorted to-verify first then to-assign (newest first within each), `ctaLabel: "Open dispatch"`, `ctaHref: "/dispatch"`, `maxItems: 6`. `validator`: `title: "To validate & approve"`, `params: {}`, `maxItems: 6`, `pick` filters `ESCALATED` with `canApproveEscalation("validator", i.priority)` + `NEW` + `APPROVED` in that order. `principal`: `params: { approvalQueue: true }`, `maxItems: 6`, `title: "Awaiting your approval"` + subtitle about P1 + purchase requirements. `hod`: keeps `status: "ESCALATED"` + `canApproveEscalation("hod", ...)`, `maxItems: 6`. `purchase`: `title: "Purchase requirements"`, copy without approvals. `reporter`, `maintenance`, `maintenance_head`, `admin` unchanged.
  - `useIssues.ts`: exports `IssuesQueryParams` re-export from `roleFeeds`, drops `pendingSenior`, adds `pendingPrincipal`/`approvalQueue`, returns `"/api/issues"` (no trailing `?`) when query string is empty so it matches `AppShell` prefetch cache key. `AppShell` `principal` `ROLE_FEEDS` is `["/api/issues?approvalQueue=true", "/api/issues?status=ESCALATED"]`. Verified composite index `college+department+createdAt desc` and `college+createdAt desc` exist in `firestore.indexes.json`.
- Files changed (new): `src/lib/requirements.ts`, `src/lib/roleFeeds.ts`, `src/hooks/useOptimisticRequirements.ts`, `src/hooks/usePurchaseLimit.ts`, `src/components/issues/RequirementStatusBadge.tsx`, `src/components/issues/RequirementDetailModal.tsx` (rewrite), `src/components/purchases/RequirementApprovalControls.tsx`, `src/components/purchases/PrincipalPurchaseApprovalCard.tsx`.
- Files changed (updated): `src/lib/schemas.ts`, `src/lib/purchase.ts`, `src/lib/types.ts` (comments), `src/app/api/config/purchase-limit/route.ts`, `src/lib/issueMachine.ts`, `src/app/api/issues/route.ts`, `src/app/api/issues/[id]/requirements/[reqId]/route.ts`, `src/app/api/issues/[id]/requirements/route.ts`, `src/app/api/issues/[id]/requirements/[reqId]/principal-approve/route.ts`, `src/app/api/issues/[id]/requirements/[reqId]/principal-reject/route.ts`, `src/components/issues/MaintenanceJobCard.tsx`, `src/components/issues/IssueActions.tsx` (RequirementsPanel), `src/app/(app)/purchase/page.tsx`, `src/app/(app)/approvals/page.tsx`, `src/components/AppShell.tsx`, `src/lib/clientApi.ts` (onWrite timing).
- Deleted: `requirements/[reqId]/{approve,reject,senior-approve,senior-reject}` folders, `src/components/purchases/SeniorPurchaseApprovalCard.tsx`.
- Commit: local (unpushed).

---

## E-005 — Onboarding ("Complete your profile") order vs Email Verification

- **Status:** Partial
- **Repeats:** [1]
- **Last seen:** 2027-01-01

### Target behavior
1. Manual signup → user **must see the email verification window/screen FIRST**.
2. Only **after** email is verified → show **"Complete your profile"** popup.
3. Popup must **stay open until user completes inputs** (not close abruptly on re-render / token refresh).
4. Second-phase popup should also ask for **profile photo/details** (ties into `E-006`).

### Current state & pitfalls
- Only partial edit landed in `src/components/auth/ProfileOnboarding.tsx` (`emailVerified` gate) and `src/app/page.tsx` — **verify what landed** before editing further.
- Firebase `user.emailVerified` on the client `User` object is cached until `await user.reload()` is called. After returning from `/verify-email` (or clicking "I've verified" / polling), call:
  - `await user.reload()` → then `refreshClaims(true)` (in `AuthProvider`) → then re-check `user.emailVerified` (`getIdTokenResult(true)` so `decoded.email_verified` claim is also fresh, because `src/lib/auth.ts:69` rejects API calls when `requiresEmailVerification && !decoded.email_verified`!).
- Do **not** auto-close `<ProfileOnboarding>` on auth state or claims changes once open — track "completed/saved" explicitly (check `dismissed` state and `profilePromptDismissed` claim). Remember signup-only profile popup is for reporters per `f042954` ("Onboarding: reporter-only popup; staff get dismissible admin-data banner") — respect that unless user asks otherwise.
- Files to inspect: `src/components/auth/ProfileOnboarding.tsx`, `src/app/page.tsx`, `src/app/(auth)/verify-email/page.tsx`, `src/components/auth/AuthProvider.tsx`, `src/components/auth/provisionReporter.ts`.

### Fix log
#### Fix [1] — Partial (in `c95a705` era)
- `emailVerified` gate partially added; order/persistence after `user.reload()` + token refresh still unverified/incomplete.

---

## E-006 — Profile photo upload (pen icon) + Google `photoURL` fetch not finished

- **Status:** Open
- **Repeats:** [1]
- **Last seen:** 2027-01-01

### Requirement
1. **Pen icon at corner of profile picture** in profile edit so user can set a custom image.
2. If no custom image set → keep **name-letter avatar** as default.
3. On **Google sign-in/login**: fetch & save Google profile photo (`user.photoURL`).
4. On **manual sign-up**: ask for photo/details in second-phase **"Complete your profile"** popup **after email verification** (see `E-005`).
5. Custom photo should render consistently in `ProfileMenu` and profile pages (fallback to letter).

### Implementation pointers
- **Upload:** reuse existing image upload pipeline (`/api/uploads` + `src/lib/imageGate.ts` validation / compression pattern used by issue photos — check `src/lib/clientApi.ts`/`IssuePhotos` upload helper). Note CSP `img-src` in `next.config.ts` allows `'self' data: blob: https://lh3.googleusercontent.com ...` — Google `lh3.googleusercontent.com` is already allowed; uploaded images served from `/api/images/...` (`'self'`) are fine, but external Firebase Storage URLs (`firebasestorage.googleapis.com`) would **need adding to `img-src`** if used directly.
- **Persist:** save `photoURL` in Firestore `users/{uid}` (via `/api/profile` PATCH or dedicated handler — allowlist `photoURL` there) AND in Firebase Auth via `updateProfile(user, { photoURL })` so `user.photoURL` and Firestore agree. Add `photoURL` to user types (`src/lib/types.ts`) & profile payload as needed.
- **Google login fetch:** in `src/components/auth/provisionReporter.ts` / `src/app/api/auth/provision/route.ts`, pass `user.photoURL` from Google credential and store on `users/{uid}` (and custom claims if convenient — avoid huge URLs in custom claims; Firestore doc + client context is better).
- **Pen icon UI:** small circular `badge`/button positioned absolute at bottom-right of avatar circle (`relative` wrapper), `Camera` or `Pencil` lucide icon with `h-[14px] w-[14px]` explicit px (see `E-105`), hidden file input `accept="image/*"`, upload progress/disabled state.
- **Render helper:** one shared `<UserAvatar user/name photoURL size />` (or inline helper) so `ProfileMenu.tsx`, `profile/page.tsx`, `settings/page.tsx`, and onboarding all render photo-first with letter fallback.

### Fix log
#### Fix [1] — Pending (not implemented yet)
- Only Google auth/profile basics exist today; `photoURL` persistence on login & profile edit UI still to build.

---

## E-129 — ESLint warnings in `src` cleaned — 0 errors, only 2 pre-existing `onam.tsx` warnings remain

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** 2027-01-01

### What was cleaned
All 14 non-baseline warnings in `src` resolved; `npx eslint src` now shows only the 2 pre-existing `onam.tsx` warnings (`Sparkles` unused import, `<img>` vs `next/image` suggestion).

### Fix log
#### Fix [1] — 2027-01-01
- **`src/app/(app)/purchase/page.tsx`**: Removed unused state (`prices`, `rejecting`, `reason`, `busy`, `approve`, `submitReject`, `selectedReq`, `modalOpen`) and icons; rewrote QueueTab to use `useOptimisticRequirements` hook + `editingReq` modal + `RequirementStatusBadge`; fixed `set-state-in-effect` by moving fetch into `useEffect` with `alive` guard.
- **`src/app/api/issues/[id]/requirements/[reqId]/principal-approve/route.ts`**: Removed unused `parseBody` import.
- **`src/components/home/DotGrid.tsx` (L245, L418)**: Added missing deps `hoverScale`, `hoveredDotIndex` and `dotSize`, `hoverScale` to `useEffect` arrays (desktop hover behavior + `hoverScale={1.5}` kept intact).
- **`src/components/issues/CommentsSection.tsx` (L64, L160)**: Wired `setLikeBusy(c.id)` before API call, `setLikeBusy(null)` in `finally`; added `likeBusy`, `showError` to `useCallback` deps.
- **`src/components/issues/IssueActions.tsx` (L793)**: Removed unnecessary `localReqs` dep from `useCallback` (panel now uses optimistic hook instead of local state).
- **`src/components/issues/MaintenanceJobCard.tsx` (L195)**: Kept `showError` in `useCallback` deps for all callbacks (fixes its eslint warning).
- **`src/components/issues/RequirementDetailModal.tsx` (L27–28)**: Removed unused props `userRole`, `isPurchaseTeam` (modal now receives only `requirement`, `canEdit`, `purchaseLimit`, `onSave`, `onClose`).
- Files changed: all above + `src/hooks/useOptimisticRequirements.ts`, `src/hooks/usePurchaseLimit.ts`, `src/components/issues/RequirementStatusBadge.tsx`, `src/components/purchases/RequirementApprovalControls.tsx`, `src/components/purchases/PrincipalPurchaseApprovalCard.tsx`, `src/lib/requirements.ts`, `src/lib/roleFeeds.ts`, `src/lib/clientApi.ts` (onWrite immediate emit).
- Commit: local (unpushed) — follows the `E-004` batch commit.

---

# 2. Fixed / Resolved Errors (with Repeat Counters & Full Fix History)

> How to read these: `Repeats: [N]` = total times this problem occurred / came back. Each `Fix [k]` block is the fix applied for occurrence `[k]`. If it happens again, bump `Repeats` to `[N+1]` and add `Fix [N+1]` underneath.

## E-101 — Category head / Category dropdowns empty (only defaults) or stuck on "Loading…"

- **Status:** Fixed (verified by user: *"it has came back thanks"*)
- **Repeats:** [4]
- **Last seen:** 2027-01-01

### Symptoms
- Flow: reporter files **P1** issue → **Principal approves** → lands on **Maintenance Head** → Maintenance Head opens **"Forward to category head"** panel (`IssueActions.tsx` `ForwardPanel`, `to="PENDING_ASSIGN"`) or `DispatchCard`.
- Dropdowns show only `"Category default head"` and `"Choose category…"`, OR later show `"Loading category heads…"` / `"Loading categories…"` disabled forever.

### Root causes (two separate real causes + one incomplete diagnosis)
1. **Effect deadlock (`CategoryHeadPicker.tsx`)**: `useCategoryHeadPicker` had `loadingRef` guard + `loaded` in deps + cleanup setting `cancelled = true`. Under React StrictMode double-effect (dev): run 1 starts fetch → cleanup sets `cancelled = true` → run 2 returns early because `loadingRef.current === true` → run 1 fetch resolves, sees `cancelled === true` and **discards result** → `.finally` clears `loadingRef` but nothing re-triggers effect → **`loaded` stays `false` forever**.
2. **Stale / cached empty results & fragile fetch:** `api()` GETs go through IndexedDB cache (`cachedGet`); failed fetches were previously swallowed (`.catch(() => undefined)` left `loaded=false`; later `.catch` set error, but the deadlock meant `.catch` never ran because no fetch rejected). Also `category-heads` had a **college filter** on line 65 (not the cause of THIS empty dropdown for Engineering-scoped users — data check proved all 5 heads + maintenance head are in `Engineering` — but filter was removed as requested).

### Fix log
#### Fix [1] — Commit `033495c` (incomplete — symptom still present)
- Claimed to remove college filter from `/api/category-heads`, but edit only added a comment — line 65 `.filter((h) => !user.college || !h.college || h.college === user.college)` **remained**. (Also bundled `CommentsSection` icon size fix — see `E-104`.)
- *Why it didn't hold:* dropdown emptiness was primarily state/lifecycle related, not college scope.

#### Fix [2] — Commit `2a7351d` (turned silent empty dropdowns into visible stuck-loading)
- `CategoryHeadPickerFields` waited for `loaded`, showing `"Loading category heads…"` / `"Loading categories…"` placeholders while `!loaded`.
- *Why it didn't hold:* because of the `loadingRef`+`cancelled` deadlock, `loaded` never became `true`, so UI now showed "Loading…" permanently instead of empty options.

#### Fix [3] — Commit `e52eb44` (error handling added, still deadlocked before error path)
- Added `error` state to hook, `.catch` setting `error` + `setLoaded(true)`, and error box UI with "Failed to load".
- *Why it didn't hold:* the Promise.all wasn't rejecting — run 1's promise resolved with `cancelled === true` and hit `if (cancelled) return;`. So `.catch` never fired and it stayed on "Loading…".

#### Fix [4] — Commit `94d79f3` (REAL ROOT CAUSE FIXED — verified working by user)
- `useCategoryHeadPicker`:
  - Removed `loadingRef` guard and `loaded` from effect deps.
  - Each effect invocation uses its own local `cancelled` flag; StrictMode run 2 starts its own fetch (network deduped by `inFlight` map in `jsonCache.ts`).
  - Calls `api(..., {}, { force: true })` for both `/api/categories` and `/api/category-heads` to bypass stale IndexedDB cache.
  - Exposed `reload()` and added a **"Retry loading"** button in the error box.
- `/api/category-heads` (`src/app/api/category-heads/route.ts`): **actually removed** line 65 college filter (all active category heads selectable cross-college).
- Verified: `tsc` clean, eslint clean on touched files, user confirmed options returned.

---

## E-102 — Firestore console errors: `Listen stream transport errored` & `Could not reach Cloud Firestore backend`

- **Status:** Fixed
- **Repeats:** [2]
- **Last seen:** 2027-01-01

### Symptoms (exact console text)
```
@firebase/firestore: Firestore (12.19.0): WebChannelConnection RPC 'Listen' stream 0x... transport errored. Name: undefined Message: undefined
@firebase/firestore: "Firestore (12.19.0): Could not reach Cloud Firestore backend. Connection failed 1 times. Most recent error: FirebaseError: [code=unavailable]: The operation could not be completed
This typically indicates that your device does not have a healthy Internet connection at the moment. The client will operate in offline mode until it is able to successfully connect to the backend."
```
- Repeats roughly every ~2 minutes in `npm run dev` browser logs, even while `/admin` and `/issues/[id]` return `200 OK`.

### Root cause (verified with live CLI + SDK tests)
- **NOT Firebase project, billing, database, or `.env.local` config.** Verified:
  - `firebase firestore:databases:list --project campus-maintenance-2820d` → `(default)` `STANDARD` `FIRESTORE_NATIVE` exists.
  - Admin SDK query read all **5 categories** and **5 active category heads** in ~1.8s.
  - Client SDK `onSnapshot` test from Node on the same PC reached Firestore immediately (got expected `permission-denied` when unauthenticated — proving network path works).
  - Authenticated HTTP calls with a real Maintenance Head ID token to `http://localhost:3000/api/categories` (200 in 1.28s) and `/api/category-heads` (200 in 0.74s, 5 heads) worked.
- Real cause: **browser-side interference with Firestore's long-lived streaming `/Listen/channel` requests** — specifically **Session Isolator extension** (wraps `fetch`/XHR streams for per-tab sessions; breaks WebChannel `ReadableStream` transport → `transport errored` with `Name: undefined`) and/or **ad-blocker filter rules** on `firestore.googleapis.com/.../Listen/channel`.
- Only **one** place in the entire app used client Firestore: `useNotifications.ts` (`onSnapshot` on `notifications/{uid}/items`), via `getClientDb()` (`src/lib/firebase.ts`). Because transport errors are retried internally by the SDK forever, `onSnapshot`'s error callback (which had the REST fallback) was never called.

### Fix log
#### Fix [1] — Misdiagnosis (no code fix — wrong direction)
- Assumed missing Firebase project/database/billing/env config and told user to create database / enable billing.
- *Why it was wrong:* user had been using the same database for months, and server pages worked via Admin SDK.

#### Fix [2] — Commit `94d79f3` (proper diagnosis + permanent fix)
- Rewrote `src/hooks/useNotifications.ts` to drop Firestore `onSnapshot` completely and **poll `/api/notifications` every 15s** (only when tab visible), plus refresh on `visibilitychange` and `window` `focus`, using `api(..., {}, { force: true })`.
- Kept `seenIds` ref logic so beep (`playBeep` if `soundEnabled()`) and `onNew` callbacks still fire only for genuinely-new items while visible.
- Kept optimistic `markRead` / `markAllRead` via `POST /api/notifications`.
- Result: **zero client Firestore `Listen` streams opened** → no more WebChannel `Listen` console errors, and `/api/notifications` is same-origin so Session Isolator/ad-blockers don't block it and server `requireAuth` (active account + verified email) is enforced. `getClientDb()` remains exported in `firebase.ts` but is now unused.

---

## E-103 — `api()` reads & mutations hang forever behind IndexedDB (Session Isolator / multi-tab lock)

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** 2027-01-01

### Symptoms
- Dropdowns stuck loading forever; potentially buttons/mutations hanging before network request is sent when multiple role tabs are open with Session Isolator.

### Root cause
- `api()` GETs call `cachedGet` → `await cacheGet(path)` (IndexedDB `servox-offline`) **before** `fetch`.
- `api()` non-GETs `await enqueueWrite(...)` (also IndexedDB) **before** `fetch`.
- In `src/lib/offlineStore.ts`, `openDb()` had **no `onblocked` handler, no timeout, and cached a failed/hung `dbPromise` forever**, and `reqAsPromise` had **no timeout**.
- Session Isolator extensions virtualize/lock IndexedDB across isolated tabs on the same origin (`localhost:3000`), so `indexedDB.open` can fire `blocked` or never settle → `api()` hangs forever and never even sends the HTTP request.

### Fix log
#### Fix [1] — Commit `94d79f3`
- `src/lib/offlineStore.ts`:
  - `openDb()`: 2s timeout (`DB_OPEN_TIMEOUT_MS`), `req.onblocked` rejection, `try/catch` around `indexedDB.open`, clears cached `dbPromise` on rejection so later calls can retry, sets `database.onversionchange` → `database.close()` (and clears `dbPromise`) so tabs never block each other's upgrades, `database.onclose` cleanup.
  - `reqAsPromise()`: 2.5s timeout (`DB_REQ_TIMEOUT_MS`) with timer cleanup on success/error. All existing callers already `try/catch` → gracefully fall back to memory cache / best-effort queue.
- `src/lib/clientApi.ts`: non-GET `enqueueWrite` wrapped in `Promise.race` with **1s max wait**. Tracks `queueTimedOut`: if `enqueueWrite` resolves *after* the 1s timeout, it immediately `dropWrite(item.id)` so the late-saved queue entry can never replay later as a duplicate mutation.
- Note: this protects app `api()` calls. Firebase Auth itself also uses IndexedDB (`firebaseLocalStorageDb`) — if a Session Isolator tab ever gets stuck on "Checking session…", reload the tab; for cleanest multi-role testing prefer separate Chrome profiles or incognito windows.

---

## E-104 — Comments section icons wrong size/alignment on desktop (mobile perfect)

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** 2027-01-01

### Symptoms
- On desktop, icons beside comment section (Add a comment icon, heart like icon, modal close X) rendered tiny/misaligned; mobile looked perfect.

### Root cause
Desktop `@theme` in `globals.css` sets `--spacing-5: 5px` and `--spacing-3.5: 3.5px` (mobile `<768px` overrides back to rem). So `h-5 w-5` = **5px** on desktop and `h-3.5 w-3.5` = **3.5px** on desktop (see `E-105`).

### Fix log
#### Fix [1] — Committed in `033495c` (`src/components/issues/CommentsSection.tsx`)
- `MessageSquareText`: `h-5 w-5` → `h-[20px] w-[20px]` (kept `mr-1.5 inline align-[-3px]`).
- `Heart` (like button): `h-3.5 w-3.5` → `h-[14px] w-[14px]`.
- `X` (modal close): `h-3.5 w-3.5` → `h-[14px] w-[14px]`.
- Mobile unchanged (matches mobile rem sizes). Verified `tsc` & eslint clean.

---

## E-105 — Desktop Tailwind spacing tokens shrink sizes (`h-5`→5px, `-mt-10`→-10px) & `.btn` border override

- **Status:** Mitigated (project convention — apply everywhere)
- **Repeats:** [3]
- **Last seen:** 2027-01-01 (still recurring if plain numeric spacing classes are used)

### Symptoms
- Any Tailwind spacing utility (`h-5`, `w-3.5`, `p-3`, `mt-6`, `-mt-10`, `px-4`…) renders **N pixels** instead of **N×4 px** on desktop `>=768px`, and **N×4 px** on mobile `<768px` — causing tiny icons, cramped paddings, broken alignment only on desktop.
- Also: button borders specified via Tailwind `border border-silver` never render on `.btn` elements.

### Root cause
1. `globals.css` `@theme` overrides `--spacing-*` tokens to `Npx` for desktop `>=768px` and restores rem under `<768px`.
2. Un-layered `.btn { border: 1px solid transparent }` rule in `globals.css` **beats** Tailwind's layered utilities (`border-silver`).

### Fix log
#### Fix [1] — Documented in `docs/limitations-log.md` (#3, #7)
- Back button border: replaced bare `btn` + `border border-silver` with `btn btn-secondary` (sets silver border in same un-layered stylesheet).
- Action buttons `-mt-10` (compiled to `-10px`): replaced with `-mt-[40px]`, verified in compiled CSS. Later `new/page.tsx` replaced `-mt-[40px]` with normal `mt-6` (#11).

#### Fix [2] — Batches `0c6e6b6`, `a96ca6d`, `c95a705`
- Replaced numeric spacing utilities with explicit bracket px (`px-[12px]`, `py-[10px]`, `h-[18px]` etc.) or explicit `px` in `globals.css` for search icon (18px), modal/password/email paddings, UsersTab card padding, badges, etc.

#### Fix [3] — Commit `033495c` / rule reaffirmed
- Comments icons fixed via bracket px (see `E-104`).
- **Standing rule:** never edit global `@theme` / mobile spacing blocks. For any icon, padding, margin, gap, or size that must be a specific pixel value on all devices, use bracket px (`h-[14px] w-[14px]`, `px-[12px]`). Never use `p-1.5` / `mt-2` expecting 6px/8px on desktop — on desktop `p-1.5` = 1.5px! (Audit existing `p-1.5`, `gap-1.5` on icon buttons if spacing looks off.)

---

## E-106 — `LastUsedBadge` hydration mismatch

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** commit `c95a705`

### Root cause & fix
- Reading `localStorage` during initial render caused server HTML ≠ client first render (hydration mismatch error in Next.js).
- Fixed with `useSyncExternalStore(subscribe, getSnapshot, () => null)` (server snapshot returns `null`, client snapshot reads storage). 0 hydration errors, 0 eslint errors.

---

## E-107 — ESLint `react-hooks/set-state-in-effect` error on modal form reset

- **Status:** Mitigated (rule active; one reset-pattern cleanup still in `E-004`)
- **Repeats:** [1]
- **Last seen:** 2027-01-01

### Symptoms / rule
- ESLint rule `react-hooks/set-state-in-effect` (active in this repo's eslint config) flags synchronous `setState` calls inside a `useEffect` body as errors (or forces ugly `eslint-disable` comments).

### Fix log
#### Fix [1] — Standard pattern adopted
- Do **not** reset form fields with `useEffect(() => { setX(...); }, [item])`.
- Instead render the modal conditionally with a changing key so it remounts per item:
  ```tsx
  {selectedReq && modalOpen && (
    <RequirementDetailModal key={selectedReq.id} open ... />
  )}
  ```
  and initialize form fields once with lazy initializers: `useState(() => initialValue)`.
- Use `pushModal`/`removeModal`/`isTopModal` with a per-instance `useState(() => Symbol(...))` token (like `src/components/ui/Modal.tsx`) when a modal handles Escape/focus stacking.
- Note: `RequirementDetailModal.tsx` still had an effect-based reset / disable comments from the partial batch — clean it with this `key` pattern when doing `E-004`. (`CategoryHeadPicker` effect loop pitfalls are covered separately in `E-101`.)

---

## E-108 — Admin disabled buttons glowing instead of plain red; user delete UI exposed to principal

- **Status:** Fixed (delete server guard still pending under `E-003`)
- **Repeats:** [1]
- **Last seen:** `c95a705` era

### Fix log
#### Fix [1]
- Admin disabled buttons: use `btn-danger` + inline style `{ background: "var(--color-danger)", color: "#fff", boxShadow: "none", transform: "none" }` → plain solid red, no glow, no hover lift.
- User Delete buttons in `admin/page.tsx` gated to `claims?.role === "admin"`, confirm modal removed (calls DELETE API directly then `load()`). Principal full restrictions continue in `E-003`.

---

## E-109 — Issue History mobile overflow/scroll, column widths, popup button colors & widths

- **Status:** Fixed
- **Repeats:** [3]
- **Last seen:** commits `87a61a9` through `c95a705`

### Fix log
#### Fix [1] — Initial mobile compaction
- Made Issue History fit mobile without horizontal `scroll-x`: `max-md:min-w-0`, Dept header shortened to `Dept` on mobile.

#### Fix [2] — Commit `87a61a9` + width iterations
- Column widths adjusted across mobile/desktop iterations; popup button styling aligned with requested primary/red distinction.

#### Fix [3] — Final state in `c95a705`
- Mobile columns: Issue (`max-md:w-[75%]`), Dept (`max-md:w-[12.5%]`), Category (`max-md:w-[12.5%]`); extra cells `max-md:hidden` so table has no `scroll-x`.
- Desktop widths: `35 / 15 / 15 / 10 / 8 / 8 / 8 / 9 %`.
- Row click opens detail popup (`onClick` on `<tr>` on all viewports; `max-md:hidden` only hides cells, not popup).
- Popup buttons: primary/orange for "Visible on board" / "Active" at `w-[75%] mx-auto`; red (`btn-danger`) for hidden/revoked states; icons kept.
- Hover: rows `hover:bg-silver/10`; card `hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] hover:rounded-xl`.

---

## E-110 — Admin Teams/Categories/Users tables: hidden Edit buttons, white focus bg, placeholder/padding

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** commits `0c6e6b6` / `a96ca6d` / `c95a705`

### Fix log
#### Fix [1]
- Admin Teams & Categories rows: `hover:bg-silver/10`, removed `focus:bg-paper` white flash, added visible desktop `Edit` buttons opening popups (modals). Full permissions kept for both admin & principal on teams/categories.
- UsersTab: card padding fixed (bracket px), search placeholder set to `"Search users"`.
- Admin modals & password/email inputs got explicit px padding (`E-105`).

---

## E-111 — Validator couldn't edit priority & category (locked to AI suggestion)

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** `c95a705` era

### Fix log
#### Fix [1]
- Added `useValidatorTriage` hook posting validator-chosen `priority` and `categoryId` to `/validate` transition endpoint.
- Server verifies `categoryId` exists/valid before applying and logs changes in timeline: `priorityChange` / `categoryChange` chips + notes.

---

## E-112 — AI triage failing / retired model / hangs / weak fallback

- **Status:** Fixed
- **Repeats:** [2]
- **Last seen:** commits `a96ca6d` and `c95a705`

### Fix log
#### Fix [1] — Batch `a96ca6d` / `0c6e6b6`
- Initial triage & hazard-escalation adjustments (`safetyHazards.ts` kept authoritative/untouched for safety flags).

#### Fix [2] — Batch `c95a705`
- `normalizeModelRef` to normalize Gemini model names + retired-model filter so deprecated model IDs aren't called.
- 12s `AbortController` timeout so triage can't hang forever.
- Fallback retry without `thinkingConfig` when model/API rejects thinking params.
- Richer context prompt with `categoryDetails` (category names/descriptions) for better category selection.
- `fallbackTriage` keyword scoring so when AI fails or keys are missing, a deterministic sensible category/priority is still produced (project rule: every AI feature must work with zero API keys).

---

## E-113 — Comment like not optimistic (slow feedback)

- **Status:** Partial (like is optimistic; requirement tick is not — see `E-004`)
- **Repeats:** [1]
- **Last seen:** `c95a705`

### Fix log
#### Fix [1]
- Comment like in `CommentsSection.tsx` updated optimistically (instant liked state + count, revert on failure). Left minor warnings (`setLikeBusy` unused, `likeBusy`/`showError` deps — tracked in `E-007`).
- Requirement optimistic tick still incomplete — tracked in `E-004`. User rule: make small state toggles optimistic; avoid optimistic updates where large UI changes depend on the button.

---

## E-114 — Google sign-in blocked by CSP, popup/redirect loops (installed Chrome app)

- **Status:** Fixed
- **Repeats:** [4]
- **Last seen:** commits `8a5723f` → `39e6baa` / `cf013df` era (2026-10)

### Fix log
#### Fix [1] — Commit `8a5723f`
- Google sign-in blocked by CSP and React script-tag warning in root layout (`apis.google.com` script loading). Added Google Identity Services origin to CSP `script-src` and cleaned script loading.

#### Fix [2] — Commit `df72474`
- `signInWithPopup` failed because Firebase auth handler iframe lives on `https://<project>.firebaseapp.com/__/auth/iframe` and CSP `frame-src` blocked it.
- Fixed `frame-src` in `next.config.ts` to include `https://${FIREBASE_AUTH_DOMAIN}` (with `campus-maintenance-2820d.firebaseapp.com` fallback so missing env doesn't produce `undefined` domain). Also `connect-src` allows `identitytoolkit.googleapis.com` and `securetoken.googleapis.com`.

#### Fix [3] — Commits `5915012`, `39e6baa` (popup vs redirect policy)
- In installed Chrome app (PWA), popups fail/redirect; changed installed-app Google flow to `signInWithRedirect` while normal web login stays `signInWithPopup` over login UI (no unwanted auto-redirect).

#### Fix [4] — Commit `07a1de6` (+ `AuthProvider.tsx`)
- After `signInWithRedirect` returns to app, nobody called `getRedirectResult` → returned user looked signed out.
- Fixed in `AuthProvider.tsx` (~lines 179-197): calls `getRedirectResult(auth)` on mount; when `cred?.user` exists, runs `ensureReporterProvisioned()` (dynamic import to avoid static cycle) and `setLastAuthMethod("google")`. Errors never block session restore.

---

## E-115 — FCM push `TypeError: Failed to fetch` + dev `module factory is not available` crash

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** commit `cf013df`

### Fix log
#### Fix [1] — Commit `cf013df`
1. **Push setup `TypeError: Failed to fetch`:** FCM `getToken()` POSTs to `https://fcm.googleapis.com`, which was missing from CSP `connect-src` in `next.config.ts` → browser blocked it as a fetch failure. Added `https://fcm.googleapis.com` to `connect-src` (and `adtrafficquality.google` / `*.adtrafficquality.google` for AdSense measurement, plus AdSense script/frame/img domains — see `next.config.ts`).
2. **Stale-chunk crash in dev (`module factory is not available`):** service worker (`public/firebase-messaging-sw.js`) cached `/_next/static` chunks cache-first, but Turbopack reuses chunk URLs across recompiles in dev. Fixed with `IS_LOCAL_DEV` check — never cache `/_next/static` on localhost. SW shell cache intentionally does NOT cache authenticated `/api/*` JSON (handled per-user by IndexedDB `offlineStore`).

---

## E-116 — White screen on auth restore (`firebase@12.17.1` IndexedDB "closing/hidden" bug)

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** commits `a8206f7` / `fb7591a` (2026-09)
- Also noted in `docs/next-session.md`: white screen caused by `firebase@12.17.1` / `@firebase/auth@1.13.4` IndexedDB "closing/hidden" bug; fixed by upgrading to `firebase@12.19.0` (now in `.env`/package and lockfile; runtime console confirms Firestore `12.19.0`).

### Fix log
#### Fix [1]
- Upgraded `firebase` to `12.19.0`. Earlier `npm install firebase@^12.19.0` attempts timed out at 300s/600s on Windows — later succeeded (verify `package.json` `firebase` version if node_modules ever reinstalled stale).

---

## E-117 — Firebase client config empty / layout runtime error (`process.env[name]` not inlined)

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** commits `a10ace4`, `bfacbb0`, `3d54bcf`

### Root cause & fix
- `src/lib/firebase.ts` originally read config via dynamic `process.env[name]` — Next.js **only inlines literal** `process.env.NEXT_PUBLIC_FIREBASE_*` references into the browser bundle, so dynamic lookups evaluated to `undefined` → Firebase client init failed / layout runtime error.
- Fixed by keeping **literal** `process.env.NEXT_PUBLIC_FIREBASE_*` references wrapped in `requiredPublicEnv(...)` validation in `src/lib/firebase.ts`. (`FIREBASE_AUTH_DOMAIN` fallback in `next.config.ts` also uses literal env reference.)
- Related: `3d54bcf` handled unavailable Firebase auth during route startup so routes don't crash at import/build time.

---

## E-118 — Admin SDK credential failures hidden behind generic `401 Unauthorized`

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** commit `65ff0ff` and `src/lib/auth.ts` current code

### Fix log
#### Fix [1]
- `requireAuth` calls `adminAuth().verifyIdToken(token, true)` (`checkRevoked=true` → also calls `getUser()` requiring valid service-account credentials). A broken `FIREBASE_PRIVATE_KEY` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PROJECT_ID` used to be swallowed into generic 401, looking like every user had an expired token.
- Fixed in `src/lib/auth.ts:42-61`: catches credential/service-account error patterns (`credential|invalid_grant|unauthenticated|invalid jwt signature|certificate|access token|service.?account`), logs `[auth] Admin SDK credential failure...` with detail, and returns **503** `"Server authentication is misconfigured. Please contact an administrator."` instead of 401. Genuine bad user tokens still return 401.

---

## E-119 — Production board 500 + undeployed Firestore composite index errors

- **Status:** Fixed (rule: deploy indexes when adding composite queries)
- **Repeats:** [1]
- **Last seen:** commit `345a099`

### Fix log
#### Fix [1] — Commit `345a099`
- Production issue board 500 + console/CSP-related noise from queries needing Firestore composite indexes that weren't deployed (or mismatched indexes in `firestore.indexes.json`).
- Fixed `/api/issues` queries, `firestore.indexes.json`, `src/lib/ai/duplicates.ts`, and `StaffDataNotice.tsx`.
- **Prevention:** whenever adding `where(...)` combined with `orderBy(...)` on another field (or multiple range filters), either run `& ".\node_modules\.bin\firebase.cmd" deploy --only firestore:indexes --project campus-maintenance-2820d` and wait for index build, or keep queries simple and filter/sort in server code. Verify with `vercel logs` or local API calls before declaring done.

---

## E-120 — Verify / reset / change-email links mishandled (`mode` string) + email mirror drift

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** commits `d087cfa`, `077fff6`, `c0c44c5`

### Fix log
#### Fix [1]
- `d087cfa`: completed all three Firebase auth emails (verify email, password reset, email address change).
- `077fff6`: read the actual action-code operation from `checkActionCode` instead of trusting the URL `mode` string.
- `c0c44c5`: re-mirrored `users/` doc from the signed token after an address change so Firestore email doesn't drift from Auth email.

---

## E-121 — Security / RBAC audit gaps (provision minting admin, stale tokens, scoping, headers)

- **Status:** Fixed (residual debt listed in §3)
- **Repeats:** [3]
- **Last seen:** through `src/lib/auth.ts` & `next.config.ts` current state

### Fix log
#### Fix [1] — Commit `6e4bccc` + `docs/audit.md`
- Closed unauthenticated `POST/PATCH /api/auth/provision` privilege escalation (was CRITICAL `A-1`: could mint `admin`), machine scoping, transactional AI writes, board indexes.

#### Fix [2] — Commits `a349571`, `0c6e6b6`, `68dc155`
- Approval bands, holder pill, auth/timeline fixes, restored department scoping, priority-only band routing, notification read access in `firestore.rules`.

#### Fix [3] — Current `src/lib/auth.ts` & `next.config.ts` hardening
- `verifyIdToken(token, true)` (`checkRevoked=true` so disabled/deleted users' tokens fail immediately).
- Cross-checks `users/{uid}` Firestore doc on every `requireAuth`: rejects `isActive === false` (403 `"This account has been deactivated."`) and uses `users` doc `role` if claims drifted.
- Enforces `requiresEmailVerification` claim when `!email_verified` (403 `"Please verify your email before using this app."`).
- `assertMayManageRole`: only `admin` can create/promote/edit accounts holding `admin` role (blocks Principal from minting or editing admin accounts).
- `requireUserManager`: allows `admin` + `principal` for users/teams/categories panel; config/SLA/AI/purchase limits stay on `requireAdmin`. (Principal's finer user-edit restrictions are separate pending work in `E-003`.)
- `next.config.ts` sets CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, HSTS, Referrer-Policy, Permissions-Policy on all routes.

---

## E-122 — Analytics report validation & reload state bug

- **Status:** Fixed
- **Repeats:** [1]
- **Last seen:** commit `64dbe34`

### Fix log
#### Fix [1]
- Fixed analytics report payload validation and reload state handling (`src/app/api/...` analytics route). Also verified issue board / analytics endpoints after Firebase client config fixes.

---

## E-123 — Mobile horizontal overflow (issue board, job cards) & signup panel sizing

- **Status:** Fixed
- **Repeats:** [3]
- **Last seen:** commits `074afdc` / `a97d9d1` / `313efe6`

### Fix log
#### Fix [1] — Commit `074afdc`
- Fixed job board card overflow on mobile (`MaintenanceJobCard` widths/min-w).

#### Fix [2] — Commit `a97d9d1`
- Fixed issue board horizontal overflow on mobile.

#### Fix [3] — Commit `313efe6`
- Matched signup sizing to home login panel. (Related mobile compaction iterations for Issue History tracked separately in `E-109`.)

---

## E-124 — Escalation / priority-band routing & head role scope mismatches

- **Status:** Fixed
- **Repeats:** [2]
- **Last seen:** commits `68dc155`, `46d76e2`, `21a8b6c`, `5419283`

### Fix log
#### Fix [1] — Commits `68dc155` and `46d76e2`
- `68dc155`: priority-only band routing, notification read access, category-head override, hazard card borders; `ESCALATED → REJECTED` transition verified (`docs/limitations-log.md` #12: HOD/Principal/admin reject with reason ≥3 chars → `REJECTED`, `issue.rejection.{reason,by,at}` persisted).
- `46d76e2`: hazard escalation routing, head portal fixes, receipt redesign, auth loop fixes. Safety hazards stay in `safetyHazards.ts` (do not weaken safety flags with generic AI scoring).

#### Fix [2] — Commits `5419283` and `21a8b6c`
- `5419283`: fixed validator routing and issue dashboard feeds.
- `21a8b6c`: made maintenance heads college-wide (plus role/portal nav scoping per `docs/next-session.md` line 21).

---

# 3. Known Deferred Work / Backlog (not active bugs — don't bump counters for these)

- **Product backlog deferred in `context.md` §13 / `docs/next-session.md`:** response-SLA enforcement (todo #3), real weekly governance email (#5 — SLA cron currently daily on Vercel Hobby plan), "Where's my comment/complaint?" status bot (#7), CSV export (#8), reporter re-submit from rejected issues, QR-per-room/asset.
- **Audit residual debt (`docs/audit.md` — partially addressed, verify before touching):**
  - In-memory rate limiter (`src/lib/rateLimit.ts`) is per-lambda-instance and trusts first `x-forwarded-for` (spoofable outside Vercel proxy).
  - Default temp password `"demo1234"` when admin creates user without one (check if still present in `/api/auth/provision`).
  - Public tracking payload `/api/track/[token]` returns fuller issue info by design tradeoff; permanent `/api/images/[id]` URLs (unguessable UUIDs, cached in SW).
- **Doc drift leftovers:** `docs/next-session.md` listed `B-1b..f` (CONTEXT.md §7/§9/§13 updates, `docs/app_status.md` rewrite). Commit `2d36e01` rewrote parts; verify current `context.md` §13 (line 319 still says `config.ai.enabled` display-only & stale `head` refs — `docs/next-session.md` line 23 says `head` refs are already clean and `config.ai.enabled` IS enforced per `c768939` — so **`context.md` line 319 text is stale**, not code).
- **Phone sign-in correction vs older summary:** older session summary said phone sign-in logic wasn't implemented. Git log shows phone OTP was added **after** `c95a705`: `c38e4e7` (Firebase phone OTP auth), `c83530f` (phone sign-in route + email-first login UI), `2d74f73` (optional phone signup + phone login choices), `cee286a` (country code selector). Email label/placeholder `"Email or Phone"` from `c95a705` now coexists with phone login UI — verify current `login`/`signup` pages before assuming phone auth is missing.

---

# 4. Project Gotchas & Environment Rules (prevents fake "bugs" & repeat mistakes)

1. **Desktop Tailwind spacing (`E-105`):** `>=768px` uses `--spacing-N: Npx`, `<768px` uses rem. Use bracket px (`px-[12px]`, `h-[14px]`) for pixel-accurate sizes. Never change global `@theme` or mobile spacing blocks.
2. **Unlayered `.btn` border:** use `btn btn-secondary` rather than relying on Tailwind `border-*` utilities overriding `.btn` background/border.
3. **Firestore `id` field:** `snap.data()` never includes `id`. Always `{ ...(snap.data() as Issue), id: snap.id }` when building `Issue` objects. TS types `Issue.id?: string` and `Category.id?: string` are optional — narrow with a local `const` (`const reqId = req.id; if (!reqId) return;`) rather than non-null `!` or untyped IIFEs.
4. **`api()` caching & offline queue:**
   - GETs go through IndexedDB `jsonCache.ts` (`TTL` 15s–60s per prefix; `/api/category-heads` falls into default `/api` TTL 20s). Use `api(path, {}, { force: true })` when fresh data is required.
   - Non-GETs enqueue into IndexedDB write queue and convert transport failures (`NetworkError` / `navigator.onLine === false`) into `QueuedOfflineError` (message `"You're offline — your change was saved and will sync when you reconnect."`). Server-rejected mutations (4xx/5xx responses) throw `ApiError` and are removed from queue.
   - **Never remove the IndexedDB timeouts added in `94d79f3`** (`E-103`) — they keep Session Isolator / blocked tabs from freezing the whole app.
5. **ESLint rules active in `src`:**
   - `react-hooks/set-state-in-effect`: no synchronous `setState` in `useEffect` body — reset modal forms via `key` + lazy `useState` (`E-107`), or set state in async callbacks.
   - Check with `npx tsc --noEmit` and `npx eslint src` (not `npm run lint`, which fails on compiled `functions/lib/index.js` — `E-007`).
6. **Nav breakpoint:** `lg` (`1024px`). `<AppHeader>` inline nav is `lg:flex`, `<MobileNav>` floating menu is `lg:hidden`. So iPad Pro 13" at exact `1024px` CSS width gets inline nav, `<1024px` gets floating menu button.
7. **Modal focus/Escape stacking:** use `pushModal` / `removeModal` / `isTopModal` from modal stack helpers with per-instance `useState(() => Symbol(...))` token like `Modal.tsx`.
8. **State machine rule (`context.md` §14):** never bypass `applyTransition` (`src/lib/issueMachine.ts`) for status changes; never add a write path that skips a route handler; add timeline entries for new stateful mutations; denormalize new display data onto the ticket; keep AI fallbacks working with zero API keys; `safetyHazards.ts` stays authoritative.
9. **Windows PowerShell 5 quirks (this environment runs `shell` via PowerShell on `win32`):**
   - `&&` is a **ParserError** in PS 5 → chain with `;` instead.
   - `grep` and `head` are **not installed** → use `Select-String`, `Select-Object -First N`, or `findstr`.
   - Paths with `[id]` / `[reqId]` need `-LiteralPath` in PowerShell cmdlets (`Get-Content -LiteralPath ...`, `Remove-Item -LiteralPath ...`); `read`/`edit` tools take literal paths directly.
   - **Do not** pass regexes containing `$` inside double-quoted `node -e "..."` (PowerShell expands `$...` and mangles the script). Write a temporary `.cjs` file (e.g. under `scripts/_tmp-*.cjs`) and run `node scripts\_tmp-...cjs`, then delete it.
   - Also avoid `ls -la` (PS aliases `ls` to `Get-ChildItem` which has no `-la`).
   - Don't call `write` and a `shell` command that reads that new file in the same parallel tool batch — parallel execution can run shell first (file not found). Run them sequentially.
   - `npx eslint src -f unix` hangs/fails (ESLint 9 removed `unix` formatter). Use default formatter piped to `Select-String`.
   - Git `LF will be replaced by CRLF` warnings on Windows are harmless noise.

---

# 5. Verified CLI / Account Access on This Machine (2027-01-01)

> Previous assistant turns wrongly claimed "I have no shell access / can't run commands". **This agent DOES have shell access on this Windows machine** and Firebase + Vercel CLIs are installed and authenticated. Never push to git or deploy unless the user explicitly asks.

- **Firebase CLI:**
  - Binary: local `node_modules\.bin\firebase.cmd` (version `15.27.0`) — global `firebase` command is **not** on PATH (use `& ".\node_modules\.bin\firebase.cmd"` or `npx firebase`).
  - Logged in as: `prithvinvinodwork@gmail.com` (tokens in `%USERPROFILE%\.config\configstore\firebase-tools.json`).
  - Project: `campus-maintenance-2820d`, Firestore DB `(default)` (`STANDARD`, `FIRESTORE_NATIVE`).
  - Useful checks:
    ```powershell
    & ".\node_modules\.bin\firebase.cmd" firestore:databases:list --project campus-maintenance-2820d
    & ".\node_modules\.bin\firebase.cmd" deploy --only firestore:rules,firestore:indexes --project campus-maintenance-2820d   # only when asked
    ```
- **Vercel CLI:**
  - Binary: `vercel` global on PATH (version `61.0.0`).
  - Logged in as: `prithvinvinodwork-7920`.
  - Linked local project (`.vercel/project.json`): `servox` (`projectId: prj_EOcXdFZFAYPCjiop0dsnu2y5ZD5C`, `orgId: team_5GQsOnNllbF6CwrKTm0gbpBk`). Production URL: `https://servox-phi.vercel.app` (`APP_URL` in `.env.local`).
  - Useful checks: `vercel whoami`, `vercel env ls`.
  - **Vercel env observation (not changed):** `NEXT_PUBLIC_FIREBASE_*` vars exist for **Production & Preview only** (not Development — local dev uses `.env.local`, which is fine for `npm run dev`). There is also an extra lowercase `apiKey` (`Config` type) env var on Vercel — app code doesn't read `process.env.apiKey`, so it's unused/harmless unless cleaned up.
- **`.env.local`:** contains real live secrets (`FIREBASE_PRIVATE_KEY`, SMTP app password, Gemini & Groq keys). Never paste its contents into docs, `ERRORS.md`, or git commits. It IS gitignored.
- **Session Isolator extension (user tests all roles with it):**
  - Wraps `fetch`/XHR streams → breaks Firestore WebChannel `Listen` streams (`E-102`).
  - Virtualizes/blocks IndexedDB and isolates cookies/localStorage per tab → can hang unguarded IndexedDB calls and isolate Firebase Auth IndexedDB persistence (`firebaseLocalStorageDb`) across tabs (`E-103`).
  - App-side fixes (`94d79f3`) now tolerate this for notifications and `api()`. If odd auth/stream behavior ever appears *only* in Session Isolator tabs, confirm with a normal Chrome profile or separate incognito windows before chasing server code.
