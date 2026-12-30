import { NextRequest, NextResponse } from "next/server";
import { adminDb, adminAuth } from "@/lib/firebaseAdmin";
import { requireUserManager } from "@/lib/auth";
import { json, parseBody, handleError } from "@/lib/api";
import { categoryUpdateSchema } from "@/lib/schemas";
import { invalidateServerCache } from "@/lib/serverCache";

const db = adminDb();

function invalidateCategoryCaches() {
  invalidateServerCache("api:admin:categories");
  invalidateServerCache("api:categories");
}

/** PATCH /api/admin/categories/[id] — update a category (partial, no default injection). */
export async function PATCH(
  req: NextRequest,
  ctx: RouteContext<"/api/admin/categories/[id]">
): Promise<NextResponse> {
  try {
    await requireUserManager(req);
    const { id } = await ctx.params;
    const body = await parseBody(req, categoryUpdateSchema);
    const update = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
    if (Object.keys(update).length > 0) {
      const ref = db.doc(`categories/${id}`);
      const snap = await ref.get();
      if (!snap.exists) return json({ error: "Category not found." }, 404);
      const prevName = snap.data()?.name as string | undefined;
      await ref.update(update);

      // Keep denormalized users.categoryName (and token claims) in sync on rename.
      if (typeof update.name === "string" && update.name !== prevName) {
        const usersSnap = await db.collection("users").where("categoryId", "==", id).get();
        await Promise.all(
          usersSnap.docs.map(async (u) => {
            await u.ref.set({ categoryName: update.name }, { merge: true });
            try {
              const authUser = await adminAuth().getUser(u.id);
              if (authUser.customClaims?.categoryName) {
                await adminAuth().setCustomUserClaims(u.id, {
                  ...authUser.customClaims,
                  categoryName: update.name,
                });
              }
            } catch {
              // Ignore missing auth accounts for legacy profiles.
            }
          })
        );
        invalidateServerCache("api:admin:users");
      }
    }
    invalidateCategoryCaches();
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}

/** DELETE /api/admin/categories/[id] — permanently delete a category and clear
 *  references to it (users' categoryId/categoryName and auth custom claims).
 *  For reversible deactivation use PATCH `{ isActive: false }` instead. */
export async function DELETE(
  req: NextRequest,
  ctx: RouteContext<"/api/admin/categories/[id]">
): Promise<NextResponse> {
  try {
    await requireUserManager(req);
    const { id } = await ctx.params;
    const ref = db.doc(`categories/${id}`);
    const snap = await ref.get();
    if (!snap.exists) return json({ error: "Category not found." }, 404);

    const usersSnap = await db.collection("users").where("categoryId", "==", id).get();
    await Promise.all(
      usersSnap.docs.map(async (u) => {
        await u.ref.set({ categoryId: "", categoryName: "" }, { merge: true });
        try {
          const authUser = await adminAuth().getUser(u.id);
          const claims = authUser.customClaims || {};
          if (claims.categoryId === id || claims.categoryName) {
            await adminAuth().setCustomUserClaims(u.id, {
              ...claims,
              categoryId: null,
              categoryName: null,
            });
          }
        } catch {
          // Auth user may not exist for legacy/firestore-only profiles — doc cleanup still stands.
        }
      })
    );

    await ref.delete();
    invalidateCategoryCaches();
    invalidateServerCache("api:admin:users");
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
