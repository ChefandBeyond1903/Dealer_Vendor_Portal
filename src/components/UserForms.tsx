"use client";

import { startTransition, useActionState, useState } from "react";
import { addUser, deleteUser, saveUser, type UserState } from "@/app/users";
import { defaultPermissions, permissionsFor, ROLES, type Role } from "@/lib/permissions";

type Kind = "VENDOR" | "DEALER" | "ADMIN";
export type UserRow = { id: string; name: string; email: string; role: Role; permissions: string[]; active: boolean };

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

export function AddUserForm({ kind }: { kind: Kind }) {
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
      <div className="self-end">
        <button disabled={pending} className="btn-primary w-full">
          + Add user
        </button>
      </div>
      <div className="sm:col-span-5">{note(state)}</div>
    </form>
  );
}

export function UserCard({ user, kind }: { user: UserRow; kind: Kind }) {
  const [state, action, pending] = useActionState<UserState, FormData>(saveUser, {});
  const [role, setRole] = useState(user.role);
  const [allowed, setAllowed] = useState(() => new Set(user.permissions));
  const [active, setActive] = useState(user.active);
  const [password, setPassword] = useState("");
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
                  setAllowed(new Set(defaultPermissions(next, kind)));
                }}
              />
            </label>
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
