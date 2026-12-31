"use client";

import { useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { useIssues } from "@/hooks/useIssues";
import { useAuth } from "@/components/auth/AuthProvider";
import { api } from "@/lib/clientApi";
import { Loading, EmptyState, BoardErrorState } from "@/components/ui/States";
import { AISuggestionCard } from "@/components/issues/AISuggestionCard";
import { RouteToHeadCard } from "@/components/issues/HeadCards";
import { MaintenanceJobCard } from "@/components/issues/MaintenanceJobCard";
import { RootCauseAnalysisCard } from "@/components/ai/RootCauseAnalysisCard";
import { PriorityBadge, StatusBadge } from "@/components/ui/Badge";
import { IssuePhotos } from "@/components/ui/IssuePhotos";
import { useActionError } from "@/components/ui/Toast";
import { assertRouteAccess } from "@/lib/roleGuards";
import { EscalationCard } from "@/components/issues/EscalationCard";
import { canApproveEscalation } from "@/lib/escalationBand";
import { isHazardIssue } from "@/lib/hazard";
import { PRIORITY_LABEL } from "@/lib/constants";
import { useValidatorTriage } from "@/components/issues/useValidatorTriage";
import type { Issue } from "@/lib/types";

function ValidatePanel({ issue, onDone, onTriaged }: { issue: Issue; onDone: () => void; onTriaged: () => void }) {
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
  const [busy, setBusy] = useState<"validate" | "reject" | null>(null);
  const { showError, errorEl } = useActionError();

  const act = async (kind: "validate" | "reject") => {
    setBusy(kind);
    try {
      if (kind === "validate") {
        await api(`/api/issues/${issue.id}/validate`, {
          method: "POST",
          body: JSON.stringify({ priority: Number(priority), categoryId: categoryId || undefined }),
        });
      } else {
        await api(`/api/issues/${issue.id}/reject`, {
          method: "POST",
          body: JSON.stringify({ rejectionReason: rejectReason }),
        });
      }
      onDone();
    } catch (e) {
      showError(e);
      setBusy(null);
    }
  };

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-xl bg-paper p-[16px]">
      <AISuggestionCard issue={issue} onTriaged={onTriaged} />
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
        <div className="flex shrink-0 items-center gap-2">
          <label className="label mb-0 whitespace-nowrap" htmlFor={`p-${issue.id}`}>
            Priority
          </label>
          <select
            id={`p-${issue.id}`}
            className="input"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          >
            {[1, 2, 3, 4, 5].map((p) => (
              <option key={p} value={p}>
                P{p} ({PRIORITY_LABEL[p as keyof typeof PRIORITY_LABEL]})
              </option>
            ))}
          </select>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <label className="label mb-0 whitespace-nowrap" htmlFor={`c-${issue.id}`}>
            Category
          </label>
          <select
            id={`c-${issue.id}`}
            className="input"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={categoriesLoading || categories.length === 0}
          >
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
        <button
          className="btn btn-primary"
          disabled={busy !== null}
          onClick={() => void act("validate")}
        >
          {busy === "validate"
            ? "Validating…"
            : Number(priority) <= 2
              ? "Validate & send for approval"
              : "Validate & route to maintenance head"}
        </button>
        <input
          className="input flex-1"
          placeholder="Rejection reason (required to reject)"
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
        />
        <button
          className="btn btn-danger"
          disabled={busy !== null || !rejectReason.trim()}
          onClick={() => void act("reject")}
        >
          {busy === "reject" ? "Rejecting…" : "Reject"}
        </button>
      </div>
      {errorEl}
    </div>
  );
}

