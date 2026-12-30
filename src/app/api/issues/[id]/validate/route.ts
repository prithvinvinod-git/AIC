import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runTransition } from "@/lib/transition";
import { parseBody, handleError } from "@/lib/api";

const schema = z.object({
  priority: z.number().int().min(1).max(5),
  note: z.string().optional(),
});

/**
 * POST /api/issues/[id]/validate — Validator marks valid + sets priority.
 * The machine moves it to ESCALATED on the priority band owner (P1 → Principal,
 * P2 → HOD, P3–P5 → Dept Validator). Approving there (/approve) routes it to
 * the maintenance head; rejecting (/reject) requires a reason.
 */
export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/issues/[id]/validate">
): Promise<NextResponse> {
  try {
    const { id } = await ctx.params;
    const body = await parseBody(req, schema);

    return runTransition(req, id, schema, "VALIDATED", { ...body });
  } catch (e) {
    return handleError(e);
  }
}
