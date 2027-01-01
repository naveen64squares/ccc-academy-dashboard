import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Globe2,
  MessageCircle,
  Pencil,
  Plus,
  Receipt,
  Search,
  Send,
  Users,
} from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { InviteUserModal, type InviteTarget } from '../components/InviteUserModal';
import { Modal } from '../components/Modal';
import { ReportInvoiceModal } from '../components/ReportInvoiceModal';
import { StatusBadge } from '../components/StatusBadge';
import { StudentDrawer } from '../components/StudentDrawer';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import {
  buildWhatsAppReminderUrl,
  CLASS_TYPE_LABELS,
  CLASS_TYPE_PRICING,
  formatClassCount,
  formatDate,
  STUDENT_STATUS_LABELS,
  SUPPORTED_CURRENCIES,
  TIMEZONE_OFFSETS,
} from '../lib/format';
import type { ClassType, CurrencyCode, Student, StudentStatus } from '../types/database';

type BalanceFilter = 'all' | 'renewals' | 'warning' | 'urgent';
type SortOption = 'default' | 'name_asc' | 'name_desc' | 'balance_asc' | 'balance_desc';
type PlanOptionKey = 'offline_group' | 'online_group_8' | 'online_group_4' | 'one_on_one' | 'custom';

const PROGRAM_OPTIONS: Array<{
  key: PlanOptionKey;
  label: string;
  classType: ClassType;
  defaultPlanName: string;
  defaultClasses: number;
  hint: string;
}> = [
  {
    key: 'offline_group',
    label: 'Offline Group',
    classType: 'offline_group',
    defaultPlanName: 'Offline Group (Mon–Sat)',
    defaultClasses: 24,
    hint: 'Mon–Sat, 5:30 PM – 7:00 PM IST · ₹1,600 / month',
  },
  {
    key: 'online_group_8',
    label: 'Online Group (8 students)',
    classType: 'online_group_8',
    defaultPlanName: 'Online Group of 8',
    defaultClasses: 8,
    hint: 'Online cohort · max 8 students · ₹1,500 / month',
  },
  {
    key: 'online_group_4',
    label: 'Online Group (4 students)',
    classType: 'online_group_4',
    defaultPlanName: 'Online Group of 4 (8 Classes)',
    defaultClasses: 8,
    hint: 'Small pod · max 4 students · ₹3,500 / 8 classes',
  },
  {
    key: 'one_on_one',
    label: 'Private 1-on-1',
    classType: 'one_on_one',
    defaultPlanName: 'Private 1-on-1 (8 Classes)',
    defaultClasses: 8,
    hint: 'Dedicated coach · ₹6,400 (or USD 75) / 8 classes',
  },
  {
    key: 'custom',
    label: 'Custom Plan',
    classType: 'one_on_one',
    defaultPlanName: 'Custom Plan',
    defaultClasses: 8,
    hint: 'Specify a custom fee plan name and currency below',
  },
];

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
    loadingStudents,
    studentsError,
    refreshStudents,
    addStudent,
    updateStudent,
    updateStudentStatus,
    adjustStudentBalance,
  } = useAcademyData();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('default');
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
  const [reportStudentId, setReportStudentId] = useState<string | null>(null);
  const [inviteTarget, setInviteTarget] = useState<InviteTarget | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  const isAdmin = user?.role === 'master_admin';
  const isCoach = user?.role === 'coach';
  const coachId = user?.linked_coach_id ?? null;

  const coachBatchIds = useMemo(
    () =>
      isCoach && coachId
        ? new Set(batches.filter((b) => b.coach_id === coachId).map((b) => b.id))
        : new Set<string>(),
    [batches, isCoach, coachId],
  );

  const isAssignedToCoach = (s: Student) =>
    Boolean(
      coachId &&
        (s.assigned_coach_id === coachId ||
          (s.primary_batch_id && coachBatchIds.has(s.primary_batch_id))),
    );

  const canEditStudent = (s: Student) => isAdmin || (isCoach && isAssignedToCoach(s));

  useEffect(() => {
    const param = searchParams.get('balance');
    if (param === 'renewals' || param === 'warning' || param === 'urgent') {
      setBalanceFilter(param);
    }
  }, [searchParams]);

  const scopedStudents = useMemo(
    () => (isAdmin ? students : isCoach ? students.filter(isAssignedToCoach) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, isAdmin, isCoach, coachId, coachBatchIds],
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
    const matched = scopedStudents.filter((s) => {
      const matchesQ =
        !q ||
        s.full_name.toLowerCase().includes(q) ||
        (s.parent_name ?? '').toLowerCase().includes(q) ||
        (s.student_code ?? '').toLowerCase().includes(q) ||
        (s.email ?? '').toLowerCase().includes(q) ||
        (s.parent_email ?? '').toLowerCase().includes(q) ||
        (s.phone ?? '').toLowerCase().includes(q) ||
        (s.parent_phone ?? '').toLowerCase().includes(q) ||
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

    if (sortBy === 'default') return matched;

    return [...matched].sort((a, b) => {
      switch (sortBy) {
        case 'name_asc':
          return a.full_name.localeCompare(b.full_name, undefined, { sensitivity: 'base' });
        case 'name_desc':
          return b.full_name.localeCompare(a.full_name, undefined, { sensitivity: 'base' });
        case 'balance_asc':
          return Number(a.balance_classes) - Number(b.balance_classes);
        case 'balance_desc':
          return Number(b.balance_classes) - Number(a.balance_classes);
        default:
          return 0;
      }
    });
  }, [
    scopedStudents,
    query,
    statusFilter,
    coachFilter,
    classTypeFilter,
    regionFilter,
    balanceFilter,
    sortBy,
  ]);

  const toggleSort = (field: 'name' | 'balance') => {
    setPage(1);
    if (field === 'name') {
      setSortBy((prev) => (prev === 'name_asc' ? 'name_desc' : 'name_asc'));
    } else {
      setSortBy((prev) => (prev === 'balance_asc' ? 'balance_desc' : 'balance_asc'));
    }
  };

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStudents = filteredStudents.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const selectedStudent = selectedStudentId
    ? students.find((s) => s.id === selectedStudentId) ?? null
    : null;
  const reportStudent = reportStudentId
    ? students.find((s) => s.id === reportStudentId) ?? null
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

  const makeEmptyForm = () => ({
    full_name: '',
    email: '',
    parent_name: '',
    parent_phone: '',
    batch_start_date: '',
    package_size: '8',
    country: 'India',
    timezone: 'Asia/Kolkata',
    currency: 'INR' as CurrencyCode,
    planKey: 'offline_group' as PlanOptionKey,
    custom_plan_name: '',
    class_type: 'offline_group' as ClassType,
    assigned_coach_id: coaches.find((c) => c.active)?.id ?? '',
    balance_classes: '24',
    status: 'active' as StudentStatus,
  });

  const [form, setForm] = useState(makeEmptyForm);

  const openCreateModal = () => {
    setEditingStudent(null);
    setModalError(null);
    setForm(makeEmptyForm());
    setShowModal(true);
  };

  const openEditModal = (student: Student) => {
    setEditingStudent(student);
    setModalError(null);

    const standardKeys: PlanOptionKey[] = [
      'offline_group',
      'online_group_8',
      'online_group_4',
      'one_on_one',
    ];
    const isStandard =
      standardKeys.includes(student.class_type as PlanOptionKey) &&
      !student.fee_plan.toLowerCase().includes('custom');

    setForm({
      full_name: student.full_name,
      email: student.email ?? '',
      parent_name: student.parent_name ?? '',
      parent_phone: student.parent_phone ?? '',
      batch_start_date: student.batch_start_date ?? '',
      package_size: String(student.package_size ?? 8),
      country: student.country,
      timezone: student.timezone,
      currency: student.currency,
      planKey: isStandard ? (student.class_type as PlanOptionKey) : 'custom',
      custom_plan_name: isStandard ? '' : student.fee_plan,
      class_type: student.class_type,
      assigned_coach_id: student.assigned_coach_id ?? '',
      balance_classes: String(student.balance_classes),
      status: student.status,
    });
    setSelectedStudentId(null);
    setShowModal(true);
  };

  const handlePlanChange = (nextKey: PlanOptionKey) => {
    const opt = PROGRAM_OPTIONS.find((o) => o.key === nextKey) ?? PROGRAM_OPTIONS[0];
    setForm((prev) => ({
      ...prev,
      planKey: nextKey,
      class_type: nextKey === 'custom' ? prev.class_type : opt.classType,
      balance_classes: editingStudent ? prev.balance_classes : String(opt.defaultClasses),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSaving(true);

    const parsedPackageSize = Number(form.package_size);
    const normalizedPackageSize =
      Number.isFinite(parsedPackageSize) && parsedPackageSize > 0
        ? Math.round(parsedPackageSize)
        : 8;

    // Assigned coaches editing their own student update only batch_start_date, parent_phone, and package_size
    if (editingStudent && !isAdmin) {
      const coachPatch = {
        parent_phone: form.parent_phone.trim() || null,
        batch_start_date: form.batch_start_date.trim() || null,
        package_size: normalizedPackageSize,
      };
      const { error } = await updateStudent(editingStudent.id, coachPatch);
      setSaving(false);
      if (error) {
        setModalError(`Failed to update student: ${error}`);
        setErrorToast(`Could not update ${editingStudent.full_name}: ${error}`);
        setTimeout(() => setErrorToast(null), 6000);
        return;
      }
      setShowModal(false);
      setEditingStudent(null);
      setToast(`Updated batch & WhatsApp details for ${editingStudent.full_name}.`);
      setTimeout(() => setToast(null), 4000);
      return;
    }

    const opt = PROGRAM_OPTIONS.find((o) => o.key === form.planKey) ?? PROGRAM_OPTIONS[0];
    const finalClassType: ClassType = form.planKey === 'custom' ? form.class_type : opt.classType;
    const matchingDbPlan =
      form.planKey === 'custom'
        ? null
        : feePlans.find((f) => f.class_type === finalClassType && f.currency === form.currency) ??
          feePlans.find((f) => f.class_type === finalClassType) ??
          null;
    const finalFeePlanName =
      form.planKey === 'custom'
        ? form.custom_plan_name.trim() || 'Custom Plan'
        : matchingDbPlan?.name ?? opt.defaultPlanName;

    const payload = {
      full_name: form.full_name.trim(),
      email: form.email.trim() || null,
      phone: form.parent_phone.trim() || null,
      parent_name: form.parent_name.trim() || null,
      parent_phone: form.parent_phone.trim() || null,
      batch_start_date: form.batch_start_date.trim() || null,
      package_size: normalizedPackageSize,
      country: form.country.trim() || 'India',
      timezone: form.timezone,
      currency: form.currency,
      assigned_coach_id: form.assigned_coach_id || null,
      class_type: finalClassType,
      fee_plan_id: matchingDbPlan?.id ?? null,
      fee_plan: finalFeePlanName,
      balance_classes: Number(form.balance_classes) || 0,
      status: form.status,
    };

    if (editingStudent) {
      const { error } = await updateStudent(editingStudent.id, payload);
      setSaving(false);
      if (error) {
        setModalError(`Failed to update student: ${error}`);
        setErrorToast(`Could not update ${payload.full_name}: ${error}`);
        setTimeout(() => setErrorToast(null), 6000);
        return;
      }
      setShowModal(false);
      setEditingStudent(null);
      setToast(`Updated ${payload.full_name} — ${CLASS_TYPE_LABELS[finalClassType]}.`);
      setTimeout(() => setToast(null), 4000);
      return;
    }

    const { error } = await addStudent({
      ...payload,
      joined_at: new Date().toISOString().slice(0, 10),
    });
    setSaving(false);
    if (error) {
      setModalError(`Failed to enroll student: ${error}`);
      setErrorToast(`Could not save ${payload.full_name}: ${error}`);
      setTimeout(() => setErrorToast(null), 6000);
      return;
    }
    setShowModal(false);
    setForm(makeEmptyForm());
    setToast(`Enrolled ${payload.full_name} (${finalFeePlanName}).`);
    setTimeout(() => setToast(null), 4000);
  };

  const clearAllFilters = () => {
    setQuery('');
    setStatusFilter('all');
    setSortBy('default');
    setCoachFilter('all');
    setClassTypeFilter('all');
    setRegionFilter('all');
    setBalanceWithUrl('all');
  };

  const selectedPlanHint =
    PROGRAM_OPTIONS.find((o) => o.key === form.planKey)?.hint ??
    CLASS_TYPE_PRICING[form.class_type].scheduleHint;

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
          <button type="button" onClick={openCreateModal} className="btn-gold">
            <Plus className="h-4 w-4" />
            Add Student
          </button>
        )}
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toast}
        </div>
      )}

      {(studentsError || errorToast) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            {errorToast || `Failed to load students from Supabase: ${studentsError}`}
          </span>
          {studentsError && (
            <button
              type="button"
              onClick={() => void refreshStudents()}
              className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
            >
              Retry
            </button>
          )}
        </div>
      )}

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
          <div className="relative lg:col-span-3">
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
          <div className={isAdmin ? 'lg:col-span-2' : 'lg:col-span-2'}>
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
          <div className={isAdmin ? 'lg:col-span-2' : 'lg:col-span-2'}>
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
          <div className="lg:col-span-1">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="input-field px-2"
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
          <div className={isAdmin ? 'lg:col-span-2' : 'lg:col-span-4'}>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as SortOption);
                setPage(1);
              }}
              className="input-field"
              aria-label="Sort by"
            >
              <option value="default">Sort: Default (Newest)</option>
              <option value="name_asc">Name (A → Z)</option>
              <option value="name_desc">Name (Z → A)</option>
              <option value="balance_asc">Class Balance (Lowest first)</option>
              <option value="balance_desc">Class Balance (Highest first)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loadingStudents ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Loading students from Supabase…
          </div>
        ) : pageStudents.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              title={
                scopedStudents.length === 0
                  ? isAdmin
                    ? 'No students enrolled yet'
                    : 'No students assigned to you yet'
                  : 'No students match these filters'
              }
              description={
                scopedStudents.length === 0
                  ? isAdmin
                    ? 'Click "Add Student" to enroll your first student into Supabase.'
                    : 'Students assigned to you by an academy admin will appear here.'
                  : 'Try adjusting your search term or resetting the active filters.'
              }
              action={
                scopedStudents.length > 0 ? (
                  <button type="button" onClick={clearAllFilters} className="btn-secondary text-xs">
                    Clear All Filters
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="divide-y divide-slate-100 md:hidden">
              {pageStudents.map((s) => {
                const coach = coaches.find((c) => c.id === s.assigned_coach_id);
                const isUrgent = s.balance_classes <= 0;
                const isWarning = s.balance_classes > 0 && s.balance_classes <= 2;
                return (
                  <div
                    key={s.id}
                    className={`p-4 space-y-2.5 ${
                      isUrgent
                        ? 'bg-rose-50/45'
                        : isWarning
                          ? 'bg-amber-50/40'
                          : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(s.id)}
                        className="min-w-0 text-left"
                      >
                        <div className="truncate text-sm font-bold text-navy-900">
                          {s.full_name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {s.student_code ? `${s.student_code} · ` : ''}
                          {coach ? `${coach.title ? coach.title + ' ' : ''}${coach.name}` : 'Unassigned'}
                        </div>
                      </button>
                      <StatusBadge
                        label={
                          isUrgent
                            ? `${formatClassCount(s.balance_classes)} cls · Urgent`
                            : `${formatClassCount(s.balance_classes)} cls`
                        }
                        tone={isUrgent ? 'red' : isWarning ? 'amber' : 'slate'}
                        dot={isUrgent || isWarning}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600">
                      <span className="font-medium text-navy-800">
                        {CLASS_TYPE_LABELS[s.class_type]}
                      </span>
                      <span>·</span>
                      <span>{s.fee_plan}</span>
                      <span>·</span>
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
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                      <span>{s.parent_name || '—'}</span>
                      {s.parent_phone && <span>· {s.parent_phone}</span>}
                      <span>· {s.country}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {(isUrgent || isWarning) && s.parent_phone && (
                        <a
                          href={buildWhatsAppReminderUrl(
                            s.parent_phone,
                            s.full_name,
                            s.balance_classes,
                            s.fee_plan,
                            undefined,
                            s.parent_name,
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WA
                        </a>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setReportStudentId(s.id)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-gold-300 hover:bg-navy-800"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          Invoice
                        </button>
                      )}
                      {canEditStudent(s) && (
                        <button
                          type="button"
                          onClick={() => setReportStudentId(s.id)}
                          className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                            s.balance_classes === 0
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-100 text-navy-800 ring-1 ring-slate-200'
                          }`}
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Report
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setInviteTarget({
                              recordId: s.id,
                              fullName: s.full_name,
                              email: s.email ?? '',
                              role: 'student',
                            })
                          }
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Invite
                        </button>
                      )}
                      {canEditStudent(s) && (
                        <button
                          type="button"
                          onClick={() => openEditModal(s)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(s.id)}
                        className="inline-flex min-h-[34px] items-center rounded-lg px-2 py-1 text-[11px] font-semibold text-gold-700"
                      >
                        Profile →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleSort('name')}
                        className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-navy-900 transition-colors"
                      >
                        <span>Student</span>
                        {sortBy === 'name_asc' ? (
                          <ArrowUp className="h-3.5 w-3.5 text-gold-600" />
                        ) : sortBy === 'name_desc' ? (
                          <ArrowDown className="h-3.5 w-3.5 text-gold-600" />
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                        )}
                      </button>
                    </th>
                    <th className="px-4 py-3.5">Parent &amp; Timezone</th>
                    <th className="px-4 py-3.5">Coach</th>
                    <th className="px-4 py-3.5">Program &amp; Plan</th>
                    <th className="px-4 py-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => toggleSort('balance')}
                        className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-navy-900 transition-colors"
                      >
                        <span>Balance</span>
                        {sortBy === 'balance_asc' ? (
                          <ArrowUp className="h-3.5 w-3.5 text-gold-600" />
                        ) : sortBy === 'balance_desc' ? (
                          <ArrowDown className="h-3.5 w-3.5 text-gold-600" />
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                        )}
                      </button>
                    </th>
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
                              {s.student_code ? `${s.student_code} · ` : ''}Rating{' '}
                              {s.fide_or_lichess_rating ?? '—'}
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="text-xs font-medium text-slate-800">
                            {s.parent_name || '—'}
                          </div>
                          {s.parent_phone && (
                            <div className="mt-0.5 text-[11px] font-medium text-slate-600">
                              {s.parent_phone}
                            </div>
                          )}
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
                          <div className="mt-0.5 text-[10px] font-medium text-slate-400">
                            Pkg: {s.package_size ?? 8} cls
                            {s.batch_start_date ? ` · Start ${formatDate(s.batch_start_date)}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <StatusBadge
                            label={
                              isUrgent
                                ? `${formatClassCount(s.balance_classes)} cls · Urgent`
                                : `${formatClassCount(s.balance_classes)} cls`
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
                            {(isUrgent || isWarning) && s.parent_phone && (
                              <a
                                href={buildWhatsAppReminderUrl(
                                  s.parent_phone,
                                  s.full_name,
                                  s.balance_classes,
                                  s.fee_plan,
                                  undefined,
                                  s.parent_name,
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
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => setReportStudentId(s.id)}
                                title={`Create & save invoice for ${s.full_name} in Payments & Fees`}
                                className="inline-flex items-center gap-1 rounded-md bg-navy-900 px-2 py-1 text-[11px] font-semibold text-gold-300 transition-colors hover:bg-navy-800"
                              >
                                <Receipt className="h-3.5 w-3.5" />
                                Create Invoice
                              </button>
                            )}
                            {canEditStudent(s) && (
                              <button
                                type="button"
                                onClick={() => setReportStudentId(s.id)}
                                title={
                                  s.balance_classes === 0
                                    ? `Package complete — generate Report & Invoice for ${s.full_name}`
                                    : `Generate Class Completion Report & Invoice for ${s.full_name}`
                                }
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                                  s.balance_classes === 0
                                    ? 'bg-rose-600 text-white shadow-sm ring-1 ring-rose-700 hover:bg-rose-700'
                                    : s.balance_classes < 0
                                      ? 'bg-rose-100 text-rose-800 ring-1 ring-rose-300 hover:bg-rose-200'
                                      : 'bg-slate-100 text-navy-800 ring-1 ring-slate-200 hover:bg-gold-100 hover:text-navy-900'
                                }`}
                              >
                                <FileText className="h-3.5 w-3.5" />
                                Report &amp; Invoice
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setInviteTarget({
                                    recordId: s.id,
                                    fullName: s.full_name,
                                    email: s.email ?? '',
                                    role: 'student',
                                  })
                                }
                                title={`Invite ${s.full_name}`}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 transition-colors hover:text-sky-900"
                              >
                                <Send className="h-3.5 w-3.5" />
                                Invite
                              </button>
                            )}
                            {canEditStudent(s) && (
                              <button
                                type="button"
                                onClick={() => openEditModal(s)}
                                title={`Edit ${s.full_name}`}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 transition-colors hover:text-navy-900"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Edit
                              </button>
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
        canEdit={selectedStudent ? canEditStudent(selectedStudent) : false}
        onClose={() => setSelectedStudentId(null)}
        onEditStudent={openEditModal}
        onOpenReportInvoice={(stu) => {
          setSelectedStudentId(null);
          setReportStudentId(stu.id);
        }}
        onStatusChange={updateStudentStatus}
        onAdjustBalance={adjustStudentBalance}
      />

      {/* Shared Enroll / Edit Student Modal */}
      <Modal
        open={showModal}
        onClose={() => {
          if (!saving) {
            setShowModal(false);
            setEditingStudent(null);
            setModalError(null);
          }
        }}
        title={editingStudent ? 'Edit Student' : 'Enroll New Student'}
        subtitle={
          editingStudent
            ? editingStudent.student_code
              ? `Updating ${editingStudent.full_name} (${editingStudent.student_code}) in the academy roster.`
              : `Updating ${editingStudent.full_name} in the academy roster.`
            : 'Pre-configured with Coimbatore Chess Centre official class pricing.'
        }
        size="lg"
      >
        <form onSubmit={(e) => void handleSave(e)} className="grid gap-4 sm:grid-cols-2">
          {!isAdmin && editingStudent && (
            <div className="sm:col-span-2 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-800">
              Assigned Coach view: you can update <strong>Parent Phone / WhatsApp</strong>,{' '}
              <strong>Batch Start Date</strong>, and <strong>Package Size</strong> for{' '}
              <strong>{editingStudent.full_name}</strong>.
            </div>
          )}

          {isAdmin && (
            <>
          <div>
            <label className="label-text">Student Full Name *</label>
            <input
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="input-field"
              placeholder="e.g. Karthikeya M"
            />
          </div>
          <div>
            <label className="label-text">Student Email (Optional)</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="input-field"
              placeholder="Leave blank if not applicable"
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
            </>
          )}

          <div>
            <label className="label-text">Parent Phone / WhatsApp (Optional)</label>
            <input
              value={form.parent_phone}
              onChange={(e) => setForm({ ...form, parent_phone: e.target.value })}
              className="input-field"
              placeholder="e.g. +91 98422 00000"
            />
          </div>
          <div>
            <label className="label-text">Batch Start Date</label>
            <input
              type="date"
              value={form.batch_start_date}
              onChange={(e) => setForm({ ...form, batch_start_date: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Package Size (Classes)</label>
            <input
              type="number"
              min="1"
              max="100"
              value={form.package_size}
              onChange={(e) => setForm({ ...form, package_size: e.target.value })}
              className="input-field"
              placeholder="e.g. 8, 10, 20"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Used for Class Completion Report &amp; renewal invoice (default: 8).
            </p>
          </div>

          {isAdmin && (
            <>
          <div>
            <label className="label-text">Fee Plan / Class Type *</label>
            <select
              value={form.planKey}
              onChange={(e) => handlePlanChange(e.target.value as PlanOptionKey)}
              className="input-field"
            >
              {PROGRAM_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">{selectedPlanHint}</p>
          </div>
          <div>
            <label className="label-text">Assigned Coach</label>
            <select
              value={form.assigned_coach_id}
              onChange={(e) => setForm({ ...form, assigned_coach_id: e.target.value })}
              className="input-field"
            >
              <option value="">Unassigned</option>
              {coaches
                .filter((c) => c.active || c.id === form.assigned_coach_id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title ? `${c.title} ` : ''}
                    {c.name}
                  </option>
                ))}
            </select>
          </div>

          {form.planKey === 'custom' && (
            <>
              <div>
                <label className="label-text">Custom Plan Name</label>
                <input
                  value={form.custom_plan_name}
                  onChange={(e) => setForm({ ...form, custom_plan_name: e.target.value })}
                  className="input-field"
                  placeholder="e.g. Weekend Camp Special"
                />
              </div>
              <div>
                <label className="label-text">Currency</label>
                <select
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })}
                  className="input-field"
                >
                  {SUPPORTED_CURRENCIES.map((cur) => (
                    <option key={cur} value={cur}>
                      {cur}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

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
            <label className="label-text">
              {editingStudent ? 'Balance (Classes)' : 'Opening Balance (Classes)'}
            </label>
            <input
              type="number"
              step="any"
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
            </>
          )}

          {modalError && (
            <div className="sm:col-span-2 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
              <span>{modalError}</span>
            </div>
          )}

          <div className="sm:col-span-2 flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setShowModal(false);
                setEditingStudent(null);
                setModalError(null);
              }}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-gold">
              {saving ? 'Saving…' : editingStudent ? 'Save Changes' : 'Save Student'}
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

      <ErrorBoundary
        fallbackTitle="Could not open Report & Invoice modal"
        onReset={() => setReportStudentId(null)}
      >
        <ReportInvoiceModal
          student={reportStudent}
          coach={coaches.find((c) => c.id === reportStudent?.assigned_coach_id)}
          onClose={() => setReportStudentId(null)}
          onInvoiceCreated={(msg) => {
            setToast(msg);
            setTimeout(() => setToast(null), 5000);
          }}
        />
      </ErrorBoundary>
    </div>
  );
}