export default function ValidatePage() {
  const { claims } = useAuth();
  const { issues, error, reload } = useIssues({});
  const [openId, setOpenId] = useState<string | null>(null);

  if (!claims) return null;
  assertRouteAccess(claims, ["validator"]);
  if (!issues) return <Loading label="Loading board…" />;

  const validateQueue = issues.filter((i) => i.status === "NEW");
  const escalationQueue = issues.filter(
    (i) => i.status === "ESCALATED" && canApproveEscalation("validator", i.priority)
  );
  const active = issues.filter((i) => ["ASSIGNED", "ONGOING"].includes(i.status));
  const assignQueue = issues.filter((i) => i.status === "APPROVED");
  const blocked = issues.filter((i) => i.status === "PENDING");

  return (
    <div className="flex flex-col gap-10 max-md:gap-6">
      <div>
        <h1 className="font-display text-2xl max-md:text-xl font-semibold text-ink">Validate & manage</h1>
        <p className="mt-1 text-sm text-slate">
          {claims.department} · Review reports, handle escalations, and monitor department jobs.
        </p>
      </div>

      <RootCauseAnalysisCard />

      {error ? (
        <BoardErrorState message={error} onRetry={() => void reload()} />
      ) : (
        <>
          <section className="flex flex-col gap-4">
            <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">
              Validate queue <span className="text-sm font-normal text-slate">({validateQueue.length})</span>
            </h2>
        {validateQueue.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-8 w-8" aria-hidden />}
            title="Nothing to review"
            body="New issues from your department will appear here for validation."
          />
        ) : (
          <div className="flex flex-col gap-4">
            {validateQueue.map((issue) => {
              const open = openId === issue.id;
              return (
                <div key={issue.id} className={`card${isHazardIssue(issue) ? " card-hazard" : ""}`}>
                  <button
                    type="button"
                    className="flex w-full flex-col gap-2 text-left"
                    onClick={() => setOpenId(open ? null : issue.id || null)}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium uppercase tracking-wide text-slate">{issue.issueNo}</p>
                        <h3 className="line-clamp-2 break-words font-display text-base font-medium leading-snug text-graphite" title={`${issue.issueNo} · ${issue.title}`}>
                          {issue.title}
                        </h3>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {issue.priority > 0 && <PriorityBadge priority={issue.priority} />}
                        <StatusBadge status={issue.status} />
                      </div>
                    </div>
                    <p className="line-clamp-2 text-sm text-slate max-md:text-[13px]">{issue.description}</p>
                    <div className="flex flex-wrap gap-2 text-xs text-slate">
                      <span className="tag tag-outline">{issue.location.name}</span>
                      <span className="tag tag-outline">{issue.routing?.categoryName}</span>
                      <span className="ml-auto flex items-center gap-1 text-slate">
                        {open ? <XCircle className="h-3.5 w-3.5" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
                      </span>
                    </div>
                  </button>

                  {issue.images.length > 0 && <IssuePhotos images={issue.images} />}

                  {open && <ValidatePanel issue={issue} onDone={() => { setOpenId(null); void reload(); }} onTriaged={() => void reload()} />}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">
          Escalations to approve <span className="text-sm font-normal text-slate">({escalationQueue.length})</span>
        </h2>
        {escalationQueue.length === 0 ? (
          <EmptyState title="No escalations to approve" body="New routine P3–P5 issues route directly to maintenance after validation. Legacy self-approval items and P3–P5 safety alerts may still appear here; P1/P2 escalations go to leadership." />
        ) : (
          <div className="grid items-start gap-4 md:gap-6 lg:grid-cols-2">
            {escalationQueue.map((issue) => (
              <EscalationCard key={issue.id} issue={issue} onAction={() => void reload()} />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">
          Active jobs <span className="text-sm font-normal text-slate">({active.length})</span>
        </h2>
        {active.length === 0 ? (
          <EmptyState title="No active jobs" body="Assigned jobs being worked on will appear here." />
        ) : (
          <div className="grid items-stretch gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-3">
            {active.map((issue) => (
              <MaintenanceJobCard key={issue.id} issue={issue} onRefresh={() => void reload()} readOnly />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">
          Route queue <span className="text-sm font-normal text-slate">({assignQueue.length})</span>
        </h2>
        {assignQueue.length === 0 ? (
          <EmptyState title="Nothing to route" body="Approved issues go straight to the maintenance head on approval. Anything still here is a legacy approved issue awaiting dispatch." />
        ) : (
          <div className="grid items-start gap-4 md:gap-6 lg:grid-cols-2">
            {assignQueue.map((issue) => (
              <RouteToHeadCard key={issue.id} issue={issue} onRefresh={() => void reload()} />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">
          Blocked <span className="text-sm font-normal text-slate">({blocked.length})</span>
        </h2>
        {blocked.length === 0 ? (
          <EmptyState title="No blocked jobs" body="Jobs awaiting parts or permissions will appear here." />
        ) : (
          <div className="grid items-start gap-4 md:gap-6 lg:grid-cols-2">
            {blocked.map((issue) => (
              <RouteToHeadCard key={issue.id} issue={issue} onRefresh={() => void reload()} pending />
            ))}
          </div>
        )}
      </section>
        </>
      )}
    </div>
  );
}
