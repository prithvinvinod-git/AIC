import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { runTransition } from "@/lib/transition";
import { resolveMaintenanceHead } from "@/lib/issueMachine";
import { json, parseBody, handleError } from "@/lib/api";

const schema = z.object({
  categoryId: z.string().optional(),
  categoryHeadUid: z.string().optional(),
  to: z.enum(["ROUTED", "PENDING_ASSIGN"]).optional().default("PENDING_ASSIGN"),
  note: z.string().optional(),
});

/**
 * POST /api/issues/[id]/forward — Routes an issue toward the maintenance chain.
 *
 * `to: "ROUTED"`        — validator/approver sends an APPROVED issue to the
 *                         department maintenance head for dispatch.
 * `to: "PENDING_ASSIGN"` — maintenance head forwards a ROUTED issue to a
 *                         chosen category head (optionally overriding the
 *                         category/head suggested by AI or prior reviewers)
 *                         for worker assignment.
 *
 * Category/head uids are resolved and validated here and passed into the
 * machine so the transition writes the denormalized routing fields
 * transactionally.
 */
export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/issues/[id]/forward">
): Promise<NextResponse> {
  try {
    const { id } = await ctx.params;
    const body = await parseBody(req, schema);
    const preParsed: Record<string, unknown> = { ...body };

    const db = adminDb();
    const issueSnap = await db.doc(`issues/${id}`).get();
    if (!issueSnap.exists) return json({ error: "Issue not found." }, 404);
    const issue = issueSnap.data()!;

    if (body.to === "ROUTED") {
      const headId = await resolveMaintenanceHead(db, issue);
      if (headId) preParsed.maintenanceHeadUid = headId;
      if (body.categoryId) {
        const catSnap = await db.doc(`categories/${body.categoryId}`).get();
        if (catSnap.exists && catSnap.data()?.name) {
          preParsed.categoryName = catSnap.data()!.name;
        }
      }
    } else {
      let headUid = body.categoryHeadUid?.trim() || "";
      let headData: Record<string, unknown> | null = null;

      // Explicit category-head override: verify it's a real, active category
      // head (and not in another college when college scope is known).
      if (headUid) {
        const headSnap = await db.doc(`users/${headUid}`).get();
        if (!headSnap.exists || headSnap.data()?.role !== "category_head") {
          return json({ error: "Selected user is not a category head." }, 400);
        }
        headData = headSnap.data()!;
        if (headData.isActive === false) {
          return json({ error: "Selected category head is inactive." }, 400);
        }
        if (
          issue.college &&
          headData.college &&
          issue.college !== headData.college
        ) {
          return json(
            { error: "Selected category head belongs to another college." },
            400
          );
        }
      }

      // Prefer an explicit categoryId; when overriding by person alone, use
      // that person's category before falling back to the existing routing.
      const categoryId =
        body.categoryId ||
        (headData?.categoryId as string | undefined) ||
        issue.routing?.categoryId ||
        "";

      if (!categoryId && !headUid) {
        return json(
          { error: "Choose a category or category head to forward this issue." },
          400
        );
      }

      let categoryName =
        (headData?.categoryName as string | undefined) ||
        issue.routing?.categoryName ||
        categoryId;

      if (categoryId) {
        const catSnap = await db.doc(`categories/${categoryId}`).get();
        if (catSnap.exists) {
          categoryName = (catSnap.data()?.name as string) || categoryName || categoryId;
          if (!headUid && catSnap.data()?.headUid) {
            headUid = catSnap.data()!.headUid as string;
          }
        } else if (!categoryName) {
          categoryName = categoryId;
        }
        preParsed.categoryId = categoryId;
        preParsed.categoryName = categoryName || categoryId;
      }

      if (headUid) preParsed.categoryHeadUid = headUid;
    }

    return runTransition(req, id, schema, body.to, preParsed);
  } catch (e) {
    return handleError(e);
  }
}
