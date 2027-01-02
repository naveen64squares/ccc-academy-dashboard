import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  INITIAL_ATTENDANCE,
  INITIAL_BATCHES,
  INITIAL_COACHES,
  INITIAL_FEE_PLANS,
  INITIAL_HOMEWORK,
  INITIAL_LEADS,
  INITIAL_PAYMENTS,
  INITIAL_PUZZLES,
  INITIAL_STUDENTS,
} from '../data/mockData';
import { CURRENCY_TO_INR, sortCoachesAlpha } from '../lib/format';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import type {
  AttendanceLog,
  Batch,
  Coach,
  FeePlan,
  HomeworkPuzzle,
  HomeworkPuzzleStatus,
  HomeworkStatus,
  HomeworkSubmission,
  InvoiceRecord,
  Lead,
  LeadStage,
  Payment,
  PaymentMode,
  Puzzle,
  Student,
} from '../types/database';

interface AcademySettings {
  academyName: string;
  domain: string;
  supportEmail: string;
  defaultTimezone: string;
  baseCurrency: 'INR';
  lowBalanceThreshold: number;
}

interface AcademyDataContextValue {
  students: Student[];
  coaches: Coach[];
  batches: Batch[];
  feePlans: FeePlan[];
  attendance: AttendanceLog[];
  payments: Payment[];
  invoices: InvoiceRecord[];
  invoicesError: string | null;
  homework: HomeworkSubmission[];
  homeworkPuzzles: HomeworkPuzzle[];
  homeworkPuzzlesError: string | null;
  leads: Lead[];
  leadsError: string | null;
  puzzles: Puzzle[];
  completedPuzzleIds: string[];
  settings: AcademySettings;
  isLiveMode: boolean;
  loadingCoaches: boolean;
  coachesError: string | null;
  loadingStudents: boolean;
  studentsError: string | null;
  refreshCoaches: () => Promise<void>;
  refreshStudents: () => Promise<void>;
  refreshHomeworkPuzzles: () => Promise<void>;
  assignHomeworkPuzzles: (
    items: Array<
      Omit<HomeworkPuzzle, 'id' | 'created_at' | 'updated_at' | 'attempts' | 'solved_at' | 'status'>
    >,
  ) => Promise<{ error: string | null; count: number }>;
  updateHomeworkPuzzleProgress: (
    id: string,
    patch: { status?: HomeworkPuzzleStatus; attempts?: number; solved_at?: string | null },
  ) => Promise<{ error: string | null }>;
  deleteHomeworkPuzzle: (id: string) => Promise<{ error: string | null }>;
  addStudent: (student: Omit<Student, 'id' | 'student_code'>) => Promise<{ error: string | null }>;
  updateStudent: (
    id: string,
    patch: Partial<Omit<Student, 'id' | 'student_code'>>,
  ) => Promise<{ error: string | null }>;
  updateStudentStatus: (id: string, status: Student['status']) => void;
  adjustStudentBalance: (id: string, delta: number) => void;
  addCoach: (coach: Omit<Coach, 'id' | 'created_at'>) => Promise<{ error: string | null }>;
  toggleCoachActive: (id: string) => Promise<{ error: string | null }>;
  deleteCoach: (coachId: string, reassignToCoachId?: string) => Promise<{ error: string | null }>;
  addBatch: (batch: Omit<Batch, 'id' | 'enrolled_count'>) => void;
  logAttendance: (entry: Omit<AttendanceLog, 'id' | 'created_at'>) => void;
  logBulkAttendance: (
    entries: Array<Omit<AttendanceLog, 'id' | 'created_at'>>,
  ) => Promise<{ error: string | null }>;
  importAttendanceLogs: (
    entries: Array<Omit<AttendanceLog, 'id' | 'created_at'>>,
  ) => Promise<{ error: string | null; insertedCount: number }>;
  bulkCreateStudentsForImport: (
    drafts: Array<{
      full_name: string;
      assigned_coach_id: string | null;
      country: string;
      timezone: string;
      currency: Student['currency'];
      class_type: Student['class_type'];
    }>,
  ) => Promise<{
    error: string | null;
    idByNormalizedName: Map<string, string>;
    createdCount: number;
  }>;
  updateAttendanceLog: (
    id: string,
    patch: {
      session_date: string;
      session_time?: string | null;
      batch_id: string | null;
      coach_id: string | null;
      status: AttendanceLog['status'];
      classes_deducted: number;
      coach_fee?: number;
      notes: string | null;
    },
  ) => Promise<{ error: string | null }>;
  updateAttendanceCoachFee: (id: string, coachFee: number) => Promise<{ error: string | null }>;
  deleteAttendanceLog: (id: string) => Promise<{ error: string | null }>;
  recordPayment: (
    payment: Omit<Payment, 'id' | 'created_at' | 'inr_equivalent' | 'receipt_ref'> & {
      inr_equivalent?: number;
    },
  ) => void;
  markPaymentPaid: (id: string) => void;
  refreshInvoices: () => Promise<void>;
  createInvoice: (
    draft: Omit<
      InvoiceRecord,
      'id' | 'created_at' | 'updated_at' | 'paid_at' | 'payment_mode' | 'transaction_ref' | 'created_by'
    >,
  ) => Promise<{ error: string | null; invoice: InvoiceRecord | null; alreadyExists?: boolean }>;
  markInvoiceSent: (id: string) => Promise<{ error: string | null }>;
  markInvoicePaid: (
    id: string,
    details: { paid_at: string; payment_mode: PaymentMode; transaction_ref?: string | null },
  ) => Promise<{ error: string | null }>;
  updateInvoice: (
    id: string,
    patch: {
      currency: InvoiceRecord['currency'];
      subtotal: number;
      discount_percent: number;
      discount_amount: number;
      total_amount: number;
      inr_equivalent: number;
      issued_date: string;
      due_date: string;
      notes: string | null;
    },
  ) => Promise<{ error: string | null }>;
  submitHomework: (hw: Omit<HomeworkSubmission, 'id' | 'submitted_at' | 'status'>) => void;
  reviewHomework: (id: string, status: HomeworkStatus, feedback: string) => void;
  addLead: (lead: Omit<Lead, 'id' | 'created_at'>) => Promise<{ error: string | null }>;
  updateLeadStage: (id: string, stage: LeadStage) => Promise<{ error: string | null }>;
  assignLeadCoach: (
    id: string,
    coachId: string | null,
    nextStage?: LeadStage,
  ) => Promise<{ error: string | null }>;
  convertLeadToStudent: (
    leadId: string,
    studentData: Omit<Student, 'id' | 'student_code'>,
  ) => string;
  addPuzzles: (items: Array<Omit<Puzzle, 'id' | 'created_at'>>) => Promise<number>;
  markPuzzleCompleted: (puzzleId: string) => void;
  updateSettings: (partial: Partial<AcademySettings>) => void;
}

