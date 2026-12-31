import "server-only";

import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { adminDb } from "./firebaseAdmin";
import { DEFAULT_CONFIG, DEPARTMENT_SCOPED_ROLES, PRIORITY_LABEL } from "./constants";
import { canApproveEscalation, escalationBand, escalationReviewerLabel } from "./escalationBand";
import { notify, notifyRole } from "./notifications";
import { isHazardIssue } from "./hazard";
import { serverCached } from "./serverCache";
import type {
  AppConfig,
  Issue,
  IssueStatus,
  Role,
  TimelineEntry,
} from "./types";

export class MachineError extends Error {
  statusCode: number;
  details?: unknown;
  constructor(message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.name = "MachineError";
    this.statusCode = statusCode;
    this.details = details;
  }
}

export interface Actor {
  uid: string;
  name: string;
  role: Role;
  /** Scope fields mirror the actor's custom claims. Used only for explicit
   *  cross-tenant checks; empty means "no restriction" so legacy/global
   *  accounts (and demo data without a college) keep working. */
  college?: string;
  department?: string;
  categoryId?: string;
}

export interface TransitionInput {
  to: IssueStatus;
  note?: string;
  priority?: number;
  rejectionReason?: string;
  teamId?: string;
  staff?: string[];
  categoryId?: string;
  categoryName?: string;
  categoryHeadUid?: string;
  maintenanceHeadUid?: string;
  verdict?: string;
  sendBackReason?: string;
  rating?: number;
  comment?: string;
  isAuto?: boolean;
  /** System-only: auto-escalate a NEW issue carrying an AI safety flag. */
  safetyEscalation?: boolean;
}

const nowIso = () => new Date().toISOString();

