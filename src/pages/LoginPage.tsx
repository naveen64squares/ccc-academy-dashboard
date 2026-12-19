import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Database,
  GraduationCap,
  Info,
  Lock,
  Mail,
  Shield,
  Sparkles,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';
import type { DEMO_ADMIN_ACCOUNTS } from '../data/mockData';
import type { UserRole } from '../types/database';

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

const DEMO_CARDS: Array<{
  key: string;
  role: UserRole;
  adminKey?: keyof typeof DEMO_ADMIN_ACCOUNTS;
  title: string;
  name: string;
  email: string;
  description: string;
  icon: typeof Shield;
}> = [
  {
    key: 'dhanasekar',
    role: 'master_admin',
    adminKey: 'dhanasekar',
    title: 'Master Admin',
    name: 'Dhanasekar',
    email: 'coimbatorechesscentre@gmail.com',
    description: 'Full access to students, batches, finances, CRM, training & settings.',
    icon: Shield,
  },
  {
    key: 'naveenkumar',
    role: 'master_admin',
    adminKey: 'naveenkumar',
    title: 'Admin',
    name: 'Naveenkumar',
    email: 'naveen64squares@gmail.com',
    description: 'Full administrative access across all academy modules.',
    icon: Shield,
  },
  {
    key: 'coach',
    role: 'coach',
    title: 'Coach Portal',
    name: 'IM Karthik Subramanian',
    email: 'karthik@coimbatorechesscentre.com',
    description: 'Assigned students, batches, attendance marking & homework review.',
    icon: Award,
  },
  {
    key: 'student',
    role: 'student',
    title: 'Student / Parent',
    name: 'Aarav Krishnan',
    email: 'aarav.krishnan@example.com',
    description: 'Class balance, attendance history, fees & homework uploads.',
    icon: GraduationCap,
  },
];

export function LoginPage() {
  const {
    loginWithEmail,
    loginWithGoogle,
    loginAsDemoRole,
    isDemoMode,
    supabaseReady,
    setDemoMode,
  } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('coimbatorechesscentre@gmail.com');
  const [password, setPassword] = useState('demo1234');
  const [error, setError] = useState<string | null>(null);
  const [googleNotice, setGoogleNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setGoogleNotice(null);
    setSubmitting(true);
    const res = await loginWithEmail(email, password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    navigate('/');
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleNotice(null);
    const res = await loginWithGoogle();
    if (res.error) {
      setError(res.error);
    } else if (res.demoNotice) {
      setGoogleNotice(res.demoNotice);
    }
  };

  const handleQuickRole = (role: UserRole, adminKey?: keyof typeof DEMO_ADMIN_ACCOUNTS) => {
    loginAsDemoRole(role, adminKey);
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
              Built for Coimbatore Chess Centre to coordinate coaching schedules, multi-timezone
              student batches, class-balance attendance, multi-currency fees, and Google Drive
              homework reviews under secure role-based access control.
            </p>
          </div>
        </div>

        {/* Inspiring Chess Quote */}
        <div className="relative space-y-5">
          <blockquote className="rounded-xl border-l-2 border-gold-400 bg-white/5 p-5 ring-1 ring-white/10">
            <p className="font-display text-2xl italic leading-snug text-gold-200">
              &ldquo;Every chess master was once a beginner.&rdquo;
            </p>
            <footer className="mt-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-slate-300">
              &mdash; Irving Chernev
            </footer>
          </blockquote>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              Supabase RLS Secured
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              INR · USD · GBP · EUR · AED · SGD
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

          <div className="card mt-6 p-6 space-y-4">
            {/* Google Sign-In Button */}
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 hover:text-navy-900 focus:outline-none focus:ring-2 focus:ring-gold-500/30"
            >
              <GoogleIcon />
              Continue with Google
            </button>

            {googleNotice && (
              <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs text-sky-800">
                <Info className="h-4 w-4 shrink-0 text-sky-600 mt-0.5" />
                <span>{googleNotice}</span>
              </div>
            )}

            <div className="flex items-center gap-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              <span className="h-px flex-1 bg-slate-200" />
              <span>or continue with email</span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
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
                    placeholder="coimbatorechesscentre@gmail.com"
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
            </form>

            {isDemoMode && (
              <p className="text-center text-[11px] text-slate-500">
                Demo Mode is active until Supabase keys are connected. Any password works — or pick a
                profile instantly below.
              </p>
            )}
          </div>

          {/* Quick Role Switcher for Demo Mode */}
          {isDemoMode && (
            <div className="mt-7">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span className="h-px flex-1 bg-slate-200" />
                <span>Quick Demo Access</span>
                <span className="h-px flex-1 bg-slate-200" />
              </div>
              <div className="mt-4 space-y-2.5">
                {DEMO_CARDS.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.key}
                      type="button"
                      onClick={() => handleQuickRole(card.role, card.adminKey)}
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
                        <p className="text-xs font-medium text-slate-700">
                          {card.name} · <span className="text-slate-400 font-normal">{card.email}</span>
                        </p>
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
