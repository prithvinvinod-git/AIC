import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireUserManager } from "@/lib/auth";
import { json, parseBody, handleError } from "@/lib/api";
import { teamUpdateSchema } from "@/lib/schemas";
import { invalidateServerCache } from "@/lib/serverCache";

const db = adminDb();

function invalidateTeamCaches() {
  invalidateServerCache("api:admin:teams");
  invalidateServerCache("api:teams");
}

/** PATCH /api/admin/teams/[id] — update a team (partial, no default injection). */
export async function PATCH(
  req: NextRequest,
  ctx: RouteContext<"/api/admin/teams/[id]">
): Promise<NextResponse> {
  try {
    await requireUserManager(req);
    const { id } = await ctx.params;
    const body = await parseBody(req, teamUpdateSchema);
    const update = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
    if (Object.keys(update).length > 0) {
      const ref = db.doc(`teams/${id}`);
      const snap = await ref.get();
      if (!snap.exists) return json({ error: "Team not found." }, 404);
      await ref.update(update);
    }
    invalidateTeamCaches();
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}

/** DELETE /api/admin/teams/[id] — permanently delete a team and clear category
 *  defaultTeamId references. For reversible deactivation use PATCH `{ isActive: false }`. */
export async function DELETE(
  req: NextRequest,
  ctx: RouteContext<"/api/admin/teams/[id]">
): Promise<NextResponse> {
  try {
    await requireUserManager(req);
    const { id } = await ctx.params;
    const ref = db.doc(`teams/${id}`);
    const snap = await ref.get();
    if (!snap.exists) return json({ error: "Team not found." }, 404);

    const catSnap = await db.collection("categories").where("defaultTeamId", "==", id).get();
    if (!catSnap.empty) {
      const batch = db.batch();
      for (const doc of catSnap.docs) batch.update(doc.ref, { defaultTeamId: "" });
      await batch.commit();
    }

    await ref.delete();
    invalidateTeamCaches();
    invalidateServerCache("api:admin:categories");
    invalidateServerCache("api:categories");
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
