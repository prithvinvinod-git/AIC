import { DEFAULT_CONFIG } from "./constants";
import type { Requirement } from "./types";

/**
 * Client-safe requirement rules (no `server-only`, no Firebase Admin imports).
 * Shared by the API routes and the optimistic client updates so the UI state
 * on Save matches what the server will persist.
 */
export class RequirementError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "RequirementError";
    this.statusCode = statusCode;
  }
}

export function roundMoney(n: number): number {
  const v = Number.isFinite(n) ? n : 0;
  return Math.round(v * 100) / 100;
}

export function requirementTotal(r: Pick<Requirement, "price" | "qty">): number {
  return roundMoney((r.price || 0) * (r.qty ?? 1));
}

export function isApprovedRequirement(r: Pick<Requirement, "approvalStatus">): boolean {
  return r.approvalStatus === "approved";
}

export function isRejectedRequirement(r: Pick<Requirement, "approvalStatus">): boolean {
  return r.approvalStatus === "rejected";
}

/**
 * A requirement awaiting the Principal's decision. Legacy items that only
 * carry `needsApproval: true` (or an old `pending` status) are treated the same
 * way so no purchase approvals are left orphaned on the purchase team.
 */
export function isPendingPrincipalRequirement(r: Requirement): boolean {
  return (
    !r.resolved &&
    !isApprovedRequirement(r) &&
    !isRejectedRequirement(r) &&
    Boolean(
      r.needsPrincipalApproval ||
        r.needsApproval ||
        r.seniorApprovalRequired ||
        r.approvalStatus === "pending"
    )
  );
}

/**
 * Locked items cannot be ticked, unticked, edited, or removed by maintenance
 * or purchase staff: approved items are final, and items awaiting Principal
 * approval must stay untouched until the Principal decides.
 */
export function isRequirementLocked(r: Requirement): boolean {
  return isApprovedRequirement(r) || isPendingPrincipalRequirement(r);
}

export interface RequirementActor {
  uid: string;
  name: string;
}

export interface RequirementUpdateInput {
  item?: string;
  qty?: number;
  price?: number;
  needsApproval?: boolean;
  resolved?: boolean;
}

export interface RequirementUpdateResult {
  next: Requirement;
  routedToPrincipal: boolean;
  newlyResolved: boolean;
}

function routeToPrincipal(
  current: Requirement,
  item: string,
  qty: number,
  price: number,
  actor?: RequirementActor,
  now: string = new Date().toISOString()
): Requirement {
  const next: Requirement = {
    ...current,
    item,
    qty,
    price,
    needsApproval: true,
    needsPrincipalApproval: true,
    approvalStatus: "pending",
    seniorApprovalRequired: false,
    resolved: false,
    submittedBy: actor ? { uid: actor.uid, name: actor.name } : (current.submittedBy ?? current.addedBy),
    submittedAt: now,
  };
  delete next.rejectReason;
  delete next.rejectedBy;
  delete next.rejectedAt;
  delete next.approvalBy;
  delete next.approvalAt;
  return next;
}

/**
 * Compute the next state of a requirement for both direct ticks/unticks and
 * the requirement detail modal Save. Throws `RequirementError` (statusCode 400)
 * for invalid or locked operations.
 */
export function computeRequirementUpdate(
  current: Requirement,
  input: RequirementUpdateInput,
  limit: number = DEFAULT_CONFIG.purchaseApprovalLimit,
  actor?: RequirementActor,
  now: string = new Date().toISOString()
): RequirementUpdateResult {
  const isModalSave =
    input.item !== undefined ||
    input.qty !== undefined ||
    input.price !== undefined ||
    input.needsApproval !== undefined;

  if (isRequirementLocked(current)) {
    throw new RequirementError(
      isApprovedRequirement(current)
        ? "This requirement is already approved and cannot be changed."
        : "This requirement is awaiting Principal approval and cannot be ticked or edited yet.",
      400
    );
  }

  // Toggle-only: quick untick of a routine item (or instant tick when its
  // saved total is within the purchase approval limit).
  if (!isModalSave) {
    const resolved = Boolean(input.resolved);
    if (resolved && isRejectedRequirement(current)) {
      throw new RequirementError(
        "This requirement was rejected — open it to edit and resubmit for Principal approval.",
        400
      );
    }
    if (resolved && requirementTotal(current) > limit) {
      return {
        next: routeToPrincipal(
          current,
          current.item,
          roundMoney(current.qty ?? 1),
          roundMoney(current.price ?? 0),
          actor,
          now
        ),
        routedToPrincipal: true,
        newlyResolved: false,
      };
    }
    return {
      next: { ...current, resolved },
      routedToPrincipal: false,
      newlyResolved: resolved && !current.resolved,
    };
  }

  // Modal Save: item / qty / unit price / Approval checkbox.
  const item = (input.item !== undefined ? input.item : current.item).trim();
  if (item.length < 2) {
    throw new RequirementError("Item name must be at least 2 characters.", 400);
  }

  const rawQty = input.qty !== undefined ? input.qty : (current.qty ?? 1);
  if (!Number.isFinite(rawQty) || rawQty < 1) {
    throw new RequirementError("Quantity must be at least 1.", 400);
  }
  const qty = roundMoney(rawQty);

  const rawPrice = input.price !== undefined ? input.price : (current.price ?? 0);
  if (!Number.isFinite(rawPrice) || rawPrice < 0) {
    throw new RequirementError("Unit price cannot be negative.", 400);
  }
  const price = roundMoney(rawPrice);

  const wantsApproval =
    input.needsApproval !== undefined ? input.needsApproval : Boolean(current.needsApproval);
  const total = roundMoney(qty * price);
  const requiresPrincipal = wantsApproval || total > limit;

  if (requiresPrincipal) {
    return {
      next: routeToPrincipal(current, item, qty, price, actor, now),
      routedToPrincipal: true,
      newlyResolved: false,
    };
  }

  const targetResolved = input.resolved !== undefined ? Boolean(input.resolved) : true;
  const next: Requirement = {
    ...current,
    item,
    qty,
    price,
    needsApproval: false,
    needsPrincipalApproval: false,
    seniorApprovalRequired: false,
    resolved: targetResolved,
  };
  // Firestore Admin rejects `undefined` — delete optional keys instead.
  delete next.approvalStatus;
  delete next.rejectReason;
  delete next.rejectedBy;
  delete next.rejectedAt;
  delete next.approvalBy;
  delete next.approvalAt;
  delete next.submittedBy;
  delete next.submittedAt;

  return {
    next,
    routedToPrincipal: false,
    newlyResolved: targetResolved && !current.resolved,
  };
}
