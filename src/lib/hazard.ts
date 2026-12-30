import type { Issue } from "./types";

/** True when an issue carries a safety hazard — either persisted by safety
 *  auto-escalation (`escalation.safetyHazard`) or present in AI triage safety
 *  flags. Pure helper shared by server and client components (red borders). */
export function isHazardIssue(
  issue: Pick<Issue, "escalation" | "aiSuggestion">
): boolean {
  return Boolean(
    issue.escalation?.safetyHazard ||
      (Array.isArray(issue.aiSuggestion?.safetyFlags) &&
        issue.aiSuggestion.safetyFlags.some(Boolean))
  );
}
