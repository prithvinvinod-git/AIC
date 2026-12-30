"use client";

import { useSyncExternalStore } from "react";
import { getLastAuthMethod, type AuthMethod } from "@/lib/lastAuthMethod";

function getSnapshot() {
  if (typeof window === "undefined") return null;
  return getLastAuthMethod();
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

/** Small "Last used" badge shown at the top-right of an auth-method button.
 *  Place inside a `relative` wrapper around the button. */
export function LastUsedBadge({ method }: { method: AuthMethod }) {
  const last = useSyncExternalStore(subscribe, getSnapshot, () => null);

  if (last !== method) return null;

  return (
    <span className="absolute -top-2.5 right-2 z-10 rounded-md border border-silver bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent shadow-sm max-md:!px-1 max-md:!py-px max-md:!text-[8px]">
      Last used
    </span>
  );
}
