"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, History, Link2, Link2Off, Search, SlidersHorizontal, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { api, ApiError } from "@/lib/clientApi";
import { useToast } from "@/components/ui/Toast";
import { Loading, EmptyState } from "@/components/ui/States";
import { StatusBadge, PriorityBadge } from "@/components/ui/Badge";
import { formatDate } from "@/lib/format";
import { DEPARTMENTS } from "@/lib/constants";
import { STATUSES } from "@/lib/types";
import type { Category, Issue, IssueStatus, Role } from "@/lib/types";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { assertRouteAccess } from "@/lib/roleGuards";
import { isHazardIssue } from "@/lib/hazard";

const HISTORY_ROLES: Role[] = ["admin", "principal", "validator"];

/** Issues at P3 or above (priority number ≤ 3) are board-eligible. */
const BOARD_MAX_PRIORITY = 3;

type StatusFilterKey = "all" | "resolved" | "unresolved" | "in-progress" | "rejected";

const STATUS_FILTER_OPTIONS: { key: StatusFilterKey; label: string; statuses: IssueStatus[] }[] = [
  {
    key: "resolved",
    label: "Resolved",
    statuses: ["COMPLETED", "INSPECTED", "VERIFIED", "CLOSED"],
  },
  {
    key: "unresolved",
    label: "Unresolved",
    statuses: [
      "NEW",
      "VALIDATED",
      "ESCALATED",
      "APPROVED",
      "ROUTED",
      "PENDING_ASSIGN",
      "ASSIGNED",
      "ONGOING",
      "PENDING",
    ],
  },
  { key: "in-progress", label: "In progress", statuses: ["ASSIGNED", "ONGOING", "PENDING"] },
  { key: "rejected", label: "Rejected", statuses: ["REJECTED"] },
];

interface Filters {
  from: string;
  to: string;
  department: string;
  category: string;
  statusFilter: StatusFilterKey;
}

const DEFAULT_FILTERS: Filters = { from: "", to: "", department: "", category: "", statusFilter: "all" };

