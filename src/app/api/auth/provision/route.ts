import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { json, parseBody, handleError } from "@/lib/api";
import {
  requireAdmin,
  requireUserManager,
  assertMayManageRole,
  assertPrincipalUserPatchAllowed,
} from "@/lib/auth";
import { clientIp, isRateLimited } from "@/lib/rateLimit";
import { adminUserCreateSchema, adminUserUpdateSchema } from "@/lib/schemas";
import { CATEGORY_SCOPED_ROLES, DEPARTMENT_SCOPED_ROLES, isValidDepartment } from "@/lib/constants";
import { invalidateServerCache } from "@/lib/serverCache";
import { capitalizeName } from "@/lib/format";
import type { Role } from "@/lib/types";

const db = adminDb();

/** Resolve a category's display name (denormalized onto the user + claims so
 *  client UIs don't need a second lookup to label someone's assignment). */
async function categoryNameOf(categoryId: string): Promise<string> {
  const snap = await db.doc(`categories/${categoryId}`).get();
  return snap.exists ? String(snap.data()?.name ?? "") : "";
}

/**
 * POST /api/auth/provision — create a user with a role + custom claim.
 * ADMIN or PRINCIPAL. Used by the admin panel; signup for reporters and
 * social sign-ins use the caller-own POST /api/auth/self-provision instead.
 * Admin only — principals may only enable/disable existing non-admin accounts.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const actor = await requireAdmin(req);
    // POST requires a college (adminUserCreateSchema) — every managed account
    // belongs to exactly one college. PATCH stays on the base schema so a
    // role-only edit may omit it.
    const body = await parseBody(req, adminUserCreateSchema);
    // Blocked before any Firebase write so a principal cannot mint an admin.
    assertMayManageRole(actor, body.role);

    // Server-side rate limiting — this is the only Next-route auth door
    // (login/signup talk to Firebase directly via the client SDK, which
    // already enforces its own too-many-requests throttling).
    const ip = clientIp(req);
    if (isRateLimited(`provision:ip:${ip}`, { limit: 30, windowMs: 60_000 })) {
      return NextResponse.json(
        { error: "Too many account requests from this device. Please try again later." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }
    if (body.email && isRateLimited(`provision:email:${body.email.toLowerCase()}`, { limit: 10, windowMs: 60 * 60 * 1000 })) {
      return NextResponse.json(
        { error: "Too many attempts for this email. Please try again later." },
        { status: 429, headers: { "Retry-After": "3600" } }
      );
    }

    const role: Role = body.role;
    const name = capitalizeName(body.name || "");
    const department = role === "principal" || role === "maintenance_head" ? "" : body.department;
    // Only category-scoped roles are assigned via category instead of department.
    const categoryScoped = (CATEGORY_SCOPED_ROLES as Role[]).includes(role);
    const categoryId = categoryScoped ? body.categoryId || "" : "";
    const categoryName = categoryScoped && categoryId ? await categoryNameOf(categoryId) : "";

    // Department-scoped roles (validator, hod) are useless without a
    // department — their queues would be empty.
    if ((DEPARTMENT_SCOPED_ROLES as Role[]).includes(role) && !department) {
      return json({ error: "Department is required for this role." }, 400);
    }
    // Department must belong to the assigned college (single-campus
    // identity — a Dental dept can't be assigned to Engineering).
    if (department && !isValidDepartment(body.college, department)) {
      return json({ error: "That department doesn't exist in the selected college." }, 400);
    }
    // Category-scoped roles are useless without a category.
    if (categoryScoped && !categoryId) {
      return json({ error: "Category is required for this role." }, 400);
    }

    let userRecord;
    if (body.uid) {
      userRecord = await adminAuth().getUser(body.uid);
    } else {
      try {
        userRecord = await adminAuth().createUser({
          email: body.email,
          password: body.password || "demo1234",
          displayName: name,
        });
      } catch (e) {
        const err = e as { code?: string };
        if (err.code === "auth/email-already-in-use") {
          userRecord = await adminAuth().getUserByEmail(body.email);
        } else {
          throw e;
        }
      }
    }

    await adminAuth().setCustomUserClaims(userRecord.uid, {
      role,
      portal: body.portal || null,
      department,
      college: body.college,
      categoryId: categoryScoped ? categoryId : null,
      categoryName: categoryScoped ? categoryName : null,
      requiresEmailVerification: body.requiresEmailVerification || null,
      name,
    });

    await db.doc(`users/${userRecord.uid}`).set(
      {
        name,
        email: body.email,
        role,
        portal: body.portal || "",
        college: body.college,
        department,
        ...(categoryScoped
          ? { categoryId, categoryName }
          : role === "maintenance_head"
            ? { categoryId: "", categoryName: "" }
            : {}),
        phone: body.phone || userRecord.phoneNumber || "",
        isActive: body.isActive,
        createdAt: new Date().toISOString(),
      },
      { merge: true }
    );

    // Category heads own a category; maintenance heads dispatch across all
    // categories in their college and select a category head per issue.
    if (role === "category_head" && categoryId) {
      await db.doc(`categories/${categoryId}`).update({ headUid: userRecord.uid });
    } else if (role === "maintenance_head") {
      const previousCategories = await db.collection("categories").where("headUid", "==", userRecord.uid).get();
      for (const category of previousCategories.docs) {
        await db.doc(`categories/${category.id}`).update({ headUid: "" });
      }
    }

    invalidateServerCache("api:admin:users");
    return json({ uid: userRecord.uid }, 201);
  } catch (e) {
    return handleError(e);
  }
}

/** PATCH /api/auth/provision — update role + claims for an existing user.
 *  ADMIN may edit all fields; PRINCIPAL may only toggle `isActive` on non-admin
 *  accounts (`assertPrincipalUserPatchAllowed` + `assertMayManageRole`). */
