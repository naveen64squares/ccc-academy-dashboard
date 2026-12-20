import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Globe2,
  MessageCircle,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { StudentDrawer } from '../components/StudentDrawer';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import {
  buildWhatsAppReminderUrl,
  CLASS_TYPE_LABELS,
  CLASS_TYPE_PRICING,
  STUDENT_STATUS_LABELS,
  TIMEZONE_OFFSETS,
} from '../lib/format';
import type { ClassType, CurrencyCode, StudentStatus } from '../types/database';

type BalanceFilter = 'all' | 'renewals' | 'warning' | 'urgent';

const PAGE_SIZE = 25;

export function StudentsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    students,
    coaches,
    batches,
    feePlans,
    attendance,
    homework,
    addStudent,
    updateStudentStatus,
    adjustStudentBalance,
  } = useAcademyData();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [coachFilter, setCoachFilter] = useState<string>('all');
  const [classTypeFilter, setClassTypeFilter] = useState<string>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [balanceFilter, setBalanceFilter] = useState<BalanceFilter>(() => {
    const param = searchParams.get('balance');
    if (param === 'renewals' || param === 'warning' || param === 'urgent') return param;
    return 'all';
  });
  const [page, setPage] = useState(1);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  const isAdmin = user?.role === 'master_admin';
  const coachId = user?.linked_coach_id ?? 'coach-1';

  useEffect(() => {
    const param = searchParams.get('balance');
    if (param === 'renewals' || param === 'warning' || param === 'urgent') {
      setBalanceFilter(param);
    }
  }, [searchParams]);

  const scopedStudents = useMemo(
    () => (isAdmin ? students : students.filter((s) => s.assigned_coach_id === coachId)),
    [students, isAdmin, coachId],
  );

  const uniqueRegions = useMemo(
    () => Array.from(new Set(scopedStudents.map((s) => s.country))).sort(),
    [scopedStudents],
  );

  const urgentCount = useMemo(
    () => scopedStudents.filter((s) => s.balance_classes <= 0).length,
    [scopedStudents],
  );
  const warningCount = useMemo(
    () => scopedStudents.filter((s) => s.balance_classes > 0 && s.balance_classes <= 2).length,
    [scopedStudents],
  );

  const filteredStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedStudents.filter((s) => {
      const matchesQ =
        !q ||
        s.full_name.toLowerCase().includes(q) ||
        (s.parent_name ?? '').toLowerCase().includes(q) ||
        s.student_code.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.parent_phone.toLowerCase().includes(q) ||
        s.country.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
      const matchesCoach = coachFilter === 'all' || s.assigned_coach_id === coachFilter;
      const matchesType = classTypeFilter === 'all' || s.class_type === classTypeFilter;
      const matchesRegion = regionFilter === 'all' || s.country === regionFilter;
      const matchesBalance =
        balanceFilter === 'all' ||
        (balanceFilter === 'renewals' && s.balance_classes <= 2) ||
        (balanceFilter === 'warning' && s.balance_classes > 0 && s.balance_classes <= 2) ||
        (balanceFilter === 'urgent' && s.balance_classes <= 0);
      return (
        matchesQ && matchesStatus && matchesCoach && matchesType && matchesRegion && matchesBalance
      );
    });
  }, [
    scopedStudents,
    query,
    statusFilter,
    coachFilter,
    classTypeFilter,
    regionFilter,
    balanceFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStudents = filteredStudents.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const selectedStudent = selectedStudentId
    ? students.find((s) => s.id === selectedStudentId) ?? null
    : null;

  const setBalanceWithUrl = (next: BalanceFilter) => {
    setBalanceFilter(next);
    setPage(1);
    if (next === 'all') {
      searchParams.delete('balance');
      setSearchParams(searchParams, { replace: true });
    } else {
      setSearchParams({ balance: next }, { replace: true });
    }
  };

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    parent_name: '',
    parent_phone: '',
    country: 'India',
    timezone: 'Asia/Kolkata',
    currency: 'INR' as CurrencyCode,
    age: '10',
    assigned_coach_id: coaches[0]?.id ?? '',
    primary_batch_id: batches[0]?.id ?? '',
    class_type: 'offline_group' as ClassType,
    fee_plan_id: feePlans[0]?.id ?? '',
    balance_classes: String(feePlans[0]?.classes_included ?? 24),
    status: 'active' as StudentStatus,
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenPlan = feePlans.find((f) => f.id === form.fee_plan_id) ?? feePlans[0];
    addStudent({
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      phone: form.parent_phone.trim(),
      parent_name: form.parent_name.trim() || null,
      parent_phone: form.parent_phone.trim(),
      country: form.country,
      timezone: form.timezone,
      currency: form.currency,
      age: Number(form.age) || null,
      assigned_coach_id: form.assigned_coach_id || null,
      primary_batch_id: form.primary_batch_id || null,
      class_type: form.class_type,
      fee_plan_id: chosenPlan?.id ?? null,
      fee_plan: chosenPlan?.name ?? 'Custom Plan',
      balance_classes: Number(form.balance_classes) || 0,
      status: form.status,
      joined_at: new Date().toISOString().slice(0, 10),
    });
    setShowAddModal(false);
    setForm((prev) => ({ ...prev, full_name: '', email: '', parent_name: '', parent_phone: '' }));
  };

  const clearAllFilters = () => {
    setQuery('');
    setStatusFilter('all');
    setCoachFilter('all');
    setClassTypeFilter('all');
    setRegionFilter('all');
    setBalanceWithUrl('all');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">
            {isAdmin ? `Student Roster (${scopedStudents.length})` : `My Assigned Students (${scopedStudents.length})`}
          </h2>
          <p className="text-sm text-slate-500">
            Showing {filteredStudents.length} matching records across academy programs &amp; timezones.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => setShowAddModal(true)} className="btn-gold">
            <Plus className="h-4 w-4" />
            Add Student
          </button>
        )}
      </div>

      {/* Quick Renewal Alert Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setBalanceWithUrl('all')}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ring-inset transition-colors ${
            balanceFilter === 'all'
              ? 'bg-navy-900 text-gold-300 ring-navy-900'
              : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
          }`}
        >
          All Students ({scopedStudents.length})
        </button>
        <button
          type="button"
          onClick={() => setBalanceWithUrl('renewals')}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ring-inset transition-colors ${
            balanceFilter === 'renewals'
              ? 'bg-gold-500 text-navy-950 ring-gold-600'
              : 'bg-gold-50 text-gold-900 ring-gold-200 hover:bg-gold-100'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Renewals Needed ≤2 ({urgentCount + warningCount})
        </button>
        <button
          type="button"
          onClick={() => setBalanceWithUrl('urgent')}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ring-inset transition-colors ${
            balanceFilter === 'urgent'
              ? 'bg-rose-600 text-white ring-rose-700'
              : 'bg-rose-50 text-rose-700 ring-rose-200 hover:bg-rose-100'
          }`}
        >
          Urgent / Negative ≤0 ({urgentCount})
        </button>
        <button
          type="button"
          onClick={() => setBalanceWithUrl('warning')}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ring-inset transition-colors ${
            balanceFilter === 'warning'
              ? 'bg-amber-500 text-white ring-amber-600'
              : 'bg-amber-50 text-amber-800 ring-amber-200 hover:bg-amber-100'
          }`}
        >
          Low Balance 1–2 ({warningCount})
        </button>
      </div>

      {/* Filters Bar */}
      <div className="card p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, parent, phone, CCC code…"
              className="input-field pl-9"
            />
          </div>
          {isAdmin && (
            <div className="lg:col-span-2">
              <select
                value={coachFilter}
                onChange={(e) => {
                  setCoachFilter(e.target.value);
                  setPage(1);
                }}
                className="input-field"
                aria-label="Filter by coach"
              >
                <option value="all">All coaches</option>
                {coaches.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title ? `${c.title} ` : ''}
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className={isAdmin ? 'lg:col-span-2' : 'lg:col-span-3'}>
            <select
              value={classTypeFilter}
              onChange={(e) => {
                setClassTypeFilter(e.target.value);
                setPage(1);
              }}
              className="input-field"
              aria-label="Filter by class type"
            >
              <option value="all">All class types</option>
              {Object.entries(CLASS_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className={isAdmin ? 'lg:col-span-2' : 'lg:col-span-3'}>
            <select
              value={regionFilter}
              onChange={(e) => {
                setRegionFilter(e.target.value);
                setPage(1);
              }}
              className="input-field"
              aria-label="Filter by country"
            >
              <option value="all">All countries</option>
              {uniqueRegions.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="input-field"
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              {Object.entries(STUDENT_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {pageStudents.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              title="No students match these filters"
              description="Try adjusting your search term or resetting the active filters."
              action={
                <button type="button" onClick={clearAllFilters} className="btn-secondary text-xs">
                  Clear All Filters
                </button>
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Student</th>
                    <th className="px-4 py-3.5">Parent &amp; Timezone</th>
                    <th className="px-4 py-3.5">Coach</th>
                    <th className="px-4 py-3.5">Program &amp; Plan</th>
                    <th className="px-4 py-3.5 text-center">Balance</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageStudents.map((s) => {
                    const coach = coaches.find((c) => c.id === s.assigned_coach_id);
                    const isUrgent = s.balance_classes <= 0;
                    const isWarning = s.balance_classes > 0 && s.balance_classes <= 2;
                    return (
                      <tr
                        key={s.id}
                        className={`transition-colors ${
                          isUrgent
                            ? 'bg-rose-50/45 hover:bg-rose-50/80'
                            : isWarning
                              ? 'bg-amber-50/40 hover:bg-amber-50/80'
                              : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="px-5 py-3.5">
                          <button
                            type="button"
                            onClick={() => setSelectedStudentId(s.id)}
                            className="text-left group"
                          >
                            <div className="font-semibold text-navy-900 group-hover:text-gold-700 group-hover:underline">
                              {s.full_name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {s.student_code} · Rating {s.fide_or_lichess_rating ?? '—'}
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="text-xs font-medium text-slate-800">
                            {s.parent_name || '—'}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                            <Globe2 className="h-3 w-3" />
                            {s.country} · {TIMEZONE_OFFSETS[s.timezone] ?? s.timezone}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs font-medium text-slate-800">
                          {coach ? `${coach.title ? coach.title + ' ' : ''}${coach.name}` : 'Unassigned'}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="text-xs font-medium text-navy-900">
                            {CLASS_TYPE_LABELS[s.class_type]}
                          </div>
                          <div className="text-[11px] text-slate-500">{s.fee_plan}</div>
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <StatusBadge
                            label={
                              isUrgent
                                ? `${s.balance_classes} cls · Urgent`
                                : `${s.balance_classes} cls`
                            }
                            tone={isUrgent ? 'red' : isWarning ? 'amber' : 'slate'}
                            dot={isUrgent || isWarning}
                          />
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge
                            label={STUDENT_STATUS_LABELS[s.status]}
                            tone={
                              s.status === 'active'
                                ? 'green'
                                : s.status === 'trial'
                                  ? 'blue'
                                  : s.status === 'paused'
                                    ? 'amber'
                                    : 'slate'
                            }
                          />
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {(isUrgent || isWarning) && (
                              <a
                                href={buildWhatsAppReminderUrl(
                                  s.parent_phone,
                                  s.full_name,
                                  s.balance_classes,
                                  s.fee_plan,
                                )}
                                target="_blank"
                                rel="noreferrer"
                                title="Send WhatsApp renewal reminder"
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                WA
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedStudentId(s.id)}
                              className="text-xs font-semibold text-gold-700 hover:underline"
                            >
                              Profile
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-xs text-slate-600">
              <span>
                Showing <strong>{(safePage - 1) * PAGE_SIZE + 1}</strong>–
                <strong>{Math.min(safePage * PAGE_SIZE, filteredStudents.length)}</strong> of{' '}
                <strong>{filteredStudents.length}</strong> students
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <span className="font-semibold text-navy-900">
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium hover:bg-slate-50 disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Student Profile Drawer */}
      <StudentDrawer
        student={selectedStudent}
        coach={coaches.find((c) => c.id === selectedStudent?.assigned_coach_id)}
        batch={batches.find((b) => b.id === selectedStudent?.primary_batch_id)}
        attendance={attendance}
        homework={homework}
        isAdmin={isAdmin}
        onClose={() => setSelectedStudentId(null)}
        onStatusChange={updateStudentStatus}
        onAdjustBalance={adjustStudentBalance}
      />

      {/* Add Student Modal */}
      <Modal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Enroll New Student"
        subtitle="Pre-configured with Coimbatore Chess Centre official class pricing."
        size="lg"
      >
        <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label-text">Student Full Name</label>
            <input
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="input-field"
              placeholder="e.g. Karthikeya M"
            />
          </div>
          <div>
            <label className="label-text">Student Email</label>
            <input
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="input-field"
              placeholder="student@example.com"
            />
          </div>
          <div>
            <label className="label-text">Parent Name (Optional)</label>
            <input
              value={form.parent_name}
              onChange={(e) => setForm({ ...form, parent_name: e.target.value })}
              placeholder="Leave blank if not applicable"
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Parent Phone / WhatsApp</label>
            <input
              required
              value={form.parent_phone}
              onChange={(e) => setForm({ ...form, parent_phone: e.target.value })}
              className="input-field"
              placeholder="+91 98422 XXXXX"
            />
          </div>
          <div>
            <label className="label-text">Fee Plan (Official Pricing)</label>
            <select
              value={form.fee_plan_id}
              onChange={(e) => {
                const plan = feePlans.find((f) => f.id === e.target.value);
                setForm({
                  ...form,
                  fee_plan_id: e.target.value,
                  currency: plan?.currency ?? form.currency,
                  class_type: plan?.class_type ?? form.class_type,
                  balance_classes: String(plan?.classes_included ?? 8),
                });
              }}
              className="input-field"
            >
              {feePlans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.currency === 'USD' ? `$${p.amount}` : `₹${p.amount}`}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              {CLASS_TYPE_PRICING[form.class_type].scheduleHint} ·{' '}
              {CLASS_TYPE_PRICING[form.class_type].defaultFeeLabel}
            </p>
          </div>
          <div>
            <label className="label-text">Assigned Coach</label>
            <select
              value={form.assigned_coach_id}
              onChange={(e) => setForm({ ...form, assigned_coach_id: e.target.value })}
              className="input-field"
            >
              {coaches
                .filter((c) => c.active)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title ? `${c.title} ` : ''}
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="label-text">Country</label>
            <input
              value={form.country}
              onChange={(e) => setForm({ ...form, country: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Timezone</label>
            <select
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              className="input-field"
            >
              {Object.keys(TIMEZONE_OFFSETS).map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Opening Balance (Classes)</label>
            <input
              type="number"
              value={form.balance_classes}
              onChange={(e) => setForm({ ...form, balance_classes: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}
              className="input-field"
            >
              {Object.entries(STUDENT_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowAddModal(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-gold">
              Save Student
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
