import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAuth } from "@/lib/auth";
import { json, parseBody, handleError } from "@/lib/api";
import { isRateLimited } from "@/lib/rateLimit";
import { seniorRejectRequirementSchema } from "@/lib/schemas";
import { notify, notifyRole } from "@/lib/notifications";
import { pendingCount, seniorPendingCount } from "@/lib/purchase";
import {
  RequirementError,
  isApprovedRequirement,
  isPendingPrincipalRequirement,
} from "@/lib/requirements";
import type { Issue, Requirement, Role } from "@/lib/types";

const ALLOWED_ROLES: Role[] = ["principal", "admin"];

/** POST /api/issues/[id]/requirements/[reqId]/principal-reject — Principal/Admin rejects a requirement. */
export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/issues/[id]/requirements/[reqId]/principal-reject">
): Promise<NextResponse> {
  try {
    const { id, reqId } = await ctx.params;
    const user = await requireAuth(req);
    if (!ALLOWED_ROLES.includes(user.role)) {
      return json({ error: "Not allowed." }, 403);
    }
    if (isRateLimited(`req-principal-reject:${user.uid}`, { limit: 40, windowMs: 60_000 })) {
      return NextResponse.json(
        { error: "Too many requests. Please slow down and try again." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }
    const body = await parseBody(req, seniorRejectRequirementSchema);

    const db = adminDb();
    const ref = db.doc(`issues/${id}`);
    const now = new Date().toISOString();

    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new RequirementError("Issue not found.", 404);
      const data = snap.data() as Issue;
      if (data.status === "CLOSED") {
        throw new RequirementError("This issue is closed — purchases can no longer be rejected.", 400);
      }
      const requirements: Requirement[] = Array.isArray(data.requirements) ? [...data.requirements] : [];
      const idx = requirements.findIndex((r) => r.id === reqId);
      if (idx === -1) throw new RequirementError("Requirement not found.", 404);

      const current = requirements[idx];
      if (isApprovedRequirement(current) || current.resolved) {
        throw new RequirementError("This requirement was already approved.", 400);
      }
      if (!isPendingPrincipalRequirement(current)) {
        throw new RequirementError("This item was not submitted for Principal approval.", 400);
      }

      const rejected: Requirement = {
        ...current,
        // Keep `price` so the worker's resubmit modal pre-fills the last quote.
        needsApproval: true,
        approvalStatus: "rejected",
        resolved: false,
        rejectReason: body.reason,
        rejectedBy: { uid: user.uid, name: user.name },
        rejectedAt: now,
        needsPrincipalApproval: false,
        seniorApprovalRequired: false,
      };
      delete rejected.approvalBy;
      delete rejected.approvalAt;
      delete rejected.submittedBy;
      delete rejected.submittedAt;
      requirements[idx] = rejected;

      tx.update(ref, {
        requirements,
        pendingPurchaseCount: pendingCount(requirements),
        pendingSeniorApprovalCount: seniorPendingCount(requirements),
        updatedAt: now,
      });

      return { rejected, issue: data };
    });

    const { rejected: rejectedReq, issue: rejectedIssue } = result;
    const recipientUids = [
      ...(rejectedIssue.routing?.staff?.map((s) => s.uid) || []),
      rejectedIssue.reporter?.uid,
    ].filter(Boolean) as string[];
    void Promise.allSettled(
      recipientUids.map((uid) =>
        notify(uid, {
          type: "purchase",
          title: "Requirement rejected",
          body: `Rejected ${rejectedReq.item} ×${rejectedReq.qty} — ${body.reason}`,
          link: `/issues/${id}`,
        })
      )
    );
    void notifyRole(
      ["purchase"],
      {
        type: "purchase",
        title: "Requirement rejected by Principal",
        body: `Principal rejected ${rejectedReq.item} ×${rejectedReq.qty} — ${body.reason}`,
        link: `/issues/${id}`,
      },
      rejectedIssue.college
    );

    return json({ ok: true, requirement: result.rejected });
  } catch (e) {
    return handleError(e);
  }
}
