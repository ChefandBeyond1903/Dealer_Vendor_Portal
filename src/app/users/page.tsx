import { Portal } from "@/components/Portal";
import { AddUserForm, RoleSettings, UserCard } from "@/components/UserForms";
import { getRolePermissions, listUsers, listWarehouseNames, requireAdmin } from "@/lib/dal";
import { ROLES, type Role } from "@/lib/permissions";

export default async function UsersPage() {
  const viewer = await requireAdmin();
  const [users, usual, warehouses] = await Promise.all([
    listUsers(viewer),
    getRolePermissions(viewer),
    listWarehouseNames(viewer),
  ]);
  const me = users.find((u) => u.id === viewer.id)!;
  return (
    <Portal viewer={viewer} title="Users" hidePeople>
      <h1 className="text-xl font-semibold">Users</h1>
      <p className="text-xs text-zinc-400">People who can sign in for {viewer.company.name}. You decide what each one can do.</p>
      <AddUserForm kind={viewer.company.type} warehouses={warehouses} />
      {viewer.company.type !== "ADMIN" && <RoleSettings kind={viewer.company.type} usual={usual} />}
      <p className="card p-4 text-sm">
        <span className="font-semibold">{me.name}</span> <span className="text-zinc-500">{me.email}</span> · You ({ROLES[me.role as Role]})
      </p>
      {users
        .filter((u) => u.id !== viewer.id)
        .map((u) => (
          <UserCard
            key={u.id}
            kind={viewer.company.type}
            usual={usual}
            warehouses={warehouses}
            user={{ ...u, role: u.role as Role, permissions: u.permissions.split(",").filter(Boolean) }}
          />
        ))}
    </Portal>
  );
}
