import { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  CalendarClock,
  CheckSquare,
  ChevronRight,
  CreditCard,
  Home,
  Layers,
  LogOut,
  Menu,
  Settings,
  Swords,
  Table2,
  Target,
  Users,
  X,
} from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { cn, formatInitials, ROLE_LABELS } from '../../lib/format';
import { canAccess, getAllowedNavItems, type NavSectionKey } from '../../lib/rbac';

const ALL_NAV_ICONS: Record<NavSectionKey, typeof Home> = {
  dashboard: Home,
  students: Users,
  'pawn-batches': Layers,
  coaches: Award,
  batches: CalendarClock,
  attendance: CheckSquare,
  payments: CreditCard,
  homework: BookOpen,
  training: Swords,
  leads: Target,
  settings: Settings,
};

interface BottomTabDef {
  key: NavSectionKey;
  path: string;
  label: string;
  icon: typeof Home;
}

const PRIMARY_CANDIDATES: BottomTabDef[] = [
  { key: 'dashboard', path: '/', label: 'Overview', icon: Home },
  { key: 'students', path: '/students', label: 'Students', icon: Users },
  { key: 'pawn-batches', path: '/pawn-batches', label: 'Pawn', icon: Layers },
  { key: 'leads', path: '/leads', label: 'Leads', icon: Target },
  // Role-based fallbacks for Coach / Student accounts
  { key: 'attendance', path: '/attendance', label: 'Attendance', icon: CheckSquare },
  { key: 'payments', path: '/payments', label: 'Payments', icon: CreditCard },
  { key: 'homework', path: '/homework', label: 'Homework', icon: BookOpen },
  { key: 'batches', path: '/batches', label: 'Batches', icon: CalendarClock },
];

export function MobileBottomNav() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  // Close bottom sheet whenever the route changes
  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  // Allow Escape key to close the sheet
  useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moreOpen]);

  // Lock background scroll while bottom sheet is open
  useEffect(() => {
    if (!moreOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [moreOpen]);

  if (!user) return null;

  const primaryTabs = PRIMARY_CANDIDATES.filter((tab) => canAccess(user.role, tab.key)).slice(0, 4);
  const primaryKeys = new Set(primaryTabs.map((t) => t.key));

  const allowedNav = getAllowedNavItems(user.role);
  const moreItems = allowedNav.filter((item) => !primaryKeys.has(item.key));
  const isMoreRouteActive = moreItems.some((item) => item.path === location.pathname);

  return (
    <>
      {/* Smooth Bottom-Sheet Drawer for "More" */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="More academy modules"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-navy-950/55 backdrop-blur-[2px] transition-opacity"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          />

          {/* Bottom Sheet Panel */}
          <div className="ccc-sheet-up fixed inset-x-0 bottom-0 z-10 flex max-h-[84dvh] flex-col rounded-t-3xl bg-white shadow-2xl pb-safe">
            {/* Drag Handle */}
            <div className="flex justify-center pt-3 pb-1">
              <span className="h-1.5 w-11 rounded-full bg-slate-300" aria-hidden="true" />
            </div>

            {/* Sheet Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy-900 text-xs font-bold text-gold-400">
                  {formatInitials(user.full_name)}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-navy-900">{user.full_name}</p>
                  <p className="truncate text-[11px] font-medium text-gold-700">
                    {ROLE_LABELS[user.role]}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors active:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Menu List */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1.5">
              <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                All Modules
              </p>
              {moreItems.map((item) => {
                const Icon =
                  item.key === 'pawn-batches' ? Table2 : (ALL_NAV_ICONS[item.key] ?? Home);
                return (
                  <NavLink
                    key={item.key}
                    to={item.path}
                    onClick={() => setMoreOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-[52px] items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 transition-all active:scale-[0.99]',
                        isActive
                          ? 'bg-navy-900 text-white shadow-sm'
                          : 'bg-slate-50/80 text-navy-900 hover:bg-slate-100 active:bg-slate-200/70',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={cn(
                              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                              isActive
                                ? 'bg-gold-500/20 text-gold-400'
                                : 'bg-white text-navy-700 shadow-sm ring-1 ring-slate-200/70',
                            )}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="truncate text-sm font-semibold">{item.label}</span>
                        </div>
                        <ChevronRight
                          className={cn(
                            'h-4 w-4 shrink-0',
                            isActive ? 'text-gold-400' : 'text-slate-400',
                          )}
                        />
                      </>
                    )}
                  </NavLink>
                );
              })}

              {/* Sign out row */}
              <div className="pt-3 mt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    void logout();
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition-colors active:bg-rose-100"
                >
                  <LogOut className="h-4 w-4" />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Bottom Tab Navigation Bar */}
      <nav
        aria-label="Primary mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 shadow-[0_-6px_24px_rgba(15,23,42,0.06)] backdrop-blur-md pb-safe md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-stretch">
          {primaryTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.key}
                to={tab.path}
                end={tab.path === '/'}
                className={({ isActive }) =>
                  cn(
                    'relative flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-semibold transition-colors active:bg-slate-100/80',
                    isActive ? 'text-navy-900' : 'text-slate-500',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'flex h-7 w-12 items-center justify-center rounded-full transition-all',
                        isActive ? 'bg-navy-900 text-gold-400 shadow-sm' : 'text-slate-400',
                      )}
                    >
                      <Icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.4 : 2} />
                    </span>
                    <span
                      className={cn(
                        'truncate leading-none',
                        isActive ? 'font-bold text-navy-900' : 'font-medium text-slate-500',
                      )}
                    >
                      {tab.label}
                    </span>
                  </>
                )}
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-label="Open more modules menu"
            aria-expanded={moreOpen}
            className={cn(
              'relative flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-semibold transition-colors active:bg-slate-100/80',
              isMoreRouteActive || moreOpen ? 'text-navy-900' : 'text-slate-500',
            )}
          >
            <span
              className={cn(
                'flex h-7 w-12 items-center justify-center rounded-full transition-all',
                isMoreRouteActive || moreOpen
                  ? 'bg-navy-900 text-gold-400 shadow-sm'
                  : 'text-slate-400',
              )}
            >
              <Menu
                className="h-[18px] w-[18px]"
                strokeWidth={isMoreRouteActive || moreOpen ? 2.4 : 2}
              />
            </span>
            <span
              className={cn(
                'leading-none',
                isMoreRouteActive || moreOpen
                  ? 'font-bold text-navy-900'
                  : 'font-medium text-slate-500',
              )}
            >
              More
            </span>
          </button>
        </div>
      </nav>
    </>
  );
}
