import { useState } from 'react';
import { CheckCircle2, Database, ShieldCheck, Users } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import { supabaseConfigSummary } from '../lib/supabase';

export function SettingsPage() {
  const { user, isDemoMode, supabaseReady, setDemoMode, loginAsDemoRole } = useAuth();
  const { settings, updateSettings } = useAcademyData();
  const [saved, setSaved] = useState(false);

  const [form, setForm] = useState({
    academyName: settings.academyName,
    domain: settings.domain,
    supportEmail: settings.supportEmail,
    lowBalanceThreshold: String(settings.lowBalanceThreshold),
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      academyName: form.academyName,
      domain: form.domain,
      supportEmail: form.supportEmail,
      lowBalanceThreshold: Number(form.lowBalanceThreshold) || 3,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-navy-900">Academy Settings &amp; Data Source</h2>
        <p className="text-sm text-slate-500">
          Configure Supabase connectivity, Demo Mode fallback, and academy-wide thresholds.
        </p>
      </div>

      {/* Supabase & Demo Mode Card */}
      <div className="card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-gold-400">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-navy-900">Supabase Backend Connection</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Controlled by <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>
              </p>
            </div>
          </div>
          <StatusBadge
            label={isDemoMode ? 'Demo Mode Active' : 'Live Supabase'}
            tone={isDemoMode ? 'gold' : 'green'}
            dot
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3 rounded-xl bg-slate-50 p-4 text-xs">
          <div>
            <p className="text-[10px] font-semibold uppercase text-slate-400">Project URL</p>
            <p className="mt-1 font-mono text-navy-900 truncate">{supabaseConfigSummary.urlPreview}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase text-slate-400">Anon Key</p>
            <p className="mt-1 font-semibold text-navy-900">
              {supabaseConfigSummary.keyPresent ? 'Detected' : 'Missing'}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase text-slate-400">SQL Schema</p>
            <p className="mt-1 font-mono text-navy-900">supabase/schema.sql</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-xs text-slate-600">
            {supabaseReady
              ? 'Supabase credentials detected. Switch between Live database and Demo seed data anytime.'
              : 'Copy .env.example to .env.local with your Supabase URL & Anon key, then restart Vite to enable Live mode.'}
          </p>
          <button
            type="button"
            disabled={!supabaseReady}
            onClick={() => setDemoMode(!isDemoMode)}
            className="btn-secondary"
          >
            {isDemoMode ? 'Switch to Live Supabase' : 'Switch to Demo Mode'}
          </button>
        </div>
      </div>

      {/* RBAC Scale Card */}
      <div className="card p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gold-100 text-gold-700">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-navy-900">Role-Based Access Control (RBAC)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              PostgreSQL Row Level Security policies enforce strict tenant &amp; role isolation.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          <div className="rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between font-semibold text-navy-900">
              <span>Master Admin</span>
              <span className="text-gold-700">2 seats</span>
            </div>
            <p className="mt-1.5 text-slate-500">
              Full CRUD across students, coaches, batches, finances, leads CRM, and academy settings.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between font-semibold text-navy-900">
              <span>Coach</span>
              <span className="text-gold-700">15 seats</span>
            </div>
            <p className="mt-1.5 text-slate-500">
              Assigned students, own batches, attendance marking, homework feedback, and trial info.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between font-semibold text-navy-900">
              <span>Student / Parent</span>
              <span className="text-gold-700">300 seats</span>
            </div>
            <p className="mt-1.5 text-slate-500">
              Own attendance log, remaining class balance, fee receipts, and Drive homework uploads.
            </p>
          </div>
        </div>

        {isDemoMode && (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Users className="h-4 w-4 text-slate-400" />
            <span className="text-xs text-slate-500 mr-1">Preview role:</span>
            {(['master_admin', 'coach', 'student'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => loginAsDemoRole(r)}
                className={`rounded-md px-3 py-1 text-xs font-semibold ring-1 ring-inset transition-colors ${
                  user?.role === r
                    ? 'bg-navy-900 text-gold-300 ring-navy-900'
                    : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
                }`}
              >
                {r === 'master_admin' ? 'Master Admin' : r === 'coach' ? 'Coach' : 'Student / Parent'}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Academy Profile Form */}
      {user?.role === 'master_admin' && (
        <form onSubmit={handleSave} className="card p-6 space-y-4">
          <h3 className="text-sm font-bold text-navy-900">Academy Profile &amp; Alerts</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">Academy Name</label>
              <input
                value={form.academyName}
                onChange={(e) => setForm({ ...form, academyName: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Primary Domain</label>
              <input
                value={form.domain}
                onChange={(e) => setForm({ ...form, domain: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Support Email</label>
              <input
                type="email"
                value={form.supportEmail}
                onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Low Balance Alert Threshold (Classes)</label>
              <input
                type="number"
                min="1"
                max="10"
                value={form.lowBalanceThreshold}
                onChange={(e) => setForm({ ...form, lowBalanceThreshold: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            {saved ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Settings saved
              </span>
            ) : (
              <span className="text-xs text-slate-400">Default timezone: IST · Base currency: INR</span>
            )}
            <button type="submit" className="btn-gold">
              Save Preferences
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
