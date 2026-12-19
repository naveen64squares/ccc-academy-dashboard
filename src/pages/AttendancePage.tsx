import { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  Save,
  Sun,
  Wallet,
} from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import {
  ATTENDANCE_STATUS_LABELS,
  CLASS_TYPE_LABELS,
  formatCurrency,
  formatDate,
} from '../lib/format';
import type { AttendanceStatus } from '../types/database';

type SheetStatus = 'present' | 'absent_unexcused' | 'rescheduled' | 'holiday';

const SHEET_BUTTONS: Array<{
  value: SheetStatus;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'present',
    label: 'Present (−1)',
    activeClass: 'bg-emerald-600 text-white ring-emerald-700',
  },
  {
    value: 'absent_unexcused',
    label: 'Absent',
    activeClass: 'bg-rose-600 text-white ring-rose-700',
  },
  {
    value: 'rescheduled',
    label: 'Rescheduled',
    activeClass: 'bg-sky-600 text-white ring-sky-700',
  },
  {
    value: 'holiday',
    label: 'Holiday',
    activeClass: 'bg-indigo-600 text-white ring-indigo-700',
  },
];

export function AttendancePage() {
  const { user } = useAuth();
  const { attendance, students, coaches, batches, logBulkAttendance } = useAcademyData();

  const isAdmin = user?.role === 'master_admin';
  const isCoach = user?.role === 'coach';
  const isStudent = user?.role === 'student';
  const coachId = user?.linked_coach_id ?? 'coach-1';
  const studentId = user?.linked_student_id ?? 'stu-1';

  const canLog = isAdmin || isCoach;

  const [activeTab, setActiveTab] = useState<'sheet' | 'logs' | 'payroll'>(
    canLog ? 'sheet' : 'logs',
  );

  // Daily sheet state
  const [sessionDate, setSessionDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedBatchId, setSelectedBatchId] = useState<string>('all');
  const [selectedCoachId, setSelectedCoachId] = useState<string>(isCoach ? coachId : 'all');
  const [marks, setMarks] = useState<Record<string, SheetStatus>>({});
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState('all');
  const [payrollMonth, setPayrollMonth] = useState('2026-12');
  const [toast, setToast] = useState<string | null>(null);

  const availableBatches = useMemo(
    () => (isAdmin ? batches : batches.filter((b) => b.coach_id === coachId)),
    [batches, isAdmin, coachId],
  );

  const sheetStudents = useMemo(() => {
    const base = isAdmin
      ? students.filter((s) => s.status === 'active' || s.status === 'trial')
      : students.filter(
          (s) =>
            s.assigned_coach_id === coachId && (s.status === 'active' || s.status === 'trial'),
        );
    return base.filter((s) => {
      const matchBatch = selectedBatchId === 'all' || s.primary_batch_id === selectedBatchId;
      const matchCoach = !isAdmin || selectedCoachId === 'all' || s.assigned_coach_id === selectedCoachId;
      return matchBatch && matchCoach;
    });
  }, [students, isAdmin, coachId, selectedBatchId, selectedCoachId]);

  // Existing log lookup for the currently selected date
  const existingForDate = useMemo(() => {
    const map = new Map<string, { status: AttendanceStatus; deducted: number }>();
    for (const log of attendance) {
      if (log.session_date === sessionDate) {
        map.set(log.student_id, { status: log.status, deducted: log.classes_deducted });
      }
    }
    return map;
  }, [attendance, sessionDate]);

  const setAllStatus = (status: SheetStatus) => {
    const next: Record<string, SheetStatus> = { ...marks };
    for (const stu of sheetStudents.slice(0, 60)) {
      next[stu.id] = status;
    }
    setMarks(next);
  };

  const pendingEntriesCount = Object.keys(marks).length;

  const handleSaveSheet = () => {
    const entries = Object.entries(marks)
      .map(([stuId, status]) => {
        const stu = students.find((s) => s.id === stuId);
        if (!stu) return null;
        return {
          student_id: stu.id,
          coach_id: isCoach ? coachId : stu.assigned_coach_id ?? coaches[0]?.id ?? null,
          batch_id: stu.primary_batch_id ?? null,
          session_date: sessionDate,
          status,
          classes_deducted: status === 'present' ? 1 : 0,
          notes: notesMap[stuId]?.trim() || null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (entries.length === 0) return;

    const presentCount = entries.filter((e) => e.status === 'present').length;
    logBulkAttendance(entries);
    setMarks({});
    setNotesMap({});
    setToast(
      `Saved ${entries.length} attendance entries for ${formatDate(sessionDate)}. ${presentCount} class${presentCount === 1 ? '' : 'es'} deducted from student balances.`,
    );
    setTimeout(() => setToast(null), 4500);
  };

  const visibleLogs = useMemo(() => {
    const base = isAdmin
      ? attendance
      : isCoach
        ? attendance.filter((a) => a.coach_id === coachId)
        : attendance.filter((a) => a.student_id === studentId);
    return base
      .filter((l) => statusFilter === 'all' || l.status === statusFilter)
      .sort((a, b) => b.session_date.localeCompare(a.session_date));
  }, [attendance, isAdmin, isCoach, coachId, studentId, statusFilter]);

  const payrollSummary = useMemo(() => {
    const targetCoaches = isAdmin ? coaches : coaches.filter((c) => c.id === coachId);
    return targetCoaches.map((c) => {
      const logs = attendance.filter(
        (a) => a.coach_id === c.id && a.session_date.startsWith(payrollMonth),
      );
      const present = logs.filter((l) => l.status === 'present').length;
      const absent = logs.filter(
        (l) => l.status === 'absent_unexcused' || l.status === 'absent_excused',
      ).length;
      const rescheduled = logs.filter((l) => l.status === 'rescheduled').length;
      const holiday = logs.filter((l) => l.status === 'holiday').length;
      const rate = c.hourly_or_monthly_rate;
      const estPayout =
        rate === null || rate === undefined || Number.isNaN(rate)
          ? 0
          : c.rate_type === 'monthly'
            ? c.active
              ? rate
              : 0
            : present * rate;
      return { coach: c, present, absent, rescheduled, holiday, estPayout };
    });
  }, [coaches, attendance, payrollMonth, isAdmin, coachId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">
            {isStudent ? 'My Attendance History' : 'Attendance & Class Inventory'}
          </h2>
          <p className="text-sm text-slate-500">
            {isStudent
              ? 'View every session attended and classes deducted from your plan.'
              : 'Marking Present automatically deducts 1 class (allows negative balance for renewal alerts).'}
          </p>
        </div>

        {canLog && (
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveTab('sheet')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'sheet' ? 'bg-navy-900 text-gold-300' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <CalendarCheck2 className="h-3.5 w-3.5" />
              Daily Sheet
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('logs')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'logs' ? 'bg-navy-900 text-gold-300' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Logs ({visibleLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('payroll')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'payroll' ? 'bg-navy-900 text-gold-300' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Wallet className="h-3.5 w-3.5" />
              Coach Payroll
            </button>
          </div>
        )}
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toast}
        </div>
      )}

      {/* TAB 1: QUICK DAILY ATTENDANCE SHEET */}
      {canLog && activeTab === 'sheet' && (
        <div className="space-y-4">
          <div className="card p-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="grid flex-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="label-text">Session Date</label>
                  <input
                    type="date"
                    value={sessionDate}
                    onChange={(e) => {
                      setSessionDate(e.target.value);
                      setMarks({});
                    }}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text">Batch Filter</label>
                  <select
                    value={selectedBatchId}
                    onChange={(e) => setSelectedBatchId(e.target.value)}
                    className="input-field"
                  >
                    <option value="all">All Batches ({sheetStudents.length} active)</option>
                    {availableBatches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                {isAdmin && (
                  <div>
                    <label className="label-text">Coach Filter</label>
                    <select
                      value={selectedCoachId}
                      onChange={(e) => setSelectedCoachId(e.target.value)}
                      className="input-field"
                    >
                      <option value="all">All Coaches</option>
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
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAllStatus('present')}
                  className="btn-secondary text-xs py-2"
                >
                  Mark All Present
                </button>
                <button
                  type="button"
                  onClick={() => setAllStatus('holiday')}
                  className="btn-secondary text-xs py-2"
                >
                  <Sun className="h-3.5 w-3.5 text-indigo-600" />
                  Holiday
                </button>
                <button
                  type="button"
                  disabled={pendingEntriesCount === 0}
                  onClick={handleSaveSheet}
                  className="btn-gold py-2"
                >
                  <Save className="h-4 w-4" />
                  Save Sheet ({pendingEntriesCount})
                </button>
              </div>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Student</th>
                    <th className="px-4 py-3.5">Program</th>
                    <th className="px-4 py-3.5 text-center">Balance Preview</th>
                    <th className="px-4 py-3.5">Mark Attendance</th>
                    <th className="px-5 py-3.5">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sheetStudents.slice(0, 60).map((stu) => {
                    const selected = marks[stu.id];
                    const existing = existingForDate.get(stu.id);
                    const prevDeducted = existing?.deducted ?? 0;
                    const newDeducted = selected ? (selected === 'present' ? 1 : 0) : prevDeducted;
                    const projectedBalance = stu.balance_classes - (newDeducted - prevDeducted);
                    const willBeUrgent = projectedBalance <= 0;
                    const willBeLow = projectedBalance > 0 && projectedBalance <= 2;

                    return (
                      <tr
                        key={stu.id}
                        className={
                          selected === 'present'
                            ? 'bg-emerald-50/30'
                            : stu.balance_classes <= 0
                              ? 'bg-rose-50/30'
                              : ''
                        }
                      >
                        <td className="px-5 py-3">
                          <div className="font-semibold text-navy-900">{stu.full_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {stu.student_code}
                            {existing && (
                              <span className="ml-2 font-medium text-emerald-700">
                                · Logged: {ATTENDANCE_STATUS_LABELS[existing.status]}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {CLASS_TYPE_LABELS[stu.class_type]}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          {selected ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                willBeUrgent
                                  ? 'bg-rose-100 text-rose-800'
                                  : willBeLow
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {stu.balance_classes} → {projectedBalance}
                            </span>
                          ) : (
                            <StatusBadge
                              label={`${stu.balance_classes} cls`}
                              tone={
                                stu.balance_classes <= 0
                                  ? 'red'
                                  : stu.balance_classes <= 2
                                    ? 'amber'
                                    : 'slate'
                              }
                              dot={stu.balance_classes <= 2}
                            />
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            {SHEET_BUTTONS.map((btn) => {
                              const isActive = selected === btn.value;
                              return (
                                <button
                                  key={btn.value}
                                  type="button"
                                  onClick={() =>
                                    setMarks((prev) => ({
                                      ...prev,
                                      [stu.id]: btn.value,
                                    }))
                                  }
                                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset transition-colors ${
                                    isActive
                                      ? btn.activeClass
                                      : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
                                  }`}
                                >
                                  {btn.label}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          <input
                            type="text"
                            value={notesMap[stu.id] ?? ''}
                            onChange={(e) =>
                              setNotesMap((prev) => ({ ...prev, [stu.id]: e.target.value }))
                            }
                            placeholder="Optional note…"
                            className="input-field py-1 text-xs min-w-[140px]"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {sheetStudents.length > 60 && (
              <div className="border-t border-slate-100 bg-slate-50 px-5 py-2.5 text-xs text-slate-500">
                Showing first 60 active students for fast daily entry. Use the Batch or Coach filter
                above to narrow down to a specific cohort.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SESSION HISTORY LOGS */}
      {(isStudent || activeTab === 'logs') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              ['all', 'present', 'absent_unexcused', 'absent_excused', 'rescheduled', 'holiday'] as const
            ).map((st) => (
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
            ))}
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
                  {visibleLogs.slice(0, 80).map((log) => {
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
                                : log.status === 'holiday'
                                  ? 'indigo'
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
        </div>
      )}

      {/* TAB 3: COACH SESSION LOGS FOR MONTHLY PAYROLL */}
      {canLog && activeTab === 'payroll' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Aggregated from attendance logs for monthly coach payout &amp; retainer verification.
            </p>
            <input
              type="month"
              value={payrollMonth}
              onChange={(e) => setPayrollMonth(e.target.value)}
              className="input-field w-auto text-xs"
            />
          </div>

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Coach</th>
                    <th className="px-4 py-3.5">Rate Model</th>
                    <th className="px-4 py-3.5 text-center">Present</th>
                    <th className="px-4 py-3.5 text-center">Absent</th>
                    <th className="px-4 py-3.5 text-center">Rescheduled</th>
                    <th className="px-4 py-3.5 text-center">Holiday</th>
                    <th className="px-5 py-3.5 text-right">Est. Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payrollSummary.map((row) => (
                    <tr key={row.coach.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-navy-900">
                          {row.coach.title ? `${row.coach.title} ` : ''}
                          {row.coach.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.coach.active ? 'Active' : 'Inactive'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        {row.coach.hourly_or_monthly_rate === null
                          ? 'Varies by class'
                          : `${formatCurrency(row.coach.hourly_or_monthly_rate, row.coach.currency)}${row.coach.rate_type === 'hourly' ? '/session' : '/month'}`}
                      </td>
                      <td className="px-4 py-3.5 text-center font-semibold text-emerald-700">
                        {row.present}
                      </td>
                      <td className="px-4 py-3.5 text-center text-slate-600">{row.absent}</td>
                      <td className="px-4 py-3.5 text-center text-slate-600">{row.rescheduled}</td>
                      <td className="px-4 py-3.5 text-center text-slate-600">{row.holiday}</td>
                      <td className="px-5 py-3.5 text-right font-bold whitespace-nowrap">
                        {row.coach.hourly_or_monthly_rate === null ? (
                          <span className="text-xs font-medium text-slate-500">Varies by class</span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 text-gold-700">
                            <IndianRupee className="h-3.5 w-3.5" />
                            {row.estPayout.toLocaleString('en-IN')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
