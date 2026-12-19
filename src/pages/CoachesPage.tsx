import { useMemo, useState } from 'react';
import { Award, Globe2, IndianRupee, Mail, Plus, Search, ShieldCheck, Wallet } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { formatCurrency, formatInitials } from '../lib/format';
import type { Coach, CurrencyCode, RateType } from '../types/database';

export function CoachesPage() {
  const { coaches, students, batches, attendance, addCoach, toggleCoachActive } = useAcademyData();
  const [showAdd, setShowAdd] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedPayrollCoach, setSelectedPayrollCoach] = useState<Coach | null>(null);
  const [payrollMonth, setPayrollMonth] = useState('2026-12');

  const [form, setForm] = useState({
    name: '',
    title: 'FM',
    email: '',
    phone: '',
    fide_rating: '2150',
    specialization: 'Tactics & Endgame Foundations',
    timezone: 'Asia/Kolkata',
    rate_type: 'monthly' as RateType,
    hourly_or_monthly_rate: '50000',
    currency: 'INR' as CurrencyCode,
    max_students: '24',
  });

  const coachPayrollRows = useMemo(() => {
    return coaches.map((coach) => {
      const assignedStudents = students.filter((s) => s.assigned_coach_id === coach.id).length;
      const batchCount = batches.filter((b) => b.coach_id === coach.id).length;
      const monthLogs = attendance.filter(
        (a) => a.coach_id === coach.id && a.session_date.startsWith(payrollMonth),
      );
      const presentSessions = monthLogs.filter((l) => l.status === 'present').length;
      const distinctDays = new Set(
        monthLogs.filter((l) => l.status === 'present').map((l) => l.session_date),
      ).size;
      const estimatedPayout =
        coach.rate_type === 'monthly'
          ? coach.active
            ? coach.hourly_or_monthly_rate
            : 0
          : presentSessions * coach.hourly_or_monthly_rate;

      return {
        coach,
        assignedStudents,
        batchCount,
        presentSessions,
        distinctDays,
        estimatedPayout,
        monthLogs,
      };
    });
  }, [coaches, students, batches, attendance, payrollMonth]);

  const filteredRows = coachPayrollRows.filter(({ coach }) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      coach.name.toLowerCase().includes(q) ||
      coach.specialization.toLowerCase().includes(q) ||
      (coach.title ?? '').toLowerCase().includes(q)
    );
  });

  const totalPayroll = coachPayrollRows.reduce((sum, r) => sum + r.estimatedPayout, 0);
  const totalSessionsLogged = coachPayrollRows.reduce((sum, r) => sum + r.presentSessions, 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    addCoach({
      name: form.name.trim(),
      title: form.title.trim() || null,
      email: form.email.trim(),
      phone: form.phone.trim() || null,
      fide_rating: Number(form.fide_rating) || null,
      specialization: form.specialization.trim(),
      timezone: form.timezone,
      rate_type: form.rate_type,
      hourly_or_monthly_rate: Number(form.hourly_or_monthly_rate) || 0,
      currency: form.currency,
      max_students: Number(form.max_students) || 20,
      active: true,
    });
    setShowAdd(false);
    setForm((prev) => ({ ...prev, name: '', email: '', phone: '' }));
  };

  const selectedPayroll = selectedPayrollCoach
    ? coachPayrollRows.find((r) => r.coach.id === selectedPayrollCoach.id)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Coaches &amp; Monthly Payroll</h2>
          <p className="text-sm text-slate-500">
            {coaches.filter((c) => c.active).length} active of {coaches.length} total coaches ·
            Session logs drive hourly payout estimates.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <input
            type="month"
            value={payrollMonth}
            onChange={(e) => setPayrollMonth(e.target.value)}
            className="input-field w-auto text-xs"
            aria-label="Payroll month"
          />
          <button type="button" onClick={() => setShowAdd(true)} className="btn-gold">
            <Plus className="h-4 w-4" />
            Add Coach
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Active Coaches"
          value={`${coaches.filter((c) => c.active).length} / ${coaches.length}`}
          subtext={`${students.length} total students assigned`}
          icon={Award}
          accent="navy"
        />
        <StatCard
          label="Logged Present Sessions"
          value={totalSessionsLogged}
          subtext={`In ${payrollMonth} across all coaches`}
          icon={ShieldCheck}
          accent="green"
        />
        <StatCard
          label="Est. Monthly Payroll"
          value={formatCurrency(totalPayroll, 'INR')}
          subtext="Retainers + hourly session payouts"
          icon={Wallet}
          accent="gold"
        />
      </div>

      {/* Search */}
      <div className="card p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search coach name, title, or specialization…"
            className="input-field pl-9"
          />
        </div>
      </div>

      {/* Coaches Grid */}
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {filteredRows.map(({ coach, assignedStudents, batchCount, presentSessions, estimatedPayout }) => {
          const utilization = Math.min(100, Math.round((assignedStudents / coach.max_students) * 100));
          return (
            <div key={coach.id} className="card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-sm font-bold text-gold-400">
                      {formatInitials(coach.name)}
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-navy-900">
                        {coach.title ? `${coach.title} ` : ''}
                        {coach.name}
                      </h3>
                      <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <Award className="h-3.5 w-3.5 text-gold-600" />
                        FIDE {coach.fide_rating ?? '—'}
                      </p>
                    </div>
                  </div>
                  <StatusBadge
                    label={coach.active ? 'Active' : 'Inactive'}
                    tone={coach.active ? 'green' : 'slate'}
                    dot
                  />
                </div>

                <p className="mt-3 text-xs text-slate-600 leading-relaxed">{coach.specialization}</p>

                <div className="mt-3 space-y-1 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-slate-400" />
                    <span className="truncate">{coach.email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Globe2 className="h-3.5 w-3.5 text-slate-400" />
                    <span>{coach.timezone}</span>
                  </div>
                </div>

                {/* Payroll Snapshot */}
                <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Rate Model</span>
                    <span className="font-semibold text-navy-900">
                      {formatCurrency(coach.hourly_or_monthly_rate, coach.currency)}
                      {coach.rate_type === 'hourly' ? '/session' : '/mo'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Sessions ({payrollMonth})</span>
                    <span className="font-semibold text-navy-900">{presentSessions} logged</span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200/70 pt-1.5">
                    <span className="text-slate-600 font-medium">Est. Payout</span>
                    <span className="font-bold text-gold-700 inline-flex items-center gap-0.5">
                      <IndianRupee className="h-3 w-3" />
                      {estimatedPayout.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
                    <span>
                      Load: {assignedStudents}/{coach.max_students} students ({batchCount} batches)
                    </span>
                    <span>{utilization}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${utilization >= 90 ? 'bg-amber-500' : 'bg-gold-500'}`}
                      style={{ width: `${Math.max(utilization, assignedStudents > 0 ? 8 : 0)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedPayrollCoach(coach)}
                  className="font-semibold text-gold-700 hover:underline"
                >
                  Session Logs ({presentSessions})
                </button>
                <button
                  type="button"
                  onClick={() => toggleCoachActive(coach.id)}
                  className="inline-flex items-center gap-1 font-semibold text-navy-700 hover:text-gold-700"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {coach.active ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Coach Payroll Detail Modal */}
      <Modal
        open={Boolean(selectedPayrollCoach && selectedPayroll)}
        onClose={() => setSelectedPayrollCoach(null)}
        title={
          selectedPayrollCoach
            ? `${selectedPayrollCoach.title ?? ''} ${selectedPayrollCoach.name} — Payout Breakdown`
            : ''
        }
        subtitle={`Month: ${payrollMonth}`}
        size="lg"
      >
        {selectedPayroll && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-4">
              <div>
                <p className="text-slate-400 uppercase font-semibold text-[10px]">Rate Type</p>
                <p className="mt-1 text-sm font-bold text-navy-900 capitalize">
                  {selectedPayroll.coach.rate_type}
                </p>
              </div>
              <div>
                <p className="text-slate-400 uppercase font-semibold text-[10px]">Present Sessions</p>
                <p className="mt-1 text-sm font-bold text-navy-900">
                  {selectedPayroll.presentSessions} ({selectedPayroll.distinctDays} days)
                </p>
              </div>
              <div>
                <p className="text-slate-400 uppercase font-semibold text-[10px]">Estimated Payout</p>
                <p className="mt-1 text-sm font-bold text-gold-700">
                  {formatCurrency(selectedPayroll.estimatedPayout, selectedPayroll.coach.currency)}
                </p>
              </div>
            </div>

            {selectedPayroll.monthLogs.length === 0 ? (
              <p className="py-6 text-center text-slate-400">
                No attendance logs recorded for this coach in {payrollMonth}.
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Date</th>
                      <th className="px-3 py-2 font-semibold">Student</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 font-semibold">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedPayroll.monthLogs.map((log) => {
                      const stu = students.find((s) => s.id === log.student_id);
                      return (
                        <tr key={log.id}>
                          <td className="px-3 py-2 font-medium text-navy-900 whitespace-nowrap">
                            {log.session_date}
                          </td>
                          <td className="px-3 py-2 text-slate-700">{stu?.full_name ?? '—'}</td>
                          <td className="px-3 py-2 capitalize text-slate-600">{log.status.replace('_', ' ')}</td>
                          <td className="px-3 py-2 text-slate-500">{log.notes ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add Coach Modal */}
      <Modal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Add New Coach"
        subtitle="Onboard an instructor and configure compensation terms."
        size="lg"
      >
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label-text">Coach Full Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="input-field"
              placeholder="e.g. Anandha Krishnan"
            />
          </div>
          <div>
            <label className="label-text">Title</label>
            <select
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="input-field"
            >
              <option value="GM">GM</option>
              <option value="IM">IM</option>
              <option value="WGM">WGM</option>
              <option value="WIM">WIM</option>
              <option value="FM">FM</option>
              <option value="WFM">WFM</option>
              <option value="CM">CM</option>
              <option value="WCM">WCM</option>
              <option value="FIDE Trainer">FIDE Trainer</option>
              <option value="NI">NI</option>
            </select>
          </div>
          <div>
            <label className="label-text">Email</label>
            <input
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">FIDE Rating</label>
            <input
              type="number"
              value={form.fide_rating}
              onChange={(e) => setForm({ ...form, fide_rating: e.target.value })}
              className="input-field"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label-text">Specialization</label>
            <input
              required
              value={form.specialization}
              onChange={(e) => setForm({ ...form, specialization: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Rate Model</label>
            <select
              value={form.rate_type}
              onChange={(e) => setForm({ ...form, rate_type: e.target.value as RateType })}
              className="input-field"
            >
              <option value="monthly">Monthly Retainer</option>
              <option value="hourly">Per-Session / Hourly Rate</option>
            </select>
          </div>
          <div>
            <label className="label-text">Amount ({form.currency})</label>
            <input
              required
              type="number"
              min="0"
              value={form.hourly_or_monthly_rate}
              onChange={(e) => setForm({ ...form, hourly_or_monthly_rate: e.target.value })}
              className="input-field"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-gold">
              Save Coach
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
