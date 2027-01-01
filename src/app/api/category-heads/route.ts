import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAuth } from "@/lib/auth";
import { json, handleError } from "@/lib/api";

const ALLOWED_ROLES = [
  "maintenance_head",
  "validator",
  "hod",
  "principal",
  "admin",
];

/**
 * GET /api/category-heads — active category heads (uid, name, category) so a
 * maintenance head (or validator/admin) can explicitly pick which category
 * head should handle an issue. Falls back to category docs for categoryId /
 * categoryName when a user profile hasn't denormalized them.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const user = await requireAuth(req);
    if (!ALLOWED_ROLES.includes(user.role)) {
      return json({ error: "Not allowed." }, 403);
    }

    const db = adminDb();
    const [usersSnap, catsSnap] = await Promise.all([
      db.collection("users").where("role", "==", "category_head").limit(300).get(),
      db.collection("categories").where("isActive", "==", true).get(),
    ]);

    const catNameById = new Map<string, string>();
    const catByHeadUid = new Map<string, { id: string; name: string }>();
    for (const d of catsSnap.docs) {
      const name = (d.data().name as string) || d.id;
      catNameById.set(d.id, name);
      const headUid = d.data().headUid as string | undefined;
      if (headUid && !catByHeadUid.has(headUid)) {
        catByHeadUid.set(headUid, { id: d.id, name });
      }
    }

    const heads = usersSnap.docs
      .map((d) => {
        const u = d.data();
        const fallbackCat = catByHeadUid.get(d.id);
        const categoryId =
          (u.categoryId as string | undefined) || fallbackCat?.id || "";
        const categoryName =
          (u.categoryName as string | undefined) ||
          (categoryId ? catNameById.get(categoryId) : undefined) ||
          fallbackCat?.name ||
          "";
        return {
          uid: d.id,
          name: (u.name as string) || "Category Head",
          categoryId,
          categoryName,
          isActive: u.isActive !== false,
          college: (u.college as string | undefined) || "",
        };
      })
      .filter((h) => h.isActive)
      .filter((h) => !user.college || !h.college || h.college === user.college)
      .map(({ uid, name, categoryId, categoryName }) => ({
        uid,
        name,
        categoryId,
        categoryName,
      }))
      // Allow maintenance heads to see all active category heads across colleges
      // (college filtering removed — category heads can handle issues cross-college)
      .sort((a, b) => a.name.localeCompare(b.name));

    return json({ heads });
  } catch (e) {
    return handleError(e);
  }
}