async function readConfig(db: Firestore): Promise<AppConfig> {
  try {
    const snap = await db.doc("config/general").get();
    if (!snap.exists) return DEFAULT_CONFIG;
    const data = snap.data() as Partial<AppConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...data,
      slaDefaults: {
        ...DEFAULT_CONFIG.slaDefaults,
        ...(data.slaDefaults || {}),
      },
      ai: { ...DEFAULT_CONFIG.ai, ...(data.ai || {}) },
      sequenceCounters: {
        ...DEFAULT_CONFIG.sequenceCounters,
        ...(data.sequenceCounters || {}),
      },
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

/**
 * Current app config. TTL-cached per instance (30s) because it's merged into
 * every transition; invalidated by POST /api/admin/config and
 * PATCH /api/config/purchase-limit. Issue-number allocation uses its own
 * separate document in a transaction, so this cache never affects numbering.
 */
async function loadConfig(db: Firestore): Promise<AppConfig> {
  return serverCached("api:load-config", 30_000, () => readConfig(db));
}

/** SLA hours per priority (config-aware). */
function slaHours(config: AppConfig, priority: number) {
  const d = config.slaDefaults ?? DEFAULT_CONFIG.slaDefaults;
  if (priority === 1) return d.p1;
  if (priority === 2) return d.p2;
  if (priority === 3) return d.p3;
  if (priority === 4) return d.p4;
  return d.p5;
}

function addHours(iso: string, hours: number): string {
  return new Date(new Date(iso).getTime() + hours * 3600 * 1000).toISOString();
}

/**
 * Fresh SLA block — the clock starts when work is assigned (ASSIGNED).
 * Deadlines are stored on the doc for queue ordering.
 */
function initSla(priority: number, config: AppConfig) {
  const now = new Date().toISOString();
  const { responseHours, resolutionHours } = slaHours(config, priority);
  return {
    startedAt: now,
    responseDeadline: addHours(now, responseHours),
    resolutionDeadline: addHours(now, resolutionHours),
    pausedAt: null,
    totalPausedMs: 0,
    breachedFlags: { response: false, resolution: false },
  };
}

export interface TransitionRule {
  to: IssueStatus;
  roles: Role[];
  /** Returns an error string when the precondition fails, else null. */
  check: (
    issue: Issue,
    actor: Actor,
    input: TransitionInput,
    config: AppConfig
  ) => string | null;
}

const never = (): string | null => null;

/** W-8 — category-head scope without trusting the denormalized uid alone:
 *  when `routing.categoryHeadUid` is set it must match; otherwise fall back
 *  to the actor's `categoryId` claim vs the routing's `categoryId` (college
 *  scope is enforced separately by `actorScopeError`). Empty claim on either
 *  side keeps legacy/backfilled accounts working (same rule as the college
 *  scope guard). */
const inspectScopeError = (issue: Issue, actor: Actor): string | null => {
  if (actor.role !== "category_head") return null;
  if (issue.routing?.categoryHeadUid) {
    return issue.routing.categoryHeadUid === actor.uid
      ? null
      : "This issue belongs to another category head.";
  }
  const catId = issue.routing?.categoryId;
  if (catId && actor.categoryId && catId !== actor.categoryId)
    return "This issue belongs to another category.";
  return null;
};

/** Category head verifies work done for their own category (on-site check). */
const checkInspect = (issue: Issue, actor: Actor, input: TransitionInput): string | null => {
  const scopeError = inspectScopeError(issue, actor);
  if (scopeError) return scopeError;
  return input.verdict && input.verdict.trim().length >= 2
    ? null
    : "A short in-site verification note is required.";
};

const checkInspectSendBack = (issue: Issue, actor: Actor, input: TransitionInput): string | null => {
  const scopeError = inspectScopeError(issue, actor);
  if (scopeError) return scopeError;
  return input.sendBackReason && input.sendBackReason.trim().length >= 3
    ? null
    : "A send-back reason is required.";
};

/** Band-specific denial copy for ESCALATED approve/reject:
 *  P1 → Principal, P2 → HOD, P3–P5 → Dept Validator. */
const bandError = (issue: Issue, verb: "approved" | "rejected"): string => {
  const band = escalationBand(issue.priority);
  const priority = issue.priority;
  if (band === "principal") return `Critical (P1) escalations are ${verb} by the Principal.`;
  if (band === "hod") return `High (P2) escalations are ${verb} by the HOD.`;
  if (band === "validator") return `P${priority} escalations are ${verb} by the Dept Validator.`;
  return `This escalation is ${verb} by the HOD, Principal or Dept Validator.`;
};



/** Spec §3.1 — the one authoritative transition table. */
export const TRANSITION_RULES: Record<IssueStatus, TransitionRule[]> = {
  NEW: [
    {
      to: "VALIDATED",
      roles: ["validator", "admin"],
      check: (_i, _a, input) =>
        input.priority && input.priority >= 1 && input.priority <= 5
          ? null
          : "A priority between 1 and 5 is required to validate.",
    },
    {
      to: "REJECTED",
      roles: ["validator", "admin"],
      check: (_i, _a, input) =>
        input.rejectionReason && input.rejectionReason.trim().length >= 3
          ? null
          : "A rejection reason (min 3 chars) is required.",
    },
    {
      to: "ESCALATED",
      roles: ["admin"],
      check: (_i, _a, input) =>
        input.safetyEscalation === true
          ? null
          : "Safety escalation requires an AI-detected hazard.",
    },
  ],
  VALIDATED: [
    {
      to: "ESCALATED",
      roles: ["validator", "admin"],
      check: never,
    },
    {
      to: "ROUTED",
      roles: ["validator", "admin"],
      check: never,
    },
    {
      to: "ASSIGNED",
      roles: ["validator", "admin"],
      check: never,
    },
  ],
  ESCALATED: [
    {
      to: "APPROVED",
      roles: ["principal", "hod", "validator", "admin"],
      check: (issue, actor, input) => {
        if (!canApproveEscalation(actor.role, issue.priority))
          return bandError(issue, "approved");
        return !input.priority || (input.priority >= 1 && input.priority <= 5)
          ? null
          : "Severity revision must be between 1 and 5.";
      },
    },
    {
      to: "REJECTED",
      roles: ["principal", "hod", "validator", "admin"],
      check: (issue, actor, input) => {
        if (!canApproveEscalation(actor.role, issue.priority))
          return bandError(issue, "rejected");
        return input.rejectionReason && input.rejectionReason.trim().length >= 3
          ? null
          : "A rejection reason (min 3 chars) is required.";
      },
    },
  ],
  APPROVED: [
    {
      to: "ROUTED",
      roles: ["validator", "admin"],
      check: never,
    },
    {
      to: "ASSIGNED",
      roles: ["validator", "admin"],
      check: never,
    },
  ],
  ROUTED: [
    {
      to: "PENDING_ASSIGN",
      roles: ["maintenance_head", "validator", "admin"],
      check: (_i, _a, input) =>
        input.categoryId || input.categoryHeadUid || _i.routing?.categoryId
          ? null
          : "Choose a category or category head to forward this issue.",
    },
    {
      to: "ASSIGNED",
      roles: ["admin"],
      check: never,
    },
  ],
  PENDING_ASSIGN: [
    {
      to: "ASSIGNED",
      roles: ["category_head", "admin"],
      check: (_i, _a, input) =>
        input.teamId || _i.routing?.teamId || _i.routing?.categoryId
          ? null
          : "Choose a team to assign workers.",
    },
  ],
  ASSIGNED: [
    {
      to: "ONGOING",
      roles: ["maintenance"],
      check: (issue, actor) =>
        issue.routing?.staff?.some((s) => s.uid === actor.uid) ||
        issue.routing?.teamId
          ? null
          : "You are not assigned to this job.",
    },
    {
      to: "PENDING_ASSIGN",
      roles: ["category_head", "maintenance_head", "validator", "admin"],
      check: never,
    },
    {
      to: "PENDING",
      roles: ["maintenance", "validator", "admin"],
      check: (issue, actor, input) => {
        if (
          actor.role === "maintenance" &&
          !issue.routing?.staff?.some((s) => s.uid === actor.uid)
        )
          return "You are not assigned to this job.";
        return input.note && input.note.trim().length >= 3
          ? null
          : "A blocker reason is required to set pending.";
      },
    },
  ],
  ONGOING: [
    {
      to: "PENDING",
      roles: ["maintenance", "validator", "admin"],
      check: (issue, actor, input) => {
        if (
          actor.role === "maintenance" &&
          !issue.routing?.staff?.some((s) => s.uid === actor.uid)
        )
          return "You are not assigned to this job.";
        return input.note && input.note.trim().length >= 3
          ? null
          : "A blocker reason is required to set pending.";
      },
    },
    {
      to: "COMPLETED",
      roles: ["maintenance", "validator", "admin"],
      check: (issue, actor, input) => {
        if (actor.role === "maintenance" && !issue.routing?.staff?.some((s) => s.uid === actor.uid))
          return "You are not assigned to this job.";
        if (!input.note || input.note.trim().length < 5)
          return "A closure report is required.";
        const unresolved = (Array.isArray(issue.requirements) ? issue.requirements : []).filter(
          (r) => r.needsApproval && !r.resolved
        );
        if (unresolved.length > 0)
          return `${unresolved.length} approval-flagged requirement(s) have not been approved by the purchase team yet. Approve or resubmit them before completing this job.`;
        return null;
      },
    },
  ],
  PENDING: [
    {
      to: "PENDING_ASSIGN",
      roles: ["category_head", "maintenance_head", "validator", "admin"],
      check: never,
    },
    {
      to: "ASSIGNED",
      roles: ["validator", "admin"],
      check: (_i, _a, input) =>
        input.teamId ? null : "Choose a team to reassign this issue.",
    },
  ],
  COMPLETED: [
    {
      to: "INSPECTED",
      roles: ["category_head", "admin"],
      check: checkInspect,
    },
    {
      to: "ONGOING",
      roles: ["category_head", "admin"],
      check: checkInspectSendBack,
    },
  ],
  INSPECTED: [
    // W-18: modern flow cascades COMPLETED→INSPECTED→VERIFIED inside one
    // transaction, so no doc should sit here. But legacy docs stranded at
    // INSPECTED had no way out (empty rules above) — this repair rule lets a
    // category head/admin carry them to VERIFIED.
    {
      to: "VERIFIED",
      roles: ["category_head", "admin"],
      check: never,
    },
  ],
  VERIFIED: [
    {
      to: "CLOSED",
      roles: ["reporter", "admin"],
      check: (issue, actor, input) => {
        if (input.isAuto) return null;
        if (issue.reporter?.uid && actor.role !== "admin" && actor.uid !== issue.reporter.uid)
          return "Only the reporter who raised this issue can close it with feedback.";
        return input.rating &&
          input.rating >= 0.5 &&
          input.rating <= 5 &&
          input.rating % 0.5 === 0
          ? null
          : "Please rate the resolution (0.5–5, in half steps) to close the issue.";
      },
    },
  ],
  REJECTED: [],
  CLOSED: [],
};

/**
 * Cross-tenant guard: a college-scoped staff member may only act on issues
 * from their own college; department-scoped roles (validator/hod) additionally
 * must match the issue's department. `admin` and `reporter` (who only act on
 * their own tickets via W-2 ownership) are exempt. Empty scope on the actor =
 * unrestricted, which keeps admin-backfilled accounts and legacy demo data working.
 */
function actorScopeError(issue: Issue, actor: Actor): string | null {
  if (actor.role === "admin" || actor.role === "reporter") return null;
  const college = actor.college || "";
  if (college && issue.college && college !== issue.college) {
    return "This issue belongs to another college.";
  }
  if (
    DEPARTMENT_SCOPED_ROLES.includes(actor.role) &&
    actor.department &&
    issue.department &&
    actor.department !== issue.department
  ) {
    return "This issue belongs to another department.";
  }
  return null;
}

export function isTransitionAllowed(
  issue: Issue,
  to: IssueStatus,
  actor: Actor,
  input: Partial<TransitionInput> = {},
  config: AppConfig = DEFAULT_CONFIG
): string | null {
  const rules = TRANSITION_RULES[issue.status] || [];
  const rule = rules.find((r) => r.to === to);
  if (!rule) return `No transition from ${issue.status} to ${to}.`;
  if (!rule.roles.includes(actor.role))
    return `${actor.role} cannot move an issue from ${issue.status} to ${to}.`;
  const scopeError = actorScopeError(issue, actor);
  if (scopeError) return scopeError;
  return rule.check(issue, actor, input as TransitionInput, config);
}

/** All transitions the actor may legally trigger right now. Was `allowedTransitions`:
 *  it evaluated preconditions with an empty input, producing a wrong matrix, and
 *  had zero callers — the UI builds its own action list. Deleted (W-12). */

function timelineEntry(
  from: IssueStatus | "",
  to: IssueStatus,
  actor: Actor,
  note: string | undefined,
  isAuto: boolean,
  extra?: { priorityChange?: { from: number; to: number }; categoryChange?: { from: string; to: string } }
): TimelineEntry {
  const entry: TimelineEntry = {
    from,
    to,
    by: { uid: actor.uid, name: actor.name, role: actor.role },
    note: note || "",
    at: nowIso(),
    isAuto,
  };
  if (extra?.priorityChange) entry.priorityChange = extra.priorityChange;
  if (extra?.categoryChange) entry.categoryChange = extra.categoryChange;
  return entry;
}

/** Firestore rejects `undefined` values — drop them (recursively) from any
 *  document we write so optional denormalized fields (e.g. routing.headUid)
 *  can stay unset instead of failing the transaction. */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripUndefined) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) out[k] = stripUndefined(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Resolve the default team for a category (categories.defaultTeamId wins;
 * otherwise any active team matching the categoryId).
 */
export async function resolveTeamForCategory(
  db: Firestore,
  categoryId: string
): Promise<{ teamId: string; categoryName: string } | null> {
  const catSnap = await db.doc(`categories/${categoryId}`).get();
  if (!catSnap.exists) {
    return { teamId: "", categoryName: categoryId };
  }
  const cat = catSnap.data()!;
  if (cat.defaultTeamId) {
    return {
      teamId: cat.defaultTeamId,
      categoryName: cat.name || categoryId,
    };
  }
  const teams = await db
    .collection("teams")
    .where("categoryId", "==", categoryId)
    .where("isActive", "==", true)
    .limit(1)
    .get();
  if (!teams.empty) {
    return { teamId: teams.docs[0].id, categoryName: cat.name || categoryId };
  }
  return { teamId: "", categoryName: cat.name || categoryId };
}

/** Pick the leader with the fewest open routed/assigned jobs (W-22): instead
 *  of always landing every auto-route on the first active head, spread the
 *  load so no single person's queue starves the rest. */
async function pickLeastLoadedHead(db: Firestore, uids: string[]): Promise<string> {
  if (uids.length <= 1) return uids[0];
  try {
    const snap = await db
      .collection("issues")
      .where("routing.maintenanceHeadUid", "in", uids.slice(0, 10))
      .where("status", "in", ["ROUTED", "PENDING_ASSIGN", "ASSIGNED", "ONGOING", "PENDING"])
      .get();
    const load = new Map<string, number>();
    for (const d of snap.docs) {
      const uid = d.data().routing?.maintenanceHeadUid;
      if (uid) load.set(uid, (load.get(uid) || 0) + 1);
    }
    let best = uids[0];
    let bestLoad = Infinity;
    for (const uid of uids) {
      const l = load.get(uid) || 0;
      if (l < bestLoad) {
        best = uid;
        bestLoad = l;
      }
    }
    return best;
  } catch (e) {
    console.error("pickLeastLoadedHead failed, using first:", e);
    return uids[0];
  }
}

/**
 * Resolve the maintenance head responsible for dispatching an issue.
 * Preference: an active head for the issue's department (per-department
 * model), then an active head for the issue's college, then any active head.
 * Within the matched tier the least-loaded head wins. Returns null only when
 * no maintenance head exists.
 */
export async function resolveMaintenanceHead(
  db: Firestore,
  issue: { department?: string; college?: string }
): Promise<string | null> {
  const base = () =>
    db
      .collection("users")
      .where("role", "==", "maintenance_head")
      .where("isActive", "==", true);
  const attempts: Array<[string, string]> = [];
  if (issue.department) attempts.push(["department", issue.department]);
  if (issue.college) attempts.push(["college", issue.college]);
  for (const [field, value] of attempts) {
    const snap = await base().where(field, "==", value).limit(50).get();
    if (!snap.empty) {
      return pickLeastLoadedHead(db, snap.docs.map((d) => d.id));
    }
  }
  const any = await base().limit(50).get();
  return any.empty ? null : pickLeastLoadedHead(db, any.docs.map((d) => d.id));
}

/**
 * W-5 — assignment forge guard. Before a routing write with team/staff,
 * verify the team exists + is active and every assigned staff member is a
 * real, active `maintenance` user (and a member of that team when one is
 * given). Runs inside the same transaction as the transition so a forged
 * `staff` array can't be written.
 */
async function validateAssignInputs(
  db: Firestore,
  tx: FirebaseFirestore.Transaction,
  input: TransitionInput
): Promise<void> {
  if (input.teamId) {
    const teamSnap = await tx.get(db.doc(`teams/${input.teamId}`));
    if (!teamSnap.exists) {
      throw new MachineError("Assigned team does not exist.", 404);
    }
    const team = teamSnap.data() ?? {};
    if (team.isActive === false) {
      throw new MachineError("Assigned team is not active.", 400);
    }
    const members: string[] = Array.isArray(team.members) ? team.members : [];
    for (const uid of input.staff ?? []) {
      const userSnap = await tx.get(db.doc(`users/${uid}`));
      const role = userSnap.exists ? (userSnap.data()?.role as string) : "";
      if (!userSnap.exists || role !== "maintenance") {
        throw new MachineError(`Invalid assignee: ${uid} is not a maintenance member.`, 400);
      }
      if (!members.includes(uid)) {
        throw new MachineError(`Assignee ${uid} is not a member of the selected team.`, 400);
      }
    }
    return;
  }
  for (const uid of input.staff ?? []) {
    const userSnap = await tx.get(db.doc(`users/${uid}`));
    const role = userSnap.exists ? (userSnap.data()?.role as string) : "";
    if (!userSnap.exists || role !== "maintenance") {
      throw new MachineError(`Invalid assignee: ${uid} is not a maintenance member.`, 400);
    }
  }
}

/**
 * THE state machine. Everything that mutates `status` flows through here.
 * Runs inside a single Firestore transaction: read → verify precondition →
 * write. Cascade auto-transitions (validate → escalate/route) are applied
 * within the same transaction so no intermediate state is ever observable.
 */
export async function applyTransition(
  issueId: string,
  actor: Actor,
  input: TransitionInput,
  opts: { db?: Firestore; config?: AppConfig } = {}
): Promise<Issue> {
  const db = opts.db || adminDb();
  const config = opts.config || (await loadConfig(db));

  return await db.runTransaction(async (tx) => {
    const ref = db.doc(`issues/${issueId}`);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new MachineError("Issue not found.", 404);
    const issue = snap.data() as Issue;

    const scopeError = actorScopeError(issue, actor);
    if (scopeError) throw new MachineError(scopeError, 403);

    const error = isTransitionAllowed(issue, input.to, actor, input, config);
    if (error) throw new MachineError(error, 403);

    const to = input.to;
    const isAuto = input.isAuto === true;
    const note = input.note;
    // Set by the APPROVED branch when severity is revised, so the generic
    // tail step below records the revision even without the ROUTED cascade.
    let approvalNote: string | undefined;
    const steps: TimelineEntry[] = [];
    let finalStatus: IssueStatus = to;
    const patches: Partial<Issue> = { updatedAt: nowIso() };
    let sla = issue.sla;

    switch (to) {
      case "VALIDATED": {
        const priority = input.priority!;
        const oldPriority = issue.priority;
        const oldCategoryId = issue.routing?.categoryId;
        const oldCategoryName = issue.routing?.categoryName;

        patches.priority = priority;
        patches.prioritySetBy = { uid: actor.uid, name: actor.name };
        patches.prioritySetAt = nowIso();

        // Category change handling
        let categoryChanged = false;
        if (input.categoryId) {
          const newCategoryId = input.categoryId;
          const newCategoryName = input.categoryName || "";
          const newCategoryHeadUid = input.categoryHeadUid;
          if (newCategoryId !== oldCategoryId) {
            categoryChanged = true;
            // Build routing with new category, clear team/staff when category changes
            patches.routing = {
              categoryId: newCategoryId,
              categoryName: newCategoryName,
              teamId: "",
              staff: [],
              maintenanceHeadUid: issue.routing?.maintenanceHeadUid || "",
              categoryHeadUid: newCategoryHeadUid || issue.routing?.categoryHeadUid,
              note: issue.routing?.note,
            };
          }
        }

        // P1/P2 require a separate leadership decision; safety alerts retain
        // their dedicated review path. Routine P3–P5 work is approved by the
        // validator during triage and routes directly to maintenance.
        const band = escalationBand(priority);
        const reviewerLabel =
          band === "principal"
            ? "the Principal"
            : band === "hod"
              ? "the HOD"
              : band === "validator"
                ? "the Dept Validator"
                : "leadership";

        // Build timeline note with priority/category changes
        const changeParts: string[] = [];
        if (oldPriority !== priority) {
          changeParts.push(`Priority changed P${oldPriority} (${PRIORITY_LABEL[oldPriority as keyof typeof PRIORITY_LABEL] || "?"}) → P${priority} (${PRIORITY_LABEL[priority as keyof typeof PRIORITY_LABEL]})`);
        }
        if (categoryChanged) {
          changeParts.push(`Category changed ${oldCategoryName || "—"} → ${input.categoryName || "—"}`);
        }
        let validationNote = changeParts.length > 0 ? changeParts.join(" · ") : `Validated at P${priority}`;
        if (note) validationNote += ` — ${note}`;

        steps.push(
          timelineEntry(
            issue.status,
            "VALIDATED",
            actor,
            validationNote,
            false,
            {
              priorityChange: oldPriority !== priority ? { from: oldPriority, to: priority } : undefined,
              categoryChange: categoryChanged ? { from: oldCategoryName || "", to: input.categoryName || "" } : undefined,
            }
          )
        );

        if (band === "validator" && !isHazardIssue(issue)) {
          // Validator validation is the decision for P3–P5. Record that
          // approval once and route onward; do not create a self-approval
          // queue entry. With no active maintenance head, keep it APPROVED
          // for the existing manual dispatch fallback.
          patches.escalation = {
            required: false,
            status: "confirmed",
            reviewedBy: { uid: actor.uid, name: actor.name },
            reviewedAt: nowIso(),
            note: "Approved during validator triage",
            ...(isHazardIssue(issue) ? { safetyHazard: true } : {}),
          };
          const routing = patches.routing ?? issue.routing ?? {
            categoryId: "",
            categoryName: "",
            teamId: "",
            staff: [],
          };
          finalStatus = input.maintenanceHeadUid ? "ROUTED" : "APPROVED";
          steps.push(
            timelineEntry(
              "VALIDATED",
              "APPROVED",
              actor,
              `Approved during validator triage at P${priority}`,
              false
            )
          );
          if (input.maintenanceHeadUid) {
            patches.routing = {
              categoryId: routing.categoryId || "",
              categoryName: routing.categoryName || "",
              teamId: routing.teamId || "",
              staff: routing.staff || [],
              maintenanceHeadUid: input.maintenanceHeadUid,
              categoryHeadUid: input.categoryHeadUid || routing.categoryHeadUid,
              note: routing.note,
            };
            steps.push(
              timelineEntry(
                "APPROVED",
                "ROUTED",
                actor,
                "Auto-routed to maintenance head on validation",
                true
              )
            );
          }
        } else {
          finalStatus = "ESCALATED";
          steps.push(
            timelineEntry(
              "VALIDATED",
              "ESCALATED",
              actor,
              `Sent to ${reviewerLabel} for P${priority} approval`,
              true
            )
          );
          patches.escalation = {
            required: true,
            status: "pending",
            ...(isHazardIssue(issue) ? { safetyHazard: true } : {}),
          };
        }
        break;
      }
      case "REJECTED": {
        patches.rejection = {
          reason: input.rejectionReason!,
          by: { uid: actor.uid, name: actor.name },
          at: nowIso(),
        };
        // Timeline completeness: the mandatory rejection reason must show
        // in the issue timeline, not only on the issue doc.
        steps.push(timelineEntry(issue.status, "REJECTED", actor, input.rejectionReason, false));
        break;
      }
      case "ESCALATED": {
        const hazard = input.safetyEscalation === true || isHazardIssue(issue);
        patches.escalation = {
          required: true,
          status: "pending",
          ...(hazard ? { safetyHazard: true } : {}),
        };
        if (input.safetyEscalation) {
          // Persist AI-suggested severity as-is so the priority band decides
          // the reviewer even for hazards: P1 → Principal, P2 → HOD,
          // P3–P5 → Validator. Never bump a P3–P5 hazard up to P2 just because
          // it is a hazard. Only fall back to P2 when priority is unknown.
          const current = issue.priority;
          const suggested = issue.aiSuggestion?.suggestedPriority;
          const hazardPriority =
            current >= 1 && current <= 5
              ? current
              : suggested && suggested >= 1 && suggested <= 5
                ? suggested
                : 2;
          if (hazardPriority !== current) {
            patches.priority = hazardPriority;
            patches.prioritySetBy = { uid: "ai-triage", name: "AI Triage" };
            patches.prioritySetAt = nowIso();
          }
          steps.push(
            timelineEntry(
              issue.status,
              "ESCALATED",
              actor,
              `Auto-escalated: safety hazard detected — routed to ${escalationReviewerLabel(hazardPriority)} (P${hazardPriority})`,
              true
            )
          );
        }
        break;
      }
      case "APPROVED": {
        approvalNote = note;
        if (input.priority && input.priority !== issue.priority) {
          patches.priority = input.priority;
          patches.prioritySetBy = { uid: actor.uid, name: actor.name };
          patches.prioritySetAt = nowIso();
          approvalNote = `Severity revised P${issue.priority} → P${input.priority}${note ? ` — ${note}` : ""}`;
        }
        // W-7: P1–2 clock does NOT start at approval — approval→assignment can
        // sit in ROUTED/PENDING_ASSIGN for days before maintenance ever sees
        // the job. The clock starts at ASSIGNED (the ASSIGNED branch inits it).
        patches.escalation = {
          required: issue.escalation?.required !== false,
          status: "confirmed",
          ...(isHazardIssue(issue) ? { safetyHazard: true } : {}),
          reviewedBy: { uid: actor.uid, name: actor.name },
          reviewedAt: nowIso(),
          note: note || issue.escalation?.note,
        };
        // Direct dispatch: approval hands the issue straight to the specific
        // maintenance head (resolved by the approve route, same pattern as
        // validate). APPROVED stays only as a timeline step inside this
        // transaction — no doc rests there, so the head's ROUTED queue and
        // notifications pick it up immediately. No head resolved (none
        // exists yet) keeps the doc APPROVED for the validator board queue.
        if (input.maintenanceHeadUid) {
          const r = issue.routing || { categoryId: "", categoryName: "", teamId: "", staff: [] };
          finalStatus = "ROUTED";
          steps.push(timelineEntry(issue.status, "APPROVED", actor, approvalNote, false));
          steps.push(
            timelineEntry(
              "APPROVED",
              "ROUTED",
              actor,
              "Auto-routed to maintenance head on approval",
              true
            )
          );
          patches.routing = {
            categoryId: r.categoryId || "",
            categoryName: r.categoryName || "",
            teamId: r.teamId || "",
            staff: r.staff || [],
            maintenanceHeadUid: input.maintenanceHeadUid,
            categoryHeadUid: r.categoryHeadUid,
            note: r.note,
          };
        }
        break;
      }
      case "ASSIGNED": {
        if (sla?.pausedAt) {
          const paused = new Date().getTime() - new Date(sla.pausedAt).getTime();
          const totalPausedMs = (sla.totalPausedMs || 0) + paused;
          const extendMs = paused;
          const extend = (iso: string) =>
            new Date(new Date(iso).getTime() + extendMs).toISOString();
          sla = {
            ...sla,
            totalPausedMs,
            pausedAt: null,
            // W-6: only the resolution deadline is extended. The response
            // deadline is about acknowledging the assignment — a maintenance
            // pause is job-related, not response-related, so extending it
            // would mask a response breach.
            resolutionDeadline: sla.resolutionDeadline
              ? extend(sla.resolutionDeadline)
              : sla.resolutionDeadline,
          };
        }
        if (!sla) sla = initSla(issue.priority, config);
        const r = issue.routing || { categoryId: "", categoryName: "", teamId: "", staff: [] };
        if (input.teamId || input.staff?.length) {
          await validateAssignInputs(db, tx, input);
          let staffObjs = r.staff || [];
          if (input.staff && input.staff.length) {
            staffObjs = await Promise.all(
              input.staff.map(async (uid) => {
                const u = await tx.get(db.doc(`users/${uid}`));
                return {
                  uid,
                  name: u.exists ? (u.data()?.name as string) || uid : uid,
                };
              })
            );
          }
          patches.routing = {
            categoryId: input.categoryId || r.categoryId || "",
            categoryName: input.categoryName || r.categoryName || "",
            teamId: input.teamId || r.teamId || "",
            staff: staffObjs,
            maintenanceHeadUid: r.maintenanceHeadUid,
            categoryHeadUid: input.categoryHeadUid || r.categoryHeadUid,
            note: input.note || r.note,
          };
        }
        break;
      }
      case "ROUTED": {
        const r = issue.routing || { categoryId: "", categoryName: "", teamId: "", staff: [] };
        if (input.categoryId) {
          patches.routing = {
            categoryId: input.categoryId,
            categoryName: input.categoryName || r.categoryName,
            teamId: r.teamId || "",
            staff: r.staff || [],
            maintenanceHeadUid: input.maintenanceHeadUid || r.maintenanceHeadUid,
            categoryHeadUid: r.categoryHeadUid,
            note: r.note,
          };
        } else if (input.maintenanceHeadUid) {
          patches.routing = {
            ...r,
            maintenanceHeadUid: input.maintenanceHeadUid || r.maintenanceHeadUid,
          };
        }
        break;
      }
      case "PENDING_ASSIGN": {
        const r = issue.routing || { categoryId: "", categoryName: "", teamId: "", staff: [] };
        patches.routing = {
          categoryId: input.categoryId || r.categoryId || "",
          categoryName: input.categoryName || r.categoryName || "",
          teamId: r.teamId || "",
          staff: r.staff || [],
          maintenanceHeadUid: input.maintenanceHeadUid || r.maintenanceHeadUid,
          categoryHeadUid: input.categoryHeadUid || r.categoryHeadUid,
          note: input.note || r.note,
        };
        break;
      }
      case "ONGOING": {
        break;
      }
      case "PENDING": {
        if (!sla) sla = initSla(issue.priority, config);
        sla = { ...sla, pausedAt: sla.pausedAt || nowIso() };
        break;
      }
      case "COMPLETED": {
        patches.completion = {
          report: note || "",
          completedAt: nowIso(),
        };
        if (sla?.pausedAt) {
          const paused = new Date().getTime() - new Date(sla.pausedAt).getTime();
          sla = {
            ...sla,
            totalPausedMs: (sla.totalPausedMs || 0) + paused,
            pausedAt: null,
          };
        }
        break;
      }
      case "INSPECTED": {
        patches.inspection = {
          inspectedBy: { uid: actor.uid, name: actor.name },
          inspectedAt: nowIso(),
          verdict: input.verdict || note || "Inspected",
          ...(input.note ? { note: input.note } : {}),
        };
        finalStatus = "VERIFIED";
        patches.verification = {
          verifiedBy: { uid: actor.uid, name: actor.name },
          verifiedAt: nowIso(),
          verdict: input.verdict || note || "Verified by category head inspection",
          ...(input.note ? { note: input.note } : {}),
        };
        steps.push(timelineEntry(issue.status, "INSPECTED", actor, input.verdict || note, false));
        steps.push(
          timelineEntry("INSPECTED", "VERIFIED", actor, "Auto-verified after category head inspection", true)
        );
        break;
      }
      case "VERIFIED": {
        patches.verification = {
          verifiedBy: { uid: actor.uid, name: actor.name },
          verifiedAt: nowIso(),
          verdict: input.verdict || note || "Verified",
          ...(input.note ? { note: input.note } : {}),
        };
        break;
      }
      case "CLOSED": {
        patches.feedback = {
          rating: input.rating || 0,
          ...(input.comment || input.note ? { comment: input.comment || input.note } : {}),
          givenAt: nowIso(),
          autoClosed: isAuto,
        };
        break;
      }
    }

    if (input.to === "ONGOING" && ["COMPLETED"].includes(issue.status)) {
      patches.verification = {
        verifiedBy: { uid: actor.uid, name: actor.name },
        verifiedAt: nowIso(),
        verdict: "send_back",
        sendBackReason: input.sendBackReason || input.note || "",
      };
      // Timeline completeness: the send-back entry must carry its reason.
      // The generic tail step below would otherwise use the (empty) note.
      steps.push(
        timelineEntry(
          issue.status,
          "ONGOING",
          actor,
          input.sendBackReason || input.note || "",
          false
        )
      );
    }

    if (sla) patches.sla = sla;
    if (finalStatus !== issue.status) {
      patches.status = finalStatus;
      const last = steps[steps.length - 1];
      if (!last || last.to !== finalStatus) {
        // approvalNote carries the severity-revision text when approval did
        // not cascade (no maintenance head resolved); otherwise plain note.
        const stepNote =
          input.to === "APPROVED" ? approvalNote : note;
        steps.push(timelineEntry(issue.status, finalStatus, actor, stepNote, isAuto));
      }
    }

    const baseAt = nowIso();
    for (let i = 0; i < steps.length; i++) {
      tx.set(db.collection(`issues/${issueId}/timeline`).doc(), {
        ...steps[i],
        at: new Date(new Date(baseAt).getTime() + i).toISOString(),
      });
    }
    tx.update(ref, {
      ...stripUndefined(patches),
      "counters.timelineCount": FieldValue.increment(steps.length || 1),
    });

    return { ...issue, ...patches, status: finalStatus } as Issue;
  });
}

/**
 * Safety auto-escalation. When AI (or the deterministic fallback) detects a
 * safety hazard on a NEW issue we bypass the normal VALIDATED path and jump
 * straight to ESCALATED so its priority band owner reviews it immediately —
 * a water leak near a panel must not sit unseen in a queue. Reviewer follows
 * priority alone (P1 → Principal, P2 → HOD, P3–P5 → Validator); the hazard
 * flag and red card border stay on the issue. Notifies the band owner +
 * admin + reporter. No-op (returns null) when the issue is no longer NEW or
 * carries no safety flags, so re-runs are safe.
 */
export async function escalateForSafety(
  issueId: string,
  opts: { db?: Firestore; config?: AppConfig } = {}
): Promise<Issue | null> {
  const db = opts.db || adminDb();
  const snap = await db.doc(`issues/${issueId}`).get();
  if (!snap.exists) return null;
  const issue = snap.data() as Issue;
  if (issue.status !== "NEW") return null;
  const flags = (issue.aiSuggestion?.safetyFlags || []).filter(Boolean);
  if (!flags.length) return null;

  const config = opts.config || (await loadConfig(db));
  const actor: Actor = { uid: "system", name: "AI Safety Monitor", role: "admin" };
  const updated = await applyTransition(
    issueId,
    actor,
    { to: "ESCALATED", safetyEscalation: true },
    { db, config }
  );

  const link = `/issues/${issueId}`;
  const band = escalationBand(updated.priority);
  const reviewerLabel = escalationReviewerLabel(updated.priority);
  const payload = {
    type: "escalation",
    title: "Safety alert — immediate review",
    body: `${updated.issueNo} (P${updated.priority}): ${flags.slice(0, 3).join(", ")}. Auto-escalated to ${reviewerLabel} — approve & route to maintenance head, or reject with a reason.`,
    link,
  };

  if (band === "principal" || band === "both") {
    await notifyRole(
      band === "principal" ? ["principal", "admin"] : ["principal", "hod", "admin"],
      payload,
      updated.college
    );
  } else {
    // Department-scoped band owner (HOD for P2, Validator for P3–P5): notify
    // ONLY holders of that role in the issue's own department (plus college
    // admins), never HODs/validators of other departments — their transition
    // scope (actorScopeError) is confined to their own department.
    const ownerRole: Role = band === "hod" ? "hod" : "validator";
    await notifyRole([ownerRole], payload, updated.college, updated.department);
    await notifyRole(["admin"], payload, updated.college);
  }
  if (updated.reporter?.uid) {
    await notify(updated.reporter.uid, {
      type: "escalation",
      title: "Issue escalated for safety",
      body: `${updated.issueNo} was auto-escalated because a safety hazard was detected. ${reviewerLabel} is reviewing it now.`,
      link,
    });
  }

  return updated;
}

/** Allocate the next human-readable issue number (ISS-2026-0001). */
export async function allocateIssueNo(db: Firestore): Promise<string> {
  const seqRef = db.doc("config/sequenceCounters");
  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(seqRef);
    const current = snap.exists
      ? ((snap.data()?.issues as number) || 0)
      : 0;
    const next = current + 1;
    tx.set(seqRef, { issues: next }, { merge: true });
    const year = new Date().getFullYear();
    return `ISS-${year}-${String(next).padStart(4, "0")}`;
  });
}

export { loadConfig };
