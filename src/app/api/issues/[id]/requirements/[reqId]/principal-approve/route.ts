import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAuth } from "@/lib/auth";
import { json, handleError } from "@/lib/api";
import { isRateLimited } from "@/lib/rateLimit";
import { approveRequirementSchema } from "@/lib/schemas";
import { notify, notifyRole } from "@/lib/notifications";
import { pendingCount, seniorPendingCount, writePurchaseRecord } from "@/lib/purchase";
import {
  RequirementError,
  isApprovedRequirement,
  isPendingPrincipalRequirement,
  isRejectedRequirement,
  roundMoney,
} from "@/lib/requirements";
import type { Issue, Requirement, Role } from "@/lib/types";

const ALLOWED_ROLES: Role[] = ["principal", "admin"];

/** POST /api/issues/[id]/requirements/[reqId]/principal-approve — Principal/Admin finalizes a requirement approval. */
export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/issues/[id]/requirements/[reqId]/principal-approve">
): Promise<NextResponse> {
  try {
    const { id, reqId } = await ctx.params;
    const user = await requireAuth(req);
    if (!ALLOWED_ROLES.includes(user.role)) {
      return json({ error: "Not allowed." }, 403);
    }
    if (isRateLimited(`req-principal-approve:${user.uid}`, { limit: 40, windowMs: 60_000 })) {
      return NextResponse.json(
        { error: "Too many requests. Please slow down and try again." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    // Body is optional ({} or { price }); tolerate an empty body too.
    let raw: unknown = {};
    try {
      raw = await req.json();
    } catch {
      raw = {};
    }
    const parsed = approveRequirementSchema.partial().safeParse(raw ?? {});
    if (!parsed.success) {
      throw new RequirementError("Unit price must be a non-negative number.", 400);
    }
    const body = parsed.data;

    const db = adminDb();
    const ref = db.doc(`issues/${id}`);
    const now = new Date().toISOString();

    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new RequirementError("Issue not found.", 404);
      const data = { ...(snap.data() as Issue), id: snap.id };
      if (data.status === "CLOSED") {
        throw new RequirementError("This issue is closed — purchases can no longer be approved.", 400);
      }
      const requirements: Requirement[] = Array.isArray(data.requirements) ? [...data.requirements] : [];
      const idx = requirements.findIndex((r) => r.id === reqId);
      if (idx === -1) throw new RequirementError("Requirement not found.", 404);

      const current = requirements[idx];
      if (isApprovedRequirement(current) || current.resolved) {
        throw new RequirementError("This requirement was already approved.", 400);
      }
      if (isRejectedRequirement(current)) {
        throw new RequirementError(
          "This requirement was rejected — it must be resubmitted before it can be approved.",
          400
        );
      }
      if (!isPendingPrincipalRequirement(current)) {
        throw new RequirementError("This item was not submitted for Principal approval.", 400);
      }

      const price = roundMoney(body.price !== undefined ? body.price : (current.price ?? 0));
      const approved: Requirement = {
        ...current,
        price,
        needsApproval: false,
        approvalStatus: "approved",
        resolved: true,
        approvalBy: { uid: user.uid, name: user.name },
        approvalAt: now,
        needsPrincipalApproval: false,
        seniorApprovalRequired: false,
      };
      delete approved.rejectReason;
      delete approved.rejectedBy;
      delete approved.rejectedAt;
      requirements[idx] = approved;

      writePurchaseRecord(tx, data, approved, { uid: user.uid, name: user.name }, "principal");

      tx.update(ref, {
        requirements,
        pendingPurchaseCount: pendingCount(requirements),
        pendingSeniorApprovalCount: seniorPendingCount(requirements),
        updatedAt: now,
      });

      return { approved, issue: data };
    });

    const { approved: approvedReq, issue: approvedIssue } = result;
    const recipientUids = [
      ...(approvedIssue.routing?.staff?.map((s) => s.uid) || []),
      approvedIssue.reporter?.uid,
    ].filter(Boolean) as string[];
    void Promise.allSettled(
      recipientUids.map((uid) =>
        notify(uid, {
          type: "purchase",
          title: "Purchase approved",
          body: `Approved ${approvedReq.item} ×${approvedReq.qty} at ₹${approvedReq.price ?? 0}/unit by ${user.name}.`,
          link: `/issues/${id}`,
        })
      )
    );
    void notifyRole(
      ["purchase"],
      {
        type: "purchase",
        title: "Requirement approved by Principal",
        body: `Principal approved ${approvedReq.item} ×${approvedReq.qty} at ₹${approvedReq.price ?? 0}/unit — ready for purchase.`,
        link: `/issues/${id}`,
      },
      approvedIssue.college
    );

    return json({ ok: true, requirement: result.approved });
  } catch (e) {
    return handleError(e);
  }
}
