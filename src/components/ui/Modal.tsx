"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { isTopModal, pushModal, removeModal } from "@/lib/modalStack";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Optional width override, e.g. "max-w-lg" or "max-w-xl". Defaults to "max-w-md". */
  maxWidthClass?: string;
}

/** Centered dialog with overlay, stack-aware Escape-to-close, focus trapping,
 *  and a scrollable body that stays within the viewport on mobile and desktop. */
export function Modal({ open, onClose, title, children, maxWidthClass = "max-w-md" }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [modalId] = useState(() => Symbol("modal"));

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

  const checkTop = useCallback(() => isTopModal(modalId), [modalId]);
  useFocusTrap(dialogRef, open, checkTop);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-[16px] max-md:p-[12px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      ref={dialogRef}
    >
      <div
        className="animate-overlay-in absolute inset-0 bg-black/40 backdrop-blur-sm dark:bg-black/60"
        onClick={onClose}
        aria-hidden
      />
      <div className={`animate-panel-in card modal-panel relative ${maxWidthClass}`}>
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-silver px-[24px] py-[16px] max-md:px-[16px] max-md:py-[14px]">
          <h2 className="min-w-0 break-words font-display text-lg font-semibold text-ink">{title}</h2>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-sm shrink-0" aria-label="Close">
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-[24px] py-[20px] max-md:px-[16px] max-md:py-[16px]">{children}</div>
      </div>
    </div>,
    document.body
  );
}
