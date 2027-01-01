"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import type { Issue, Requirement, TeamWithMembers } from "@/lib/types";
import { api } from "@/lib/clientApi";
import { useAuth } from "@/components/auth/AuthProvider";
import { useActionError } from "@/components/ui/Toast";
import { RequirementCheck } from "@/components/issues/RequirementCheck";
import RequirementDetailModal from "@/components/issues/RequirementDetailModal";
import { RequirementStatusBadge } from "@/components/issues/RequirementStatusBadge";
import { RequirementApprovalControls } from "@/components/purchases/RequirementApprovalControls";
import { useOptimisticRequirements } from "@/hooks/useOptimisticRequirements";
import { usePurchaseLimit } from "@/hooks/usePurchaseLimit";
import {
  isPendingPrincipalRequirement,
  isRejectedRequirement,
  isRequirementLocked,
} from "@/lib/requirements";
import { canApproveEscalation } from "@/lib/escalationBand";
import {
  CategoryHeadPickerFields,
  useCategoryHeadPicker,
} from "@/components/issues/CategoryHeadPicker";
import { PRIORITY_LABEL } from "@/lib/constants";
import { useValidatorTriage } from "@/components/issues/useValidatorTriage";

interface Props {
  issue: Issue;
  onChanged: () => void;
}

export function IssueActions({ issue, onChanged }: Props) {
  const { claims } = useAuth();
  const { showError, errorEl } = useActionError();
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (path: string, body: unknown) => {
      setBusy(true);
      try {
        await api(path, { method: "POST", body: JSON.stringify(body) });
        onChanged();
      } catch (e) {
        showError(e);
      } finally {
        setBusy(false);
      }
    },
    [onChanged, showError]
  );

  if (!claims) return null;
  const role = claims.role;

  if (role === "validator" && issue.status === "NEW") {
    return <ValidatorActions issue={issue} onChanged={onChanged} />;
  }

  if (role === "validator") {
    if (issue.status === "VALIDATED") {
      return (
        <div className="flex flex-col gap-4">
          <AssignPanel issue={issue} onChanged={onChanged} />
          <div className="card">
            <p className="text-sm text-slate">This legacy validated issue is awaiting routing to the maintenance chain.</p>
            <button
              className="btn btn-ghost btn-sm mt-3"
              disabled={busy}
              onClick={() => void run(`/api/issues/${issue.id}/escalate`, { note: "Escalated." })}
            >
              {busy ? "Escalating…" : "Escalate again"}
            </button>
            {errorEl}
          </div>
        </div>
      );
    }
    if (issue.status === "ESCALATED") {
      // Bands above the validator rest with leadership — show an honest
      // waiting state instead of a dead end. P3–P5 (and unset-priority
      // legacy) may be decided by this validator; the band check below
      // renders the approve panel for those.
      if (!canApproveEscalation("validator", issue.priority)) {
        return (
          <div className="card">
            <p className="text-sm text-slate">
              {issue.priority === 1
                ? "This critical issue is awaiting Principal approval."
                : "This high-severity issue is awaiting HOD approval."}{" "}
              Once approved it goes directly to the maintenance head.
            </p>
          </div>
        );
      }
    }
    if (["APPROVED", "PENDING"].includes(issue.status)) {
      return (
        <div className="flex flex-col gap-4">
          <ForwardPanel
            issue={issue}
            onChanged={onChanged}
            to={issue.status === "APPROVED" ? "ROUTED" : "PENDING_ASSIGN"}
          />
          <AssignPanel issue={issue} onChanged={onChanged} />
        </div>
      );
    }
  }

  // Band approvers (P1 → Principal, P2 → HOD, P3–P5 → Validator) decide an
  // ESCALATED issue through EscalationCard, which the detail page renders
  // above this component (approve → maintenance head, or reject with reason).
  if (role === "maintenance") {
    if (issue.status === "ASSIGNED") {
      return <AssignedActions issue={issue} onChanged={onChanged} />;
    }
    if (issue.status === "ONGOING") {
      return <MaintenanceComplete issue={issue} onChanged={onChanged} />;
    }
    if (issue.status === "COMPLETED") {
      return (
        <div className="card">
          <p className="text-sm text-warning">Awaiting in-site verification by your category head.</p>
        </div>
      );
    }
    if (issue.status === "INSPECTED") {
      return (
        <div className="card">
          <p className="text-sm text-success">
            In-site verified by {issue.inspection?.inspectedBy.name || "the category head"} — awaiting reporter review.
          </p>
        </div>
      );
    }
    if (issue.status === "VERIFIED" && issue.verification) {
      return (
        <div className="card">
          <p className="text-sm text-success">Verified by {issue.verification.verifiedBy.name}.</p>
          {issue.verification.note && <p className="mt-1 text-sm text-slate">{issue.verification.note}</p>}
        </div>
      );
    }
  }

  if (role === "maintenance_head") {
    // Maintenance head only forwards ROUTED work to the category head.
    // Assignment (team + workers) is the category head's job — the server
    // rejects it for maintenance_head — and once forwarded, the issue sits
    // in PENDING_ASSIGN with the category head, so no forward button remains.
    if (issue.status === "ROUTED") {
      return <ForwardPanel issue={issue} onChanged={onChanged} />;
    }
    if (issue.status === "PENDING_ASSIGN") {
      return (
        <div className="card">
          <p className="text-sm text-slate">
            Forwarded to the category head — they will assign a team and workers.
          </p>
        </div>
      );
    }
  }

  if (role === "category_head") {
    if (issue.status === "PENDING_ASSIGN") return <AssignPanel issue={issue} onChanged={onChanged} />;
    if (issue.status === "COMPLETED") {
      return (
        <VerifyPanel
          issue={issue}
          onChanged={onChanged}
          to="INSPECTED"
          title="In-site verification"
          verifyLabel="Verify"
        />
      );
    }
  }

  return null;
}

