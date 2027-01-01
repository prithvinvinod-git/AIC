"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, ChartColumn, ReceiptText } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import { useIssues } from "@/hooks/useIssues";
import { useAuth } from "@/components/auth/AuthProvider";
import { Loading, EmptyState, BoardErrorState } from "@/components/ui/States";
import { StatusBadge } from "@/components/ui/Badge";
import { api, ApiError } from "@/lib/clientApi";
import { CATEGORY_COLORS } from "@/lib/chartColors";
import { assertRouteAccess } from "@/lib/roleGuards";
import { isHazardIssue } from "@/lib/hazard";
import { RequirementCheck } from "@/components/issues/RequirementCheck";
import RequirementDetailModal from "@/components/issues/RequirementDetailModal";
import { RequirementStatusBadge } from "@/components/issues/RequirementStatusBadge";
import { useOptimisticRequirements } from "@/hooks/useOptimisticRequirements";
import { usePurchaseLimit } from "@/hooks/usePurchaseLimit";
import {
  isPendingPrincipalRequirement,
  isRejectedRequirement,
  isRequirementLocked,
} from "@/lib/requirements";
import type { Issue, Requirement } from "@/lib/types";

type Tab = "queue" | "history" | "analytics";

interface PurchaseRecord {
  id?: string;
  item: string;
  qty: number;
  unitPrice: number;
  total: number;
  categoryName: string;
  college: string;
  department: string;
  issueNo: string;
  title: string;
  approvedAt: string;
  approvedBy?: { uid: string; name: string };
  source?: "purchase" | "senior" | "principal";
  seniorApproved?: boolean;
}

interface AnalyticsResponse {
  analytics: {
    year: number;
    total: number;
    count: number;
    avg: number;
    byMonth: { label: string; total: number; count: number }[];
    byCategory: { name: string; total: number }[];
    byCollege: { name: string; total: number }[];
    byDepartment: { name: string; total: number }[];
  };
}

