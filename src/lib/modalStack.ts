"use client";

/**
 * Shared stack of currently open modal instances (by unique token).
 * Lets Escape and focus-trapping apply ONLY to the top-most modal, and keeps
 * `document.body.style.overflow = "hidden"` until the LAST modal closes.
 */
const stack: symbol[] = [];
let savedBodyOverflow: string | null = null;

export function pushModal(id: symbol): void {
  if (stack.includes(id)) return;
  if (stack.length === 0 && typeof document !== "undefined") {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  stack.push(id);
}

export function removeModal(id: symbol): void {
  const idx = stack.indexOf(id);
  if (idx !== -1) stack.splice(idx, 1);
  if (stack.length === 0 && typeof document !== "undefined") {
    document.body.style.overflow = savedBodyOverflow ?? "";
    savedBodyOverflow = null;
  }
}

export function isTopModal(id: symbol): boolean {
  return stack[stack.length - 1] === id;
}
