"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, CircleCheckBig, Clock3, Download, MapPin, ShieldAlert, Copy } from "lucide-react";
import { downloadIssueReceipt } from "@/lib/receiptPdf";
import { useIssue } from "@/hooks/useIssue";
import { useAuth } from "@/components/auth/AuthProvider";
import { Loading, EmptyState } from "@/components/ui/States";
import { PriorityBadge, StatusBadge } from "@/components/ui/Badge";
import { IssuePhotos } from "@/components/ui/IssuePhotos";
import { FeedbackStars } from "@/components/ui/FeedbackStars";
import { AISuggestionCard } from "@/components/issues/AISuggestionCard";
import { CloseIssueModal } from "@/components/issues/CloseIssueModal";
import { CommentsSection } from "@/components/issues/CommentsSection";
import { IssueActions, RequirementsPanel } from "@/components/issues/IssueActions";
import { EscalationCard } from "@/components/issues/EscalationCard";
import { canApproveEscalation, escalationReviewerLabel } from "@/lib/escalationBand";
import { CurrentHolderPill } from "@/components/issues/CurrentHolderPill";
import { Timeline } from "@/components/issues/Timeline";
import { deadlineLabel, formatDateTime, timeAgo } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import type { Role } from "@/lib/types";

export default function IssueDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const { issue, timeline, comments, error, reload } = useIssue(id);
  const { claims, user } = useAuth();
  const { show: showToast } = useToast();

  const [closeOpen, setCloseOpen] = useState(false);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [showDocIdPopup, setShowDocIdPopup] = useState(false);
  const [popupPosition, setPopupPosition] = useState<{ top: number; left: number } | null>(null);
  const titleRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  const canSeeDocId = claims?.role === "admin" || claims?.role === "principal";

  const openDocIdPopup = useCallback(() => {
    if (!titleRef.current) return;
    if (showDocIdPopup) {
      setShowDocIdPopup(false);
      return;
    }
    const rect = titleRef.current.getBoundingClientRect();
    // `position: fixed` uses viewport coordinates — do NOT add scrollX/scrollY.
    const approxWidth = 300;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - approxWidth - 8));
    setPopupPosition({
      top: rect.bottom + 6,
      left,
    });
    setShowDocIdPopup(true);
  }, [showDocIdPopup]);

  // Close popup when clicking/touching outside, pressing Escape, or scrolling (any container)
  useEffect(() => {
    if (!showDocIdPopup) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (!(event.target instanceof Node)) return;
      const target = event.target;
      if (titleRef.current?.contains(target)) return;
      if (popupRef.current?.contains(target)) return;
      setShowDocIdPopup(false);
    };
    const handleScroll = () => {
      setShowDocIdPopup(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowDocIdPopup(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside, { passive: true });
    window.addEventListener("scroll", handleScroll, { passive: true, capture: true });
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      window.removeEventListener("scroll", handleScroll, { capture: true });
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showDocIdPopup]);

  const copyDocId = useCallback(async () => {
    if (!issue || !issue.id) return;
    try {
      await navigator.clipboard.writeText(issue.id);
      showToast({ type: "success", title: "Copied", message: "Issue ID copied to clipboard" });
      setShowDocIdPopup(false);
    } catch {
      // Fallback for non-secure contexts
      const textarea = document.createElement("textarea");
      textarea.value = issue.id;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      showToast({ type: "success", title: "Copied", message: "Issue ID copied to clipboard" });
      setShowDocIdPopup(false);
    }
  }, [issue, showToast]);

  const downloadReceipt = useCallback(async () => {
    if (!issue || !timeline) return;
    setReceiptBusy(true);
    try {
      await downloadIssueReceipt(issue, timeline);
    } finally {
      setReceiptBusy(false);
    }
  }, [issue, timeline]);

  if (error) {
    return (
      <EmptyState
        title="Issue not found"
        body={error}
        icon={
          <button className="btn btn-secondary btn-sm rounded-full" onClick={() => router.back()}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Go back
          </button>
        }
      />
    );
  }
  if (!issue || !claims) return <Loading label="Loading issue…" fill />;

  const slaDeadline =
    issue.sla?.resolutionDeadline && ["ASSIGNED", "ONGOING", "PENDING", "COMPLETED", "INSPECTED"].includes(issue.status)
      ? deadlineLabel(issue.sla.resolutionDeadline)
      : null;

  // Priority band owner (P1 → Principal, P2 → HOD, P3–P5 → Validator)
  // deciding an ESCALATED issue from its detail page: show the same decision
  // card as the Approvals panel so the action is reachable wherever they land.
  const effectiveRole = (claims.portal ?? claims.role) as Role;
  const isEscalationDecision =
    issue.status === "ESCALATED" &&
    canApproveEscalation(effectiveRole, issue.priority);

  return (
    <div className="flex flex-col gap-6">
      <button className="btn btn-secondary btn-sm self-start rounded-full" onClick={() => router.back()}>
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back
      </button>

      {issue.aiSuggestion?.safetyFlags?.length ? (
        <div className="flex flex-col gap-3 rounded-xl border border-danger/30 bg-danger-soft px-5 py-4 sm:px-6 sm:py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="flex items-center gap-2 font-semibold text-danger">
              <ShieldAlert className="h-[22px] w-[22px]" aria-hidden /> Safety hazard detected
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-danger/90">
              {issue.aiSuggestion.safetyFlags.join(" · ")} — priority band for review:{" "}
              {escalationReviewerLabel(issue.priority)} (P{issue.priority}).
            </p>
          </div>
          <p className="shrink-0 rounded-lg bg-white/70 px-3.5 py-2 text-xs font-medium text-graphite sm:text-right">
            Contact Campus Security / Facilities 24×7 for urgent response
          </p>
        </div>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate">{issue.issueNo}</p>
          {canSeeDocId ? (
            <>
              <button
                type="button"
                ref={titleRef}
                className="mt-1 font-display text-2xl max-md:text-xl font-semibold leading-tight text-ink text-left hover:text-accent focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 rounded cursor-pointer"
                onClick={openDocIdPopup}
                aria-expanded={showDocIdPopup}
                aria-label="Show internal issue ID"
              >
                {issue.title}
              </button>
              {showDocIdPopup && popupPosition && issue.id && (
                <div
                  ref={popupRef}
                  className="fixed z-50 w-fit max-w-[calc(100vw-16px)] rounded-lg border border-silver bg-white px-3 py-2 shadow-lg animate-panel-in"
                  style={{
                    top: popupPosition.top,
                    left: popupPosition.left,
                  }}
                  role="dialog"
                  aria-label="Issue ID"
                >
                  <div className="flex items-center gap-2">
                    <code className="font-mono text-xs text-ink break-all">{issue.id}</code>
                    <button
                      type="button"
                      className="inline-flex items-center justify-center rounded p-[4px] text-slate hover:text-accent hover:bg-silver/30 cursor-pointer"
                      onClick={copyDocId}
                      aria-label="Copy issue ID"
                      title="Copy issue ID"
                    >
                      <Copy className="h-[14px] w-[14px]" />
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <h1 className="mt-1 font-display text-2xl max-md:text-xl font-semibold leading-tight text-ink" title={`${issue.issueNo} · ${issue.title}`}>{issue.title}</h1>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <StatusBadge status={issue.status} />
            <PriorityBadge priority={issue.priority} />
            <CurrentHolderPill issue={issue} />
            <span className="tag tag-outline">{issue.routing?.categoryName}</span>
            <span className="tag tag-outline">{issue.department}</span>
          </div>
          {issue.prioritySetBy && issue.prioritySetBy.uid !== issue.reporter?.uid && (
            <p className="mt-1.5 text-xs text-slate">Priority set by {issue.prioritySetBy.name}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-start justify-end gap-[10px] self-end sm:self-start">
          {issue.status === "VERIFIED" && claims?.role === "reporter" && issue.reporter?.uid === user?.uid && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setCloseOpen(true)}
            >
              <CircleCheckBig className="h-3.5 w-3.5" aria-hidden /> Close issue
            </button>
          )}
          {slaDeadline && (
            <div
              className={`kpi min-w-[160px] ${
                slaDeadline.tone === "over"
                  ? "bg-danger-soft!"
                  : slaDeadline.tone === "warn"
                    ? "bg-warning-soft!"
                    : ""
              }`}
            >
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate">
                <Clock3 className="h-3.5 w-3.5" aria-hidden /> Resolution SLA
              </p>
              <p
                className={`mt-1.5 font-display text-lg max-md:text-base font-semibold ${
                  slaDeadline.tone === "over" ? "text-danger" : slaDeadline.tone === "warn" ? "text-warning" : "text-ink"
                }`}
              >
                {slaDeadline.text}
              </p>
            </div>
          )}
          {!slaDeadline && ["NEW", "VALIDATED", "ESCALATED", "APPROVED"].includes(issue.status) && (
            <div className="kpi min-w-[160px]">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate">
                <Clock3 className="h-3.5 w-3.5" aria-hidden /> Resolution SLA
              </p>
              <p className="mt-1.5 font-display text-sm font-medium text-slate">Starts once accepted</p>
            </div>
          )}
          {issue.status === "CLOSED" && (
            <button
              type="button"
              className="btn btn-primary w-fit"
              disabled={receiptBusy}
              onClick={() => void downloadReceipt()}
            >
              <Download className="h-3.5 w-3.5" aria-hidden />
              {receiptBusy ? "Preparing receipt…" : "Download receipt"}
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <div className="card">
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">Description</h2>
              {issue.feedback?.rating ? (
                <FeedbackStars rating={issue.feedback.rating} size={20} />
              ) : null}
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate max-md:text-[13px] max-md:leading-relaxed">{issue.description}</p>
            <div className="mt-4 flex flex-wrap gap-2 text-sm text-slate max-md:text-xs">
              <span className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4" aria-hidden />
                {issue.location.building}
                {issue.location.floor && ` · Floor ${issue.location.floor}`}
                {issue.location.name && ` · ${issue.location.name}`}
              </span>
              <span className="mx-1 text-silver">|</span>
              <span>Reported by {issue.reporter?.name}</span>
              <span className="mx-1 text-silver">|</span>
              <span>{timeAgo(issue.createdAt)}</span>
            </div>
            {issue.images.length > 0 && (
              <div className="mt-4">
                <IssuePhotos images={issue.images} size={148} mobileSize={100} />
              </div>
            )}
            {issue.completion && (
              <div className="mt-4 border-t border-silver pt-4">
                <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">Completion</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate max-md:text-[13px]">{issue.completion.report}</p>
                <p className="mt-1 text-xs text-slate">{formatDateTime(issue.completion.completedAt)}</p>
              </div>
            )}
          </div>

          <AISuggestionCard issue={issue} onTriaged={() => void reload()} />

          {isEscalationDecision && (
            <EscalationCard issue={issue} onAction={() => void reload()} />
          )}

          <RequirementsPanel issue={issue} onChanged={() => void reload()} />

          <IssueActions issue={issue} onChanged={() => void reload()} />

          <CommentsSection issueId={id} comments={comments ?? []} onReload={() => void reload()} />
        </div>

        <div className="flex flex-col gap-4">
          <div className="card">
            <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">Timeline</h2>
            <Timeline timeline={timeline ?? []} />
          </div>

          {issue.rejection && (
            <div className="card">
              <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">Rejected</h2>
              <p className="mt-2 text-sm text-slate">{issue.rejection.reason}</p>
              <p className="mt-1 text-xs text-slate">by {issue.rejection.by?.name} · {formatDateTime(issue.rejection.at)}</p>
            </div>
          )}
        </div>
      </div>

      <CloseIssueModal
        issue={closeOpen ? issue : null}
        onClose={() => setCloseOpen(false)}
        onClosed={() => void reload()}
      />
    </div>
  );
}