function ValidatorActions({ issue, onChanged }: { issue: Issue; onChanged: () => void }) {
  const {
    categories,
    priority,
    setPriority,
    categoryId,
    setCategoryId,
    aiSuggestion,
    loading: categoriesLoading,
  } = useValidatorTriage(issue);

  const [rejectReason, setRejectReason] = useState("");
  const [busy, setBusy] = useState(false);
  const { showError, errorEl } = useActionError();

  const act = useCallback(
    async (kind: "validate" | "reject") => {
      setBusy(true);
      try {
        if (kind === "validate") {
          await api(`/api/issues/${issue.id}/validate`, {
            method: "POST",
            body: JSON.stringify({ priority: Number(priority), categoryId: categoryId || undefined }),
          });
        } else {
          await api(`/api/issues/${issue.id}/reject`, { method: "POST", body: JSON.stringify({ rejectionReason: rejectReason }) });
        }
        onChanged();
      } catch (e) {
        showError(e);
      } finally {
        setBusy(false);
      }
    },
    [issue.id, priority, categoryId, rejectReason, onChanged, showError]
  );

  return (
    <div className="card flex flex-col gap-3">
      <p className="font-medium text-graphite">Validate this issue</p>
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
        <div className="flex shrink-0 items-center gap-2">
          <label className="label mb-0 whitespace-nowrap" htmlFor="prio">
            Priority
          </label>
          <select id="prio" className="input" value={priority} onChange={(e) => setPriority(e.target.value)}>
            {[1, 2, 3, 4, 5].map((p) => (
              <option key={p} value={p}>
                P{p} ({PRIORITY_LABEL[p as keyof typeof PRIORITY_LABEL]})
              </option>
            ))}
          </select>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <label className="label mb-0 whitespace-nowrap" htmlFor="cat">
            Category
          </label>
          <select id="cat" className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} disabled={categoriesLoading || categories.length === 0}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {aiSuggestion?.category && aiSuggestion.category !== issue.routing?.categoryName && (
            <span className="text-xs text-accent ml-1">(AI: {aiSuggestion.category})</span>
          )}
        </div>
        <button className="btn btn-primary" disabled={busy} onClick={() => void act("validate")}>
          {busy
            ? "Validating…"
            : Number(priority) <= 2
              ? "Validate & send for approval"
              : "Validate & route to maintenance head"}
        </button>
        <input
          className="input flex-1"
          placeholder="Rejection reason (min 3 chars)"
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
        />
        <button className="btn btn-danger" disabled={busy || rejectReason.trim().length < 3} onClick={() => void act("reject")}>
          Reject
        </button>
      </div>
      {errorEl}
    </div>
  );
}

