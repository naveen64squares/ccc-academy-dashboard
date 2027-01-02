import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  IndianRupee,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Table2,
  Upload,
  Users,
} from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { PAWN_DATA_UPDATED_EVENT } from '../components/GeminiAgentWidget';
import { ImportPawnCsvModal } from '../components/ImportPawnCsvModal';
import { Modal } from '../components/Modal';
import { PawnBatchStudentDrawer } from '../components/PawnBatchStudentDrawer';
import { PawnFirstReminderQueueModal } from '../components/PawnFirstReminderQueueModal';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import {
  buildPawnReminderWhatsAppUrl,
  buildPawnWhatsAppUrl,
  classifyPawnPaymentStatus,
  getAllStudentPhones,
  getNextMonthLabel,
  getPawnCellTone,
  parseMonthHeader,
  parsePawnPaymentText,
  PAWN_PAYMENT_STATUS_META,
  sortBatchLabels,
  sortMonthLabelsDesc,
  type PawnPaymentStatusCategory,
} from '../lib/pawnBatchCsvParser';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  PawnBatchPayment,
  PawnBatchStatus,
  PawnBatchStudent,
} from '../types/database';

const DEMO_STUDENTS_KEY = 'ccc_demo_pawn_batch_students_v1';
const DEMO_PAYMENTS_KEY = 'ccc_demo_pawn_batch_payments_v1';
const CUSTOM_MONTHS_KEY = 'ccc_pawn_custom_months_v1';
const DEFAULT_MONTHS = ['December 2026', 'November 2026', 'October 2026', 'September 2026', 'August 2026', 'July 2026'];
const PAGE_SIZE = 1000;

type MonthWindow = '6' | '12' | 'all';

interface StudentFormState {
  student_name: string;
  parent_name: string;
  location: string;
  batch_label: string;
  cutoff_date: string;
  phone: string;
  alt_phone_1: string;
  alt_phone_2: string;
  status: PawnBatchStatus;
}

const EMPTY_FORM: StudentFormState = {
  student_name: '',
  parent_name: '',
  location: '',
  batch_label: '',
  cutoff_date: '1st',
  phone: '',
  alt_phone_1: '',
  alt_phone_2: '',
  status: 'active',
};

function readDemoStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getSupabaseErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object') {
    const obj = err as {
      message?: unknown;
      details?: unknown;
      hint?: unknown;
      code?: unknown;
    };
    const parts: string[] = [];
    if (typeof obj.message === 'string' && obj.message.trim()) {
      parts.push(obj.message.trim());
    }
    if (typeof obj.details === 'string' && obj.details.trim()) {
      parts.push(obj.details.trim());
    }
    if (typeof obj.hint === 'string' && obj.hint.trim()) {
      parts.push(`Hint: ${obj.hint.trim()}`);
    }
    if (parts.length > 0) {
      return typeof obj.code === 'string' && obj.code
        ? `[${obj.code}] ${parts.join(' · ')}`
        : parts.join(' · ');
    }
  }
  if (typeof err === 'string' && err.trim()) return err.trim();
  return fallback;
}

