"use client";

import { getClientAuth } from "@/lib/firebase";
import { api } from "@/lib/clientApi";
import { capitalizeName } from "@/lib/format";

/**
 * Claim an already-signed-in Auth user (e.g. a fresh Google sign-in) as a
 * reporter: writes the Firestore user doc + custom claims if no role exists.
 * Also syncs authenticated contact details into Firestore for provisioned users.
 */
export async function ensureReporterProvisioned(opts?: {
  college?: string;
  department?: string;
}): Promise<void> {
  const user = getClientAuth().currentUser;
  if (!user) return;
  const email = user.email || "";
  const phone = user.phoneNumber || "";
  // Fresh token so the server sees the just-signed-in session; bounded so a
  // stalled token refresh can never hang the sign-in UI.
  const token = await Promise.race([
    user.getIdTokenResult(true),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("token-timeout")), 10_000)
    ),
  ]);
  if (token.claims.role) {
    // Already provisioned — mirror a verified phone number when available.
    if (email || phone) {
      await api(
        "/api/profile",
        { method: "PATCH", body: JSON.stringify({ ...(email ? { email } : {}), ...(phone ? { phone } : {}) }) },
        { fromQueue: true }
      ).catch(() => {});
    }
    return;
  }
  // fromQueue: provisioning is part of sign-in itself, not an offline-able
  // mutation — it must hit the network now and surface real errors instead
  // of being buffered in the write queue behind IndexedDB.
  await api(
    "/api/auth/self-provision",
    {
      method: "POST",
      body: JSON.stringify({
        name: capitalizeName(user.displayName || user.email || "User"),
        email,
        // Leave college/department empty unless the caller passed them — the
        // mandatory onboarding modal will collect them from the user.
        college: opts?.college || "",
        department: opts?.department || "",
      }),
    },
    { fromQueue: true }
  );
}
