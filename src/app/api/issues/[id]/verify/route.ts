import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runTransition } from "@/lib/transition";

const schema = z.object({
  verdict: z.string().min(2, "Add a short verification note.").optional(),
  note: z.string().optional(),
});

/**
 * POST /api/issues/[id]/verify — Category head marks a stranded INSPECTED
 * issue VERIFIED (legacy repair path). The modern flow cascades
 * COMPLETED -> INSPECTED -> VERIFIED inside /inspect, so this endpoint
 * exists for docs already resting at INSPECTED. It was missing while the
 * UI's VerifyPanel could call it — that 404 surfaced as a toast error.
 */
export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/issues/[id]/verify">
): Promise<NextResponse> {
  const { id } = await ctx.params;
  return runTransition(req, id, schema, "VERIFIED");
}
