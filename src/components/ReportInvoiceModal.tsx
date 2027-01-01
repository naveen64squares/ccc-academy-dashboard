import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  MessageCircle,
  Receipt,
} from 'lucide-react';
import { Modal } from './Modal';
import { StatusBadge } from './StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import {
  CLASS_TYPE_LABELS,
  CLASS_TYPE_PRICING,
  CURRENCY_TO_INR,
  formatClassCount,
  formatDate,
  formatTime12Hour,
  SUPPORTED_CURRENCIES,
} from '../lib/format';
import {
  buildCompletionWhatsAppUrl,
  downloadClassCompletionReportPdf,
  downloadInvoicePdf,
} from '../lib/pdfReports';
import { supabase } from '../lib/supabase';
import type { AttendanceLog, Coach, CurrencyCode, Student } from '../types/database';

interface ReportInvoiceModalProps {
  student: Student | null;
  coach?: Coach;
  onClose: () => void;
  onInvoiceCreated?: (message: string) => void;
}

function addDays(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

function generateInvoiceNumber(student: Student): string {
  const ym = new Date().toISOString().slice(0, 7).replace('-', '');
  const suffix = (student.student_code ?? student.id)
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-4)
    .toUpperCase()
    .padStart(4, '0');
  return `INV-${ym}-${suffix}`;
}

const DEFAULT_PAYMENT_DETAILS = [
  'The payment can be made to the below mentioned account',
  '',
  'ICICI BANK DETAILS:',
  'Account Name: RENUKA DEVI S',
  'Account Number: 3809 0150 1005',
  'Bank Name: ICICI Bank',
  'IFSC Code: ICIC0003809',
  'Branch Name: Kinathukadavu, Coimbatore, Tamil Nadu.',
  'GPay: 9360595526',
].join('\n');

const DEFAULT_INVOICE_NOTES = [
  'Terms & Conditions:',
  '• Offers and discounts if any are exclusively for the recipient of this invoice and cannot be given to anyone else.',
  '• Payment is due within 7 days of the invoice date.',
  '• All offers and discounts expire on the due date. After that, the regular price will be charged.',
  '• We reserve the right to revoke the discounts or offers provided to anyone at any time.',
].join('\n');