const AcademyDataContext = createContext<AcademyDataContextValue | undefined>(undefined);

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function AcademyDataProvider({ children }: { children: React.ReactNode }) {
  const { isDemoMode, user } = useAuth();
  const isLiveMode = !isDemoMode && isSupabaseConfigured && Boolean(supabase);

  const [students, setStudents] = useState<Student[]>(() => (isLiveMode ? [] : INITIAL_STUDENTS));
  const [coaches, setCoaches] = useState<Coach[]>(() =>
    isLiveMode ? [] : sortCoachesAlpha(INITIAL_COACHES),
  );
  const [batches, setBatches] = useState<Batch[]>(() => (isLiveMode ? [] : INITIAL_BATCHES));
  const [feePlans, setFeePlans] = useState<FeePlan[]>(() => (isLiveMode ? [] : INITIAL_FEE_PLANS));
  const [attendance, setAttendance] = useState<AttendanceLog[]>(() =>
    isLiveMode ? [] : INITIAL_ATTENDANCE,
  );
  const [payments, setPayments] = useState<Payment[]>(() => (isLiveMode ? [] : INITIAL_PAYMENTS));
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);
  const [homework, setHomework] = useState<HomeworkSubmission[]>(() =>
    isLiveMode ? [] : INITIAL_HOMEWORK,
  );
  const [homeworkPuzzles, setHomeworkPuzzles] = useState<HomeworkPuzzle[]>([]);
  const [homeworkPuzzlesError, setHomeworkPuzzlesError] = useState<string | null>(null);
  const [leads, setLeads] = useState<Lead[]>(() => (isLiveMode ? [] : INITIAL_LEADS));
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const [puzzles, setPuzzles] = useState<Puzzle[]>(() => (isLiveMode ? [] : INITIAL_PUZZLES));
  const [completedPuzzleIds, setCompletedPuzzleIds] = useState<string[]>(() =>
    isLiveMode ? [] : ['puz-1'],
  );
  const [loadingCoaches, setLoadingCoaches] = useState<boolean>(false);
  const [coachesError, setCoachesError] = useState<string | null>(null);
  const [loadingStudents, setLoadingStudents] = useState<boolean>(false);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AcademySettings>({
    academyName: 'Coimbatore Chess Centre',
    domain: 'coimbatorechesscentre.com',
    supportEmail: 'hello@coimbatorechesscentre.com',
    defaultTimezone: 'Asia/Kolkata',
    baseCurrency: 'INR',
    lowBalanceThreshold: 2,
  });

  const refreshCoaches = useCallback(async () => {
    const client = supabase;
    if (!isLiveMode || !client) {
      setCoaches(sortCoachesAlpha(INITIAL_COACHES));
      setCoachesError(null);
      return;
    }

    setLoadingCoaches(true);
    setCoachesError(null);
    const { data, error } = await client
      .from('coaches')
      .select('*')
      .order('created_at', { ascending: false });
    setLoadingCoaches(false);

    if (error) {
      // Never fall back to mock data when Supabase Live returns an error
      setCoachesError(error.message);
      setCoaches([]);
      return;
    }
    setCoaches(sortCoachesAlpha((data as Coach[]) ?? []));
  }, [isLiveMode]);

  useEffect(() => {
    const client = supabase;
    if (!isLiveMode || !client) {
      setStudents(INITIAL_STUDENTS);
      setCoaches(sortCoachesAlpha(INITIAL_COACHES));
      setBatches(INITIAL_BATCHES);
      setFeePlans(INITIAL_FEE_PLANS);
      setAttendance(INITIAL_ATTENDANCE);
      setPayments(INITIAL_PAYMENTS);
      setHomework(INITIAL_HOMEWORK);
      setLeads(INITIAL_LEADS);
      setLeadsError(null);
      setPuzzles(INITIAL_PUZZLES);
      setCompletedPuzzleIds(['puz-1']);
      setCoachesError(null);
      setLoadingCoaches(false);
      setStudentsError(null);
      setLoadingStudents(false);
      return;
    }

    if (!user) {
      setStudents([]);
      setCoaches([]);
      setBatches([]);
      setFeePlans([]);
      setAttendance([]);
      setPayments([]);
      setInvoices([]);
      setInvoicesError(null);
      setHomework([]);
      setHomeworkPuzzles([]);
      setHomeworkPuzzlesError(null);
      setLeads([]);
      setLeadsError(null);
      setPuzzles([]);
      setCompletedPuzzleIds([]);
      setStudentsError(null);
      setLoadingStudents(false);
      return;
    }

    let active = true;
    const loadAllFromSupabase = async () => {
      setLoadingCoaches(true);
      setCoachesError(null);
      setLoadingStudents(true);
      setStudentsError(null);

      const [
        coachesRes,
        studentsRes,
        batchesRes,
        feePlansRes,
        attendanceRes,
        paymentsRes,
        invoicesRes,
        homeworkRes,
        homeworkPuzzlesRes,
        leadsRes,
        puzzlesRes,
      ] = await Promise.all([
        client.from('coaches').select('*').order('created_at', { ascending: false }),
        client.from('students').select('*').order('created_at', { ascending: false }),
        client.from('batches').select('*').order('created_at', { ascending: false }),
        client.from('fee_plans').select('*').order('name', { ascending: true }),
        client.from('attendance_logs').select('*').order('session_date', { ascending: false }),
        client.from('payments').select('*').order('created_at', { ascending: false }),
        client.from('invoices').select('*').order('created_at', { ascending: false }),
        client.from('homework_submissions').select('*').order('submitted_at', { ascending: false }),
        client.from('homework_puzzles').select('*').order('created_at', { ascending: false }),
        client.from('leads').select('*').order('created_at', { ascending: false }),
        client.from('puzzles').select('*').order('created_at', { ascending: false }),
      ]);

      if (!active) return;

      setLoadingCoaches(false);
      if (coachesRes.error) {
        console.error('[Supabase] Failed to fetch coaches:', coachesRes.error);
        setCoachesError(coachesRes.error.message);
        setCoaches([]);
      } else {
        setCoaches(sortCoachesAlpha((coachesRes.data as Coach[]) ?? []));
      }

      setLoadingStudents(false);
      if (studentsRes.error) {
        console.error('[Supabase] Failed to fetch students:', studentsRes.error);
        setStudentsError(studentsRes.error.message);
        setStudents([]);
      } else {
        setStudents((studentsRes.data as Student[]) ?? []);
      }
      setBatches(
        ((batchesRes.data as Array<Omit<Batch, 'enrolled_count'>>) ?? []).map((b) => ({
          ...b,
          enrolled_count: 0,
        })),
      );
      setFeePlans((feePlansRes.data as FeePlan[]) ?? []);
      setAttendance((attendanceRes.data as AttendanceLog[]) ?? []);
      setPayments((paymentsRes.data as Payment[]) ?? []);
      if (invoicesRes.error) {
        console.warn('[Supabase] invoices fetch:', invoicesRes.error.message);
        setInvoicesError(invoicesRes.error.message);
        setInvoices([]);
      } else {
        setInvoicesError(null);
        setInvoices((invoicesRes.data as InvoiceRecord[]) ?? []);
      }
      setHomework((homeworkRes.data as HomeworkSubmission[]) ?? []);
      if (homeworkPuzzlesRes.error) {
        console.warn('[Supabase] homework_puzzles fetch:', homeworkPuzzlesRes.error.message);
        setHomeworkPuzzlesError(homeworkPuzzlesRes.error.message);
        setHomeworkPuzzles([]);
      } else {
        setHomeworkPuzzlesError(null);
        setHomeworkPuzzles((homeworkPuzzlesRes.data as HomeworkPuzzle[]) ?? []);
      }
      if (leadsRes.error) {
        console.error('[Supabase] Failed to fetch leads:', leadsRes.error);
        setLeadsError(leadsRes.error.message);
        setLeads([]);
      } else {
        setLeadsError(null);
        setLeads((leadsRes.data as Lead[]) ?? []);
      }
      setPuzzles((puzzlesRes.data as Puzzle[]) ?? []);
    };

    void loadAllFromSupabase();

    return () => {
      active = false;
    };
  }, [isLiveMode, user?.id]);

  const refreshStudents = useCallback(async () => {
    const client = supabase;
    if (!isLiveMode || !client) {
      setStudents(INITIAL_STUDENTS);
      setStudentsError(null);
      return;
    }
    setLoadingStudents(true);
    setStudentsError(null);
    const { data, error } = await client
      .from('students')
      .select('*')
      .order('created_at', { ascending: false });
    setLoadingStudents(false);

    if (error) {
      console.error('[Supabase] Failed to fetch students:', error);
      setStudentsError(error.message);
      setStudents([]);
      return;
    }
    setStudents((data as Student[]) ?? []);
  }, [isLiveMode]);

  // Auto-refresh students when the Gemini AI Command Agent creates a student
  useEffect(() => {
    if (!isLiveMode || !user) return;
    const handleStudentsUpdated = () => {
      void refreshStudents();
    };
    window.addEventListener('ccc:students-data-updated', handleStudentsUpdated);
    return () => window.removeEventListener('ccc:students-data-updated', handleStudentsUpdated);
  }, [isLiveMode, user, refreshStudents]);

  const generateNextStudentCode = () => {
    const maxExisting = students.reduce((max, s) => {
      const m = s.student_code?.match(/CCC-\d{4}-(\d+)/);
      const n = m ? Number(m[1]) : 0;
      return n > max ? n : max;
    }, 0);
    return `CCC-${new Date().getFullYear()}-${String(maxExisting + 1).padStart(3, '0')}`;
  };

  const addStudent = async (
    student: Omit<Student, 'id' | 'student_code'>,
  ): Promise<{ error: string | null }> => {
    const code = generateNextStudentCode();
    const client = supabase;
    if (isLiveMode && client) {
      const insertPayload = {
        student_code: code,
        full_name: student.full_name.trim(),
        email: student.email?.trim() || null,
        phone: student.phone?.trim() || null,
        parent_name: student.parent_name?.trim() || null,
        parent_email: student.parent_email?.trim() || null,
        parent_phone: student.parent_phone?.trim() || null,
        batch_start_date: student.batch_start_date?.trim() || null,
        package_size:
          student.package_size && Number.isFinite(Number(student.package_size)) && Number(student.package_size) > 0
            ? Math.round(Number(student.package_size))
            : 8,
        country: student.country.trim() || 'India',
        timezone: student.timezone || 'Asia/Kolkata',
        currency: student.currency || 'INR',
        age: student.age ?? null,
        fide_or_lichess_rating: student.fide_or_lichess_rating ?? null,
        assigned_coach_id: student.assigned_coach_id || null,
        primary_batch_id: student.primary_batch_id || null,
        class_type: student.class_type,
        fee_plan_id: student.fee_plan_id || null,
        fee_plan: student.fee_plan,
        balance_classes: Number.isFinite(student.balance_classes) ? student.balance_classes : 0,
        status: student.status || 'active',
        joined_at: student.joined_at || new Date().toISOString().slice(0, 10),
        notes: student.notes?.trim() || null,
      };

      const { error } = await client.from('students').insert([insertPayload]).select('*').single();
      if (error) {
        console.error('[Supabase] Failed to insert student:', error, insertPayload);
        return { error: `${error.message}${error.details ? ` (${error.details})` : ''}` };
      }
      await refreshStudents();
      return { error: null };
    }

    setStudents((prev) => [{ ...student, id: uid('stu'), student_code: code }, ...prev]);
    return { error: null };
  };

  const updateStudent = async (
    id: string,
    patch: Partial<Omit<Student, 'id' | 'student_code'>>,
  ): Promise<{ error: string | null }> => {
    const client = supabase;
    if (isLiveMode && client) {
      const payload: Record<string, unknown> = { ...patch };
      if ('email' in payload) {
        payload.email =
          typeof payload.email === 'string' && payload.email.trim()
            ? payload.email.trim()
            : null;
      }
      if ('phone' in payload) {
        payload.phone =
          typeof payload.phone === 'string' && payload.phone.trim()
            ? payload.phone.trim()
            : null;
      }
      if ('parent_email' in payload) {
        payload.parent_email =
          typeof payload.parent_email === 'string' && payload.parent_email.trim()
            ? payload.parent_email.trim()
            : null;
      }
      if ('parent_phone' in payload) {
        payload.parent_phone =
          typeof payload.parent_phone === 'string' && payload.parent_phone.trim()
            ? payload.parent_phone.trim()
            : null;
      }
      if ('batch_start_date' in payload) {
        payload.batch_start_date =
          typeof payload.batch_start_date === 'string' && payload.batch_start_date.trim()
            ? payload.batch_start_date.trim()
            : null;
      }
      if ('package_size' in payload) {
        const parsedPkg = Number(payload.package_size);
        payload.package_size =
          Number.isFinite(parsedPkg) && parsedPkg > 0 ? Math.round(parsedPkg) : 8;
      }
      if ('parent_name' in payload) {
        payload.parent_name =
          typeof payload.parent_name === 'string' && payload.parent_name.trim()
            ? payload.parent_name.trim()
            : null;
      }
      if ('assigned_coach_id' in payload) {
        payload.assigned_coach_id = payload.assigned_coach_id || null;
      }
      if ('primary_batch_id' in payload) {
        payload.primary_batch_id = payload.primary_batch_id || null;
      }
      if ('fee_plan_id' in payload) {
        payload.fee_plan_id = payload.fee_plan_id || null;
      }

      const { data: updatedStu, error } = await client
        .from('students')
        .update(payload)
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        console.error('[Supabase] Failed to update student:', error, payload);
        return { error: `${error.message}${error.details ? ` (${error.details})` : ''}` };
      }
      if (updatedStu) {
        setStudents((prev) => prev.map((s) => (s.id === id ? (updatedStu as Student) : s)));
      }
      await refreshStudents();
      return { error: null };
    }

    setStudents((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    return { error: null };
  };

  const updateStudentStatus = (id: string, status: Student['status']) => {
    if (isLiveMode && supabase) {
      void supabase.from('students').update({ status }).eq('id', id);
    }
    setStudents((prev) => prev.map((s) => (s.id === id ? { ...s, status } : s)));
  };

  const adjustStudentBalance = (id: string, delta: number) => {
    const target = students.find((s) => s.id === id);
    if (isLiveMode && supabase && target) {
      void supabase
        .from('students')
        .update({ balance_classes: target.balance_classes + delta })
        .eq('id', id);
    }
    setStudents((prev) =>
      prev.map((s) => (s.id === id ? { ...s, balance_classes: s.balance_classes + delta } : s)),
    );
  };

  const addCoach = async (
    coach: Omit<Coach, 'id' | 'created_at'>,
  ): Promise<{ error: string | null }> => {
    const client = supabase;
    if (isLiveMode && client) {
      const { error } = await client.from('coaches').insert([
        {
          name: coach.name,
          title: coach.title,
          email: coach.email,
          phone: coach.phone ?? null,
          fide_rating: coach.fide_rating ?? null,
          specialization: coach.specialization,
          timezone: coach.timezone,
          rate_type: coach.rate_type,
          hourly_or_monthly_rate: coach.hourly_or_monthly_rate,
          currency: coach.currency,
          max_students: coach.max_students && coach.max_students > 0 ? coach.max_students : 100,
          active: coach.active,
        },
      ]);
      if (error) {
        return { error: error.message };
      }
      await refreshCoaches();
      return { error: null };
    }

    setCoaches((prev) =>
      sortCoachesAlpha([{ ...coach, id: uid('coach'), created_at: new Date().toISOString() }, ...prev]),
    );
    return { error: null };
  };

  const toggleCoachActive = async (id: string): Promise<{ error: string | null }> => {
    const target = coaches.find((c) => c.id === id);
    if (!target) return { error: 'Coach not found.' };

    const client = supabase;
    if (isLiveMode && client) {
      const { error } = await client
        .from('coaches')
        .update({ active: !target.active })
        .eq('id', id);
      if (error) {
        return { error: error.message };
      }
      await refreshCoaches();
      return { error: null };
    }

    setCoaches((prev) => prev.map((c) => (c.id === id ? { ...c, active: !c.active } : c)));
    return { error: null };
  };

  const deleteCoach = async (
    coachId: string,
    reassignToCoachId?: string,
  ): Promise<{ error: string | null }> => {
    const nextCoachId =
      reassignToCoachId && reassignToCoachId.trim() ? reassignToCoachId.trim() : null;

    const client = supabase;
    if (isLiveMode && client) {
      if (nextCoachId) {
        const [stuRes, batchRes, leadRes] = await Promise.all([
          client
            .from('students')
            .update({ assigned_coach_id: nextCoachId })
            .eq('assigned_coach_id', coachId),
          client.from('batches').update({ coach_id: nextCoachId }).eq('coach_id', coachId),
          client
            .from('leads')
            .update({ assigned_coach_id: nextCoachId })
            .eq('assigned_coach_id', coachId),
        ]);
        const fkErr = stuRes.error ?? batchRes.error ?? leadRes.error;
        if (fkErr) {
          return { error: `Failed to reassign records before deleting coach: ${fkErr.message}` };
        }
      }

      const { error: deleteError } = await client.from('coaches').delete().eq('id', coachId);
      if (deleteError) {
        // Do NOT remove from local React state when Supabase DELETE fails
        return { error: deleteError.message };
      }

      // Only update local state and re-fetch after Supabase DELETE succeeds
      setStudents((prev) =>
        prev.map((s) =>
          s.assigned_coach_id === coachId ? { ...s, assigned_coach_id: nextCoachId } : s,
        ),
      );
      setBatches((prev) =>
        prev.map((b) => (b.coach_id === coachId ? { ...b, coach_id: nextCoachId } : b)),
      );
      setLeads((prev) =>
        prev.map((l) =>
          l.assigned_coach_id === coachId ? { ...l, assigned_coach_id: nextCoachId } : l,
        ),
      );
      await refreshCoaches();
      return { error: null };
    }

    // Demo mode fallback
    setStudents((prev) =>
      prev.map((s) =>
        s.assigned_coach_id === coachId ? { ...s, assigned_coach_id: nextCoachId } : s,
      ),
    );
    setBatches((prev) =>
      prev.map((b) => (b.coach_id === coachId ? { ...b, coach_id: nextCoachId } : b)),
    );
    setLeads((prev) =>
      prev.map((l) =>
        l.assigned_coach_id === coachId ? { ...l, assigned_coach_id: nextCoachId } : l,
      ),
    );
    setCoaches((prev) => prev.filter((c) => c.id !== coachId));
    return { error: null };
  };

  const addBatch = (batch: Omit<Batch, 'id' | 'enrolled_count'>) => {
    setBatches((prev) => [{ ...batch, id: uid('batch'), enrolled_count: 0 }, ...prev]);
  };

  const logAttendance = (entry: Omit<AttendanceLog, 'id' | 'created_at'>) => {
    const created: AttendanceLog = {
      ...entry,
      id: uid('att'),
      created_at: new Date().toISOString(),
    };
    setAttendance((prev) => [created, ...prev]);

    // Allow negative balance so overdue renewals are highlighted immediately
    if (entry.classes_deducted !== 0) {
      setStudents((prev) =>
        prev.map((s) =>
          s.id === entry.student_id
            ? { ...s, balance_classes: s.balance_classes - entry.classes_deducted }
            : s,
        ),
      );
    }
  };

  const logBulkAttendance = async (
    entries: Array<Omit<AttendanceLog, 'id' | 'created_at'>>,
  ): Promise<{ error: string | null }> => {
    if (entries.length === 0) return { error: null };

    const now = new Date().toISOString();
    const actorId = user?.id ?? null;
    const balanceDeltas = new Map<string, number>();

    const toInsert: Array<Omit<AttendanceLog, 'id' | 'created_at'>> = [];
    const toUpdate: Array<{ id: string; entry: Omit<AttendanceLog, 'id' | 'created_at'>; delta: number }> = [];

    for (const entry of entries) {
      const existing = attendance.find(
        (l) => l.student_id === entry.student_id && l.session_date === entry.session_date,
      );
      if (existing) {
        const delta = entry.classes_deducted - existing.classes_deducted;
        toUpdate.push({ id: existing.id, entry, delta });
        if (delta !== 0) {
          balanceDeltas.set(entry.student_id, (balanceDeltas.get(entry.student_id) ?? 0) + delta);
        }
      } else {
        toInsert.push(entry);
        if (entry.classes_deducted !== 0) {
          balanceDeltas.set(
            entry.student_id,
            (balanceDeltas.get(entry.student_id) ?? 0) + entry.classes_deducted,
          );
        }
      }
    }

    const client = supabase;
    if (isLiveMode && client) {
      if (toInsert.length > 0) {
        const { error: insertErr } = await client.from('attendance_logs').insert(
          toInsert.map((e) => ({
            student_id: e.student_id,
            coach_id: e.coach_id || null,
            batch_id: e.batch_id || null,
            session_date: e.session_date,
            session_time: e.session_time?.trim() || null,
            status: e.status,
            classes_deducted: e.classes_deducted,
            notes: e.notes ?? null,
            recorded_by: actorId,
            updated_by: actorId,
          })),
        );
        if (insertErr) {
          console.error('[Supabase] Failed to insert attendance:', insertErr);
          return { error: insertErr.message };
        }
      }

      for (const u of toUpdate) {
        const { error: updErr } = await client
          .from('attendance_logs')
          .update({
            session_time: u.entry.session_time?.trim() || null,
            status: u.entry.status,
            classes_deducted: u.entry.classes_deducted,
            notes: u.entry.notes ?? null,
            updated_by: actorId,
            updated_at: now,
          })
          .eq('id', u.id);
        if (updErr) {
          console.error('[Supabase] Failed to update attendance:', updErr);
          return { error: updErr.message };
        }
      }

      const [attRes, stuRes] = await Promise.all([
        client.from('attendance_logs').select('*').order('session_date', { ascending: false }),
        client.from('students').select('*').order('created_at', { ascending: false }),
      ]);
      if (attRes.data) setAttendance(attRes.data as AttendanceLog[]);
      if (stuRes.data) setStudents(stuRes.data as Student[]);
      return { error: null };
    }

    // Demo mode state update (no double-deduction: only apply delta)
    setAttendance((prev) => {
      const next = [...prev];
      const newLogs: AttendanceLog[] = [];

      for (const entry of entries) {
        const existingIdx = next.findIndex(
          (l) => l.student_id === entry.student_id && l.session_date === entry.session_date,
        );
        if (existingIdx >= 0) {
          next[existingIdx] = {
            ...next[existingIdx],
            session_time: entry.session_time?.trim() || null,
            status: entry.status,
            classes_deducted: entry.classes_deducted,
            notes: entry.notes ?? null,
            updated_by: actorId,
            updated_at: now,
          };
        } else {
          newLogs.push({
            ...entry,
            session_time: entry.session_time?.trim() || null,
            id: uid('att'),
            recorded_by: actorId,
            updated_by: actorId,
            created_at: now,
            updated_at: now,
          });
        }
      }

      return [...newLogs, ...next];
    });

    if (balanceDeltas.size > 0) {
      setStudents((prev) =>
        prev.map((s) => {
          const delta = balanceDeltas.get(s.id);
          return delta ? { ...s, balance_classes: s.balance_classes - delta } : s;
        }),
      );
    }

    return { error: null };
  };

  const importAttendanceLogs = async (
    entries: Array<Omit<AttendanceLog, 'id' | 'created_at'>>,
  ): Promise<{ error: string | null; insertedCount: number }> => {
    if (entries.length === 0) return { error: null, insertedCount: 0 };

    const now = new Date().toISOString();
    const actorId = user?.id ?? null;
    const client = supabase;

    if (isLiveMode && client) {
      const payload = entries.map((e) => ({
        student_id: e.student_id,
        coach_id: e.coach_id || null,
        batch_id: e.batch_id || null,
        session_date: e.session_date,
        session_time: e.session_time?.trim() || null,
        status: e.status,
        classes_deducted: e.classes_deducted,
        notes: e.notes ?? null,
        recorded_by: actorId,
        updated_by: actorId,
      }));

      const { error: insertErr } = await client.from('attendance_logs').insert(payload);
      if (insertErr) {
        console.error('[Supabase] Failed to bulk import attendance:', insertErr);
        return { error: insertErr.message, insertedCount: 0 };
      }

      const [attRes, stuRes] = await Promise.all([
        client.from('attendance_logs').select('*').order('session_date', { ascending: false }),
        client.from('students').select('*').order('created_at', { ascending: false }),
      ]);
      if (attRes.data) setAttendance(attRes.data as AttendanceLog[]);
      if (stuRes.data) setStudents(stuRes.data as Student[]);
      return { error: null, insertedCount: payload.length };
    }

    // Demo mode fallback
    const createdLogs: AttendanceLog[] = entries.map((e) => ({
      ...e,
      session_time: e.session_time?.trim() || null,
      id: uid('att'),
      recorded_by: actorId,
      updated_by: actorId,
      created_at: now,
      updated_at: now,
    }));
    setAttendance((prev) => [...createdLogs, ...prev]);

    const balanceDeltas = new Map<string, number>();
    for (const e of entries) {
      if (e.classes_deducted !== 0) {
        balanceDeltas.set(e.student_id, (balanceDeltas.get(e.student_id) ?? 0) + e.classes_deducted);
      }
    }
    if (balanceDeltas.size > 0) {
      setStudents((prev) =>
        prev.map((s) => {
          const delta = balanceDeltas.get(s.id);
          return delta ? { ...s, balance_classes: s.balance_classes - delta } : s;
        }),
      );
    }
    return { error: null, insertedCount: createdLogs.length };
  };

  const bulkCreateStudentsForImport = async (
    drafts: Array<{
      full_name: string;
      assigned_coach_id: string | null;
      country: string;
      timezone: string;
      currency: Student['currency'];
      class_type: Student['class_type'];
    }>,
  ): Promise<{
    error: string | null;
    idByNormalizedName: Map<string, string>;
    createdCount: number;
  }> => {
    const normalizeKey = (v: string) =>
      v
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const idByNormalizedName = new Map<string, string>();
    const client = supabase;

    // Seed lookup from current existing students (and refetch fresh list in live mode)
    let existingList = students;
    if (isLiveMode && client) {
      const { data: existingData, error: fetchErr } = await client
        .from('students')
        .select('id, full_name, student_code');
      if (fetchErr) {
        return { error: fetchErr.message, idByNormalizedName, createdCount: 0 };
      }
      if (existingData) {
        existingList = existingData as Student[];
      }
    }

    let maxSeq = existingList.reduce((max, s) => {
      const m = s.student_code?.match(/CCC-\d{4}-(\d+)/);
      const n = m ? Number(m[1]) : 0;
      return n > max ? n : max;
    }, 0);

    for (const s of existingList) {
      const k = normalizeKey(s.full_name);
      if (k) idByNormalizedName.set(k, s.id);
    }

    // Deduplicate drafts against both existing students and each other
    const uniqueToCreate: typeof drafts = [];
    const seenDraftKeys = new Set<string>();
    for (const d of drafts) {
      const cleanName = d.full_name.trim();
      const k = normalizeKey(cleanName);
      if (!k || idByNormalizedName.has(k) || seenDraftKeys.has(k)) continue;
      seenDraftKeys.add(k);
      uniqueToCreate.push({ ...d, full_name: cleanName });
    }

    if (uniqueToCreate.length === 0) {
      return { error: null, idByNormalizedName, createdCount: 0 };
    }

    const year = new Date().getFullYear();
    const todayIso = new Date().toISOString().slice(0, 10);

    if (isLiveMode && client) {
      const payload = uniqueToCreate.map((d) => {
        maxSeq += 1;
        return {
          student_code: `CCC-${year}-${String(maxSeq).padStart(3, '0')}`,
          full_name: d.full_name,
          email: null,
          phone: null,
          parent_name: null,
          parent_email: null,
          parent_phone: null,
          country: d.country || 'India',
          timezone: d.timezone || 'Asia/Kolkata',
          currency: d.currency || 'INR',
          assigned_coach_id: d.assigned_coach_id || null,
          class_type: d.class_type,
          fee_plan: d.class_type === 'online_group_8' ? 'Online Group of 8' : 'Private 1-on-1 (8 Classes)',
          package_size: 8,
          balance_classes: 0,
          status: 'active',
          joined_at: todayIso,
        };
      });

      const { data: inserted, error: insertErr } = await client
        .from('students')
        .insert(payload)
        .select('*');

      if (insertErr) {
        console.error('[Supabase] Failed to auto-create students:', insertErr, payload);
        return { error: insertErr.message, idByNormalizedName, createdCount: 0 };
      }

      const insertedStudents = (inserted as Student[]) ?? [];
      for (const s of insertedStudents) {
        const k = normalizeKey(s.full_name);
        if (k) idByNormalizedName.set(k, s.id);
      }
      await refreshStudents();
      return { error: null, idByNormalizedName, createdCount: insertedStudents.length };
    }

    // Demo mode fallback
    const created: Student[] = uniqueToCreate.map((d) => {
      maxSeq += 1;
      const newStu: Student = {
        id: uid('stu'),
        student_code: `CCC-${year}-${String(maxSeq).padStart(3, '0')}`,
        full_name: d.full_name,
        email: null,
        phone: null,
        parent_name: null,
        parent_phone: null,
        country: d.country || 'India',
        timezone: d.timezone || 'Asia/Kolkata',
        currency: d.currency || 'INR',
        assigned_coach_id: d.assigned_coach_id || null,
        class_type: d.class_type,
        fee_plan: d.class_type === 'online_group_8' ? 'Online Group of 8' : 'Private 1-on-1 (8 Classes)',
        package_size: 8,
        balance_classes: 0,
        status: 'active',
        joined_at: todayIso,
      };
      const k = normalizeKey(newStu.full_name);
      if (k) idByNormalizedName.set(k, newStu.id);
      return newStu;
    });
    setStudents((prev) => [...created, ...prev]);
    return { error: null, idByNormalizedName, createdCount: created.length };
  };

  const updateAttendanceLog = async (
    id: string,
    patch: {
      session_date: string;
      session_time?: string | null;
      batch_id: string | null;
      coach_id: string | null;
      status: AttendanceLog['status'];
      classes_deducted: number;
      coach_fee?: number;
      notes: string | null;
    },
  ): Promise<{ error: string | null }> => {
    const existing = attendance.find((l) => l.id === id);
    if (!existing) return { error: 'Attendance record not found.' };

    const newDeducted = Number.isFinite(patch.classes_deducted)
      ? Math.round(patch.classes_deducted * 100) / 100
      : 0;
    const cleanFee =
      patch.coach_fee !== undefined && Number.isFinite(patch.coach_fee) && patch.coach_fee >= 0
        ? patch.coach_fee
        : Number(existing.coach_fee ?? 0);
    const cleanTime = patch.session_time?.trim() || null;
    const delta = Math.round((newDeducted - Number(existing.classes_deducted ?? 0)) * 100) / 100;
    const now = new Date().toISOString();
    const actorId = user?.id ?? null;

    const client = supabase;
    if (isLiveMode && client) {
      const { data: updatedLog, error } = await client
        .from('attendance_logs')
        .update({
          session_date: patch.session_date,
          session_time: cleanTime,
          batch_id: patch.batch_id || null,
          coach_id: patch.coach_id || null,
          status: patch.status,
          classes_deducted: newDeducted,
          coach_fee: cleanFee,
          notes: patch.notes?.trim() || null,
          updated_by: actorId,
          updated_at: now,
        })
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        console.error('[Supabase] Failed to update attendance record:', error);
        return { error: error.message };
      }

      // Immediately update the exact row in local state so UI + payroll reflect the new coach_id
      // even if a full table refetch hits pagination limits or a transient error.
      if (updatedLog) {
        setAttendance((prev) =>
          prev.map((l) => (l.id === id ? (updatedLog as AttendanceLog) : l)),
        );
      }

      const [attRes, stuRes] = await Promise.all([
        client.from('attendance_logs').select('*').order('session_date', { ascending: false }),
        client.from('students').select('*').order('created_at', { ascending: false }),
      ]);
      if (attRes.error) {
        console.warn('[Supabase] Refetch attendance_logs after update failed:', attRes.error);
      } else if (attRes.data) {
        const rows = attRes.data as AttendanceLog[];
        setAttendance(
          updatedLog && !rows.some((r) => r.id === id)
            ? [updatedLog as AttendanceLog, ...rows]
            : rows,
        );
      }
      if (stuRes.error) {
        console.warn('[Supabase] Refetch students after attendance update failed:', stuRes.error);
      } else if (stuRes.data) {
        setStudents(stuRes.data as Student[]);
      }
      return { error: null };
    }

    // Demo Mode update with exact delta balance adjustment (never double-deducts)
    setAttendance((prev) =>
      prev.map((l) =>
        l.id === id
          ? {
              ...l,
              session_date: patch.session_date,
              session_time: cleanTime,
              batch_id: patch.batch_id || null,
              coach_id: patch.coach_id || null,
              status: patch.status,
              classes_deducted: newDeducted,
              coach_fee: cleanFee,
              notes: patch.notes?.trim() || null,
              updated_by: actorId,
              updated_at: now,
            }
          : l,
      ),
    );
    if (delta !== 0) {
      setStudents((prev) =>
        prev.map((s) =>
          s.id === existing.student_id
            ? { ...s, balance_classes: Math.round((Number(s.balance_classes) - delta) * 100) / 100 }
            : s,
        ),
      );
    }
    return { error: null };
  };

  const updateAttendanceCoachFee = async (
    id: string,
    coachFee: number,
  ): Promise<{ error: string | null }> => {
    if (user?.role !== 'master_admin') {
      return { error: 'Forbidden: only Master Admins can modify coach fees.' };
    }
    const cleanFee = Number.isFinite(coachFee) && coachFee >= 0 ? coachFee : 0;
    const now = new Date().toISOString();
    const actorId = user?.id ?? null;

    const client = supabase;
    if (isLiveMode && client) {
      const { error } = await client
        .from('attendance_logs')
        .update({
          coach_fee: cleanFee,
          updated_by: actorId,
          updated_at: now,
        })
        .eq('id', id);
      if (error) {
        console.error('[Supabase] Failed to update coach_fee:', error);
        return { error: error.message };
      }
      setAttendance((prev) =>
        prev.map((l) =>
          l.id === id ? { ...l, coach_fee: cleanFee, updated_by: actorId, updated_at: now } : l,
        ),
      );
      return { error: null };
    }

    setAttendance((prev) =>
      prev.map((l) =>
        l.id === id ? { ...l, coach_fee: cleanFee, updated_by: actorId, updated_at: now } : l,
      ),
    );
    return { error: null };
  };

  const deleteAttendanceLog = async (id: string): Promise<{ error: string | null }> => {
    const existing = attendance.find((l) => l.id === id);
    if (!existing) return { error: 'Attendance record not found.' };

    const client = supabase;
    if (isLiveMode && client) {
      const { error } = await client.from('attendance_logs').delete().eq('id', id);
      if (error) {
        console.error('[Supabase] Failed to delete attendance record:', error);
        return { error: error.message };
      }
      const [attRes, stuRes] = await Promise.all([
        client.from('attendance_logs').select('*').order('session_date', { ascending: false }),
        client.from('students').select('*').order('created_at', { ascending: false }),
      ]);
      if (attRes.data) setAttendance(attRes.data as AttendanceLog[]);
      if (stuRes.data) setStudents(stuRes.data as Student[]);
      return { error: null };
    }

    setAttendance((prev) => prev.filter((l) => l.id !== id));
    if (existing.classes_deducted !== 0) {
      setStudents((prev) =>
        prev.map((s) =>
          s.id === existing.student_id
            ? { ...s, balance_classes: s.balance_classes + existing.classes_deducted }
            : s,
        ),
      );
    }
    return { error: null };
  };

  const recordPayment = (
    payment: Omit<Payment, 'id' | 'created_at' | 'inr_equivalent' | 'receipt_ref'> & {
      inr_equivalent?: number;
    },
  ) => {
    const autoInr = Math.round(payment.amount * (CURRENCY_TO_INR[payment.currency] ?? 1));
    const inr_equivalent =
      typeof payment.inr_equivalent === 'number' && Number.isFinite(payment.inr_equivalent)
        ? Math.round(payment.inr_equivalent)
        : autoInr;
    const receiptPrefix = payment.status === 'paid' ? 'CCC-RCP-2026-' : 'CCC-INV-2026-';
    const receipt_ref = `${receiptPrefix}${String(445 + payments.length)}`;
    const created: Payment = {
      ...payment,
      id: uid('pay'),
      inr_equivalent,
      receipt_ref,
      created_at: new Date().toISOString(),
    };
    setPayments((prev) => [created, ...prev]);

    if (payment.status === 'paid' && payment.classes_credited > 0) {
      setStudents((prev) =>
        prev.map((s) =>
          s.id === payment.student_id
            ? { ...s, balance_classes: s.balance_classes + payment.classes_credited }
            : s,
        ),
      );
    }
  };

  const markPaymentPaid = (id: string) => {
    const target = payments.find((p) => p.id === id);
    if (!target || target.status === 'paid') return;

    setPayments((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              status: 'paid',
              paid_at: new Date().toISOString(),
              receipt_ref: p.receipt_ref.replace('CCC-INV-', 'CCC-RCP-'),
            }
          : p,
      ),
    );

    if (target.classes_credited > 0) {
      setStudents((prev) =>
        prev.map((s) =>
          s.id === target.student_id
            ? { ...s, balance_classes: s.balance_classes + target.classes_credited }
            : s,
        ),
      );
    }
  };

  const submitHomework = (hw: Omit<HomeworkSubmission, 'id' | 'submitted_at' | 'status'>) => {
    const created: HomeworkSubmission = {
      ...hw,
      id: uid('hw'),
      status: 'pending_review',
      submitted_at: new Date().toISOString(),
    };
    setHomework((prev) => [created, ...prev]);
  };

  const reviewHomework = (id: string, status: HomeworkStatus, feedback: string) => {
    setHomework((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status, coach_feedback: feedback, reviewed_at: new Date().toISOString() }
          : item,
      ),
    );
  };

  const addLead = async (
    lead: Omit<Lead, 'id' | 'created_at'>,
  ): Promise<{ error: string | null }> => {
    const cleanLead: Omit<Lead, 'id' | 'created_at'> = {
      ...lead,
      parent_name: lead.parent_name.trim(),
      student_name: lead.student_name.trim(),
      phone: lead.phone.trim(),
      email: lead.email?.trim() || null,
      country: lead.country?.trim() || 'India',
      timezone: lead.timezone || 'Asia/Kolkata',
      source: lead.source || 'Website',
      stage: lead.stage || 'new_lead',
      notes: lead.notes?.trim() || null,
      assigned_coach_id: lead.assigned_coach_id || null,
      trial_date: lead.trial_date ?? null,
      next_followup_at: lead.next_followup_at ?? null,
    };

    if (isLiveMode && supabase) {
      const insertPayload = {
        parent_name: cleanLead.parent_name,
        student_name: cleanLead.student_name,
        student_age: cleanLead.student_age ?? null,
        phone: cleanLead.phone,
        email: cleanLead.email,
        country: cleanLead.country,
        timezone: cleanLead.timezone,
        source: cleanLead.source,
        stage: cleanLead.stage,
        notes: cleanLead.notes,
        assigned_coach_id: cleanLead.assigned_coach_id,
        trial_date: cleanLead.trial_date,
        next_followup_at: cleanLead.next_followup_at,
      };
      try {
        const { data, error } = await supabase
          .from('leads')
          .insert([insertPayload])
          .select('*')
          .single();
        if (error) {
          console.error('[Supabase] Failed to insert lead:', error, insertPayload);
          const parts = [error.message];
          if (error.details) parts.push(error.details);
          if (error.hint) parts.push(`Hint: ${error.hint}`);
          if (error.code) parts.push(`[${error.code}]`);
          return { error: parts.join(' — ') };
        }
        if (data) {
          setLeads((prev) => [data as Lead, ...prev.filter((l) => l.id !== (data as Lead).id)]);
        }
        setLeadsError(null);
        return { error: null };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unexpected error while saving lead.';
        console.error('[Supabase] Unexpected error inserting lead:', err, insertPayload);
        return { error: message };
      }
    }

    setLeads((prev) => [{ ...cleanLead, id: uid('lead'), created_at: new Date().toISOString() }, ...prev]);
    return { error: null };
  };

  const updateLeadStage = async (
    id: string,
    stage: LeadStage,
  ): Promise<{ error: string | null }> => {
    const previous = leads.find((l) => l.id === id);
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, stage } : l)));

    if (isLiveMode && supabase) {
      const { error } = await supabase.from('leads').update({ stage }).eq('id', id);
      if (error) {
        console.error('[Supabase] Failed to update lead stage:', error, { id, stage });
        if (previous) {
          setLeads((prev) => prev.map((l) => (l.id === id ? previous : l)));
        }
        return { error: error.message };
      }
    }
    return { error: null };
  };

  const assignLeadCoach = async (
    id: string,
    coachId: string | null,
    nextStage?: LeadStage,
  ): Promise<{ error: string | null }> => {
    const previous = leads.find((l) => l.id === id);
    const patch: Partial<Lead> = { assigned_coach_id: coachId };
    if (nextStage) patch.stage = nextStage;
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));

    if (isLiveMode && supabase) {
      const { error } = await supabase.from('leads').update(patch).eq('id', id);
      if (error) {
        console.error('[Supabase] Failed to assign coach to lead:', error, { id, patch });
        if (previous) {
          setLeads((prev) => prev.map((l) => (l.id === id ? previous : l)));
        }
        return { error: error.message };
      }
    }
    return { error: null };
  };

  const convertLeadToStudent = (
    leadId: string,
    studentData: Omit<Student, 'id' | 'student_code'>,
  ) => {
    const newId = uid('stu');
    const code = `CCC-2026-${String(students.length + 1).padStart(3, '0')}`;
    setStudents((prev) => [{ ...studentData, id: newId, student_code: code }, ...prev]);
    setLeads((prev) =>
      prev.map((l) =>
        l.id === leadId ? { ...l, stage: 'enrolled', converted_student_id: code } : l,
      ),
    );
    return code;
  };

  const addPuzzles = async (items: Array<Omit<Puzzle, 'id' | 'created_at'>>) => {
    if (items.length === 0) return 0;
    const now = new Date().toISOString();
    const created: Puzzle[] = items.map((item) => ({
      ...item,
      id: uid('puz'),
      created_at: now,
    }));

    // Persist to Supabase if configured (graceful fallback to local Demo Mode state)
    if (isSupabaseConfigured && supabase) {
      await supabase.from('puzzles').insert(
        items.map((item) => ({
          title: item.title,
          fen: item.fen,
          solution_moves: item.solution_moves,
          theme: item.theme,
          difficulty: item.difficulty,
        })),
      );
    }

    setPuzzles((prev) => [...created, ...prev]);
    return created.length;
  };

  const markPuzzleCompleted = (puzzleId: string) => {
    setCompletedPuzzleIds((prev) => (prev.includes(puzzleId) ? prev : [...prev, puzzleId]));
  };

  const refreshHomeworkPuzzles = useCallback(async () => {
    const client = supabase;
    if (!isLiveMode || !client) {
      setHomeworkPuzzlesError(null);
      return;
    }
    const { data, error } = await client
      .from('homework_puzzles')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      console.error('[Supabase] Failed to fetch homework_puzzles:', error);
      setHomeworkPuzzlesError(error.message);
      setHomeworkPuzzles([]);
      return;
    }
    setHomeworkPuzzlesError(null);
    setHomeworkPuzzles((data as HomeworkPuzzle[]) ?? []);
  }, [isLiveMode]);

  const assignHomeworkPuzzles = async (
    items: Array<
      Omit<HomeworkPuzzle, 'id' | 'created_at' | 'updated_at' | 'attempts' | 'solved_at' | 'status'>
    >,
  ): Promise<{ error: string | null; count: number }> => {
    if (items.length === 0) return { error: 'No puzzles selected to assign.', count: 0 };

    const client = supabase;
    if (isLiveMode && client) {
      const payload = items.map((item) => ({
        student_id: item.student_id,
        coach_id: item.coach_id || null,
        title: item.title.trim(),
        pgn: item.pgn.trim(),
        fen: item.fen.trim(),
        solution_moves: item.solution_moves,
        hint: item.hint?.trim() || null,
        due_date: item.due_date?.trim() || null,
        status: 'pending' as HomeworkPuzzleStatus,
        attempts: 0,
      }));
      const { error } = await client.from('homework_puzzles').insert(payload).select('*');
      if (error) {
        console.error('[Supabase] Failed to assign homework puzzles:', error);
        return { error: error.message, count: 0 };
      }
      await refreshHomeworkPuzzles();
      return { error: null, count: payload.length };
    }

    const now = new Date().toISOString();
    const created: HomeworkPuzzle[] = items.map((item) => ({
      ...item,
      id: uid('hwp'),
      status: 'pending',
      attempts: 0,
      solved_at: null,
      created_at: now,
      updated_at: now,
    }));
    setHomeworkPuzzles((prev) => [...created, ...prev]);
    return { error: null, count: created.length };
  };

  const updateHomeworkPuzzleProgress = async (
    id: string,
    patch: { status?: HomeworkPuzzleStatus; attempts?: number; solved_at?: string | null },
  ): Promise<{ error: string | null }> => {
    const client = supabase;
    if (isLiveMode && client) {
      const { error } = await client
        .from('homework_puzzles')
        .update(patch)
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        console.error('[Supabase] Failed to update homework puzzle:', error);
        return { error: error.message };
      }
      setHomeworkPuzzles((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...patch, updated_at: new Date().toISOString() } : p)),
      );
      return { error: null };
    }

    setHomeworkPuzzles((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch, updated_at: new Date().toISOString() } : p)),
    );
    return { error: null };
  };

  const deleteHomeworkPuzzle = async (id: string): Promise<{ error: string | null }> => {
    const client = supabase;
    if (isLiveMode && client) {
      const { error } = await client.from('homework_puzzles').delete().eq('id', id);
      if (error) {
        console.error('[Supabase] Failed to delete homework puzzle:', error);
        return { error: error.message };
      }
      setHomeworkPuzzles((prev) => prev.filter((p) => p.id !== id));
      return { error: null };
    }
    setHomeworkPuzzles((prev) => prev.filter((p) => p.id !== id));
    return { error: null };
  };

  const refreshInvoices = useCallback(async () => {
    const client = supabase;
    if (!isLiveMode || !client) {
      setInvoicesError(null);
      return;
    }
    const { data, error } = await client
      .from('invoices')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      console.error('[Supabase] Failed to fetch invoices:', error);
      setInvoicesError(error.message);
      setInvoices([]);
      return;
    }
    setInvoicesError(null);
    setInvoices((data as InvoiceRecord[]) ?? []);
  }, [isLiveMode]);

  const createInvoice = async (
    draft: Omit<
      InvoiceRecord,
      'id' | 'created_at' | 'updated_at' | 'paid_at' | 'payment_mode' | 'transaction_ref' | 'created_by'
    >,
  ): Promise<{ error: string | null; invoice: InvoiceRecord | null; alreadyExists?: boolean }> => {
    const cleanInvNo = draft.invoice_number.trim();
    const existingLocal = invoices.find(
      (inv) => inv.invoice_number.toLowerCase() === cleanInvNo.toLowerCase(),
    );
    if (existingLocal) {
      return { error: null, invoice: existingLocal, alreadyExists: true };
    }

    const client = supabase;
    if (isLiveMode && client) {
      const payload = {
        student_id: draft.student_id,
        student_name: draft.student_name.trim(),
        student_code: draft.student_code?.trim() || null,
        invoice_number: cleanInvNo,
        subtotal: Number(draft.subtotal) || 0,
        discount_percent: Number(draft.discount_percent) || 0,
        discount_amount: Number(draft.discount_amount) || 0,
        total_amount: Number(draft.total_amount) || 0,
        currency: draft.currency,
        inr_equivalent: Number(draft.inr_equivalent) || 0,
        issued_date: draft.issued_date,
        due_date: draft.due_date,
        sent_via_whatsapp: Boolean(draft.sent_via_whatsapp),
        status: draft.status || 'pending',
        notes: draft.notes?.trim() || null,
        created_by: user?.id ?? null,
      };

      const { data, error } = await client
        .from('invoices')
        .insert([payload])
        .select('*')
        .single();

      if (error) {
        if (error.code === '23505') {
          const { data: dupRow } = await client
            .from('invoices')
            .select('*')
            .eq('invoice_number', cleanInvNo)
            .maybeSingle();
          if (dupRow) {
            await refreshInvoices();
            return { error: null, invoice: dupRow as InvoiceRecord, alreadyExists: true };
          }
        }
        console.error('[Supabase] Failed to create invoice:', error, payload);
        return { error: error.message, invoice: null };
      }

      const created = data as InvoiceRecord;
      setInvoices((prev) => [created, ...prev.filter((i) => i.id !== created.id)]);
      return { error: null, invoice: created };
    }

    const now = new Date().toISOString();
    const created: InvoiceRecord = {
      ...draft,
      invoice_number: cleanInvNo,
      id: uid('inv'),
      paid_at: null,
      payment_mode: null,
      transaction_ref: null,
      created_by: user?.id ?? null,
      created_at: now,
      updated_at: now,
    };
    setInvoices((prev) => [created, ...prev]);
    return { error: null, invoice: created };
  };

  const markInvoiceSent = async (id: string): Promise<{ error: string | null }> => {
    const target = invoices.find((i) => i.id === id);
    const nextStatus =
      target && (target.status === 'paid' || target.status === 'overdue')
        ? target.status
        : 'sent';

    const client = supabase;
    if (isLiveMode && client) {
      const { error } = await client
        .from('invoices')
        .update({ sent_via_whatsapp: true, status: nextStatus })
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        console.error('[Supabase] Failed to mark invoice sent:', error);
        return { error: error.message };
      }
      setInvoices((prev) =>
        prev.map((i) =>
          i.id === id
            ? { ...i, sent_via_whatsapp: true, status: nextStatus, updated_at: new Date().toISOString() }
            : i,
        ),
      );
      return { error: null };
    }

    setInvoices((prev) =>
      prev.map((i) =>
        i.id === id
          ? { ...i, sent_via_whatsapp: true, status: nextStatus, updated_at: new Date().toISOString() }
          : i,
      ),
    );
    return { error: null };
  };

  const markInvoicePaid = async (
    id: string,
    details: { paid_at: string; payment_mode: PaymentMode; transaction_ref?: string | null },
  ): Promise<{ error: string | null }> => {
    const paidAtIso = details.paid_at.includes('T')
      ? details.paid_at
      : `${details.paid_at}T12:00:00Z`;
    const patch = {
      status: 'paid' as const,
      paid_at: paidAtIso,
      payment_mode: details.payment_mode,
      transaction_ref: details.transaction_ref?.trim() || null,
    };

    const client = supabase;
    if (isLiveMode && client) {
      const { error } = await client
        .from('invoices')
        .update(patch)
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        console.error('[Supabase] Failed to mark invoice paid:', error);
        return { error: error.message };
      }
      setInvoices((prev) =>
        prev.map((i) => (i.id === id ? { ...i, ...patch, updated_at: new Date().toISOString() } : i)),
      );
      return { error: null };
    }

    setInvoices((prev) =>
      prev.map((i) => (i.id === id ? { ...i, ...patch, updated_at: new Date().toISOString() } : i)),
    );
    return { error: null };
  };

  const updateInvoice = async (
    id: string,
    patch: {
      currency: InvoiceRecord['currency'];
      subtotal: number;
      discount_percent: number;
      discount_amount: number;
      total_amount: number;
      inr_equivalent: number;
      issued_date: string;
      due_date: string;
      notes: string | null;
    },
  ): Promise<{ error: string | null }> => {
    const cleanPatch = {
      currency: patch.currency,
      subtotal: Math.round(Math.max(0, Number(patch.subtotal) || 0) * 100) / 100,
      discount_percent: Math.round(Math.max(0, Math.min(100, Number(patch.discount_percent) || 0)) * 100) / 100,
      discount_amount: Math.round(Math.max(0, Number(patch.discount_amount) || 0) * 100) / 100,
      total_amount: Math.round(Math.max(0, Number(patch.total_amount) || 0) * 100) / 100,
      inr_equivalent: Math.round(Math.max(0, Number(patch.inr_equivalent) || 0) * 100) / 100,
      issued_date: patch.issued_date,
      due_date: patch.due_date,
      notes: patch.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    const client = supabase;
    if (isLiveMode && client) {
      const { error } = await client
        .from('invoices')
        .update(cleanPatch)
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        console.error('[Supabase] Failed to update invoice:', error);
        return { error: error.message };
      }
      await refreshInvoices();
      return { error: null };
    }

    setInvoices((prev) =>
      prev.map((i) => (i.id === id ? { ...i, ...cleanPatch } : i)),
    );
    return { error: null };
  };

  const updateSettings = (partial: Partial<AcademySettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  };

  return (
    <AcademyDataContext.Provider
      value={{
        students,
        coaches,
        batches,
        feePlans,
        attendance,
        payments,
        invoices,
        invoicesError,
        homework,
        homeworkPuzzles,
        homeworkPuzzlesError,
        leads,
        leadsError,
        puzzles,
        completedPuzzleIds,
        settings,
        isLiveMode,
        loadingCoaches,
        coachesError,
        loadingStudents,
        studentsError,
        refreshCoaches,
        refreshStudents,
        refreshHomeworkPuzzles,
        assignHomeworkPuzzles,
        updateHomeworkPuzzleProgress,
        deleteHomeworkPuzzle,
        addStudent,
        updateStudent,
        updateStudentStatus,
        adjustStudentBalance,
        addCoach,
        toggleCoachActive,
        deleteCoach,
        addBatch,
        logAttendance,
        logBulkAttendance,
        importAttendanceLogs,
        bulkCreateStudentsForImport,
        updateAttendanceLog,
        updateAttendanceCoachFee,
        deleteAttendanceLog,
        recordPayment,
        markPaymentPaid,
        refreshInvoices,
        createInvoice,
        markInvoiceSent,
        markInvoicePaid,
        updateInvoice,
        submitHomework,
        reviewHomework,
        addLead,
        updateLeadStage,
        assignLeadCoach,
        convertLeadToStudent,
        addPuzzles,
        markPuzzleCompleted,
        updateSettings,
      }}
    >
      {children}
    </AcademyDataContext.Provider>
  );
}

export function useAcademyData() {
  const ctx = useContext(AcademyDataContext);
  if (!ctx) throw new Error('useAcademyData must be used inside AcademyDataProvider');
  return ctx;
}
