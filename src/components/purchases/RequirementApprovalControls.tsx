"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import type { Requirement } from "@/lib/types";
import { api } from "@/lib/clientApi";
import { roundMoney } from "@/lib/requirements";
import { useActionError, useToast } from "@/components/ui/Toast";

/**
 * Principal / admin approve-or-reject controls for a single requirement
 * awaiting Principal approval. Uses server-confirmed busy states (these are
 * approval decisions, not casual ticks, so no blind optimistic transitions).
 */
export function RequirementApprovalControls({
  issueId,
  requirement: r,
  onDone,
}: {
  issueId: string;
  requirement: Requirement;
  onDone: () => void;
}) {
  const [priceText, setPriceText] = useState(() =>
    r.price != null && r.price > 0 ? String(r.price) : ""
  );
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const { showError } = useActionError();
  const { show } = useToast();

  const approve = async () => {
    if (busy || !r.id) return;
    const price = priceText.trim() === "" ? (r.price ?? 0) : Number(priceText);
    if (!Number.isFinite(price) || price < 0) {
      showError("Enter a valid non-negative unit price.");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/issues/${issueId}/requirements/${r.id}/principal-approve`, {
        method: "POST",
        body: JSON.stringify({ price: roundMoney(price) }),
      });
      show({
        type: "success",
        title: "Requirement approved",
        message: `${r.item} ×${r.qty} approved.`,
      });
      onDone();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  const submitReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !r.id) return;
    if (reason.trim().length < 3) {
      showError("A rejection reason (at least 3 characters) is required.");
      return;
    }
    setBusy(true);
    try {
      await api(`/api/issues/${issueId}/requirements/${r.id}/principal-reject`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      });
      show({
        type: "info",
        title: "Requirement rejected",
        message: "The worker and purchase team can see the reason and resubmit.",
      });
      setRejectOpen(false);
      setReason("");
      onDone();
    } catch (e2) {
      showError(e2);
    } finally {
      setBusy(false);
    }
  };

  const inputId = `req-appr-price-${r.id ?? r.item}`;

  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor={inputId} className="sr-only">
            Unit price (₹) for {r.item}
          </label>
          <input
            id={inputId}
            type="number"
            min={0}
            step="0.01"
            placeholder="Unit price ₹"
            className="input w-[130px]"
            value={priceText}
            onChange={(e) => setPriceText(e.target.value)}
            disabled={busy}
          />
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={() => void approve()}
        >
          <Check className="h-[14px] w-[14px]" aria-hidden />
          {busy ? "Working…" : "Approve"}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm text-danger"
          disabled={busy}
          onClick={() => setRejectOpen((v) => !v)}
        >
          <X className="h-[14px] w-[14px]" aria-hidden />
          Reject
        </button>
      </div>
      {rejectOpen && (
        <form onSubmit={(e) => void submitReject(e)} className="flex flex-col gap-2">
          <textarea
            className="input resize-none"
            rows={2}
            minLength={3}
            required
            placeholder="Reason for rejection (worker can edit and resubmit)…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={busy}
          />
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              Confirm rejection
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy}
              onClick={() => setRejectOpen(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
