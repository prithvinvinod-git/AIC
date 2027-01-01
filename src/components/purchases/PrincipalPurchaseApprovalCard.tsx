"use client";

import { useRouter } from "next/navigation";
import type { Issue } from "@/lib/types";
import { StatusBadge, PriorityBadge } from "@/components/ui/Badge";
import { RequirementStatusBadge } from "@/components/issues/RequirementStatusBadge";
import { RequirementApprovalControls } from "@/components/purchases/RequirementApprovalControls";
import { isPendingPrincipalRequirement, requirementTotal } from "@/lib/requirements";
import { formatDateTime } from "@/lib/format";
import { isHazardIssue } from "@/lib/hazard";

const inr = (n: number) =>
  `₹${(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** Principal home / approvals card listing requirements awaiting Principal sign-off. */
export function PrincipalPurchaseApprovalCard({
  issue,
  onAction,
}: {
  issue: Issue;
  onAction: () => void;
}) {
  const router = useRouter();
  const pending = (issue.requirements ?? []).filter(isPendingPrincipalRequirement);

  return (
    <div className={`card${isHazardIssue(issue) ? " card-hazard" : ""}`}>
      <button
        type="button"
        className="flex w-full flex-col gap-2 text-left"
        onClick={() => router.push(`/issues/${issue.id}`)}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-slate">{issue.issueNo}</p>
            <h3 className="truncate font-display text-base font-medium text-graphite">{issue.title}</h3>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <PriorityBadge priority={issue.priority} />
            <StatusBadge status={issue.status} />
          </div>
        </div>
        <p className="line-clamp-2 text-sm text-slate">{issue.description}</p>
        <div className="flex flex-wrap gap-2 text-xs text-slate">
          {issue.routing?.categoryName && (
            <span className="tag tag-outline">{issue.routing.categoryName}</span>
          )}
          <span className="tag tag-outline">{issue.location.name}</span>
          <span className="tag tag-outline">{issue.department}</span>
        </div>
      </button>

      <ul className="mt-4 flex flex-col gap-3 border-t border-silver pt-4">
        {pending.map((r) => (
          <li key={r.id ?? r.item} className="rounded-xl bg-paper p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-graphite">
                  {r.item} <span className="text-slate">×{r.qty}</span>
                </p>
                <p className="mt-0.5 text-xs text-slate">
                  Total <span className="font-semibold text-graphite">{inr(requirementTotal(r))}</span>
                  {r.price != null && r.price > 0 ? ` · ${inr(r.price)}/unit` : ""}
                  {r.submittedBy?.name ? ` · submitted by ${r.submittedBy.name}` : ""}
                  {r.submittedAt ? ` · ${formatDateTime(r.submittedAt)}` : ""}
                </p>
              </div>
              <RequirementStatusBadge requirement={r} />
            </div>
            <RequirementApprovalControls issueId={issue.id ?? ""} requirement={r} onDone={onAction} />
          </li>
        ))}
      </ul>
    </div>
  );
}
