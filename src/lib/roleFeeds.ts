import type { Issue, Role } from "@/lib/types";
import { canApproveEscalation } from "@/lib/escalationBand";
import { isPendingPrincipalRequirement } from "@/lib/requirements";

export const MAX_RECENT = 3;
export const OPEN_JOB_STATUSES = ["ASSIGNED", "ONGOING", "PENDING"];

export interface IssuesQueryParams {
  status?: string;
  mine?: boolean;
  pendingPrincipal?: boolean;
  approvalQueue?: boolean;
}

export interface RoleFeed {
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  maxItems?: number;
  params?: IssuesQueryParams;
  pick?: (issues: Issue[]) => Issue[];
  emptyTitle: string;
  emptyBody: string;
}

function byNewest(a: Issue, b: Issue): number {
  return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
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
        title: "To validate & approve",
        subtitle: `Reports to validate, escalations in your band, and approved work to route${department ? ` · ${department}` : ""}.`,
        ctaLabel: "Open board",
        ctaHref: "/board",
        maxItems: 6,
        params: {},
        pick: (issues) => {
          const rank = (i: Issue) =>
            i.status === "ESCALATED" ? 0 : i.status === "NEW" ? 1 : 2;
          return issues
            .filter(
              (i) =>
                (i.status === "ESCALATED" && canApproveEscalation("validator", i.priority)) ||
                i.status === "NEW" ||
                i.status === "APPROVED"
            )
            .sort((a, b) => rank(a) - rank(b) || byNewest(a, b));
        },
        emptyTitle: "Nothing waiting for you",
        emptyBody: "New reports to validate, escalations to approve, and approved issues to route will appear here.",
      };
    case "hod":
      return {
        title: "Escalations to approve",
        subtitle: "High-severity (P2) escalations awaiting your approval.",
        ctaLabel: "Open approvals",
        ctaHref: "/approvals",
        params: { status: "ESCALATED" },
        maxItems: 6,
        emptyTitle: "No escalations pending",
        emptyBody: "High-severity (P2) issues will flow here from department validation.",
        pick: (issues) =>
          issues.filter((i) => canApproveEscalation("hod", i.priority)),
      };
    case "principal":
      return {
        title: "Awaiting your approval",
        subtitle: "Critical (P1) escalations and purchase requirements awaiting your sign-off.",
        ctaLabel: "Approvals",
        ctaHref: "/approvals",
        params: { approvalQueue: true },
        maxItems: 6,
        pick: (issues) =>
          issues.filter(
            (i) =>
              (i.status === "ESCALATED" && canApproveEscalation("principal", i.priority)) ||
              (i.requirements ?? []).some(isPendingPrincipalRequirement)
          ),
        emptyTitle: "Approval queue is clear",
        emptyBody: "Critical (P1) escalations and flagged or over-limit purchase requirements will appear here.",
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
        subtitle: "Latest validated work across your college awaiting dispatch.",
        ctaLabel: "Dispatch",
        ctaHref: "/dispatch",
        params: { status: "ROUTED" },
        emptyTitle: "Nothing to dispatch",
        emptyBody: "Approved issues routed to you will land here for you to forward to a category head.",
        pick: (issues) => issues.filter((i) => ["ROUTED"].includes(i.status)),
      };
    case "category_head":
      return {
        title: "To assign & verify",
        subtitle: `Jobs to assign and completed jobs awaiting your verification${department ? ` · ${department}` : ""}.`,
        ctaLabel: "Open dispatch",
        ctaHref: "/dispatch",
        maxItems: 6,
        // Do NOT pass status=PENDING_ASSIGN here — the server filters by status
        // before `pick` runs, which hid completed jobs waiting to be verified.
        params: {},
        pick: (issues) => {
          const rank = (i: Issue) => (i.status === "PENDING_ASSIGN" ? 1 : 0);
          return issues
            .filter((i) => ["PENDING_ASSIGN", "COMPLETED", "INSPECTED"].includes(i.status))
            .sort((a, b) => rank(a) - rank(b) || byNewest(a, b));
        },
        emptyTitle: "Nothing to assign or verify",
        emptyBody: "Forwarded jobs to assign and completed jobs to verify will appear here.",
      };
    case "purchase":
      return {
        title: "Purchase requirements",
        subtitle: "Routine requirements and approved items to purchase and mark fulfilled.",
        ctaLabel: "Open purchases",
        ctaHref: "/purchase",
        emptyTitle: "No open requirements",
        emptyBody: "Requirements added to jobs will appear here for fulfillment. Approvals are handled by the Principal.",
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
