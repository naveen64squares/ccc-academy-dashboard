import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarCheck2,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  IndianRupee,
  Lock,
  Pencil,
  Save,
  Search,
  Sun,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { ImportAttendanceCsvModal } from '../components/ImportAttendanceCsvModal';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import { computeCoachMonthEarnings, getEffectiveClassFee } from '../lib/coachEarnings';
import {
  ATTENDANCE_STATUS_LABELS,
  CLASS_TYPE_LABELS,
  formatClassCount,
  formatCurrency,
  formatDate,
  formatTime12Hour,
} from '../lib/format';
import { downloadCoachPayrollPdf } from '../lib/pdfReports';
import { supabase } from '../lib/supabase';
import type { AttendanceLog, AttendanceStatus, Coach, CoachPayout } from '../types/database';

const DEMO_PAYOUTS_KEY = 'ccc_demo_coach_payouts_v1';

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

function normalizeSheetStatus(status: AttendanceStatus): SheetStatus {
  if (status === 'absent_excused') return 'absent_unexcused';
  return status;
}

export function AttendancePage() {
  const { user } = useAuth();
  const {
    attendance,
    students,
    coaches,
    batches,
    logBulkAttendance,
    updateAttendanceLog,
    updateAttendanceCoachFee,
    deleteAttendanceLog,
    isLiveMode,
  } = useAcademyData();

  const isAdmin = user?.role === 'master_admin';
  const isCoach = user?.role === 'coach';
  const isStudent = user?.role === 'student';
  const coachId = user?.linked_coach_id ?? null;
  const studentId = user?.linked_student_id ?? null;

  const canLog = isAdmin || isCoach;
  const todayStr = new Date().toISOString().slice(0, 10);

  const [activeTab, setActiveTab] = useState<'sheet' | 'logs' | 'payroll'>(
    canLog ? 'sheet' : 'logs',
  );

  // Daily sheet state
  const [sessionDate, setSessionDate] = useState(todayStr);
  const [sessionTime, setSessionTime] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState<string>('all');
  const [selectedCoachId, setSelectedCoachId] = useState<string>(isCoach && coachId ? coachId : 'all');
  const [marks, setMarks] = useState<Record<string, SheetStatus>>({});
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState('all');
  const [logsMonth, setLogsMonth] = useState(todayStr.slice(0, 7));
  const [logsCoachFilter, setLogsCoachFilter] = useState('all');
  const [logsStudentFilter, setLogsStudentFilter] = useState('all');
  const [logsStudentSearch, setLogsStudentSearch] = useState('');
  const [logsSort, setLogsSort] = useState<'default' | 'fee_asc' | 'fee_desc'>('default');
  const [showImportCsv, setShowImportCsv] = useState(false);
  const [sessionDuration, setSessionDuration] = useState<number>(60);
  const [inlineFeeDrafts, setInlineFeeDrafts] = useState<Record<string, string>>({});
  const [savingFeeId, setSavingFeeId] = useState<string | null>(null);
  const [savedFeeId, setSavedFeeId] = useState<string | null>(null);
  const [payrollMonth, setPayrollMonth] = useState(todayStr.slice(0, 7));
  const [coachPayouts, setCoachPayouts] = useState<CoachPayout[]>([]);
  const [payoutsError, setPayoutsError] = useState<string | null>(null);
  const [editingPayoutRow, setEditingPayoutRow] = useState<{
    coach: Coach;
    estPayout: number;
  } | null>(null);
  const [payoutAmountDraft, setPayoutAmountDraft] = useState('0');
  const [payoutDateDraft, setPayoutDateDraft] = useState(todayStr);
  const [payoutModeDraft, setPayoutModeDraft] = useState('UPI');
  const [payoutRefDraft, setPayoutRefDraft] = useState('');
  const [payoutNotesDraft, setPayoutNotesDraft] = useState('');
  const [savingPayout, setSavingPayout] = useState(false);
  const [payoutModalError, setPayoutModalError] = useState<string | null>(null);
  const [savingSheet, setSavingSheet] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  // Admin Edit Class Log modal state
  const [editingLog, setEditingLog] = useState<AttendanceLog | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editBatchId, setEditBatchId] = useState<string>('');
  const [editCoachId, setEditCoachId] = useState<string>('');
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('present');
  const [editDeducted, setEditDeducted] = useState<string>('1');
  const [editCoachFee, setEditCoachFee] = useState<string>('0');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Admin Delete Class Log confirmation state
  const [deletingLog, setDeletingLog] = useState<AttendanceLog | null>(null);
  const [deletingInFlight, setDeletingInFlight] = useState(false);
  const [deleteLogError, setDeleteLogError] = useState<string | null>(null);

  // Enforce today-only date when switching to Coach role
  useEffect(() => {
    if (!isAdmin && sessionDate !== todayStr) {
      setSessionDate(todayStr);
    }
  }, [isAdmin, sessionDate, todayStr]);

  // Existing saved attendance records for the currently selected date
  const existingForDate = useMemo(() => {
    const map = new Map<string, AttendanceLog>();
    for (const log of attendance) {
      if (log.session_date === sessionDate) {
        map.set(log.student_id, log);
      }
    }
    return map;
  }, [attendance, sessionDate]);

  // Pre-load saved statuses and notes when changing date (or when Master Admin views a past date)
  useEffect(() => {
    const loadedMarks: Record<string, SheetStatus> = {};
    const loadedNotes: Record<string, string> = {};
    let firstTime = '';
    existingForDate.forEach((log, stuId) => {
      loadedMarks[stuId] = normalizeSheetStatus(log.status);
      if (log.notes) loadedNotes[stuId] = log.notes;
      if (!firstTime && log.session_time) firstTime = log.session_time.slice(0, 5);
    });
    setMarks(loadedMarks);
    setNotesMap(loadedNotes);
    setSessionTime(firstTime);
    // Only re-seed form state when date changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionDate]);

  const availableBatches = useMemo(
    () => (isAdmin ? batches : coachId ? batches.filter((b) => b.coach_id === coachId) : []),
    [batches, isAdmin, coachId],
  );

  const coachBatchIds = useMemo(
    () =>
      isCoach && coachId
        ? new Set(batches.filter((b) => b.coach_id === coachId).map((b) => b.id))
        : new Set<string>(),
    [batches, isCoach, coachId],
  );

  const coachStudentIds = useMemo(
    () =>
      isCoach && coachId
        ? new Set(
            students
              .filter(
                (s) =>
                  s.assigned_coach_id === coachId ||
                  (s.primary_batch_id && coachBatchIds.has(s.primary_batch_id)),
              )
              .map((s) => s.id),
          )
        : new Set<string>(),
    [students, isCoach, coachId, coachBatchIds],
  );

  const sheetStudents = useMemo(() => {
    const base = isAdmin
      ? students.filter((s) => s.status === 'active' || s.status === 'trial')
      : coachId
        ? students.filter(
            (s) =>
              (s.assigned_coach_id === coachId ||
                (s.primary_batch_id && coachBatchIds.has(s.primary_batch_id))) &&
              (s.status === 'active' || s.status === 'trial'),
          )
        : [];
    return base.filter((s) => {
      const matchBatch = selectedBatchId === 'all' || s.primary_batch_id === selectedBatchId;
      const matchCoach = !isAdmin || selectedCoachId === 'all' || s.assigned_coach_id === selectedCoachId;
      return matchBatch && matchCoach;
    });
  }, [students, isAdmin, coachId, coachBatchIds, selectedBatchId, selectedCoachId]);

  const setAllStatus = (status: SheetStatus) => {
    const next: Record<string, SheetStatus> = { ...marks };
    for (const stu of sheetStudents.slice(0, 60)) {
      next[stu.id] = status;
    }
    setMarks(next);
  };

  // Compute how many rows actually have new or modified entries
  const changedEntries = useMemo(() => {
    const cleanTime = sessionTime.trim() || null;
    return Object.entries(marks)
      .map(([stuId, status]) => {
        const stu = students.find((s) => s.id === stuId);
        if (!stu) return null;
        const noteText = notesMap[stuId]?.trim() || null;
        const existing = existingForDate.get(stuId);
        const existingTime = existing?.session_time ? existing.session_time.slice(0, 5) : null;
        if (
          existing &&
          normalizeSheetStatus(existing.status) === status &&
          (existing.notes?.trim() || null) === noteText &&
          existingTime === cleanTime
        ) {
          return null;
        }
        const defaultDeduction = Math.round((sessionDuration / 60) * 100) / 100;
        const preservedDeduction =
          existing && existing.status === 'present' && Number(existing.classes_deducted) > 0
            ? Number(existing.classes_deducted)
            : defaultDeduction;
        const taggedNote =
          status === 'present' &&
          !existing &&
          sessionDuration !== 60 &&
          !(noteText && /\b\d+\s*(?:min|mins|minute|minutes)\b/i.test(noteText))
            ? noteText
              ? `${sessionDuration} mins · ${noteText}`
              : `${sessionDuration} mins`
            : noteText;
        return {
          student_id: stu.id,
          coach_id: isCoach ? coachId : stu.assigned_coach_id ?? coaches[0]?.id ?? null,
          batch_id: stu.primary_batch_id ?? null,
          session_date: sessionDate,
          session_time: cleanTime,
          status,
          classes_deducted: status === 'present' ? preservedDeduction : 0,
          notes: taggedNote,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [marks, notesMap, sessionTime, sessionDuration, students, existingForDate, isCoach, coachId, coaches, sessionDate]);

  const handleSaveSheet = async () => {
    if (changedEntries.length === 0) return;
    if (!isAdmin && sessionDate < todayStr) {
      setErrorToast('Past attendance can only be updated by Master Admin.');
      return;
    }

    setSavingSheet(true);
    setErrorToast(null);
    const { error } = await logBulkAttendance(changedEntries);
    setSavingSheet(false);

    if (error) {
      setErrorToast(`Failed to save attendance: ${error}`);
      return;
    }

    setToast(
      `Saved ${changedEntries.length} attendance change${changedEntries.length === 1 ? '' : 's'} for ${formatDate(sessionDate)}. Balances adjusted accurately without double-deduction.`,
    );
    setTimeout(() => setToast(null), 4500);
  };

  const openEditModal = (log: AttendanceLog) => {
    if (!isAdmin) return;
    setEditingLog(log);
    setEditDate(log.session_date);
    setEditTime(log.session_time ? log.session_time.slice(0, 5) : '');
    setEditBatchId(log.batch_id ?? '');
    setEditCoachId(log.coach_id ?? '');
    setEditStatus(log.status);
    setEditDeducted(String(log.classes_deducted));
    setEditCoachFee(String(Number(log.coach_fee ?? 0)));
    setEditNotes(log.notes ?? '');
    setEditError(null);
  };

  const handleSaveEditModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog || !isAdmin) return;
    setSavingEdit(true);
    setEditError(null);
    const parsedDeducted = Math.max(0, Number(editDeducted) || 0);
    const parsedCoachFee = Math.max(0, Number(editCoachFee) || 0);
    const { error } = await updateAttendanceLog(editingLog.id, {
      session_date: editDate,
      session_time: editTime.trim() || null,
      batch_id: editBatchId || null,
      coach_id: editCoachId || null,
      status: editStatus,
      classes_deducted: parsedDeducted,
      coach_fee: parsedCoachFee,
      notes: editNotes,
    });
    setSavingEdit(false);

    if (error) {
      setEditError(error);
      return;
    }

    const stu = students.find((s) => s.id === editingLog.student_id);
    setEditingLog(null);
    setToast(
      `Updated class log for ${stu?.full_name ?? 'student'} on ${formatDate(editDate)}.`,
    );
    setTimeout(() => setToast(null), 4000);
  };

  const handleConfirmDeleteLog = async () => {
    if (!deletingLog || !isAdmin) return;
    setDeletingInFlight(true);
    setDeleteLogError(null);
    const { error } = await deleteAttendanceLog(deletingLog.id);
    setDeletingInFlight(false);

    if (error) {
      setDeleteLogError(error);
      return;
    }

    const stu = students.find((s) => s.id === deletingLog.student_id);
    const restored = Number(deletingLog.classes_deducted ?? 0);
    setDeletingLog(null);
    setToast(
      restored > 0
        ? `Deleted log for ${stu?.full_name ?? 'student'} and restored +${formatClassCount(restored)} class to balance.`
        : `Deleted log for ${stu?.full_name ?? 'student'}.`,
    );
    setTimeout(() => setToast(null), 4500);
  };

  const isPastDate = sessionDate < todayStr;

  const handleSaveInlineFee = async (log: AttendanceLog) => {
    if (!isAdmin) return;
    const raw = inlineFeeDrafts[log.id];
    if (raw === undefined) return;
    const parsed = raw.trim() === '' ? 0 : Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    if (parsed === Number(log.coach_fee ?? 0)) {
      setInlineFeeDrafts((prev) => {
        const next = { ...prev };
        delete next[log.id];
        return next;
      });
      return;
    }

    setSavingFeeId(log.id);
    setErrorToast(null);
    const { error } = await updateAttendanceCoachFee(log.id, parsed);
    setSavingFeeId(null);

    if (error) {
      setErrorToast(`Failed to save coach fee: ${error}`);
      return;
    }

    setInlineFeeDrafts((prev) => {
      const next = { ...prev };
      delete next[log.id];
      return next;
    });
    setSavedFeeId(log.id);
    setToast(`Coach fee updated to ${formatCurrency(parsed, 'INR')}.`);
    setTimeout(() => setSavedFeeId((cur) => (cur === log.id ? null : cur)), 2500);
    setTimeout(() => setToast(null), 3000);
  };

  const monthLabel = useMemo(() => {
    const [y, m] = logsMonth.split('-').map(Number);
    if (!y || !m) return logsMonth;
    return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(
      new Date(y, m - 1, 1),
    );
  }, [logsMonth]);

  const scopedAttendance = useMemo(() => {
    if (isAdmin) return attendance;
    if (isCoach) {
      if (!coachId) return [];
      return attendance.filter(
        (a) => a.coach_id === coachId || coachStudentIds.has(a.student_id),
      );
    }
    return studentId ? attendance.filter((a) => a.student_id === studentId) : [];
  }, [attendance, isAdmin, isCoach, coachId, coachStudentIds, studentId]);

  const uniqueLogStudents = useMemo(() => {
    const ids = new Set(scopedAttendance.map((l) => l.student_id));
    return Array.from(ids)
      .map((id) => students.find((s) => s.id === id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, undefined, { sensitivity: 'base' }));
  }, [scopedAttendance, students]);

  const filteredDropdownStudents = useMemo(() => {
    const q = logsStudentSearch.trim().toLowerCase();
    if (!q) return uniqueLogStudents;
    return uniqueLogStudents.filter((s) => s.full_name.toLowerCase().includes(q));
  }, [uniqueLogStudents, logsStudentSearch]);

  const visibleLogs = useMemo(() => {
    const q = logsStudentSearch.trim().toLowerCase();
    return scopedAttendance
      .filter((l) => {
        const matchStatus = statusFilter === 'all' || l.status === statusFilter;
        const matchMonth = isStudent || !logsMonth || l.session_date.startsWith(logsMonth);
        const matchCoach = !isAdmin || logsCoachFilter === 'all' || l.coach_id === logsCoachFilter;
        const matchStudentId =
          isStudent || logsStudentFilter === 'all' || l.student_id === logsStudentFilter;
        const matchStudentSearch =
          isStudent ||
          !q ||
          (students
            .find((s) => s.id === l.student_id)
            ?.full_name.toLowerCase()
            .includes(q) ??
            false);
        return matchStatus && matchMonth && matchCoach && matchStudentId && matchStudentSearch;
      })
      .sort((a, b) => {
        if (isAdmin && logsSort === 'fee_asc') {
          const diff = Number(a.coach_fee ?? 0) - Number(b.coach_fee ?? 0);
          if (diff !== 0) return diff;
        } else if (isAdmin && logsSort === 'fee_desc') {
          const diff = Number(b.coach_fee ?? 0) - Number(a.coach_fee ?? 0);
          if (diff !== 0) return diff;
        }
        return b.session_date.localeCompare(a.session_date);
      });
  }, [
    scopedAttendance,
    students,
    isAdmin,
    isStudent,
    statusFilter,
    logsMonth,
    logsCoachFilter,
    logsStudentFilter,
    logsStudentSearch,
    logsSort,
  ]);

  const handleToggleCoachFeeSort = () => {
    setLogsSort((prev) =>
      prev === 'default' ? 'fee_asc' : prev === 'fee_asc' ? 'fee_desc' : 'default',
    );
  };

  const myCoachRecord = useMemo(
    () => (isCoach && coachId ? coaches.find((c) => c.id === coachId) ?? null : null),
    [coaches, isCoach, coachId],
  );

  const coachVisibleLogsFeeTotal = useMemo(() => {
    if (!isCoach) return 0;
    return visibleLogs.reduce((sum, l) => sum + getEffectiveClassFee(l, myCoachRecord), 0);
  }, [isCoach, visibleLogs, myCoachRecord]);

  const monthlyCoachFeeTotal = useMemo(
    () => visibleLogs.reduce((sum, l) => sum + (Number(l.coach_fee) || 0), 0),
    [visibleLogs],
  );
  const pricedClassesCount = useMemo(
    () => visibleLogs.filter((l) => Number(l.coach_fee) > 0).length,
    [visibleLogs],
  );

  // Load monthly coach payouts (Supabase Live or Demo Mode localStorage)
  useEffect(() => {
    if (!canLog) return;
    let active = true;

    const loadPayouts = async () => {
      if (!isLiveMode || !supabase) {
        try {
          const raw = window.localStorage.getItem(DEMO_PAYOUTS_KEY);
          const all = raw ? (JSON.parse(raw) as CoachPayout[]) : [];
          if (active) {
            setCoachPayouts(all.filter((p) => p.month === payrollMonth));
            setPayoutsError(null);
          }
        } catch {
          if (active) setCoachPayouts([]);
        }
        return;
      }

      const { data, error } = await supabase
        .from('coach_payouts')
        .select('*')
        .eq('month', payrollMonth);

      if (!active) return;
      if (error) {
        setPayoutsError(error.message);
        setCoachPayouts([]);
        return;
      }
      setPayoutsError(null);
      setCoachPayouts(
        ((data ?? []) as CoachPayout[]).map((p) => ({
          ...p,
          amount_paid: Number(p.amount_paid ?? 0),
        })),
      );
    };

    void loadPayouts();
    return () => {
      active = false;
    };
  }, [canLog, isLiveMode, payrollMonth, user?.id]);

  const payoutByCoachId = useMemo(() => {
    const map = new Map<string, CoachPayout>();
    for (const p of coachPayouts) {
      map.set(p.coach_id, p);
    }
    return map;
  }, [coachPayouts]);

  const payrollSummary = useMemo(() => {
    const targetCoaches = isAdmin
      ? coaches
      : coachId
        ? coaches.filter((c) => c.id === coachId)
        : [];
    return targetCoaches.map((c) => {
      const logs = attendance.filter(
        (a) => a.coach_id === c.id && a.session_date.startsWith(payrollMonth),
      );
      const calc = computeCoachMonthEarnings(logs, c);
      const rate = c.hourly_or_monthly_rate;
      const hasFixedRate = rate !== null && rate !== undefined && !Number.isNaN(rate) && rate > 0;
      const payoutSource =
        calc.sourceKind === 'per_class'
          ? `${calc.pricedPresentSessions} priced session${calc.pricedPresentSessions === 1 ? '' : 's'}`
          : calc.sourceKind === 'retainer'
            ? 'Monthly retainer'
            : hasFixedRate
              ? `${calc.present} × ${formatCurrency(rate, c.currency)}`
              : 'No class fees logged yet';
      const payoutRecord = payoutByCoachId.get(c.id) ?? null;
      const paidOut = Math.max(0, Number(payoutRecord?.amount_paid ?? 0));
      const pendingPayout = Math.max(0, Math.round((calc.totalEarned - paidOut) * 100) / 100);
      return {
        coach: c,
        present: calc.present,
        absent: calc.absent,
        rescheduled: calc.rescheduled,
        holiday: calc.holiday,
        loggedCoachFees: calc.presentFeesSum,
        pricedSessions: calc.pricedPresentSessions,
        estPayout: calc.totalEarned,
        payoutSource,
        payoutRecord,
        paidOut,
        pendingPayout,
      };
    });
  }, [coaches, attendance, payrollMonth, isAdmin, coachId, payoutByCoachId]);

  const payrollTotals = useMemo(() => {
    return payrollSummary.reduce(
      (acc, r) => ({
        present: acc.present + r.present,
        absent: acc.absent + r.absent,
        rescheduled: acc.rescheduled + r.rescheduled,
        holiday: acc.holiday + r.holiday,
        earned: Math.round((acc.earned + r.estPayout) * 100) / 100,
        paid: Math.round((acc.paid + r.paidOut) * 100) / 100,
        pending: Math.round((acc.pending + r.pendingPayout) * 100) / 100,
      }),
      { present: 0, absent: 0, rescheduled: 0, holiday: 0, earned: 0, paid: 0, pending: 0 },
    );
  }, [payrollSummary]);

  const openPayoutModal = (row: (typeof payrollSummary)[number]) => {
    if (!isAdmin) return;
    const existing = row.payoutRecord;
    const existingModeRaw = existing?.payment_mode ?? 'UPI';
    const [modePart, ...refParts] = existingModeRaw.split(' · ');
    const knownModes = ['UPI', 'Bank Transfer', 'Cash', 'Other'];
    setEditingPayoutRow({ coach: row.coach, estPayout: row.estPayout });
    setPayoutAmountDraft(String(existing ? Number(existing.amount_paid ?? 0) : 0));
    setPayoutDateDraft(existing?.paid_date || todayStr);
    setPayoutModeDraft(knownModes.includes(modePart) ? modePart : 'Other');
    setPayoutRefDraft(
      knownModes.includes(modePart) ? refParts.join(' · ') : existingModeRaw,
    );
    setPayoutNotesDraft(existing?.notes ?? '');
    setPayoutModalError(null);
  };

  const handleSaveCoachPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPayoutRow || !isAdmin) return;
    const amountPaid = Math.round(Math.max(0, Number(payoutAmountDraft) || 0) * 100) / 100;
    const combinedMode = payoutRefDraft.trim()
      ? `${payoutModeDraft} · ${payoutRefDraft.trim()}`
      : payoutModeDraft;
    const paidDate = payoutDateDraft.trim() || null;
    const notes = payoutNotesDraft.trim() || null;
    const now = new Date().toISOString();

    setSavingPayout(true);
    setPayoutModalError(null);

    if (!isLiveMode || !supabase) {
      try {
        const raw = window.localStorage.getItem(DEMO_PAYOUTS_KEY);
        const all = raw ? (JSON.parse(raw) as CoachPayout[]) : [];
        const record: CoachPayout = {
          id: `payout-demo-${editingPayoutRow.coach.id}-${payrollMonth}`,
          coach_id: editingPayoutRow.coach.id,
          month: payrollMonth,
          amount_paid: amountPaid,
          paid_date: paidDate,
          payment_mode: combinedMode,
          notes,
          updated_by: user?.id ?? null,
          updated_at: now,
        };
        const nextAll = [
          ...all.filter(
            (p) => !(p.coach_id === editingPayoutRow.coach.id && p.month === payrollMonth),
          ),
          record,
        ];
        window.localStorage.setItem(DEMO_PAYOUTS_KEY, JSON.stringify(nextAll));
        setCoachPayouts(nextAll.filter((p) => p.month === payrollMonth));
        setEditingPayoutRow(null);
        setToast(`Saved payout of ${formatCurrency(amountPaid, editingPayoutRow.coach.currency)} for ${editingPayoutRow.coach.name}.`);
        setTimeout(() => setToast(null), 4000);
      } catch (err) {
        setPayoutModalError(err instanceof Error ? err.message : 'Failed to save payout locally.');
      } finally {
        setSavingPayout(false);
      }
      return;
    }

    const { data, error } = await supabase
      .from('coach_payouts')
      .upsert(
        {
          coach_id: editingPayoutRow.coach.id,
          month: payrollMonth,
          amount_paid: amountPaid,
          paid_date: paidDate,
          payment_mode: combinedMode,
          notes,
          updated_by: user?.id ?? null,
          updated_at: now,
        },
        { onConflict: 'coach_id,month' },
      )
      .select('*')
      .single();

    setSavingPayout(false);
    if (error) {
      setPayoutModalError(error.message);
      return;
    }

    const saved = {
      ...(data as CoachPayout),
      amount_paid: Number((data as CoachPayout).amount_paid ?? 0),
    };
    setCoachPayouts((prev) => {
      const idx = prev.findIndex((p) => p.coach_id === saved.coach_id && p.month === saved.month);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = saved;
        return copy;
      }
      return [...prev, saved];
    });
    setPayoutsError(null);
    setEditingPayoutRow(null);
    setToast(
      `Updated payout for ${editingPayoutRow.coach.name} (${payrollMonthLabel}): ${formatCurrency(amountPaid, editingPayoutRow.coach.currency)}.`,
    );
    setTimeout(() => setToast(null), 4000);
  };

  const handleExportPayrollPdf = () => {
    const fileName = downloadCoachPayrollPdf({
      monthLabel: payrollMonthLabel,
      rows: payrollSummary.map((row) => {
        const rateText =
          row.coach.hourly_or_monthly_rate === null
            ? 'Varies by class'
            : `${row.coach.hourly_or_monthly_rate}${row.coach.rate_type === 'hourly' ? '/sess' : '/mo'}`;
        const noteParts: string[] = [];
        if (row.payoutRecord?.paid_date) noteParts.push(formatDate(row.payoutRecord.paid_date));
        if (row.payoutRecord?.payment_mode) noteParts.push(row.payoutRecord.payment_mode);
        if (row.payoutRecord?.notes) noteParts.push(row.payoutRecord.notes);
        return {
          coachName: `${row.coach.title ? row.coach.title + ' ' : ''}${row.coach.name}`,
          status: row.coach.active ? 'Active' : 'Inactive',
          rateModel: `${rateText} (${row.payoutSource})`,
          present: row.present,
          absent: row.absent,
          rescheduled: row.rescheduled,
          holiday: row.holiday,
          earned: row.estPayout,
          paid: row.paidOut,
          pending: row.pendingPayout,
          paidDateAndNotes: noteParts.join(' · ') || '—',
        };
      }),
    });
    setToast(`Exported ${fileName}`);
    setTimeout(() => setToast(null), 4000);
  };

  const payrollMonthLabel = useMemo(() => {
    const [y, m] = payrollMonth.split('-').map(Number);
    if (!y || !m) return payrollMonth;
    return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(
      new Date(y, m - 1, 1),
    );
  }, [payrollMonth]);

  // Modal balance delta preview
  const editStudent = editingLog ? students.find((s) => s.id === editingLog.student_id) : null;
  const editOldDed = Number(editingLog?.classes_deducted ?? 0);
  const editNewDed = Math.max(0, Number(editDeducted) || 0);
  const editBalanceDelta = Math.round((editOldDed - editNewDed) * 100) / 100; // positive means class restored, negative means deducted
  const editProjectedBalance = editStudent
    ? Math.round((Number(editStudent.balance_classes) + editBalanceDelta) * 100) / 100
    : 0;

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
              : isAdmin
                ? 'Master Admins can mark or update attendance for any past date with automatic balance recalculation.'
                : 'Marking Present deducts proportionally by duration (30m = 0.5, 60m = 1, 90m = 1.5). Past attendance can only be updated by Master Admin.'}
          </p>
        </div>

        {canLog && (
          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowImportCsv(true)}
                className="btn-secondary text-xs py-2"
              >
                <Upload className="h-4 w-4 text-gold-600" />
                Import CSV
              </button>
            )}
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
              {isCoach ? 'My Earnings' : 'Coach Payroll'}
            </button>
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toast}
        </div>
      )}

      {errorToast && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          {errorToast}
        </div>
      )}

      {/* TAB 1: QUICK DAILY ATTENDANCE SHEET */}
      {canLog && activeTab === 'sheet' && (
        <div className="space-y-4">
          <div className="card p-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="label-text flex items-center gap-1.5">
                    Session Date
                    {!isAdmin && <Lock className="h-3 w-3 text-slate-400" />}
                  </label>
                  <input
                    type="date"
                    value={sessionDate}
                    min={isAdmin ? undefined : todayStr}
                    max={isAdmin ? undefined : todayStr}
                    disabled={!isAdmin}
                    onChange={(e) => {
                      if (isAdmin) setSessionDate(e.target.value);
                    }}
                    className="input-field disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="label-text">Session Time (Optional)</label>
                  <input
                    type="time"
                    value={sessionTime}
                    onChange={(e) => setSessionTime(e.target.value)}
                    className="input-field"
                    aria-label="Session time"
                  />
                </div>
                <div>
                  <label className="label-text">Duration</label>
                  <select
                    value={sessionDuration}
                    onChange={(e) => setSessionDuration(Number(e.target.value) || 60)}
                    className="input-field"
                    aria-label="Class duration"
                  >
                    <option value={30}>30 mins (0.5 cls)</option>
                    <option value={45}>45 mins (0.75 cls)</option>
                    <option value={60}>60 mins (1 cls)</option>
                    <option value={90}>90 mins (1.5 cls)</option>
                  </select>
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
                  disabled={changedEntries.length === 0 || savingSheet}
                  onClick={() => void handleSaveSheet()}
                  className="btn-gold py-2"
                >
                  <Save className="h-4 w-4" />
                  {savingSheet ? 'Saving…' : `Save Changes (${changedEntries.length})`}
                </button>
              </div>
            </div>

            {!isAdmin && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-medium text-slate-600">
                <Lock className="h-3 w-3 text-slate-500" />
                Past attendance can only be updated by Master Admin
              </div>
            )}

            {isAdmin && isPastDate && (
              <div className="flex items-center gap-2 rounded-lg border border-gold-200 bg-gold-50 px-3 py-2 text-xs text-gold-900">
                <Pencil className="h-3.5 w-3.5 shrink-0 text-gold-700" />
                <span>
                  Editing past date <strong>{formatDate(sessionDate)}</strong> (
                  {existingForDate.size} existing record{existingForDate.size === 1 ? '' : 's'}{' '}
                  loaded). Updating a status adjusts balances strictly by the difference — no
                  double-deduction.
                </span>
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            {/* Mobile Daily Sheet card list */}
            <div className="divide-y divide-slate-100 md:hidden">
              {sheetStudents.slice(0, 60).map((stu) => {
                const selected = marks[stu.id];
                const existing = existingForDate.get(stu.id);
                const prevDeducted = Number(existing?.classes_deducted ?? 0);
                const defaultDeduction = Math.round((sessionDuration / 60) * 100) / 100;
                const presentDeduction =
                  existing && existing.status === 'present' && prevDeducted > 0
                    ? prevDeducted
                    : defaultDeduction;
                const newDeducted = selected
                  ? selected === 'present'
                    ? presentDeduction
                    : 0
                  : prevDeducted;
                const delta = Math.round((newDeducted - prevDeducted) * 100) / 100;
                const projectedBalance =
                  Math.round((Number(stu.balance_classes) - delta) * 100) / 100;
                const isModified =
                  Boolean(selected) &&
                  (!existing ||
                    normalizeSheetStatus(existing.status) !== selected ||
                    (existing.notes?.trim() || '') !== (notesMap[stu.id]?.trim() || ''));
                const willBeUrgent = projectedBalance <= 0;
                const willBeLow = projectedBalance > 0 && projectedBalance <= 2;

                return (
                  <div
                    key={stu.id}
                    className={`p-4 space-y-2.5 ${
                      isModified
                        ? 'bg-gold-50/35'
                        : selected === 'present'
                          ? 'bg-emerald-50/20'
                          : stu.balance_classes <= 0
                            ? 'bg-rose-50/25'
                            : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-navy-900">
                          {stu.full_name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {CLASS_TYPE_LABELS[stu.class_type]}
                          {existing && (
                            <span className="ml-1.5 font-medium text-emerald-700">
                              · Saved: {ATTENDANCE_STATUS_LABELS[existing.status]}
                            </span>
                          )}
                        </div>
                      </div>
                      {delta !== 0 ? (
                        <span
                          className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            delta < 0
                              ? 'bg-emerald-100 text-emerald-800'
                              : willBeUrgent
                                ? 'bg-rose-100 text-rose-800'
                                : willBeLow
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {formatClassCount(stu.balance_classes)} → {formatClassCount(projectedBalance)}
                        </span>
                      ) : (
                        <StatusBadge
                          label={`${formatClassCount(stu.balance_classes)} cls`}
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
                    </div>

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
                            className={`min-h-[34px] rounded-lg px-3 py-1 text-[11px] font-semibold ring-1 ring-inset transition-colors ${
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

                    <input
                      type="text"
                      value={notesMap[stu.id] ?? ''}
                      onChange={(e) =>
                        setNotesMap((prev) => ({ ...prev, [stu.id]: e.target.value }))
                      }
                      placeholder="Optional note…"
                      className="input-field py-1.5 text-xs"
                    />
                  </div>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto md:block">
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
                    const prevDeducted = Number(existing?.classes_deducted ?? 0);
                    const defaultDeduction = Math.round((sessionDuration / 60) * 100) / 100;
                    const presentDeduction =
                      existing && existing.status === 'present' && prevDeducted > 0
                        ? prevDeducted
                        : defaultDeduction;
                    const newDeducted = selected
                      ? selected === 'present'
                        ? presentDeduction
                        : 0
                      : prevDeducted;
                    const delta = Math.round((newDeducted - prevDeducted) * 100) / 100;
                    const projectedBalance =
                      Math.round((Number(stu.balance_classes) - delta) * 100) / 100;
                    const isModified =
                      Boolean(selected) &&
                      (!existing ||
                        normalizeSheetStatus(existing.status) !== selected ||
                        (existing.notes?.trim() || '') !== (notesMap[stu.id]?.trim() || ''));
                    const willBeUrgent = projectedBalance <= 0;
                    const willBeLow = projectedBalance > 0 && projectedBalance <= 2;

                    return (
                      <tr
                        key={stu.id}
                        className={
                          isModified
                            ? 'bg-gold-50/35'
                            : selected === 'present'
                              ? 'bg-emerald-50/20'
                              : stu.balance_classes <= 0
                                ? 'bg-rose-50/25'
                                : ''
                        }
                      >
                        <td className="px-5 py-3">
                          <div className="font-semibold text-navy-900">{stu.full_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {stu.student_code}
                            {existing && (
                              <span className="ml-2 font-medium text-emerald-700">
                                · Saved: {ATTENDANCE_STATUS_LABELS[existing.status]}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {CLASS_TYPE_LABELS[stu.class_type]}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          {delta !== 0 ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                delta < 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : willBeUrgent
                                    ? 'bg-rose-100 text-rose-800'
                                    : willBeLow
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-100 text-slate-800'
                              }`}
                            >
                              {formatClassCount(stu.balance_classes)} → {formatClassCount(projectedBalance)}{' '}
                              {delta < 0
                                ? `(+${formatClassCount(Math.abs(delta))})`
                                : `(−${formatClassCount(delta)})`}
                            </span>
                          ) : (
                            <StatusBadge
                              label={`${formatClassCount(stu.balance_classes)} cls`}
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
          </div>
        </div>
      )}

      {/* TAB 2: SESSION HISTORY LOGS */}
      {(isStudent || activeTab === 'logs') && (
        <div className="space-y-4">
          {/* Monthly Coach Fee Total Summary Card (Master Admin) */}
          {isAdmin && (
            <div className="card p-4 flex flex-wrap items-center justify-between gap-4 border-l-4 border-l-gold-500">
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Total Coach Fees ({monthLabel})
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                    <span className="text-2xl font-bold text-navy-900">
                      {formatCurrency(monthlyCoachFeeTotal, 'INR')}
                    </span>
                    <span className="rounded-full bg-gold-50 px-2.5 py-0.5 text-[11px] font-semibold text-gold-800 ring-1 ring-inset ring-gold-200">
                      {visibleLogs.length} {visibleLogs.length === 1 ? 'class' : 'classes'} ·{' '}
                      {pricedClassesCount} priced
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="month"
                  value={logsMonth}
                  onChange={(e) => setLogsMonth(e.target.value)}
                  className="input-field w-auto text-xs"
                  aria-label="Filter logs by month"
                />
                <select
                  value={logsCoachFilter}
                  onChange={(e) => setLogsCoachFilter(e.target.value)}
                  className="input-field w-auto text-xs"
                  aria-label="Filter logs by coach"
                >
                  <option value="all">All Coaches</option>
                  {coaches.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title ? `${c.title} ` : ''}
                      {c.name}
                    </option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={logsStudentSearch}
                    onChange={(e) => {
                      setLogsStudentSearch(e.target.value);
                      if (logsStudentFilter !== 'all') setLogsStudentFilter('all');
                    }}
                    placeholder="Search student name…"
                    className="input-field w-44 pl-8 py-1.5 text-xs"
                    aria-label="Search student name"
                  />
                </div>
                <select
                  value={logsStudentFilter}
                  onChange={(e) => setLogsStudentFilter(e.target.value)}
                  className="input-field w-auto max-w-[200px] text-xs"
                  aria-label="Filter logs by student"
                >
                  <option value="all">All Students</option>
                  {filteredDropdownStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
                </select>
                {(logsStudentFilter !== 'all' || logsStudentSearch.trim() !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogsStudentFilter('all');
                      setLogsStudentSearch('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-navy-900"
                  >
                    <X className="h-3.5 w-3.5" />
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}

          {isCoach && (
            <div className="card p-4 flex flex-wrap items-center justify-between gap-3 border-l-4 border-l-gold-500">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  My Earned Class Fees ({monthLabel}) · Read-Only
                </p>
                <div className="mt-1 flex flex-wrap items-baseline gap-2">
                  <span className="text-xl font-bold text-navy-900">
                    {formatCurrency(coachVisibleLogsFeeTotal, myCoachRecord?.currency ?? 'INR')}
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
                    {visibleLogs.filter((l) => l.status === 'present').length} present class
                    {visibleLogs.filter((l) => l.status === 'present').length === 1 ? '' : 'es'}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="month"
                  value={logsMonth}
                  onChange={(e) => {
                    setLogsMonth(e.target.value);
                    if (e.target.value) setPayrollMonth(e.target.value);
                  }}
                  className="input-field w-auto text-xs"
                  aria-label="Filter logs by month"
                />
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={logsStudentSearch}
                    onChange={(e) => {
                      setLogsStudentSearch(e.target.value);
                      if (logsStudentFilter !== 'all') setLogsStudentFilter('all');
                    }}
                    placeholder="Search student name…"
                    className="input-field w-44 pl-8 py-1.5 text-xs"
                    aria-label="Search student name"
                  />
                </div>
                <select
                  value={logsStudentFilter}
                  onChange={(e) => setLogsStudentFilter(e.target.value)}
                  className="input-field w-auto max-w-[200px] text-xs"
                  aria-label="Filter logs by student"
                >
                  <option value="all">All Students</option>
                  {filteredDropdownStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
                </select>
                {(logsStudentFilter !== 'all' || logsStudentSearch.trim() !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogsStudentFilter('all');
                      setLogsStudentSearch('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-navy-900"
                  >
                    <X className="h-3.5 w-3.5" />
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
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

            {isAdmin && (
              <div className="flex items-center gap-2">
                <label htmlFor="logs-sort-select" className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Sort by
                </label>
                <select
                  id="logs-sort-select"
                  value={logsSort}
                  onChange={(e) => setLogsSort(e.target.value as 'default' | 'fee_asc' | 'fee_desc')}
                  className="input-field w-auto py-1.5 text-xs"
                  aria-label="Sort attendance logs"
                >
                  <option value="default">Default (Date: Newest first)</option>
                  <option value="fee_asc">Fee (Low → High / Unpriced first)</option>
                  <option value="fee_desc">Fee (High → Low)</option>
                </select>
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            {/* Mobile card list */}
            <div className="divide-y divide-slate-100 md:hidden">
              {visibleLogs.slice(0, 80).map((log) => {
                const stu = students.find((s) => s.id === log.student_id);
                const batch = batches.find((b) => b.id === log.batch_id);
                const coach = coaches.find((c) => c.id === log.coach_id);
                const isPresent = log.status === 'present';
                const effFee = getEffectiveClassFee(log, myCoachRecord);
                return (
                  <div key={log.id} className="p-4 space-y-2.5 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {!isStudent && (
                          <div className="truncate text-sm font-bold text-navy-900">
                            {stu?.full_name ?? '—'}
                          </div>
                        )}
                        <div className="text-[11px] font-medium text-slate-600">
                          {formatDate(log.session_date)} · {formatTime12Hour(log.session_time)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {batch?.name ?? '1-on-1 Private'}
                          {coach ? ` · ${coach.title ? coach.title + ' ' : ''}${coach.name}` : ''}
                        </div>
                      </div>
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
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600">
                        Deducted:{' '}
                        <strong className="text-navy-900">
                          {formatClassCount(log.classes_deducted)}
                        </strong>
                      </span>

                      {isAdmin && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-slate-500">Fee ₹</span>
                          <input
                            type="number"
                            min="0"
                            step="10"
                            value={
                              inlineFeeDrafts[log.id] !== undefined
                                ? inlineFeeDrafts[log.id]
                                : Number(log.coach_fee ?? 0) > 0
                                  ? String(Number(log.coach_fee))
                                  : ''
                            }
                            placeholder="0"
                            onChange={(e) =>
                              setInlineFeeDrafts((prev) => ({
                                ...prev,
                                [log.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSaveInlineFee(log);
                              }
                            }}
                            onBlur={() => void handleSaveInlineFee(log)}
                            aria-label="Coach fee in INR"
                            className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-navy-900 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/20"
                          />
                          {inlineFeeDrafts[log.id] !== undefined ? (
                            <button
                              type="button"
                              disabled={savingFeeId === log.id}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => void handleSaveInlineFee(log)}
                              className="rounded-md bg-navy-900 p-1.5 text-gold-300"
                              aria-label="Save coach fee"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          ) : savedFeeId === log.id ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          ) : null}
                        </div>
                      )}

                      {isCoach && (
                        <span className="text-xs font-semibold text-navy-900">
                          {!isPresent
                            ? '₹0'
                            : effFee > 0
                              ? formatCurrency(effFee, myCoachRecord?.currency ?? 'INR')
                              : '—'}
                        </span>
                      )}
                    </div>

                    {log.notes && (
                      <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                        {log.notes}
                      </p>
                    )}

                    {isAdmin && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(log)}
                          className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-gold-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeletingLog(log);
                            setDeleteLogError(null);
                          }}
                          className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Date</th>
                    <th className="px-4 py-3.5">Time</th>
                    {!isStudent && <th className="px-4 py-3.5">Student</th>}
                    <th className="px-4 py-3.5">Batch</th>
                    <th className="px-4 py-3.5">Coach</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-center">Deducted</th>
                    {isAdmin && (
                      <th
                        className="px-4 py-3.5"
                        aria-sort={
                          logsSort === 'fee_asc'
                            ? 'ascending'
                            : logsSort === 'fee_desc'
                              ? 'descending'
                              : 'none'
                        }
                      >
                        <button
                          type="button"
                          onClick={handleToggleCoachFeeSort}
                          className={`inline-flex items-center gap-1 uppercase tracking-wider transition-colors hover:text-navy-900 ${
                            logsSort !== 'default' ? 'text-navy-900 font-bold' : 'text-slate-500'
                          }`}
                          title={
                            logsSort === 'default'
                              ? 'Sort by Coach Fee: Low → High (unpriced first)'
                              : logsSort === 'fee_asc'
                                ? 'Sort by Coach Fee: High → Low'
                                : 'Reset to Date: Newest first'
                          }
                        >
                          Coach Fee
                          {logsSort === 'fee_asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 text-gold-600" />
                          ) : logsSort === 'fee_desc' ? (
                            <ArrowDown className="h-3.5 w-3.5 text-gold-600" />
                          ) : (
                            <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </button>
                      </th>
                    )}
                    {isCoach && (
                      <th className="px-4 py-3.5 text-right whitespace-nowrap">Class Fee</th>
                    )}
                    <th className="px-4 py-3.5">Notes</th>
                    {isAdmin && <th className="px-5 py-3.5 text-right">Actions</th>}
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
                        <td className="px-4 py-3.5 text-xs font-medium text-slate-600 whitespace-nowrap">
                          {formatTime12Hour(log.session_time)}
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
                          {formatClassCount(log.classes_deducted)}
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs text-slate-400">₹</span>
                              <input
                                type="number"
                                min="0"
                                step="10"
                                value={
                                  inlineFeeDrafts[log.id] !== undefined
                                    ? inlineFeeDrafts[log.id]
                                    : Number(log.coach_fee ?? 0) > 0
                                      ? String(Number(log.coach_fee))
                                      : ''
                                }
                                placeholder="0"
                                onChange={(e) =>
                                  setInlineFeeDrafts((prev) => ({
                                    ...prev,
                                    [log.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleSaveInlineFee(log);
                                  }
                                }}
                                onBlur={() => void handleSaveInlineFee(log)}
                                aria-label="Coach fee in INR"
                                className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-navy-900 focus:border-gold-500 focus:outline-none focus:ring-2 focus:ring-gold-500/20"
                              />
                              {inlineFeeDrafts[log.id] !== undefined ? (
                                <button
                                  type="button"
                                  disabled={savingFeeId === log.id}
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => void handleSaveInlineFee(log)}
                                  title="Save coach fee"
                                  className="rounded-md bg-navy-900 p-1 text-gold-300 hover:bg-navy-800 disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                              ) : savedFeeId === log.id ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                              ) : null}
                            </div>
                          </td>
                        )}
                        {isCoach && (() => {
                          const isPresent = log.status === 'present';
                          const effFee = getEffectiveClassFee(log, myCoachRecord);
                          return (
                            <td className="px-4 py-3.5 text-right text-xs whitespace-nowrap">
                              {!isPresent ? (
                                <span className="text-slate-400">₹0</span>
                              ) : effFee > 0 ? (
                                <span className="font-semibold text-navy-900">
                                  {formatCurrency(effFee, myCoachRecord?.currency ?? 'INR')}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          );
                        })()}
                        <td className="px-4 py-3.5 text-xs text-slate-500 max-w-xs">
                          {log.notes ?? '—'}
                        </td>
                        {isAdmin && (
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(log)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-gold-700 hover:underline"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeletingLog(log);
                                  setDeleteLogError(null);
                                }}
                                className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 transition-colors hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: COACH SESSION LOGS FOR MONTHLY PAYROLL (Coach sees ONLY own earnings) */}
      {canLog && activeTab === 'payroll' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              {isCoach
                ? `Your personal earnings & class summary for ${payrollMonthLabel} (only visible to you and academy admins).`
                : 'Aggregated from attendance logs for monthly coach payout & retainer verification.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                value={payrollMonth}
                onChange={(e) => setPayrollMonth(e.target.value)}
                className="input-field w-auto text-xs"
              />
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleExportPayrollPdf}
                  disabled={payrollSummary.length === 0}
                  className="btn-primary py-2 text-xs"
                >
                  <Download className="h-3.5 w-3.5 text-gold-400" />
                  Export PDF
                </button>
              )}
            </div>
          </div>

          {isAdmin && payoutsError && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Could not load <code>public.coach_payouts</code>: {payoutsError}. Run{' '}
                <code>supabase/coach_payouts.sql</code> in the Supabase SQL Editor to enable saving
                coach payments.
              </span>
            </div>
          )}

          {isAdmin && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="card p-4 border-l-4 border-l-gold-500">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Earned ({payrollMonthLabel})
                </p>
                <p className="mt-1 text-2xl font-bold text-gold-700 tabular-nums">
                  {formatCurrency(payrollTotals.earned, 'INR')}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {payrollTotals.present} present session{payrollTotals.present === 1 ? '' : 's'}
                </p>
              </div>
              <div className="card p-4 border-l-4 border-l-emerald-500">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Paid ({payrollMonthLabel})
                </p>
                <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                  {formatCurrency(payrollTotals.paid, 'INR')}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Recorded payouts for selected month
                </p>
              </div>
              <div className="card p-4 border-l-4 border-l-navy-900">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Pending ({payrollMonthLabel})
                </p>
                <p className="mt-1 text-2xl font-bold text-navy-900 tabular-nums">
                  {formatCurrency(payrollTotals.pending, 'INR')}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Remaining balance to disburse
                </p>
              </div>
            </div>
          )}

          {isCoach && payrollSummary[0] && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="card p-4 border-l-4 border-l-navy-900">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Classes Conducted
                </p>
                <p className="mt-1 text-2xl font-bold text-navy-900">
                  {payrollSummary[0].present}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Present sessions in {payrollMonthLabel}
                </p>
              </div>
              <div className="card p-4 border-l-4 border-l-slate-400">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Payout Rate / Model
                </p>
                <p className="mt-1 text-lg font-bold text-navy-900">
                  {payrollSummary[0].coach.hourly_or_monthly_rate === null
                    ? 'Per-class fee'
                    : `${formatCurrency(payrollSummary[0].coach.hourly_or_monthly_rate, payrollSummary[0].coach.currency)}${payrollSummary[0].coach.rate_type === 'hourly' ? '/session' : '/mo'}`}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {payrollSummary[0].payoutSource}
                </p>
              </div>
              <div className="card p-4 border-l-4 border-l-gold-500">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Earned ({payrollMonthLabel})
                </p>
                <p className="mt-1 text-2xl font-bold text-gold-700">
                  {formatCurrency(payrollSummary[0].estPayout, payrollSummary[0].coach.currency)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Live from logged attendance
                </p>
              </div>
              <div className="card p-4 border-l-4 border-l-emerald-500">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Paid Out vs. Pending
                </p>
                <p className="mt-1 text-lg font-bold text-navy-900">
                  {formatCurrency(payrollSummary[0].pendingPayout, payrollSummary[0].coach.currency)}{' '}
                  <span className="text-xs font-medium text-amber-700">pending</span>
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-700 font-medium">
                  Paid out: {formatCurrency(payrollSummary[0].paidOut, payrollSummary[0].coach.currency)}
                </p>
              </div>
            </div>
          )}

          {isCoach && payrollSummary.length === 0 ? (
            <div className="card p-8 text-center text-xs text-slate-500">
              Your coach profile is not linked yet. Please ask an academy admin to link your login
              email to your coach record.
            </div>
          ) : (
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
                      <th className="px-4 py-3.5 text-right">Earned</th>
                      <th className="px-5 py-3.5 text-right">Pending Payout</th>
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
                          <div>
                            {row.coach.hourly_or_monthly_rate === null
                              ? 'Varies by class'
                              : `${formatCurrency(row.coach.hourly_or_monthly_rate, row.coach.currency)}${row.coach.rate_type === 'hourly' ? '/session' : '/month'}`}
                          </div>
                          <div className="text-[10px] text-slate-400">{row.payoutSource}</div>
                        </td>
                        <td className="px-4 py-3.5 text-center font-semibold text-emerald-700">
                          {row.present}
                        </td>
                        <td className="px-4 py-3.5 text-center text-slate-600">{row.absent}</td>
                        <td className="px-4 py-3.5 text-center text-slate-600">{row.rescheduled}</td>
                        <td className="px-4 py-3.5 text-center text-slate-600">{row.holiday}</td>
                        <td className="px-4 py-3.5 text-right font-bold whitespace-nowrap">
                          {row.estPayout === 0 && row.coach.hourly_or_monthly_rate === null ? (
                            <span className="text-xs font-medium text-slate-500">₹0</span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-gold-700">
                              <IndianRupee className="h-3.5 w-3.5" />
                              {row.estPayout.toLocaleString('en-IN')}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right text-xs whitespace-nowrap">
                          <div className="font-semibold text-navy-900">
                            {formatCurrency(row.pendingPayout, row.coach.currency)}
                          </div>
                          <div className="text-[10px] text-emerald-700 font-medium">
                            Paid: {formatCurrency(row.paidOut, row.coach.currency)}
                          </div>
                          {row.payoutRecord?.paid_date && (
                            <div className="text-[10px] text-slate-400">
                              {formatDate(row.payoutRecord.paid_date)}
                              {row.payoutRecord.payment_mode ? ` · ${row.payoutRecord.payment_mode}` : ''}
                            </div>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openPayoutModal(row)}
                              className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-navy-800 shadow-sm transition-colors hover:border-gold-400 hover:bg-gold-50"
                            >
                              <Pencil className="h-3 w-3 text-gold-600" />
                              Update Paid
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {payrollSummary.length > 0 && (
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-xs font-bold text-navy-900">
                      <tr>
                        <td className="px-5 py-3" colSpan={2}>
                          Total ({payrollSummary.length}{' '}
                          {payrollSummary.length === 1 ? 'coach' : 'coaches'})
                        </td>
                        <td className="px-4 py-3 text-center text-emerald-700">
                          {payrollTotals.present}
                        </td>
                        <td className="px-4 py-3 text-center text-slate-600">
                          {payrollTotals.absent}
                        </td>
                        <td className="px-4 py-3 text-center text-slate-600">
                          {payrollTotals.rescheduled}
                        </td>
                        <td className="px-4 py-3 text-center text-slate-600">
                          {payrollTotals.holiday}
                        </td>
                        <td className="px-4 py-3 text-right text-gold-700 tabular-nums whitespace-nowrap">
                          {formatCurrency(payrollTotals.earned, 'INR')}
                        </td>
                        <td className="px-5 py-3 text-right tabular-nums whitespace-nowrap">
                          <div>{formatCurrency(payrollTotals.pending, 'INR')}</div>
                          <div className="text-[10px] font-semibold text-emerald-700">
                            Paid: {formatCurrency(payrollTotals.paid, 'INR')}
                          </div>
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Master Admin Edit Class Log Modal */}
      <Modal
        open={isAdmin && Boolean(editingLog)}
        onClose={() => {
          if (!savingEdit) {
            setEditingLog(null);
            setEditError(null);
          }
        }}
        title="Edit Class Log"
        subtitle={
          editingLog
            ? `${editStudent?.full_name ?? 'Student'} · Originally ${formatDate(editingLog.session_date)}`
            : ''
        }
        size="lg"
      >
        {isAdmin && editingLog && (
          <form onSubmit={(e) => void handleSaveEditModal(e)} className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs flex items-center justify-between">
              <span className="text-slate-600">Class Balance Impact</span>
              <span
                className={`font-bold ${
                  editBalanceDelta > 0
                    ? 'text-emerald-700'
                    : editBalanceDelta < 0
                      ? 'text-rose-700'
                      : 'text-slate-700'
                }`}
              >
                {editStudent
                  ? `${formatClassCount(editStudent.balance_classes)} → ${formatClassCount(editProjectedBalance)}`
                  : '—'}{' '}
                {editBalanceDelta > 0
                  ? `(+${formatClassCount(editBalanceDelta)} restored)`
                  : editBalanceDelta < 0
                    ? `(−${formatClassCount(Math.abs(editBalanceDelta))} deducted)`
                    : '(unchanged)'}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label-text">Date</label>
                <input
                  required
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text">Session Time</label>
                <input
                  type="time"
                  value={editTime}
                  onChange={(e) => setEditTime(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text">Batch / Program</label>
                <select
                  value={editBatchId}
                  onChange={(e) => setEditBatchId(e.target.value)}
                  className="input-field"
                >
                  <option value="">1-on-1 Private</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-text">Coach</label>
                <select
                  value={editCoachId}
                  onChange={(e) => setEditCoachId(e.target.value)}
                  className="input-field"
                >
                  <option value="">Unassigned</option>
                  {coaches.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title ? `${c.title} ` : ''}
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-text">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => {
                    const next = e.target.value as AttendanceStatus;
                    setEditStatus(next);
                    if (next === 'present') {
                      const prev = Number(editingLog.classes_deducted ?? 0);
                      const minMatch = editNotes.match(/(\d+(?:\.\d+)?)\s*(?:min|mins|minute|minutes)\b/i);
                      const fromNote =
                        minMatch && Number(minMatch[1]) > 0
                          ? Math.round((Number(minMatch[1]) / 60) * 100) / 100
                          : null;
                      setEditDeducted(
                        prev > 0 ? formatClassCount(prev) : fromNote !== null ? formatClassCount(fromNote) : '1',
                      );
                    } else {
                      setEditDeducted('0');
                    }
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
                <label className="label-text">Deducted</label>
                <input
                  type="number"
                  min="0"
                  max="4"
                  step="0.25"
                  value={editDeducted}
                  onChange={(e) => setEditDeducted(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text">Coach Fee (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={editCoachFee}
                  onChange={(e) => setEditCoachFee(e.target.value)}
                  placeholder="e.g. 500"
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label className="label-text">Notes</label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Reason for correction or session note…"
                className="input-field"
              />
            </div>

            {editError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{editError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => {
                  setEditingLog(null);
                  setEditError(null);
                }}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={savingEdit} className="btn-gold">
                {savingEdit ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Master Admin Delete Class Log Confirmation Modal */}
      <Modal
        open={isAdmin && Boolean(deletingLog)}
        onClose={() => {
          if (!deletingInFlight) {
            setDeletingLog(null);
            setDeleteLogError(null);
          }
        }}
        title="Delete Attendance Log"
        subtitle={
          deletingLog
            ? `${students.find((s) => s.id === deletingLog.student_id)?.full_name ?? 'Student'} · ${formatDate(deletingLog.session_date)}`
            : ''
        }
      >
        {isAdmin && deletingLog && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-rose-900">
              Permanently delete this <strong>{ATTENDANCE_STATUS_LABELS[deletingLog.status]}</strong>{' '}
              record?
              {Number(deletingLog.classes_deducted ?? 0) > 0 && (
                <span className="block mt-1 font-semibold text-emerald-800">
                  +{formatClassCount(deletingLog.classes_deducted)} class will be restored to the student&apos;s balance.
                </span>
              )}
            </div>

            {deleteLogError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-100 px-3 py-2 text-rose-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{deleteLogError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={deletingInFlight}
                onClick={() => {
                  setDeletingLog(null);
                  setDeleteLogError(null);
                }}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingInFlight}
                onClick={() => void handleConfirmDeleteLog()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deletingInFlight ? 'Deleting…' : 'Delete Log'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Master Admin Update Coach Payout Modal */}
      <Modal
        open={isAdmin && Boolean(editingPayoutRow)}
        onClose={() => {
          if (!savingPayout) {
            setEditingPayoutRow(null);
            setPayoutModalError(null);
          }
        }}
        title="Update Coach Payout"
        subtitle={
          editingPayoutRow
            ? `${editingPayoutRow.coach.title ? editingPayoutRow.coach.title + ' ' : ''}${editingPayoutRow.coach.name} · ${payrollMonthLabel}`
            : ''
        }
      >
        {isAdmin && editingPayoutRow && (() => {
          const draftPaid = Math.max(0, Number(payoutAmountDraft) || 0);
          const draftPending = Math.max(
            0,
            Math.round((editingPayoutRow.estPayout - draftPaid) * 100) / 100,
          );
          return (
            <form onSubmit={(e) => void handleSaveCoachPayout(e)} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold-200 bg-gold-50 p-3.5 text-xs">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-gold-800">
                    Earned This Month
                  </p>
                  <p className="text-lg font-bold text-navy-900 tabular-nums">
                    {formatCurrency(editingPayoutRow.estPayout, editingPayoutRow.coach.currency)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setPayoutAmountDraft(String(Math.max(0, editingPayoutRow.estPayout)))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Mark Full Earned Paid
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label-text">Amount Paid (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={payoutAmountDraft}
                    onChange={(e) => setPayoutAmountDraft(e.target.value)}
                    className="input-field font-semibold"
                  />
                </div>
                <div>
                  <label className="label-text">Payment Date</label>
                  <input
                    type="date"
                    value={payoutDateDraft}
                    onChange={(e) => setPayoutDateDraft(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text">Payment Mode</label>
                  <select
                    value={payoutModeDraft}
                    onChange={(e) => setPayoutModeDraft(e.target.value)}
                    className="input-field"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="label-text">Transaction Ref (Optional)</label>
                  <input
                    type="text"
                    value={payoutRefDraft}
                    onChange={(e) => setPayoutRefDraft(e.target.value)}
                    placeholder="e.g. UTR / UPI ref"
                    className="input-field"
                  />
                </div>
              </div>

              <div>
                <label className="label-text">Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={payoutNotesDraft}
                  onChange={(e) => setPayoutNotesDraft(e.target.value)}
                  placeholder="Optional payout note…"
                  className="input-field"
                />
              </div>

              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs border border-slate-200">
                <span className="text-slate-600">Updated Pending Payout</span>
                <span className="font-bold text-navy-900 tabular-nums">
                  {formatCurrency(draftPending, editingPayoutRow.coach.currency)}
                </span>
              </div>

              {payoutModalError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{payoutModalError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={savingPayout}
                  onClick={() => {
                    setEditingPayoutRow(null);
                    setPayoutModalError(null);
                  }}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingPayout} className="btn-gold">
                  <Save className="h-4 w-4" />
                  {savingPayout ? 'Saving…' : 'Save Payout'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      <ImportAttendanceCsvModal
        open={showImportCsv}
        onClose={() => setShowImportCsv(false)}
        onImported={(summary) => {
          setActiveTab('logs');
          setToast(summary);
          setTimeout(() => setToast(null), 6000);
        }}
      />
    </div>
  );
}
