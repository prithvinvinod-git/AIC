"use client";

import type { Requirement } from "@/lib/types";
import {
  isApprovedRequirement,
  isPendingPrincipalRequirement,
  isRejectedRequirement,
  requirementTotal,
} from "@/lib/requirements";

const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString("en-IN")}`;

export function RequirementStatusBadge({ requirement: r }: { requirement: Requirement }) {
  if (isApprovedRequirement(r)) {
    return (
      <span
        className="shrink-0 rounded bg-success-soft px-1.5 py-0.5 text-[10px] font-medium text-success"
        title={r.approvalBy?.name ? `Approved by ${r.approvalBy.name}` : "Approved"}
      >
        Approved · {inr(requirementTotal(r))}
      </span>
    );
  }
  if (isRejectedRequirement(r)) {
    return (
      <span
        className="shrink-0 rounded bg-danger-soft px-1.5 py-0.5 text-[10px] font-medium text-danger"
        title={r.rejectReason || "Rejected"}
      >
        Rejected
      </span>
    );
  }
  if (isPendingPrincipalRequirement(r)) {
    return (
      <span className="shrink-0 rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-medium text-warning">
        Awaiting Principal approval
      </span>
    );
  }
  if (r.resolved) {
    return (
      <span className="shrink-0 rounded bg-success-soft px-1.5 py-0.5 text-[10px] font-medium text-success">
        Resolved
      </span>
    );
  }
  return <span className="shrink-0 rounded bg-paper px-1.5 py-0.5 text-[10px] font-medium text-slate">Open</span>;
}