function VerifyPanel({
  issue,
  onChanged,
  to,
  title = "Verify completion",
  verifyLabel = "Verify",
  placeholder = "Verification note",
}: {
  issue: Issue;
  onChanged: () => void;
  to: "INSPECTED" | "VERIFIED";
  title?: string;
  verifyLabel?: string;
  placeholder?: string;
}) {
  const [verdict, setVerdict] = useState("");
  const [sendBack, setSendBack] = useState("");
  const [busy, setBusy] = useState(false);
  const { showError, errorEl } = useActionError();

  const act = useCallback(
    async (kind: "verify" | "sendback") => {
      setBusy(true);
      try {
        if (kind === "verify") {
          const endpoint = to === "INSPECTED" ? "inspect" : "verify";
          await api(`/api/issues/${issue.id}/${endpoint}`, {
            method: "POST",
            body: JSON.stringify({ verdict: verdict || "Verified." }),
          });
        } else {
          await api(`/api/issues/${issue.id}/sendback`, { method: "POST", body: JSON.stringify({ sendBackReason: sendBack }) });
        }
        onChanged();
      } catch (e) {
        showError(e);
      } finally {
        setBusy(false);
      }
    },
    [issue.id, verdict, sendBack, to, onChanged, showError]
  );

  return (
    <div className="card">
      <p className="font-medium text-graphite">{title}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <input className="input flex-1" placeholder={placeholder} value={verdict} onChange={(e) => setVerdict(e.target.value)} />
        <input className="input flex-1" placeholder="Send-back reason" value={sendBack} onChange={(e) => setSendBack(e.target.value)} />
        <div className="flex gap-2">
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void act("verify")}>
            {busy ? "Saving…" : verifyLabel}
          </button>
          <button className="btn btn-ghost btn-sm" disabled={busy || sendBack.trim().length < 3} onClick={() => void act("sendback")}>
            Send back
          </button>
        </div>
      </div>
      {errorEl}
    </div>
  );
}

function MaintenanceComplete({ issue, onChanged }: { issue: Issue; onChanged: () => void }) {
  const [report, setReport] = useState("");
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockReason, setBlockReason] = useState("");
  const [busy, setBusy] = useState(false);
  const { showError, errorEl } = useActionError();
  const unresolvedApproval = (issue.requirements ?? []).filter(isPendingPrincipalRequirement).length;

  const complete = useCallback(async () => {
    setBusy(true);
    try {
      await api(`/api/issues/${issue.id}/complete`, {
        method: "POST",
        body: JSON.stringify({ note: report }),
      });
      onChanged();
    } catch (e) {
      showError(e);
      setBusy(false);
    }
  }, [issue.id, report, onChanged, showError]);

  const block = useCallback(async () => {
    setBusy(true);
    try {
      await api(`/api/issues/${issue.id}/pending`, {
        method: "POST",
        body: JSON.stringify({ note: blockReason }),
      });
      onChanged();
    } catch (e) {
      showError(e);
      setBusy(false);
    }
  }, [issue.id, blockReason, onChanged, showError]);

  return (
    <div className="card flex flex-col gap-3">
      <p className="font-medium text-graphite">Complete this job</p>
      <textarea
        value={report}
        onChange={(e) => setReport(e.target.value)}
        className="input resize-none"
        rows={3}
        minLength={5}
        placeholder="Closure report: what was fixed and how… (required)"
      />
      {unresolvedApproval > 0 && (
        <p className="text-xs text-warning">
          {unresolvedApproval} requirement(s) awaiting Principal approval — the job can&apos;t be completed until the
          Principal approves them.
        </p>
      )}
      <div className="flex gap-2">
        <button
          className="btn btn-primary btn-sm"
          disabled={busy || report.trim().length < 5}
          onClick={() => void complete()}
        >
          {busy ? "Submitting…" : "Submit & complete"}
        </button>
        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setBlockOpen((v) => !v)}>
          Set blocked
        </button>
      </div>
      {blockOpen && (
        <form
          className="flex flex-col gap-2 rounded-xl bg-paper p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void block();
          }}
        >
          <label className="label">Blocker reason</label>
          <input
            className="input"
            required
            minLength={3}
            value={blockReason}
            placeholder="Awaiting parts / permission…"
            onChange={(e) => setBlockReason(e.target.value)}
          />
          <div className="flex gap-2">
            <button type="submit" className="btn btn-ghost btn-sm" disabled={busy}>
              {busy ? "Setting blocked…" : "Confirm blocked"}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setBlockOpen(false);
                setBlockReason("");
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {errorEl}
    </div>
  );
}

