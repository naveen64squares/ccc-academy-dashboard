import { useMemo, useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import { ATTENDANCE_STATUS_LABELS, formatDate } from '../lib/format';
import type { AttendanceStatus } from '../types/database';

export function AttendancePage() {
  const { user } = useAuth();
  const { attendance, students, coaches, batches, logAttendance } = useAcademyData();

  const isAdmin = user?.role === 'master_admin';
  const isCoach = user?.role === 'coach';
  const isStudent = user?.role === 'student';
  const coachId = user?.linked_coach_id ?? 'coach-1';
  const studentId = user?.linked_student_id ?? 'stu-1';

  const canLog = isAdmin || isCoach;

  const selectableStudents = useMemo(() => {
    if (isAdmin) return students;
    if (isCoach) return students.filter((s) => s.assigned_coach_id === coachId);
    return [];
  }, [students, isAdmin, isCoach, coachId]);

  const visibleLogs = useMemo(() => {
    if (isAdmin) return attendance;
    if (isCoach) {
      return attendance.filter(
        (a) =>
          a.coach_id === coachId ||
          selectableStudents.some((s) => s.id === a.student_id),
      );
    }
    return attendance.filter((a) => a.student_id === studentId);
  }, [attendance, isAdmin, isCoach, coachId, studentId, selectableStudents]);

  const [statusFilter, setStatusFilter] = useState('all');
  const [showLogModal, setShowLogModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [form, setForm] = useState({
    student_id: selectableStudents[0]?.id ?? students[0]?.id ?? '',
    batch_id: batches[0]?.id ?? '',
    session_date: new Date().toISOString().slice(0, 10),
    status: 'present' as AttendanceStatus,
    classes_deducted: '1',
    notes: '',
  });

  const filteredLogs = visibleLogs.filter(
    (log) => statusFilter === 'all' || log.status === statusFilter,
  );

  const handleLog = (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === form.student_id);
    logAttendance({
      student_id: form.student_id,
      coach_id: isCoach ? coachId : stu?.assigned_coach_id ?? coaches[0]?.id ?? null,
      batch_id: form.batch_id || null,
      session_date: form.session_date,
      status: form.status,
      classes_deducted: Number(form.classes_deducted) || 0,
      notes: form.notes.trim() || null,
    });
    setShowLogModal(false);
    setToast(`Attendance logged for ${stu?.full_name ?? 'student'}. Class balance updated.`);
    setTimeout(() => setToast(null), 3500);
    setForm((prev) => ({ ...prev, notes: '' }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">
            {isStudent ? 'My Attendance History' : 'Attendance Logs'}
          </h2>
          <p className="text-sm text-slate-500">
            {isStudent
              ? 'View every session attended and classes deducted from your plan.'
              : 'Logging attendance automatically deducts classes from the student balance.'}
          </p>
        </div>
        {canLog && (
          <button type="button" onClick={() => setShowLogModal(true)} className="btn-gold">
            <Plus className="h-4 w-4" />
            Log Session Attendance
          </button>
        )}
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toast}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'present', 'absent_excused', 'absent_unexcused', 'rescheduled'] as const).map(
          (st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ring-1 ring-inset ${
                statusFilter === st
                  ? 'bg-navy-900 text-gold-300 ring-navy-900'
                  : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {st === 'all' ? 'All Logs' : ATTENDANCE_STATUS_LABELS[st]}
            </button>
          ),
        )}
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Date</th>
                {!isStudent && <th className="px-4 py-3.5">Student</th>}
                <th className="px-4 py-3.5">Batch</th>
                <th className="px-4 py-3.5">Coach</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-center">Deducted</th>
                <th className="px-5 py-3.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.map((log) => {
                const stu = students.find((s) => s.id === log.student_id);
                const batch = batches.find((b) => b.id === log.batch_id);
                const coach = coaches.find((c) => c.id === log.coach_id);
                return (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-medium text-navy-900 whitespace-nowrap">
                      {formatDate(log.session_date)}
                    </td>
                    {!isStudent && (
                      <td className="px-4 py-3.5 font-semibold text-navy-900">
                        {stu?.full_name ?? '—'}
                      </td>
                    )}
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {batch?.name ?? '1-on-1 Private'}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {coach ? `${coach.title ? coach.title + ' ' : ''}${coach.name}` : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={ATTENDANCE_STATUS_LABELS[log.status]}
                        tone={
                          log.status === 'present'
                            ? 'green'
                            : log.status === 'absent_excused'
                              ? 'blue'
                              : log.status === 'rescheduled'
                                ? 'slate'
                                : 'red'
                        }
                        dot
                      />
                    </td>
                    <td className="px-4 py-3.5 text-center text-xs font-semibold text-navy-900">
                      {log.classes_deducted}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500 max-w-xs">
                      {log.notes ?? '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={showLogModal}
        onClose={() => setShowLogModal(false)}
        title="Log Session Attendance"
        subtitle="Deducted classes automatically update the student's remaining balance."
      >
        <form onSubmit={handleLog} className="space-y-4">
          <div>
            <label className="label-text">Student</label>
            <select
              required
              value={form.student_id}
              onChange={(e) => {
                const stu = selectableStudents.find((s) => s.id === e.target.value);
                setForm({
                  ...form,
                  student_id: e.target.value,
                  batch_id: stu?.primary_batch_id ?? form.batch_id,
                });
              }}
              className="input-field"
            >
              {selectableStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.balance_classes} cls left)
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">Session Date</label>
              <input
                required
                type="date"
                value={form.session_date}
                onChange={(e) => setForm({ ...form, session_date: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Batch</label>
              <select
                value={form.batch_id}
                onChange={(e) => setForm({ ...form, batch_id: e.target.value })}
                className="input-field"
              >
                <option value="">1-on-1 Private Session</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">Attendance Status</label>
              <select
                value={form.status}
                onChange={(e) => {
                  const next = e.target.value as AttendanceStatus;
                  setForm({
                    ...form,
                    status: next,
                    classes_deducted:
                      next === 'absent_excused' || next === 'rescheduled' ? '0' : '1',
                  });
                }}
                className="input-field"
              >
                {Object.entries(ATTENDANCE_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Classes Deducted</label>
              <input
                type="number"
                min="0"
                max="3"
                step="0.5"
                value={form.classes_deducted}
                onChange={(e) => setForm({ ...form, classes_deducted: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="label-text">Session Notes</label>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="input-field"
              placeholder="Topics covered, homework assigned, or makeup note…"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowLogModal(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-gold">
              Save Attendance
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
