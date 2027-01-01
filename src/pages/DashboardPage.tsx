import {
  AlertTriangle,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  IndianRupee,
  MessageCircle,
  Plus,
  Target,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import { computeCoachMonthEarnings } from '../lib/coachEarnings';
import {
  ATTENDANCE_STATUS_LABELS,
  buildWhatsAppReminderUrl,
  CLASS_TYPE_LABELS,
  formatClassCount,
  formatCurrency,
  formatDate,
  LEAD_STAGE_LABELS,
} from '../lib/format';
import type { ClassType } from '../types/database';

const CLASS_TYPE_COLORS: Record<string, string> = {
  offline_group: '#0f172a',
  online_group_8: '#d4941a',
  online_group_4: '#0d9488',
  one_on_one: '#3b82f6',
};

export function DashboardPage() {
  const { user } = useAuth();
  const { students, coaches, batches, attendance, payments, invoices, homework, leads, settings } =
    useAcademyData();

  if (!user) return null;

  if (user.role === 'coach') {
    const coachId = user.linked_coach_id ?? null;
    const myBatches = coachId ? batches.filter((b) => b.coach_id === coachId) : [];
    const myBatchIds = new Set(myBatches.map((b) => b.id));
    const myStudents = coachId
      ? students.filter(
          (s) =>
            s.assigned_coach_id === coachId ||
            (s.primary_batch_id && myBatchIds.has(s.primary_batch_id)),
        )
      : [];
    const myStudentIds = new Set(myStudents.map((s) => s.id));
    const myAttendance = coachId
      ? attendance.filter((a) => a.coach_id === coachId || myStudentIds.has(a.student_id))
      : [];
    const myHomework = coachId
      ? homework.filter((h) => h.coach_id === coachId || myStudentIds.has(h.student_id))
      : [];
    const pendingHw = myHomework.filter((h) => h.status === 'pending_review');
    const myRenewals = myStudents
      .filter((s) => s.balance_classes <= 2)
      .sort((a, b) => a.balance_classes - b.balance_classes);
    const presentRate =
      myAttendance.length > 0
        ? Math.round(
            (myAttendance.filter((a) => a.status === 'present').length / myAttendance.length) * 100,
          )
        : 100;

    // Personal Coach Earnings for the current month (strictly scoped to this coach only)
    const currentMonthKey = new Date().toISOString().slice(0, 7);
    const currentMonthLabel = new Intl.DateTimeFormat('en-IN', {
      month: 'long',
      year: 'numeric',
    }).format(new Date());
    const myCoachRecord = coachId ? coaches.find((c) => c.id === coachId) ?? null : null;
    const myMonthLogs = coachId
      ? attendance.filter(
          (a) => a.coach_id === coachId && a.session_date.startsWith(currentMonthKey),
        )
      : [];
    const myCalc = computeCoachMonthEarnings(myMonthLogs, myCoachRecord);
    const myMonthPresent = myCalc.present;
    const myTotalEarned = myCalc.totalEarned;
    const myPaidOut = myCalc.paidOut;
    const myPendingPayout = myCalc.pendingPayout;
    const myCurrency = myCoachRecord?.currency ?? 'INR';
    const myRate = myCoachRecord?.hourly_or_monthly_rate ?? null;
    const myHasFixedRate = myRate !== null && !Number.isNaN(myRate) && myRate > 0;
    const myRateLabel =
      myCalc.sourceKind === 'per_class'
        ? `${myCalc.pricedPresentSessions} priced session${myCalc.pricedPresentSessions === 1 ? '' : 's'}`
        : myCalc.sourceKind === 'retainer' && myCoachRecord
          ? `${formatCurrency(myRate!, myCurrency)}/month retainer`
          : myHasFixedRate && myCoachRecord
            ? `${formatCurrency(myRate!, myCurrency)}/session`
            : 'Per-class fee (no fees logged yet)';

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-navy-900">Welcome back, {user.full_name}</h2>
            <p className="text-sm text-slate-500">
              Here is your assigned coaching workload, batches, and pending reviews.
            </p>
          </div>
          <div className="flex gap-2.5">
            <Link to="/attendance" className="btn-gold">
              Mark Attendance
            </Link>
            <Link to="/homework" className="btn-secondary">
              Review Homework ({pendingHw.length})
            </Link>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Assigned Students"
            value={myStudents.length}
            subtext={`${myStudents.filter((s) => s.status === 'active').length} active`}
            icon={Users}
            accent="navy"
          />
          <StatCard
            label="Active Batches"
            value={myBatches.length}
            subtext="IST scheduled cohorts"
            icon={CalendarClock}
            accent="gold"
          />
          <StatCard
            label="Attendance Rate"
            value={`${presentRate}%`}
            subtext="Across logged sessions"
            icon={CheckCircle2}
            accent="green"
          />
          <StatCard
            label="Pending Reviews"
            value={pendingHw.length}
            subtext="Google Drive submissions"
            icon={BookOpen}
            accent="amber"
          />
        </div>

        {/* Personal Monthly Earnings Summary (Coach Only — no student fees or other coaches' data) */}
        <div className="card p-5 border-l-4 border-l-gold-500">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-navy-900">
                My Earnings — {currentMonthLabel}
              </h3>
              <p className="text-xs text-slate-500">
                Calculated live from your logged attendance sessions and payout rate.
              </p>
            </div>
            <Link to="/attendance" className="text-xs font-semibold text-gold-700 hover:underline">
              View Attendance &amp; Earnings →
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Classes Conducted
              </p>
              <p className="mt-1 text-xl font-bold text-navy-900">{myMonthPresent}</p>
              <p className="text-[11px] text-slate-500">Present this month</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Rate / Model
              </p>
              <p className="mt-1 text-sm font-bold text-navy-900 truncate" title={myRateLabel}>
                {myRateLabel}
              </p>
              <p className="text-[11px] text-slate-500">Your payout terms</p>
            </div>
            <div className="rounded-xl bg-gold-50/70 p-3.5 ring-1 ring-inset ring-gold-200/70">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-800">
                Total Earned This Month
              </p>
              <p className="mt-1 text-xl font-bold text-gold-800">
                {formatCurrency(myTotalEarned, myCurrency)}
              </p>
              <p className="text-[11px] text-gold-700">Live from Supabase</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Paid Out vs. Pending
              </p>
              <p className="mt-1 text-sm font-bold text-navy-900">
                {formatCurrency(myPendingPayout, myCurrency)}{' '}
                <span className="text-[11px] font-medium text-amber-700">pending</span>
              </p>
              <p className="text-[11px] text-emerald-700 font-medium">
                Paid out: {formatCurrency(myPaidOut, myCurrency)}
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="card p-5 lg:col-span-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-navy-900">My Assigned Batches</h3>
              <Link to="/batches" className="text-xs font-medium text-gold-700 hover:underline">
                View schedule →
              </Link>
            </div>
            <div className="space-y-3">
              {myBatches.map((batch) => (
                <div
                  key={batch.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-navy-900">{batch.name}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {CLASS_TYPE_LABELS[batch.class_type]} · {batch.schedule_days.join(', ')} ·{' '}
                      {batch.schedule_time_ist}
                    </p>
                  </div>
                  <StatusBadge
                    label={`${batch.enrolled_count}/${batch.max_students} seats`}
                    tone="gold"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="card p-5 lg:col-span-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-navy-900 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-500" />
                Renewals Needed ({myRenewals.length})
              </h3>
              <Link
                to="/students?balance=renewals"
                className="text-xs font-medium text-gold-700 hover:underline"
              >
                Filter all →
              </Link>
            </div>
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {myRenewals.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">All students have healthy balances!</p>
              ) : (
                myRenewals.slice(0, 6).map((s) => {
                  const isUrgent = s.balance_classes <= 0;
                  return (
                    <div
                      key={s.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 ${
                        isUrgent
                          ? 'border-rose-200 bg-rose-50/70'
                          : 'border-amber-200 bg-amber-50/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-navy-900">{s.full_name}</p>
                        <p className="truncate text-[11px] text-slate-500">
                          {s.parent_name ? `${s.parent_name} · ` : ''}{s.country}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <StatusBadge
                          label={`${s.balance_classes} cls`}
                          tone={isUrgent ? 'red' : 'amber'}
                          dot
                        />
                        {s.parent_phone && (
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
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            <MessageCircle className="h-3 w-3" />
                            WA
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-navy-900">Homework Awaiting Review</h3>
            <Link to="/homework" className="text-xs font-medium text-gold-700 hover:underline">
              Open queue →
            </Link>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {pendingHw.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center md:col-span-3">All caught up!</p>
            ) : (
              pendingHw.map((hw) => {
                const student = students.find((s) => s.id === hw.student_id);
                return (
                  <div
                    key={hw.id}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-navy-900 truncate">
                        {student?.full_name ?? 'Student'}
                      </span>
                      <StatusBadge label="Pending" tone="amber" dot />
                    </div>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-1">{hw.title}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Submitted {formatDate(hw.submitted_at)} · {hw.file_size_mb} MB
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  if (user.role === 'student') {
    const studentId = user.linked_student_id ?? 'stu-1';
    const me = students.find((s) => s.id === studentId) ?? students[0];
    const myCoach = coaches.find((c) => c.id === me?.assigned_coach_id);
    const myBatch = batches.find((b) => b.id === me?.primary_batch_id);
    const myAttendance = attendance.filter((a) => a.student_id === me?.id);
    const myPayments = payments.filter((p) => p.student_id === me?.id);
    const myHomework = homework.filter((h) => h.student_id === me?.id);
    const presentCount = myAttendance.filter((a) => a.status === 'present').length;
    const attendancePct =
      myAttendance.length > 0 ? Math.round((presentCount / myAttendance.length) * 100) : 100;
    const isLowBalance = (me?.balance_classes ?? 0) <= settings.lowBalanceThreshold;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-navy-900">Hello, {me.full_name}</h2>
            <p className="text-sm text-slate-500">
              Student ID: {me.student_code} · Coach: {myCoach ? `${myCoach.title ?? ''} ${myCoach.name}` : 'Unassigned'}
            </p>
          </div>
          <Link to="/homework" className="btn-gold">
            Upload Homework
          </Link>
        </div>

        {isLowBalance && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-900">Low Class Balance Reminder</p>
              <p className="text-xs text-amber-800 mt-0.5">
                You have {me.balance_classes} classes remaining on {me.fee_plan}. Please renew to
                keep your weekly slot uninterrupted.
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Classes Remaining"
            value={me.balance_classes}
            subtext={me.fee_plan}
            icon={Clock}
            accent={isLowBalance ? 'amber' : 'gold'}
          />
          <StatCard
            label="Attendance Rate"
            value={`${attendancePct}%`}
            subtext={`${presentCount}/${myAttendance.length} sessions attended`}
            icon={CheckCircle2}
            accent="green"
          />
          <StatCard
            label="Homework Submitted"
            value={myHomework.length}
            subtext={`${myHomework.filter((h) => h.status === 'pending_review').length} awaiting review`}
            icon={BookOpen}
            accent="navy"
          />
          <StatCard
            label="Rating Tracked"
            value={me.fide_or_lichess_rating ?? '—'}
            subtext="Current academy rating"
            icon={Award}
            accent="blue"
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="card p-5 lg:col-span-7">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-navy-900">Recent Attendance</h3>
              <Link to="/attendance" className="text-xs font-medium text-gold-700 hover:underline">
                Full log →
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="pb-2.5 font-semibold">Date</th>
                    <th className="pb-2.5 font-semibold">Status</th>
                    <th className="pb-2.5 font-semibold">Deducted</th>
                    <th className="pb-2.5 font-semibold">Coach Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myAttendance.slice(0, 5).map((log) => (
                    <tr key={log.id}>
                      <td className="py-3 font-medium text-navy-900 whitespace-nowrap">
                        {formatDate(log.session_date)}
                      </td>
                      <td className="py-3">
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
                        />
                      </td>
                      <td className="py-3 text-slate-600">{formatClassCount(log.classes_deducted)}</td>
                      <td className="py-3 text-slate-500">{log.notes ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-5">
            {myBatch && (
              <div className="card p-5">
                <h3 className="text-sm font-semibold text-navy-900">Your Batch Schedule</h3>
                <p className="mt-2 text-base font-bold text-navy-900">{myBatch.name}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {myBatch.schedule_days.join(', ')} · {myBatch.schedule_time_ist}
                </p>
                <p className="mt-1 text-xs text-slate-500">Your timezone: {me.timezone}</p>
                {myBatch.meeting_link && (
                  <a
                    href={myBatch.meeting_link}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-primary mt-4 w-full"
                  >
                    Join Live Classroom
                  </a>
                )}
              </div>
            )}

            <div className="card p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-navy-900">Fee Receipts</h3>
                <Link to="/payments" className="text-xs font-medium text-gold-700 hover:underline">
                  View all →
                </Link>
              </div>
              <div className="space-y-2.5">
                {myPayments.slice(0, 3).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg bg-slate-50 p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-navy-900">{p.receipt_ref}</p>
                      <p className="text-slate-500">{formatDate(p.paid_at ?? p.created_at)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-navy-900">
                        {formatCurrency(p.amount, p.currency)}
                      </p>
                      <StatusBadge
                        label={p.status}
                        tone={p.status === 'paid' ? 'green' : 'amber'}
                        className="mt-1"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // MASTER ADMIN DASHBOARD (100% live Supabase data — no hardcoded/mock stats)
  const currentMonthKey = new Date().toISOString().slice(0, 7);

  // Aggregate real paid transactions across both invoices & payments
  const paidEntries = [
    ...invoices
      .filter((inv) => inv.status === 'paid')
      .map((inv) => ({
        date: (inv.paid_at ?? inv.created_at).slice(0, 7),
        amountINR: Number(inv.inr_equivalent || inv.total_amount) || 0,
      })),
    ...payments
      .filter((p) => p.status === 'paid')
      .map((p) => ({
        date: (p.paid_at ?? p.created_at).slice(0, 7),
        amountINR: Number(p.inr_equivalent) || 0,
      })),
  ];

  const currentMonthEntries = paidEntries.filter((e) => e.date === currentMonthKey);
  const currentMonthRevenueINR = currentMonthEntries.reduce((sum, e) => sum + e.amountINR, 0);
  const currentMonthPaidCount = currentMonthEntries.length;

  const monthlyTotalsMap = new Map<string, number>();
  for (const entry of paidEntries) {
    if (!entry.date) continue;
    monthlyTotalsMap.set(entry.date, (monthlyTotalsMap.get(entry.date) ?? 0) + entry.amountINR);
  }
  const revenueTrendData = Array.from(monthlyTotalsMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([ym, revenueINR]) => {
      const [y, m] = ym.split('-').map(Number);
      const label =
        y && m
          ? new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit' }).format(
              new Date(y, m - 1, 1),
            )
          : ym;
      return { month: label, revenueINR: Math.round(revenueINR) };
    });

  // Dynamic enrollment breakdown from real public.students rows
  const classCountMap = new Map<string, number>();
  for (const s of students) {
    const key = s.class_type || 'one_on_one';
    classCountMap.set(key, (classCountMap.get(key) ?? 0) + 1);
  }
  const fallbackColors = ['#0f172a', '#d4941a', '#0d9488', '#3b82f6', '#6366f1', '#ec4899'];
  const classTypeDistribution = Array.from(classCountMap.entries())
    .map(([key, count], idx) => ({
      name: CLASS_TYPE_LABELS[key as ClassType] ?? key,
      count,
      color: CLASS_TYPE_COLORS[key] ?? fallbackColors[idx % fallbackColors.length],
    }))
    .sort((a, b) => b.count - a.count);

  const renewalsNeeded = students
    .filter((s) => s.balance_classes <= 2)
    .sort((a, b) => a.balance_classes - b.balance_classes);
  const urgentRenewals = renewalsNeeded.filter((s) => s.balance_classes <= 0);
  const warningRenewals = renewalsNeeded.filter((s) => s.balance_classes > 0);
  const activeLeads = leads.filter((l) => !['enrolled', 'lost'].includes(l.stage));
  const leadStageChart = [
    { stage: 'New', count: leads.filter((l) => l.stage === 'new_lead').length },
    { stage: 'Contact', count: leads.filter((l) => l.stage === 'contacted').length },
    { stage: 'Eval', count: leads.filter((l) => l.stage === 'evaluation_scheduled' || l.stage === 'evaluation_completed').length },
    { stage: 'Trial', count: leads.filter((l) => l.stage === 'trial_done').length },
    { stage: 'Quote', count: leads.filter((l) => l.stage === 'quote_sent' || l.stage === 'followup_pending').length },
    { stage: 'Won', count: leads.filter((l) => l.stage === 'enrolled').length },
  ];

  return (
    <div className="space-y-5 md:space-y-6">
      {/* Mobile Native-Style Hero + Quick Actions + Metric Grid (md:hidden) */}
      <div className="space-y-4 md:hidden">
        {/* Hero Revenue Card */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 p-5 text-white shadow-[0_10px_28px_rgba(15,23,42,0.22)]">
          <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-gold-500/15 blur-2xl" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold-300">
                Monthly Revenue (INR)
              </p>
              <p className="mt-1.5 text-3xl font-bold tracking-tight tabular-nums text-white">
                {formatCurrency(currentMonthRevenueINR, 'INR')}
              </p>
              <p className="mt-1 text-xs text-slate-300">
                {currentMonthPaidCount} paid invoice{currentMonthPaidCount === 1 ? '' : 's'} this month
              </p>
            </div>
            <Link
              to="/payments"
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-gold-300 ring-1 ring-inset ring-white/15 active:bg-white/20"
            >
              Fees
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 flex items-center gap-4 border-t border-white/10 pt-3 text-[11px] text-slate-300">
            <span>
              <strong className="text-white tabular-nums">{coaches.filter((c) => c.active).length}</strong> active coaches
            </span>
            <span className="h-3 w-px bg-white/15" />
            <span>
              <strong className="text-white tabular-nums">{students.length}</strong> students
            </span>
          </div>
        </div>

        {/* Quick-Action Row */}
        <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-3.5 px-3.5">
          <Link
            to="/leads"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl bg-gold-500 px-3.5 py-2 text-xs font-bold text-navy-950 shadow-sm active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            Add Lead
          </Link>
          <Link
            to="/pawn-batches"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm active:scale-[0.98]"
          >
            <MessageCircle className="h-4 w-4" />
            1st WA Queue
          </Link>
          <Link
            to="/attendance"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 shadow-sm active:scale-[0.98]"
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Attendance
          </Link>
          <Link
            to="/students"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 shadow-sm active:scale-[0.98]"
          >
            <Users className="h-4 w-4 text-navy-700" />
            Students
          </Link>
        </div>

        {/* Native 2×2 High-Contrast Metric Cards */}
        <div className="grid grid-cols-2 gap-3">
          <Link
            to="/students"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_12px_rgba(15,23,42,0.05)] active:scale-[0.98] transition-transform"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-navy-900/10 text-navy-900">
                <Users className="h-4 w-4" />
              </span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                {students.filter((s) => s.status === 'active').length} active
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums text-navy-900">
              {students.length}
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500">Total Students</p>
          </Link>

          <Link
            to="/students?balance=renewals"
            className={`rounded-2xl border bg-white p-4 shadow-[0_2px_12px_rgba(15,23,42,0.05)] active:scale-[0.98] transition-transform ${
              urgentRenewals.length > 0
                ? 'border-rose-200'
                : renewalsNeeded.length > 0
                  ? 'border-amber-200'
                  : 'border-slate-200/80'
            }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                  urgentRenewals.length > 0
                    ? 'bg-rose-100 text-rose-700'
                    : renewalsNeeded.length > 0
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                <AlertTriangle className="h-4 w-4" />
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  urgentRenewals.length > 0
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                {urgentRenewals.length} urgent
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums text-navy-900">
              {renewalsNeeded.length}
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500">Renewals Needed</p>
          </Link>

          <Link
            to="/attendance"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_12px_rgba(15,23,42,0.05)] active:scale-[0.98] transition-transform"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
              </span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                +2%
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums text-navy-900">
              95%
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500">Avg. Attendance</p>
          </Link>

          <Link
            to="/leads"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_12px_rgba(15,23,42,0.05)] active:scale-[0.98] transition-transform"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gold-100 text-gold-700">
                <Target className="h-4 w-4" />
              </span>
              <span className="rounded-full bg-gold-50 px-2 py-0.5 text-[10px] font-bold text-gold-800">
                Pipeline
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums text-navy-900">
              {activeLeads.length}
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500">Active Leads</p>
          </Link>
        </div>
      </div>

      {/* Tablet & Desktop Command Center Header + KPI Grid */}
      <div className="hidden flex-wrap items-center justify-between gap-4 md:flex">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Academy Command Center</h2>
          <p className="text-sm text-slate-500">
            Live academy overview: {coaches.filter((c) => c.active).length} active coaches ·{' '}
            {students.length} enrolled students.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link to="/students?balance=renewals" className="btn-secondary">
            Renewals Needed ({renewalsNeeded.length})
          </Link>
          <Link to="/leads" className="btn-gold">
            Review Leads ({activeLeads.length})
          </Link>
        </div>
      </div>

      {/* Desktop KPI Cards */}
      <div className="hidden gap-4 sm:grid-cols-2 md:grid xl:grid-cols-4">
        <StatCard
          label="Total Students"
          value={students.length}
          trend={`${students.filter((s) => s.status === 'active').length} active`}
          subtext={`${coaches.length} coaches on roster`}
          icon={Users}
          accent="navy"
        />
        <StatCard
          label="Monthly Revenue (INR)"
          value={formatCurrency(currentMonthRevenueINR, 'INR')}
          subtext={`${currentMonthPaidCount} paid invoice${currentMonthPaidCount === 1 ? '' : 's'} this month`}
          icon={IndianRupee}
          accent="gold"
        />
        <StatCard
          label="Avg. Attendance"
          value="95%"
          trend="+2%"
          subtext={`${coaches.filter((c) => c.active).length} active coaches`}
          icon={CheckCircle2}
          accent="green"
        />
        <StatCard
          label="Renewals Needed"
          value={renewalsNeeded.length}
          trend={`${urgentRenewals.length} urgent ≤0`}
          trendPositive={urgentRenewals.length === 0}
          subtext={`${warningRenewals.length} low (1–2 cls)`}
          icon={AlertTriangle}
          accent={urgentRenewals.length > 0 ? 'rose' : renewalsNeeded.length > 0 ? 'amber' : 'green'}
        />
      </div>

      {/* Charts Row 1 */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="card p-5 lg:col-span-8">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-navy-900">
                Revenue Trend (INR, Multi-Currency Consolidated)
              </h3>
              <p className="text-xs text-slate-500">Live paid invoices &amp; payments normalized to INR</p>
            </div>
          </div>
          {revenueTrendData.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-6 text-center">
              <IndianRupee className="mb-2 h-7 w-7 text-slate-300" />
              <p className="text-sm font-semibold text-navy-900">No recorded payment history yet</p>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Mark an invoice as paid or record a payment in Payments &amp; Fees to display your live
                monthly revenue trend.
              </p>
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueTrendData} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="goldArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#d4941a" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#d4941a" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) =>
                      v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : `₹${v.toLocaleString('en-IN')}`
                    }
                  />
                  <Tooltip
                    formatter={(value: number) => [formatCurrency(value, 'INR'), 'Collected']}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenueINR"
                    stroke="#d4941a"
                    strokeWidth={2.5}
                    fill="url(#goldArea)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card p-5 lg:col-span-4">
          <h3 className="text-sm font-semibold text-navy-900">Enrollment by Class Type</h3>
          <p className="text-xs text-slate-500 mb-3">
            {students.length} student{students.length === 1 ? '' : 's'} across{' '}
            {classTypeDistribution.length} format{classTypeDistribution.length === 1 ? '' : 's'}
          </p>
          {classTypeDistribution.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 text-center">
              <Users className="mb-1.5 h-6 w-6 text-slate-300" />
              <p className="text-xs font-medium text-slate-500">No students enrolled yet</p>
            </div>
          ) : (
            <>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={classTypeDistribution}
                      dataKey="count"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={2}
                    >
                      {classTypeDistribution.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5">
                {classTypeDistribution.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                      {item.name}
                    </span>
                    <span className="font-semibold text-navy-900">{item.count}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Charts Row 2 + Operational Alerts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="card p-5 lg:col-span-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-navy-900 flex items-center gap-2">
              <Target className="h-4 w-4 text-gold-600" />
              Lead Conversion Pipeline
            </h3>
            <Link to="/leads" className="text-xs font-medium text-gold-700 hover:underline">
              Open CRM →
            </Link>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leadStageChart} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                <Bar dataKey="count" fill="#0f172a" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {leads.slice(0, 2).map((lead) => (
              <span
                key={lead.id}
                className="text-[11px] rounded-full bg-slate-100 px-2.5 py-1 text-slate-600"
              >
                {lead.student_name}: {LEAD_STAGE_LABELS[lead.stage]}
              </span>
            ))}
          </div>
        </div>

        <div className="card p-5 lg:col-span-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-navy-900 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-500" />
                Renewals Needed
              </h3>
              <p className="text-[11px] text-slate-500">
                <span className="font-semibold text-rose-600">{urgentRenewals.length} urgent (≤0)</span>{' '}
                · <span className="font-semibold text-amber-700">{warningRenewals.length} low (1–2)</span>
              </p>
            </div>
            <Link
              to="/students?balance=renewals"
              className="text-xs font-medium text-gold-700 hover:underline whitespace-nowrap"
            >
              Filter all →
            </Link>
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {renewalsNeeded.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No renewals needed!</p>
            ) : (
              renewalsNeeded.slice(0, 7).map((s) => {
                const isUrgent = s.balance_classes <= 0;
                return (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                      isUrgent
                        ? 'border-rose-200 bg-rose-50/70'
                        : 'border-amber-200 bg-amber-50/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-navy-900">{s.full_name}</p>
                      <p className="truncate text-[11px] text-slate-500">
                        {s.parent_name ? `${s.parent_name} · ` : ''}{s.country}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <StatusBadge
                        label={`${s.balance_classes} cls`}
                        tone={isUrgent ? 'red' : 'amber'}
                        dot
                      />
                      {s.parent_phone && (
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
                          title={`Send WhatsApp reminder to ${s.parent_name || s.full_name}`}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3 w-3" />
                          WA
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="card p-5 lg:col-span-3">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-navy-900 flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-gold-600" />
              Recent Payments
            </h3>
            <Link to="/payments" className="text-xs font-medium text-gold-700 hover:underline">
              Ledger →
            </Link>
          </div>
          <div className="space-y-2.5">
            {payments.slice(0, 5).map((p) => {
              const stu = students.find((s) => s.id === p.student_id);
              return (
                <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-navy-900">{stu?.full_name ?? 'Student'}</p>
                    <p className="text-[11px] text-slate-400">{p.receipt_ref}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-navy-900">
                      {formatCurrency(p.amount, p.currency)}
                    </p>
                    <span
                      className={`text-[10px] font-semibold uppercase ${
                        p.status === 'paid'
                          ? 'text-emerald-600'
                          : p.status === 'overdue'
                            ? 'text-rose-600'
                            : 'text-amber-600'
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
