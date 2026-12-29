"use client";

import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Modal } from "@/components/ui/Modal";
import { Loading } from "@/components/ui/States";
import { useActionError } from "@/components/ui/Toast";
import { api } from "@/lib/clientApi";
import { escalationReviewerLabel } from "@/lib/escalationBand";
import { ROLE_LABEL } from "@/lib/constants";
import type { AppUser, Issue, Role } from "@/lib/types";

export interface CurrentHolder {
  /** Display label, e.g. "Maintenance", "Category Head", "Dept Validator". */
  label: string;
  /** Role(s) that currently hold the issue (for the pill tooltip). */
  roles: Role[];
  /** Specific person holding it, when routing denormalizes one. */
  uid?: string;
  /** Name snapshot on the issue doc, when available. */
  name?: string;
  /** Extra context shown in the popup header, e.g. "Electrical team". */
  detail?: string;
}

/**
 * Who currently holds an issue, derived from its status + routing — the same
 * roles the state machine allows to act next:
 * - NEW → Dept Validator (triage)
 * - ESCALATED → the severity band's approver (P1 Principal · P2 HOD · P3–P5 Validator)
 * - ROUTED → the specific Maintenance Head it was routed to
 * - PENDING_ASSIGN → Category Head (or Maintenance Head when unassigned back)
 * - ASSIGNED / ONGOING / PENDING → assigned Maintenance staff
 * - COMPLETED → Category Head (verify/send-back)
 * - VERIFIED → Reporter (feedback/close); REJECTED / CLOSED → nobody
 */
export function currentHolder(issue: Issue): CurrentHolder | null {
  switch (issue.status) {
    case "NEW":
      return { label: "Dept Validator", roles: ["validator"] };
    case "VALIDATED":
      return { label: "Dept Validator", roles: ["validator"] };
    case "ESCALATED": {
      const label = escalationReviewerLabel(issue.priority);
      const roles: Role[] =
        label === "Principal"
          ? ["principal"]
          : label === "HOD"
            ? ["hod"]
            : label === "Dept Validator"
              ? ["validator"]
              : ["hod", "principal", "validator"];
      return { label, roles };
    }
    case "APPROVED":
      return { label: "Dept Validator", roles: ["validator"], detail: "Awaiting dispatch" };
    case "ROUTED":
      return {
        label: "Maintenance Head",
        roles: ["maintenance_head"],
        uid: issue.routing?.maintenanceHeadUid,
        detail: issue.routing?.categoryName || undefined,
      };
    case "PENDING_ASSIGN":
      return {
        label: "Category Head",
        roles: ["category_head"],
        uid: issue.routing?.categoryHeadUid,
        detail: issue.routing?.categoryName || undefined,
      };
    case "ASSIGNED":
    case "ONGOING":
    case "PENDING": {
      const staff = issue.routing?.staff ?? [];
      const first = staff[0];
      return {
        label: "Maintenance",
        roles: ["maintenance"],
        uid: first?.uid,
        name: first?.name,
        detail:
          staff.length > 1
            ? `${staff.length} staff assigned`
            : issue.routing?.categoryName || undefined,
      };
    }
    case "COMPLETED":
      return {
        label: "Category Head",
        roles: ["category_head"],
        uid: issue.routing?.categoryHeadUid,
        detail: issue.routing?.categoryName || undefined,
      };
    case "VERIFIED":
      return {
        label: "Reporter",
        roles: ["reporter"],
        uid: issue.reporter?.uid,
        name: issue.reporter?.name,
        detail: "Feedback & close",
      };
    case "INSPECTED":
      return { label: "Category Head", roles: ["category_head"], uid: issue.routing?.categoryHeadUid };
    case "REJECTED":
    case "CLOSED":
      return null;
    default:
      return null;
  }
}

interface HolderUser {
  uid: string;
  name: string;
  email: string;
  role: Role;
  phone?: string;
  college?: string;
  department?: string;
  categoryId?: string;
  categoryName?: string;
  isActive?: boolean;
}

