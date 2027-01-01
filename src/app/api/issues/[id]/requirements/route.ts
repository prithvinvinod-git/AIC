import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAuth } from "@/lib/auth";
import { json, parseBody, handleError } from "@/lib/api";
import { isRateLimited } from "@/lib/rateLimit";
import { requirementSchema } from "@/lib/schemas";
import { notifyRole } from "@/lib/notifications";
import { pendingCount, seniorPendingCount, loadPurchaseLimit } from "@/lib/purchase";
import { RequirementError, requirementTotal, roundMoney } from "@/lib/requirements";
import type { Issue, Requirement } from "@/lib/types";

const ALLOWED_ROLES = ["maintenance", "purchase", "admin"];

/** POST /api/issues/[id]/requirements — log a requirements entry. */
export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/issues/[id]/requirements">
): Promise<NextResponse> {
  try {
    const { id } = await ctx.params;
    const user = await requireAuth(req);
    if (!ALLOWED_ROLES.includes(user.role)) {
      return json({ error: "Only maintenance staff and purchase team can log requirements." }, 403);
    }
    if (isRateLimited(`requirements:${user.uid}`, { limit: 40, windowMs: 60_000 })) {
      return NextResponse.json(
        { error: "Too many requests. Please slow down and try again." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }
    const body = await parseBody(req, requirementSchema);

    const db = adminDb();
    const ref = db.doc(`issues/${id}`);
    const limit = await loadPurchaseLimit(db);

    const qty = roundMoney(body.qty || 1);
    const price = body.price !== undefined ? roundMoney(body.price) : undefined;
    const overLimit = price !== undefined && roundMoney(qty * price) > limit;
    const needsPrincipal = body.needsApproval || overLimit;
    const now = new Date().toISOString();

    const requirement: Requirement = {
      id: db.collection("ids").doc().id,
      item: body.item.trim(),
      qty,
      needsApproval: needsPrincipal,
      resolved: needsPrincipal ? false : Boolean(body.resolved),
      addedBy: { uid: user.uid, name: user.name },
      at: now,
    };
    if (price !== undefined) requirement.price = price;
    if (needsPrincipal) {
      requirement.approvalStatus = "pending";
      requirement.needsPrincipalApproval = true;
      requirement.submittedBy = { uid: user.uid, name: user.name };
      requirement.submittedAt = now;
    }

    let issueCollege: string | undefined;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new RequirementError("Issue not found.", 404);
      const data = snap.data() as Issue;
      if (data.status === "CLOSED") {
        throw new RequirementError("This issue is closed — requirements can no longer be added.", 400);
      }
      issueCollege = data.college;
      const updated = [...(data.requirements || []), requirement];
      tx.update(ref, {
        requirements: updated,
        pendingPurchaseCount: pendingCount(updated),
        pendingSeniorApprovalCount: seniorPendingCount(updated),
        updatedAt: now,
      });
    });

    // Approval-flagged / over-limit requirements go to Principal; routine
    // requirements go to the purchase team so they can track fulfillment.
    if (needsPrincipal) {
      void notifyRole(
        ["principal", "admin"],
        {
          type: "purchase",
          title: "Principal approval needed for requirement",
          body: `Approval requested for ${requirement.item} ×${requirement.qty}${
            price !== undefined ? ` (total ₹${requirementTotal(requirement)})` : ""
          }.`,
          link: `/issues/${id}`,
        },
        issueCollege
      );
    } else if (user.role === "maintenance" || user.role === "purchase") {
      void notifyRole(
        ["purchase"],
        {
          type: "purchase",
          title: "Routine requirement needs fulfillment",
          body: `${requirement.item} ×${requirement.qty} was added to an issue and is waiting to be marked fulfilled.`,
          link: `/issues/${id}`,
        },
        issueCollege
      );
    }

    return json({ requirement }, 201);
  } catch (e) {
    return handleError(e);
  }
}
