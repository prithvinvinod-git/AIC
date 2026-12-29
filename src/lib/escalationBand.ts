import type { Role } from "./types";

export type EscalationBand = "principal" | "hod" | "validator" | "both";

/** Severity → approval band: P1 (critical) is decided by the Principal,
 *  P2 (high) by the HOD, and P3–P5 by the department validator. Unset/
 *  unknown priority keeps the legacy "any leadership approver" (validator
 *  included). */
export function escalationBand(
  priority: number | null | undefined,
  opts?: { safetyHazard?: boolean }
): EscalationBand {
  if (priority === 1) return "principal";
  // A safety hazard is never a validator-band item: even at P3-P5 (or with
  // the priority not yet stored) it goes to leadership. P2 hazard -> HOD;
  // P1 or unset/unknown hazard -> Principal (safe default for a hazard).
  if (opts?.safetyHazard) {
    return priority === 2 ? "hod" : "principal";
  }
  if (priority === 2) return "hod";
  if (priority !== null && priority !== undefined && priority >= 3 && priority <= 5)
    return "validator";
  return "both";
}

/** Roles allowed to approve/reject an ESCALATED issue at this severity.
 *  Exactly one band owner per severity (admin is always the override):
 *  P1 → Principal, P2 → HOD, P3–P5 → Dept Validator. Case "both" (unset
 *  priority / legacy) keeps hod + principal + validator. */
export function escalationApprovers(
  priority: number | null | undefined,
  opts?: { safetyHazard?: boolean }
): Role[] {
  const band = escalationBand(priority, opts);
  const leaders: Role[] =
    band === "principal"
      ? ["principal"]
      : band === "hod"
        ? ["hod"]
        : band === "validator"
          ? ["validator"]
        : ["hod", "principal", "validator"];
  return [...leaders, "admin"];
}

/** True when the given role may approve/reject an ESCALATED issue at this
 *  severity. "admin" is always the override (portal + system paths). */
export function canApproveEscalation(
  role: Role | undefined,
  priority: number | null | undefined,
  opts?: { safetyHazard?: boolean }
): boolean {
  if (!role || role === "admin") return true;
  const band = escalationBand(priority, opts);
  if (band === "principal") return role === "principal";
  if (band === "hod") return role === "hod";
  if (band === "validator") return role === "validator";
  return role === "hod" || role === "principal" || role === "validator";
}

/** Human label for the band's reviewer, e.g. for notification copy. */
export function escalationReviewerLabel(
  priority: number | null | undefined,
  opts?: { safetyHazard?: boolean }
): string {
  const band = escalationBand(priority, opts);
  return band === "principal"
    ? "Principal"
    : band === "hod"
      ? "HOD"
      : band === "validator"
        ? "Dept Validator"
        : "HOD/Principal";
}
