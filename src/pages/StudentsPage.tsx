import { useMemo, useState } from 'react';
import { Globe2, Mail, Phone, Plus, Search, Users } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import {
  CLASS_TYPE_LABELS,
  formatDate,
  STUDENT_STATUS_LABELS,
  TIMEZONE_OFFSETS,
} from '../lib/format';
import type { ClassType, CurrencyCode, Student, StudentStatus } from '../types/database';

export function StudentsPage() {
  const { user } = useAuth();
  const { students, coaches, batches, feePlans, settings, addStudent, updateStudentStatus } =
    useAcademyData();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [coachFilter, setCoachFilter] = useState<string>('all');
  const [lowBalanceOnly, setLowBalanceOnly] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  const isAdmin = user?.role === 'master_admin';
  const coachId = user?.linked_coach_id ?? 'coach-1';

  const visibleStudents = useMemo(() => {
    const base = isAdmin ? students : students.filter((s) => s.assigned_coach_id === coachId);
    return base.filter((s) => {
      const q = query.trim().toLowerCase();
      const matchesQ =
        !q ||
        s.full_name.toLowerCase().includes(q) ||
        s.parent_name.toLowerCase().includes(q) ||
        s.student_code.toLowerCase().includes(q) ||
        s.country.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
      const matchesCoach = coachFilter === 'all' || s.assigned_coach_id === coachFilter;
      const matchesLow = !lowBalanceOnly || s.balance_classes <= settings.lowBalanceThreshold;
      return matchesQ && matchesStatus && matchesCoach && matchesLow;
    });
  }, [students, isAdmin, coachId, query, statusFilter, coachFilter, lowBalanceOnly, settings.lowBalanceThreshold]);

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
    class_type: 'small_group' as ClassType,
    fee_plan_id: feePlans[0]?.id ?? '',
    balance_classes: '8',
    status: 'active' as StudentStatus,
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenPlan = feePlans.find((f) => f.id === form.fee_plan_id) ?? feePlans[0];
    addStudent({
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      phone: form.parent_phone.trim(),
      parent_name: form.parent_name.trim(),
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">
            {isAdmin ? 'Student Roster' : 'My Assigned Students'}
          </h2>
          <p className="text-sm text-slate-500">
            {visibleStudents.length} students matching current filters
            {!isAdmin && ' (RBAC scoped to your coaching assignments)'}.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => setShowAddModal(true)} className="btn-gold">
            <Plus className="h-4 w-4" />
            Add Student
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search student, parent, ID, country…"
              className="input-field pl-9"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-field"
            >
              <option value="all">All statuses</option>
              {Object.entries(STUDENT_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          {isAdmin && (
            <div className="md:col-span-3">
              <select
                value={coachFilter}
                onChange={(e) => setCoachFilter(e.target.value)}
                className="input-field"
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
          <div className="flex items-center md:col-span-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={lowBalanceOnly}
                onChange={(e) => setLowBalanceOnly(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-gold-600 focus:ring-gold-500"
              />
              Low balance (≤{settings.lowBalanceThreshold})
            </label>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {visibleStudents.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              title="No students found"
              description="Try clearing your search or status filters to see the roster."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Student</th>
                  <th className="px-4 py-3.5">Parent &amp; Timezone</th>
                  <th className="px-4 py-3.5">Coach &amp; Format</th>
                  <th className="px-4 py-3.5">Fee Plan</th>
                  <th className="px-4 py-3.5 text-center">Balance</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleStudents.map((s) => {
                  const coach = coaches.find((c) => c.id === s.assigned_coach_id);
                  const low = s.balance_classes <= settings.lowBalanceThreshold;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-navy-900">{s.full_name}</div>
                        <div className="text-xs text-slate-500">
                          {s.student_code} · Rating {s.fide_or_lichess_rating ?? 'Unrated'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-xs font-medium text-slate-800">{s.parent_name}</div>
                        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                          <Globe2 className="h-3 w-3" />
                          {s.country} · {TIMEZONE_OFFSETS[s.timezone] ?? s.timezone}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-xs font-medium text-slate-800">
                          {coach ? `${coach.title ? coach.title + ' ' : ''}${coach.name}` : 'Unassigned'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {CLASS_TYPE_LABELS[s.class_type]}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-xs text-slate-700">{s.fee_plan}</div>
                        <div className="text-[11px] font-medium text-slate-400">{s.currency}</div>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <StatusBadge
                          label={`${s.balance_classes} cls`}
                          tone={low ? 'amber' : 'slate'}
                          dot={low}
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
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedStudent(s)}
                          className="text-xs font-semibold text-gold-700 hover:underline"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Student Detail Modal */}
      <Modal
        open={Boolean(selectedStudent)}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent?.full_name ?? ''}
        subtitle={`${selectedStudent?.student_code ?? ''} · Joined ${formatDate(selectedStudent?.joined_at)}`}
      >
        {selectedStudent && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-xs">
              <div>
                <p className="text-slate-400 uppercase font-semibold text-[10px]">Parent / Guardian</p>
                <p className="mt-1 font-semibold text-navy-900">{selectedStudent.parent_name}</p>
                <p className="mt-1 flex items-center gap-1.5 text-slate-600">
                  <Phone className="h-3 w-3" /> {selectedStudent.parent_phone}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-slate-600 truncate">
                  <Mail className="h-3 w-3 shrink-0" /> {selectedStudent.parent_email ?? selectedStudent.email}
                </p>
              </div>
              <div>
                <p className="text-slate-400 uppercase font-semibold text-[10px]">Plan &amp; Timezone</p>
                <p className="mt-1 font-semibold text-navy-900">{selectedStudent.fee_plan}</p>
                <p className="mt-1 text-slate-600">
                  Balance: <strong>{selectedStudent.balance_classes}</strong> classes ({selectedStudent.currency})
                </p>
                <p className="mt-0.5 text-slate-600">
                  {selectedStudent.country} · {selectedStudent.timezone}
                </p>
              </div>
            </div>

            {selectedStudent.notes && (
              <div className="rounded-lg border border-slate-200 p-3 text-xs text-slate-600">
                <strong className="text-navy-900">Notes:</strong> {selectedStudent.notes}
              </div>
            )}

            {isAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <span className="text-xs font-medium text-slate-500">Update enrollment status:</span>
                <select
                  value={selectedStudent.status}
                  onChange={(e) => {
                    const next = e.target.value as StudentStatus;
                    updateStudentStatus(selectedStudent.id, next);
                    setSelectedStudent({ ...selectedStudent, status: next });
                  }}
                  className="input-field w-auto"
                >
                  {Object.entries(STUDENT_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add Student Modal */}
      <Modal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Enroll New Student"
        subtitle="Creates a student profile in the academy roster."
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
            <label className="label-text">Parent Name</label>
            <input
              required
              value={form.parent_name}
              onChange={(e) => setForm({ ...form, parent_name: e.target.value })}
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
            <label className="label-text">Assigned Coach</label>
            <select
              value={form.assigned_coach_id}
              onChange={(e) => setForm({ ...form, assigned_coach_id: e.target.value })}
              className="input-field"
            >
              {coaches.filter((c) => c.active).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title ? `${c.title} ` : ''}
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Fee Plan</label>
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
                  {p.name} ({p.currency})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Opening Balance (Classes)</label>
            <input
              type="number"
              min="0"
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
