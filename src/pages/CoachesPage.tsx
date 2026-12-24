import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Globe2,
  IndianRupee,
  Mail,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { InviteUserModal, type InviteTarget } from '../components/InviteUserModal';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatInitials } from '../lib/format';
import type { Coach, CurrencyCode, RateType } from '../types/database';

const AUTHORIZED_ADMIN_EMAILS = [
  'coimbatorechesscentre@gmail.com',
  'naveen64squares@gmail.com',
];

const DEFAULT_COACH_MAX_STUDENTS = 100;

export function CoachesPage() {
  const { user } = useAuth();
  const {
    coaches,
    students,
    batches,
    attendance,
    isLiveMode,
    loadingCoaches,
    coachesError,
    refreshCoaches,
    addCoach,
    toggleCoachActive,
    deleteCoach,
  } = useAcademyData();
  const [showAdd, setShowAdd] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedPayrollCoach, setSelectedPayrollCoach] = useState<Coach | null>(null);
  const [coachToDelete, setCoachToDelete] = useState<Coach | null>(null);
  const [inviteTarget, setInviteTarget] = useState<InviteTarget | null>(null);
  const [reassignCoachId, setReassignCoachId] = useState<string>('');
  const [savingCoach, setSavingCoach] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [payrollMonth, setPayrollMonth] = useState('2026-12');

  const isAdmin = user?.role === 'master_admin';
  const canDeleteCoach = Boolean(
    isAdmin && AUTHORIZED_ADMIN_EMAILS.includes(user!.email.trim().toLowerCase()),
  );

  const [form, setForm] = useState({
    name: '',
    title: 'Coach',
    email: '',
    phone: '',
    fide_rating: '2150',
    specialization: 'Tactics & Endgame Foundations',
    timezone: 'Asia/Kolkata',
    rate_type: 'monthly' as RateType,
    hourly_or_monthly_rate: '',
    currency: 'INR' as CurrencyCode,
    max_students: String(DEFAULT_COACH_MAX_STUDENTS),
  });
  const [titleError, setTitleError] = useState<string | null>(null);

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
      const rate = coach.hourly_or_monthly_rate;
      const estimatedPayout =
        rate === null || rate === undefined || Number.isNaN(rate)
          ? 0
          : coach.rate_type === 'monthly'
            ? coach.active
              ? rate
              : 0
            : presentSessions * rate;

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setTitleError('Please select a coach title.');
      return;
    }
    setTitleError(null);
    setAddError(null);
    setSavingCoach(true);

    const trimmedRate = form.hourly_or_monthly_rate.trim();
    const parsedRate = trimmedRate === '' ? null : Number(trimmedRate);
    const { error } = await addCoach({
      name: form.name.trim(),
      title: form.title.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || null,
      fide_rating: Number(form.fide_rating) || null,
      specialization: form.specialization.trim(),
      timezone: form.timezone,
      rate_type: form.rate_type,
      hourly_or_monthly_rate:
        parsedRate !== null && Number.isFinite(parsedRate) && parsedRate >= 0 ? parsedRate : null,
      currency: form.currency,
      max_students: Number(form.max_students) || DEFAULT_COACH_MAX_STUDENTS,
      active: true,
    });
    setSavingCoach(false);

    if (error) {
      setAddError(error);
      return;
    }

    setShowAdd(false);
    setForm((prev) => ({
      ...prev,
      name: '',
      title: 'Coach',
      email: '',
      phone: '',
      hourly_or_monthly_rate: '',
    }));
    setToast('Coach added and synced.');
    setTimeout(() => setToast(null), 4000);
  };

  const handleToggleActive = async (coachId: string) => {
    setActionError(null);
    const { error } = await toggleCoachActive(coachId);
    if (error) {
      setActionError(`Could not update coach status: ${error}`);
    }
  };

  const selectedPayroll = selectedPayrollCoach
    ? coachPayrollRows.find((r) => r.coach.id === selectedPayrollCoach.id)
    : null;

  const deleteTargetRow = coachToDelete
    ? coachPayrollRows.find((r) => r.coach.id === coachToDelete.id)
    : null;

  const handleConfirmDelete = async () => {
    if (!coachToDelete || !canDeleteCoach) return;
    setDeleting(true);
    setDeleteError(null);
    const coachName = `${coachToDelete.title ? coachToDelete.title + ' ' : ''}${coachToDelete.name}`;
    const targetCoach = reassignCoachId ? coaches.find((c) => c.id === reassignCoachId) : null;
    const { error } = await deleteCoach(coachToDelete.id, reassignCoachId || undefined);
    setDeleting(false);

    if (error) {
      setDeleteError(`Failed to delete coach from database: ${error}`);
      return;
    }

    setCoachToDelete(null);
    setReassignCoachId('');
    setToast(
      targetCoach
        ? `Deleted ${coachName}. Assigned students & batches reassigned to ${targetCoach.title ? targetCoach.title + ' ' : ''}${targetCoach.name}.`
        : `Deleted ${coachName}. Affected students & batches were left unassigned.`,
    );
    setTimeout(() => setToast(null), 5000);
  };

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

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toast}
        </div>
      )}

      {(coachesError || actionError) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            {coachesError || actionError}
          </span>
          {coachesError && (
            <button
              type="button"
              onClick={() => void refreshCoaches()}
              className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
            >
              Retry
            </button>
          )}
        </div>
      )}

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
      {loadingCoaches ? (
        <div className="card py-12 text-center text-sm text-slate-500">
          Loading coaches from Supabase…
        </div>
      ) : filteredRows.length === 0 ? (
        <EmptyState
          icon={Award}
          title={coaches.length === 0 ? 'No coaches found' : 'No coaches match your search'}
          description={
            coaches.length === 0
              ? isLiveMode
                ? 'Your Supabase coaches table currently has no records. Click "Add Coach" to add your first coach.'
                : 'Click "Add Coach" to onboard a coach.'
              : 'Try clearing or changing your search query.'
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredRows.map(({ coach, assignedStudents, batchCount, presentSessions, estimatedPayout }) => {
          const maxStudents =
            coach.max_students && coach.max_students > 0
              ? coach.max_students
              : DEFAULT_COACH_MAX_STUDENTS;
          const utilization = Math.min(100, Math.round((assignedStudents / maxStudents) * 100));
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
                      {coach.hourly_or_monthly_rate === null
                        ? 'Varies by class'
                        : `${formatCurrency(coach.hourly_or_monthly_rate, coach.currency)}${coach.rate_type === 'hourly' ? '/session' : '/mo'}`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Sessions ({payrollMonth})</span>
                    <span className="font-semibold text-navy-900">{presentSessions} logged</span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200/70 pt-1.5">
                    <span className="text-slate-600 font-medium">Est. Payout</span>
                    {coach.hourly_or_monthly_rate === null ? (
                      <span className="font-semibold text-slate-500">Varies by class</span>
                    ) : (
                      <span className="font-bold text-gold-700 inline-flex items-center gap-0.5">
                        <IndianRupee className="h-3 w-3" />
                        {estimatedPayout.toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
                    <span>
                      Load: {assignedStudents}/{maxStudents} students ({batchCount} batches)
                    </span>
                    <span>{utilization}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${utilization >= 90 ? 'bg-amber-500' : 'bg-gold-500'}`}
                      style={{ width: `${utilization}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedPayrollCoach(coach)}
                  className="font-semibold text-gold-700 hover:underline"
                >
                  Session Logs ({presentSessions})
                </button>
                <div className="flex items-center gap-3">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        setInviteTarget({
                          recordId: coach.id,
                          fullName: coach.name,
                          email: coach.email ?? '',
                          role: 'coach',
                        })
                      }
                      title={`Invite ${coach.name}`}
                      className="inline-flex items-center gap-1 font-semibold text-sky-700 transition-colors hover:text-sky-900"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Invite
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(coach.id)}
                    className="inline-flex items-center gap-1 font-semibold text-navy-700 hover:text-gold-700"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {coach.active ? 'Deactivate' : 'Activate'}
                  </button>
                  {canDeleteCoach && (
                    <button
                      type="button"
                      onClick={() => {
                        setCoachToDelete(coach);
                        setReassignCoachId('');
                        setDeleteError(null);
                      }}
                      title="Delete Coach"
                      className="inline-flex items-center gap-1 font-medium text-slate-400 transition-colors hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Coach
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        </div>
      )}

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
                  {selectedPayroll.coach.hourly_or_monthly_rate === null
                    ? 'Varies by class'
                    : formatCurrency(selectedPayroll.estimatedPayout, selectedPayroll.coach.currency)}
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

      {/* Safe Delete Coach Confirmation Modal */}
      <Modal
        open={Boolean(coachToDelete)}
        onClose={() => {
          if (!deleting) {
            setCoachToDelete(null);
            setReassignCoachId('');
            setDeleteError(null);
          }
        }}
        title="Permanently Delete Coach"
        subtitle={
          coachToDelete
            ? `${coachToDelete.title ? coachToDelete.title + ' ' : ''}${coachToDelete.name}`
            : ''
        }
      >
        {coachToDelete && (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">
                  This will permanently remove the coach profile and update payroll totals.
                </p>
                <p className="text-rose-800">
                  Historical attendance, payment, and homework records will be preserved safely
                  with <code>ON DELETE SET NULL</code>.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-xs">
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-400">Assigned Students</p>
                <p className="mt-1 text-lg font-bold text-navy-900">
                  {deleteTargetRow?.assignedStudents ?? 0}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-400">Assigned Batches</p>
                <p className="mt-1 text-lg font-bold text-navy-900">
                  {deleteTargetRow?.batchCount ?? 0}
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="reassign-coach" className="label-text">
                Reassign assigned students to:
              </label>
              <select
                id="reassign-coach"
                value={reassignCoachId}
                onChange={(e) => setReassignCoachId(e.target.value)}
                className="input-field"
              >
                <option value="">Leave unassigned</option>
                {coaches
                  .filter((c) => c.active && c.id !== coachToDelete.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title ? `${c.title} ` : ''}
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            {deleteError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-100/80 px-3 py-2.5 text-xs font-medium text-rose-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setCoachToDelete(null);
                  setReassignCoachId('');
                  setDeleteError(null);
                }}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500/40 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? 'Deleting…' : 'Permanently Delete Coach'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Coach Modal */}
      <Modal
        open={showAdd}
        onClose={() => {
          if (!savingCoach) {
            setShowAdd(false);
            setTitleError(null);
            setAddError(null);
          }
        }}
        title="Add New Coach"
        subtitle="Onboard a coach and configure compensation terms."
        size="lg"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label-text">Coach Full Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="input-field"
              placeholder="e.g. Anandha Krishnan"
            />
          </div>
          <div>
            <label htmlFor="coach-title" className="label-text">
              Title <span className="text-rose-600">*</span>
            </label>
            <select
              id="coach-title"
              required
              value={form.title}
              onChange={(e) => {
                setForm({ ...form, title: e.target.value });
                if (e.target.value) setTitleError(null);
              }}
              className={`input-field ${titleError ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200' : ''}`}
            >
              <option value="" disabled>
                Select a title
              </option>
              <option value="GM">GM</option>
              <option value="IM">IM</option>
              <option value="WGM">WGM</option>
              <option value="WIM">WIM</option>
              <option value="FM">FM</option>
              <option value="WFM">WFM</option>
              <option value="CM">CM</option>
              <option value="WCM">WCM</option>
              <option value="NM">NM</option>
              <option value="FIDE Trainer">FIDE Trainer</option>
              <option value="NI">NI</option>
              <option value="Coach">Coach</option>
            </select>
            {titleError && (
              <p className="mt-1 text-xs font-medium text-rose-600">{titleError}</p>
            )}
          </div>
          <div>
            <label className="label-text">Email *</label>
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
            <label className="label-text">Specialization *</label>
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
            <label className="label-text">Amount ({form.currency}) (Optional)</label>
            <input
              type="number"
              min="0"
              value={form.hourly_or_monthly_rate}
              onChange={(e) => setForm({ ...form, hourly_or_monthly_rate: e.target.value })}
              placeholder="Leave blank if varies by class"
              className="input-field"
            />
          </div>
          {addError && (
            <div className="sm:col-span-2 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
              <span>{addError}</span>
            </div>
          )}
          <div className="sm:col-span-2 flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={savingCoach}
              onClick={() => {
                setShowAdd(false);
                setTitleError(null);
                setAddError(null);
              }}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={savingCoach} className="btn-gold">
              {savingCoach ? 'Saving…' : 'Save Coach'}
            </button>
          </div>
        </form>
      </Modal>

      <InviteUserModal
        target={inviteTarget}
        onClose={() => setInviteTarget(null)}
        onSuccess={(_msg, invitedEmail) => {
          setToast(`Invite sent to ${invitedEmail}`);
          setTimeout(() => setToast(null), 5000);
        }}
      />
    </div>
  );
}
