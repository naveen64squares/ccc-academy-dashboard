import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
} from 'lucide-react';
import { Modal } from './Modal';
import { StatusBadge } from './StatusBadge';
import {
  parsePawnBatchCsv,
  type PawnCsvParseResult,
} from '../lib/pawnBatchCsvParser';
import { supabase } from '../lib/supabase';
import type { PawnBatchPayment, PawnBatchStudent } from '../types/database';

interface ImportPawnCsvModalProps {
  open: boolean;
  isLiveMode: boolean;
  existingStudents: PawnBatchStudent[];
  onClose: () => void;
  onImported: (
    summary: string,
    demoData?: { students: PawnBatchStudent[]; payments: PawnBatchPayment[] },
  ) => void;
}

const STUDENT_CHUNK_SIZE = 100;
const PAYMENT_CHUNK_SIZE = 400;

function makeStudentKey(name: string, batch?: string | null): string {
  return `${name.trim().toLowerCase().replace(/\s+/g, ' ')}||${(batch ?? '').trim().toLowerCase()}`;
}

export function ImportPawnCsvModal({
  open,
  isLiveMode,
  existingStudents,
  onClose,
  onImported,
}: ImportPawnCsvModalProps) {
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<PawnCsvParseResult | null>(null);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFileName('');
    setParsed(null);
    setReplaceExisting(false);
    setImporting(false);
    setProgressText('');
    setError(null);
  }, [open]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      const result = parsePawnBatchCsv(content);
      setParsed(result);
      if (result.students.length === 0) {
        setError('No student rows were found in the selected CSV file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const previewRows = useMemo(() => {
    if (!parsed) return [];
    const activeSample = parsed.students.filter((s) => s.status === 'active').slice(0, 10);
    const inactiveSample = parsed.students.filter((s) => s.status === 'inactive').slice(0, 5);
    return [...activeSample, ...inactiveSample];
  }, [parsed]);

  const previewMonths = useMemo(() => parsed?.monthLabels.slice(0, 2) ?? [], [parsed]);

  const handleImport = async () => {
    if (!parsed || parsed.students.length === 0) return;
    setError(null);
    setImporting(true);

    try {
      if (!isLiveMode || !supabase) {
        // Demo mode: save cleanly in memory / localStorage via parent callback
        const now = new Date().toISOString();
        const demoStudents: PawnBatchStudent[] = parsed.students.map((row, idx) => ({
          id: `pawn-demo-${idx + 1}-${Date.now()}`,
          student_name: row.student_name,
          parent_name: row.parent_name,
          location: row.location,
          batch_label: row.batch_label,
          cutoff_date: row.cutoff_date,
          phone: row.phone,
          alt_phone_1: row.alt_phone_1,
          alt_phone_2: row.alt_phone_2,
          status: row.status,
          sort_order: row.sort_order,
          created_at: now,
          updated_at: now,
        }));
        const demoPayments: PawnBatchPayment[] = [];
        parsed.students.forEach((row, idx) => {
          const stuId = demoStudents[idx].id;
          for (const p of row.payments) {
            demoPayments.push({
              id: `pawnpay-${stuId}-${p.month_label}`,
              pawn_student_id: stuId,
              month_label: p.month_label,
              payment_text: p.payment_text,
              amount: p.amount,
              paid_date: p.paid_date,
              created_at: now,
              updated_at: now,
            });
          }
        });
        setImporting(false);
        onImported(
          `Demo Mode: Imported ${parsed.activeCount} active + ${parsed.inactiveCount} inactive students and ${demoPayments.length.toLocaleString('en-IN')} payment entries.`,
          { students: demoStudents, payments: demoPayments },
        );
        onClose();
        return;
      }

      const client = supabase;

      // 1. Optional clean replace (deletes cascade to pawn_batch_payments)
      if (replaceExisting) {
        setProgressText('Clearing existing Pawn Batch records…');
        const { error: delErr } = await client
          .from('pawn_batch_students')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        if (delErr) {
          throw new Error(`Failed to clear existing records: ${delErr.message}`);
        }
      }

      // 2. Build map of existing students if merging (avoid creating duplicates on re-import)
      const existingByKey = new Map<string, string>();
      if (!replaceExisting) {
        for (const s of existingStudents) {
          existingByKey.set(makeStudentKey(s.student_name, s.batch_label), s.id);
        }
      }

      const studentIdBySortOrder = new Map<number, string>();
      const studentsToInsert: Array<{
        sort_order: number;
        payload: Record<string, unknown>;
      }> = [];
      let updatedCount = 0;

      for (const row of parsed.students) {
        const key = makeStudentKey(row.student_name, row.batch_label);
        const existingId = !replaceExisting ? existingByKey.get(key) : undefined;
        if (existingId) {
          studentIdBySortOrder.set(row.sort_order, existingId);
          // Update metadata in place so re-imports keep info fresh
          const { error: updErr } = await client
            .from('pawn_batch_students')
            .update({
              parent_name: row.parent_name,
              location: row.location,
              cutoff_date: row.cutoff_date,
              phone: row.phone,
              alt_phone_1: row.alt_phone_1,
              alt_phone_2: row.alt_phone_2,
              status: row.status,
              sort_order: row.sort_order,
            })
            .eq('id', existingId);
          if (updErr) {
            throw new Error(`Failed updating "${row.student_name}": ${updErr.message}`);
          }
          updatedCount++;
        } else {
          studentsToInsert.push({
            sort_order: row.sort_order,
            payload: {
              student_name: row.student_name,
              parent_name: row.parent_name,
              location: row.location,
              batch_label: row.batch_label,
              cutoff_date: row.cutoff_date,
              phone: row.phone,
              alt_phone_1: row.alt_phone_1,
              alt_phone_2: row.alt_phone_2,
              status: row.status,
              sort_order: row.sort_order,
            },
          });
        }
      }

      // 3. Insert new students in chunks
      let insertedStudentsCount = 0;
      for (let i = 0; i < studentsToInsert.length; i += STUDENT_CHUNK_SIZE) {
        const chunk = studentsToInsert.slice(i, i + STUDENT_CHUNK_SIZE);
        setProgressText(
          `Importing students ${Math.min(i + chunk.length, studentsToInsert.length)} / ${studentsToInsert.length}…`,
        );
        const { data, error: insErr } = await client
          .from('pawn_batch_students')
          .insert(chunk.map((c) => c.payload))
          .select('id, sort_order');

        if (insErr) {
          throw new Error(`Failed inserting students batch: ${insErr.message}`);
        }

        const returned = (data ?? []) as Array<{ id: string; sort_order: number | null }>;
        returned.forEach((rec, idx) => {
          const orderKey = rec.sort_order ?? chunk[idx]?.sort_order;
          if (orderKey !== undefined) {
            studentIdBySortOrder.set(orderKey, rec.id);
          }
        });
        insertedStudentsCount += returned.length;
      }

      // 4. Build deduplicated payment upsert rows
      const paymentPayload: Array<{
        pawn_student_id: string;
        month_label: string;
        payment_text: string;
        amount: number | null;
        paid_date: string | null;
      }> = [];
      const seenPaymentKeys = new Set<string>();

      for (const row of parsed.students) {
        const stuId = studentIdBySortOrder.get(row.sort_order);
        if (!stuId) continue;
        for (const p of row.payments) {
          const dedupKey = `${stuId}||${p.month_label}`;
          if (seenPaymentKeys.has(dedupKey)) continue;
          seenPaymentKeys.add(dedupKey);
          paymentPayload.push({
            pawn_student_id: stuId,
            month_label: p.month_label,
            payment_text: p.payment_text,
            amount: p.amount,
            paid_date: p.paid_date,
          });
        }
      }

      // 5. Upsert payments in chunks on (pawn_student_id, month_label)
      for (let i = 0; i < paymentPayload.length; i += PAYMENT_CHUNK_SIZE) {
        const chunk = paymentPayload.slice(i, i + PAYMENT_CHUNK_SIZE);
        setProgressText(
          `Importing payment history ${Math.min(i + chunk.length, paymentPayload.length).toLocaleString('en-IN')} / ${paymentPayload.length.toLocaleString('en-IN')}…`,
        );
        const { error: payErr } = await client
          .from('pawn_batch_payments')
          .upsert(chunk, { onConflict: 'pawn_student_id,month_label' });

        if (payErr) {
          throw new Error(`Failed importing payments batch: ${payErr.message}`);
        }
      }

      setImporting(false);
      setProgressText('');
      const parts: string[] = [];
      if (insertedStudentsCount > 0) parts.push(`added ${insertedStudentsCount} students`);
      if (updatedCount > 0) parts.push(`updated ${updatedCount} existing students`);
      parts.push(`synced ${paymentPayload.length.toLocaleString('en-IN')} monthly payment entries`);
      onImported(`Import complete: ${parts.join(', ')}.`);
      onClose();
    } catch (err) {
      setImporting(false);
      setProgressText('');
      setError(err instanceof Error ? err.message : 'Unexpected import error.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!importing) onClose();
      }}
      title="Import Pawn CSV"
      subtitle="Upload CCC Batches - Payment Details.csv. Keeps data strictly inside Pawn Batch Students (never touches main Students, Batches, or Attendance)."
      size="lg"
    >
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-semibold text-navy-900 shadow-sm hover:bg-slate-50">
            <Upload className="h-4 w-4 text-gold-600" />
            <span>{fileName ? `Change CSV (${fileName})` : 'Choose .csv File'}</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              disabled={importing}
              className="hidden"
            />
          </label>

          {existingStudents.length > 0 && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                disabled={importing}
                className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-gold-500"
              />
              <span>Clear existing Pawn Batch records before importing</span>
            </label>
          )}
        </div>

        {!parsed ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-slate-500">
            <FileSpreadsheet className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            <p className="font-semibold text-navy-900">Select CCC Batches - Payment Details.csv</p>
            <p className="mt-1 text-[11px] text-slate-400">
              Skips the first 2 blank rows, uses Row 3 as headers, imports rows before &ldquo;Taking
              break&rdquo; as Active and rows after it as Inactive, plus all monthly columns.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                <p className="text-[10px] font-semibold uppercase text-emerald-700">Active</p>
                <p className="mt-1 text-xl font-bold text-emerald-900">{parsed.activeCount}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-500">Inactive (Break)</p>
                <p className="mt-1 text-xl font-bold text-navy-900">{parsed.inactiveCount}</p>
              </div>
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
                <p className="text-[10px] font-semibold uppercase text-sky-700">Month Columns</p>
                <p className="mt-1 text-xl font-bold text-sky-900">{parsed.monthLabels.length}</p>
                {parsed.monthLabels.length > 0 && (
                  <p className="truncate text-[10px] text-sky-700 mt-0.5">
                    {parsed.monthLabels[0]} → {parsed.monthLabels[parsed.monthLabels.length - 1]}
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                <p className="text-[10px] font-semibold uppercase text-amber-700">Payment Entries</p>
                <p className="mt-1 text-xl font-bold text-amber-900">
                  {parsed.paymentCellCount.toLocaleString('en-IN')}
                </p>
                <p className="text-[10px] text-amber-700 mt-0.5">Header row #{parsed.headerRowNumber}</p>
              </div>
            </div>

            {parsed.warnings.length > 0 && (
              <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                {parsed.warnings.map((w, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="bg-slate-50 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                Preview (first 10 Active + first 5 Inactive rows)
              </div>
              <div className="max-h-64 overflow-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-2.5 py-2">#</th>
                      <th className="px-2.5 py-2">Student</th>
                      <th className="px-2.5 py-2">Parent</th>
                      <th className="px-2.5 py-2">Batch</th>
                      <th className="px-2.5 py-2">Cutoff</th>
                      <th className="px-2.5 py-2">Phone</th>
                      <th className="px-2.5 py-2">Status</th>
                      {previewMonths.map((m) => (
                        <th key={m} className="px-2.5 py-2 whitespace-nowrap">
                          {m}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.map((row) => {
                      const payMap = new Map(row.payments.map((p) => [p.month_label, p.payment_text]));
                      return (
                        <tr
                          key={row.sort_order}
                          className={row.status === 'inactive' ? 'bg-slate-50/70' : ''}
                        >
                          <td className="px-2.5 py-1.5 text-slate-400">{row.sort_order}</td>
                          <td className="px-2.5 py-1.5 font-semibold text-navy-900 whitespace-nowrap">
                            {row.student_name}
                          </td>
                          <td className="px-2.5 py-1.5 text-slate-600 whitespace-nowrap">
                            {row.parent_name ?? '—'}
                          </td>
                          <td className="px-2.5 py-1.5 text-slate-700 whitespace-nowrap">
                            {row.batch_label ?? '—'}
                          </td>
                          <td className="px-2.5 py-1.5 text-slate-600 whitespace-nowrap">
                            {row.cutoff_date ?? '—'}
                          </td>
                          <td className="px-2.5 py-1.5 text-slate-600 whitespace-nowrap">
                            {row.phone ?? '—'}
                          </td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            <StatusBadge
                              label={row.status === 'active' ? 'Active' : 'Inactive'}
                              tone={row.status === 'active' ? 'green' : 'slate'}
                            />
                          </td>
                          {previewMonths.map((m) => (
                            <td key={m} className="px-2.5 py-1.5 text-slate-600 whitespace-nowrap">
                              {payMap.get(m) ?? '—'}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {importing && progressText && (
          <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sky-900 font-medium">
            <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
            <span>{progressText}</span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-rose-800 font-medium">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-3">
          <button type="button" disabled={importing} onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || !parsed || parsed.students.length === 0}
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
                Import {parsed ? `${parsed.students.length} Students` : 'CSV'}
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
}
