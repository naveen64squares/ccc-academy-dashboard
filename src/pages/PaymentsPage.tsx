import { useState } from 'react';
import { CreditCard, IndianRupee, Plus, Receipt, TrendingUp } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import {
  CURRENCY_TO_INR,
  formatCurrency,
  formatDate,
  PAYMENT_MODE_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../lib/format';
import type { CurrencyCode, PaymentMode, PaymentStatus } from '../types/database';

export function PaymentsPage() {
  const { user } = useAuth();
  const { payments, students, feePlans, recordPayment } = useAcademyData();

  const isAdmin = user?.role === 'master_admin';
  const studentId = user?.linked_student_id ?? 'stu-1';

  const visiblePayments = isAdmin
    ? payments
    : payments.filter((p) => p.student_id === studentId);

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    student_id: students[0]?.id ?? '',
    fee_plan_id: feePlans[0]?.id ?? '',
    amount: String(feePlans[0]?.amount ?? 3500),
    currency: (feePlans[0]?.currency ?? 'INR') as CurrencyCode,
    classes_credited: String(feePlans[0]?.classes_included ?? 8),
    payment_mode: 'upi' as PaymentMode,
    status: 'paid' as PaymentStatus,
    notes: '',
  });

  const paidINR = visiblePayments
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.inr_equivalent, 0);
  const pendingINR = visiblePayments
    .filter((p) => p.status === 'pending' || p.status === 'overdue')
    .reduce((sum, p) => sum + p.inr_equivalent, 0);

  const currencyBreakdown = (['INR', 'USD', 'GBP', 'SGD', 'AED'] as CurrencyCode[]).map((cur) => ({
    currency: cur,
    inr: payments
      .filter((p) => p.status === 'paid' && p.currency === cur)
      .reduce((sum, p) => sum + p.inr_equivalent, 0),
  }));

  const handleRecord = (e: React.FormEvent) => {
    e.preventDefault();
    recordPayment({
      student_id: form.student_id,
      fee_plan_id: form.fee_plan_id || null,
      amount: Number(form.amount) || 0,
      currency: form.currency,
      classes_credited: Number(form.classes_credited) || 0,
      payment_mode: form.payment_mode,
      status: form.status,
      paid_at: form.status === 'paid' ? new Date().toISOString() : null,
      notes: form.notes.trim() || null,
    });
    setShowModal(false);
    setForm((prev) => ({ ...prev, notes: '' }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">
            {isAdmin ? 'Payments & Multi-Currency Fee Plans' : 'My Fee History & Receipts'}
          </h2>
          <p className="text-sm text-slate-500">
            {isAdmin
              ? 'Automatic INR consolidation across INR, USD, GBP, SGD, and AED receipts.'
              : 'Track your academy fee invoices, receipts, and payment status.'}
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => setShowModal(true)} className="btn-gold">
            <Plus className="h-4 w-4" />
            Record Payment
          </button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label={isAdmin ? 'Collected (INR Eq.)' : 'Total Paid'}
          value={formatCurrency(paidINR, 'INR')}
          subtext={`${visiblePayments.filter((p) => p.status === 'paid').length} paid receipts`}
          icon={IndianRupee}
          accent="green"
        />
        <StatCard
          label="Pending / Overdue"
          value={formatCurrency(pendingINR, 'INR')}
          subtext={`${visiblePayments.filter((p) => ['pending', 'overdue'].includes(p.status)).length} open invoices`}
          icon={Receipt}
          accent={pendingINR > 0 ? 'amber' : 'navy'}
        />
        <StatCard
          label="Active Fee Plans"
          value={feePlans.length}
          subtext="INR · USD · GBP · SGD · AED"
          icon={TrendingUp}
          accent="gold"
        />
      </div>

      {isAdmin && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="card p-5 lg:col-span-5">
            <h3 className="text-sm font-semibold text-navy-900 mb-3">
              Collected Revenue by Currency (INR Eq.)
            </h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={currencyBreakdown} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="currency" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val: number) => [formatCurrency(val, 'INR'), 'INR Equivalent']}
                    contentStyle={{ borderRadius: '8px', fontSize: '12px' }}
                  />
                  <Bar dataKey="inr" fill="#d4941a" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card p-5 lg:col-span-7">
            <h3 className="text-sm font-semibold text-navy-900 mb-3">Fee Plans Catalog</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {feePlans.map((plan) => (
                <div
                  key={plan.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-navy-900">{plan.name}</span>
                    <StatusBadge label={plan.currency} tone="gold" />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">{plan.description}</p>
                  <div className="mt-2.5 flex items-center justify-between">
                    <span className="font-bold text-navy-900">
                      {formatCurrency(plan.amount, plan.currency)}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      ≈ {formatCurrency(plan.inr_equivalent, 'INR')} · {plan.classes_included} cls
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-navy-900 flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-gold-600" />
            Payment Ledger
          </h3>
          <span className="text-xs text-slate-500">{visiblePayments.length} transactions</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Receipt Ref</th>
                {isAdmin && <th className="px-4 py-3.5">Student</th>}
                <th className="px-4 py-3.5">Amount</th>
                <th className="px-4 py-3.5">INR Eq.</th>
                <th className="px-4 py-3.5">Mode</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-5 py-3.5">Paid At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visiblePayments.map((p) => {
                const stu = students.find((s) => s.id === p.student_id);
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-navy-900">
                      {p.receipt_ref}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3.5 font-medium text-navy-900">
                        {stu?.full_name ?? '—'}
                      </td>
                    )}
                    <td className="px-4 py-3.5 font-semibold text-navy-900">
                      {formatCurrency(p.amount, p.currency)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {formatCurrency(p.inr_equivalent, 'INR')}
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
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {formatDate(p.paid_at)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Record Fee Payment"
        subtitle={`Auto-converts to INR (1 ${form.currency} = ₹${CURRENCY_TO_INR[form.currency]}). Credits classes when Paid.`}
      >
        <form onSubmit={handleRecord} className="space-y-4">
          <div>
            <label className="label-text">Student</label>
            <select
              value={form.student_id}
              onChange={(e) => setForm({ ...form, student_id: e.target.value })}
              className="input-field"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.country} · {s.currency})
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
                  amount: String(plan?.amount ?? form.amount),
                  currency: plan?.currency ?? form.currency,
                  classes_credited: String(plan?.classes_included ?? 8),
                });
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
                onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })}
                className="input-field"
              >
                {(['INR', 'USD', 'GBP', 'SGD', 'AED'] as CurrencyCode[]).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Classes Credited</label>
              <input
                type="number"
                min="0"
                value={form.classes_credited}
                onChange={(e) => setForm({ ...form, classes_credited: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">Payment Mode</label>
              <select
                value={form.payment_mode}
                onChange={(e) => setForm({ ...form, payment_mode: e.target.value as PaymentMode })}
                className="input-field"
              >
                {Object.entries(PAYMENT_MODE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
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
              placeholder="e.g. UPI transaction ref or invoice note"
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
