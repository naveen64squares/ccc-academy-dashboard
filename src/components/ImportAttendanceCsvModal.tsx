import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { Modal } from './Modal';
import { StatusBadge } from './StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import {
  buildAttendanceDupKey,
  formatImportedNotes,
  inferStudentRegionFromRawName,
  normalizeNameKey,
  parseAttendanceCsv,
  parseClassDate,
  type DateOrderMode,
  type ParsedAttendanceCsvRow,
} from '../lib/attendanceCsvParser';
import { formatClassCount, formatDate, formatTime12Hour } from '../lib/format';
import type { AttendanceLog } from '../types/database';

type DeductionMode = 'auto' | 'half' | 'full';

function computeRowDeduction(
  row: ParsedAttendanceCsvRow,
  deductBalance: boolean,
  mode: DeductionMode,
): number {
  if (!deductBalance) return 0;
  if (mode === 'half') return 0.5;
  if (mode === 'full') return 1;
  if (row.durationMinutes !== null && row.durationMinutes > 0) {
    return row.durationMinutes <= 30 ? 0.5 : 1;
  }
  if (/\b30\s*(?:min|mins|minute|minutes)\b/i.test(row.topic ?? '')) {
    return 0.5;
  }
  return 1;
}

interface ImportAttendanceCsvModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (summary: string) => void;
}

