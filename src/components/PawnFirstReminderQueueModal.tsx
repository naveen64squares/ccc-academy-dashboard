import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageCircle,
  Phone,
  RotateCcw,
  SkipForward,
  User,
} from 'lucide-react';
import { Modal } from './Modal';
import { StatusBadge } from './StatusBadge';
import {
  buildPawnReminderWhatsAppUrl,
  getAllStudentPhones,
  type NormalizedPhoneEntry,
} from '../lib/pawnBatchCsvParser';
import { buildRenewalReminderMessage } from '../utils/whatsapp';
import type { PawnBatchStudent } from '../types/database';

interface ReminderRecipient {
  key: string;
  student: PawnBatchStudent;
  phone: NormalizedPhoneEntry;
  phoneIndex: number; // 1-based within student
  studentPhoneTotal: number;
}

interface PawnFirstReminderQueueModalProps {
  open: boolean;
  monthLabel: string;
  monthOptions: string[];
  onChangeMonth: (monthLabel: string) => void;
  pendingStudents: PawnBatchStudent[];
  step?: 1 | 2;
  singleStudentMode?: boolean;
  onClose: () => void;
  onMarkSent: (
    student: PawnBatchStudent,
    monthLabel: string,
    step: 1 | 2,
  ) => Promise<{ ok: boolean }>;
}

