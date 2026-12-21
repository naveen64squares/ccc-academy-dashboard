import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MessageCircle,
  Receipt,
  Send,
  Wallet,
} from 'lucide-react';
import { EmptyState } from './EmptyState';
import { Modal } from './Modal';
import { StatCard } from './StatCard';
import { StatusBadge } from './StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { formatCurrency, formatDate, PAYMENT_MODE_LABELS } from '../lib/format';
import type { InvoiceRecord, PaymentMode } from '../types/database';

type InvoiceTabFilter = 'all' | 'open' | 'paid' | 'overdue';

const PAYMENT_MODE_OPTIONS: PaymentMode[] = [
  'upi',
  'bank_transfer',
  'card',
  'razorpay',
  'stripe',
  'cash',
];

function isInvoiceOverdue(inv: InvoiceRecord, todayStr: string): boolean {
  if (inv.status === 'paid') return false;
  if (inv.status === 'overdue') return true;
  return Boolean(inv.due_date && inv.due_date < todayStr);
}

export function InvoicesTrackerPanel() {
  const { invoices, invoicesError, refreshInvoices, markInvoicePaid, markInvoiceSent } =
    useAcademyData();

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [tab, setTab] = useState<InvoiceTabFilter>('all');
  const [toast, setToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  // Mark as Paid modal state
  const [payingInvoice, setPayingInvoice] = useState<InvoiceRecord | null>(null);
  const [paidDate, setPaidDate] = useState(todayStr);
  const [paidMode, setPaidMode] = useState<PaymentMode>('upi');
  const [paidRef, setPaidRef] = useState('');
  const [savingPaid, setSavingPaid] = useState(false);

  const summary = useMemo(() => {
    let pendingDueInr = 0;
    let paidCollectedInr = 0;
    let sentCount = 0;
    let openCount = 0;
    let paidCount = 0;
    let overdueCount = 0;

    for (const inv of invoices) {
      if (inv.sent_via_whatsapp) sentCount++;
      if (inv.status === 'paid') {
        paidCount++;
        paidCollectedInr += Number(inv.inr_equivalent || inv.total_amount) || 0;
      } else {
        openCount++;
        pendingDueInr += Number(inv.inr_equivalent || inv.total_amount) || 0;
        if (isInvoiceOverdue(inv, todayStr)) overdueCount++;
      }
    }

    return {
      pendingDueInr,
      paidCollectedInr,
      sentCount,
      openCount,
      paidCount,
      overdueCount,
    };
  }, [invoices, todayStr]);

  const visibleInvoices = useMemo(() => {
    return invoices
      .filter((inv) => {
        if (tab === 'all') return true;
        if (tab === 'paid') return inv.status === 'paid';
        if (tab === 'overdue') return isInvoiceOverdue(inv, todayStr);
        return inv.status !== 'paid'; // open: sent / pending / overdue
      })
      .sort((a, b) => (b.issued_date ?? b.created_at).localeCompare(a.issued_date ?? a.created_at));
  }, [invoices, tab, todayStr]);

  const openMarkPaidModal = (inv: InvoiceRecord) => {
    setPayingInvoice(inv);
    setPaidDate(todayStr);
    setPaidMode('upi');
    setPaidRef('');
    setErrorToast(null);
  };

  const handleConfirmPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingInvoice) return;
    setSavingPaid(true);
    const { error } = await markInvoicePaid(payingInvoice.id, {
      paid_at: paidDate,
      payment_mode: paidMode,
      transaction_ref: paidRef.trim() || null,
    });
    setSavingPaid(false);

    if (error) {
      setErrorToast(`Could not mark invoice as paid: ${error}`);
      setTimeout(() => setErrorToast(null), 5000);
      return;
    }

    const invNo = payingInvoice.invoice_number;
    setPayingInvoice(null);
    setToast(`Invoice ${invNo} marked as Paid.`);
    setTimeout(() => setToast(null), 4000);
  };

  const handleToggleSent = async (inv: InvoiceRecord) => {
    if (inv.sent_via_whatsapp) return;
    const { error } = await markInvoiceSent(inv.id);
    if (error) {
      setErrorToast(`Could not update sent status: ${error}`);
      setTimeout(() => setErrorToast(null), 4000);
      return;
    }
    setToast(`Marked ${inv.invoice_number} as Sent.`);
    setTimeout(() => setToast(null), 3000);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-navy-900">Created Invoices Tracker</h3>
          <p className="text-xs text-slate-500">
            Invoices generated from the Students tab — track WhatsApp delivery, due dates, and
            settlements.
          </p>
        </div>
      </div>

      {invoicesError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Could not load <code>public.invoices</code>: {invoicesError}
            </span>
          </span>
          <button
            type="button"
            onClick={() => void refreshInvoices()}
            className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-amber-100"
          >
            Retry
          </button>
        </div>
      )}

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

      {/* 3 Requested Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Pending / Due"
          value={formatCurrency(summary.pendingDueInr, 'INR')}
          subtext={`${summary.openCount} unpaid invoice${summary.openCount === 1 ? '' : 's'} (${summary.overdueCount} overdue)`}
          icon={Clock}
          accent={summary.overdueCount > 0 ? 'amber' : 'navy'}
        />
        <StatCard
          label="Total Collected (Paid)"
          value={formatCurrency(summary.paidCollectedInr, 'INR')}
          subtext={`${summary.paidCount} settled invoice${summary.paidCount === 1 ? '' : 's'}`}
          icon={Wallet}
          accent="green"
        />
        <StatCard
          label="Invoices Sent"
          value={summary.sentCount}
          subtext={`of ${invoices.length} total created`}
          icon={Send}
          accent="gold"
        />
      </div>

      {/* Quick Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: 'all', label: `All (${invoices.length})` },
            { key: 'open', label: `Sent / Pending (${summary.openCount})` },
            { key: 'paid', label: `Paid (${summary.paidCount})` },
            { key: 'overdue', label: `Overdue (${summary.overdueCount})` },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ring-inset transition-colors ${
              tab === item.key
                ? 'bg-navy-900 text-gold-300 ring-navy-900'
                : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Invoices Table */}
      <div className="card overflow-hidden">
        {visibleInvoices.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Receipt}
              title={invoices.length === 0 ? 'No invoices created yet' : 'No invoices in this tab'}
              description={
                invoices.length === 0
                  ? 'Click "Create Invoice" on any student row in the Students tab to add an invoice here.'
                  : 'Try switching filter tabs to view other invoices.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Student Name</th>
                  <th className="px-4 py-3.5">Invoice #</th>
                  <th className="px-4 py-3.5 text-right">Total Amount Due</th>
                  <th className="px-4 py-3.5">Issued Date</th>
                  <th className="px-4 py-3.5">Due Date</th>
                  <th className="px-4 py-3.5 text-center">Sent Status</th>
                  <th className="px-4 py-3.5">Payment Status</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleInvoices.map((inv) => {
                  const overdue = isInvoiceOverdue(inv, todayStr);
                  const isPaid = inv.status === 'paid';
                  return (
                    <tr
                      key={inv.id}
                      className={`hover:bg-slate-50/70 ${overdue ? 'bg-rose-50/35' : ''}`}
                    >
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-navy-900">{inv.student_name}</div>
                        {inv.student_code && (
                          <div className="text-[11px] text-slate-500">{inv.student_code}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs font-semibold text-navy-900 whitespace-nowrap">
                        {inv.invoice_number}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="font-bold text-navy-900">
                          {formatCurrency(inv.total_amount, inv.currency)}
                        </div>
                        {inv.discount_percent > 0 && (
                          <div className="text-[10px] text-emerald-700 font-medium">
                            {inv.discount_percent}% off · Sub{' '}
                            {formatCurrency(inv.subtotal, inv.currency)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                        {formatDate(inv.issued_date)}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium whitespace-nowrap">
                        <span className={overdue ? 'text-rose-700 font-semibold' : 'text-slate-600'}>
                          {formatDate(inv.due_date)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        {inv.sent_via_whatsapp ? (
                          <StatusBadge label="Sent" tone="green" dot />
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleToggleSent(inv)}
                            title="Click to mark as sent via WhatsApp"
                            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:ring-emerald-200"
                          >
                            <MessageCircle className="h-3 w-3" />
                            Not Sent
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge
                          label={isPaid ? 'Paid' : overdue ? 'Overdue' : 'Due'}
                          tone={isPaid ? 'green' : overdue ? 'red' : 'amber'}
                          dot
                        />
                        {isPaid && inv.paid_at && (
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            {formatDate(inv.paid_at)}
                            {inv.payment_mode ? ` · ${PAYMENT_MODE_LABELS[inv.payment_mode]}` : ''}
                            {inv.transaction_ref ? ` · ${inv.transaction_ref}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {isPaid ? (
                          <span className="text-[11px] font-semibold text-emerald-700">
                            Settled
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openMarkPaidModal(inv)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark as Paid
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mark Invoice as Paid Modal */}
      <Modal
        open={Boolean(payingInvoice)}
        onClose={() => {
          if (!savingPaid) setPayingInvoice(null);
        }}
        title={payingInvoice ? `Mark Paid — ${payingInvoice.invoice_number}` : 'Mark as Paid'}
        subtitle={
          payingInvoice
            ? `${payingInvoice.student_name} · ${formatCurrency(payingInvoice.total_amount, payingInvoice.currency)}`
            : undefined
        }
      >
        {payingInvoice && (
          <form onSubmit={(e) => void handleConfirmPaid(e)} className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="inv-paid-date" className="label-text">
                  Payment Date *
                </label>
                <input
                  id="inv-paid-date"
                  type="date"
                  required
                  value={paidDate}
                  onChange={(e) => setPaidDate(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label htmlFor="inv-paid-mode" className="label-text">
                  Payment Mode *
                </label>
                <select
                  id="inv-paid-mode"
                  value={paidMode}
                  onChange={(e) => setPaidMode(e.target.value as PaymentMode)}
                  className="input-field"
                >
                  {PAYMENT_MODE_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="inv-paid-ref" className="label-text">
                Transaction Reference / UTR (Optional)
              </label>
              <input
                id="inv-paid-ref"
                type="text"
                value={paidRef}
                onChange={(e) => setPaidRef(e.target.value)}
                placeholder="e.g., UTR / GPay Ref / Bank Reference"
                className="input-field"
              />
            </div>

            <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={savingPaid}
                onClick={() => setPayingInvoice(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={savingPaid} className="btn-gold">
                {savingPaid ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving…
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Confirm Paid
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
