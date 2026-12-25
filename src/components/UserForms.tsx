"use client";

import { startTransition, useActionState, useState } from "react";
import { addUser, deleteUser, saveRoles, saveUser, type UserState } from "@/app/users";
import { permissionsFor, ROLES, type Permission, type Role } from "@/lib/permissions";

type Kind = "VENDOR" | "DEALER" | "ADMIN";
export type UserRow = { id: string; name: string; email: string; role: Role; permissions: string[]; active: boolean; warehouseId: string | null };
type Warehouse = { id: string; name: string };

/** Which warehouse someone works in; only shown to vendors that have any. */
const WarehouseSelect = ({ warehouses, value, onChange }: { warehouses: Warehouse[]; value: string; onChange: (id: string) => void }) => (
  <label className="w-full sm:w-48">
    <span className="label">Warehouse</span>
    <select name="warehouseId" value={value} onChange={(e) => onChange(e.target.value)} className="input">
      <option value="">All warehouses</option>
      {warehouses.map((w) => (
        <option key={w.id} value={w.id}>
          {w.name}
        </option>
      ))}
    </select>
  </label>
);

/** Sends the form without React clearing what was typed. */
function keep(action: (data: FormData) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
}

const note = (state: UserState) => (
  <>
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {state.done && <p className="text-sm text-green-700">{state.done}</p>}
  </>
);

const RoleSelect = ({ value, onChange }: { value: Role; onChange?: (role: Role) => void }) => (
  <select name="role" value={value} onChange={(e) => onChange?.(e.target.value as Role)} className="input">
    {Object.entries(ROLES).map(([key, label]) => (
      <option key={key} value={key}>
        {label}
      </option>
    ))}
  </select>
);

export function AddUserForm({ kind, warehouses }: { kind: Kind; warehouses: Warehouse[] }) {
  const [warehouseId, setWarehouseId] = useState("");
  const [state, action, pending] = useActionState<UserState, FormData>(addUser, {});
  const [role, setRole] = useState<Role>(kind === "ADMIN" ? "ADMIN" : "SALES");
  return (
    <form key={state.done ?? ""} action={action} onSubmit={keep(action)} className="card grid gap-3 p-4 text-sm sm:grid-cols-5">
      <label>
        <span className="label">Name</span>
        <input name="name" required className="input" />
      </label>
      <label>
        <span className="label">Email</span>
        <input name="email" type="email" required autoComplete="off" className="input" />
      </label>
      <label>
        <span className="label">Password (10+ characters)</span>
        <input name="password" type="password" required minLength={10} autoComplete="new-password" className="input" />
      </label>
      {kind !== "ADMIN" && (
        <label>
          <span className="label">Role</span>
          <RoleSelect value={role} onChange={setRole} />
        </label>
      )}
      {role !== "ADMIN" && warehouses.length > 0 && (
        <WarehouseSelect warehouses={warehouses} value={warehouseId} onChange={setWarehouseId} />
      )}
      <div className="self-end">
        <button disabled={pending} className="btn-primary w-full">
          + Add user
        </button>
      </div>
      <div className="sm:col-span-5">{note(state)}</div>
    </form>
  );
}