function UserDetailPopup({
  holder,
  issue,
  onClose,
}: {
  holder: CurrentHolder;
  issue: Issue;
  onClose: () => void;
}) {
  const { showError } = useActionError();
  const [user, setUser] = useState<HolderUser | AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  // Fetch the actual account behind the holder (admin/principal only route).
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        if (holder.uid) {
          const res = await api<{ user: HolderUser }>(
            `/api/admin/users/${encodeURIComponent(holder.uid)}`
          );
          if (!cancelled) setUser(res.user);
        } else if (holder.roles.length === 1) {
          const res = await api<{ users: HolderUser[] }>(
            `/api/admin/users?role=${encodeURIComponent(holder.roles[0])}`
          );
          const pool = res.users ?? [];
          const match =
            pool.find((u) => u.uid === holder.uid) ??
            pool.find((u) =>
              holder.label === "Dept Validator"
                ? u.department && issue.department && u.department === issue.department
                : holder.label === "Category Head" || holder.label === "Maintenance Head"
                  ? u.categoryId && issue.routing?.categoryId && u.categoryId === issue.routing.categoryId
                  : false
            ) ??
            pool.find((u) => u.name && holder.name && u.name === holder.name);
          if (!cancelled) setUser(match ?? null);
        }
      } catch (e) {
        if (!cancelled) showError(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Runs once when the popup opens; holder/issue are fixed for this mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const displayName = user?.name || holder.name || holder.label;
  const roleLabel = user?.role ? ROLE_LABEL[user.role] : holder.label;

  return (
    <Modal open onClose={onClose} title={displayName}>
      <div className="space-y-3">
        <p className="flex flex-wrap items-center gap-2">
          <span className="tag bg-accent-soft text-accent">{roleLabel}</span>
          {holder.detail && <span className="text-xs text-slate">{holder.detail}</span>}
          {user?.isActive === false && (
            <span className="tag bg-danger-soft text-danger">Inactive</span>
          )}
        </p>
        {loading ? (
          <Loading label="Loading user details…" />
        ) : user ? (
          <dl className="space-y-2.5 text-sm">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate">Email</dt>
              <dd className="mt-0.5 break-all text-graphite">
                {user.email ? (
                  <a className="text-accent hover:underline" href={`mailto:${user.email}`}>
                    {user.email}
                  </a>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate">Mobile</dt>
              <dd className="mt-0.5 text-graphite">
                {user.phone ? (
                  <a className="text-accent hover:underline" href={`tel:${user.phone}`}>
                    {user.phone}
                  </a>
                ) : (
                  "Not provided"
                )}
              </dd>
            </div>
            {(user.department || user.categoryName || user.college) && (
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate">
                  {user.categoryName ? "Category" : "Department"}
                </dt>
                <dd className="mt-0.5 text-graphite">
                  {[user.categoryName || user.department, user.college].filter(Boolean).join(" · ") || "—"}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate">Currently holding</dt>
              <dd className="mt-0.5 text-graphite">
                {issue.issueNo} — {issue.title}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-slate">
            {holder.uid
              ? "This user's account details couldn't be loaded. They may have been removed."
              : holder.name
                ? `${holder.name} is assigned to this issue, but their account details couldn't be loaded.`
                : `No specific ${holder.label} is assigned yet — this issue is with the ${holder.label} queue.`}
          </p>
        )}
        <div className="flex justify-end pt-1">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Pill showing which role currently holds the issue. Admins (and Principals)
 * can click it to open a small popup with that user's name, email and mobile.
 * Other roles see the pill as a plain label.
 */
export function CurrentHolderPill({ issue }: { issue: Issue }) {
  const { claims } = useAuth();
  const [open, setOpen] = useState(false);
  const holder = currentHolder(issue);
  if (!holder) return null;

  const canViewUser = claims?.role === "admin" || claims?.role === "principal";
  const text = holder.name ? `${holder.label} · ${holder.name}` : holder.label;
  const title = canViewUser
    ? `Currently with ${text} — click to view user details`
    : `Currently with ${text}`;

  if (!canViewUser) {
    return (
      <span className="tag tag-outline" title={title} aria-label={title}>
        <UserRound className="h-3 w-3" aria-hidden /> {text}
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        className="tag tag-outline cursor-pointer transition-colors hover:border-accent hover:text-accent"
        title={title}
        aria-label={title}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <UserRound className="h-3 w-3" aria-hidden /> {text}
      </button>
      {open && <UserDetailPopup holder={holder} issue={issue} onClose={() => setOpen(false)} />}
    </>
  );
}
