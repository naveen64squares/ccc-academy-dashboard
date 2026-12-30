import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MessageCircle,
  Pencil,
  Receipt,
  Send,
  Wallet,
} from 'lucide-react';
import { EmptyState } from './EmptyState';
import { Modal } from './Modal';
import { StatCard } from './StatCard';
import { StatusBadge } from './StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import {
  CURRENCY_TO_INR,
  formatCurrency,
  formatDate,
  PAYMENT_MODE_LABELS,
  SUPPORTED_CURRENCIES,
} from '../lib/format';
import type { CurrencyCode, InvoiceRecord, PaymentMode } from '../types/database';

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
  const {
    invoices,
    invoicesError,
    refreshInvoices,
    markInvoicePaid,
    markInvoiceSent,
    updateInvoice,
  } = useAcademyData();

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

  // Edit Invoice modal state
  const [editingInvoice, setEditingInvoice] = useState<InvoiceRecord | null>(null);
  const [editCurrency, setEditCurrency] = useState<CurrencyCode>('INR');
  const [editSubtotal, setEditSubtotal] = useState('');
  const [editDiscountMode, setEditDiscountMode] = useState<'percent' | 'amount'>('percent');
  const [editDiscountValue, setEditDiscountValue] = useState('0');
  const [editTotalOverride, setEditTotalOverride] = useState<string | null>(null);
  const [editIssuedDate, setEditIssuedDate] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const openEditInvoiceModal = (inv: InvoiceRecord) => {
    setEditingInvoice(inv);
    setEditCurrency(inv.currency);
    const sub = Number(inv.subtotal ?? inv.total_amount) || 0;
    const discPct = Number(inv.discount_percent ?? 0) || 0;
    const storedTotal = Number(inv.total_amount ?? 0) || 0;
    const expectedTotal = Math.round(Math.max(0, sub - (sub * discPct) / 100) * 100) / 100;
    setEditSubtotal(String(sub));
    setEditDiscountMode('percent');
    setEditDiscountValue(String(discPct));
    setEditTotalOverride(Math.abs(storedTotal - expectedTotal) > 0.01 ? String(storedTotal) : null);
    setEditIssuedDate(inv.issued_date ?? todayStr);
    setEditDueDate(inv.due_date ?? todayStr);
    setEditNotes(inv.notes ?? '');
    setEditError(null);
  };

  const editCalc = useMemo(() => {
    const sub = Math.max(0, Number(editSubtotal) || 0);
    const rawDisc = Math.max(0, Number(editDiscountValue) || 0);

    let discountAmount = 0;
    let discountPercent = 0;
    if (editDiscountMode === 'percent') {
      discountPercent = Math.min(100, rawDisc);
      discountAmount = (sub * discountPercent) / 100;
    } else {
      discountAmount = Math.min(sub, rawDisc);
      discountPercent = sub > 0 ? (discountAmount / sub) * 100 : 0;
    }

    const autoTotal = Math.max(0, sub - discountAmount);
    const finalTotal =
      editTotalOverride !== null && editTotalOverride.trim() !== ''
        ? Math.max(0, Number(editTotalOverride) || 0)
        : autoTotal;

    const rate = CURRENCY_TO_INR[editCurrency] ?? 1;
    const inrEquivalent = editCurrency === 'INR' ? finalTotal : finalTotal * rate;

    return {
      sub: Math.round(sub * 100) / 100,
      discountPercent: Math.round(discountPercent * 100) / 100,
      discountAmount: Math.round(discountAmount * 100) / 100,
      autoTotal: Math.round(autoTotal * 100) / 100,
      finalTotal: Math.round(finalTotal * 100) / 100,
      inrEquivalent: Math.round(inrEquivalent * 100) / 100,
    };
  }, [editSubtotal, editDiscountMode, editDiscountValue, editTotalOverride, editCurrency]);

  const handleSaveEditInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInvoice || savingEdit) return;
    setSavingEdit(true);
    setEditError(null);

    const { error } = await updateInvoice(editingInvoice.id, {
      currency: editCurrency,
      subtotal: editCalc.sub,
      discount_percent: editCalc.discountPercent,
      discount_amount: editCalc.discountAmount,
      total_amount: editCalc.finalTotal,
      inr_equivalent: editCalc.inrEquivalent,
      issued_date: editIssuedDate,
      due_date: editDueDate,
      notes: editNotes.trim() || null,
    });
    setSavingEdit(false);

    if (error) {
      setEditError(`Could not update invoice: ${error}`);
      return;
    }

    const invNo = editingInvoice.invoice_number;
    setEditingInvoice(null);
    setToast(`Invoice ${invNo} updated.`);
    setTimeout(() => setToast(null), 4000);
  };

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
          <>
            {/* Mobile card list */}
            <div className="divide-y divide-slate-100 md:hidden">
              {visibleInvoices.map((inv) => {
                const overdue = isInvoiceOverdue(inv, todayStr);
                const isPaid = inv.status === 'paid';
                return (
                  <div
                    key={inv.id}
                    className={`p-4 space-y-3 ${overdue ? 'bg-rose-50/40' : 'bg-white'}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-navy-900">
                          {inv.student_name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                          <span className="font-mono font-semibold text-navy-800">
                            {inv.invoice_number}
                          </span>
                          {inv.student_code && <span>· {inv.student_code}</span>}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-bold text-navy-900">
                          {formatCurrency(inv.total_amount, inv.currency)}
                        </div>
                        {inv.discount_percent > 0 && (
                          <div className="text-[10px] font-medium text-emerald-700">
                            {inv.discount_percent}% off · Sub{' '}
                            {formatCurrency(inv.subtotal, inv.currency)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                      <span>Issued {formatDate(inv.issued_date)}</span>
                      <span>·</span>
                      <span className={overdue ? 'font-semibold text-rose-700' : ''}>
                        Due {formatDate(inv.due_date)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        label={isPaid ? 'Paid' : overdue ? 'Overdue' : 'Due'}
                        tone={isPaid ? 'green' : overdue ? 'red' : 'amber'}
                        dot
                      />
                      {inv.sent_via_whatsapp ? (
                        <StatusBadge label="Sent" tone="green" dot />
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleToggleSent(inv)}
                          className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-emerald-50 hover:text-emerald-700"
                        >
                          <MessageCircle className="h-3 w-3" />
                          Not Sent
                        </button>
                      )}
                      {isPaid && inv.paid_at && (
                        <span className="text-[10px] text-slate-500">
                          {formatDate(inv.paid_at)}
                          {inv.payment_mode ? ` · ${PAYMENT_MODE_LABELS[inv.payment_mode]}` : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditInvoiceModal(inv)}
                        className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-800 hover:bg-slate-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      {isPaid ? (
                        <span className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                          Settled
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openMarkPaidModal(inv)}
                          className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Mark as Paid
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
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
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditInvoiceModal(inv)}
                              title={`Edit ${inv.invoice_number}`}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-navy-800 hover:bg-slate-100"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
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
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Edit Invoice Modal */}
      <Modal
        open={Boolean(editingInvoice)}
        onClose={() => {
          if (!savingEdit) {
            setEditingInvoice(null);
            setEditError(null);
          }
        }}
        title={editingInvoice ? `Edit Invoice — ${editingInvoice.invoice_number}` : 'Edit Invoice'}
        subtitle={
          editingInvoice
            ? `${editingInvoice.student_name}${editingInvoice.student_code ? ` (${editingInvoice.student_code})` : ''} · ${editingInvoice.status === 'paid' ? 'Paid' : 'Due'}`
            : undefined
        }
        size="lg"
      >
        {editingInvoice && (
          <form onSubmit={(e) => void handleSaveEditInvoice(e)} className="space-y-4 text-xs">
            {/* Live Recalculation Preview (matches table formatting) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Live Preview
                </p>
                <p className="mt-0.5 text-sm font-bold text-navy-900">
                  {editCalc.discountPercent > 0 ? (
                    <>
                      <span className="text-emerald-700">{editCalc.discountPercent}% off</span>
                      {' · Sub '}
                      {formatCurrency(editCalc.sub, editCurrency)}
                      {' → Total '}
                      {formatCurrency(editCalc.finalTotal, editCurrency)}
                    </>
                  ) : (
                    <>Total Due: {formatCurrency(editCalc.finalTotal, editCurrency)}</>
                  )}
                </p>
              </div>
              {editCurrency !== 'INR' && (
                <div className="text-right">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    INR Equivalent
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-700">
                    ≈ {formatCurrency(editCalc.inrEquivalent, 'INR')}
                  </p>
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-inv-currency" className="label-text">
                  Currency *
                </label>
                <select
                  id="edit-inv-currency"
                  value={editCurrency}
                  onChange={(e) => setEditCurrency(e.target.value as CurrencyCode)}
                  className="input-field"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="edit-inv-subtotal" className="label-text">
                  Subtotal / Base Amount ({editCurrency}) *
                </label>
                <input
                  id="edit-inv-subtotal"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={editSubtotal}
                  onChange={(e) => {
                    setEditSubtotal(e.target.value);
                    setEditTotalOverride(null);
                  }}
                  className="input-field"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="edit-inv-discount" className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Discount ({editDiscountMode === 'percent' ? '%' : editCurrency})
                  </label>
                  <div className="inline-flex rounded-md bg-slate-100 p-0.5 text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        setEditDiscountMode('percent');
                        setEditDiscountValue(String(editCalc.discountPercent));
                        setEditTotalOverride(null);
                      }}
                      className={`rounded px-2 py-0.5 transition-colors ${
                        editDiscountMode === 'percent'
                          ? 'bg-white text-navy-900 shadow-sm'
                          : 'text-slate-500 hover:text-navy-900'
                      }`}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditDiscountMode('amount');
                        setEditDiscountValue(String(editCalc.discountAmount));
                        setEditTotalOverride(null);
                      }}
                      className={`rounded px-2 py-0.5 transition-colors ${
                        editDiscountMode === 'amount'
                          ? 'bg-white text-navy-900 shadow-sm'
                          : 'text-slate-500 hover:text-navy-900'
                      }`}
                    >
                      {editCurrency}
                    </button>
                  </div>
                </div>
                <input
                  id="edit-inv-discount"
                  type="number"
                  min="0"
                  max={editDiscountMode === 'percent' ? 100 : undefined}
                  step="0.01"
                  value={editDiscountValue}
                  onChange={(e) => {
                    setEditDiscountValue(e.target.value);
                    setEditTotalOverride(null);
                  }}
                  className="input-field"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="edit-inv-total" className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Total Amount Due ({editCurrency})
                  </label>
                  {editTotalOverride !== null && (
                    <button
                      type="button"
                      onClick={() => setEditTotalOverride(null)}
                      className="text-[10px] font-semibold text-gold-700 hover:underline"
                    >
                      Reset to auto
                    </button>
                  )}
                </div>
                <input
                  id="edit-inv-total"
                  type="number"
                  min="0"
                  step="0.01"
                  value={editTotalOverride !== null ? editTotalOverride : String(editCalc.autoTotal)}
                  onChange={(e) => setEditTotalOverride(e.target.value)}
                  className="input-field font-semibold text-navy-900"
                />
              </div>

              <div>
                <label htmlFor="edit-inv-issued" className="label-text">
                  Issued Date *
                </label>
                <input
                  id="edit-inv-issued"
                  type="date"
                  required
                  value={editIssuedDate}
                  onChange={(e) => setEditIssuedDate(e.target.value)}
                  className="input-field"
                />
              </div>

              <div>
                <label htmlFor="edit-inv-due" className="label-text">
                  Due Date *
                </label>
                <input
                  id="edit-inv-due"
                  type="date"
                  required
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label htmlFor="edit-inv-notes" className="label-text">
                Notes / Description (Optional)
              </label>
              <textarea
                id="edit-inv-notes"
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Optional invoice notes or payment description…"
                className="input-field"
              />
            </div>

            {editError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{editError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => {
                  setEditingInvoice(null);
                  setEditError(null);
                }}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={savingEdit} className="btn-gold">
                {savingEdit ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving…
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Save Changes
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>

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
