"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { isTopModal, pushModal, removeModal } from "@/lib/modalStack";
import type { Requirement } from "@/lib/types";
import { DEFAULT_CONFIG } from "@/lib/constants";
import {
  isPendingPrincipalRequirement,
  isRejectedRequirement,
  requirementTotal,
  roundMoney,
} from "@/lib/requirements";
import { RequirementStatusBadge } from "@/components/issues/RequirementStatusBadge";

export interface RequirementModalSaveValues {
  item: string;
  qty: number;
  price: number;
  needsApproval: boolean;
  resolved: boolean;
  total: number;
}

interface RequirementDetailModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (values: RequirementModalSaveValues) => void | Promise<void>;
  requirement: Requirement;
  canEdit?: boolean;
  purchaseLimit?: number;
}

const inr = (n: number) =>
  `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function num(text: string): number {
  if (!text.trim()) return 0;
  const n = Number(text);
  return Number.isFinite(n) ? n : NaN;
}

export default function RequirementDetailModal({
  open,
  onClose,
  onSave,
  requirement,
  canEdit = true,
  purchaseLimit = DEFAULT_CONFIG.purchaseApprovalLimit,
}: RequirementDetailModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [modalId] = useState(() => Symbol("requirement-detail-modal"));

  // Lazy initial values from the requirement prop — mount with key={r.id} to reset.
  const [item, setItem] = useState(() => requirement.item);
  const [qtyText, setQtyText] = useState(() => String(requirement.qty ?? 1));
  const [unitPriceText, setUnitPriceText] = useState(() =>
    requirement.price != null && requirement.price > 0 ? String(requirement.price) : ""
  );
  const [totalText, setTotalText] = useState(() =>
    requirement.price != null && requirement.price > 0
      ? String(roundMoney(requirement.price * (requirement.qty || 1)))
      : ""
  );
  const [needsApproval, setNeedsApproval] = useState(
    () =>
      Boolean(requirement.needsApproval) ||
      isPendingPrincipalRequirement(requirement) ||
      isRejectedRequirement(requirement)
  );
  const [error, setError] = useState<string | null>(null);

  const checkTop = useCallback(() => isTopModal(modalId), [modalId]);
  useFocusTrap(dialogRef, open, checkTop);

  useEffect(() => {
    if (!open) return;
    pushModal(modalId);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isTopModal(modalId)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      removeModal(modalId);
    };
  }, [open, onClose, modalId]);

  if (!open) return null;

  const onQtyChange = (text: string) => {
    setQtyText(text);
    const q = num(text);
    if (!Number.isFinite(q) || q <= 0) return;
    if (unitPriceText.trim() !== "") {
      const u = num(unitPriceText);
      if (Number.isFinite(u) && u >= 0) setTotalText(String(roundMoney(q * u)));
    } else if (totalText.trim() !== "") {
      const t = num(totalText);
      if (Number.isFinite(t) && t >= 0) setUnitPriceText(String(roundMoney(t / q)));
    }
  };

  const onUnitPriceChange = (text: string) => {
    setUnitPriceText(text);
    const u = num(text);
    const q = num(qtyText);
    if (Number.isFinite(u) && u >= 0 && Number.isFinite(q) && q > 0) {
      setTotalText(String(roundMoney(q * u)));
    }
  };

  const onTotalChange = (text: string) => {
    setTotalText(text);
    const t = num(text);
    const q = num(qtyText);
    if (Number.isFinite(t) && t >= 0 && Number.isFinite(q) && q > 0) {
      setUnitPriceText(String(roundMoney(t / q)));
    }
  };

  const qty = num(qtyText);
  const price = unitPriceText.trim() === "" ? 0 : num(unitPriceText);
  const total = totalText.trim() === "" ? (Number.isFinite(qty) ? roundMoney(qty * (Number.isFinite(price) ? price : 0)) : 0) : num(totalText);
  const overLimit = Number.isFinite(total) && total > purchaseLimit;
  const isRejected = isRejectedRequirement(requirement);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setError(null);
    const cleanItem = item.trim();
    if (cleanItem.length < 2) {
      setError("Item name must be at least 2 characters.");
      return;
    }
    if (!Number.isFinite(qty) || qty < 1) {
      setError("Quantity must be at least 1.");
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setError("Unit price cannot be negative or invalid.");
      return;
    }
    if (needsApproval && price <= 0) {
      setError("Enter a unit price (or total price) for Principal approval.");
      return;
    }
    const cleanQty = roundMoney(qty);
    const cleanPrice = roundMoney(price);
    // Close immediately; parent applies optimistic state + background PATCH.
    try {
      void Promise.resolve(
        onSave({
          item: cleanItem,
          qty: cleanQty,
          price: cleanPrice,
          needsApproval,
          resolved: true,
          total: roundMoney(cleanQty * cleanPrice),
        })
      ).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save requirement.");
      return;
    }
    onClose();
  };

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
        onClick={onClose}
        aria-hidden
      />
      <div className="animate-panel-in card relative max-h-[90vh] w-full max-w-md overflow-y-auto">
        <form onSubmit={(e) => void handleSave(e)}>
          <div className="flex items-start justify-between gap-3 border-b border-silver px-5 py-4 max-md:px-4">
            <div className="min-w-0">
              <h2 className="truncate font-display text-lg font-semibold text-ink">
                {canEdit ? (isRejected ? "Edit & resubmit requirement" : "Requirement details") : "Requirement"}
              </h2>
              <div className="mt-1.5">
                <RequirementStatusBadge requirement={requirement} />
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="btn btn-ghost btn-sm shrink-0"
            >
              <X className="h-[14px] w-[14px]" aria-hidden />
            </button>
          </div>

          <div className="space-y-4 px-5 py-4 max-md:px-4">
            <div>
              <label className="label" htmlFor="req-item">
                Item name
              </label>
              <input
                id="req-item"
                type="text"
                className="input"
                value={item}
                onChange={(e) => setItem(e.target.value)}
                disabled={!canEdit}
                required
                minLength={2}
              />
            </div>

            <div className="grid grid-cols-3 gap-3 max-sm:grid-cols-1">
              <div>
                <label className="label" htmlFor="req-qty">
                  Quantity
                </label>
                <input
                  id="req-qty"
                  type="number"
                  min={1}
                  step="any"
                  inputMode="decimal"
                  className="input"
                  value={qtyText}
                  onChange={(e) => onQtyChange(e.target.value)}
                  disabled={!canEdit}
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="req-price">
                  Unit price (₹)
                </label>
                <input
                  id="req-price"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0.00"
                  className="input"
                  value={unitPriceText}
                  onChange={(e) => onUnitPriceChange(e.target.value)}
                  disabled={!canEdit}
                />
              </div>
              <div>
                <label className="label" htmlFor="req-total">
                  Total price (₹)
                </label>
                <input
                  id="req-total"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0.00"
                  className="input"
                  value={totalText}
                  onChange={(e) => onTotalChange(e.target.value)}
                  disabled={!canEdit}
                />
              </div>
            </div>

            {canEdit && (
              <label className="flex items-center gap-2 text-sm text-graphite">
                <input
                  type="checkbox"
                  checked={needsApproval}
                  onChange={(e) => setNeedsApproval(e.target.checked)}
                />
                Approval (send to Principal for approval)
              </label>
            )}

            {canEdit && (overLimit || needsApproval) && (
              <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
                {overLimit
                  ? `Total ${inr(total)} exceeds the ${inr(purchaseLimit)} purchase limit — saving will send this to the Principal for approval.`
                  : "Approval is ticked — saving will send this to the Principal for approval."}
              </p>
            )}

            {isRejected && requirement.rejectReason && (
              <div className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
                <p className="font-medium">Rejection reason</p>
                <p className="mt-0.5">{requirement.rejectReason}</p>
              </div>
            )}

            {!canEdit && requirement.price != null && (
              <p className="text-xs text-slate">
                {inr(requirement.price)} × {requirement.qty} = {inr(requirementTotal(requirement))}
              </p>
            )}

            {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}

            <div className="flex gap-2 pt-2">
              <button type="button" className="btn btn-ghost flex-1" onClick={onClose}>
                {canEdit ? "Cancel" : "Close"}
              </button>
              {canEdit && (
                <button type="submit" className="btn btn-primary flex-1">
                  Save
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