export default function IssueHistoryPage() {
  const { claims } = useAuth();
  const toast = useToast();
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reqRef = useRef(0);
  const [categories, setCategories] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [applied, setApplied] = useState<Filters>(DEFAULT_FILTERS);
  const [draft, setDraft] = useState<Filters>(DEFAULT_FILTERS);
  const [open, setOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [togglingTrackingId, setTogglingTrackingId] = useState<string | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<Issue | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const detailDialogRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(dialogRef, open);
  useFocusTrap(detailDialogRef, !!selectedIssue);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    api<{ categories: Category[] }>("/api/categories")
      .then((res) => setCategories(res.categories.map((c) => c.name)))
      .catch(() => setCategories([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const reqId = ++reqRef.current;
    try {
      const params = new URLSearchParams();
      if (debouncedQuery.trim()) params.set("q", debouncedQuery.trim());
      if (applied.from) params.set("from", applied.from);
      if (applied.to) params.set("to", applied.to);
      if (applied.department) params.set("department", applied.department);
      if (applied.category) params.set("category", applied.category);
      if (applied.statusFilter !== "all") {
        const group = STATUS_FILTER_OPTIONS.find((g) => g.key === applied.statusFilter);
        if (group) params.set("statuses", group.statuses.join(","));
      }
      const res = await api<{ issues: Issue[]; truncated: boolean }>(
        `/api/issue-history?${params.toString()}`
      );
      if (reqId === reqRef.current) {
        setIssues(res.issues);
        setError(null);
      }
    } catch (e) {
      if (reqId === reqRef.current) {
        setError(e instanceof ApiError ? e.message : "Failed to load issue history.");
      }
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [applied, debouncedQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of STATUSES) counts[s] = 0;
    for (const i of issues ?? []) if (i.status in counts) counts[i.status] += 1;
    const resolved = counts.COMPLETED + counts.INSPECTED + counts.VERIFIED + counts.CLOSED;
    const inProgress = counts.ASSIGNED + counts.ONGOING + counts.PENDING;
    return { total: issues?.length ?? 0, resolved, inProgress, unresolved: (issues?.length ?? 0) - resolved };
  }, [issues]);

  const activeFilterCount =
    [applied.from, applied.to, applied.department, applied.category].filter(Boolean).length +
    (applied.statusFilter !== "all" ? 1 : 0);

  if (!claims) return null;
  assertRouteAccess(claims, HISTORY_ROLES);
  if (error) return <EmptyState title="Couldn't load history" body={error} />;
  if (!issues) return <Loading label="Loading issue history…" />;

  const openFilters = () => {
    setDraft(applied);
    setOpen(true);
  };

  const applyFilters = () => {
    setApplied(draft);
    setOpen(false);
  };

  const resetFilters = () => {
    setDraft(DEFAULT_FILTERS);
    setApplied(DEFAULT_FILTERS);
    setOpen(false);
  };

  const boardEligible = (i: Issue) => i.priority >= 1 && i.priority <= BOARD_MAX_PRIORITY;

  const toggleBoard = async (issue: Issue) => {
    if (togglingId) return;
    setTogglingId(issue.id ?? "");
    try {
      const hidden = !issue.boardHidden;
      await api<{ ok: boolean; boardHidden: boolean }>(
        `/api/issues/${issue.id}/board-visibility`,
        { method: "POST", body: JSON.stringify({ hidden }) }
      );
      setIssues((prev) =>
        prev ? prev.map((x) => (x.id === issue.id ? { ...x, boardHidden: hidden } : x)) : prev
      );
      toast.show({
        type: "success",
        title: hidden ? "Hidden from board" : "Shown on board",
        message: hidden
          ? "This issue no longer appears on the shared dashboard board."
          : "This issue now appears on the shared dashboard board.",
      });
    } catch (e) {
      toast.showError(e, { title: "Couldn't update board visibility" });
    } finally {
      setTogglingId(null);
    }
  };

  const toggleTracking = async (issue: Issue) => {
    if (togglingTrackingId) return;
    setTogglingTrackingId(issue.id ?? "");
    try {
      const revoked = !issue.trackingRevoked;
      await api<{ ok: boolean; revoked: boolean }>(
        `/api/issues/${issue.id}/tracking-visibility`,
        { method: "POST", body: JSON.stringify({ revoked }) }
      );
      setIssues((prev) =>
        prev ? prev.map((x) => (x.id === issue.id ? { ...x, trackingRevoked: revoked } : x)) : prev
      );
      toast.show({
        type: "success",
        title: revoked ? "Tracking link revoked" : "Tracking link restored",
        message: revoked
          ? "The public tracking link for this issue now returns 410 Gone."
          : "The public tracking link for this issue works again.",
      });
    } catch (e) {
      toast.showError(e, { title: "Couldn't update tracking link" });
    } finally {
      setTogglingTrackingId(null);
    }
  };

  const kpis = [
    { label: "Total", value: summary.total },
    { label: "Resolved", value: summary.resolved },
    { label: "Unresolved", value: summary.unresolved },
    { label: "In progress", value: summary.inProgress },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="font-display text-2xl max-md:text-xl font-semibold text-ink">Issue history</h1>
          <p className="mt-1 text-sm text-slate">
            Every reported issue, searchable and filterable — {summary.total} shown
            {applied.statusFilter !== "all" || applied.from || applied.to || applied.department || applied.category
              ? " (filtered)"
              : ""}
            .
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {kpis.map((k) => (
            <div key={k.label} className="card flex flex-1 flex-col gap-0.5 px-4 py-3 max-md:px-3 max-md:py-2 sm:max-w-[150px]">
              <span className="text-xl font-semibold text-ink">{k.value}</span>
              <span className="text-xs text-slate">{k.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title…"
            aria-label="Search issues by title"
            className="input input-search"
          />
          <Search className="search-input-icon h-4 w-4" aria-hidden />
        </div>
        {loading && (
          <span className="inline-flex items-center gap-2 text-xs text-slate" role="status" aria-live="polite">
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-silver border-t-ink" aria-hidden />
            Searching…
          </span>
        )}
        <button type="button" className="btn btn-secondary" onClick={openFilters} aria-haspopup="dialog" aria-expanded={open}>
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
          Filters
          {activeFilterCount > 0 && (
            <span className="tag bg-ink text-white">{activeFilterCount}</span>
          )}
        </button>
      </div>

      <div className="card custom-scroll h-[540px] overflow-auto max-md:h-[460px] transition-all duration-200 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] hover:rounded-xl">
        {issues.length === 0 ? (
          <EmptyState
            icon={<History className="h-8 w-8" aria-hidden />}
            title="No issues match"
            body="Try clearing the search or filters, or widening the date range."
          />
        ) : (
          <table className="w-full min-w-[820px] text-left text-sm max-md:min-w-0 max-md:text-xs">
            <thead>
              <tr className="border-b border-silver text-xs uppercase tracking-wide text-slate">
                <th className="w-[35%] max-md:w-[75%] px-4 py-3 max-md:px-3 max-md:py-2 font-medium">Issue</th>
                <th className="w-[15%] max-md:w-[12.5%] px-4 py-3 max-md:px-3 max-md:py-2 font-medium">
                  <span className="hidden max-md:inline">Dept</span>
                  <span className="inline max-md:hidden">Department</span>
                </th>
                <th className="w-[15%] max-md:w-[12.5%] px-4 py-3 max-md:px-3 max-md:py-2 font-medium">Category</th>
                <th className="w-[10%] max-md:hidden px-4 py-3 max-md:px-3 max-md:py-2 font-medium">Status</th>
                <th className="w-[8%] max-md:hidden px-4 py-3 max-md:px-3 max-md:py-2 font-medium">Priority</th>
                <th className="w-[8%] max-md:hidden px-4 py-3 max-md:px-3 max-md:py-2 font-medium">Board</th>
                <th className="w-[8%] max-md:hidden px-4 py-3 max-md:px-3 max-md:py-2 font-medium">Tracking</th>
                <th className="w-[9%] max-md:hidden px-4 py-3 max-md:px-3 max-md:py-2 font-medium">Reported</th>
              </tr>
            </thead>
            <tbody>
              {issues.map((i) => (
                <tr
                  key={i.id}
                  className={`border-b border-silver last:border-0 hover:bg-silver/10 cursor-pointer max-md:hover:bg-silver/10${isHazardIssue(i) ? " issue-tr-hazard" : ""}`}
                  onClick={() => setSelectedIssue(i)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedIssue(i); } }}
                  tabIndex={0}
                  role="button"
                  aria-label={`View details for ${i.issueNo}`}
                >
                  <td className="w-[35%] max-md:w-[75%] max-w-[260px] px-4 py-3 max-md:px-3 max-md:py-2">
                    <Link href={`/issues/${i.id}`} className="group block" onClick={(e) => e.stopPropagation()}>
                      <span className="text-xs text-slate">{i.issueNo}</span>
                      <span className="block truncate font-medium text-ink group-hover:text-primary">
                        {i.title}
                      </span>
                    </Link>
                  </td>
                  <td className="w-[15%] max-md:w-[12.5%] px-4 py-3 max-md:px-3 max-md:py-2 text-graphite">{i.department}</td>
                  <td className="w-[15%] max-md:w-[12.5%] px-4 py-3 max-md:px-3 max-md:py-2 text-slate">{i.routing?.categoryName || "—"}</td>
                  <td className="w-[10%] max-md:hidden px-4 py-3 max-md:px-3 max-md:py-2">
                    <StatusBadge status={i.status} />
                  </td>
                  <td className="w-[8%] max-md:hidden px-4 py-3 max-md:px-3 max-md:py-2">
                    <PriorityBadge priority={i.priority} />
                  </td>
                  <td className="w-[8%] max-md:hidden px-4 py-3 max-md:px-3 max-md:py-2">
                    {boardEligible(i) ? (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); void toggleBoard(i); }}
                        disabled={togglingId === i.id}
                        aria-label={
                          i.boardHidden
                            ? `Show ${i.issueNo} on the dashboard board`
                            : `Hide ${i.issueNo} from the dashboard board`
                        }
                        aria-pressed={!!i.boardHidden}
                        className={`btn btn-sm flex items-center gap-1.5 ${i.boardHidden ? "btn-danger" : "btn-primary"}`}
                        style={i.boardHidden ? { background: "var(--color-danger)", color: "#fff", boxShadow: "none", transform: "none" } : {}}
                      >
                        {i.boardHidden ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" aria-hidden />
                            Hidden
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" aria-hidden />
                            Visible
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="text-xs text-stone">—</span>
                    )}
                  </td>
                  <td className="w-[8%] max-md:hidden px-4 py-3 max-md:px-3 max-md:py-2">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); void toggleTracking(i); }}
                      disabled={togglingTrackingId === i.id}
                      aria-label={
                        i.trackingRevoked
                          ? `Restore the public tracking link for ${i.issueNo}`
                          : `Revoke the public tracking link for ${i.issueNo}`
                      }
                      aria-pressed={!!i.trackingRevoked}
                      title={
                        i.trackingRevoked
                          ? "Tracking link revoked — the public link returns 410 Gone"
                          : "Public tracking link active — revoke to stop access"
                      }
                      className={`btn btn-sm flex items-center gap-1.5 ${i.trackingRevoked ? "btn-danger" : "btn-primary"}`}
                      style={i.trackingRevoked ? { background: "var(--color-danger)", color: "#fff", boxShadow: "none", transform: "none" } : {}}
                    >
                      {i.trackingRevoked ? (
                        <>
                          <Link2Off className="h-3.5 w-3.5" aria-hidden />
                          Revoked
                        </>
                      ) : (
                        <>
                          <Link2 className="h-3.5 w-3.5" aria-hidden />
                          Active
                        </>
                      )}
                    </button>
                  </td>
                  <td className="w-[9%] max-md:hidden px-4 py-3 max-md:px-3 max-md:py-2">
                    <span className="block text-graphite">{formatDate(i.createdAt)}</span>
                    <span className="block text-xs text-slate">{i.reporter?.name || "Unknown"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Filters" ref={dialogRef}>
          <div className="animate-overlay-in absolute inset-0 bg-black/40 backdrop-blur-sm dark:bg-black/60" onClick={() => setOpen(false)} aria-hidden />
          <div className="animate-panel-in card relative w-full max-w-lg">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg max-md:text-base font-semibold text-ink">Filters</h2>
                <p className="mt-1 text-sm text-slate">Narrow the history below.</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label="Close">
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 md:gap-6">
              <div>
                <label className="label" htmlFor="filter-from">From</label>
                <input
                  id="filter-from"
                  type="date"
                  value={draft.from}
                  onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
                  className="input"
                />
              </div>
              <div>
                <label className="label" htmlFor="filter-to">To</label>
                <input
                  id="filter-to"
                  type="date"
                  value={draft.to}
                  onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
                  className="input"
                />
              </div>
              <div>
                <label className="label" htmlFor="filter-department">Department</label>
                <select
                  id="filter-department"
                  value={draft.department}
                  onChange={(e) => setDraft((d) => ({ ...d, department: e.target.value }))}
                  className="input"
                >
                  <option value="">All departments</option>
                  {DEPARTMENTS.map((dep) => (
                    <option key={dep} value={dep}>{dep}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="filter-category">Category</label>
                <select
                  id="filter-category"
                  value={draft.category}
                  onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}
                  className="input"
                >
                  <option value="">All categories</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-5">
              <p className="label">Status</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`btn btn-sm ${draft.statusFilter === "all" ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setDraft((d) => ({ ...d, statusFilter: "all" }))}
                >
                  All
                </button>
                {STATUS_FILTER_OPTIONS.map((g) => (
                  <button
                    key={g.key}
                    type="button"
                    className={`btn btn-sm ${
                      draft.statusFilter === g.key ? "btn-primary" : "btn-ghost"
                    }`}
                    onClick={() => setDraft((d) => ({ ...d, statusFilter: g.key }))}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="btn btn-ghost" onClick={resetFilters}>
                Reset
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={applyFilters}>
                Apply filters
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Issue Detail Popup (Mobile) */}
      {selectedIssue && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 max-md:p-3" role="dialog" aria-modal="true" aria-label={`Details for ${selectedIssue.issueNo}`} ref={detailDialogRef}>
          <div className="animate-overlay-in absolute inset-0 bg-black/40 backdrop-blur-sm dark:bg-black/60" onClick={() => setSelectedIssue(null)} aria-hidden />
          <div className="animate-panel-in card relative w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-silver px-5 py-4 max-md:px-4">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wide text-slate">{selectedIssue.issueNo}</p>
                <h2 className="mt-1 font-display text-lg max-md:text-base font-semibold leading-tight text-ink truncate">{selectedIssue.title}</h2>
              </div>
              <button type="button" onClick={() => setSelectedIssue(null)} className="btn btn-ghost btn-sm shrink-0" aria-label="Close">
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
            <div className="px-5 py-4 max-md:px-4 space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate">Status</p>
                  <p className="mt-0.5 font-medium text-graphite"><StatusBadge status={selectedIssue.status} /></p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate">Priority</p>
                  <p className="mt-0.5 font-medium text-graphite"><PriorityBadge priority={selectedIssue.priority} /></p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs uppercase tracking-wide text-slate">Department</p>
                  <p className="mt-0.5 font-medium text-graphite">{selectedIssue.department}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs uppercase tracking-wide text-slate">Category</p>
                  <p className="mt-0.5 font-medium text-graphite">{selectedIssue.routing?.categoryName || "—"}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs uppercase tracking-wide text-slate">Reported</p>
                  <p className="mt-0.5 font-medium text-graphite">{formatDate(selectedIssue.createdAt)}</p>
                  <p className="text-xs text-slate">by {selectedIssue.reporter?.name || "Unknown"}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs uppercase tracking-wide text-slate">Board visibility</p>
                  <button
                    type="button"
                    onClick={() => void toggleBoard(selectedIssue)}
                    disabled={togglingId === selectedIssue.id}
                    aria-label={
                      selectedIssue.boardHidden
                        ? `Show ${selectedIssue.issueNo} on the dashboard board`
                        : `Hide ${selectedIssue.issueNo} from the dashboard board`
                    }
                    aria-pressed={!!selectedIssue.boardHidden}
                    className={`btn btn-sm w-[75%] mx-auto flex items-center justify-center gap-2 ${selectedIssue.boardHidden ? "btn-danger" : "btn-primary"}`}
                    style={selectedIssue.boardHidden ? { background: "var(--color-danger)", color: "#fff", boxShadow: "none", transform: "none" } : {}}
                  >
                    {selectedIssue.boardHidden ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden />
                        Hidden from board
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" aria-hidden />
                        Visible on board
                      </>
                    )}
                  </button>
                </div>
                <div className="col-span-2">
                  <p className="text-xs uppercase tracking-wide text-slate">Tracking link</p>
                  <button
                    type="button"
                    onClick={() => void toggleTracking(selectedIssue)}
                    disabled={togglingTrackingId === selectedIssue.id}
                    aria-label={
                      selectedIssue.trackingRevoked
                        ? `Restore the public tracking link for ${selectedIssue.issueNo}`
                        : `Revoke the public tracking link for ${selectedIssue.issueNo}`
                    }
                    aria-pressed={!!selectedIssue.trackingRevoked}
                    className={`btn btn-sm w-[75%] mx-auto flex items-center justify-center gap-2 ${selectedIssue.trackingRevoked ? "btn-danger" : "btn-primary"}`}
                    style={selectedIssue.trackingRevoked ? { background: "var(--color-danger)", color: "#fff", boxShadow: "none", transform: "none" } : {}}
                  >
                    {selectedIssue.trackingRevoked ? (
                      <>
                        <Link2Off className="h-3.5 w-3.5" aria-hidden />
                        Revoked
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" aria-hidden />
                        Active
                      </>
                    )}
                  </button>
                </div>
              </div>
              <div className="pt-3 border-t border-silver">
                <Link href={`/issues/${selectedIssue.id}`} className="btn btn-primary w-full">
                  Open full issue
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
