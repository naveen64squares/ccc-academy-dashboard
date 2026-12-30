import { Menu, ShieldCheck, Sparkles } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ROLE_LABELS } from '../../lib/format';
import { ROUTE_PERMISSIONS } from '../../lib/rbac';
import type { UserRole } from '../../types/database';

interface TopbarProps {
  onMenuClick: () => void;
}

export function Topbar({ onMenuClick }: TopbarProps) {
  const { user, isDemoMode, loginAsDemoRole } = useAuth();
  const location = useLocation();

  if (!user) return null;

  const currentRoute =
    ROUTE_PERMISSIONS.find((r) => r.path === location.pathname) ?? ROUTE_PERMISSIONS[0];

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 pt-safe backdrop-blur">
      <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onMenuClick}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-navy-900 lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold text-navy-900">{currentRoute.label}</h1>
            <p className="hidden text-xs text-slate-500 sm:block">
              coimbatorechesscentre.com · {ROLE_LABELS[user.role]} View
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {isDemoMode ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-gold-200 bg-gold-50 p-1">
              <span className="hidden items-center gap-1 px-2 text-[11px] font-semibold text-gold-800 md:inline-flex">
                <Sparkles className="h-3.5 w-3.5 text-gold-600" />
                Role
              </span>
              {(['master_admin', 'coach', 'student'] as UserRole[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => loginAsDemoRole(role)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    user.role === role
                      ? 'bg-navy-900 text-gold-300 shadow-sm'
                      : 'text-gold-900 hover:bg-gold-100'
                  }`}
                >
                  {role === 'master_admin' ? 'Admin' : role === 'coach' ? 'Coach' : 'Student'}
                </button>
              ))}
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5" />
              Supabase Live
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