export function RoleSettings({ kind, usual }: { kind: Kind; usual: Record<Role, Permission[]> }) {
  const [state, action, pending] = useActionState<UserState, FormData>(saveRoles, {});
  const [ticked, setTicked] = useState(
    () => new Set([...usual.MANAGER.map((p) => `MANAGER_${p}`), ...usual.SALES.map((p) => `SALES_${p}`)]),
  );
  const box = (role: "MANAGER" | "SALES", key: string, label: string) => {
    const name = `${role}_${key}`;
    return (
      <input
        type="checkbox"
        name={name}
        aria-label={`${ROLES[role]}: ${label}`}
        checked={ticked.has(name)}
        onChange={(e) => {
          const next = new Set(ticked);
          if (e.target.checked) next.add(name);
          else next.delete(name);
          setTicked(next);
        }}
        className="size-4"
      />
    );
  };
  return (
    <form action={action} onSubmit={keep(action)} className="card space-y-3 p-4 text-sm">
      <div>
        <h2 className="font-semibold">What each role can do</h2>
        <p className="text-xs text-zinc-500">
          Saving applies to everyone with that role, replacing changes made on one person. Admins can always do everything.
        </p>
      </div>
      <table className="w-full max-w-2xl">
        <thead className="text-left text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            <th className="py-1.5">Can do</th>
            <th className="w-24 py-1.5 text-center">Manager</th>
            <th className="w-24 py-1.5 text-center">Sales person</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {permissionsFor(kind).map(([key, label]) => (
            <tr key={key}>
              <td className="py-1.5">{label}</td>
              <td className="text-center">{box("MANAGER", key, label)}</td>
              <td className="text-center">{box("SALES", key, label)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {note(state)}
      <button disabled={pending} className="btn-primary">
        Save roles
      </button>
    </form>
  );
}

export function UserCard({ user, kind, usual, warehouses }: { user: UserRow; kind: Kind; usual: Record<Role, Permission[]>; warehouses: Warehouse[] }) {
  const [warehouseId, setWarehouseId] = useState(user.warehouseId ?? "");
  const [state, action, pending] = useActionState<UserState, FormData>(saveUser, {});
  const [role, setRole] = useState(user.role);
  const [allowed, setAllowed] = useState(() => new Set(user.permissions));
  const [active, setActive] = useState(user.active);
  const [password, setPassword] = useState("");
  // Saving the role settings changes this person too: show the new ticks.
  const saved = `${user.role} ${user.permissions.join()}`;
  const [seen, setSeen] = useState(saved);
  if (seen !== saved) {
    setSeen(saved);
    setRole(user.role);
    setAllowed(new Set(user.permissions));
  }
  return (
    <div className="card space-y-3 p-4 text-sm">
      <p className="break-words">
        <span className="font-semibold">{user.name}</span> <span className="text-zinc-500">{user.email}</span>
        {!user.active && <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">Turned off</span>}
      </p>
      <form action={action} onSubmit={keep(action)} className="space-y-3">
        <input type="hidden" name="userId" value={user.id} />
        <div className="flex flex-wrap items-end gap-3">
          {kind !== "ADMIN" && (
            <label className="w-44">
              <span className="label">Role</span>
              {/* A new role starts from its usual permissions. */}
              <RoleSelect
                value={role}
                onChange={(next) => {
                  setRole(next);
                  setAllowed(new Set(usual[next]));
                }}
              />
            </label>
          )}
          {role !== "ADMIN" && warehouses.length > 0 && (
            <WarehouseSelect warehouses={warehouses} value={warehouseId} onChange={setWarehouseId} />
          )}
          <label className="w-56">
            <span className="label">New password (optional)</span>
            <input name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className="input" />
          </label>
          <label className="flex items-center gap-2 pb-2">
            <input type="checkbox" name="active" checked={active} onChange={(e) => setActive(e.target.checked)} /> Can sign in
          </label>
        </div>
        {role === "ADMIN" ? (
          <p className="text-zinc-500">Admins can do everything, including managing users.</p>
        ) : (
          <fieldset className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            <legend className="label">Can do</legend>
            {permissionsFor(kind).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name={`can_${key}`}
                  checked={allowed.has(key)}
                  onChange={(e) => {
                    const next = new Set(allowed);
                    if (e.target.checked) next.add(key);
                    else next.delete(key);
                    setAllowed(next);
                  }}
                />
                {label}
              </label>
            ))}
          </fieldset>
        )}
        {note(state)}
        <button disabled={pending} className="btn-secondary">
          Save
        </button>
      </form>
      <form action={deleteUser} onSubmit={(e) => confirm(`Delete ${user.name}? Their login is removed for good.`) || e.preventDefault()}>
        <input type="hidden" name="userId" value={user.id} />
        <button className="btn-ghost text-red-500">Delete user</button>
      </form>
    </div>
  );
}