const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString("en-IN")}`;

const sourceLabel = (s?: string) => {
  if (s === "senior") return "Senior";
  if (s === "principal") return "Principal";
  return "Purchase";
};

export default function PurchasePage() {
  const { claims } = useAuth();
  const { issues, error, reload } = useIssues({});
  const purchaseLimit = usePurchaseLimit();
  const [tab, setTab] = useState<Tab>("queue");
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);

  const [history, setHistory] = useState<PurchaseRecord[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  assertRouteAccess(claims, ["purchase"]);

  useEffect(() => {
    if (tab === "history") {
      let alive = true;
      api<{ purchases: PurchaseRecord[] }>(`/api/purchases/history?year=${year}`)
        .then((res) => {
          if (alive) {
            setHistory(res.purchases);
            setHistoryError(null);
          }
        })
        .catch((e) => {
          if (alive) {
            setHistoryError(e instanceof ApiError ? e.message : "Failed to load purchase history.");
            setHistory([]);
          }
        });
      return () => {
        alive = false;
      };
    }
  }, [tab, year]);

  useEffect(() => {
    if (tab === "analytics") {
      let alive = true;
      api<AnalyticsResponse>(`/api/purchases/analytics?year=${year}`)
        .then((res) => {
          if (alive) {
            setAnalytics(res);
            setAnalyticsError(null);
          }
        })
        .catch((e) => {
          if (alive) {
            setAnalyticsError(e instanceof ApiError ? e.message : "Failed to load purchase analytics.");
            setAnalytics(null);
          }
        });
      return () => {
        alive = false;
      };
    }
  }, [tab, year]);

  const loadHistory = useCallback(async () => {
    setHistory(null);
    try {
      const res = await api<{ purchases: PurchaseRecord[] }>(`/api/purchases/history?year=${year}`);
      setHistory(res.purchases);
      setHistoryError(null);
    } catch (e) {
      setHistoryError(e instanceof ApiError ? e.message : "Failed to load purchase history.");
      setHistory([]);
    }
  }, [year]);

  const loadAnalytics = useCallback(async () => {
    setAnalytics(null);
    try {
      const res = await api<AnalyticsResponse>(`/api/purchases/analytics?year=${year}`);
      setAnalytics(res);
      setAnalyticsError(null);
    } catch (e) {
      setAnalyticsError(e instanceof ApiError ? e.message : "Failed to load purchase analytics.");
      setAnalytics(null);
    }
  }, [year]);

  const tabs: [Tab, string, React.ReactNode][] = [
    ["queue", "Queue", <Banknote key="q" className="h-4 w-4" aria-hidden />],
    ["history", "History", <ReceiptText key="h" className="h-4 w-4" aria-hidden />],
    ["analytics", "Analytics", <ChartColumn key="a" className="h-4 w-4" aria-hidden />],
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl max-md:text-xl font-semibold text-ink">Purchases</h1>
          <p className="mt-1 text-sm text-slate">
            {tab === "queue"
              ? "Tick requirements to enter quantity and price and mark fulfilled. Approvals are handled by the Principal."
              : tab === "history"
                ? "Approved purchases recorded on campus."
                : "Spend breakdown across approved purchases."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {tabs.map(([t, label, icon]) => (
            <button
              key={t}
              className={`btn btn-sm ${tab === t ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setTab(t)}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>
      </div>

      <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
        Items with Approval ticked or total above{" "}
        <span className="font-semibold">{inr(purchaseLimit)}</span> go to the Principal for approval.
      </p>

      {tab === "queue" && (
        <QueueTab
          issues={issues}
          error={error}
          reload={reload}
          purchaseLimit={purchaseLimit}
        />
      )}

      {tab === "history" && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium uppercase tracking-wide text-slate" htmlFor="historyYear">
              Year
            </label>
            <YearSelect id="historyYear" value={year} onChange={setYear} currentYear={currentYear} />
          </div>
          {historyError ? (
            <BoardErrorState message={historyError} onRetry={() => void loadHistory()} />
          ) : history === null ? (
            <Loading label="Loading purchase history…" />
          ) : history.length === 0 ? (
            <EmptyState
              icon={<ReceiptText className="h-8 w-8" aria-hidden />}
              title={`No purchases in ${year}`}
              body="Approved purchases will appear here once the purchase team or the Principal approves an item."
            />
          ) : (
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-silver text-left text-xs font-medium uppercase tracking-wide text-slate">
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2">Qty</th>
                    <th className="px-3 py-2">Unit</th>
                    <th className="px-3 py-2">Total</th>
                    <th className="px-3 py-2">Issue</th>
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2">College</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Approved by</th>
                    <th className="px-3 py-2">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((p) => (
                    <tr key={p.id} className="border-b border-silver last:border-0">
                      <td className="px-3 py-2.5 font-medium text-graphite">{p.item}</td>
                      <td className="px-3 py-2.5 text-slate">×{p.qty}</td>
                      <td className="px-3 py-2.5 text-slate">{inr(p.unitPrice)}</td>
                      <td className="px-3 py-2.5 font-semibold text-graphite">{inr(p.total)}</td>
                      <td className="px-3 py-2.5 text-slate">
                        <span className="whitespace-nowrap">{p.issueNo}</span>
                      </td>
                      <td className="px-3 py-2.5 text-slate">{p.categoryName || "—"}</td>
                      <td className="px-3 py-2.5 text-slate">{p.college || "—"}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate">
                        {new Date(p.approvedAt).toLocaleDateString()}
                      </td>
                      <td className="px-3 py-2.5 text-slate">{p.approvedBy?.name || "—"}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`tag ${p.source === "senior" ? "bg-warning-soft text-warning" : "bg-success-soft text-success"}`}
                        >
                          {sourceLabel(p.source)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "analytics" && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium uppercase tracking-wide text-slate" htmlFor="analyticsYear">
              Year
            </label>
            <YearSelect id="analyticsYear" value={year} onChange={setYear} currentYear={currentYear} />
          </div>
          {analyticsError ? (
            <BoardErrorState message={analyticsError} onRetry={() => void loadAnalytics()} />
          ) : analytics === null ? (
            <Loading label="Crunching purchase numbers…" />
          ) : analytics.analytics.count === 0 ? (
            <EmptyState
              icon={<Banknote className="h-8 w-8" aria-hidden />}
              title={`No purchase data for ${year}`}
              body="Approved purchases will be reflected here once items are approved."
            />
          ) : (
            <AnalyticsContent data={analytics.analytics} />
          )}
        </div>
      )}
    </div>
  );
}

function QueueTab({
  issues,
  error,
  reload,
  purchaseLimit,
}: {
  issues: Issue[] | null;
  error: string | null;
  reload: () => void;
  purchaseLimit: number;
}) {
  const router = useRouter();
  const { user, claims } = useAuth();
  const [editing, setEditing] = useState<{ issue: Issue; req: Requirement } | null>(null);
  const { getReq, patchReq } = useOptimisticRequirements({
    limit: purchaseLimit,
    actorUid: user?.uid,
    actorName: user?.displayName || claims?.name || "User",
    onSynced: reload,
  });

  const handleToggleReq = (issue: Issue, r: Requirement) => {
    if (issue.status === "CLOSED" || isRequirementLocked(r) || !r.id) return;
    if (r.resolved) {
      void patchReq(issue, r, { resolved: false });
      return;
    }
    setEditing({ issue, req: r });
  };

  if (!issues) return <Loading label="Loading purchase requests…" />;
  if (error) return <BoardErrorState message={error} onRetry={() => void reload()} />;

  return (
    <>
      {issues.length === 0 ? (
        <EmptyState
          title="No open purchase requirements"
          body="Requirements added to jobs will appear here for fulfillment. Approvals are handled by the Principal."
        />
      ) : (
        <div className="grid items-stretch gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-3">
          {issues.map((issue) => {
            const reqs = issue.requirements.map((r) => getReq(issue, r));
            const pendingCount = reqs.filter((r) => !r.resolved).length;
            const principalPendingCount = reqs.filter(isPendingPrincipalRequirement).length;
            return (
              <div key={issue.id} className={`card flex h-full min-w-0 flex-col gap-3 overflow-hidden${isHazardIssue(issue) ? " card-hazard" : ""}`}>
                <button
                  type="button"
                  className="flex w-full flex-col gap-2 text-left"
                  onClick={() => router.push(`/issues/${issue.id}`)}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-slate">{issue.issueNo}</p>
                      <h3 className="truncate font-display text-base font-medium text-graphite">{issue.title}</h3>
                    </div>
                    <StatusBadge status={issue.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate">
                    <span className="tag tag-outline">{issue.location.name}</span>
                    {issue.routing?.categoryName && (
                      <span className="tag tag-outline">{issue.routing.categoryName}</span>
                    )}
                    {issue.department && <span className="tag tag-outline">{issue.department}</span>}
                  </div>
                </button>

                <ul className="flex flex-col gap-2">
                  {reqs.map((r, i) => {
                    const locked = isRequirementLocked(r) || !r.id || issue.status === "CLOSED";
                    const isRejected = isRejectedRequirement(r);
                    return (
                      <li key={r.id ?? i} className="rounded-lg bg-paper px-3 py-2 text-sm">
                        <div className="flex items-center justify-between gap-2 max-md:flex-wrap">
                          <div className="flex min-w-0 items-center gap-2">
                            <RequirementCheck
                              checked={r.resolved}
                              disabled={locked}
                              onToggle={locked ? undefined : () => handleToggleReq(issue, r)}
                              title={
                                r.resolved
                                  ? "Mark as not fulfilled"
                                  : isRejected
                                    ? "Edit and resubmit"
                                    : "Enter qty & price and mark fulfilled"
                              }
                            />
                            <span className={`min-w-0 truncate ${r.resolved ? "text-slate line-through" : "text-graphite"}`}>
                              {r.item} ×{r.qty}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <RequirementStatusBadge requirement={r} />
                            {isRejected && issue.status !== "CLOSED" && (
                              <button
                                type="button"
                                className="text-xs font-medium text-accent hover:underline"
                                onClick={() => setEditing({ issue, req: r })}
                              >
                                Resubmit
                              </button>
                            )}
                          </div>
                        </div>
                        {r.price != null && r.price > 0 && (
                          <p className="mt-1 pl-7 text-xs text-slate">Unit price: {inr(r.price)}</p>
                        )}
                        {isRejected && r.rejectReason && (
                          <p className="mt-1 pl-7 text-xs text-danger">Reason: {r.rejectReason}</p>
                        )}
                      </li>
                    );
                  })}
                </ul>

                <div className="mt-auto flex flex-col gap-1 text-xs text-slate">
                  {pendingCount > 0 && <p>{pendingCount} open item(s) in this job.</p>}
                  {principalPendingCount > 0 && (
                    <p>{principalPendingCount} item(s) awaiting Principal approval — no action needed from purchase.</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <RequirementDetailModal
          key={editing.req.id ?? editing.req.item}
          open
          onClose={() => setEditing(null)}
          onSave={(values) => {
            void patchReq(editing.issue, editing.req, values);
          }}
          requirement={editing.req}
          canEdit={editing.issue.status !== "CLOSED"}
          purchaseLimit={purchaseLimit}
        />
      )}
    </>
  );
}

function YearSelect({
  id,
  value,
  onChange,
  currentYear,
}: {
  id: string;
  value: number;
  onChange: (year: number) => void;
  currentYear: number;
}) {
  const years = [currentYear, currentYear - 1, currentYear - 2, currentYear - 3];
  return (
    <select id={id} className="input w-auto" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {years.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </select>
  );
}

function AnalyticsContent({ data }: { data: AnalyticsResponse["analytics"] }) {
  const catData = data.byCategory;
  const deptData = data.byDepartment;
  const kpis = [
    { label: "Total spend", value: inr(data.total), tone: "text-ink" },
    { label: "Purchases", value: data.count, tone: "text-ink" },
    { label: "Avg per purchase", value: inr(data.avg), tone: "text-ink" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-5">
        {kpis.map((k) => (
          <div key={k.label} className="kpi">
            <p className="text-xs font-medium uppercase tracking-wide text-slate">{k.label}</p>
            <p className={`mt-2 truncate font-display text-2xl max-md:text-xl font-semibold ${k.tone}`}>{k.value}</p>
          </div>
        ))}
      </div>

      <div className="card">
        <p className="font-medium text-graphite">Monthly spend</p>
        <div className="mt-4 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.byMonth}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e6e2d8" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#a8a29e" />
              <YAxis tick={{ fontSize: 11 }} stroke="#a8a29e" />
              <Tooltip />
              <Bar dataKey="total" name="Spend" fill="#d97757" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-4 md:gap-6 lg:grid-cols-2">
        <div className="card">
          <p className="font-medium text-graphite">By category</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={catData} dataKey="total" nameKey="name" innerRadius={45} outerRadius={80} paddingAngle={2}>
                  {catData.map((_, i) => (
                    <Cell key={i} fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <p className="font-medium text-graphite">By department</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e6e2d8" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#a8a29e" />
                <YAxis tick={{ fontSize: 11 }} stroke="#a8a29e" />
                <Tooltip />
                <Bar dataKey="total" name="Spend" radius={[6, 6, 0, 0]}>
                  {deptData.map((_, i) => (
                    <Cell key={i} fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