function AssignedActions({ issue, onChanged }: { issue: Issue; onChanged: () => void }) {
  const [blockOpen, setBlockOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const { showError, errorEl } = useActionError();

  const run = useCallback(
    async (path: string, body: unknown) => {
      setBusy(true);
      try {
        await api(path, { method: "POST", body: JSON.stringify(body) });
        onChanged();
      } catch (e) {
        showError(e);
        setBusy(false);
      }
    },
    [onChanged, showError]
  );

  return (
    <div className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={() => void run(`/api/issues/${issue.id}/status`, { to: "ONGOING", note: "Work started." })}
        >
          {busy ? "Starting…" : "Start job"}
        </button>
        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setBlockOpen((v) => !v)}>
          Set blocked
        </button>
        {errorEl}
      </div>
      {blockOpen && (
        <form
          className="flex flex-col gap-2 rounded-xl bg-paper p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(`/api/issues/${issue.id}/pending`, { note: reason });
          }}
        >
          <label className="label">Blocker reason</label>
          <input
            className="input"
            required
            minLength={3}
            value={reason}
            placeholder="Awaiting parts / permission…"
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex gap-2">
            <button type="submit" className="btn btn-ghost btn-sm" disabled={busy}>
              {busy ? "Setting blocked…" : "Confirm blocked"}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setBlockOpen(false);
                setReason("");
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function ForwardPanel({
  issue,
  onChanged,
  to = "PENDING_ASSIGN",
}: {
  issue: Issue;
  onChanged: () => void;
  to?: "ROUTED" | "PENDING_ASSIGN";
}) {
  const picker = useCategoryHeadPicker(issue, to === "PENDING_ASSIGN");
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [routeCategoryId, setRouteCategoryId] = useState(issue.routing?.categoryId || "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const { showError, errorEl } = useActionError();

  useEffect(() => {
    if (to !== "ROUTED") return;
    void api<{ categories: { id: string; name: string }[] }>("/api/categories")
      .then((res) => setCategories(res.categories))
      .catch(() => showError("Couldn't load categories."));
  }, [to, showError]);

  const forward = useCallback(async () => {
    if (to === "PENDING_ASSIGN" && !picker.categoryId && !picker.categoryHeadUid) return;
    if (to === "ROUTED" && !routeCategoryId) return;
    setBusy(true);
    try {
      await api(`/api/issues/${issue.id}/forward`, {
        method: "POST",
        body: JSON.stringify(
          to === "PENDING_ASSIGN"
            ? {
                to,
                categoryId: picker.categoryId || undefined,
                categoryHeadUid: picker.categoryHeadUid || undefined,
                note: note.trim() || undefined,
              }
            : { to, categoryId: routeCategoryId }
        ),
      });
      onChanged();
    } catch (e) {
      showError(e);
      setBusy(false);
    }
  }, [
    issue.id,
    to,
    picker.categoryId,
    picker.categoryHeadUid,
    routeCategoryId,
    note,
    onChanged,
    showError,
  ]);

  const label =
    to === "ROUTED" ? "Route to maintenance head" : "Forward to category head";

  return (
    <div className="card flex flex-col gap-3">
      <p className="font-medium text-graphite">
        {to === "ROUTED"
          ? "Dispatch this approved issue to the maintenance head"
          : "Choose which category head should handle this issue"}
      </p>
      {to === "PENDING_ASSIGN" ? (
        <>
          <CategoryHeadPickerFields picker={picker} />
          <input
            className="input"
            placeholder="Note for the category head (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </>
      ) : (
        <select className="input" value={routeCategoryId} onChange={(e) => setRouteCategoryId(e.target.value)}>
          <option value="">Choose category…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      <button
        className="btn btn-primary btn-sm self-start"
        disabled={
          busy ||
          (to === "PENDING_ASSIGN"
            ? !picker.categoryId && !picker.categoryHeadUid
            : !routeCategoryId)
        }
        onClick={() => void forward()}
      >
        {busy ? "Sending…" : label}
      </button>
      {errorEl}
    </div>
  );
}

function AssignPanel({ issue, onChanged }: { issue: Issue; onChanged: () => void }) {  const [teams, setTeams] = useState<TeamWithMembers[]>([]);
  const [teamId, setTeamId] = useState("");
  const [staff, setStaff] = useState<string[]>([]);
  const [suggestReason, setSuggestReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const { showError, errorEl } = useActionError();

  const loadTeams = useCallback(() => {
    void api<{ teams: TeamWithMembers[] }>("/api/teams")
      .then((res) => {
        setTeams(res.teams);
      })
      .catch(() => showError("Couldn't load teams."));
  }, [showError]);

  useEffect(() => {
    loadTeams();
  }, [loadTeams]);

  const assign = useCallback(async () => {
    setBusy(true);
    try {
      await api(`/api/issues/${issue.id}/assign`, { method: "POST", body: JSON.stringify({ teamId, staff }) });
      onChanged();
    } catch (e) {
      showError(e);
      setBusy(false);
    }
  }, [issue.id, teamId, staff, onChanged, showError]);

  const suggest = useCallback(async () => {
    setSuggesting(true);
    setSuggestReason(null);
    try {
      const res = await api<{ result: { teamId: string; staffIds: string[]; reason: string } }>("/api/ai/suggest-assign", {
        method: "POST",
        body: JSON.stringify({ issueId: issue.id }),
      });
      if (res.result?.teamId) setTeamId(res.result.teamId);
      if (res.result?.staffIds) setStaff(res.result.staffIds);
      setSuggestReason(res.result?.reason || null);
    } catch (e) {
      showError(e);
    } finally {
      setSuggesting(false);
    }
  }, [issue.id, showError]);

  const selectedTeam = teams.find((t) => t.id === teamId);

  return (
    <div className="card flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="font-medium text-graphite">{issue.status === "PENDING" ? "Reassign this job" : "Assign this job"}</p>
        <button className="btn btn-ghost btn-sm" disabled={suggesting} onClick={() => void suggest()}>
          <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden />
          {suggesting ? "Suggesting…" : "AI suggest"}
        </button>
      </div>
      {suggestReason && <p className="text-xs text-slate">AI suggests this because: {suggestReason}</p>}
      <select
        className="input"
        value={teamId}
        onChange={(e) => {
          setTeamId(e.target.value);
          setStaff([]);
        }}
      >
        <option value="">Select team…</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      {selectedTeam && selectedTeam.members.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selectedTeam.members.map((m) => {
            const checked = staff.includes(m.uid);
            return (
              <button
                key={m.uid}
                type="button"
                className={`tag ${checked ? "bg-ink text-white" : "tag-outline"}`}
                onClick={() => setStaff((prev) => (checked ? prev.filter((s) => s !== m.uid) : [...prev, m.uid]))}
              >
                {m.name}
              </button>
            );
          })}
        </div>
      )}
      {selectedTeam && selectedTeam.members.length === 0 && (
        <p className="text-xs text-warning">This team has no members — add staff to the team in Admin.</p>
      )}
      <div className="flex items-center gap-2">
        <button
          className="btn btn-primary btn-sm"
          disabled={busy || !teamId || staff.length === 0}
          onClick={() => void assign()}
        >
          {busy ? "Assigning…" : issue.status === "PENDING" ? "Reassign" : "Assign"}
        </button>
        {staff.length === 0 && <span className="text-xs text-slate">Select at least one staff member.</span>}
        {errorEl}
      </div>
    </div>
  );
}

export function RequirementsPanel({ issue, onChanged }: { issue: Issue; onChanged: () => void }) {
  const { claims, user } = useAuth();
  const [item, setItem] = useState("");
  const [qty, setQty] = useState("1");
  const [needsApproval, setNeedsApproval] = useState(false);
  const [editingReq, setEditingReq] = useState<Requirement | null>(null);
  const { showError, errorEl } = useActionError();
  const closed = issue.status === "CLOSED";
  const canEdit =
    !closed && !!claims && ["maintenance", "purchase", "admin"].includes(claims.role);
  const canRemove =
    !closed &&
    (claims?.role === "admin" ||
      claims?.role === "purchase" ||
      (claims?.role === "maintenance" && !!user && issue.routing?.staff?.some((s) => s.uid === user.uid)));
  const isPrincipalApprover = !!claims && ["principal", "admin"].includes(claims.role) && !closed;
  const purchaseLimit = usePurchaseLimit();
  const { getReq, patchReq } = useOptimisticRequirements({
    limit: purchaseLimit,
    actorUid: user?.uid,
    actorName: user?.displayName || claims?.name || "User",
    onSynced: onChanged,
  });
  const reqs = (issue.requirements ?? []).map((r) => getReq(issue, r));

  const add = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      try {
        await api<{ requirement: Requirement }>(`/api/issues/${issue.id}/requirements`, {
          method: "POST",
          body: JSON.stringify({ item, qty: Number(qty) || 1, needsApproval }),
        });
        setItem("");
        setQty("1");
        setNeedsApproval(false);
        onChanged();
      } catch (e2) {
        showError(e2);
      }
    },
    [issue.id, item, qty, needsApproval, onChanged, showError]
  );

  const remove = useCallback(
    async (r: Requirement) => {
      if (!r.id || isRequirementLocked(r)) return;
      try {
        await api(`/api/issues/${issue.id}/requirements/${r.id}`, { method: "DELETE" });
        onChanged();
      } catch (e) {
        showError(e);
      }
    },
    [issue.id, onChanged, showError]
  );

  const toggle = useCallback(
    (r: Requirement) => {
      if (!canEdit || !r.id || isRequirementLocked(r)) return;
      if (r.resolved) {
        void patchReq(issue, r, { resolved: false });
        return;
      }
      // Ticking opens the detail modal (qty, unit price, total, Approval).
      setEditingReq(r);
    },
    [canEdit, issue, patchReq]
  );

  return (
    <div className="card">
      <p className="font-medium text-graphite">Requirements</p>
      {reqs.length === 0 ? (
        <p className="mt-2 text-sm text-slate">No requirements logged yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {reqs.map((r, i) => {
            const locked = !canEdit || isRequirementLocked(r) || !r.id;
            const isRejected = isRejectedRequirement(r);
            const pendingPrincipal = isPendingPrincipalRequirement(r);
            return (
              <li key={r.id || i} className="text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  {locked ? (
                    <RequirementCheck
                      checked={r.resolved}
                      disabled
                      title={
                        isRejected
                          ? "Rejected — use Resubmit to edit and resend"
                          : pendingPrincipal
                            ? "Awaiting Principal approval"
                            : r.approvalStatus === "approved"
                              ? "Approved by Principal"
                              : r.resolved
                                ? "Resolved"
                                : "Unresolved"
                      }
                    />
                  ) : (
                    <RequirementCheck
                      checked={r.resolved}
                      onToggle={() => toggle(r)}
                      title={
                        r.resolved
                          ? "Mark as unresolved"
                          : isRejected
                            ? "Edit and resubmit"
                            : "Enter price & resolve"
                      }
                    />
                  )}
                  <span className={`min-w-0 flex-1 ${r.resolved ? "text-slate line-through" : "text-graphite"}`}>
                    {r.item} ×{r.qty}
                    {r.price != null && r.price > 0 && (
                      <span className="ml-1 text-xs text-slate">(₹{r.price}/unit)</span>
                    )}
                  </span>
                  <RequirementStatusBadge requirement={r} />
                  {isRejected && canEdit && (
                    <button
                      type="button"
                      className="text-xs font-medium text-accent hover:underline"
                      onClick={() => setEditingReq(r)}
                    >
                      Resubmit
                    </button>
                  )}
                  {canRemove && !isRequirementLocked(r) && (
                    <button
                      type="button"
                      onClick={() => void remove(r)}
                      aria-label={`Remove requirement ${r.item}`}
                      title="Remove requirement"
                      className="ml-auto rounded p-0.5 text-slate transition-colors hover:bg-danger-soft hover:text-danger"
                    >
                      <X className="h-[14px] w-[14px]" aria-hidden />
                    </button>
                  )}
                </div>
                {isRejected && r.rejectReason && (
                  <p className="mt-1 pl-7 text-xs text-danger">Reason: {r.rejectReason}</p>
                )}
                {isPrincipalApprover && pendingPrincipal && (
                  <div className="mt-2 pl-7">
                    <RequirementApprovalControls
                      issueId={issue.id ?? ""}
                      requirement={r}
                      onDone={onChanged}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canEdit && (
        <form onSubmit={(e) => void add(e)} className="mt-3 flex flex-col gap-2 border-t border-silver pt-3">
          <div className="grid grid-cols-[1fr_64px] gap-2">
            <input className="input col-span-4" placeholder="e.g. LED tube replacement" required minLength={2} value={item} onChange={(e) => setItem(e.target.value)} />
            <input className="input col-span-1" type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-slate">
              <input type="checkbox" checked={needsApproval} onChange={(e) => setNeedsApproval(e.target.checked)} />
              Needs Principal approval
            </label>
            <button type="submit" className="btn btn-primary btn-sm">
              Add
            </button>
          </div>
        </form>
      )}
      {errorEl}
      {editingReq && (
        <RequirementDetailModal
          key={editingReq.id ?? editingReq.item}
          open
          onClose={() => setEditingReq(null)}
          onSave={(values) => {
            void patchReq(issue, editingReq, values);
          }}
          requirement={editingReq}
          canEdit={canEdit}
          purchaseLimit={purchaseLimit}
        />
      )}
    </div>
  );
}
