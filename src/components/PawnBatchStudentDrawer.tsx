import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Bell,
  Calendar,
  Check,
  History,
  Loader2,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  RotateCcw,
  User,
  X,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import {
  buildPawnReminderWhatsAppUrl,
  buildPawnWhatsAppUrl,
  classifyPawnPaymentStatus,
  getNextMonthLabel,
  PAWN_PAYMENT_STATUS_META,
} from '../lib/pawnBatchCsvParser';
import type { PawnBatchPayment, PawnBatchStudent } from '../types/database';

interface PawnBatchStudentDrawerProps {
  student: PawnBatchStudent | null;
  paymentsByMonth: Map<string, PawnBatchPayment> | undefined;
  allMonthsSorted: string[];
  savingCellKey: string | null;
  savedCellKey: string | null;
  togglingStatus: boolean;
  onClose: () => void;
  onEditStudent: (student: PawnBatchStudent) => void;
  onToggleStatus: (student: PawnBatchStudent) => void;
  onSavePayment: (studentId: string, monthLabel: string, rawText: string) => Promise<void>;
  onEnsureMonth: (monthLabel: string) => void;
}

export function PawnBatchStudentDrawer({
  student,
  paymentsByMonth,
  allMonthsSorted,
  savingCellKey,
  savedCellKey,
  togglingStatus,
  onClose,
  onEditStudent,
  onToggleStatus,
  onSavePayment,
  onEnsureMonth,
}: PawnBatchStudentDrawerProps) {
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [editingMonth, setEditingMonth] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [targetMonth, setTargetMonth] = useState<string>(allMonthsSorted[0] ?? 'December 2026');
  const [reminderFeedback, setReminderFeedback] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const latestMonth = allMonthsSorted[0] ?? 'December 2026';
  const nextMonthLabel = useMemo(() => getNextMonthLabel(latestMonth), [latestMonth]);

  useEffect(() => {
    setShowAllHistory(false);
    setEditingMonth(null);
    setDraft('');
    setReminderFeedback(null);
    setTargetMonth(latestMonth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student?.id]);

  useEffect(() => {
    if (editingMonth) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingMonth]);

  useEffect(() => {
    if (!student) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingMonth) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [student, editingMonth, onClose]);

  const displayedMonths = useMemo(() => {
    if (showAllHistory) return allMonthsSorted;
    return allMonthsSorted.slice(0, 12);
  }, [allMonthsSorted, showAllHistory]);

  if (!student) return null;

  const phoneEntries = [
    { label: 'Primary Phone', value: student.phone },
    { label: 'Alternate Phone 1', value: student.alt_phone_1 },
    { label: 'Alternate Phone 2', value: student.alt_phone_2 },
  ];

  const reminderPhone = student.phone || student.alt_phone_1 || student.alt_phone_2 || '';
  const targetMonthPaymentText = paymentsByMonth?.get(targetMonth)?.payment_text ?? '';
  const targetMonthStatus = classifyPawnPaymentStatus(targetMonthPaymentText);
  const targetMonthMeta = PAWN_PAYMENT_STATUS_META[targetMonthStatus];
  const targetCellKey = `${student.id}||${targetMonth}`;
  const isTargetSaving = savingCellKey === targetCellKey;

  const reminderMonthOptions = allMonthsSorted.includes(nextMonthLabel)
    ? allMonthsSorted
    : [nextMonthLabel, ...allMonthsSorted];

  const handleSendReminder = async (step: 1 | 2) => {
    const waReminderUrl = buildPawnReminderWhatsAppUrl(
      reminderPhone,
      student.student_name,
      student.parent_name,
      targetMonth,
      step,
    );
    if (!waReminderUrl) return;

    window.open(waReminderUrl, '_blank', 'noopener,noreferrer');

    if (!allMonthsSorted.includes(targetMonth)) {
      onEnsureMonth(targetMonth);
    }

    const nextText = step === 1 ? 'Reminder sent' : '2nd Reminder sent';
    await onSavePayment(student.id, targetMonth, nextText);
    setReminderFeedback(`Marked "${nextText}" for ${targetMonth}.`);
    setTimeout(() => setReminderFeedback(null), 4000);
  };

  const handleStartEdit = (monthLabel: string) => {
    setEditingMonth(monthLabel);
    setDraft(paymentsByMonth?.get(monthLabel)?.payment_text ?? '');
  };

  const handleCommit = async () => {
    if (!editingMonth) return;
    const targetMonth = editingMonth;
    const nextValue = draft;
    setEditingMonth(null);
    await onSavePayment(student.id, targetMonth, nextValue);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-navy-950/50 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over panel */}
      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-6 py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-lg font-bold text-navy-900">{student.student_name}</h3>
              <StatusBadge
                label={student.status === 'active' ? 'Active' : 'Inactive (Break)'}
                tone={student.status === 'active' ? 'green' : 'slate'}
                dot
              />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              {student.batch_label && (
                <StatusBadge label={student.batch_label} tone="blue" />
              )}
              {student.cutoff_date && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/70 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                  <Calendar className="h-3 w-3" />
                  Cutoff: {student.cutoff_date}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close student details"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-navy-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-6 py-3 bg-white">
          <button
            type="button"
            onClick={() => onEditStudent(student)}
            className="btn-secondary py-1.5 text-xs"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Student
          </button>
          <button
            type="button"
            disabled={togglingStatus}
            onClick={() => onToggleStatus(student)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
              student.status === 'active'
                ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            {student.status === 'active' ? (
              <>
                <Archive className="h-3.5 w-3.5" />
                Move to Inactive (Break)
              </>
            ) : (
              <>
                <RotateCcw className="h-3.5 w-3.5" />
                Reactivate Student
              </>
            )}
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Profile Info Card */}
          <section className="space-y-3">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <User className="h-3.5 w-3.5 text-gold-600" />
              Profile Details
            </h4>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-400">Student Name</p>
                <p className="mt-0.5 font-semibold text-navy-900">{student.student_name}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-400">Parent Name</p>
                <p className="mt-0.5 font-medium text-slate-800">{student.parent_name || '—'}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-400">Location</p>
                <p className="mt-0.5 inline-flex items-center gap-1 font-medium text-slate-800">
                  <MapPin className="h-3 w-3 text-slate-400" />
                  {student.location || '—'}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-400">Batch Label</p>
                <p className="mt-0.5 font-medium text-slate-800">{student.batch_label || '—'}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-400">Cutoff Date</p>
                <p className="mt-0.5 font-medium text-slate-800">{student.cutoff_date || '—'}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-slate-400">Status</p>
                <p className="mt-0.5 font-medium capitalize text-slate-800">{student.status}</p>
              </div>
            </div>

            {/* Contact Numbers */}
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
              {phoneEntries.map((entry) => {
                const waUrl = buildPawnWhatsAppUrl(
                  entry.value,
                  student.student_name,
                  student.batch_label,
                  student.parent_name,
                  targetMonth,
                );
                return (
                  <div
                    key={entry.label}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-slate-400">
                          {entry.label}
                        </p>
                        <p className="font-medium text-navy-900">{entry.value || '—'}</p>
                      </div>
                    </div>
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        title={`WhatsApp ${student.student_name} (${entry.value})`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3 w-3" />
                        WA
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Two-Step WhatsApp Fee Reminders */}
          <section className="space-y-3 rounded-xl border border-amber-200/90 bg-amber-50/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                <Bell className="h-3.5 w-3.5 text-amber-600" />
                Fee Reminders
              </h4>
              <StatusBadge
                label={targetMonthPaymentText ? targetMonthMeta.label : 'Pending'}
                tone={targetMonthPaymentText ? targetMonthMeta.tone : 'slate'}
                dot
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="pawn-reminder-month" className="text-[11px] font-medium text-slate-600">
                Target Month:
              </label>
              <select
                id="pawn-reminder-month"
                value={targetMonth}
                onChange={(e) => {
                  setTargetMonth(e.target.value);
                  setReminderFeedback(null);
                }}
                className="input-field w-auto flex-1 min-w-[170px] py-1.5 text-xs bg-white"
              >
                {reminderMonthOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                    {!allMonthsSorted.includes(m) ? ' (New — will create column)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={!reminderPhone || isTargetSaving}
                onClick={() => void handleSendReminder(1)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-500 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isTargetSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <MessageCircle className="h-3.5 w-3.5" />
                )}
                1st Reminder (WA)
              </button>
              <button
                type="button"
                disabled={!reminderPhone || isTargetSaving}
                onClick={() => void handleSendReminder(2)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isTargetSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <MessageCircle className="h-3.5 w-3.5" />
                )}
                2nd Reminder (WA)
              </button>
            </div>

            {!reminderPhone && (
              <p className="text-[11px] text-rose-700">
                Add a phone number on this student to enable WhatsApp fee reminders.
              </p>
            )}
            {reminderFeedback && (
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-800">
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                {reminderFeedback}
              </p>
            )}
            <p className="text-[10px] text-slate-500 leading-relaxed">
              Clicking opens WhatsApp with the pre-filled message and automatically updates{' '}
              <strong>{targetMonth}</strong> to <code>Reminder sent</code> or{' '}
              <code>2nd Reminder sent</code>.
            </p>
          </section>

          {/* Payment History */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <History className="h-3.5 w-3.5 text-gold-600" />
                {showAllHistory
                  ? `All Payment History (${allMonthsSorted.length} Months)`
                  : `Last ${Math.min(12, allMonthsSorted.length)} Months Payment History`}
              </h4>
              {allMonthsSorted.length > 12 && (
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setShowAllHistory(false)}
                    className={`rounded-md px-2.5 py-1 transition-colors ${
                      !showAllHistory ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    Last 12
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAllHistory(true)}
                    className={`rounded-md px-2.5 py-1 transition-colors ${
                      showAllHistory ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    All History ({allMonthsSorted.length})
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3.5 py-2.5">Month</th>
                    <th className="px-3.5 py-2.5">Payment Entry (Click to edit)</th>
                    <th className="px-3.5 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedMonths.map((month) => {
                    const cellKey = `${student.id}||${month}`;
                    const payment = paymentsByMonth?.get(month);
                    const rawText = payment?.payment_text ?? '';
                    const statusKey = classifyPawnPaymentStatus(rawText);
                    const meta = PAWN_PAYMENT_STATUS_META[statusKey];
                    const isEditing = editingMonth === month;
                    const isSaving = savingCellKey === cellKey;
                    const isSaved = savedCellKey === cellKey;

                    return (
                      <tr key={month} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2.5 font-semibold text-navy-900 whitespace-nowrap">
                          {month}
                        </td>
                        <td className="px-3.5 py-2">
                          {isEditing ? (
                            <input
                              ref={inputRef}
                              type="text"
                              value={draft}
                              onChange={(e) => setDraft(e.target.value)}
                              onBlur={() => void handleCommit()}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleCommit();
                                } else if (e.key === 'Escape') {
                                  setEditingMonth(null);
                                }
                              }}
                              placeholder="e.g. 1500(02.12.2026)"
                              className="w-full rounded border border-gold-500 bg-white px-2 py-1 text-xs text-navy-900 focus:outline-none focus:ring-2 focus:ring-gold-400/50"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStartEdit(month)}
                              className="group inline-flex w-full items-center justify-between gap-2 rounded px-1.5 py-0.5 text-left hover:bg-slate-100"
                            >
                              <span className={rawText ? 'text-slate-800 font-medium' : 'text-slate-400'}>
                                {rawText || 'Click to add…'}
                              </span>
                              <span className="inline-flex items-center gap-1 shrink-0">
                                {isSaving && (
                                  <Loader2 className="h-3 w-3 animate-spin text-navy-600" />
                                )}
                                {!isSaving && isSaved && (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                )}
                                {!isSaving && !isSaved && (
                                  <Pencil className="h-3 w-3 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                                )}
                              </span>
                            </button>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <StatusBadge
                            label={rawText ? meta.label : 'Blank'}
                            tone={rawText ? meta.tone : 'slate'}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-400">
              Tip: Press <kbd className="rounded border border-slate-200 bg-slate-50 px-1">Enter</kbd> to
              save a payment cell or leave blank to clear it.
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
