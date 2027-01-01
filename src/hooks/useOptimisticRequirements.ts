"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Issue, Requirement } from "@/lib/types";
import { api, QueuedOfflineError } from "@/lib/clientApi";
import { computeRequirementUpdate, type RequirementUpdateInput } from "@/lib/requirements";
import { useToast, useActionError } from "@/components/ui/Toast";

interface Override {
  base: string;
  req: Requirement;
}

function keyFor(issue: Pick<Issue, "id">, r: Pick<Requirement, "id">): string {
  return `${issue.id ?? ""}:${r.id ?? ""}`;
}

function baseFor(issue: Pick<Issue, "updatedAt">): string {
  return String(issue.updatedAt ?? "");
}

/**
 * Optimistic requirement updates keyed per requirement + issue version.
 * The override is shown only while the issue's `updatedAt` matches the version
 * it was created against, so it self-invalidates once a fresh issue snapshot
 * arrives without a useEffect (avoids set-state-in-effect lint + flash-back).
 */
export function useOptimisticRequirements(opts: {
  limit: number;
  actorUid?: string;
  actorName?: string;
  onSynced: () => void | Promise<void>;
}) {
  const { limit, actorUid, actorName } = opts;
  const { show } = useToast();
  const { showError } = useActionError();
  const [overrides, setOverrides] = useState<Record<string, Override>>({});

  const syncedRef = useRef(opts.onSynced);
  useEffect(() => {
    syncedRef.current = opts.onSynced;
  }, [opts.onSynced]);

  const notifySynced = useCallback(() => {
    try {
      void Promise.resolve(syncedRef.current()).catch(() => {});
    } catch {
      // non-blocking refresh must never break the optimistic flow
    }
  }, []);

  const getReq = useCallback(
    (issue: Issue, r: Requirement): Requirement => {
      const k = keyFor(issue, r);
      const o = overrides[k];
      if (o && o.base === baseFor(issue)) return o.req;
      return r;
    },
    [overrides]
  );

  const clearOverride = useCallback((issue: Issue, r: Requirement) => {
    const k = keyFor(issue, r);
    setOverrides((prev) => {
      if (!prev[k]) return prev;
      const next = { ...prev };
      delete next[k];
      return next;
    });
  }, []);

  const patchReq = useCallback(
    async (issue: Issue, r: Requirement, patch: RequirementUpdateInput): Promise<boolean> => {
      if (!r.id || !issue.id) {
        showError("Requirement ID is missing.");
        return false;
      }
      const k = keyFor(issue, r);
      const base = baseFor(issue);
      const actor = actorUid ? { uid: actorUid, name: actorName || "You" } : undefined;

      // Optimistic next state (matches server rules).
      let optimistic: Requirement;
      try {
        optimistic = computeRequirementUpdate(r, patch, limit, actor).next;
      } catch (e) {
        showError(e);
        return false;
      }
      setOverrides((prev) => ({ ...prev, [k]: { base, req: optimistic } }));

      try {
        await api(`/api/issues/${issue.id}/requirements/${r.id}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        });
        notifySynced();
        return true;
      } catch (e) {
        if (e instanceof QueuedOfflineError) {
          // Keep the optimistic state; it will sync/revalidate later.
          show({
            type: "info",
            title: "Saved offline",
            message: "This change will sync when you reconnect.",
          });
          return true;
        }
        // Revert on real failure.
        setOverrides((prev) => {
          const cur = prev[k];
          if (!cur || cur.base !== base) return prev;
          const next = { ...prev };
          delete next[k];
          return next;
        });
        showError(e);
        notifySynced();
        return false;
      }
    },
    [actorName, actorUid, limit, notifySynced, show, showError]
  );

  return { getReq, patchReq, clearOverride };
}
