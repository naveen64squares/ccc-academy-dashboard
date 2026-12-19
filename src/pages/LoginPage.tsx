import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Database,
  GraduationCap,
  Lock,
  Mail,
  Shield,
  Sparkles,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types/database';

const DEMO_CARDS: Array<{
  role: UserRole;
  title: string;
  name: string;
  email: string;
  description: string;
  icon: typeof Shield;
}> = [
  {
    role: 'master_admin',
    title: 'Master Admin',
    name: 'Suresh Natarajan',
    email: 'admin@coimbatorechesscentre.com',
    description: 'Full control over students, 15 coaches, finances, leads CRM & settings.',
    icon: Shield,
  },
  {
    role: 'coach',
    title: 'Coach Portal',
    name: 'IM Karthik Subramanian',
    email: 'karthik@coimbatorechesscentre.com',
    description: 'Assigned students, batches, attendance marking & homework review.',
    icon: Award,
  },
  {
    role: 'student',
    title: 'Student / Parent',
    name: 'Aarav Krishnan',
    email: 'aarav.krishnan@example.com',
    description: 'Remaining class balance, attendance history, fees & Drive homework uploads.',
    icon: GraduationCap,
  },
];

export function LoginPage() {
  const { loginWithEmail, loginAsDemoRole, isDemoMode, supabaseReady, setDemoMode } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('admin@coimbatorechesscentre.com');
  const [password, setPassword] = useState('demo1234');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await loginWithEmail(email, password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    navigate('/');
  };

  const handleQuickRole = (role: UserRole) => {
    loginAsDemoRole(role);
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9] grid lg:grid-cols-12">
      {/* Left Brand Showcase */}
      <div className="relative hidden lg:flex lg:col-span-5 flex-col justify-between bg-navy-950 p-10 text-white overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              'linear-gradient(45deg, #e7af30 25%, transparent 25%), linear-gradient(-45deg, #e7af30 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e7af30 75%), linear-gradient(-45deg, transparent 75%, #e7af30 75%)',
            backgroundSize: '48px 48px',
            backgroundPosition: '0 0, 0 24px, 24px -24px, -24px 0px',
          }}
        />
        <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-gold-500/15 blur-3xl" />

        <div className="relative">
          <BrandMark dark />
          <div className="mt-14">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-gold-500/15 px-3 py-1 text-xs font-semibold text-gold-300 ring-1 ring-inset ring-gold-500/30">
              <Sparkles className="h-3.5 w-3.5" />
              Academy Operations Platform
            </span>
            <h1 className="mt-5 font-display text-4xl font-bold leading-tight text-white">
              Precision management for modern chess coaching.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-slate-300">
              Built for Coimbatore Chess Centre to coordinate titled coaches, multi-timezone student
              batches, class-balance attendance, multi-currency fees, and Google Drive homework
              reviews under strict role-based access control.
            </p>
          </div>
        </div>

        <div className="relative space-y-5">
          <div className="grid grid-cols-3 gap-3 rounded-xl bg-white/5 p-4 ring-1 ring-white/10">
            <div>
              <div className="text-xl font-bold text-gold-400">2</div>
              <div className="text-[11px] text-slate-300">Master Admins</div>
            </div>
            <div>
              <div className="text-xl font-bold text-gold-400">15</div>
              <div className="text-[11px] text-slate-300">Titled Coaches</div>
            </div>
            <div>
              <div className="text-xl font-bold text-gold-400">300+</div>
              <div className="text-[11px] text-slate-300">Global Students</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              Supabase RLS Secured
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              INR · USD · GBP · SGD · AED
            </span>
          </div>
        </div>
      </div>

      {/* Right Login & Demo Role Switcher */}
      <div className="flex flex-col justify-center px-6 py-10 sm:px-10 lg:col-span-7 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <BrandMark dark={false} />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-navy-900">Sign in to Academy</h2>
              <p className="mt-1 text-sm text-slate-500">coimbatorechesscentre.com portal</p>
            </div>
            <button
              type="button"
              onClick={() => setDemoMode(!isDemoMode)}
              disabled={!supabaseReady && isDemoMode}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition-colors ${
                isDemoMode
                  ? 'bg-gold-50 text-gold-800 ring-gold-300'
                  : 'bg-emerald-50 text-emerald-700 ring-emerald-200'
              }`}
              title={
                supabaseReady
                  ? 'Toggle between Live Supabase and Demo Mode'
                  : 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable Live mode'
              }
            >
              <Database className="h-3.5 w-3.5" />
              {isDemoMode ? 'Demo Mode' : 'Supabase Live'}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="card mt-6 p-6 space-y-4">
            <div>
              <label htmlFor="email" className="label-text">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@coimbatorechesscentre.com"
                  className="input-field pl-9"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="label-text">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="input-field pl-9"
                  required
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
                {error}
              </div>
            )}

            <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
              {submitting ? 'Signing in…' : 'Sign In'}
              <ArrowRight className="h-4 w-4" />
            </button>

            {isDemoMode && (
              <p className="text-center text-[11px] text-slate-500">
                Demo Mode is active because Supabase keys aren&apos;t connected yet. Any password
                works — or pick a role instantly below.
              </p>
            )}
          </form>

          {/* Quick Role Switcher for Demo Mode */}
          {isDemoMode && (
            <div className="mt-7">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span className="h-px flex-1 bg-slate-200" />
                <span>Quick Demo Role Switcher</span>
                <span className="h-px flex-1 bg-slate-200" />
              </div>
              <div className="mt-4 space-y-2.5">
                {DEMO_CARDS.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.role}
                      type="button"
                      onClick={() => handleQuickRole(card.role)}
                      className="group flex w-full items-start gap-3.5 rounded-xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition-all hover:border-gold-400 hover:shadow-card"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-gold-400 transition-colors group-hover:bg-gold-500 group-hover:text-navy-950">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-navy-900">{card.title}</span>
                          <span className="text-[11px] font-medium text-gold-700 group-hover:underline">
                            Enter →
                          </span>
                        </div>
                        <p className="text-xs font-medium text-slate-600">{card.name}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{card.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
