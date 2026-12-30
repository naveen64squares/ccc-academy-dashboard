import {
  BookOpen,
  CalendarClock,
  CheckSquare,
  CreditCard,
  LayoutDashboard,
  Menu,
  Users,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/format';
import { canAccess, type NavSectionKey } from '../../lib/rbac';

interface BottomTabDef {
  key: NavSectionKey;
  path: string;
  label: string;
  icon: typeof LayoutDashboard;
}

const CANDIDATE_TABS: BottomTabDef[] = [
  { key: 'dashboard', path: '/', label: 'Overview', icon: LayoutDashboard },
  { key: 'students', path: '/students', label: 'Students', icon: Users },
  { key: 'attendance', path: '/attendance', label: 'Attendance', icon: CheckSquare },
  { key: 'payments', path: '/payments', label: 'Payments', icon: CreditCard },
  { key: 'homework', path: '/homework', label: 'Homework', icon: BookOpen },
  { key: 'batches', path: '/batches', label: 'Batches', icon: CalendarClock },
];

interface MobileBottomNavProps {
  onMoreClick: () => void;
}

export function MobileBottomNav({ onMoreClick }: MobileBottomNavProps) {
  const { user } = useAuth();
  if (!user) return null;

  const tabs = CANDIDATE_TABS.filter((tab) => canAccess(user.role, tab.key)).slice(0, 4);

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 backdrop-blur pb-safe lg:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 items-stretch">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.key}
              to={tab.path}
              end={tab.path === '/'}
              className={({ isActive }) =>
                cn(
                  'relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-semibold transition-colors active:bg-slate-100',
                  isActive ? 'text-navy-900' : 'text-slate-500 hover:text-navy-800',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-gold-500"
                    />
                  )}
                  <Icon
                    className={cn(
                      'h-5 w-5 transition-colors',
                      isActive ? 'text-gold-600' : 'text-slate-400',
                    )}
                  />
                  <span className="truncate leading-none">{tab.label}</span>
                </>
              )}
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={onMoreClick}
          className="flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-semibold text-slate-500 transition-colors hover:text-navy-800 active:bg-slate-100"
          aria-label="Open full navigation menu"
        >
          <Menu className="h-5 w-5 text-slate-400" />
          <span className="leading-none">More</span>
        </button>
      </div>
    </nav>
  );
}
