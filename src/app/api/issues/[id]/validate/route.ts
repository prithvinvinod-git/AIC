import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { resolveMaintenanceHead } from "@/lib/issueMachine";
import { runTransition } from "@/lib/transition";
import { parseBody, handleError } from "@/lib/api";

// Input schema for client body validation
const bodySchema = z.object({
  priority: z.number().int().min(1).max(5),
  categoryId: z.string().trim().min(1).optional(),
  note: z.string().max(1000).optional(),
});

/**
 * POST /api/issues/[id]/validate — Validator marks valid + sets priority and optional category.
 * P1/P2 escalates to leadership; P3–P5 is approved during validation and
 * routed straight to the scoped maintenance head without another approval.
 */
export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/issues/[id]/validate">
): Promise<NextResponse> {
  try {
    const { id } = await ctx.params;
    const body = await parseBody(req, bodySchema);

    // If categoryId provided, validate it exists and is active; pass denormalized fields via preParsed
    let preParsed: Record<string, unknown> = { ...body };
    if (body.categoryId) {
      const catSnap = await adminDb().doc(`categories/${body.categoryId}`).get();
      if (!catSnap.exists) {
        return NextResponse.json({ error: "Category not found." }, { status: 404 });
      }
      const cat = catSnap.data()!;
      if (cat.isActive === false) {
        return NextResponse.json({ error: "Category is not active." }, { status: 400 });
      }
      preParsed = {
        ...body,
        categoryName: cat.name,
        ...(cat.headUid ? { categoryHeadUid: cat.headUid } : {}),
      };
    }

    // Resolve the dispatch owner up front for routine issues. The transition
    // uses this UID to record the maintenance-head handoff atomically with the
    // P3–P5 validation; higher priorities remain in leadership approval.
    if (body.priority >= 3) {
      const issueSnap = await adminDb().doc(`issues/${id}`).get();
      if (issueSnap.exists) {
        const headUid = await resolveMaintenanceHead(adminDb(), issueSnap.data() ?? {});
        if (headUid) preParsed = { ...preParsed, maintenanceHeadUid: headUid };
      }
    }

    // Use bodySchema for validation; preParsed can have extra server-only fields
    return runTransition(req, id, bodySchema, "VALIDATED", preParsed);
  } catch (e) {
    return handleError(e);
  }
}
