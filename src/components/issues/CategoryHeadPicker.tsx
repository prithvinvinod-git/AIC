"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/clientApi";
import type { Issue } from "@/lib/types";

export interface CategoryOption {
  id: string;
  name: string;
  headUid?: string;
}

export interface CategoryHeadOption {
  uid: string;
  name: string;
  categoryId: string;
  categoryName: string;
}

/**
 * Shared state for choosing a category + specific category head when routing
 * work (Maintenance Head dispatch override, or validator forward). Keeps the
 * two dropdowns in sync: picking a head picks their category, and picking a
 * category defaults to its head while still allowing any head to be chosen.
 */
export function useCategoryHeadPicker(issue: Issue, enabled = true) {
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [heads, setHeads] = useState<CategoryHeadOption[]>([]);
  const [categoryId, setCategoryId] = useState(issue.routing?.categoryId || "");
  const [categoryHeadUid, setCategoryHeadUid] = useState(
    issue.routing?.categoryHeadUid || ""
  );
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    // Each effect invocation owns its own cancellation flag. Do NOT gate with a
    // shared ref (`loadingRef`): React StrictMode runs effect → cleanup → effect,
    // which used to cancel the first fetch while the second skipped starting,
    // leaving `loaded` false ("Loading…") forever.
    let cancelled = false;

    Promise.all([
      api<{ categories: CategoryOption[] }>("/api/categories", {}, { force: true }),
      api<{ heads: CategoryHeadOption[] }>("/api/category-heads", {}, { force: true }),
    ])
      .then(([catRes, headRes]) => {
        if (cancelled) return;
        const cats = catRes.categories || [];
        const hs = headRes.heads || [];
        setCategories(cats);
        setHeads(hs);
        setError(null);

        const aiMatch = cats.find((c) => c.name === issue.aiSuggestion?.category);
        const initialCatId = issue.routing?.categoryId || aiMatch?.id || "";
        const catDefaultHeadId = initialCatId
          ? cats.find((c) => c.id === initialCatId)?.headUid ||
            hs.find((h) => h.categoryId === initialCatId)?.uid ||
            ""
          : "";

        const initialHeadUid =
          issue.routing?.categoryHeadUid || catDefaultHeadId || "";
        setCategoryHeadUid(initialHeadUid);

        const headObj = hs.find((h) => h.uid === initialHeadUid);
        const resolvedCatId = initialCatId || headObj?.categoryId || "";
        setCategoryId(resolvedCatId);

        setLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load categories or category heads");
        setLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [
    enabled,
    retryNonce,
    issue.id,
    issue.routing?.categoryId,
    issue.routing?.categoryHeadUid,
    issue.aiSuggestion?.category,
  ]);

  const reload = useCallback(() => {
    setLoaded(false);
    setError(null);
    setRetryNonce((n) => n + 1);
  }, []);

  const selectCategory = useCallback(
    (nextCategoryId: string) => {
      setCategoryId(nextCategoryId);
      const defaultHead =
        categories.find((c) => c.id === nextCategoryId)?.headUid ||
        heads.find((h) => h.categoryId === nextCategoryId)?.uid ||
        "";
      setCategoryHeadUid(defaultHead);
    },
    [categories, heads]
  );

  const selectHead = useCallback(
    (nextHeadUid: string) => {
      setCategoryHeadUid(nextHeadUid);
      const head = heads.find((h) => h.uid === nextHeadUid);
      if (head?.categoryId) setCategoryId(head.categoryId);
    },
    [heads]
  );

  return {
    categories,
    heads,
    categoryId,
    categoryHeadUid,
    selectCategory,
    selectHead,
    loaded,
    error,
    reload,
  };
}

export function CategoryHeadPickerFields({
  picker,
}: {
  picker: ReturnType<typeof useCategoryHeadPicker>;
}) {
  const { categories, heads, categoryId, categoryHeadUid, selectCategory, selectHead, loaded, error, reload } = picker;
  const knownHead = heads.some((h) => h.uid === categoryHeadUid);

  if (!loaded) {
    return (
      <div className="flex flex-col gap-2">
        <label className="text-xs font-medium text-slate">
          Category head <span className="font-normal text-slate/70">(who handles this)</span>
          <select className="input mt-1 w-full" disabled>
            <option value="">Loading category heads…</option>
          </select>
        </label>
        <label className="text-xs font-medium text-slate">
          Category
          <select className="input mt-1 w-full" disabled>
            <option value="">Loading categories…</option>
          </select>
        </label>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col gap-2">
        <div className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          <p className="font-medium">Failed to load data</p>
          <p className="mt-1 text-xs opacity-90">{error}</p>
          <p className="mt-1 text-xs opacity-70">Check your internet connection or contact admin.</p>
          <button
            type="button"
            className="btn btn-sm mt-2 bg-paper text-danger"
            onClick={reload}
          >
            Retry loading
          </button>
        </div>
        <label className="text-xs font-medium text-slate">
          Category head <span className="font-normal text-slate/70">(who handles this)</span>
          <select className="input mt-1 w-full" disabled>
            <option value="">Failed to load</option>
          </select>
        </label>
        <label className="text-xs font-medium text-slate">
          Category
          <select className="input mt-1 w-full" disabled>
            <option value="">Failed to load</option>
          </select>
        </label>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs font-medium text-slate">
        Category head <span className="font-normal text-slate/70">(who handles this)</span>
        <select
          className="input mt-1 w-full"
          value={categoryHeadUid}
          onChange={(e) => selectHead(e.target.value)}
        >
          <option value="">Category default head</option>
          {categoryHeadUid && !knownHead && (
            <option value={categoryHeadUid}>Current assigned head</option>
          )}
          {heads.map((h) => (
            <option key={h.uid} value={h.uid}>
              {h.name}
              {h.categoryName ? ` — ${h.categoryName}` : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-medium text-slate">
        Category
        <select
          className="input mt-1 w-full"
          value={categoryId}
          onChange={(e) => selectCategory(e.target.value)}
        >
          <option value="">Choose category…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-slate/80">
        Override the suggested category or pick a specific category head if needed. Only your chosen category head gets this issue to assign workers.
      </p>
    </div>
  );
}
