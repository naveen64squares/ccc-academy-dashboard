import { useState } from 'react';
import { Menu, RefreshCw, Sparkles } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useAcademyData } from '../../context/AcademyDataContext';
import { useAuth } from '../../context/AuthContext';
import { ROLE_LABELS } from '../../lib/format';
import { ROUTE_PERMISSIONS } from '../../lib/rbac';
import type { UserRole } from '../../types/database';
import { PAWN_DATA_UPDATED_EVENT, STUDENTS_DATA_UPDATED_EVENT } from '../GeminiAgentWidget';

interface TopbarProps {
  onMenuClick: () => void;
}

export function Topbar({ onMenuClick }: TopbarProps) {
  const { user, isDemoMode, loginAsDemoRole } = useAuth();
  const { refreshStudents, refreshCoaches, refreshInvoices } = useAcademyData();
  const location = useLocation();
  const [refreshing, setRefreshing] = useState(false);

  if (!user) return null;

  const currentRoute =
    ROUTE_PERMISSIONS.find((r) => r.path === location.pathname) ?? ROUTE_PERMISSIONS[0];

  const handleMobileRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([refreshStudents(), refreshCoaches(), refreshInvoices()]);
      window.dispatchEvent(new CustomEvent(PAWN_DATA_UPDATED_EVENT));
      window.dispatchEvent(new CustomEvent(STUDENTS_DATA_UPDATED_EVENT));
    } finally {
      setTimeout(() => setRefreshing(false), 350);
    }
  };

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 pt-safe shadow-[0_1px_12px_rgba(15,23,42,0.04)] backdrop-blur-md">
      {/* Sleek Mobile Header (active page title + quick Refresh, no desktop clutter) */}
      <div className="flex h-14 items-center justify-between gap-3 px-4 md:hidden">
        <h1 className="truncate text-[17px] font-bold tracking-tight text-navy-900">
          {currentRoute.label}
        </h1>
        <button
          type="button"
          onClick={() => void handleMobileRefresh()}
          disabled={refreshing}
          aria-label="Refresh data"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-navy-800 shadow-sm transition-colors active:bg-slate-100 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-gold-600 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Tablet & Desktop Header */}
      <div className="hidden h-16 items-center justify-between gap-4 px-6 md:flex lg:px-8">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onMenuClick}
            className="hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-navy-900 md:inline-flex lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold text-navy-900">{currentRoute.label}</h1>
            <p className="text-xs text-slate-500">
              coimbatorechesscentre.com · {ROLE_LABELS[user.role]} View
            </p>
          </div>
        </div>

        {isDemoMode && (
          <div className="flex items-center gap-3">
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
          </div>
        )}
      </div>
    </header>
  );
}
