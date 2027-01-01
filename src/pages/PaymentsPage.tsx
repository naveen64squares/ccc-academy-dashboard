import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Download,
  IndianRupee,
  Plus,
  Receipt,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import {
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
import { InvoicesTrackerPanel } from '../components/InvoicesTrackerPanel';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import { MONTHLY_REVENUE_SERIES } from '../data/mockData';
import {
  CLASS_TYPE_LABELS,
  CLASS_TYPE_PRICING,
  CURRENCY_TO_INR,
  formatClassCount,
  formatCurrency,
  formatDate,
  PAYMENT_MODE_LABELS,
  PAYMENT_STATUS_LABELS,
  SUPPORTED_CURRENCIES,
} from '../lib/format';
import type { ClassType, CurrencyCode, PaymentMode, PaymentStatus } from '../types/database';

const SHOW_TOP_KPI_CARDS = false;

const CLASS_PIE_COLORS: Record<ClassType, string> = {
  offline_group: '#0f172a',
  online_group_8: '#d4941a',
  online_group_4: '#0d9488',
  one_on_one: '#3b82f6',
};

function csvEscape(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  return `"${s.replace(/"/g, '""')}"`;
}

export function PaymentsPage() {
  const { user } = useAuth();
  const { payments, students, coaches, attendance, feePlans, recordPayment, markPaymentPaid } =
    useAcademyData();

  const isAdmin = user?.role === 'master_admin';
  const studentId = user?.linked_student_id ?? 'stu-1';

  // Filters
  const [selectedMonth, setSelectedMonth] = useState('2026-12');
  const [searchQuery, setSearchQuery] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showModal, setShowModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Record payment form state
  const defaultStudent = students[0];
  const defaultPlan = feePlans[0];
  const defaultCycleEnd = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    student_id: defaultStudent?.id ?? '',
    fee_plan_id: defaultPlan?.id ?? '',
    amount: String(defaultPlan?.amount ?? 1600),
    currency: (defaultPlan?.currency ?? 'INR') as CurrencyCode,
    manualInrOverride: false,
    inr_override_value: String(defaultPlan?.inr_equivalent ?? 1600),
    classes_credited: String(defaultPlan?.classes_included ?? 24),
    cycle_extended_until: defaultCycleEnd,
    payment_mode: 'upi' as PaymentMode,
    gateway_ref: '',
    status: 'paid' as PaymentStatus,
    notes: '',
  });

  const computedAutoInr = Math.round(
    (Number(form.amount) || 0) * (CURRENCY_TO_INR[form.currency] ?? 1),
  );

  // RBAC-scoped payments
  const scopedPayments = useMemo(
    () => (isAdmin ? payments : payments.filter((p) => p.student_id === studentId)),
    [payments, isAdmin, studentId],
  );

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedPayments
      .filter((p) => {
        const stu = students.find((s) => s.id === p.student_id);
        const matchesQ =
          !q ||
          p.receipt_ref.toLowerCase().includes(q) ||
          (p.gateway_ref ?? '').toLowerCase().includes(q) ||
          (p.notes ?? '').toLowerCase().includes(q) ||
          (stu?.full_name.toLowerCase().includes(q) ?? false) ||
          (stu?.student_code.toLowerCase().includes(q) ?? false);
        const matchesCurrency = currencyFilter === 'all' || p.currency === currencyFilter;
        const matchesMode = modeFilter === 'all' || p.payment_mode === modeFilter;
        const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
        return matchesQ && matchesCurrency && matchesMode && matchesStatus;
      })
      .sort((a, b) => (b.paid_at ?? b.created_at).localeCompare(a.paid_at ?? a.created_at));
  }, [scopedPayments, students, searchQuery, currencyFilter, modeFilter, statusFilter]);

  // Admin KPI calculations
  const monthPaidPayments = useMemo(
    () =>
      payments.filter(
        (p) => p.status === 'paid' && (p.paid_at ?? p.created_at).startsWith(selectedMonth),
      ),
    [payments, selectedMonth],
  );
  const totalRevenueThisMonth = monthPaidPayments.reduce((sum, p) => sum + p.inr_equivalent, 0);

  const openInvoicesINR = payments
    .filter((p) => p.status === 'pending' || p.status === 'overdue')
    .reduce((sum, p) => sum + p.inr_equivalent, 0);
  const renewalPipelineINR = students
    .filter((s) => s.status === 'active' && s.balance_classes <= 2)
    .reduce((sum, s) => sum + (CLASS_TYPE_PRICING[s.class_type]?.defaultInr ?? 3500), 0);
  const pendingRenewalsValue = openInvoicesINR + renewalPipelineINR;

  const activePayingStudents = students.filter((s) => s.status === 'active').length;

  const coachPayoutSummary = useMemo(() => {
    return coaches.reduce((total, coach) => {
      const rate = coach.hourly_or_monthly_rate;
      if (rate === null || rate === undefined || Number.isNaN(rate)) {
        return total;
      }
      if (coach.rate_type === 'monthly') {
        return total + (coach.active ? rate : 0);
      }
      const monthSessions = attendance.filter(
        (a) =>
          a.coach_id === coach.id &&
          a.status === 'present' &&
          a.session_date.startsWith(selectedMonth),
      ).length;
      return total + monthSessions * rate;
    }, 0);
  }, [coaches, attendance, selectedMonth]);

  // Recharts Data
  const monthlyBarData = useMemo(() => {
    return MONTHLY_REVENUE_SERIES.map((m) =>
      m.month === 'Dec'
        ? {
            month: m.month,
            revenueINR: totalRevenueThisMonth,
            projectedLakhs: Number((totalRevenueThisMonth / 100000).toFixed(2)),
          }
        : {
            month: m.month,
            revenueINR: Math.round(m.inrLakhs * 100000),
            projectedLakhs: m.inrLakhs,
          },
    );
  }, [totalRevenueThisMonth]);

  const classTypeRevenueData = useMemo(() => {
    const totals: Record<ClassType, number> = {
      offline_group: 0,
      online_group_8: 0,
      online_group_4: 0,
      one_on_one: 0,
    };
    for (const p of payments) {
      if (p.status !== 'paid') continue;
      const stu = students.find((s) => s.id === p.student_id);
      const key: ClassType = stu?.class_type ?? 'one_on_one';
      totals[key] += p.inr_equivalent;
    }
    return (Object.keys(totals) as ClassType[])
      .map((key) => ({
        name: CLASS_TYPE_LABELS[key],
        value: totals[key],
        color: CLASS_PIE_COLORS[key],
      }))
      .filter((d) => d.value > 0);
  }, [payments, students]);

  const handleExportCSV = () => {
    const headers = [
      'Receipt Ref',
      'Date',
      'Student Code',
      'Student Name',
      'Program',
      'Amount',
      'Currency',
      'INR Equivalent',
      'Classes Credited',
      'Cycle Extended Until',
      'Payment Mode',
      'Gateway Ref',
      'Status',
      'Notes',
    ];
    const rows = filteredPayments.map((p) => {
      const stu = students.find((s) => s.id === p.student_id);
      return [
        csvEscape(p.receipt_ref),
        csvEscape((p.paid_at ?? p.created_at).slice(0, 10)),
        csvEscape(stu?.student_code ?? ''),
        csvEscape(stu?.full_name ?? ''),
        csvEscape(stu ? CLASS_TYPE_LABELS[stu.class_type] : ''),
        csvEscape(p.amount),
        csvEscape(p.currency),
        csvEscape(p.inr_equivalent),
        csvEscape(p.classes_credited),
        csvEscape(p.cycle_extended_until ?? ''),
        csvEscape(PAYMENT_MODE_LABELS[p.payment_mode]),
        csvEscape(p.gateway_ref ?? ''),
        csvEscape(PAYMENT_STATUS_LABELS[p.status]),
        csvEscape(p.notes ?? ''),
      ].join(',');
    });
    const csv = [headers.map(csvEscape).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ccc-finances-ledger-${selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleRecord = (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === form.student_id);
    const finalInr = form.manualInrOverride
      ? Number(form.inr_override_value) || computedAutoInr
      : computedAutoInr;
    const classesNum = Number(form.classes_credited) || 0;

    recordPayment({
      student_id: form.student_id,
      fee_plan_id: form.fee_plan_id || null,
      amount: Number(form.amount) || 0,
      currency: form.currency,
      inr_equivalent: finalInr,
      classes_credited: classesNum,
      cycle_extended_until: form.cycle_extended_until || null,
      payment_mode: form.payment_mode,
      gateway_ref: form.gateway_ref.trim() || null,
      status: form.status,
      paid_at: form.status === 'paid' ? new Date().toISOString() : null,
      notes: form.notes.trim() || null,
    });
    setShowModal(false);
    setToast(
      form.status === 'paid'
        ? `Payment recorded for ${stu?.full_name ?? 'student'} (${formatCurrency(finalInr, 'INR')}). Added +${classesNum} classes to balance.`
        : `Invoice created for ${stu?.full_name ?? 'student'}. Classes will credit once marked Paid.`,
    );
    setTimeout(() => setToast(null), 4500);
    setForm((prev) => ({ ...prev, gateway_ref: '', notes: '', manualInrOverride: false }));
  };

  // Student-only view
  if (!isAdmin) {
    const myPaidTotal = scopedPayments
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.amount, 0);
    const myPending = scopedPayments.filter(
      (p) => p.status === 'pending' || p.status === 'overdue',
    ).length;

    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-bold text-navy-900">My Fee History &amp; Receipts</h2>
          <p className="text-sm text-slate-500">
            Personal payment receipts, credited classes, and open invoices.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard
            label="Total Paid"
            value={formatCurrency(myPaidTotal, scopedPayments[0]?.currency ?? 'INR')}
            subtext={`${scopedPayments.filter((p) => p.status === 'paid').length} paid receipts`}
            icon={IndianRupee}
            accent="green"
          />
          <StatCard
            label="Open Invoices"
            value={myPending}
            subtext={myPending > 0 ? 'Payment pending' : 'All settled'}
            icon={Receipt}
            accent={myPending > 0 ? 'amber' : 'navy'}
          />
        </div>

        <div className="card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-navy-900 flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-gold-600" />
              Payment Receipts
            </h3>
            <span className="text-xs text-slate-500">{scopedPayments.length} records</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Receipt Ref</th>
                  <th className="px-4 py-3.5">Amount</th>
                  <th className="px-4 py-3.5 text-center">Classes</th>
                  <th className="px-4 py-3.5">Mode</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-navy-900">
                      {p.receipt_ref}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-navy-900">
                      {formatCurrency(p.amount, p.currency)}
                    </td>
                    <td className="px-4 py-3.5 text-center text-xs font-semibold text-slate-700">
                      +{p.classes_credited}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {PAYMENT_MODE_LABELS[p.payment_mode]}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={PAYMENT_STATUS_LABELS[p.status]}
                        tone={
                          p.status === 'paid'
                            ? 'green'
                            : p.status === 'overdue'
                              ? 'red'
                              : 'amber'
                        }
                        dot
                      />
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {formatDate(p.paid_at ?? p.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // MASTER ADMIN FINANCES & FEE MANAGEMENT
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Finances &amp; Multi-Currency Ledger</h2>
          <p className="text-sm text-slate-500">
            Unified INR reporting across INR, USD, GBP, EUR, AED &amp; SGD with automatic class-balance top-ups.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="input-field w-auto text-xs"
            aria-label="Reporting month"
          />
          <button type="button" onClick={handleExportCSV} className="btn-secondary">
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button type="button" onClick={() => setShowModal(true)} className="btn-gold">
            <Plus className="h-4 w-4" />
            Record Payment
          </button>
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toast}
        </div>
      )}

      {/* Created Invoices Tracker (wired to Students -> Create Invoice) */}
      <InvoicesTrackerPanel />

      {/* 4 Required KPI Cards (hidden via feature flag; underlying calculations stay intact) */}
      {SHOW_TOP_KPI_CARDS && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Total Revenue This Month"
            value={formatCurrency(totalRevenueThisMonth, 'INR')}
            subtext={`${monthPaidPayments.length} settled receipts in ${selectedMonth}`}
            icon={IndianRupee}
            accent="gold"
          />
          <StatCard
            label="Pending Renewals Value"
            value={formatCurrency(pendingRenewalsValue, 'INR')}
            subtext={`${formatCurrency(openInvoicesINR, 'INR')} open + low-bal pipeline`}
            icon={Receipt}
            accent={pendingRenewalsValue > 0 ? 'amber' : 'green'}
          />
          <StatCard
            label="Active Paying Students"
            value={activePayingStudents}
            subtext={`of ${students.length} total students enrolled`}
            icon={Users}
            accent="navy"
          />
          <StatCard
            label="Coach Payout Summary"
            value={formatCurrency(coachPayoutSummary, 'INR')}
            subtext={`Retainers + hourly logs (${selectedMonth})`}
            icon={Wallet}
            accent="green"
          />
        </div>
      )}

      {/* Interactive Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="card p-5 lg:col-span-7">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-navy-900">Monthly Revenue (INR)</h3>
              <p className="text-xs text-slate-500">
                Consolidated collections across all currencies (6-month view)
              </p>
            </div>
            <StatusBadge label="INR Base" tone="gold" />
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyBarData} margin={{ top: 10, right: 12, left: -6, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: number) => [formatCurrency(value, 'INR'), 'Revenue']}
                  contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                />
                <Bar dataKey="revenueINR" radius={[6, 6, 0, 0]}>
                  {monthlyBarData.map((entry) => (
                    <Cell
                      key={entry.month}
                      fill={entry.month === 'Dec' ? '#d4941a' : '#0f172a'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5 lg:col-span-5">
          <h3 className="text-sm font-semibold text-navy-900">
            Class-Type Revenue Breakdown (INR Eq.)
          </h3>
          <p className="text-xs text-slate-500 mb-3">
            Paid receipts grouped by academy program format
          </p>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={classTypeRevenueData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={48}
                  outerRadius={76}
                  paddingAngle={2}
                >
                  {classTypeRevenueData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val: number) => [formatCurrency(val, 'INR'), 'Collected']}
                  contentStyle={{ borderRadius: '8px', fontSize: '12px' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5">
            {classTypeRevenueData.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-600">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.name}
                </span>
                <span className="font-semibold text-navy-900">
                  {formatCurrency(item.value, 'INR')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Filters for Transactions Table */}
      <div className="card p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search receipt, student, Stripe/Razorpay ref…"
              className="input-field pl-9"
            />
          </div>
          <div className="lg:col-span-2">
            <select
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value)}
              className="input-field"
              aria-label="Filter by currency"
            >
              <option value="all">All currencies</option>
              {SUPPORTED_CURRENCIES.map((cur) => (
                <option key={cur} value={cur}>
                  {cur}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-3">
            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className="input-field"
              aria-label="Filter by payment mode"
            >
              <option value="all">All payment modes</option>
              {Object.entries(PAYMENT_MODE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-field"
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              {Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Transactions Ledger */}
      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-navy-900 flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-gold-600" />
            Transactions Ledger ({filteredPayments.length})
          </h3>
          <span className="text-xs text-slate-500">
            Filtered INR Total:{' '}
            <strong className="text-navy-900">
              {formatCurrency(
                filteredPayments.reduce((s, p) => s + p.inr_equivalent, 0),
                'INR',
              )}
            </strong>
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Receipt / Ref</th>
                <th className="px-4 py-3.5">Student</th>
                <th className="px-4 py-3.5">Amount</th>
                <th className="px-4 py-3.5">INR Eq.</th>
                <th className="px-4 py-3.5 text-center">Top-Up</th>
                <th className="px-4 py-3.5">Mode</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Date / Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPayments.map((p) => {
                const stu = students.find((s) => s.id === p.student_id);
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="font-mono text-xs font-semibold text-navy-900">
                        {p.receipt_ref}
                      </div>
                      {p.gateway_ref && (
                        <div className="font-mono text-[10px] text-slate-400 truncate max-w-[140px]">
                          {p.gateway_ref}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-navy-900">{stu?.full_name ?? '—'}</div>
                      <div className="text-[11px] text-slate-500">
                        {stu ? CLASS_TYPE_LABELS[stu.class_type] : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-navy-900 whitespace-nowrap">
                      {formatCurrency(p.amount, p.currency)}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {formatCurrency(p.inr_equivalent, 'INR')}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-navy-900">
                        +{p.classes_credited} cls
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {PAYMENT_MODE_LABELS[p.payment_mode]}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={PAYMENT_STATUS_LABELS[p.status]}
                        tone={
                          p.status === 'paid'
                            ? 'green'
                            : p.status === 'overdue'
                              ? 'red'
                              : p.status === 'pending'
                                ? 'amber'
                                : 'slate'
                        }
                        dot
                      />
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      {p.status === 'pending' || p.status === 'overdue' ? (
                        <button
                          type="button"
                          onClick={() => {
                            markPaymentPaid(p.id);
                            setToast(
                              `Marked ${p.receipt_ref} as Paid and credited +${p.classes_credited} classes to ${stu?.full_name ?? 'student'}.`,
                            );
                            setTimeout(() => setToast(null), 4000);
                          }}
                          className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          Mark Paid
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500">
                          {formatDate(p.paid_at ?? p.created_at)}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Multi-Currency Payment Modal */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Record Fee Payment"
        subtitle="Auto-converts INR, USD, GBP, EUR, AED & SGD with optional manual settlement override."
        size="lg"
      >
        <form onSubmit={handleRecord} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">Student</label>
              <select
                value={form.student_id}
                onChange={(e) => {
                  const stu = students.find((s) => s.id === e.target.value);
                  setForm((prev) => ({
                    ...prev,
                    student_id: e.target.value,
                    currency: stu?.currency ?? prev.currency,
                  }));
                }}
                className="input-field"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({formatClassCount(s.balance_classes)} cls · {s.country})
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
                  if (!plan) return;
                  setForm((prev) => ({
                    ...prev,
                    fee_plan_id: plan.id,
                    amount: String(plan.amount),
                    currency: plan.currency,
                    inr_override_value: String(plan.inr_equivalent),
                    classes_credited: String(plan.classes_included),
                  }));
                }}
                className="input-field"
              >
                {feePlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatCurrency(p.amount, p.currency)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label-text">Amount</label>
              <input
                required
                type="number"
                min="0"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Currency</label>
              <select
                value={form.currency}
                onChange={(e) =>
                  setForm({
                    ...form,
                    currency: e.target.value as CurrencyCode,
                  })
                }
                className="input-field"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c} (1 {c} ≈ ₹{CURRENCY_TO_INR[c]})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">INR Equivalent</label>
              <input
                type="number"
                min="0"
                value={form.manualInrOverride ? form.inr_override_value : String(computedAutoInr)}
                disabled={!form.manualInrOverride}
                onChange={(e) => setForm({ ...form, inr_override_value: e.target.value })}
                className="input-field disabled:bg-slate-50 disabled:text-slate-600"
              />
              <label className="mt-1 inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={form.manualInrOverride}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      manualInrOverride: e.target.checked,
                      inr_override_value: String(computedAutoInr),
                    })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300 text-gold-600 focus:ring-gold-500"
                />
                Manual INR override
              </label>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">Classes Top-Up (Added to Balance)</label>
              <input
                type="number"
                min="0"
                value={form.classes_credited}
                onChange={(e) => setForm({ ...form, classes_credited: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Extend Monthly Cycle Until</label>
              <input
                type="date"
                value={form.cycle_extended_until}
                onChange={(e) => setForm({ ...form, cycle_extended_until: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label-text">Payment Mode</label>
              <select
                value={form.payment_mode}
                onChange={(e) => setForm({ ...form, payment_mode: e.target.value as PaymentMode })}
                className="input-field"
              >
                {(['upi', 'bank_transfer', 'card', 'stripe', 'razorpay', 'cash', 'paypal'] as PaymentMode[]).map(
                  (m) => (
                    <option key={m} value={m}>
                      {PAYMENT_MODE_LABELS[m]}
                    </option>
                  ),
                )}
              </select>
            </div>
            <div>
              <label className="label-text">Gateway / UPI Reference</label>
              <input
                value={form.gateway_ref}
                onChange={(e) => setForm({ ...form, gateway_ref: e.target.value })}
                className="input-field"
                placeholder="pi_..., pay_..., UTR"
              />
            </div>
            <div>
              <label className="label-text">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as PaymentStatus })}
                className="input-field"
              >
                {Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label-text">Notes (Optional)</label>
            <input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="input-field"
              placeholder="e.g. Settlement bank note or bundled months"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-gold">
              Save Payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
