"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { isTopModal, pushModal, removeModal } from "@/lib/modalStack";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/clientApi";
import type { Requirement } from "@/lib/types";

interface RequirementDetailModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  requirement: Requirement;
  issueId: string;
  userRole: string;
  isPurchaseTeam: boolean;
}

export default function RequirementDetailModal({
  open,
  onClose,
  onSaved,
  requirement,
  issueId,
  userRole,
  isPurchaseTeam,
}: RequirementDetailModalProps) {
  const { show } = useToast();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [modalId] = useState(() => Symbol("requirement-detail-modal"));
  
  // Use requirement prop directly for initial values, local state only for edits
  const [item, setItem] = useState(() => requirement.item);
  const [qty, setQty] = useState(() => requirement.qty);
  const [price, setPrice] = useState(() => requirement.price ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const checkTop = useCallback(() => isTopModal(modalId), [modalId]);
  useFocusTrap(dialogRef, open, checkTop);

  useEffect(() => {
    if (!open) return;
    pushModal(modalId);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isTopModal(modalId)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!busy) onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      removeModal(modalId);
    };
  }, [open, onClose, busy, modalId]);

  const handleSave = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    setIsSaving(true);

    try {
      // Validate
      if (!item.trim()) {
        setError("Item name is required.");
        setBusy(false);
        return;
      }
      if (qty < 1) {
        setError("Quantity must be at least 1.");
        setBusy(false);
        return;
      }

      // If needs approval and not resolved yet, we need price
      const needsPrice = requirement.needsApproval && !requirement.resolved && (requirement.approvalStatus !== "approved");
      if (needsPrice && price <= 0) {
        setError("Unit price is required for approval.");
        setBusy(false);
        return;
      }

      const body: Record<string, unknown> = { item: item.trim(), qty };
      if (needsPrice) body.price = price;

      const reqId = requirement.id;
      if (!reqId) {
        setError("Requirement ID is missing.");
        setBusy(false);
        return;
      }

      await api(`/api/issues/${issueId}/requirements/${reqId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });

      show({ type: "success", title: "Saved", message: "Requirement details updated." });
      onSaved();
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to save requirement.";
      setError(msg);
      show({ type: "error", title: "Error", message: msg });
    } finally {
      setBusy(false);
      setIsSaving(false);
    }
  };

  if (!open) return null;

  const needsPrice = requirement.needsApproval && !requirement.resolved && (requirement.approvalStatus !== "approved");
  const isRejected = requirement.approvalStatus === "rejected";
  const isApproved = requirement.approvalStatus === "approved";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 max-md:p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Requirement details"
      ref={dialogRef}
    >
      <div
        className="animate-overlay-in fixed inset-0 bg-black/40 backdrop-blur-sm dark:bg-black/60"
        onClick={() => !busy && onClose()}
        aria-hidden
      />
      <div className="animate-panel-in card relative w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-silver px-5 py-4 max-md:px-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-ink truncate">{item || "Requirement"}</h2>
            <p className="mt-0.5 text-xs text-slate">Qty: {qty} {needsPrice ? `· ₹${price.toLocaleString("en-IN")}/unit` : ""}</p>
          </div>
          <button
            type="button"
            onClick={() => !busy && onClose()}
            disabled={busy}
            aria-label="Close"
            className="btn btn-ghost btn-sm shrink-0"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>

        <div className="px-5 py-4 max-md:px-4 space-y-4">
          {/* Item name */}
          <div>
            <label className="label" htmlFor="req-item">Item name</label>
            <input
              id="req-item"
              type="text"
              className="input"
              value={item}
              onChange={(e) => setItem(e.target.value)}
              disabled={busy}
              required
            />
          </div>

          {/* Quantity */}
          <div>
            <label className="label" htmlFor="req-qty">Quantity</label>
            <input
              id="req-qty"
              type="number"
              min={1}
              className="input"
              value={qty}
              onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
              disabled={busy}
            />
          </div>

          {/* Price (only shown when needs approval and not approved) */}
          {needsPrice && (
            <div>
              <label className="label" htmlFor="req-price">Unit price (₹)</label>
              <input
                id="req-price"
                type="number"
                min={0}
                step={0.01}
                className="input"
                value={price}
                onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))}
                disabled={busy}
                placeholder="0.00"
              />
              <p className="mt-1 text-xs text-slate">Total: ₹{(price * qty).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
            </div>
          )}

          {/* Approval status display */}
          {requirement.needsApproval && (
            <div className="rounded-lg border border-silver bg-white/50 px-3 py-2">
              <p className="text-xs font-medium text-slate">Approval Status</p>
              <p className="mt-1 text-sm font-medium text-graphite">
                {isApproved ? (
                  <span className="text-success">Approved</span>
                ) : isRejected ? (
                  <span className="text-danger">Rejected</span>
                ) : (
                  <span className="text-warning">Pending approval</span>
                )}
              </p>
              {isRejected && requirement.rejectReason && (
                <p className="mt-1 text-xs text-danger">{requirement.rejectReason}</p>
              )}
            </div>
          )}

          {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              className="btn btn-ghost flex-1"
              onClick={() => !busy && onClose()}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={handleSave}
              disabled={busy}
            >
              {isSaving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}