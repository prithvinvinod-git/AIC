"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useState } from "react";
import { ChevronRight, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { api } from "@/lib/clientApi";
import { Loading } from "@/components/ui/States";
import { Modal } from "@/components/ui/Modal";
import { useActionError, useToast } from "@/components/ui/Toast";
import { CATEGORY_SCOPED_ROLES, COLLEGES, DEPARTMENTS_BY_COLLEGE, NO_ASSIGNMENT_ROLES, ROLE_LABEL, type College } from "@/lib/constants";
import { assertRouteAccess } from "@/lib/roleGuards";
import type { AppUser, Category, Team, Role } from "@/lib/types";

const TABS = ["Users", "Teams", "Categories", "Config"] as const;
type Tab = (typeof TABS)[number];

const ALL_ROLES: Role[] = [
  "reporter",
  "validator",
  "hod",
  "principal",
  "maintenance_head",
  "category_head",
  "maintenance",
  "purchase",
  "admin",
];

const USER_TABS = ["Regular users", "Faculties"] as const;
type UserTab = (typeof USER_TABS)[number];

interface UserFilters {
  status: "all" | "active" | "disabled";
  college: string;
  department: string;
  role: string;
  categoryId: string;
}

const EMPTY_USER_FILTERS: UserFilters = {
  status: "all",
  college: "",
  department: "",
  role: "",
  categoryId: "",
};

const FACULTY_ROLES: Role[] = [
  "validator",
  "hod",
  "principal",
  "maintenance_head",
  "category_head",
  "maintenance",
  "purchase",
  "admin",
];

export default function AdminPage() {
  const { claims } = useAuth();
  const [tab, setTab] = useState<Tab>("Users");

  if (!claims) return null;
  assertRouteAccess(claims, ["admin", "principal"]);

  // A principal manages people and org structure but not system config, so
  // their tab strip stops short of Config (SLA defaults, AI, purchase limits).
  // Keyed on role only, which is exactly what requireUserManager/requireAdmin
  // check server-side, so the UI and the API can never disagree.
  const isPrincipal = claims.role === "principal";
  const tabs = isPrincipal ? TABS.filter((t) => t !== "Config") : TABS;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl max-md:text-xl font-semibold text-ink">Admin</h1>
        <p className="mt-1 text-sm text-slate">
          {isPrincipal
            ? "Manage users, teams and categories."
            : "Manage users, teams, categories and SLA defaults."}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button key={t} className={`btn btn-sm ${tab === t ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      {tab === "Users" && <UsersTab />}
      {tab === "Teams" && <TeamsTab />}
      {tab === "Categories" && <CategoriesTab />}
      {tab === "Config" && <ConfigTab />}
    </div>
  );
}

function UsersTab() {
  const { claims } = useAuth();
  const [userTab, setUserTab] = useState<UserTab>("Regular users");
  const [users, setUsers] = useState<AppUser[] | null>(null);
  const [selectedUser, setSelectedUser] = useState<AppUser | null>(null);
  const { showError } = useActionError();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("demo1234");
  const [role, setRole] = useState<Role>("validator");
  const [college, setCollege] = useState<College | "">("");
  const [department, setDepartment] = useState<string>("");
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [userFilters, setUserFilters] = useState<UserFilters>(EMPTY_USER_FILTERS);
  const [draftUserFilters, setDraftUserFilters] = useState<UserFilters>(EMPTY_USER_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);

  // A principal may not grant the admin role — assertMayManageRole rejects it
  // server-side — so hide the option instead of leaving one that 403s.
  const isPrincipal = claims?.role === "principal";
  const assignableRoles = isPrincipal ? ALL_ROLES.filter((r) => r !== "admin") : ALL_ROLES;
  const facultyRoles = isPrincipal ? FACULTY_ROLES.filter((r) => r !== "admin") : FACULTY_ROLES;

  const load = useCallback(async () => {
    try {
      const [res, cats] = await Promise.all([
        api<{ users: AppUser[] }>("/api/admin/users"),
        api<{ categories: Category[] }>("/api/categories"),
      ]);
      setUsers(res.users);
      setCategories(cats.categories);
      setSelectedUser((prev) => {
        if (!prev) return prev;
        const fresh = res.users.find((x) => x.uid === prev.uid);
        return fresh ?? prev;
      });
    } catch (e) {
      showError(e);
      setUsers([]);
    }
  }, [showError]);

  useEffect(() => {
    void load();
  }, [load]);

  const isFaculty = userTab === "Faculties";
  const addRole: Role = isFaculty ? role : "reporter";
  const depts = college ? DEPARTMENTS_BY_COLLEGE[college as College] : [];
  const categoryScoped = (CATEGORY_SCOPED_ROLES as Role[]).includes(addRole);
  const noAssignment = (NO_ASSIGNMENT_ROLES as Role[]).includes(addRole);
  const categoryName = (id?: string) => categories.find((c) => c.id === id)?.name ?? "—";

  // Keep the add-form category picker populated once categories load.
  useEffect(() => {
    if (!categoryId && categories[0]?.id) setCategoryId(categories[0].id as string);
  }, [categoryId, categories]);

  const addUser = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!college) {
        showError(new Error("Please select a college for the new user."));
        return;
      }
      try {
        await api("/api/auth/provision", {
          method: "POST",
          body: JSON.stringify({
            name,
            email,
            password,
            role: addRole,
            college,
            department: noAssignment || categoryScoped ? "" : department,
            ...(categoryScoped ? { categoryId } : {}),
          }),
        });
        setName("");
        setEmail("");
        setDepartment("");
        await load();
      } catch (e2) {
        showError(e2);
      }
    },
    [name, email, password, addRole, college, department, categoryScoped, categoryId, noAssignment, load, showError]
  );

  const updateUser = useCallback(
    async (uid: string, patch: Partial<AppUser>) => {
      try {
        await api(`/api/auth/provision`, {
          method: "PATCH",
          body: JSON.stringify({ uid, ...patch }),
        });
        await load();
      } catch (e) {
        showError(e);
      }
    },
    [load, showError]
  );

  if (!users) return <Loading label="Loading users…" />;

  const activeFilterCount =
    (userFilters.status !== "all" ? 1 : 0) +
    (userFilters.college ? 1 : 0) +
    (userFilters.department ? 1 : 0) +
    (userFilters.role ? 1 : 0) +
    (userFilters.categoryId ? 1 : 0);

  const allDepartments = Array.from(
    new Set([
      ...Object.values(DEPARTMENTS_BY_COLLEGE).flat(),
      ...users.map((u) => u.department).filter(Boolean),
    ])
  ).sort();
  const draftDepts = draftUserFilters.college
    ? DEPARTMENTS_BY_COLLEGE[draftUserFilters.college as College] || []
    : allDepartments;

  const q = userQuery.trim().toLowerCase();
  const matchesFilters = (u: AppUser): boolean => {
    if (userFilters.status === "active" && u.isActive === false) return false;
    if (userFilters.status === "disabled" && u.isActive !== false) return false;
    if (userFilters.college && (u.college || "") !== userFilters.college) return false;
    if (userFilters.department && (u.department || "") !== userFilters.department) return false;
    if (userFilters.role && u.role !== userFilters.role) return false;
    if (userFilters.categoryId && (u.categoryId || "") !== userFilters.categoryId) return false;
    return true;
  };
  const matchesQuery = (u: AppUser): boolean => {
    if (!q) return true;
    const haystack = [
      u.name,
      u.email,
      ROLE_LABEL[u.role],
      u.role,
      u.department,
      u.college,
      u.categoryId ? categoryName(u.categoryId) : "",
      u.categoryName || "",
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  };

  const tabUsers = isFaculty
    ? users.filter((u) => u.role !== "reporter")
    : users.filter((u) => u.role === "reporter");
  const visible = tabUsers.filter((u) => matchesFilters(u) && matchesQuery(u));

  const switchUserTab = (t: UserTab) => {
    setUserTab(t);
    // Role/category/department filters from the other tab's roster shouldn't hide everyone.
    setUserFilters((prev) => ({ ...prev, role: "", categoryId: "", department: "" }));
  };

  const openFilterModal = () => {
    setDraftUserFilters(userFilters);
    setFilterOpen(true);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {USER_TABS.map((t) => (
          <button
            key={t}
            type="button"
            className={`btn btn-sm ${userTab === t ? "btn-primary" : "btn-ghost"}`}
            onClick={() => switchUserTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {!isPrincipal && (
      <form onSubmit={addUser} className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <input className="input" placeholder="Name" required value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input" placeholder="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="input" placeholder="Password" type="text" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        {isFaculty ? (
          <select
            className="input"
            value={role}
            onChange={(e) => {
              const next = e.target.value as Role;
              setRole(next);
              if (next === "maintenance_head" || next === "principal") setDepartment("");
              if ((CATEGORY_SCOPED_ROLES as Role[]).includes(next)) {
                setDepartment("");
                if (categories[0]?.id) setCategoryId((prev) => prev || (categories[0].id as string));
              }
            }}
          >
            {facultyRoles.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        ) : (
          <select className="input" value={addRole} disabled>
            <option value="reporter">{ROLE_LABEL.reporter}</option>
          </select>
        )}
        <button type="submit" className="btn btn-primary btn-sm lg:order-5">
          Add user
        </button>
        <select
          className="input lg:order-6"
          required
          value={college}
          onChange={(e) => {
            const next = e.target.value as College;
            setCollege(next);
            setDepartment("");
          }}
        >
          <option value="">Select college…</option>
          {COLLEGES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {noAssignment ? (
          <select className="input lg:order-7" disabled value="">
            <option value="">
              {addRole === "maintenance_head" ? "— All categories (college-wide)" : "— No department / category"}
            </option>
          </select>
        ) : categoryScoped ? (
          <select
            className="input lg:order-7"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            {categories.length === 0 && <option value="">No categories yet</option>}
            {categories.map((c) => (
              <option key={c.id} value={c.id as string}>
                {c.name}
              </option>
            ))}
          </select>
        ) : (
          <select
            className="input lg:order-7"
            required
            disabled={!college}
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
          >
            <option value="">Select department…</option>
            {depts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}
      </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <input
            type="search"
            value={userQuery}
            onChange={(e) => setUserQuery(e.target.value)}
            placeholder="Search users"
            aria-label={isFaculty ? "Search faculties" : "Search regular users"}
            className="input input-search"
          />
          <Search className="search-input-icon" aria-hidden />
        </div>
        <button
          type="button"
          className="btn btn-secondary ml-auto"
          onClick={openFilterModal}
          aria-haspopup="dialog"
          aria-expanded={filterOpen}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
          Filters
          {activeFilterCount > 0 && (
            <span
              className="tag"
              style={{ background: "var(--color-graphite)", color: "var(--color-white)" }}
            >
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {(activeFilterCount > 0 || userQuery.trim()) && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate">
          <span>
            Showing {visible.length} of {tabUsers.length} {isFaculty ? "faculties" : "regular users"}
          </span>
          <button
            type="button"
            className="underline hover:text-ink"
            onClick={() => {
              setUserQuery("");
              setUserFilters(EMPTY_USER_FILTERS);
            }}
          >
            Clear search & filters
          </button>
        </div>
      )}

      <div className="card flex flex-col overflow-hidden max-h-[480px] max-md:max-h-[70vh]">
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-slate">
              <th className="w-[30%] max-md:w-[40%] border-b border-silver bg-white px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">User</th>
              <th className="w-[17%] max-md:w-[30%] border-b border-silver bg-white px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">College</th>
              <th className="w-[17%] max-md:w-[30%] border-b border-silver bg-white px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">Dept / Category</th>
              <th className="w-[14%] max-md:hidden border-b border-silver bg-white px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">Role</th>
              <th className="w-[22%] max-md:hidden border-b border-silver bg-white px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px] text-right">Actions</th>
            </tr>
          </thead>
        </table>
        <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
            <tbody className="[&_tr:last-child_td]:border-b-0">
              {visible.map((u) => (
                <tr
                  key={u.uid}
                  className="max-md:cursor-pointer max-md:hover:bg-paper/70"
                  onClick={() => {
                    if (window.matchMedia("(max-width: 767.98px)").matches) setSelectedUser(u);
                  }}
                >
                  <td className="w-[30%] max-md:w-[40%] border-b border-silver px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px] min-w-0">
                    <p className="truncate font-medium text-graphite max-md:text-[13px] max-md:leading-tight">{u.name}</p>
                    <p className="truncate text-xs font-medium text-accent max-md:text-[11px] max-md:leading-tight">{ROLE_LABEL[u.role]}</p>
                    <p className="truncate text-xs text-slate max-md:text-[11px] max-md:leading-tight">{u.email}</p>
                  </td>
                  <td className="w-[17%] max-md:w-[30%] truncate border-b border-silver px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px] text-slate max-md:text-[11px]">{u.college || "—"}</td>
                  <td className="w-[17%] max-md:w-[30%] border-b border-silver px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px] text-slate max-md:text-[11px]">{u.role === "maintenance_head"
                    ? "All categories"
                    : u.role === "principal" || u.role === "admin"
                      ? "—"
                      : (CATEGORY_SCOPED_ROLES as Role[]).includes(u.role)
                        ? categoryName(u.categoryId)
                        : u.department || "—"}</td>
                  <td className="w-[14%] max-md:hidden border-b border-silver px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">
                    <select
                      className="input w-full py-1 text-xs max-md:py-0.5 max-md:text-[11px] disabled:cursor-not-allowed disabled:opacity-60"
                      value={u.role}
                      disabled={isPrincipal}
                      onChange={(e) => void updateUser(u.uid || "", { role: e.target.value as Role })}
                    >
                      {assignableRoles.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="w-[22%] max-md:hidden border-b border-silver px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        className={`btn btn-sm max-md:px-2 max-md:py-1 max-md:text-[11px] disabled:cursor-not-allowed disabled:opacity-60 ${u.isActive ? "btn-ghost" : "btn-danger"}`}
                        style={!u.isActive ? { background: "var(--color-danger)", color: "#fff", boxShadow: "none", transform: "none" } : {}}
                        disabled={isPrincipal && u.role === "admin"}
                        onClick={() => void updateUser(u.uid || "", { isActive: !u.isActive })}
                      >
                        {u.isActive ? "Active" : "Disabled"}
                      </button>
                      {claims?.role === "admin" && (
                        <button
                          className="btn btn-sm btn-ghost text-danger hover:bg-danger-soft max-md:px-2 max-md:py-1 max-md:text-[11px]"
                          onClick={async () => {
                            if (!u.uid) return;
                            try {
                              await api(`/api/admin/users?uid=${encodeURIComponent(u.uid)}`, { method: "DELETE" });
                              await load();
                            } catch (e) {
                              showError(e);
                            }
                          }}
                          aria-label={`Delete ${u.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-[16px] py-[24px] text-center text-sm text-slate">
              <p>
                {q || activeFilterCount > 0
                  ? `No ${isFaculty ? "faculties" : "users"} match your search or filters.`
                  : isFaculty
                    ? "No faculties yet."
                    : "No regular users yet."}
              </p>
              {(q || activeFilterCount > 0) && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setUserQuery("");
                    setUserFilters(EMPTY_USER_FILTERS);
                  }}
                >
                  Reset search & filters
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <Modal open={selectedUser !== null} onClose={() => setSelectedUser(null)} title={selectedUser?.name || "User"}>
        <div className="space-y-[14px]">
          <div>
            <p className="break-all text-sm text-slate">{selectedUser?.email}</p>
            <p className="mt-1 text-xs text-slate">
              {selectedUser?.college || "—"}
              {selectedUser?.department ? ` · ${selectedUser.department}` : ""}
            </p>
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate">Role</span>
            <select
              className="input w-full disabled:cursor-not-allowed disabled:opacity-60"
              value={selectedUser?.role}
              disabled={isPrincipal}
              onChange={(e) => selectedUser?.uid && void updateUser(selectedUser.uid, { role: e.target.value as Role })}
            >
              {assignableRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate">College</span>
            <select
              className="input w-full disabled:cursor-not-allowed disabled:opacity-60"
              value={selectedUser?.college || ""}
              disabled={isPrincipal}
              onChange={(e) => {
                if (!selectedUser?.uid) return;
                const next = e.target.value;
                // Re-homing must send college+department together, otherwise the
                // pair goes inconsistent (and dept-scoped roles like validator
                // would be rejected with an empty department).
                const usesDept =
                  !(NO_ASSIGNMENT_ROLES as Role[]).includes(selectedUser.role) &&
                  !(CATEGORY_SCOPED_ROLES as Role[]).includes(selectedUser.role);
                let dept = "";
                if (usesDept) {
                  const available = DEPARTMENTS_BY_COLLEGE[next as College];
                  dept = available.includes(selectedUser.department || "")
                    ? (selectedUser.department as string)
                    : available[0];
                }
                void updateUser(selectedUser.uid, { college: next, department: dept });
              }}
            >
              <option value="" disabled>
                Select college…
              </option>
              {COLLEGES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          {(NO_ASSIGNMENT_ROLES as Role[]).includes(selectedUser?.role ?? ("reporter" as Role)) ? (
            <label className="block">
              <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate">
                {selectedUser?.role === "maintenance_head" ? "Scope" : "Department"}
              </span>
              <select className="input w-full" disabled value="">
                <option value="">
                  {selectedUser?.role === "maintenance_head" ? "— All categories (college-wide)" : "— No department / category"}
                </option>
              </select>
            </label>
          ) : (CATEGORY_SCOPED_ROLES as Role[]).includes(selectedUser?.role ?? ("reporter" as Role)) ? (
            <label className="block">
              <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate">Category</span>
              <select
                className="input w-full disabled:cursor-not-allowed disabled:opacity-60"
                value={selectedUser?.categoryId || ""}
                disabled={isPrincipal}
                onChange={(e) => selectedUser?.uid && void updateUser(selectedUser.uid, { categoryId: e.target.value })}
              >
                <option value="">—</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id as string}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="block">
              <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate">Department</span>
              <select
                className="input w-full disabled:cursor-not-allowed disabled:opacity-60"
                value={selectedUser?.department || ""}
                disabled={isPrincipal}
                onChange={(e) => selectedUser?.uid && void updateUser(selectedUser.uid, { department: e.target.value })}
              >
                <option value="">—</option>
                {selectedUser?.college &&
                  DEPARTMENTS_BY_COLLEGE[selectedUser.college as College].map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {isPrincipal && (
            <p className="text-xs text-slate">
              You can only enable or disable non-admin accounts. Contact an admin to change user details.
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={`btn btn-sm flex-1 disabled:cursor-not-allowed disabled:opacity-60 ${selectedUser?.isActive ? "btn-ghost" : "btn-danger"}`}
              style={selectedUser?.isActive === false ? { background: "var(--color-danger)", color: "#fff", boxShadow: "none", transform: "none" } : {}}
              disabled={isPrincipal && selectedUser?.role === "admin"}
              onClick={() => selectedUser?.uid && void updateUser(selectedUser.uid, { isActive: !selectedUser.isActive })}
            >
              {selectedUser?.isActive ? "Disable account" : "Enable account"}
            </button>
            {claims?.role === "admin" && selectedUser?.uid && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={async () => {
                  if (!selectedUser?.uid) return;
                  try {
                    await api(`/api/admin/users?uid=${encodeURIComponent(selectedUser.uid)}`, { method: "DELETE" });
                    setSelectedUser(null);
                    await load();
                  } catch (e) {
                    showError(e);
                  }
                }}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete
              </button>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        title={isFaculty ? "Filter faculties" : "Filter regular users"}
      >
        <div className="space-y-[12px]">
          <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate">Status</span>
            <select
              className="input w-full"
              value={draftUserFilters.status}
              onChange={(e) =>
                setDraftUserFilters((prev) => ({
                  ...prev,
                  status: e.target.value as UserFilters["status"],
                }))
              }
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate">College</span>
            <select
              className="input w-full"
              value={draftUserFilters.college}
              onChange={(e) => {
                const nextCollege = e.target.value;
                setDraftUserFilters((prev) => ({
                  ...prev,
                  college: nextCollege,
                  department:
                    nextCollege &&
                    prev.department &&
                    !(DEPARTMENTS_BY_COLLEGE[nextCollege as College] || []).includes(prev.department)
                      ? ""
                      : prev.department,
                }));
              }}
            >
              <option value="">All colleges</option>
              {COLLEGES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate">Department</span>
            <select
              className="input w-full"
              value={draftUserFilters.department}
              onChange={(e) => setDraftUserFilters((prev) => ({ ...prev, department: e.target.value }))}
            >
              <option value="">All departments</option>
              {draftDepts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          {isFaculty && (
            <>
              <label className="block">
                <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate">Role</span>
                <select
                  className="input w-full"
                  value={draftUserFilters.role}
                  onChange={(e) => setDraftUserFilters((prev) => ({ ...prev, role: e.target.value }))}
                >
                  <option value="">All roles</option>
                  {FACULTY_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate">Category</span>
                <select
                  className="input w-full"
                  value={draftUserFilters.categoryId}
                  onChange={(e) =>
                    setDraftUserFilters((prev) => ({ ...prev, categoryId: e.target.value }))
                  }
                >
                  <option value="">All categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setDraftUserFilters(EMPTY_USER_FILTERS)}
            >
              Reset
            </button>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilterOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setUserFilters(draftUserFilters);
                  setFilterOpen(false);
                }}
              >
                Apply filters
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function memberTagStyle(checked: boolean): React.CSSProperties | undefined {
  if (!checked) return undefined;
  return {
    background: "var(--color-ink)",
    color: "var(--color-paper)",
    borderColor: "var(--color-ink)",
  };
}

function inactiveTagStyle(active: boolean): React.CSSProperties | undefined {
  return active ? undefined : { background: "var(--color-danger-soft)", color: "var(--color-danger)" };
}

function TeamsTab() {
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [members, setMembers] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState(false);
  const { showError } = useActionError();
  const { show: showToast } = useToast();

  // Selected team modal state — derived from `teams` so reloads stay in sync.
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const selectedTeam = teams?.find((t) => t.id === selectedTeamId) ?? null;
  const [editName, setEditName] = useState("");
  const [editCategoryId, setEditCategoryId] = useState("");
  const [editMembers, setEditMembers] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "toggle" | "delete" | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [t, u, c] = await Promise.all([
        api<{ teams: Team[] }>("/api/admin/teams"),
        api<{ users: AppUser[] }>("/api/admin/users"),
        api<{ categories: Category[] }>("/api/admin/categories"),
      ]);
      setTeams(t.teams);
      setUsers(u.users);
      setCategories(c.categories);
      setCategoryId((prev) => prev || c.categories[0]?.id || "");
    } catch (e) {
      setFailed(true);
      showError(e);
    }
  }, [showError]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!categoryId) {
        showError(new Error("Please select a category for the team."));
        return;
      }
      setCreating(true);
      try {
        await api("/api/admin/teams", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), categoryId, members, isActive: true }),
        });
        setName("");
        setMembers([]);
        showToast({ title: "Team created", message: `"${name.trim()}" is ready to use.`, type: "success" });
        await load();
      } catch (e2) {
        showError(e2);
      } finally {
        setCreating(false);
      }
    },
    [name, categoryId, members, load, showError, showToast]
  );

  const openTeam = useCallback((t: Team) => {
    setSelectedTeamId(t.id || null);
    setEditName(t.name);
    setEditCategoryId(t.categoryId || "");
    setEditMembers(t.members || []);
    setConfirmDelete(false);
    setActionError(null);
  }, []);

  const closeTeam = useCallback(() => {
    setSelectedTeamId(null);
    setConfirmDelete(false);
    setActionError(null);
  }, []);

  const saveTeam = async () => {
    if (!selectedTeam?.id) return;
    if (!editName.trim()) {
      setActionError("Team name is required.");
      return;
    }
    if (!editCategoryId) {
      setActionError("Please choose a category for this team.");
      return;
    }
    setBusy("save");
    setActionError(null);
    try {
      await api(`/api/admin/teams/${selectedTeam.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editName.trim(),
          categoryId: editCategoryId,
          members: editMembers,
        }),
      });
      showToast({ title: "Team updated", message: `"${editName.trim()}" was saved.`, type: "success" });
      closeTeam();
      await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not save team.");
    } finally {
      setBusy(null);
    }
  };

  const toggleTeamActive = async () => {
    if (!selectedTeam?.id) return;
    const nextActive = !(selectedTeam.isActive !== false);
    setBusy("toggle");
    setActionError(null);
    try {
      await api(`/api/admin/teams/${selectedTeam.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: nextActive }),
      });
      showToast({
        title: nextActive ? "Team enabled" : "Team disabled",
        message: nextActive
          ? `"${selectedTeam.name}" is active again.`
          : `"${selectedTeam.name}" is hidden from assignment until re-enabled.`,
        type: "success",
      });
      closeTeam();
      await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not update team status.");
    } finally {
      setBusy(null);
    }
  };

  const deleteTeam = async () => {
    if (!selectedTeam?.id) return;
    setBusy("delete");
    setActionError(null);
    try {
      await api(`/api/admin/teams/${selectedTeam.id}`, { method: "DELETE" });
      showToast({ title: "Team deleted", message: `"${selectedTeam.name}" was permanently removed.`, type: "success" });
      closeTeam();
      await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not delete team.");
      setConfirmDelete(false);
    } finally {
      setBusy(null);
    }
  };

  const maintenanceStaff = users.filter((u) => u.role === "maintenance");
  const categoryName = (id?: string) =>
    categories.find((c) => c.id === id)?.name || id || "—";
  const memberNames = (uids: string[]) =>
    uids
      .map((uid) => users.find((u) => u.uid === uid)?.name)
      .filter(Boolean)
      .join(", ");

  if (failed) {
    return (
      <div className="card flex flex-col items-start gap-3">
        <p className="text-sm text-slate">Couldn&apos;t load teams.</p>
        <button className="btn btn-ghost btn-sm" onClick={() => void load()}>
          Retry
        </button>
      </div>
    );
  }

  if (!teams) return <Loading label="Loading teams…" />;

  const teamActive = selectedTeam ? selectedTeam.isActive !== false : true;
  // Include current category in options even if it is inactive or missing from the list.
  const teamCategoryOptions = [...categories];
  if (editCategoryId && !teamCategoryOptions.some((c) => c.id === editCategoryId)) {
    teamCategoryOptions.push({ id: editCategoryId, name: editCategoryId, isActive: false, slaResponseHours: 0, slaResolutionHours: 0 });
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={create} className="card flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <input className="input" placeholder="Team name (e.g. Electrical Crew)" required value={name} onChange={(e) => setName(e.target.value)} />
          <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Team category">
            <option value="">Category…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <p className="label">Members</p>
          <div className="flex flex-wrap gap-2">
            {maintenanceStaff.map((u) => {
              const checked = members.includes(u.uid || "");
              return (
                <button
                  key={u.uid}
                  type="button"
                  aria-pressed={checked}
                  className={`tag ${checked ? "" : "tag-outline"}`}
                  style={memberTagStyle(checked)}
                  onClick={() =>
                    setMembers((prev) =>
                      checked ? prev.filter((m) => m !== u.uid) : [...prev, u.uid || ""]
                    )
                  }
                >
                  {u.name}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={creating || !name.trim() || !categoryId}>
            {creating ? "Creating…" : "Create team"}
          </button>
        </div>
      </form>

      <p className="text-xs text-slate">Click a team to edit its details, disable/enable it, or delete it.</p>

      <div className="card overflow-x-auto transition-all duration-200 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] hover:rounded-xl">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-silver text-left text-xs uppercase tracking-wide text-slate">
              <th className="px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">Team</th>
              <th className="px-[12px] py-[10px] max-md:hidden">Category</th>
              <th className="px-[12px] py-[10px] max-md:hidden">Members</th>
              <th className="px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">Status</th>
              <th className="w-[92px] px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {teams.map((t) => {
              const active = t.isActive !== false;
              return (
                <tr
                  key={t.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`Manage team ${t.name}`}
                  className="cursor-pointer border-b border-silver last:border-0 hover:bg-silver/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                  onClick={() => openTeam(t)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openTeam(t);
                    }
                  }}
                >
                  <td className="px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">
                    <div className="font-medium text-graphite">{t.name}</div>
                    <div className="mt-0.5 text-xs text-slate md:hidden">
                      {categoryName(t.categoryId)} · {(t.members || []).length} staff
                    </div>
                  </td>
                  <td className="px-[12px] py-[10px] text-slate max-md:hidden">{categoryName(t.categoryId)}</td>
                  <td className="px-[12px] py-[10px] text-slate max-md:hidden" title={memberNames(t.members || [])}>
                    {(t.members || []).length} staff
                  </td>
                  <td className="px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">
                    <span className="tag" style={inactiveTagStyle(active)}>
                      {active ? "Active" : "Disabled"}
                    </span>
                  </td>
                  <td className="px-[12px] py-[10px] text-right max-md:px-[10px] max-md:py-[6px]">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm hidden md:inline-flex"
                        onClick={(e) => { e.stopPropagation(); openTeam(t); }}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.stopPropagation(); } }}
                      >
                        Edit
                      </button>
                      <ChevronRight className="h-[16px] w-[16px] text-slate" aria-hidden />
                    </div>
                  </td>
                </tr>
              );
            })}
            {teams.length === 0 && (
              <tr>
                <td colSpan={5} className="px-[16px] py-[24px] text-center text-sm text-slate">
                  No teams yet. Create one above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal open={selectedTeam !== null} onClose={closeTeam} title={selectedTeam?.name || "Team"} maxWidthClass="max-w-lg">
        {selectedTeam && (
          <div className="flex flex-col gap-[14px]">
            <div>
              <label className="label" htmlFor="team-edit-name">Team name</label>
              <input
                id="team-edit-name"
                className="input"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Team name"
              />
            </div>
            <div>
              <label className="label" htmlFor="team-edit-category">Category</label>
              <select
                id="team-edit-category"
                className="input"
                value={editCategoryId}
                onChange={(e) => setEditCategoryId(e.target.value)}
              >
                <option value="">Select category…</option>
                {teamCategoryOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <p className="label">Members ({editMembers.length})</p>
              <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
                {maintenanceStaff.map((u) => {
                  const checked = editMembers.includes(u.uid || "");
                  return (
                    <button
                      key={u.uid}
                      type="button"
                      aria-pressed={checked}
                      className={`tag ${checked ? "" : "tag-outline"}`}
                      style={memberTagStyle(checked)}
                      onClick={() =>
                        setEditMembers((prev) =>
                          checked ? prev.filter((m) => m !== u.uid) : [...prev, u.uid || ""]
                        )
                      }
                    >
                      {u.name}
                    </button>
                  );
                })}
                {maintenanceStaff.length === 0 && (
                  <p className="text-xs text-slate">No maintenance staff accounts found.</p>
                )}
              </div>
            </div>

            {actionError && (
              <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{actionError}</p>
            )}

            {confirmDelete ? (
              <div className="flex flex-col gap-3 rounded-xl border border-danger p-3" style={{ background: "var(--color-danger-soft)" }}>
                <p className="text-sm text-ink">
                  Permanently delete <span className="font-semibold">{selectedTeam.name}</span>? This
                  removes the team for good. Use <span className="font-medium">Disable</span> instead if
                  you only want to hide it from new assignments.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setConfirmDelete(false)}
                    disabled={busy !== null}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void deleteTeam()}
                    disabled={busy !== null}
                  >
                    {busy === "delete" ? "Deleting…" : "Yes, delete permanently"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-silver pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void toggleTeamActive()}
                    disabled={busy !== null}
                  >
                    {busy === "toggle" ? "Updating…" : teamActive ? "Disable" : "Enable"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      setConfirmDelete(true);
                      setActionError(null);
                    }}
                    disabled={busy !== null}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    Delete
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={closeTeam} disabled={busy !== null}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void saveTeam()}
                    disabled={busy !== null || !editName.trim() || !editCategoryId}
                  >
                    {busy === "save" ? "Saving…" : "Save changes"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

function CategoriesTab() {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [heads, setHeads] = useState<AppUser[]>([]);
  const [name, setName] = useState("");
  const [headUid, setHeadUid] = useState("");
  const [headBusyId, setHeadBusyId] = useState<string | null>(null);
  const { showError } = useActionError();
  const { show: showToast } = useToast();

  // Selected category modal state — derived from `categories` so reloads stay fresh.
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const selectedCategory = categories?.find((c) => c.id === selectedCategoryId) ?? null;
  const [editName, setEditName] = useState("");
  const [editHeadUid, setEditHeadUid] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editSlaResponse, setEditSlaResponse] = useState("12");
  const [editSlaResolution, setEditSlaResolution] = useState("72");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "toggle" | "delete" | null>(null);

  const load = useCallback(async () => {
    try {
      const [c, u] = await Promise.all([
        api<{ categories: Category[] }>("/api/admin/categories"),
        api<{ users: AppUser[] }>("/api/admin/users"),
      ]);
      setCategories(c.categories);
      setHeads(u.users.filter((x) => x.role === "category_head"));
    } catch (e) {
      showError(e);
      setCategories([]);
    }
  }, [showError]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      try {
        await api("/api/admin/categories", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            headUid: headUid || "",
            slaResponseHours: 12,
            slaResolutionHours: 72,
            isActive: true,
          }),
        });
        setName("");
        setHeadUid("");
        showToast({ title: "Category added", message: `"${name.trim()}" was created.`, type: "success" });
        await load();
      } catch (e2) {
        showError(e2);
      }
    },
    [name, headUid, load, showError, showToast]
  );

  const setHead = useCallback(
    async (id: string | undefined, uid: string) => {
      if (!id) return;
      setHeadBusyId(id);
      try {
        // Send "" (not undefined) so clearing to "None" actually writes the clear.
        await api(`/api/admin/categories/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ headUid: uid || "" }),
        });
        await load();
      } catch (e2) {
        showError(e2);
      } finally {
        setHeadBusyId(null);
      }
    },
    [load, showError]
  );

  const openCategory = useCallback((c: Category) => {
    setSelectedCategoryId(c.id || null);
    setEditName(c.name);
    setEditHeadUid(c.headUid || "");
    setEditDescription(c.description || "");
    setEditSlaResponse(String(c.slaResponseHours ?? 12));
    setEditSlaResolution(String(c.slaResolutionHours ?? 72));
    setConfirmDelete(false);
    setActionError(null);
  }, []);

  const closeCategory = useCallback(() => {
    setSelectedCategoryId(null);
    setConfirmDelete(false);
    setActionError(null);
  }, []);

  const saveCategory = async () => {
    if (!selectedCategory?.id) return;
    const resH = Number(editSlaResponse);
    const resolH = Number(editSlaResolution);
    if (!editName.trim()) {
      setActionError("Category name is required.");
      return;
    }
    if (editSlaResponse.trim() === "" || !Number.isFinite(resH) || resH < 0) {
      setActionError("Response SLA must be a number of hours (0 or more).");
      return;
    }
    if (editSlaResolution.trim() === "" || !Number.isFinite(resolH) || resolH < 0) {
      setActionError("Resolution SLA must be a number of hours (0 or more).");
      return;
    }
    setBusy("save");
    setActionError(null);
    try {
      await api(`/api/admin/categories/${selectedCategory.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editName.trim(),
          headUid: editHeadUid || "",
          description: editDescription.trim(),
          slaResponseHours: resH,
          slaResolutionHours: resolH,
        }),
      });
      showToast({ title: "Category updated", message: `"${editName.trim()}" was saved.`, type: "success" });
      closeCategory();
      await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not save category.");
    } finally {
      setBusy(null);
    }
  };

  const toggleCategoryActive = async () => {
    if (!selectedCategory?.id) return;
    const nextActive = !(selectedCategory.isActive !== false);
    setBusy("toggle");
    setActionError(null);
    try {
      await api(`/api/admin/categories/${selectedCategory.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: nextActive }),
      });
      showToast({
        title: nextActive ? "Category enabled" : "Category disabled",
        message: nextActive
          ? `"${selectedCategory.name}" is available again.`
          : `"${selectedCategory.name}" is hidden from new reports until re-enabled.`,
        type: "success",
      });
      closeCategory();
      await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not update category status.");
    } finally {
      setBusy(null);
    }
  };

  const deleteCategory = async () => {
    if (!selectedCategory?.id) return;
    setBusy("delete");
    setActionError(null);
    try {
      await api(`/api/admin/categories/${selectedCategory.id}`, { method: "DELETE" });
      showToast({
        title: "Category deleted",
        message: `"${selectedCategory.name}" was permanently removed.`,
        type: "success",
      });
      closeCategory();
      await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not delete category.");
      setConfirmDelete(false);
    } finally {
      setBusy(null);
    }
  };

  const headName = (uid?: string) =>
    uid ? heads.find((h) => h.uid === uid)?.name || "Assigned" : "None";

  if (!categories) return <Loading label="Loading categories…" />;

  const catActive = selectedCategory ? selectedCategory.isActive !== false : true;
  const headOptions = [...heads];
  if (editHeadUid && !headOptions.some((h) => h.uid === editHeadUid)) {
    headOptions.push({ uid: editHeadUid, name: "Current category head", role: "category_head", email: "", department: "", isActive: true, createdAt: "" });
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={create} className="card flex flex-wrap items-end gap-3">
        <input className="input flex-1" placeholder="Category name (e.g. HVAC)" required value={name} onChange={(e) => setName(e.target.value)} />
        <div>
          <label className="label" htmlFor="cat-head">
            Category head
          </label>
          <select id="cat-head" className="input" value={headUid} onChange={(e) => setHeadUid(e.target.value)}>
            <option value="">None</option>
            {heads.map((h) => (
              <option key={h.uid} value={h.uid || ""}>
                {h.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-primary btn-sm" disabled={!name.trim()}>
          Add category
        </button>
      </form>

      <p className="text-xs text-slate">Click a category to edit its SLA, head and description, disable/enable it, or delete it.</p>

      <div className="card overflow-x-auto transition-all duration-200 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] hover:rounded-xl">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-silver text-left text-xs uppercase tracking-wide text-slate">
              <th className="px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">Name</th>
              <th className="px-[12px] py-[10px] max-md:hidden">Category head</th>
              <th className="px-[12px] py-[10px] max-md:hidden">Response SLA (h)</th>
              <th className="px-[12px] py-[10px] max-md:hidden">Resolution SLA (h)</th>
              <th className="px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">Status</th>
              <th className="w-[92px] px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => {
              const active = c.isActive !== false;
              return (
                <tr
                  key={c.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`Manage category ${c.name}`}
                  className="cursor-pointer border-b border-silver last:border-0 hover:bg-silver/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                  onClick={() => openCategory(c)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openCategory(c);
                    }
                  }}
                >
                  <td className="px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">
                    <div className="font-medium text-graphite">{c.name}</div>
                    <div className="mt-0.5 text-xs text-slate md:hidden">
                      Head: {headName(c.headUid)} · SLA {c.slaResponseHours}h / {c.slaResolutionHours}h
                    </div>
                  </td>
                  <td className="px-[12px] py-[10px] max-md:hidden" onClick={(e) => e.stopPropagation()}>
                    <select
                      className="input w-auto py-1 text-xs"
                      style={{ padding: "4px 28px 4px 10px" }}
                      value={c.headUid || ""}
                      disabled={headBusyId === c.id}
                      aria-label={`Category head for ${c.name}`}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        e.stopPropagation();
                        void setHead(c.id, e.target.value);
                      }}
                    >
                      <option value="">None</option>
                      {heads.map((h) => (
                        <option key={h.uid} value={h.uid || ""}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-[12px] py-[10px] text-slate max-md:hidden">{c.slaResponseHours}</td>
                  <td className="px-[12px] py-[10px] text-slate max-md:hidden">{c.slaResolutionHours}</td>
                  <td className="px-[12px] py-[10px] max-md:px-[10px] max-md:py-[6px]">
                    <span className="tag" style={inactiveTagStyle(active)}>
                      {active ? "Active" : "Disabled"}
                    </span>
                  </td>
                  <td className="px-[12px] py-[10px] text-right max-md:px-[10px] max-md:py-[6px]">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm hidden md:inline-flex"
                        onClick={(e) => { e.stopPropagation(); openCategory(c); }}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.stopPropagation(); } }}
                      >
                        Edit
                      </button>
                      <ChevronRight className="h-[16px] w-[16px] text-slate" aria-hidden />
                    </div>
                  </td>
                </tr>
              );
            })}
            {categories.length === 0 && (
              <tr>
                <td colSpan={6} className="px-[16px] py-[24px] text-center text-sm text-slate">
                  No categories yet. Add one above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={selectedCategory !== null}
        onClose={closeCategory}
        title={selectedCategory?.name || "Category"}
        maxWidthClass="max-w-lg"
      >
        {selectedCategory && (
          <div className="flex flex-col gap-[14px]">
            <div>
              <label className="label" htmlFor="cat-edit-name">Category name</label>
              <input
                id="cat-edit-name"
                className="input"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Category name"
              />
            </div>
            <div>
              <label className="label" htmlFor="cat-edit-head">Category head</label>
              <select
                id="cat-edit-head"
                className="input"
                value={editHeadUid}
                onChange={(e) => setEditHeadUid(e.target.value)}
              >
                <option value="">None</option>
                {headOptions.map((h) => (
                  <option key={h.uid} value={h.uid || ""}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="cat-edit-desc">Description (optional)</label>
              <textarea
                id="cat-edit-desc"
                className="input"
                rows={2}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder="What does this category cover?"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
              <div>
                <label className="label" htmlFor="cat-edit-resp">Response SLA (hours)</label>
                <input
                  id="cat-edit-resp"
                  type="number"
                  min={0}
                  step="0.5"
                  className="input"
                  value={editSlaResponse}
                  onChange={(e) => setEditSlaResponse(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="cat-edit-resol">Resolution SLA (hours)</label>
                <input
                  id="cat-edit-resol"
                  type="number"
                  min={0}
                  step="0.5"
                  className="input"
                  value={editSlaResolution}
                  onChange={(e) => setEditSlaResolution(e.target.value)}
                />
              </div>
            </div>

            {actionError && (
              <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{actionError}</p>
            )}

            {confirmDelete ? (
              <div
                className="flex flex-col gap-3 rounded-xl border border-danger p-3"
                style={{ background: "var(--color-danger-soft)" }}
              >
                <p className="text-sm text-ink">
                  Permanently delete <span className="font-semibold">{selectedCategory.name}</span>?
                  This removes the category and clears it from users assigned to it. Existing issue
                  history is kept. Use <span className="font-medium">Disable</span> instead to hide it
                  temporarily.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setConfirmDelete(false)}
                    disabled={busy !== null}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void deleteCategory()}
                    disabled={busy !== null}
                  >
                    {busy === "delete" ? "Deleting…" : "Yes, delete permanently"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-silver pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void toggleCategoryActive()}
                    disabled={busy !== null}
                  >
                    {busy === "toggle" ? "Updating…" : catActive ? "Disable" : "Enable"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      setConfirmDelete(true);
                      setActionError(null);
                    }}
                    disabled={busy !== null}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    Delete
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={closeCategory}
                    disabled={busy !== null}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void saveCategory()}
                    disabled={busy !== null || !editName.trim()}
                  >
                    {busy === "save" ? "Saving…" : "Save changes"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

function ConfigTab() {
  const [config, setConfig] = useState<{ feedbackGraceHours?: number; assignmentMode?: string; purchaseApprovalLimit?: number; aiEnabled?: boolean; aiThreshold?: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const { showError } = useActionError();

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await api<{ config: { feedbackGraceHours: number; assignmentMode: string; purchaseApprovalLimit: number; ai: { enabled: boolean; threshold: number } } }>("/api/admin/config");
      setConfig({
        feedbackGraceHours: res.config.feedbackGraceHours,
        assignmentMode: res.config.assignmentMode,
        purchaseApprovalLimit: res.config.purchaseApprovalLimit,
        aiEnabled: res.config.ai.enabled,
        aiThreshold: res.config.ai.threshold,
      });
    } catch (e) {
      setFailed(true);
      showError(e);
    }
  }, [showError]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSaved(false);
      try {
        await api("/api/admin/config", {
          method: "PATCH",
          body: JSON.stringify({
            feedbackGraceHours: config?.feedbackGraceHours,
            assignmentMode: config?.assignmentMode,
            purchaseApprovalLimit: config?.purchaseApprovalLimit,
            ai: { enabled: config?.aiEnabled, threshold: config?.aiThreshold },
          }),
        });
        setSaved(true);
      } catch (e2) {
        showError(e2);
      }
    },
    [config, showError]
  );

  if (failed) {
    return (
      <div className="card flex flex-col items-start gap-3">
        <p className="text-sm text-slate">Couldn&apos;t load configuration.</p>
        <button className="btn btn-ghost btn-sm" onClick={() => void load()}>
          Retry
        </button>
      </div>
    );
  }

  if (!config) return <Loading label="Loading config…" />;

  return (
    <form onSubmit={save} className="card flex max-w-xl flex-col gap-4">
      <div className="grid grid-cols-2 max-md:grid-cols-1 gap-4">
        <div>
          <label className="label" htmlFor="grace">
            Feedback grace (hours)
          </label>
          <input
            id="grace"
            className="input"
            type="number"
            min={1}
            value={config.feedbackGraceHours}
            onChange={(e) => setConfig({ ...config, feedbackGraceHours: Number(e.target.value) })}
          />
        </div>
        <div>
          <label className="label" htmlFor="mode">
            Assignment mode
          </label>
          <select
            id="mode"
            className="input"
            value={config.assignmentMode}
            onChange={(e) => setConfig({ ...config, assignmentMode: e.target.value })}
          >
            <option value="claim">Claim</option>
            <option value="assign">Assign</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="purchaseLimit">
            Purchase approval limit (₹)
          </label>
          <input
            id="purchaseLimit"
            className="input"
            type="number"
            min={0}
            step="any"
            value={config.purchaseApprovalLimit ?? 0}
            onChange={(e) => setConfig({ ...config, purchaseApprovalLimit: Number(e.target.value) })}
          />
          <p className="mt-1 text-xs text-slate">Requirements with Approval ticked or above this total need Principal approval.</p>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm text-slate">
        <input
          type="checkbox"
          checked={Boolean(config.aiEnabled)}
          onChange={(e) => setConfig({ ...config, aiEnabled: e.target.checked })}
        />
        Enable AI assistance
      </label>
      {saved && <p className="text-sm text-success">Configuration saved.</p>}
      <div>
        <button type="submit" className="btn btn-primary btn-sm">
          Save configuration
        </button>
      </div>
    </form>
  );
}
