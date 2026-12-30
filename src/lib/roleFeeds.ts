import type { Issue, Role } from "@/lib/types";
import { canApproveEscalation } from "@/lib/escalationBand";

export const MAX_RECENT = 3;
export const OPEN_JOB_STATUSES = ["ASSIGNED", "ONGOING", "PENDING"];

export interface RoleFeed {
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  params?: { status?: string; mine?: boolean };
  pick?: (issues: Issue[]) => Issue[];
  emptyTitle: string;
  emptyBody: string;
}

/** What the dashboard's "latest issues" card shows for each active role. */
export function feedFor(role: Role, department?: string): RoleFeed {
  switch (role) {
    case "reporter":
      return {
        title: "Your recent issues",
        subtitle: `The latest ${MAX_RECENT} you have reported.`,
        ctaLabel: "My issues",
        ctaHref: "/dashboard",
        params: { mine: true },
        emptyTitle: "Nothing reported by you yet",
        emptyBody: "Report your first maintenance issue and follow it to closure.",
      };
    case "validator":
      return {
        title: "Escalations to approve",
        subtitle: `P3–P5 issues from ${department || "your department"} awaiting your approval.`,
        ctaLabel: "Open approvals",
        ctaHref: "/approvals",
        params: { status: "ESCALATED" },
        emptyTitle: "No escalations pending",
        emptyBody: "Validated P3–P5 issues from your department will appear here for your approval.",
        pick: (issues) =>
          issues.filter((i) => canApproveEscalation("validator", i.priority)),
      };
    case "hod":
      return {
        title: "Escalations to approve",
        subtitle: "High-severity (P2) issues awaiting your approval.",
        ctaLabel: "Open approvals",
        ctaHref: "/approvals",
        params: { status: "ESCALATED" },
        emptyTitle: "No escalations pending",
        emptyBody: "High-severity issues will flow here from department validation.",
        pick: (issues) =>
          issues.filter((i) => canApproveEscalation("hod", i.priority)),
      };
    case "principal":
      return {
        title: "Awaiting your approval",
        subtitle: "Critical (P1) issues escalated for your sign-off.",
        ctaLabel: "Approvals",
        ctaHref: "/approvals",
        params: { status: "ESCALATED" },
        emptyTitle: "Approval queue is clear",
        emptyBody: "Critical issues will appear here once escalated by department validators.",
        pick: (issues) =>
          issues.filter((i) => canApproveEscalation("principal", i.priority)),
      };
    case "maintenance":
      return {
        title: "Your team's jobs",
        subtitle: "Latest open jobs assigned to your team.",
        ctaLabel: "Jobs",
        ctaHref: "/jobs",
        emptyTitle: "No open jobs",
        emptyBody: "Jobs assigned to your team will appear here as they come in.",
        pick: (issues) => issues.filter((i) => OPEN_JOB_STATUSES.includes(i.status)),
      };
    case "maintenance_head":
      return {
        title: "Issues to dispatch",
        subtitle: `Latest validated work from ${department || "your department"} awaiting your dispatch.`,
        ctaLabel: "Dispatch",
        ctaHref: "/dispatch",
        params: { status: "ROUTED" },
        emptyTitle: "Nothing to dispatch",
        emptyBody: "Approved issues routed to you will land here for you to forward to a category head.",
        pick: (issues) => issues.filter((i) => ["ROUTED"].includes(i.status)),
      };
    case "category_head":
      return {
        title: "Jobs to assign",
        subtitle: `Latest forwarded jobs awaiting your team assignment${department ? ` in ${department}` : ""}.`,
        ctaLabel: "Assign",
        ctaHref: "/dispatch",
        params: { status: "PENDING_ASSIGN" },
        emptyTitle: "Nothing to assign",
        emptyBody: "Forwarded issues will land here for you to assign a team and workers.",
        pick: (issues) => issues.filter((i) => ["PENDING_ASSIGN", "COMPLETED"].includes(i.status)),
      };
    case "purchase":
      return {
        title: "Purchase approvals",
        subtitle: "Latest requirements waiting for price confirmation.",
        ctaLabel: "Purchases",
        ctaHref: "/purchase",
        emptyTitle: "No purchase requests",
        emptyBody: "Approval-flagged requirements added by maintenance teams will appear here.",
      };
    default:
      return {
        title: "Latest campus issues",
        subtitle: "Most recent reports across all departments.",
        ctaLabel: "Issue history",
        ctaHref: "/issue-history",
        emptyTitle: "No issues yet",
        emptyBody: "New reports across campus will appear here.",
      };
  }
}
