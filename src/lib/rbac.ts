import type { UserRole } from '../types/database';

export type NavSectionKey =
  | 'dashboard'
  | 'students'
  | 'pawn-batches'
  | 'coaches'
  | 'batches'
  | 'attendance'
  | 'payments'
  | 'homework'
  | 'training'
  | 'leads'
  | 'settings';

export interface RoutePermission {
  path: string;
  key: NavSectionKey;
  label: string;
  roles: UserRole[];
}

export const ROUTE_PERMISSIONS: RoutePermission[] = [
  { path: '/', key: 'dashboard', label: 'Overview', roles: ['master_admin', 'coach', 'student'] },
  { path: '/students', key: 'students', label: 'Students', roles: ['master_admin', 'coach'] },
  { path: '/pawn-batches', key: 'pawn-batches', label: 'Pawn Batch Students', roles: ['master_admin'] },
  { path: '/coaches', key: 'coaches', label: 'Coaches', roles: ['master_admin'] },
  { path: '/batches', key: 'batches', label: 'Batches & Schedule', roles: ['master_admin', 'coach', 'student'] },
  { path: '/attendance', key: 'attendance', label: 'Attendance', roles: ['master_admin', 'coach', 'student'] },
  { path: '/payments', key: 'payments', label: 'Payments & Fees', roles: ['master_admin', 'student'] },
  { path: '/homework', key: 'homework', label: 'Homework', roles: ['master_admin', 'coach', 'student'] },
  { path: '/training', key: 'training', label: 'Chess Training', roles: ['master_admin', 'coach', 'student'] },
  { path: '/leads', key: 'leads', label: 'Leads CRM', roles: ['master_admin'] },
  { path: '/settings', key: 'settings', label: 'Settings', roles: ['master_admin', 'coach', 'student'] },
];

export function canAccess(role: UserRole, key: NavSectionKey): boolean {
  const rule = ROUTE_PERMISSIONS.find((r) => r.key === key);
  return rule ? rule.roles.includes(role) : false;
}

export function getAllowedNavItems(role: UserRole): RoutePermission[] {
  return ROUTE_PERMISSIONS.filter((r) => r.roles.includes(role));
}