export function PawnFirstReminderQueueModal({
  open,
  monthLabel,
  monthOptions,
  onChangeMonth,
  pendingStudents,
  step = 1,
  singleStudentMode = false,
  onClose,
  onMarkSent,
}: PawnFirstReminderQueueModalProps) {
  const [skippedKeys, setSkippedKeys] = useState<string[]>([]);
  const [sentKeys, setSentKeys] = useState<string[]>([]);
  const [studentsMarkedCount, setStudentsMarkedCount] = useState(0);
  const [initialTotalRecipients, setInitialTotalRecipients] = useState(0);
  const [sending, setSending] = useState(false);

  // Build flat recipient list expanding every student's primary + all alternate phone numbers
  const allRecipients = useMemo<ReminderRecipient[]>(() => {
    const list: ReminderRecipient[] = [];
    for (const stu of pendingStudents) {
      const phones = getAllStudentPhones(stu);
      phones.forEach((phone, idx) => {
        list.push({
          key: `${stu.id}||${phone.waDigits}`,
          student: stu,
          phone,
          phoneIndex: idx + 1,
          studentPhoneTotal: phones.length,
        });
      });
    }
    return list;
  }, [pendingStudents]);

  // Reset queue progress whenever modal opens, target month changes, or step changes
  useEffect(() => {
    if (open) {
      setSkippedKeys([]);
      setSentKeys([]);
      setStudentsMarkedCount(0);
      setInitialTotalRecipients(allRecipients.length);
      setSending(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, monthLabel, step, singleStudentMode]);

  const skippedSet = useMemo(() => new Set(skippedKeys), [skippedKeys]);
  const sentSet = useMemo(() => new Set(sentKeys), [sentKeys]);

  const remainingQueue = useMemo(
    () => allRecipients.filter((r) => !skippedSet.has(r.key) && !sentSet.has(r.key)),
    [allRecipients, skippedSet, sentSet],
  );

  const currentItem = remainingQueue[0] ?? null;
  const totalForProgress = Math.max(
    initialTotalRecipients,
    sentKeys.length + skippedKeys.length + remainingQueue.length,
  );
  const processedCount = sentKeys.length + skippedKeys.length;
  const currentPosition = Math.min(processedCount + 1, Math.max(totalForProgress, 1));
  const progressPct =
    totalForProgress > 0
      ? Math.min(100, Math.round((processedCount / totalForProgress) * 100))
      : 100;

  // Check if currentItem is the last unsent number for that student
  const isLastNumberForStudent = currentItem
    ? !allRecipients.some(
        (r) =>
          r.student.id === currentItem.student.id &&
          r.key !== currentItem.key &&
          !sentSet.has(r.key) &&
          !skippedSet.has(r.key),
      )
    : false;

  const waUrl = currentItem
    ? buildPawnReminderWhatsAppUrl(
        currentItem.phone.display,
        currentItem.student.student_name,
        currentItem.student.parent_name,
        monthLabel,
        step,
      )
    : null;
  const messagePreview = currentItem
    ? buildRenewalReminderMessage(currentItem.student.student_name, monthLabel)
    : '';

  const handleOpenAndMarkSent = async () => {
    if (!currentItem || !waUrl || sending) return;

    // Open WhatsApp immediately inside the user click gesture so popup blockers never block it
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    const nextSentKeys = sentKeys.includes(currentItem.key)
      ? sentKeys
      : [...sentKeys, currentItem.key];
    setSentKeys(nextSentKeys);

    // Only persist "Reminder sent" / "2nd Reminder sent" to Supabase when this student's last active number is messaged
    if (isLastNumberForStudent) {
      setSending(true);
      try {
        const result = await onMarkSent(currentItem.student, monthLabel, step);
        if (result.ok) {
          setStudentsMarkedCount((prev) => prev + 1);
        } else {
          // Revert sent mark if DB update failed so admin can retry cleanly
          setSentKeys((prev) => prev.filter((k) => k !== currentItem.key));
        }
      } finally {
        setSending(false);
      }
    }
  };

  const handleSkip = () => {
    if (!currentItem || sending) return;
    setSkippedKeys((prev) => (prev.includes(currentItem.key) ? prev : [...prev, currentItem.key]));
  };

  const handleReviewSkipped = () => {
    setSkippedKeys([]);
  };

  const modalTitle = singleStudentMode
    ? `${step === 2 ? '2nd' : '1st'} Reminder — All Numbers`
    : `${step === 2 ? '2nd' : '1st'} Reminder Queue`;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!sending) onClose();
      }}
      title={modalTitle}
      subtitle={`Send WhatsApp ${step === 2 ? '2nd' : '1st'} reminders for ${monthLabel} to primary & all alternate phone numbers, one click per number (popup-safe).`}
      size="lg"
    >
      <div className="space-y-4">
        {/* Month selector + progress strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold uppercase tracking-wider text-slate-500">
              Billing Month
            </span>
            <select
              value={monthLabel}
              disabled={sending || singleStudentMode}
              onChange={(e) => onChangeMonth(e.target.value)}
              className="input-field w-auto py-1 text-xs font-semibold text-navy-900 disabled:opacity-70"
              aria-label="Target billing month for reminders"
            >
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3 text-xs font-medium text-slate-600">
            <span className="text-emerald-700 font-semibold">{sentKeys.length} sent</span>
            {skippedKeys.length > 0 && (
              <span className="text-amber-700 font-semibold">{skippedKeys.length} skipped</span>
            )}
            <span className="text-navy-900 font-semibold">{remainingQueue.length} left</span>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {!currentItem ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-6 py-8 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
            <h4 className="mt-3 text-base font-bold text-navy-900">
              {pendingStudents.length === 0
                ? `All ${step === 2 ? '2nd' : '1st'} reminders sent for ${monthLabel}!`
                : 'Queue completed for this session'}
            </h4>
            <p className="mt-1 text-xs text-slate-600">
              {sentKeys.length > 0
                ? `Sent ${sentKeys.length} WhatsApp message${sentKeys.length === 1 ? '' : 's'} (${studentsMarkedCount} student${studentsMarkedCount === 1 ? '' : 's'} marked Sent in Supabase).`
                : 'No pending recipients left in the active queue.'}
              {skippedKeys.length > 0
                ? ` ${skippedKeys.length} skipped number${skippedKeys.length === 1 ? '' : 's'} remain unmessaged.`
                : ''}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {skippedKeys.length > 0 && (
                <button
                  type="button"
                  onClick={handleReviewSkipped}
                  className="btn-secondary text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Review {skippedKeys.length} Skipped
                </button>
              )}
              <button type="button" onClick={onClose} className="btn-gold text-xs">
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Student & Phone Header Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gold-700">
                    Number {currentPosition} of {totalForProgress}
                    {currentItem.studentPhoneTotal > 1 && (
                      <span className="ml-1.5 text-slate-500">
                        · {currentItem.phone.isPrimary ? 'Primary' : 'Alt'} ({currentItem.phoneIndex}{' '}
                        of {currentItem.studentPhoneTotal} for student)
                      </span>
                    )}
                  </p>
                  <h4 className="mt-0.5 text-lg font-bold text-navy-900">
                    {currentItem.student.student_name}
                  </h4>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    {currentItem.student.batch_label ? (
                      <StatusBadge label={currentItem.student.batch_label} tone="slate" />
                    ) : (
                      <StatusBadge label="No Batch Label" tone="slate" />
                    )}
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-emerald-900 ring-1 ring-inset ring-emerald-200">
                      <Phone className="h-3.5 w-3.5 text-emerald-600" />
                      {currentItem.phone.display}
                      <span className="ml-0.5 text-[10px] font-semibold uppercase text-emerald-700">
                        {currentItem.phone.isPrimary ? 'Primary' : 'Alt'}
                      </span>
                    </span>
                    {currentItem.student.parent_name && (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <User className="h-3.5 w-3.5" />
                        {currentItem.student.parent_name}
                      </span>
                    )}
                    {currentItem.student.cutoff_date && (
                      <span className="text-slate-500">
                        · Cutoff: {currentItem.student.cutoff_date}
                      </span>
                    )}
                  </div>
                </div>
                <StatusBadge
                  label={`Pending ${step === 2 ? '2nd' : '1st'} WA`}
                  tone={step === 2 ? 'red' : 'amber'}
                  dot
                />
              </div>

              {/* Message Preview */}
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                  <MessageCircle className="h-3.5 w-3.5" />
                  Personalized WhatsApp Message Preview
                </div>
                <p className="whitespace-pre-line text-xs leading-relaxed text-slate-800">
                  {messagePreview}
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={sending}
                onClick={handleSkip}
                className="btn-secondary"
              >
                <SkipForward className="h-4 w-4" />
                Skip
              </button>

              <button
                type="button"
                disabled={!waUrl || sending}
                onClick={() => void handleOpenAndMarkSent()}
                className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Marking Sent…
                  </>
                ) : (
                  <>
                    <MessageCircle className="h-4 w-4" />
                    {isLastNumberForStudent
                      ? 'Open WhatsApp & Mark Sent'
                      : 'Open WhatsApp & Next Number'}
                    <ExternalLink className="h-3.5 w-3.5 opacity-80" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