export function ImportAttendanceCsvModal({
  open,
  onClose,
  onImported,
}: ImportAttendanceCsvModalProps) {
  const { students, coaches, attendance, importAttendanceLogs, bulkCreateStudentsForImport } =
    useAcademyData();

  const [selectedCoachId, setSelectedCoachId] = useState('');
  const [deductBalance, setDeductBalance] = useState(false);
  const [deductionMode, setDeductionMode] = useState<DeductionMode>('auto');
  const [autoCreateStudents, setAutoCreateStudents] = useState(false);
  const [dateOrder, setDateOrder] = useState<DateOrderMode>('MDY');
  const [fileName, setFileName] = useState('');
  const [rawCsv, setRawCsv] = useState('');
  const [rows, setRows] = useState<ParsedAttendanceCsvRow[]>([]);
  const [missingColumns, setMissingColumns] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sortedStudents = useMemo(
    () =>
      [...students].sort((a, b) =>
        a.full_name.localeCompare(b.full_name, undefined, { sensitivity: 'base' }),
      ),
    [students],
  );

  // Reset modal state on open
  useEffect(() => {
    if (!open) return;
    setSelectedCoachId(coaches.find((c) => c.active)?.id ?? coaches[0]?.id ?? '');
    setDeductBalance(false);
    setDeductionMode('auto');
    setAutoCreateStudents(false);
    setDateOrder('MDY');
    setFileName('');
    setRawCsv('');
    setRows([]);
    setMissingColumns([]);
    setError(null);
    setImporting(false);
  }, [open, coaches]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setRawCsv(content);
      const parsed = parseAttendanceCsv(content, sortedStudents);
      setDateOrder(parsed.detectedDateOrder);
      setRows(parsed.rows);
      setMissingColumns(parsed.missingColumns);
      if (parsed.rows.length === 0) {
        setError('No data rows found in the selected CSV file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDateOrderChange = (nextOrder: DateOrderMode) => {
    setDateOrder(nextOrder);
    if (!rawCsv) return;
    // Re-parse dates while preserving any manual student selections
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        parsedDate: parseClassDate(row.rawDate, nextOrder),
      })),
    );
  };

  const handleStudentMatchChange = (rowIndex: number, studentId: string) => {
    setRows((prev) =>
      prev.map((r) =>
        r.rowIndex === rowIndex
          ? {
              ...r,
              matchedStudentId: studentId || null,
              matchConfidence: studentId ? 'exact' : 'none',
            }
          : r,
      ),
    );
  };

  // Deduplicated map of new students to create when autoCreateStudents is ON
  const pendingNewStudents = useMemo(() => {
    const map = new Map<
      string,
      {
        full_name: string;
        country: string;
        timezone: string;
        currency: (typeof students)[number]['currency'];
        class_type: (typeof students)[number]['class_type'];
      }
    >();
    if (!autoCreateStudents) return map;

    const existingKeys = new Set(students.map((s) => normalizeNameKey(s.full_name)));

    for (const row of rows) {
      if (row.matchedStudentId) continue;
      const cleanName = row.cleanedStudentName.trim();
      const key = normalizeNameKey(cleanName);
      if (!key || existingKeys.has(key) || map.has(key)) continue;

      const region = inferStudentRegionFromRawName(row.rawStudentName);
      const isGroup = /\bgroup\b/i.test(row.rawStudentName);
      map.set(key, {
        full_name: cleanName,
        country: region.country,
        timezone: region.timezone,
        currency: region.currency,
        class_type: isGroup ? 'online_group_8' : 'one_on_one',
      });
    }
    return map;
  }, [autoCreateStudents, rows, students]);

  // Precompute duplicate status both against existing DB logs AND within this CSV itself
  const rowStatuses = useMemo(() => {
    const existingKeys = new Set(
      attendance.map((l) => buildAttendanceDupKey(l.student_id, l.session_date, l.session_time)),
    );
    const seenInFile = new Set<string>();

    return rows.map((row) => {
      if (!row.parsedDate) return 'bad_date' as const;

      if (row.matchedStudentId) {
        const key = buildAttendanceDupKey(row.matchedStudentId, row.parsedDate, row.parsedTime);
        if (existingKeys.has(key) || seenInFile.has(key)) {
          return 'duplicate' as const;
        }
        seenInFile.add(key);
        return 'ready' as const;
      }

      if (autoCreateStudents && row.cleanedStudentName.trim()) {
        const nameKey = normalizeNameKey(row.cleanedStudentName);
        if (!nameKey) return 'unmatched' as const;
        const virtualKey = buildAttendanceDupKey(`new:${nameKey}`, row.parsedDate, row.parsedTime);
        if (seenInFile.has(virtualKey)) {
          return 'duplicate' as const;
        }
        seenInFile.add(virtualKey);
        return 'ready_new' as const;
      }

      return 'unmatched' as const;
    });
  }, [rows, attendance, autoCreateStudents]);

  const counts = useMemo(() => {
    let ready = 0;
    let readyNew = 0;
    let duplicate = 0;
    let unmatched = 0;
    let badDate = 0;
    for (const st of rowStatuses) {
      if (st === 'ready') ready++;
      else if (st === 'ready_new') readyNew++;
      else if (st === 'duplicate') duplicate++;
      else if (st === 'unmatched') unmatched++;
      else badDate++;
    }
    return { ready, readyNew, totalReady: ready + readyNew, duplicate, unmatched, badDate };
  }, [rowStatuses]);

  const deductionSummary = useMemo(() => {
    let total = 0;
    let halfCount = 0;
    let fullCount = 0;
    if (!deductBalance) {
      return { total: 0, halfCount: 0, fullCount: 0, breakdown: '' };
    }
    rows.forEach((row, idx) => {
      const st = rowStatuses[idx];
      if (st !== 'ready' && st !== 'ready_new') return;
      const d = computeRowDeduction(row, true, deductionMode);
      total += d;
      if (d === 0.5) halfCount++;
      else if (d === 1) fullCount++;
    });
    const roundedTotal = Math.round(total * 100) / 100;
    const parts: string[] = [];
    if (halfCount > 0) parts.push(`${halfCount} × 0.5`);
    if (fullCount > 0) parts.push(`${fullCount} × 1`);
    return { total: roundedTotal, halfCount, fullCount, breakdown: parts.join(' + ') };
  }, [deductBalance, deductionMode, rows, rowStatuses]);

  const handleImport = async () => {
    setError(null);
    if (!selectedCoachId) {
      setError('Please select a coach to assign to the imported classes.');
      return;
    }

    if (counts.totalReady === 0) {
      setError('There are no ready (matched, non-duplicate) rows to import.');
      return;
    }

    setImporting(true);

    // 1. Auto-create unique missing students if enabled
    let createdStudentsCount = 0;
    let resolvedNewStudentIds = new Map<string, string>();
    if (autoCreateStudents && pendingNewStudents.size > 0) {
      const drafts = Array.from(pendingNewStudents.values()).map((d) => ({
        ...d,
        assigned_coach_id: selectedCoachId,
      }));
      const createRes = await bulkCreateStudentsForImport(drafts);
      if (createRes.error) {
        setImporting(false);
        setError(`Failed to auto-create missing students: ${createRes.error}`);
        return;
      }
      createdStudentsCount = createRes.createdCount;
      resolvedNewStudentIds = createRes.idByNormalizedName;
    }

    // 2. Build deduplicated attendance entries referencing real student IDs
    const existingKeys = new Set(
      attendance.map((l) => buildAttendanceDupKey(l.student_id, l.session_date, l.session_time)),
    );
    const seenKeys = new Set<string>();
    const entries: Array<Omit<AttendanceLog, 'id' | 'created_at'>> = [];

    rows.forEach((row, idx) => {
      const st = rowStatuses[idx];
      if ((st !== 'ready' && st !== 'ready_new') || !row.parsedDate) return;

      const resolvedStudentId =
        row.matchedStudentId ??
        resolvedNewStudentIds.get(normalizeNameKey(row.cleanedStudentName)) ??
        null;
      if (!resolvedStudentId) return;

      const dupKey = buildAttendanceDupKey(resolvedStudentId, row.parsedDate, row.parsedTime);
      if (existingKeys.has(dupKey) || seenKeys.has(dupKey)) return;
      seenKeys.add(dupKey);

      const stu = students.find((s) => s.id === resolvedStudentId);
      entries.push({
        student_id: resolvedStudentId,
        coach_id: selectedCoachId,
        batch_id: stu?.primary_batch_id ?? null,
        session_date: row.parsedDate,
        session_time: row.parsedTime ?? null,
        status: 'present',
        classes_deducted: computeRowDeduction(row, deductBalance, deductionMode),
        notes: formatImportedNotes(row.durationMinutes, row.topic),
      });
    });

    if (entries.length === 0) {
      setImporting(false);
      setError('No new non-duplicate classes to import after matching students.');
      return;
    }

    const { error: importErr, insertedCount } = await importAttendanceLogs(entries);
    setImporting(false);

    if (importErr) {
      setError(`Import failed: ${importErr}`);
      return;
    }

    const skippedCount = rows.length - insertedCount;
    const createdPart =
      createdStudentsCount > 0
        ? `Created ${createdStudentsCount} new student${createdStudentsCount === 1 ? '' : 's'}, `
        : '';
    onImported(
      `${createdPart}Imported ${insertedCount} class${insertedCount === 1 ? '' : 'es'}, skipped ${skippedCount} duplicate${skippedCount === 1 ? '' : 's'}/unmatched.`,
    );
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!importing) onClose();
      }}
      title="Bulk Import Attendance CSV"
      subtitle="Upload a Google Form class tracker CSV (e.g., Coach Santhosh's sheet) to import past classes safely."
      size="lg"
    >
      <div className="space-y-4 text-xs">
        {/* Controls */}
        <div className="grid gap-3 sm:grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div>
            <label htmlFor="csv-coach-select" className="label-text">
              Assign Coach *
            </label>
            <select
              id="csv-coach-select"
              value={selectedCoachId}
              onChange={(e) => setSelectedCoachId(e.target.value)}
              className="input-field py-1.5 text-xs"
            >
              <option value="">Select coach…</option>
              {coaches.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title ? `${c.title} ` : ''}
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="csv-date-order" className="label-text">
              CSV Date Format
            </label>
            <select
              id="csv-date-order"
              value={dateOrder}
              onChange={(e) => handleDateOrderChange(e.target.value as DateOrderMode)}
              className="input-field py-1.5 text-xs"
            >
              <option value="MDY">MM-DD-YY (Google Forms / US default)</option>
              <option value="DMY">DD-MM-YY (India / UK format)</option>
            </select>
          </div>

          <div className="sm:col-span-2 flex flex-col gap-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-semibold text-navy-900 shadow-sm hover:bg-slate-50">
                <Upload className="h-4 w-4 text-gold-600" />
                <span>{fileName ? `Change CSV (${fileName})` : 'Choose .csv File'}</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={deductBalance}
                  onChange={(e) => setDeductBalance(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-gold-500"
                />
                <span>Deduct classes from student balance per imported class</span>
              </label>
            </div>

            {deductBalance && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
                <span className="font-semibold text-amber-900 mr-1">Deduction rule:</span>
                {(
                  [
                    { value: 'auto', label: 'Auto by duration (30m → 0.5, 60m → 1)' },
                    { value: 'half', label: '0.5 class' },
                    { value: 'full', label: '1 class' },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.value}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors ${
                      deductionMode === opt.value
                        ? 'border-navy-900 bg-navy-900 text-white'
                        : 'border-amber-300 bg-white text-slate-700 hover:bg-amber-100/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="csv-deduction-mode"
                      value={opt.value}
                      checked={deductionMode === opt.value}
                      onChange={() => setDeductionMode(opt.value)}
                      className="sr-only"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        {missingColumns.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Missing expected CSV column{missingColumns.length === 1 ? '' : 's'}:{' '}
              <strong>{missingColumns.join(', ')}</strong>. Expected: Timestamp, Student Name, Date
              of class, Time of class, Duration of class, Topic Covered.
            </span>
          </div>
        )}

        {/* Auto-create missing students toggle */}
        {rows.length > 0 && (
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-2.5 text-xs text-sky-900">
            <span className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={autoCreateStudents}
                onChange={(e) => setAutoCreateStudents(e.target.checked)}
                className="h-4 w-4 rounded border-sky-400 text-navy-900 focus:ring-gold-500"
              />
              <UserPlus className="h-4 w-4 shrink-0 text-sky-700" />
              <span className="font-semibold">
                Auto-create unmatched students and assign to selected Coach
              </span>
            </span>
            {autoCreateStudents && pendingNewStudents.size > 0 && (
              <span className="rounded-full bg-sky-600 px-2.5 py-0.5 text-[10px] font-bold text-white whitespace-nowrap">
                +{pendingNewStudents.size} new unique student
                {pendingNewStudents.size === 1 ? '' : 's'}
              </span>
            )}
          </label>
        )}

        {/* Summary Pills */}
        {rows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={`${rows.length} Total Rows`} tone="slate" />
            <StatusBadge label={`${counts.totalReady} Ready to Import`} tone="green" dot />
            {counts.readyNew > 0 && (
              <StatusBadge
                label={`${pendingNewStudents.size} Will Create (${counts.readyNew} row${counts.readyNew === 1 ? '' : 's'})`}
                tone="blue"
                dot
              />
            )}
            {counts.duplicate > 0 && (
              <StatusBadge label={`${counts.duplicate} Duplicate (Skipped)`} tone="amber" dot />
            )}
            {counts.unmatched > 0 && (
              <StatusBadge label={`${counts.unmatched} Unmatched`} tone="red" dot />
            )}
            {counts.badDate > 0 && (
              <StatusBadge label={`${counts.badDate} Invalid Date`} tone="red" dot />
            )}
          </div>
        )}

        {/* Preview Table */}
        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-slate-500">
            <FileSpreadsheet className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            <p className="font-semibold text-navy-900">Select a CSV file to preview rows</p>
            <p className="mt-1 text-[11px] text-slate-400">
              Supports Timestamp, Student Name, Date of class, Time of class, Duration of class,
              Topic Covered.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="max-h-72 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Parsed Date</th>
                    <th className="px-3 py-2.5">Time</th>
                    <th className="px-3 py-2.5">Duration</th>
                    <th className="px-3 py-2.5">Topic</th>
                    <th className="px-3 py-2.5 min-w-[200px]">Matched Student</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row, idx) => {
                    const st = rowStatuses[idx];
                    const region = inferStudentRegionFromRawName(row.rawStudentName);
                    return (
                      <tr
                        key={row.rowIndex}
                        className={
                          st === 'duplicate'
                            ? 'bg-amber-50/40'
                            : st === 'ready_new'
                              ? 'bg-sky-50/40'
                              : st === 'unmatched' || st === 'bad_date'
                                ? 'bg-rose-50/40'
                                : 'hover:bg-slate-50/70'
                        }
                      >
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="font-semibold text-navy-900">
                            {row.parsedDate ? formatDate(row.parsedDate) : 'Invalid'}
                          </div>
                          <div className="text-[10px] text-slate-400">raw: {row.rawDate || '—'}</div>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                          {row.parsedTime ? formatTime12Hour(row.parsedTime) : row.rawTime || '—'}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                          <div>{row.durationMinutes ? `${row.durationMinutes} min` : '—'}</div>
                          {deductBalance && (st === 'ready' || st === 'ready_new') && (
                            <div className="mt-0.5 text-[10px] font-semibold text-amber-700">
                              −{formatClassCount(computeRowDeduction(row, true, deductionMode))} cls
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 max-w-[160px] truncate text-slate-700" title={row.topic}>
                          {row.topic || '—'}
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={row.matchedStudentId ?? ''}
                            onChange={(e) => handleStudentMatchChange(row.rowIndex, e.target.value)}
                            className={`input-field py-1 text-[11px] ${
                              !row.matchedStudentId
                                ? autoCreateStudents && row.cleanedStudentName
                                  ? 'border-sky-300 bg-sky-50/60 text-sky-900 font-medium'
                                  : 'border-rose-300 bg-rose-50/40'
                                : ''
                            }`}
                            aria-label={`Match student for ${row.rawStudentName}`}
                          >
                            <option value="">
                              {autoCreateStudents && row.cleanedStudentName
                                ? `Will create: ${row.cleanedStudentName}`
                                : '-- Unmatched (skip) --'}
                            </option>
                            {sortedStudents.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.full_name}
                              </option>
                            ))}
                          </select>
                          <div className="mt-0.5 truncate text-[10px] text-slate-400" title={row.rawStudentName}>
                            CSV: {row.rawStudentName || '—'}
                            {row.matchConfidence === 'fuzzy' && (
                              <span className="ml-1 font-semibold text-amber-700">(fuzzy)</span>
                            )}
                            {!row.matchedStudentId && autoCreateStudents && row.cleanedStudentName && (
                              <span className="ml-1 font-semibold text-sky-700">
                                ({region.country} · {region.timezone})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <StatusBadge
                            label={
                              st === 'ready'
                                ? 'Ready'
                                : st === 'ready_new'
                                  ? 'Will Create'
                                  : st === 'duplicate'
                                    ? 'Duplicate'
                                    : st === 'bad_date'
                                      ? 'Bad Date'
                                      : 'Unmatched'
                            }
                            tone={
                              st === 'ready'
                                ? 'green'
                                : st === 'ready_new'
                                  ? 'blue'
                                  : st === 'duplicate'
                                    ? 'amber'
                                    : 'red'
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-[11px] text-slate-500">
            {!deductBalance
              ? 'Historical mode: 0 classes will be deducted from student balances.'
              : counts.totalReady === 0
                ? 'Deduction enabled: 0 classes will be deducted (no ready rows yet).'
                : `${formatClassCount(deductionSummary.total)} ${deductionSummary.total <= 1 ? 'class' : 'classes'}${deductionSummary.breakdown ? ` (${deductionSummary.breakdown})` : ''} will be deducted from student balances.`}
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={importing}
              onClick={onClose}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importing || counts.totalReady === 0}
              onClick={() => void handleImport()}
              className="btn-gold"
            >
              {importing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importing…
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Import {counts.totalReady} Class{counts.totalReady === 1 ? '' : 'es'}
                  {autoCreateStudents && pendingNewStudents.size > 0
                    ? ` (+${pendingNewStudents.size} new)`
                    : ''}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
