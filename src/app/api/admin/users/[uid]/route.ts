import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireUserManager } from "@/lib/auth";
import { json, handleError } from "@/lib/api";

const db = adminDb();

/** Normalise a createdAt value (ISO string, epoch ms, or Firestore Timestamp) to an ISO string. */
function toIso(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return new Date(v).toISOString();
  if (typeof v === "object") {
    const o = v as { toDate?: () => Date; seconds?: number; _seconds?: number };
    if (typeof o.toDate === "function") return o.toDate().toISOString();
    const secs = o.seconds ?? o._seconds;
    if (typeof secs === "number") return new Date(secs * 1000).toISOString();
  }
  return "";
}

/** GET /api/admin/users/[uid] — single user record (admin or principal).
 *  Backs the "currently holding this issue" popup on the issue page, which
 *  needs one person's name/email/mobile without listing every account. */
export async function GET(
  req: NextRequest,
  ctx: RouteContext<"/api/admin/users/[uid]">
): Promise<NextResponse> {
  try {
    await requireUserManager(req);
    const { uid } = await ctx.params;
    const snap = await db.doc(`users/${uid}`).get();
    if (!snap.exists) return json({ error: "User not found." }, 404);
    const { createdAt, ...rest } = snap.data() as Record<string, unknown>;
    return json({ user: { uid: snap.id, ...rest, createdAt: toIso(createdAt) } });
  } catch (e) {
    return handleError(e);
  }
}