export function PawnBatchStudentsPage() {
  const { isDemoMode, user } = useAuth();
  const isLiveMode = !isDemoMode && isSupabaseConfigured && Boolean(supabase);

  const [students, setStudents] = useState<PawnBatchStudent[]>([]);
  const [payments, setPayments] = useState<PawnBatchPayment[]>([]);
  const [customMonths, setCustomMonths] = useState<string[]>(() =>
    readDemoStorage<string[]>(CUSTOM_MONTHS_KEY, []),
  );
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<PawnBatchStatus>('active');
  const [search, setSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | PawnPaymentStatusCategory>('all');
  const [monthWindow, setMonthWindow] = useState<MonthWindow>('12');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const [showImport, setShowImport] = useState(false);
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<PawnBatchStudent | null>(null);
  const [form, setForm] = useState<StudentFormState>(EMPTY_FORM);
  const [savingStudent, setSavingStudent] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [showAddMonth, setShowAddMonth] = useState(false);
  const [newMonthInput, setNewMonthInput] = useState('January 2027');

  // Inline Excel cell editing state
  const [editingCell, setEditingCell] = useState<{ studentId: string; monthLabel: string } | null>(null);
  const [cellDraft, setCellDraft] = useState('');
  const [savingCellKey, setSavingCellKey] = useState<string | null>(null);
  const [savedCellKey, setSavedCellKey] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [showReminderQueue, setShowReminderQueue] = useState(false);
  const [queueMonth, setQueueMonth] = useState<string>('');
  const [queueStep, setQueueStep] = useState<1 | 2>(1);
  const [singleQueueStudentId, setSingleQueueStudentId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const showSuccess = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const showError = (msg: string) => {
    setErrorToast(msg);
    setTimeout(() => setErrorToast(null), 6000);
  };

  const loadData = useCallback(async () => {
    if (!isLiveMode || !supabase) {
      setStudents(readDemoStorage<PawnBatchStudent[]>(DEMO_STUDENTS_KEY, []));
      setPayments(readDemoStorage<PawnBatchPayment[]>(DEMO_PAYMENTS_KEY, []));
      setFetchError(null);
      return;
    }

    const client = supabase;
    setLoading(true);
    setFetchError(null);

    try {
      // Paginated fetch for students
      const allStudents: PawnBatchStudent[] = [];
      let stuFrom = 0;
      while (true) {
        const { data, error } = await client
          .from('pawn_batch_students')
          .select('*')
          .order('sort_order', { ascending: true, nullsFirst: false })
          .order('student_name', { ascending: true })
          .range(stuFrom, stuFrom + PAGE_SIZE - 1);

        if (error) throw error;
        const page = (data ?? []) as PawnBatchStudent[];
        allStudents.push(...page);
        if (page.length < PAGE_SIZE) break;
        stuFrom += PAGE_SIZE;
      }

      // Paginated fetch for payments (prevents 1,000-row PostgREST truncation across 65 months)
      const allPayments: PawnBatchPayment[] = [];
      let payFrom = 0;
      while (true) {
        const { data, error } = await client
          .from('pawn_batch_payments')
          .select('*')
          .range(payFrom, payFrom + PAGE_SIZE - 1);

        if (error) throw error;
        const page = (data ?? []) as PawnBatchPayment[];
        allPayments.push(
          ...page.map((p) => ({
            ...p,
            amount: p.amount === null || p.amount === undefined ? null : Number(p.amount),
          })),
        );
        if (page.length < PAGE_SIZE) break;
        payFrom += PAGE_SIZE;
      }

      setStudents(allStudents);
      setPayments(allPayments);
    } catch (err) {
      const msg = getSupabaseErrorMessage(err, 'Failed to load Pawn Batch data.');
      console.error('[PawnBatch] Load error:', err);
      setFetchError(msg);
      setStudents([]);
      setPayments([]);
    } finally {
      setLoading(false);
    }
  }, [isLiveMode]);

  useEffect(() => {
    if (!user) return;
    void loadData();
  }, [user, loadData]);

  // Auto-refresh when the Gemini AI Command Agent applies a confirmed update
  useEffect(() => {
    if (!user) return;
    const handleRemoteUpdate = () => {
      void loadData();
    };
    window.addEventListener(PAWN_DATA_UPDATED_EVENT, handleRemoteUpdate);
    return () => window.removeEventListener(PAWN_DATA_UPDATED_EVENT, handleRemoteUpdate);
  }, [user, loadData]);

  useEffect(() => {
    if (editingCell) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingCell]);

  const persistDemo = (nextStudents: PawnBatchStudent[], nextPayments: PawnBatchPayment[]) => {
    setStudents(nextStudents);
    setPayments(nextPayments);
    try {
      window.localStorage.setItem(DEMO_STUDENTS_KEY, JSON.stringify(nextStudents));
      window.localStorage.setItem(DEMO_PAYMENTS_KEY, JSON.stringify(nextPayments));
    } catch {
      // Ignore storage quota errors in demo mode
    }
  };

  // Fast O(1) lookup: studentId -> monthLabel -> PawnBatchPayment
  const paymentLookup = useMemo(() => {
    const map = new Map<string, Map<string, PawnBatchPayment>>();
    for (const p of payments) {
      let inner = map.get(p.pawn_student_id);
      if (!inner) {
        inner = new Map<string, PawnBatchPayment>();
        map.set(p.pawn_student_id, inner);
      }
      inner.set(p.month_label, p);
    }
    return map;
  }, [payments]);

  const allMonthsSorted = useMemo(() => {
    const labels = new Set<string>(customMonths);
    for (const p of payments) {
      if (p.month_label) labels.add(p.month_label);
    }
    if (labels.size === 0) {
      DEFAULT_MONTHS.forEach((m) => labels.add(m));
    }
    return sortMonthLabelsDesc(Array.from(labels));
  }, [payments, customMonths]);

  const visibleMonths = useMemo(() => {
    if (monthWindow === '6') return allMonthsSorted.slice(0, 6);
    if (monthWindow === '12') return allMonthsSorted.slice(0, 12);
    return allMonthsSorted;
  }, [allMonthsSorted, monthWindow]);

  const latestMonth = allMonthsSorted[0] ?? 'December 2026';
  const nextMonthLabel = useMemo(() => getNextMonthLabel(latestMonth), [latestMonth]);
  const defaultReminderStep: 1 | 2 = new Date().getDate() <= 6 ? 1 : 2;

  const ensureMonthColumn = (monthLabel: string) => {
    const normalized = parseMonthHeader(monthLabel)?.label ?? monthLabel.trim();
    if (!normalized) return;
    setCustomMonths((prev) => {
      if (prev.includes(normalized)) return prev;
      const next = [normalized, ...prev];
      try {
        window.localStorage.setItem(CUSTOM_MONTHS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const compareByStudentName = (a: PawnBatchStudent, b: PawnBatchStudent) =>
    a.student_name.trim().localeCompare(b.student_name.trim(), undefined, { sensitivity: 'base' });

  const activeStudentsAll = useMemo(
    () => students.filter((s) => s.status === 'active').sort(compareByStudentName),
    [students],
  );
  const inactiveStudentsAll = useMemo(
    () => students.filter((s) => s.status === 'inactive').sort(compareByStudentName),
    [students],
  );

  const reminderQueueMonthOptions = useMemo(() => {
    return allMonthsSorted.includes(nextMonthLabel)
      ? allMonthsSorted
      : [nextMonthLabel, ...allMonthsSorted];
  }, [allMonthsSorted, nextMonthLabel]);

  const effectiveQueueMonth =
    queueMonth && reminderQueueMonthOptions.includes(queueMonth) ? queueMonth : latestMonth;

  const getPendingFirstRemindersForMonth = useCallback(
    (monthLabel: string) =>
      activeStudentsAll
        .filter((s) => {
          const latestText = paymentLookup.get(s.id)?.get(monthLabel)?.payment_text ?? '';
          if (classifyPawnPaymentStatus(latestText) !== 'unpaid') return false;
          return getAllStudentPhones(s).length > 0;
        })
        .sort(compareByStudentName),
    [activeStudentsAll, paymentLookup],
  );

  const pendingFirstRemindersLatest = useMemo(
    () => getPendingFirstRemindersForMonth(latestMonth),
    [getPendingFirstRemindersForMonth, latestMonth],
  );

  const pendingFirstReminderNumbersCount = useMemo(
    () => pendingFirstRemindersLatest.reduce((sum, s) => sum + getAllStudentPhones(s).length, 0),
    [pendingFirstRemindersLatest],
  );

  const pendingFirstRemindersForQueue = useMemo(
    () => getPendingFirstRemindersForMonth(effectiveQueueMonth),
    [getPendingFirstRemindersForMonth, effectiveQueueMonth],
  );

  const activeQueueStudents = useMemo(() => {
    if (singleQueueStudentId) {
      const stu = students.find((s) => s.id === singleQueueStudentId);
      return stu ? [stu] : [];
    }
    return pendingFirstRemindersForQueue;
  }, [singleQueueStudentId, students, pendingFirstRemindersForQueue]);

  const batchOptions = useMemo(
    () => sortBatchLabels(students.map((s) => s.batch_label ?? '').filter(Boolean)),
    [students],
  );

  const tabStudents = activeTab === 'active' ? activeStudentsAll : inactiveStudentsAll;

  const paymentStatusCounts = useMemo(() => {
    const counts: Record<PawnPaymentStatusCategory, number> = {
      paid: 0,
      unpaid: 0,
      reminder: 0,
      reminder_2nd: 0,
      break: 0,
    };
    for (const s of tabStudents) {
      const text = paymentLookup.get(s.id)?.get(latestMonth)?.payment_text;
      counts[classifyPawnPaymentStatus(text)]++;
    }
    return counts;
  }, [tabStudents, paymentLookup, latestMonth]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tabStudents
      .filter((s) => {
        if (batchFilter !== 'all' && (s.batch_label ?? '').trim() !== batchFilter) return false;
        if (paymentStatusFilter !== 'all') {
          const latestText = paymentLookup.get(s.id)?.get(latestMonth)?.payment_text;
          if (classifyPawnPaymentStatus(latestText) !== paymentStatusFilter) return false;
        }
        if (!q) return true;
        return (
          s.student_name.toLowerCase().includes(q) ||
          (s.parent_name ?? '').toLowerCase().includes(q) ||
          (s.location ?? '').toLowerCase().includes(q) ||
          (s.batch_label ?? '').toLowerCase().includes(q) ||
          (s.phone ?? '').toLowerCase().includes(q) ||
          (s.alt_phone_1 ?? '').toLowerCase().includes(q) ||
          (s.alt_phone_2 ?? '').toLowerCase().includes(q)
        );
      })
      .sort(compareByStudentName);
  }, [tabStudents, search, batchFilter, paymentStatusFilter, paymentLookup, latestMonth]);

  const selectedStudent = useMemo(
    () => (selectedStudentId ? students.find((s) => s.id === selectedStudentId) ?? null : null),
    [students, selectedStudentId],
  );

  const kpis = useMemo(() => {
    let collected = 0;
    let pendingReminders = 0;
    for (const s of activeStudentsAll) {
      const p = paymentLookup.get(s.id)?.get(latestMonth);
      if (!p) continue;
      if (p.amount && Number.isFinite(Number(p.amount))) {
        collected += Number(p.amount);
      }
      const low = (p.payment_text ?? '').toLowerCase();
      const category = classifyPawnPaymentStatus(p.payment_text);
      if (
        category !== 'paid' &&
        category !== 'break' &&
        (low.includes('?') || low.includes('reminder') || low.includes('pending') || low.includes('not paid'))
      ) {
        pendingReminders++;
      }
    }
    return { collected, pendingReminders };
  }, [activeStudentsAll, paymentLookup, latestMonth]);

  const openAddModal = () => {
    setEditingStudent(null);
    setForm({ ...EMPTY_FORM, status: activeTab });
    setModalError(null);
    setShowStudentModal(true);
  };

  const openEditModal = (stu: PawnBatchStudent) => {
    setEditingStudent(stu);
    setForm({
      student_name: stu.student_name,
      parent_name: stu.parent_name ?? '',
      location: stu.location ?? '',
      batch_label: stu.batch_label ?? '',
      cutoff_date: stu.cutoff_date ?? '',
      phone: stu.phone ?? '',
      alt_phone_1: stu.alt_phone_1 ?? '',
      alt_phone_2: stu.alt_phone_2 ?? '',
      status: stu.status,
    });
    setModalError(null);
    setShowStudentModal(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.student_name.trim();
    if (!cleanName) {
      setModalError('Student name is required.');
      return;
    }

    setSavingStudent(true);
    setModalError(null);

    const payload = {
      student_name: cleanName,
      parent_name: form.parent_name.trim() || null,
      location: form.location.trim() || null,
      batch_label: form.batch_label.trim() || null,
      cutoff_date: form.cutoff_date.trim() || null,
      phone: form.phone.trim() || null,
      alt_phone_1: form.alt_phone_1.trim() || null,
      alt_phone_2: form.alt_phone_2.trim() || null,
      status: form.status,
    };

    if (!isLiveMode || !supabase) {
      const now = new Date().toISOString();
      if (editingStudent) {
        const nextStudents = students.map((s) =>
          s.id === editingStudent.id ? { ...s, ...payload, updated_at: now } : s,
        );
        persistDemo(nextStudents, payments);
        showSuccess(`Updated ${cleanName}.`);
      } else {
        const maxOrder = students.reduce((m, s) => Math.max(m, s.sort_order ?? 0), 0);
        const created: PawnBatchStudent = {
          id: `pawn-demo-${Date.now()}`,
          ...payload,
          sort_order: maxOrder + 1,
          created_at: now,
          updated_at: now,
        };
        persistDemo([...students, created], payments);
        showSuccess(`Added ${cleanName} to Pawn Batch Students.`);
      }
      setSavingStudent(false);
      setShowStudentModal(false);
      setEditingStudent(null);
      return;
    }

    try {
      if (editingStudent) {
        const { error } = await supabase
          .from('pawn_batch_students')
          .update(payload)
          .eq('id', editingStudent.id);
        if (error) throw error;
        showSuccess(`Updated ${cleanName}.`);
      } else {
        const maxOrder = students.reduce((m, s) => Math.max(m, s.sort_order ?? 0), 0);
        const { error } = await supabase
          .from('pawn_batch_students')
          .insert([{ ...payload, sort_order: maxOrder + 1 }]);
        if (error) throw error;
        showSuccess(`Added ${cleanName} to Pawn Batch Students.`);
      }
      await loadData();
      setShowStudentModal(false);
      setEditingStudent(null);
    } catch (err) {
      setModalError(getSupabaseErrorMessage(err, 'Failed to save student.'));
    } finally {
      setSavingStudent(false);
    }
  };

  const handleToggleStatus = async (stu: PawnBatchStudent) => {
    const nextStatus: PawnBatchStatus = stu.status === 'active' ? 'inactive' : 'active';
    setTogglingId(stu.id);

    if (!isLiveMode || !supabase) {
      const nextStudents = students.map((s) =>
        s.id === stu.id ? { ...s, status: nextStatus, updated_at: new Date().toISOString() } : s,
      );
      persistDemo(nextStudents, payments);
      setTogglingId(null);
      showSuccess(
        nextStatus === 'inactive'
          ? `Moved ${stu.student_name} to Inactive (Taking Break).`
          : `Reactivated ${stu.student_name}.`,
      );
      return;
    }

    const { error } = await supabase
      .from('pawn_batch_students')
      .update({ status: nextStatus })
      .eq('id', stu.id);

    setTogglingId(null);
    if (error) {
      showError(`Could not update status for ${stu.student_name}: ${error.message}`);
      return;
    }

    setStudents((prev) =>
      prev.map((s) => (s.id === stu.id ? { ...s, status: nextStatus } : s)),
    );
    showSuccess(
      nextStatus === 'inactive'
        ? `Moved ${stu.student_name} to Inactive (Taking Break).`
        : `Reactivated ${stu.student_name}.`,
    );
  };

  const startEditCell = (studentId: string, monthLabel: string) => {
    const existing = paymentLookup.get(studentId)?.get(monthLabel);
    setEditingCell({ studentId, monthLabel });
    setCellDraft(existing?.payment_text ?? '');
  };

  const savePaymentCell = async (
    studentId: string,
    monthLabel: string,
    rawText: string,
  ): Promise<boolean> => {
    const existing = paymentLookup.get(studentId)?.get(monthLabel);
    const trimmed = rawText.trim();
    const cellKey = `${studentId}||${monthLabel}`;

    // No change
    if ((existing?.payment_text ?? '').trim() === trimmed) return true;

    const parsed = parsePawnPaymentText(trimmed);
    setSavingCellKey(cellKey);

    if (!isLiveMode || !supabase) {
      let nextPayments: PawnBatchPayment[];
      if (!trimmed) {
        nextPayments = payments.filter(
          (p) => !(p.pawn_student_id === studentId && p.month_label === monthLabel),
        );
      } else if (existing) {
        nextPayments = payments.map((p) =>
          p.pawn_student_id === studentId && p.month_label === monthLabel
            ? {
                ...p,
                payment_text: parsed.payment_text,
                amount: parsed.amount,
                paid_date: parsed.paid_date,
                updated_at: new Date().toISOString(),
              }
            : p,
        );
      } else {
        nextPayments = [
          ...payments,
          {
            id: `pawnpay-${studentId}-${monthLabel}-${Date.now()}`,
            pawn_student_id: studentId,
            month_label: monthLabel,
            payment_text: parsed.payment_text,
            amount: parsed.amount,
            paid_date: parsed.paid_date,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ];
      }
      persistDemo(students, nextPayments);
      setSavingCellKey(null);
      setSavedCellKey(cellKey);
      setTimeout(() => setSavedCellKey((prev) => (prev === cellKey ? null : prev)), 1400);
      return true;
    }

    try {
      if (!trimmed) {
        if (existing) {
          const { error } = await supabase
            .from('pawn_batch_payments')
            .delete()
            .eq('id', existing.id);
          if (error) throw error;
          setPayments((prev) => prev.filter((p) => p.id !== existing.id));
        }
      } else {
        const { data, error } = await supabase
          .from('pawn_batch_payments')
          .upsert(
            {
              pawn_student_id: studentId,
              month_label: monthLabel,
              payment_text: parsed.payment_text,
              amount: parsed.amount,
              paid_date: parsed.paid_date,
            },
            { onConflict: 'pawn_student_id,month_label' },
          )
          .select('*')
          .single();

        if (error) throw error;
        const saved = {
          ...(data as PawnBatchPayment),
          amount: data.amount === null || data.amount === undefined ? null : Number(data.amount),
        };
        setPayments((prev) => {
          const idx = prev.findIndex(
            (p) => p.pawn_student_id === studentId && p.month_label === monthLabel,
          );
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = saved;
            return copy;
          }
          return [...prev, saved];
        });
      }
      setSavedCellKey(cellKey);
      setTimeout(() => setSavedCellKey((prev) => (prev === cellKey ? null : prev)), 1400);
      return true;
    } catch (err) {
      showError(getSupabaseErrorMessage(err, 'Failed to save payment cell.'));
      return false;
    } finally {
      setSavingCellKey(null);
    }
  };

  const handleMarkQueueReminderSent = async (
    stu: PawnBatchStudent,
    monthLabel: string,
    step: 1 | 2 = 1,
  ): Promise<{ ok: boolean }> => {
    ensureMonthColumn(monthLabel);
    const nextText = step === 2 ? '2nd Reminder sent' : 'Reminder sent';
    const ok = await savePaymentCell(stu.id, monthLabel, nextText);
    if (ok) {
      showSuccess(`${step === 2 ? '2nd' : '1st'} Reminder sent to ${stu.student_name} (${monthLabel}).`);
    }
    return { ok };
  };

  const commitEditCell = async () => {
    if (!editingCell) return;
    const { studentId, monthLabel } = editingCell;
    const nextValue = cellDraft;
    setEditingCell(null);
    await savePaymentCell(studentId, monthLabel, nextValue);
  };

  const handleInlineReminder = async (stu: PawnBatchStudent, step: 1 | 2) => {
    const phones = getAllStudentPhones(stu);
    if (phones.length === 0) return;

    // If student has multiple phone numbers (primary + alt), open the sequential queue modal
    // so each wa.me link opens on its own click without popup blockers.
    if (phones.length > 1) {
      setQueueMonth(latestMonth);
      setQueueStep(step);
      setSingleQueueStudentId(stu.id);
      setShowReminderQueue(true);
      return;
    }

    const waReminderUrl = buildPawnReminderWhatsAppUrl(
      phones[0].display,
      stu.student_name,
      stu.parent_name,
      latestMonth,
      step,
    );
    if (!waReminderUrl) return;

    window.open(waReminderUrl, '_blank', 'noopener,noreferrer');
    const nextText = step === 1 ? 'Reminder sent' : '2nd Reminder sent';
    await savePaymentCell(stu.id, latestMonth, nextText);
    showSuccess(`Marked "${nextText}" for ${stu.student_name} (${latestMonth}).`);
  };

  const handleAddMonth = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = newMonthInput.trim();
    if (!raw) return;
    const normalized = parseMonthHeader(raw)?.label ?? raw;
    ensureMonthColumn(normalized);
    setShowAddMonth(false);
    showSuccess(`Added month column "${normalized}". Active students start blank/pending for ${normalized}.`);
  };

  const handleCreateNextMonth = () => {
    ensureMonthColumn(nextMonthLabel);
    setPaymentStatusFilter('all');
    showSuccess(
      `Created "${nextMonthLabel}" column. All active students start blank/pending for ${nextMonthLabel} without altering ${latestMonth} history.`,
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Pawn Batch Students</h2>
          <p className="text-sm text-slate-500">
            Group of 8 monthly-billing ledger · Kept strictly separate from main Students, Batches &amp; Attendance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isLiveMode && (
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="btn-secondary"
              title="Refresh from Supabase"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
          <button
            type="button"
            onClick={handleCreateNextMonth}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 shadow-sm transition-colors hover:bg-amber-100"
            title={`Add ${nextMonthLabel} column for all students without changing ${latestMonth}`}
          >
            <Plus className="h-4 w-4 text-amber-700" />
            Create {nextMonthLabel} Column
          </button>
          <button
            type="button"
            onClick={() => {
              setNewMonthInput(nextMonthLabel);
              setShowAddMonth(true);
            }}
            className="btn-secondary"
          >
            <Plus className="h-4 w-4" />
            Add Month
          </button>
          <button
            type="button"
            onClick={() => setShowImport(true)}
            className="btn-secondary"
          >
            <Upload className="h-4 w-4 text-gold-600" />
            Import Pawn CSV
          </button>
          <button type="button" onClick={openAddModal} className="btn-gold">
            <Plus className="h-4 w-4" />
            Add Student
          </button>
        </div>
      </div>

      {/* Compact Toasts */}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{toast}</span>
        </div>
      )}
      {errorToast && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorToast}</span>
        </div>
      )}
      {fetchError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div>
            <p className="font-semibold">Could not load Pawn Batch Students from Supabase</p>
            <p className="mt-0.5 text-rose-800">{fetchError}</p>
            <p className="mt-1 text-rose-700">
              Make sure you have run the <code>pawn_batch_students</code> &amp;{' '}
              <code>pawn_batch_payments</code> SQL migration in the Supabase SQL Editor.
            </p>
          </div>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Active Students
          </p>
          <p className="mt-1 text-2xl font-bold text-navy-900">{activeStudentsAll.length}</p>
          <p className="text-[11px] text-emerald-700 font-medium">Currently enrolled</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Inactive (Taking Break)
          </p>
          <p className="mt-1 text-2xl font-bold text-navy-900">{inactiveStudentsAll.length}</p>
          <p className="text-[11px] text-slate-500">Separate break archive</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Collected ({latestMonth})
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 inline-flex items-center gap-0.5">
            <IndianRupee className="h-5 w-5" />
            {kpis.collected.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-500">Parsed from active entries</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Pending / Reminders
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{kpis.pendingReminders}</p>
          <p className="text-[11px] text-slate-500">In {latestMonth}</p>
        </div>
      </div>

      {/* Tabs + Filter Bar */}
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('active')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-xs font-semibold transition-all ${
                activeTab === 'active'
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Active Students ({activeStudentsAll.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('inactive')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-xs font-semibold transition-all ${
                activeTab === 'inactive'
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              <Archive className="h-3.5 w-3.5" />
              Inactive Students (Taking Break) ({inactiveStudentsAll.length})
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <span>Tip: Click any month cell to edit (Enter saves, Esc cancels).</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, parent, phone, or location…"
              className="input-field pl-9 py-2 text-xs"
            />
          </div>

          <select
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="input-field w-auto min-w-[155px] py-2 text-xs"
            aria-label="Filter by batch label"
          >
            <option value="all">All Batch Labels</option>
            {batchOptions.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={paymentStatusFilter}
            onChange={(e) =>
              setPaymentStatusFilter(e.target.value as 'all' | PawnPaymentStatusCategory)
            }
            className="input-field w-auto min-w-[205px] py-2 text-xs"
            aria-label={`Filter by payment status for ${latestMonth}`}
            title={`Filtering by ${latestMonth}`}
          >
            <option value="all">
              All Statuses · {latestMonth} ({tabStudents.length})
            </option>
            {(Object.keys(PAWN_PAYMENT_STATUS_META) as PawnPaymentStatusCategory[]).map((key) => (
              <option key={key} value={key}>
                {PAWN_PAYMENT_STATUS_META[key].filterLabel} ({paymentStatusCounts[key]})
              </option>
            ))}
          </select>

          <select
            value={monthWindow}
            onChange={(e) => setMonthWindow(e.target.value as MonthWindow)}
            className="input-field w-auto min-w-[165px] py-2 text-xs"
            aria-label="Visible month columns"
          >
            <option value="6">Latest 6 Months</option>
            <option value="12">Latest 12 Months</option>
            <option value="all">All Months ({allMonthsSorted.length})</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setSingleQueueStudentId(null);
              setQueueStep(1);
              setQueueMonth(latestMonth);
              setShowReminderQueue(true);
            }}
            className={`ml-auto inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold shadow-sm transition-colors ${
              pendingFirstRemindersLatest.length > 0
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
            title={`Open 1st Reminder Queue for ${latestMonth} (primary + all alternate numbers)`}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            {pendingFirstRemindersLatest.length > 0
              ? `Send 1st Reminder (${pendingFirstRemindersLatest.length} ${pendingFirstRemindersLatest.length === 1 ? 'student' : 'students'} · ${pendingFirstReminderNumbersCount} ${pendingFirstReminderNumbersCount === 1 ? 'number' : 'numbers'})`
              : 'Send 1st Reminder (0 pending)'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Showing <strong className="text-navy-900">{filteredStudents.length}</strong> of{' '}
            <strong className="text-navy-900">{tabStudents.length}</strong>{' '}
            {activeTab === 'active' ? 'active' : 'inactive'} student
            {tabStudents.length === 1 ? '' : 's'}
            {paymentStatusFilter !== 'all' && (
              <>
                {' '}
                · {latestMonth}:{' '}
                <strong className="text-navy-900">
                  {PAWN_PAYMENT_STATUS_META[paymentStatusFilter].filterLabel}
                </strong>
              </>
            )}
          </span>
          {(search.trim() !== '' || batchFilter !== 'all' || paymentStatusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setBatchFilter('all');
                setPaymentStatusFilter('all');
              }}
              className="font-semibold text-gold-700 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Excel-Style Payment Tracking Grid */}
      {loading ? (
        <div className="card py-16 text-center text-sm text-slate-500">
          <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-gold-600" />
          Loading Pawn Batch payment ledger…
        </div>
      ) : filteredStudents.length === 0 ? (
        <EmptyState
          icon={Table2}
          title={
            students.length === 0
              ? 'No Pawn Batch students yet'
              : activeTab === 'active'
                ? 'No active students match your filter'
                : 'No inactive students match your filter'
          }
          description={
            students.length === 0
              ? 'Click "Import Pawn CSV" to load CCC Batches - Payment Details.csv (Active + Taking Break students and all monthly columns), or click "Add Student".'
              : 'Try adjusting your search query or batch label filter.'
          }
        />
      ) : (
        <div className="card overflow-hidden">
          {/* Mobile card list */}
          <div className="divide-y divide-slate-200 md:hidden">
            {filteredStudents.map((stu, idx) => {
              const waUrl = buildPawnWhatsAppUrl(
                stu.phone,
                stu.student_name,
                stu.batch_label,
                stu.parent_name,
                latestMonth,
              );
              const rowPayments = paymentLookup.get(stu.id);
              const allPhones = getAllStudentPhones(stu);
              const altPhones = [stu.alt_phone_1, stu.alt_phone_2].filter(Boolean);
              const latestText = rowPayments?.get(latestMonth)?.payment_text ?? '';
              const latestCategory = classifyPawnPaymentStatus(latestText);
              const firstReminderSent =
                stu.status === 'active' &&
                (latestCategory === 'reminder' || latestCategory === 'reminder_2nd');
              const showInlineReminder =
                stu.status === 'active' &&
                latestCategory === 'unpaid' &&
                allPhones.length > 0;
              const latestCellKey = `${stu.id}||${latestMonth}`;
              const isReminderSaving = savingCellKey === latestCellKey;

              return (
                <div key={stu.id} className="bg-white p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(stu.id)}
                        className="text-left text-sm font-bold text-navy-900 hover:text-gold-700"
                      >
                        <span className="mr-1.5 text-xs font-medium text-slate-400">
                          #{idx + 1}
                        </span>
                        {stu.student_name}
                      </button>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        {stu.batch_label && <StatusBadge label={stu.batch_label} tone="slate" />}
                        {stu.cutoff_date && <span>Cutoff: {stu.cutoff_date}</span>}
                        {stu.location && <span>· {stu.location}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedStudentId(stu.id)}
                      className={`shrink-0 max-w-[44%] truncate rounded-md px-2 py-1 text-[10px] font-semibold ring-1 ring-inset ring-slate-200 ${getPawnCellTone(latestText)}`}
                      title={`${latestMonth}: ${latestText || 'Blank'}`}
                    >
                      {latestText || '—'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-navy-900">{stu.phone || '—'}</div>
                      {altPhones.length > 0 && (
                        <div className="text-[10px] text-slate-400 truncate">
                          Alt: {altPhones.join(', ')}
                        </div>
                      )}
                    </div>
                    {firstReminderSent ? (
                      <div className="flex items-center gap-1.5">
                        <span
                          title={`1st reminder sent for ${latestMonth}`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Sent
                        </span>
                        {defaultReminderStep === 2 && latestCategory === 'reminder' && (
                          <button
                            type="button"
                            disabled={isReminderSaving}
                            onClick={() => void handleInlineReminder(stu, 2)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            2nd WA{allPhones.length > 1 ? ` ×${allPhones.length}` : ''}
                          </button>
                        )}
                      </div>
                    ) : showInlineReminder ? (
                      <button
                        type="button"
                        disabled={isReminderSaving}
                        onClick={() => void handleInlineReminder(stu, defaultReminderStep)}
                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-3 py-1 text-[11px] font-bold text-white disabled:opacity-50 ${
                          defaultReminderStep === 1
                            ? 'bg-amber-500 hover:bg-amber-600'
                            : 'bg-rose-600 hover:bg-rose-700'
                        }`}
                      >
                        {isReminderSaving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <MessageCircle className="h-3.5 w-3.5" />
                        )}
                        {defaultReminderStep === 1 ? '1st WA' : '2nd WA'}
                        {allPhones.length > 1 ? ` ×${allPhones.length}` : ''}
                      </button>
                    ) : (
                      waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WA
                        </a>
                      )
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setSelectedStudentId(stu.id)}
                      className="inline-flex min-h-[34px] flex-1 items-center justify-center rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-navy-900"
                    >
                      History
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(stu)}
                      className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-800"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={togglingId === stu.id}
                      onClick={() => void handleToggleStatus(stu)}
                      className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 ${
                        stu.status === 'active'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {stu.status === 'active' ? (
                        <>
                          <Archive className="h-3 w-3" />
                          Break
                        </>
                      ) : (
                        <>
                          <RotateCcw className="h-3 w-3" />
                          Reactivate
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-x-auto max-h-[68vh] md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-20 bg-slate-100 text-[10px] font-semibold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="sticky left-0 z-30 w-11 bg-slate-100 px-2.5 py-3 border-r border-slate-200 text-center">
                    No
                  </th>
                  <th className="sticky left-11 z-30 min-w-[180px] bg-slate-100 px-3 py-3 border-r border-slate-200">
                    Student Name
                  </th>
                  <th className="min-w-[130px] px-3 py-3 border-r border-slate-200">Parent Name</th>
                  <th className="min-w-[110px] px-3 py-3 border-r border-slate-200">Location</th>
                  <th className="min-w-[95px] px-3 py-3 border-r border-slate-200">Batch</th>
                  <th className="min-w-[70px] px-2.5 py-3 border-r border-slate-200 text-center">
                    Cutoff
                  </th>
                  <th className="min-w-[185px] px-3 py-3 border-r border-slate-200">
                    Phone (+ Alt)
                  </th>
                  <th className="min-w-[120px] px-2.5 py-3 border-r border-slate-200 text-center">
                    Actions
                  </th>
                  {visibleMonths.map((month) => (
                    <th
                      key={month}
                      className="min-w-[140px] px-2.5 py-3 border-r border-slate-200 text-center whitespace-nowrap bg-slate-100"
                    >
                      {month}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredStudents.map((stu, idx) => {
                  const waUrl = buildPawnWhatsAppUrl(
                    stu.phone,
                    stu.student_name,
                    stu.batch_label,
                    stu.parent_name,
                    latestMonth,
                  );
                  const rowPayments = paymentLookup.get(stu.id);
                  const allPhones = getAllStudentPhones(stu);
                  const altPhones = [stu.alt_phone_1, stu.alt_phone_2].filter(Boolean);
                  const latestText = rowPayments?.get(latestMonth)?.payment_text ?? '';
                  const latestCategory = classifyPawnPaymentStatus(latestText);
                  const firstReminderSent =
                    stu.status === 'active' &&
                    (latestCategory === 'reminder' || latestCategory === 'reminder_2nd');
                  const showInlineReminder =
                    stu.status === 'active' &&
                    latestCategory === 'unpaid' &&
                    allPhones.length > 0;
                  const latestCellKey = `${stu.id}||${latestMonth}`;
                  const isReminderSaving = savingCellKey === latestCellKey;

                  return (
                    <tr key={stu.id} className="group hover:bg-slate-50/70">
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 px-2.5 py-2 border-r border-slate-200 text-center text-[11px] text-slate-400 font-medium">
                        {idx + 1}
                      </td>
                      <td className="sticky left-11 z-10 bg-white group-hover:bg-slate-50 px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedStudentId(stu.id)}
                          title={`View details & payment history for ${stu.student_name}`}
                          className="text-left font-semibold text-navy-900 transition-colors hover:text-gold-700 hover:underline"
                        >
                          {stu.student_name}
                        </button>
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200 text-slate-600 whitespace-nowrap">
                        {stu.parent_name || '—'}
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200 text-slate-600 whitespace-nowrap">
                        {stu.location || '—'}
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                        {stu.batch_label ? (
                          <StatusBadge label={stu.batch_label} tone="slate" />
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-2.5 py-2 border-r border-slate-200 text-center text-slate-700 font-medium whitespace-nowrap">
                        {stu.cutoff_date || '—'}
                      </td>
                      <td className="px-3 py-2 border-r border-slate-200 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="text-navy-900 font-medium">{stu.phone || '—'}</span>
                          {firstReminderSent ? (
                            <>
                              <span
                                title={`1st reminder sent for ${latestMonth}`}
                                className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200"
                              >
                                <CheckCircle2 className="h-2.5 w-2.5" />
                                Sent
                              </span>
                              {defaultReminderStep === 2 && latestCategory === 'reminder' && (
                                <button
                                  type="button"
                                  disabled={isReminderSaving}
                                  onClick={() => void handleInlineReminder(stu, 2)}
                                  title={
                                    allPhones.length > 1
                                      ? `Send 2nd Reminder to all ${allPhones.length} numbers for ${latestMonth}`
                                      : `Send 2nd Reminder for ${latestMonth} & mark "2nd Reminder sent"`
                                  }
                                  className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-rose-700 transition-colors disabled:opacity-50"
                                >
                                  <MessageCircle className="h-2.5 w-2.5" />
                                  2nd WA{allPhones.length > 1 ? ` ×${allPhones.length}` : ''}
                                </button>
                              )}
                            </>
                          ) : showInlineReminder ? (
                            <button
                              type="button"
                              disabled={isReminderSaving}
                              onClick={() => void handleInlineReminder(stu, defaultReminderStep)}
                              title={
                                defaultReminderStep === 1
                                  ? `Send 1st Reminder for ${latestMonth} & mark "Reminder sent"`
                                  : `Send 2nd Reminder (Last Date) for ${latestMonth} & mark "2nd Reminder sent"`
                              }
                              className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold text-white transition-colors disabled:opacity-50 ${
                                defaultReminderStep === 1
                                  ? 'bg-amber-500 hover:bg-amber-600'
                                  : 'bg-rose-600 hover:bg-rose-700'
                              }`}
                            >
                              {isReminderSaving ? (
                                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                              ) : (
                                <MessageCircle className="h-2.5 w-2.5" />
                              )}
                              {defaultReminderStep === 1 ? '1st WA' : '2nd WA'}
                              {allPhones.length > 1 ? ` ×${allPhones.length}` : ''}
                            </button>
                          ) : (
                            waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noreferrer"
                                title={`Regular WhatsApp chat with ${stu.student_name}`}
                                className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-700 transition-colors"
                              >
                                <MessageCircle className="h-2.5 w-2.5" />
                                WA
                              </a>
                            )
                          )}
                        </div>
                        {altPhones.length > 0 && (
                          <div className="mt-0.5 text-[10px] text-slate-400">
                            Alt: {altPhones.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2 border-r border-slate-200 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(stu)}
                            title="Edit student"
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-navy-800 hover:bg-slate-100"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={togglingId === stu.id}
                            onClick={() => void handleToggleStatus(stu)}
                            title={
                              stu.status === 'active'
                                ? 'Move to Inactive (Taking Break)'
                                : 'Reactivate Student'
                            }
                            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold transition-colors disabled:opacity-50 ${
                              stu.status === 'active'
                                ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            {stu.status === 'active' ? (
                              <>
                                <Archive className="h-3 w-3" />
                                Break
                              </>
                            ) : (
                              <>
                                <RotateCcw className="h-3 w-3" />
                                Reactivate
                              </>
                            )}
                          </button>
                        </div>
                      </td>

                      {visibleMonths.map((month) => {
                        const cellKey = `${stu.id}||${month}`;
                        const isEditing =
                          editingCell?.studentId === stu.id && editingCell.monthLabel === month;
                        const payment = rowPayments?.get(month);
                        const rawText = payment?.payment_text ?? '';
                        const isSaving = savingCellKey === cellKey;
                        const isSaved = savedCellKey === cellKey;

                        if (isEditing) {
                          return (
                            <td
                              key={month}
                              className="p-1 border-r border-slate-200 bg-gold-50/70"
                            >
                              <input
                                ref={inputRef}
                                type="text"
                                value={cellDraft}
                                onChange={(e) => setCellDraft(e.target.value)}
                                onBlur={() => void commitEditCell()}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void commitEditCell();
                                  } else if (e.key === 'Escape') {
                                    setEditingCell(null);
                                  }
                                }}
                                placeholder="e.g. 1500(02.12.2026)"
                                className="w-full min-w-[128px] rounded border border-gold-500 bg-white px-2 py-1 text-[11px] text-navy-900 focus:outline-none focus:ring-2 focus:ring-gold-400/50"
                              />
                            </td>
                          );
                        }

                        return (
                          <td
                            key={month}
                            onClick={() => startEditCell(stu.id, month)}
                            title={
                              rawText
                                ? `${rawText}\nClick to edit`
                                : `Click to record ${month} payment`
                            }
                            className={`relative cursor-pointer px-2.5 py-2 border-r border-slate-200 text-[11px] text-center whitespace-nowrap transition-colors ${getPawnCellTone(rawText)}`}
                          >
                            <span className="block truncate max-w-[140px]">
                              {rawText || '—'}
                            </span>
                            {isSaving && (
                              <Loader2 className="absolute right-1 top-1 h-2.5 w-2.5 animate-spin text-navy-600" />
                            )}
                            {!isSaving && isSaved && (
                              <Check className="absolute right-1 top-1 h-3 w-3 text-emerald-600" />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
            <span>
              Showing <strong>{filteredStudents.length}</strong> of{' '}
              <strong>{tabStudents.length}</strong>{' '}
              {activeTab === 'active' ? 'active' : 'inactive'} student
              {tabStudents.length === 1 ? '' : 's'} ·{' '}
              <strong>{visibleMonths.length}</strong> of {allMonthsSorted.length} months
            </span>
            <div className="flex flex-wrap items-center gap-3 text-[10px]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-200" /> Paid
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-200" /> paid? / Reminder
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-rose-200" /> 2nd Reminder / Unpaid
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-200" /> Break
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Pawn Batch Student Modal */}
      <Modal
        open={showStudentModal}
        onClose={() => {
          if (!savingStudent) {
            setShowStudentModal(false);
            setEditingStudent(null);
            setModalError(null);
          }
        }}
        title={editingStudent ? 'Edit Pawn Batch Student' : 'Add Pawn Batch Student'}
        subtitle="Stored strictly in pawn_batch_students (does not affect main Students or Batches)."
        size="lg"
      >
        <form onSubmit={(e) => void handleSaveStudent(e)} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label-text">Student Name *</label>
            <input
              required
              value={form.student_name}
              onChange={(e) => setForm({ ...form, student_name: e.target.value })}
              className="input-field"
              placeholder="e.g. Aarav Kumar"
            />
          </div>
          <div>
            <label className="label-text">Parent Name</label>
            <input
              value={form.parent_name}
              onChange={(e) => setForm({ ...form, parent_name: e.target.value })}
              className="input-field"
              placeholder="Optional"
            />
          </div>
          <div>
            <label className="label-text">Location</label>
            <input
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              className="input-field"
              placeholder="e.g. Coimbatore"
            />
          </div>
          <div>
            <label className="label-text">Batch Label</label>
            <input
              list="pawn-batch-label-options"
              value={form.batch_label}
              onChange={(e) => setForm({ ...form, batch_label: e.target.value })}
              className="input-field"
              placeholder="e.g. Pawn 1, Knight 1, Queen"
            />
            <datalist id="pawn-batch-label-options">
              {batchOptions.map((label) => (
                <option key={label} value={label} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="label-text">Cutoff Date</label>
            <input
              value={form.cutoff_date}
              onChange={(e) => setForm({ ...form, cutoff_date: e.target.value })}
              className="input-field"
              placeholder="e.g. 1st, 10th"
            />
          </div>
          <div>
            <label className="label-text">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as PawnBatchStatus })}
              className="input-field"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive (Taking Break)</option>
            </select>
          </div>
          <div>
            <label className="label-text">Phone / WhatsApp</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="input-field"
              placeholder="e.g. 9876543210"
            />
          </div>
          <div>
            <label className="label-text">Alt Phone 1</label>
            <input
              value={form.alt_phone_1}
              onChange={(e) => setForm({ ...form, alt_phone_1: e.target.value })}
              className="input-field"
              placeholder="Optional"
            />
          </div>
          <div>
            <label className="label-text">Alt Phone 2</label>
            <input
              value={form.alt_phone_2}
              onChange={(e) => setForm({ ...form, alt_phone_2: e.target.value })}
              className="input-field"
              placeholder="Optional"
            />
          </div>

          {modalError && (
            <div className="sm:col-span-2 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{modalError}</span>
            </div>
          )}

          <div className="sm:col-span-2 flex justify-end gap-2.5 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={savingStudent}
              onClick={() => {
                setShowStudentModal(false);
                setEditingStudent(null);
                setModalError(null);
              }}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={savingStudent} className="btn-gold">
              {savingStudent ? 'Saving…' : editingStudent ? 'Save Changes' : 'Add Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Month Column Modal */}
      <Modal
        open={showAddMonth}
        onClose={() => setShowAddMonth(false)}
        title="Add Payment Month Column"
        subtitle="Add a new month (e.g. January 2027) to track fees in the grid."
      >
        <form onSubmit={handleAddMonth} className="space-y-4">
          <div>
            <label className="label-text">Month &amp; Year *</label>
            <input
              required
              value={newMonthInput}
              onChange={(e) => setNewMonthInput(e.target.value)}
              className="input-field"
              placeholder="e.g. January 2027"
            />
          </div>
          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => setShowAddMonth(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-gold">
              Add Column
            </button>
          </div>
        </form>
      </Modal>

      {/* Student Details Slide-over Drawer */}
      <PawnBatchStudentDrawer
        student={selectedStudent}
        paymentsByMonth={selectedStudent ? paymentLookup.get(selectedStudent.id) : undefined}
        allMonthsSorted={allMonthsSorted}
        savingCellKey={savingCellKey}
        savedCellKey={savedCellKey}
        togglingStatus={Boolean(selectedStudent && togglingId === selectedStudent.id)}
        onClose={() => setSelectedStudentId(null)}
        onEditStudent={(stu) => openEditModal(stu)}
        onToggleStatus={(stu) => void handleToggleStatus(stu)}
        onSavePayment={async (studentId, monthLabel, rawText) => {
          await savePaymentCell(studentId, monthLabel, rawText);
        }}
        onEnsureMonth={ensureMonthColumn}
      />

      {/* 1st / 2nd Reminder Queue Modal (supports all students or single multi-number student) */}
      <PawnFirstReminderQueueModal
        open={showReminderQueue}
        monthLabel={effectiveQueueMonth}
        monthOptions={reminderQueueMonthOptions}
        onChangeMonth={setQueueMonth}
        pendingStudents={activeQueueStudents}
        step={queueStep}
        singleStudentMode={Boolean(singleQueueStudentId)}
        onClose={() => {
          setShowReminderQueue(false);
          setSingleQueueStudentId(null);
          setQueueStep(1);
        }}
        onMarkSent={handleMarkQueueReminderSent}
      />

      {/* Import Pawn CSV Modal */}
      <ImportPawnCsvModal
        open={showImport}
        isLiveMode={isLiveMode}
        existingStudents={students}
        onClose={() => setShowImport(false)}
        onImported={(summary, demoData) => {
          if (demoData) {
            persistDemo(demoData.students, demoData.payments);
          } else {
            void loadData();
          }
          showSuccess(summary);
        }}
      />
    </div>
  );
}
