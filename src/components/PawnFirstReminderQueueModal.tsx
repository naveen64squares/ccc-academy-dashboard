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
import { buildPawnReminderWhatsAppUrl } from '../lib/pawnBatchCsvParser';
import { buildRenewalReminderMessage } from '../utils/whatsapp';
import type { PawnBatchStudent } from '../types/database';

interface PawnFirstReminderQueueModalProps {
  open: boolean;
  monthLabel: string;
  monthOptions: string[];
  onChangeMonth: (monthLabel: string) => void;
  pendingStudents: PawnBatchStudent[];
  onClose: () => void;
  onMarkSent: (student: PawnBatchStudent, monthLabel: string) => Promise<{ ok: boolean }>;
}

export function PawnFirstReminderQueueModal({
  open,
  monthLabel,
  monthOptions,
  onChangeMonth,
  pendingStudents,
  onClose,
  onMarkSent,
}: PawnFirstReminderQueueModalProps) {
  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [sentCount, setSentCount] = useState(0);
  const [initialTotal, setInitialTotal] = useState(0);
  const [sending, setSending] = useState(false);

  // Reset queue progress whenever modal opens or target month changes
  useEffect(() => {
    if (open) {
      setSkippedIds([]);
      setSentCount(0);
      setInitialTotal(pendingStudents.length);
      setSending(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, monthLabel]);

  const skippedSet = useMemo(() => new Set(skippedIds), [skippedIds]);
  const remainingQueue = useMemo(
    () => pendingStudents.filter((s) => !skippedSet.has(s.id)),
    [pendingStudents, skippedSet],
  );

  const currentStudent = remainingQueue[0] ?? null;
  const totalForProgress = Math.max(initialTotal, sentCount + skippedIds.length + remainingQueue.length);
  const currentPosition = Math.min(sentCount + skippedIds.length + 1, Math.max(totalForProgress, 1));
  const processedCount = sentCount + skippedIds.length;
  const progressPct = totalForProgress > 0 ? Math.min(100, Math.round((processedCount / totalForProgress) * 100)) : 100;

  const phoneToUse = currentStudent
    ? currentStudent.phone || currentStudent.alt_phone_1 || currentStudent.alt_phone_2 || ''
    : '';
  const waUrl = currentStudent
    ? buildPawnReminderWhatsAppUrl(
        phoneToUse,
        currentStudent.student_name,
        currentStudent.parent_name,
        monthLabel,
        1,
      )
    : null;
  const messagePreview = currentStudent
    ? buildRenewalReminderMessage(currentStudent.student_name, monthLabel)
    : '';

  const handleOpenAndMarkSent = async () => {
    if (!currentStudent || !waUrl || sending) return;

    // Open WhatsApp immediately within the user click gesture so popup blockers allow it
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    setSending(true);
    try {
      const result = await onMarkSent(currentStudent, monthLabel);
      if (result.ok) {
        setSentCount((prev) => prev + 1);
      }
    } finally {
      setSending(false);
    }
  };

  const handleSkip = () => {
    if (!currentStudent || sending) return;
    setSkippedIds((prev) => (prev.includes(currentStudent.id) ? prev : [...prev, currentStudent.id]));
  };

  const handleReviewSkipped = () => {
    setSkippedIds([]);
    setInitialTotal(sentCount + pendingStudents.length);
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!sending) onClose();
      }}
      title="1st Reminder Queue"
      subtitle={`Send WhatsApp 1st reminders for ${monthLabel} one by one. Already-sent students are excluded automatically.`}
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
              disabled={sending}
              onChange={(e) => onChangeMonth(e.target.value)}
              className="input-field w-auto py-1 text-xs font-semibold text-navy-900"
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
            <span className="text-emerald-700 font-semibold">{sentCount} sent</span>
            {skippedIds.length > 0 && (
              <span className="text-amber-700 font-semibold">{skippedIds.length} skipped</span>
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

        {!currentStudent ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-6 py-8 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
            <h4 className="mt-3 text-base font-bold text-navy-900">
              {pendingStudents.length === 0
                ? `All 1st reminders sent for ${monthLabel}!`
                : 'Queue completed for this session'}
            </h4>
            <p className="mt-1 text-xs text-slate-600">
              {sentCount > 0
                ? `Marked ${sentCount} student${sentCount === 1 ? '' : 's'} as Sent in Supabase.`
                : 'No pending students left in the active queue.'}
              {skippedIds.length > 0
                ? ` ${skippedIds.length} skipped student${skippedIds.length === 1 ? '' : 's'} remain pending.`
                : ''}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {skippedIds.length > 0 && pendingStudents.length > 0 && (
                <button
                  type="button"
                  onClick={handleReviewSkipped}
                  className="btn-secondary text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Review {skippedIds.length} Skipped
                </button>
              )}
              <button type="button" onClick={onClose} className="btn-gold text-xs">
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Student Header Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gold-700">
                    {currentPosition} of {totalForProgress}
                  </p>
                  <h4 className="mt-0.5 text-lg font-bold text-navy-900">
                    {currentPosition} of {totalForProgress} — {currentStudent.student_name}
                  </h4>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    {currentStudent.batch_label ? (
                      <StatusBadge label={currentStudent.batch_label} tone="slate" />
                    ) : (
                      <StatusBadge label="No Batch Label" tone="slate" />
                    )}
                    <span className="inline-flex items-center gap-1 font-semibold text-navy-900">
                      <Phone className="h-3.5 w-3.5 text-emerald-600" />
                      {phoneToUse || '—'}
                    </span>
                    {currentStudent.parent_name && (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <User className="h-3.5 w-3.5" />
                        {currentStudent.parent_name}
                      </span>
                    )}
                    {currentStudent.cutoff_date && (
                      <span className="text-slate-500">· Cutoff: {currentStudent.cutoff_date}</span>
                    )}
                  </div>
                </div>
                <StatusBadge label="Pending 1st WA" tone="amber" dot />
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
                    Open WhatsApp &amp; Mark Sent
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
