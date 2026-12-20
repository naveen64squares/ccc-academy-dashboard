import { useEffect } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe2,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Minus,
  X,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import {
  ATTENDANCE_STATUS_LABELS,
  buildWhatsAppReminderUrl,
  CLASS_TYPE_LABELS,
  formatDate,
  formatDateTime,
  HOMEWORK_STATUS_LABELS,
  STUDENT_STATUS_LABELS,
  TIMEZONE_OFFSETS,
} from '../lib/format';
import type {
  AttendanceLog,
  Batch,
  Coach,
  HomeworkSubmission,
  Student,
  StudentStatus,
} from '../types/database';

interface StudentDrawerProps {
  student: Student | null;
  coach?: Coach;
  batch?: Batch;
  attendance: AttendanceLog[];
  homework: HomeworkSubmission[];
  isAdmin: boolean;
  canEdit?: boolean;
  onClose: () => void;
  onEditStudent?: (student: Student) => void;
  onOpenReportInvoice?: (student: Student) => void;
  onStatusChange: (studentId: string, status: StudentStatus) => void;
  onAdjustBalance: (studentId: string, delta: number) => void;
}

export function StudentDrawer({
  student,
  coach,
  batch,
  attendance,
  homework,
  isAdmin,
  canEdit,
  onClose,
  onEditStudent,
  onOpenReportInvoice,
  onStatusChange,
  onAdjustBalance,
}: StudentDrawerProps) {
  useEffect(() => {
    if (!student) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [student, onClose]);

  if (!student) return null;

  const studentAttendance = attendance
    .filter((a) => a.student_id === student.id)
    .sort((a, b) => b.session_date.localeCompare(a.session_date));
  const studentHomework = homework
    .filter((h) => h.student_id === student.id)
    .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));

  const isUrgent = student.balance_classes <= 0;
  const isLow = student.balance_classes > 0 && student.balance_classes <= 2;

  const waContact = student.parent_whatsapp || student.parent_phone;
  const waUrl = waContact
    ? buildWhatsAppReminderUrl(
        waContact,
        student.full_name,
        student.balance_classes,
        student.fee_plan,
      )
    : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-navy-950/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="relative z-10 flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label={`${student.full_name} profile`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-navy-950 px-6 py-5 text-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight truncate">{student.full_name}</h2>
              <StatusBadge
                label={STUDENT_STATUS_LABELS[student.status]}
                tone={
                  student.status === 'active'
                    ? 'green'
                    : student.status === 'trial'
                      ? 'blue'
                      : student.status === 'paused'
                        ? 'amber'
                        : 'slate'
                }
              />
            </div>
            <p className="mt-1 text-xs text-slate-300">
              {student.student_code ? `${student.student_code} · ` : ''}Joined{' '}
              {formatDate(student.joined_at)} · Rating{' '}
              {student.fide_or_lichess_rating ?? 'Unrated'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenReportInvoice && (isAdmin || canEdit) && (
              <button
                type="button"
                onClick={() => onOpenReportInvoice(student)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <FileText className="h-3.5 w-3.5" />
                Report &amp; Invoice
              </button>
            )}
            {(isAdmin || canEdit) && onEditStudent && (
              <button
                type="button"
                onClick={() => onEditStudent(student)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gold-500 px-3 py-1.5 text-xs font-semibold text-navy-950 transition-colors hover:bg-gold-400"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Student
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Close student drawer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* Renewal / Balance Banner */}
          <div
            className={`rounded-xl border p-4 ${
              isUrgent
                ? 'border-rose-200 bg-rose-50'
                : isLow
                  ? 'border-amber-200 bg-amber-50'
                  : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p
                  className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${
                    isUrgent
                      ? 'text-rose-700'
                      : isLow
                        ? 'text-amber-800'
                        : 'text-slate-500'
                  }`}
                >
                  {(isUrgent || isLow) && <AlertTriangle className="h-3.5 w-3.5" />}
                  {isUrgent
                    ? 'Urgent Renewal Needed'
                    : isLow
                      ? 'Low Class Balance Warning'
                      : 'Class Balance Inventory'}
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span
                    className={`text-3xl font-bold ${
                      isUrgent ? 'text-rose-700' : isLow ? 'text-amber-900' : 'text-navy-900'
                    }`}
                  >
                    {student.balance_classes}
                  </span>
                  <span className="text-xs text-slate-600">
                    classes remaining · {student.fee_plan} ({student.currency})
                  </span>
                </div>
              </div>

              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" />
                  WhatsApp Reminder
                </a>
              )}
            </div>

            {isAdmin && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/5 pt-3 text-xs">
                <span className="text-slate-600 font-medium">Quick balance adjust:</span>
                <button
                  type="button"
                  onClick={() => onAdjustBalance(student.id, -1)}
                  className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 font-semibold text-rose-700 ring-1 ring-slate-200 hover:bg-rose-50"
                >
                  <Minus className="h-3 w-3" /> 1
                </button>
                <button
                  type="button"
                  onClick={() => onAdjustBalance(student.id, 1)}
                  className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 font-semibold text-navy-900 ring-1 ring-slate-200 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3" /> 1
                </button>
                <button
                  type="button"
                  onClick={() => onAdjustBalance(student.id, 8)}
                  className="inline-flex items-center gap-1 rounded-md bg-navy-900 px-2.5 py-1 font-semibold text-gold-300 hover:bg-navy-800"
                >
                  <Plus className="h-3 w-3" /> 8 (Renewal)
                </button>
              </div>
            )}
          </div>

          {/* Contact & Assignment Info */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Contact &amp; Parent
              </p>
              <p className="font-semibold text-navy-900">{student.parent_name || '—'}</p>
              <p className="flex items-center gap-1.5 text-slate-600">
                <Phone className="h-3.5 w-3.5 text-slate-400" />
                {student.parent_phone || '—'}
              </p>
              {student.parent_whatsapp && (
                <p className="flex items-center gap-1.5 text-emerald-700 font-medium">
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                  WA: {student.parent_whatsapp}
                </p>
              )}
              <p className="flex items-center gap-1.5 text-slate-600 truncate">
                <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                {student.parent_email || student.email || '—'}
              </p>
              <p className="flex items-center gap-1.5 text-slate-600">
                <Globe2 className="h-3.5 w-3.5 text-slate-400" />
                {student.country} · {TIMEZONE_OFFSETS[student.timezone] ?? student.timezone}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Coach &amp; Program
              </p>
              <p className="font-semibold text-navy-900">
                {coach ? `${coach.title ? coach.title + ' ' : ''}${coach.name}` : 'Unassigned'}
              </p>
              <p className="text-slate-600">{CLASS_TYPE_LABELS[student.class_type]}</p>
              <p className="text-slate-500">
                Package: <strong className="text-navy-900">{student.package_size ?? 8} classes</strong>
                {student.batch_start_date ? (
                  <>
                    {' '}· Started <strong className="text-navy-900">{formatDate(student.batch_start_date)}</strong>
                  </>
                ) : null}
              </p>
              {batch && (
                <p className="flex items-center gap-1.5 text-slate-600">
                  <CalendarClock className="h-3.5 w-3.5 text-gold-600 shrink-0" />
                  <span>
                    {batch.name} ({batch.schedule_time_ist})
                  </span>
                </p>
              )}
              {isAdmin && (
                <div className="pt-1">
                  <select
                    value={student.status}
                    onChange={(e) => onStatusChange(student.id, e.target.value as StudentStatus)}
                    className="input-field py-1 text-xs"
                    aria-label="Update student status"
                  >
                    {Object.entries(STUDENT_STATUS_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        Status: {v}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {student.notes && (
            <div className="rounded-lg bg-slate-50 px-4 py-3 text-xs text-slate-700 border border-slate-200/80">
              <strong className="text-navy-900">Coach / Admin Notes:</strong> {student.notes}
            </div>
          )}

          {/* Attendance History */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-gold-600" />
                Attendance History ({studentAttendance.length})
              </h3>
            </div>
            {studentAttendance.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 py-5 text-center text-xs text-slate-400">
                No attendance logs recorded yet.
              </p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Date</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 font-semibold text-center">Ded.</th>
                      <th className="px-3 py-2 font-semibold">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentAttendance.slice(0, 8).map((log) => (
                      <tr key={log.id}>
                        <td className="px-3 py-2.5 font-medium text-navy-900 whitespace-nowrap">
                          {formatDate(log.session_date)}
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge
                            label={ATTENDANCE_STATUS_LABELS[log.status]}
                            tone={
                              log.status === 'present'
                                ? 'green'
                                : log.status === 'holiday'
                                  ? 'indigo'
                                  : log.status === 'rescheduled'
                                    ? 'slate'
                                    : log.status === 'absent_excused'
                                      ? 'blue'
                                      : 'red'
                            }
                          />
                        </td>
                        <td className="px-3 py-2.5 text-center font-semibold text-slate-700">
                          {log.classes_deducted}
                        </td>
                        <td className="px-3 py-2.5 text-slate-500">{log.notes ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Homework Status */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-3">
              <BookOpen className="h-4 w-4 text-gold-600" />
              Homework Status ({studentHomework.length})
            </h3>
            {studentHomework.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 py-5 text-center text-xs text-slate-400">
                No homework submissions yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {studentHomework.map((hw) => (
                  <div
                    key={hw.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-navy-900">{hw.title}</p>
                      <StatusBadge
                        label={HOMEWORK_STATUS_LABELS[hw.status]}
                        tone={
                          hw.status === 'reviewed'
                            ? 'green'
                            : hw.status === 'needs_revision'
                              ? 'red'
                              : 'amber'
                        }
                        dot
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Submitted {formatDateTime(hw.submitted_at)}</span>
                      <a
                        href={hw.drive_file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-gold-700 hover:underline"
                      >
                        Drive file <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    {hw.coach_feedback && (
                      <p className="rounded bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-900">
                        {hw.coach_feedback}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
