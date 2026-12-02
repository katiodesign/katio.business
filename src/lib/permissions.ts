export const PERMISSIONS = [
  "dashboard.read", "catalog.read", "catalog.create", "catalog.update", "catalog.export",
  "clients.read", "clients.create", "clients.update", "quotes.read", "quotes.create", "quotes.update", "quotes.delete",
  "invoices.read", "invoices.create", "invoices.update", "finance.read", "finance.create", "work.read", "work.update",
  "subscriptions.read", "subscriptions.update", "expenses.read", "expenses.create", "expenses.update",
  "credentials.read", "credentials.write", "credentials.reveal", "users.manage", "settings.manage", "backups.manage", "audit.read"
] as const;
export type PermissionKey = (typeof PERMISSIONS)[number];

type AccessRole = { name: string; permissions: { permission: { key: string } }[] };

export function canAccess(roles: AccessRole[], permission: PermissionKey) {
  return roles.some((role) => role.name === "SUPER_ADMIN" || role.permissions.some((p) => p.permission.key === permission));
}

export function canReadCollaboratorPayments(roles: AccessRole[]) {
  return canAccess(roles.filter(role => role.name === "ADMIN" || role.name === "SUPER_ADMIN"), "finance.read");
}

export function canManageCollaboratorPayments(roles: AccessRole[]) {
  return canReadCollaboratorPayments(roles) &&
    canAccess(roles.filter(role => role.name === "ADMIN" || role.name === "SUPER_ADMIN"), "finance.create");
}
