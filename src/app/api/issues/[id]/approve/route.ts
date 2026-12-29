import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { runTransition } from "@/lib/transition";
import { resolveMaintenanceHead } from "@/lib/issueMachine";
import { parseBody, handleError } from "@/lib/api";

const schema = z.object({
  priority: z.number().int().min(1).max(5).optional(),
  note: z.string().optional(),
});

/**
 * POST /api/issues/[id]/approve — severity-band approver confirms or
 * revises severity (P1 → Principal, P2 → HOD, P3–P5 → Dept Validator;
 * admin always). On approval the issue goes DIRECTLY to the specific
 * maintenance head: resolve that head up-front (same pattern as
 * /validate) and pass their uid so the machine cascades APPROVED -> ROUTED
 * in one transaction and notifies the head immediately.
 */
export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/issues/[id]/approve">
): Promise<NextResponse> {
  const { id } = await ctx.params;
  try {
    const body = await parseBody(req, schema);
    const preParsed: Record<string, unknown> = { ...body };
    const issueSnap = await adminDb().doc(`issues/${id}`).get();
    if (issueSnap.exists) {
      const headId = await resolveMaintenanceHead(adminDb(), issueSnap.data() ?? {});
      if (headId) preParsed.maintenanceHeadUid = headId;
    }
    return runTransition(req, id, schema, "APPROVED", preParsed);
  } catch (e) {
    return handleError(e);
  }
}
