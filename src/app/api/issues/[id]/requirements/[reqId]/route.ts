import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAuth } from "@/lib/auth";
import { json, parseBody, handleError } from "@/lib/api";
import { updateRequirementSchema } from "@/lib/schemas";
import { notifyRole } from "@/lib/notifications";
import { pendingCount, seniorPendingCount, loadPurchaseLimit, writePurchaseRecord } from "@/lib/purchase";
import {
  RequirementError,
  computeRequirementUpdate,
  isRequirementLocked,
  requirementTotal,
} from "@/lib/requirements";
import type { Issue, Requirement } from "@/lib/types";

const ALLOWED_ROLES = ["maintenance", "purchase", "admin"];

/**
 * PATCH /api/issues/[id]/requirements/[reqId]
 * - `{ resolved }` alone: instant tick/untick of unlocked routine items.
 * - Full modal save (`item`, `qty`, `price`, `needsApproval`, `resolved`):
 *   saves details and marks resolved — unless Approval is checked or the
 *   total exceeds `purchaseApprovalLimit`, which routes to Principal approval.
 * Both maintenance (workers) and purchase team use this exact path.
 */
export async function PATCH(
  req: NextRequest,
  ctx: RouteContext<"/api/issues/[id]/requirements/[reqId]">
): Promise<NextResponse> {
  try {
    const { id, reqId } = await ctx.params;
    const user = await requireAuth(req);
    if (!ALLOWED_ROLES.includes(user.role)) {
      return json({ error: "Not allowed." }, 403);
    }

    const body = await parseBody(req, updateRequirementSchema);
    const db = adminDb();
    const ref = db.doc(`issues/${id}`);
    const now = new Date().toISOString();
    const limit = await loadPurchaseLimit(db);

    let issueCollege: string | undefined;
    let updatedNext: Requirement | null = null;
    let routedToPrincipal = false;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new RequirementError("Issue not found.", 404);
      const data = { ...(snap.data() as Issue), id: snap.id };
      if (data.status === "CLOSED") {
        throw new RequirementError("This issue is closed — requirements can no longer be modified.", 400);
      }
      issueCollege = data.college;
      const requirements: Requirement[] = Array.isArray(data.requirements) ? [...data.requirements] : [];
      const idx = requirements.findIndex((r) => r.id === reqId);
      if (idx === -1) throw new RequirementError("Requirement not found.", 404);

      const current = requirements[idx];
      const result = computeRequirementUpdate(
        current,
        body,
        limit,
        { uid: user.uid, name: user.name },
        now
      );
      const next = result.next;
      requirements[idx] = next;
      updatedNext = next;
      routedToPrincipal = result.routedToPrincipal;

      if (result.newlyResolved && (next.price ?? 0) > 0) {
        writePurchaseRecord(tx, data, next, { uid: user.uid, name: user.name }, "purchase");
      }

      tx.update(ref, {
        requirements,
        pendingPurchaseCount: pendingCount(requirements),
        pendingSeniorApprovalCount: seniorPendingCount(requirements),
        updatedAt: now,
      });
    });

    const saved = updatedNext as Requirement | null;
    if (routedToPrincipal && saved) {
      void notifyRole(
        ["principal", "admin"],
        {
          type: "purchase",
          title: "Requirement needs your approval",
          body: `${saved.item} ×${saved.qty} (₹${requirementTotal(saved)}) ${
            saved.needsApproval ? "flagged for approval or exceeds" : "exceeds"
          } the purchase limit — awaiting your decision.`,
          link: `/issues/${id}`,
        },
        issueCollege
      );
    }

    return json({ ok: true, needsPrincipalApproval: routedToPrincipal, requirement: saved });
  } catch (e) {
    return handleError(e);
  }
}

/** DELETE /api/issues/[id]/requirements/[reqId] — remove a routine or rejected requirement. */
export async function DELETE(
  req: NextRequest,
  ctx: RouteContext<"/api/issues/[id]/requirements/[reqId]">
): Promise<NextResponse> {
  try {
    const { id, reqId } = await ctx.params;
    const user = await requireAuth(req);
    if (!ALLOWED_ROLES.includes(user.role)) {
      return json({ error: "Not allowed." }, 403);
    }

    const db = adminDb();
    const ref = db.doc(`issues/${id}`);
    const now = new Date().toISOString();

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new RequirementError("Issue not found.", 404);
      const data = snap.data() as Issue;
      if (user.role === "maintenance" && !(data.routing?.staff || []).some((s) => s.uid === user.uid)) {
        throw new RequirementError("Only the assigned maintenance staff can remove requirements.", 403);
      }
      if (data.status === "CLOSED") {
        throw new RequirementError("This issue is closed — requirements can no longer be modified.", 400);
      }
      const requirements: Requirement[] = Array.isArray(data.requirements) ? [...data.requirements] : [];
      const idx = requirements.findIndex((r) => r.id === reqId);
      if (idx === -1) throw new RequirementError("Requirement not found.", 404);
      if (isRequirementLocked(requirements[idx])) {
        throw new RequirementError(
          "Approved requirements or items awaiting Principal approval cannot be removed.",
          400
        );
      }
      requirements.splice(idx, 1);

      tx.update(ref, {
        requirements,
        pendingPurchaseCount: pendingCount(requirements),
        pendingSeniorApprovalCount: seniorPendingCount(requirements),
        updatedAt: now,
      });
    });

    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
