"use client";

import Link from "next/link";
import { useEffect } from "react";
import { CheckCheck, Banknote } from "lucide-react";
import { useIssues } from "@/hooks/useIssues";
import { useAuth } from "@/components/auth/AuthProvider";
import { Loading, EmptyState, BoardErrorState } from "@/components/ui/States";
import { EscalationCard } from "@/components/issues/EscalationCard";
import { IssueCard } from "@/components/ui/IssueCard";
import { SeniorPurchaseApprovalCard } from "@/components/purchases/SeniorPurchaseApprovalCard";
import { assertRouteAccess } from "@/lib/roleGuards";
import { canApproveEscalation } from "@/lib/escalationBand";
import type { Role } from "@/lib/types";

export default function ApprovalsPage() {
  const { claims } = useAuth();
  const { issues: escalated, error: escalatedError, reload: reloadEscalated } = useIssues({ status: "ESCALATED" });
  const { issues: approved, error: approvedError, reload: reloadApproved } = useIssues({ status: "APPROVED" });
  const { issues: purchases, error: purchaseError, reload: reloadPurchases } = useIssues({ pendingSenior: true });

  useEffect(() => {
    const onFocus = () => {
      void reloadEscalated();
      void reloadApproved();
      void reloadPurchases();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reloadEscalated, reloadApproved, reloadPurchases]);

  if (!claims) return null;
  // Bands: P1 → Principal, P2 → HOD, P3–P5 → Dept Validator. The purchases
  // section below only renders for hod/principal, so validators simply
  // don't see senior purchase approvals (server still enforces).
  assertRouteAccess(claims, ["hod", "principal", "validator"]);
  if (!escalated || !approved || !purchases) return <Loading label="Loading approvals…" />;

  const effectiveRole = (claims.portal ?? claims.role) as Role;
  const approvableEscalated = (escalated ?? []).filter((i) =>
    canApproveEscalation(effectiveRole, i.priority, {
      safetyHazard: Boolean(
        i.escalation?.safetyHazard ||
          i.aiSuggestion?.safetyFlags?.some(Boolean)
      ),
    })
  );

  const refreshAll = () => {
    void reloadEscalated();
    void reloadApproved();
    void reloadPurchases();
  };

  return (
    <div className="flex flex-col gap-8 max-md:gap-5">
      <div>
        <h1 className="font-display text-2xl max-md:text-xl font-semibold text-ink">Approvals</h1>
        <p className="mt-1 text-sm text-slate">
          {claims.name} ·{" "}
          {effectiveRole === "principal"
            ? "Approve critical (P1) escalations and over-limit purchases, and track approved work."
            : effectiveRole === "hod"
              ? "Approve high-severity (P2) escalations and over-limit purchases, and track approved work."
              : "Approve P3–P5 escalations from your department, and track approved work."}
        </p>
      </div>

      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">Awaiting your approval</h2>
          <Link href="/analytics" className="link-blue text-sm">
            Open analytics
          </Link>
        </div>
        {escalatedError ? (
          <BoardErrorState message={escalatedError} onRetry={() => void reloadEscalated()} />
        ) : approvableEscalated.length === 0 ? (
          <EmptyState
            icon={<CheckCheck className="h-8 w-8" aria-hidden />}
            title="Approval queue is clear"
            body={
              effectiveRole === "principal"
                ? "Critical (P1) issues will appear here once escalated by department validators."
                : effectiveRole === "hod"
                  ? "High-severity (P2) issues will appear here once escalated by department validators."
                  : "P3–P5 issues you escalate from your department will appear here for your approval."
            }
          />
        ) : (
          approvableEscalated.map((issue) => (
            <EscalationCard key={issue.id} issue={issue} onAction={refreshAll} />
          ))
        )}
      </section>

      {(effectiveRole === "hod" || effectiveRole === "principal") && (
      <section className="flex flex-col gap-4">
        <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">Over-limit purchases</h2>
        {purchaseError ? (
          <BoardErrorState message={purchaseError} onRetry={() => void reloadPurchases()} />
        ) : purchases.length === 0 ? (
          <EmptyState
            icon={<Banknote className="h-8 w-8" aria-hidden />}
            title="No over-limit purchases pending"
            body="When the purchase team submits an amount above the limit, it will appear here for approval."
          />
        ) : (
          purchases.map((issue) => (
            <SeniorPurchaseApprovalCard key={issue.id} issue={issue} onAction={refreshAll} />
          ))
        )}
      </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">Approved & in progress</h2>
        {approvedError ? (
          <BoardErrorState message={approvedError} onRetry={() => void reloadApproved()} />
        ) : approved.length === 0 ? (
          <EmptyState title="Nothing approved yet" body="Approved issues go straight to the maintenance head and appear here once in progress." />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-3">
            {approved.map((issue) => (
              <IssueCard key={issue.id} issue={issue} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