export async function PATCH(req: NextRequest): Promise<NextResponse> {
  try {
    const actor = await requireUserManager(req);
    if (isRateLimited(`provision:patch:ip:${clientIp(req)}`, { limit: 60, windowMs: 60_000 })) {
      return NextResponse.json(
        { error: "Too many requests from this device. Please try again later." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }
    const body = await parseBody(req, adminUserUpdateSchema);
    if (!body.uid) return json({ error: "uid is required." }, 400);
    assertPrincipalUserPatchAllowed(actor, body as Record<string, unknown>);

    // Reject an attempted promotion to admin before any user lookup or write.
    if (body.role) assertMayManageRole(actor, body.role);

    const [existing, userDoc] = await Promise.all([
      adminAuth().getUser(body.uid),
      db.doc(`users/${body.uid}`).get(),
    ]);
    const existingClaims = (existing.customClaims ?? {}) as Record<string, unknown>;
    const docRole = userDoc.exists ? (userDoc.data()?.role as Role | undefined) : undefined;
    const effRole: Role = (body.role ?? (existingClaims.role as Role) ?? docRole) as Role;
    // Re-checked against the EFFECTIVE role so a principal is also blocked from
    // editing or demoting an account that already holds admin.
    assertMayManageRole(actor, effRole);
    const name = body.name ? capitalizeName(body.name) : undefined;

    const updates: Record<string, unknown> = {};
    if (name) updates.displayName = name;
    if (body.password) {
      await adminAuth().updateUser(body.uid, { password: body.password });
    }
    if (name) await adminAuth().updateUser(body.uid, updates as never);
    const requiresEmailVerification =
      body.requiresEmailVerification !== undefined
        ? body.requiresEmailVerification
        : Boolean(existingClaims.requiresEmailVerification);
    // Principals and maintenance heads are college-scoped, never department-
    // scoped — role changes clear any previously set department.
    const department =
      effRole === "principal" || effRole === "maintenance_head"
        ? ""
        : body.department !== undefined
          ? body.department
          : (existingClaims.department as string) ?? "";
    if ((DEPARTMENT_SCOPED_ROLES as Role[]).includes(effRole) && !department) {
      return json({ error: "Department is required for this role." }, 400);
    }
    const categoryScoped = (CATEGORY_SCOPED_ROLES as Role[]).includes(effRole);
    const categoryId = categoryScoped
      ? body.categoryId !== undefined
        ? body.categoryId
        : (existingClaims.categoryId as string) || ""
      : "";
    const categoryName = categoryScoped && categoryId ? await categoryNameOf(categoryId) : "";
    const effCollege =
      body.college !== undefined ? body.college : (existingClaims.college as string) || "";
    // When the admin explicitly sets a department, it must belong to the
    // effective college. A role-only edit is never blocked by a legacy
    // mismatch, and the admin UI sends college+department together when it
    // re-homes a department-scoped user, so this can't dead-end.
    if (body.department && effCollege && !isValidDepartment(effCollege, body.department)) {
      return json({ error: "That department doesn't exist in the selected college." }, 400);
    }

    // Claims must be rewritten when college/department change too — not just
    // on role/category edits — otherwise the token's scoping goes stale.
    const roleChanged = body.role !== undefined;
    const categoryChanged =
      body.categoryId !== undefined ||
      (!categoryScoped && Boolean(existingClaims.categoryId || existingClaims.categoryName));
    const collegeChanged =
      body.college !== undefined && body.college !== ((existingClaims.college as string) || "");
    const departmentChanged =
      (body.department !== undefined && body.department !== department) ||
      (effRole === "maintenance_head" && Boolean(existingClaims.department));
    if (roleChanged || categoryChanged || collegeChanged || departmentChanged) {
      await adminAuth().setCustomUserClaims(body.uid, {
        role: effRole,
        portal: body.portal !== undefined ? body.portal : (existingClaims.portal as string) || null,
        department,
        college:
          body.college !== undefined
            ? body.college
            : (existingClaims.college as string) ?? null,
        categoryId: categoryScoped ? categoryId : null,
        categoryName: categoryScoped ? categoryName : null,
        requiresEmailVerification: requiresEmailVerification || null,
        name:
          name !== undefined
            ? name
            : ((existingClaims.name as string) || existing.displayName || ""),
      });

      // Only category heads own categories. A maintenance head is college-wide,
      // so remove any legacy category ownership left by older account setup.
      if (effRole === "category_head") {
        const prev = await db.collection("categories").where("headUid", "==", body.uid).get();
        for (const c of prev.docs) {
          if (c.id !== categoryId) await db.doc(`categories/${c.id}`).update({ headUid: "" });
        }
        if (categoryId) await db.doc(`categories/${categoryId}`).update({ headUid: body.uid });
      } else if (effRole === "maintenance_head" || roleChanged) {
        // Maintenance heads and users moved away from category-head role do not
        // own category defaults.
        const prev = await db.collection("categories").where("headUid", "==", body.uid).get();
        for (const c of prev.docs) {
          await db.doc(`categories/${c.id}`).update({ headUid: "" });
        }
      }
    }

    const userData: Record<string, unknown> = {};
    if (name !== undefined) userData.name = name;
    if (body.role !== undefined) userData.role = body.role;
    if (body.portal !== undefined) userData.portal = body.portal;
    if (body.college !== undefined) userData.college = body.college;
    if (body.department !== undefined) userData.department = body.department;
    if (effRole === "principal" || effRole === "maintenance_head") userData.department = "";
    if (categoryScoped) {
      userData.categoryId = categoryId;
      userData.categoryName = categoryName;
    } else if (effRole === "maintenance_head") {
      userData.categoryId = "";
      userData.categoryName = "";
    }
    if (body.phone !== undefined) userData.phone = body.phone;
    if (body.isActive !== undefined) userData.isActive = body.isActive;

    await db.doc(`users/${body.uid}`).set(userData, { merge: true });

    invalidateServerCache("api:admin:users");
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