export function ReportInvoiceModal({
  student,
  coach,
  onClose,
  onInvoiceCreated,
}: ReportInvoiceModalProps) {
  const { user } = useAuth();
  const { attendance, feePlans, invoices, isLiveMode, createInvoice, markInvoiceSent } =
    useAcademyData();
  const isAdmin = user?.role === 'master_admin';

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const [batchStartDate, setBatchStartDate] = useState('');
  const [packageSize, setPackageSize] = useState(8);
  const [limitToPackage, setLimitToPackage] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [fetchedLogs, setFetchedLogs] = useState<AttendanceLog[]>([]);

  // Invoice fields
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [issueDate, setIssueDate] = useState(todayStr);
  const [dueDate, setDueDate] = useState(addDays(todayStr, 7));
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [amount, setAmount] = useState('0');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [paymentDetails, setPaymentDetails] = useState(DEFAULT_PAYMENT_DETAILS);
  const [invoiceNotes, setInvoiceNotes] = useState(DEFAULT_INVOICE_NOTES);
  const [whatsappNumber, setWhatsappNumber] = useState('');

  const [generatingReport, setGeneratingReport] = useState(false);
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Initialize form whenever a different student is opened
  useEffect(() => {
    if (!student) return;
    const pkg =
      student.package_size && Number.isFinite(student.package_size) && student.package_size > 0
        ? Math.round(student.package_size)
        : 8;

    setBatchStartDate(student.batch_start_date ?? '');
    setPackageSize(pkg);
    setLimitToPackage(false);
    setInvoiceNumber(generateInvoiceNumber(student));
    setIssueDate(todayStr);
    setDueDate(addDays(todayStr, 7));
    setCurrency(student.currency || 'INR');

    const safePlans = Array.isArray(feePlans) ? feePlans : [];
    const matchedPlan =
      safePlans.find((f) => f.id === student.fee_plan_id) ??
      safePlans.find((f) => f.class_type === student.class_type && f.currency === student.currency) ??
      safePlans.find((f) => f.class_type === student.class_type);

    const defaultAmount = matchedPlan
      ? matchedPlan.amount
      : student.currency === 'USD' && student.class_type === 'one_on_one'
        ? 75
        : CLASS_TYPE_PRICING[student.class_type]?.defaultInr ?? 3500;

    setAmount(String(defaultAmount));
    setDiscountPercent('0');
    setPaymentDetails(DEFAULT_PAYMENT_DETAILS);
    setInvoiceNotes(DEFAULT_INVOICE_NOTES);
    setWhatsappNumber(student.parent_phone || student.phone || '');
    setStatusMessage(null);
    setLogsError(null);
  }, [student, feePlans, todayStr]);

  // Query attendance_logs from batch_start_date onward
  useEffect(() => {
    if (!student) return;
    let active = true;

    const loadLogs = async () => {
      setLoadingLogs(true);
      setLogsError(null);

      if (isLiveMode && supabase) {
        let query = supabase
          .from('attendance_logs')
          .select('*')
          .eq('student_id', student.id)
          .eq('status', 'present')
          .order('session_date', { ascending: true });

        if (batchStartDate.trim()) {
          query = query.gte('session_date', batchStartDate.trim());
        }

        const { data, error } = await query;
        if (!active) return;
        setLoadingLogs(false);

        if (error) {
          console.error('[Supabase] Failed to fetch completion logs:', error);
          setLogsError(error.message);
          setFetchedLogs([]);
          return;
        }
        setFetchedLogs((data as AttendanceLog[]) ?? []);
        return;
      }

      // Demo mode fallback
      const localLogs = attendance
        .filter((l) => {
          if (l.student_id !== student.id || l.status !== 'present') return false;
          if (batchStartDate.trim() && l.session_date < batchStartDate.trim()) return false;
          return true;
        })
        .sort((a, b) => a.session_date.localeCompare(b.session_date));

      if (!active) return;
      setFetchedLogs(localLogs);
      setLoadingLogs(false);
    };

    void loadLogs();
    return () => {
      active = false;
    };
  }, [student, batchStartDate, isLiveMode, attendance]);

  const effectiveLogs = useMemo(() => {
    if (!limitToPackage) return fetchedLogs;
    const size = Math.max(1, Number(packageSize) || 8);
    return fetchedLogs.slice(0, size);
  }, [fetchedLogs, limitToPackage, packageSize]);

  // IMPORTANT: Keep all hooks BEFORE any early return to satisfy Rules of Hooks!
  const existingInvoice = useMemo(() => {
    const invNo = (invoiceNumber ?? '').trim().toLowerCase();
    if (!invNo || !Array.isArray(invoices)) return null;
    return invoices.find((i) => (i?.invoice_number ?? '').toLowerCase() === invNo) ?? null;
  }, [invoices, invoiceNumber]);

  if (!student) return null;

  const coachDisplay = coach
    ? `${coach.title ? coach.title + ' ' : ''}${coach.name}`
    : 'Unassigned';

  const parsedAmount = Math.max(0, Number(amount) || 0);
  const rawDiscount = Number(discountPercent);
  const safeDiscountPercent = Number.isFinite(rawDiscount)
    ? Math.min(100, Math.max(0, rawDiscount))
    : 0;
  const discountAmount = Number(((parsedAmount * safeDiscountPercent) / 100).toFixed(2));
  const finalTotalDue = Math.max(0, Number((parsedAmount - discountAmount).toFixed(2)));

  const fmtAmt = (val: number) =>
    `${currency} ${val.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const cleanWaDigits = whatsappNumber.replace(/[^\d]/g, '');
  const waUrl = cleanWaDigits
    ? buildCompletionWhatsAppUrl({
        phone: whatsappNumber,
        studentName: student.full_name,
        parentName: student.parent_name,
        coachName: coachDisplay,
        packageSize: Math.max(1, Number(packageSize) || 8),
        completedLogs: effectiveLogs,
        invoiceNumber: invoiceNumber.trim() || generateInvoiceNumber(student),
        amount: finalTotalDue,
        subtotal: parsedAmount,
        discountPercent: safeDiscountPercent,
        discountAmount,
        currency,
        dueDate,
      })
    : null;

  const handleCreateInvoice = async () => {
    if (!student || creatingInvoice || existingInvoice) return;
    setCreatingInvoice(true);
    setStatusMessage(null);
    setLogsError(null);

    const invNo = invoiceNumber.trim() || generateInvoiceNumber(student);
    const inrEquivalent =
      currency === 'INR'
        ? finalTotalDue
        : Number((finalTotalDue * (CURRENCY_TO_INR[currency] ?? 1)).toFixed(2));

    const { error, alreadyExists } = await createInvoice({
      student_id: student.id,
      student_name: student.full_name,
      student_code: student.student_code || null,
      invoice_number: invNo,
      subtotal: parsedAmount,
      discount_percent: safeDiscountPercent,
      discount_amount: discountAmount,
      total_amount: finalTotalDue,
      currency,
      inr_equivalent: inrEquivalent,
      issued_date: issueDate,
      due_date: dueDate,
      sent_via_whatsapp: false,
      status: 'pending',
      notes: invoiceNotes.trim() || null,
    });
    setCreatingInvoice(false);

    if (error) {
      setLogsError(`Could not save invoice to Payments & Fees: ${error}`);
      return;
    }

    const msg = alreadyExists
      ? `Invoice ${invNo} is already saved in Payments & Fees.`
      : 'Invoice created and added to Payments & Fees';
    setStatusMessage(msg);
    onInvoiceCreated?.(msg);
  };

  const handleWhatsAppClick = () => {
    if (existingInvoice && !existingInvoice.sent_via_whatsapp) {
      void markInvoiceSent(existingInvoice.id);
      setStatusMessage(
        `Invoice ${existingInvoice.invoice_number} marked as Sent via WhatsApp.`,
      );
    }
  };

  const handleDownloadReport = async () => {
    setGeneratingReport(true);
    setStatusMessage(null);
    try {
      const fileName = await downloadClassCompletionReportPdf({
        student,
        coach,
        completedLogs: effectiveLogs,
        packageSize: Math.max(1, Number(packageSize) || 8),
        batchStartDate: batchStartDate || null,
      });
      setStatusMessage(`Downloaded ${fileName}`);
    } catch (err) {
      setLogsError(err instanceof Error ? err.message : 'Failed to generate completion report PDF.');
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleDownloadInvoice = async () => {
    setGeneratingInvoice(true);
    setStatusMessage(null);
    try {
      const fileName = await downloadInvoicePdf({
        student,
        coach,
        completedLogs: effectiveLogs,
        packageSize: Math.max(1, Number(packageSize) || 8),
        batchStartDate: batchStartDate || null,
        invoiceNumber: invoiceNumber.trim() || generateInvoiceNumber(student),
        issueDate,
        dueDate,
        amount: parsedAmount,
        discountPercent: safeDiscountPercent,
        currency,
        paymentDetails,
        notes: invoiceNotes,
      });
      setStatusMessage(`Downloaded ${fileName}`);
    } catch (err) {
      setLogsError(err instanceof Error ? err.message : 'Failed to generate invoice PDF.');
    } finally {
      setGeneratingInvoice(false);
    }
  };

  return (
    <Modal
      open={Boolean(student)}
      onClose={onClose}
      title={`Report & Invoice — ${student.full_name}`}
      subtitle={`${CLASS_TYPE_LABELS[student.class_type]} · ${student.fee_plan} · Coach: ${coachDisplay}`}
      size="lg"
    >
      <div className="space-y-5 text-xs">
        {/* Summary Banner */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
            student.balance_classes <= 0
              ? 'border-rose-200 bg-rose-50'
              : student.balance_classes <= 2
                ? 'border-amber-200 bg-amber-50'
                : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusBadge
              label={`Balance: ${formatClassCount(student.balance_classes)} cls`}
              tone={student.balance_classes <= 0 ? 'red' : student.balance_classes <= 2 ? 'amber' : 'slate'}
              dot={student.balance_classes <= 2}
            />
            <span className="font-medium text-slate-700">
              Package: <strong>{packageSize} classes</strong>
            </span>
            <span className="text-slate-500">
              · {effectiveLogs.length} completed date{effectiveLogs.length === 1 ? '' : 's'} shown
            </span>
          </div>
          {student.balance_classes === 0 && (
            <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Renewal Due
            </span>
          )}
        </div>

        {/* Report Window Controls */}
        <div className="grid gap-3 sm:grid-cols-3 rounded-xl border border-slate-200 bg-white p-3.5">
          <div>
            <label htmlFor="ri-batch-start" className="label-text">
              Batch Start Date
            </label>
            <input
              id="ri-batch-start"
              type="date"
              value={batchStartDate}
              onChange={(e) => setBatchStartDate(e.target.value)}
              className="input-field py-1.5 text-xs"
            />
          </div>
          <div>
            <label htmlFor="ri-package-size" className="label-text">
              Package Size (Classes)
            </label>
            <input
              id="ri-package-size"
              type="number"
              min="1"
              max="100"
              value={packageSize}
              onChange={(e) => setPackageSize(Math.max(1, Number(e.target.value) || 8))}
              className="input-field py-1.5 text-xs"
            />
          </div>
          <div className="flex items-end pb-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={limitToPackage}
                onChange={(e) => setLimitToPackage(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-gold-500"
              />
              Match package ({packageSize} max)
            </label>
          </div>
        </div>

        {/* Completed Class Dates List */}
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
            <span className="flex items-center gap-1.5 font-semibold text-navy-900">
              <CalendarDays className="h-3.5 w-3.5 text-gold-600" />
              Completed Class Dates ({effectiveLogs.length})
            </span>
            {fetchedLogs.length > packageSize && limitToPackage ? (
              <span className="text-[11px] text-amber-700 font-medium">
                {fetchedLogs.length} total found · showing first {packageSize}
              </span>
            ) : effectiveLogs.length > 0 ? (
              <span className="text-[11px] text-slate-600 font-medium">
                {effectiveLogs.length} completed date{effectiveLogs.length === 1 ? '' : 's'} shown
              </span>
            ) : null}
          </div>

          {loadingLogs ? (
            <div className="flex items-center justify-center gap-2 py-6 text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading attendance logs…
            </div>
          ) : effectiveLogs.length === 0 ? (
            <div className="px-4 py-5 text-center text-slate-500">
              No completed (Present) attendance logs found
              {batchStartDate ? ` on or after ${formatDate(batchStartDate)}` : ''}.
            </div>
          ) : (
            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
              {effectiveLogs.map((log, idx) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-3 px-4 py-2 text-xs hover:bg-slate-50/70"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-5 text-[11px] font-semibold text-slate-400">{idx + 1}.</span>
                    <span className="font-semibold text-navy-900 whitespace-nowrap">
                      {formatDate(log.session_date)}
                    </span>
                    <span className="text-slate-500 whitespace-nowrap">
                      {formatTime12Hour(log.session_time)}
                    </span>
                  </div>
                  <span className="truncate text-[11px] text-slate-500">
                    {log.notes?.trim() || 'Completed'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Invoice Details */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
          <p className="flex items-center gap-1.5 font-semibold text-navy-900">
            <Receipt className="h-3.5 w-3.5 text-gold-600" />
            Invoice Details
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="ri-inv-no" className="label-text">
                Invoice Number
              </label>
              <input
                id="ri-inv-no"
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="input-field py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ri-issue-date" className="label-text">
                Issue Date
              </label>
              <input
                id="ri-issue-date"
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="input-field py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ri-due-date" className="label-text">
                Due Date
              </label>
              <input
                id="ri-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="input-field py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ri-amount" className="label-text">
                Fee Amount
              </label>
              <input
                id="ri-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="input-field py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ri-discount" className="label-text">
                Discount (%)
              </label>
              <input
                id="ri-discount"
                type="number"
                min="0"
                max="100"
                step="any"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                placeholder="0"
                className="input-field py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ri-currency" className="label-text">
                Currency
              </label>
              <select
                id="ri-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="input-field py-1.5 text-xs"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="ri-whatsapp" className="label-text">
                Parent Phone / WhatsApp
              </label>
              <input
                id="ri-whatsapp"
                type="text"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="+91 98422 00000"
                className="input-field py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
            <span className="text-slate-600">
              Subtotal: <strong className="text-navy-900">{fmtAmt(parsedAmount)}</strong>
            </span>
            <span className={safeDiscountPercent > 0 ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
              Discount ({safeDiscountPercent}%):{' '}
              <strong>-{fmtAmt(discountAmount)}</strong>
            </span>
            <span className="text-navy-900 font-bold">
              Final Total Due: <span className="text-gold-700">{fmtAmt(finalTotalDue)}</span>
            </span>
          </div>

          <div>
            <label htmlFor="ri-payment-details" className="label-text">
              Payment Details (Printed on Invoice)
            </label>
            <textarea
              id="ri-payment-details"
              rows={8}
              value={paymentDetails}
              onChange={(e) => setPaymentDetails(e.target.value)}
              className="input-field py-2 text-xs leading-relaxed"
            />
          </div>

          <div>
            <label htmlFor="ri-notes" className="label-text">
              Invoice Notes (Optional)
            </label>
            <textarea
              id="ri-notes"
              rows={5}
              value={invoiceNotes}
              onChange={(e) => setInvoiceNotes(e.target.value)}
              placeholder="Terms & Conditions or additional invoice notes"
              className="input-field py-2 text-xs leading-relaxed"
            />
          </div>
        </div>

        {logsError && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{logsError}</span>
          </div>
        )}

        {statusMessage && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                disabled={creatingInvoice || Boolean(existingInvoice)}
                onClick={() => void handleCreateInvoice()}
                className={
                  existingInvoice
                    ? 'inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 cursor-default'
                    : 'btn-primary text-xs'
                }
              >
                {creatingInvoice ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : existingInvoice ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Receipt className="h-4 w-4 text-gold-300" />
                )}
                {existingInvoice
                  ? `Invoice Saved (${existingInvoice.status})`
                  : 'Create Invoice'}
              </button>
            )}
            <button
              type="button"
              disabled={generatingReport || loadingLogs}
              onClick={() => void handleDownloadReport()}
              className="btn-secondary text-xs"
            >
              {generatingReport ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4 text-navy-900" />
              )}
              Download Class Report PDF
            </button>
            <button
              type="button"
              disabled={generatingInvoice}
              onClick={() => void handleDownloadInvoice()}
              className="btn-gold text-xs"
            >
              {generatingInvoice ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Download Invoice PDF
            </button>
          </div>

          {waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noreferrer"
              onClick={handleWhatsAppClick}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              Send via WhatsApp
            </a>
          ) : (
            <span className="text-[11px] text-amber-700 font-medium">
              Enter Parent Phone / WhatsApp above to enable WhatsApp send
            </span>
          )}
        </div>
      </div>
    </Modal>
  );
}
