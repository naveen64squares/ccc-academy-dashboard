import type { PawnBatchStatus } from '../types/database';
import {
  getAllStudentPhones,
  getParentSalutation,
  type NormalizedPhoneEntry,
} from '../utils/whatsapp';

export { getAllStudentPhones, getParentSalutation, type NormalizedPhoneEntry };

export interface ParsedPawnPaymentCell {
  month_label: string;
  payment_text: string;
  amount: number | null;
  paid_date: string | null;
}

export interface ParsedPawnStudentRow {
  rowNumber: number; // 1-based Excel row number
  student_name: string;
  parent_name: string | null;
  location: string | null;
  batch_label: string | null;
  cutoff_date: string | null;
  phone: string | null;
  alt_phone_1: string | null;
  alt_phone_2: string | null;
  status: PawnBatchStatus;
  sort_order: number;
  payments: ParsedPawnPaymentCell[];
}

export interface PawnCsvParseResult {
  headerRowNumber: number; // 1-based
  monthLabels: string[];
  students: ParsedPawnStudentRow[];
  activeCount: number;
  inactiveCount: number;
  paymentCellCount: number;
  foundTakingBreakMarker: boolean;
  warnings: string[];
}

const MONTH_NAME_MAP: Record<string, { index: number; full: string }> = {
  jan: { index: 0, full: 'January' },
  january: { index: 0, full: 'January' },
  feb: { index: 1, full: 'February' },
  february: { index: 1, full: 'February' },
  mar: { index: 2, full: 'March' },
  march: { index: 2, full: 'March' },
  apr: { index: 3, full: 'April' },
  april: { index: 3, full: 'April' },
  may: { index: 4, full: 'May' },
  jun: { index: 5, full: 'June' },
  june: { index: 5, full: 'June' },
  jul: { index: 6, full: 'July' },
  july: { index: 6, full: 'July' },
  aug: { index: 7, full: 'August' },
  august: { index: 7, full: 'August' },
  sep: { index: 8, full: 'September' },
  sept: { index: 8, full: 'September' },
  september: { index: 8, full: 'September' },
  oct: { index: 9, full: 'October' },
  october: { index: 9, full: 'October' },
  nov: { index: 10, full: 'November' },
  november: { index: 10, full: 'November' },
  dec: { index: 11, full: 'December' },
  december: { index: 11, full: 'December' },
};

/**
 * RFC-4180 CSV parser that PRESERVES blank rows so row indices align
 * with Excel sheet row numbers (e.g., blank rows 1-2, header row 3).
 */
export function parseRfc4180CsvWithBlanks(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.length > 1 || row[0] !== '') {
    rows.push(row);
  }
  return rows;
}

function normHeader(value: string | undefined): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Matches headers like "December 2026", "Dec 2026", "Dec-26", "July 2021", "Sept'25".
 * Returns canonical "Month YYYY" label or null if not a month header.
 */
export function parseMonthHeader(raw: string | undefined): { label: string; sortKey: number } | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;

  const match = s.match(/^([A-Za-z]+)[\s\-',./]+(\d{2,4})$/);
  if (!match) return null;

  const monInfo = MONTH_NAME_MAP[match[1].toLowerCase()];
  if (!monInfo) return null;

  let year = Number(match[2]);
  if (!Number.isFinite(year)) return null;
  if (year < 100) year += 2000;
  if (year < 2015 || year > 2050) return null;

  return {
    label: `${monInfo.full} ${year}`,
    sortKey: year * 100 + monInfo.index,
  };
}

export function sortMonthLabelsDesc(labels: string[]): string[] {
  return [...new Set(labels)].sort((a, b) => {
    const pa = parseMonthHeader(a);
    const pb = parseMonthHeader(b);
    if (pa && pb) return pb.sortKey - pa.sortKey;
    if (pa) return -1;
    if (pb) return 1;
    return a.localeCompare(b);
  });
}

export function sortBatchLabels(labels: string[]): string[] {
  const rank = (label: string) => {
    const l = label.toLowerCase();
    if (l.startsWith('pawn')) return 1;
    if (l.startsWith('knight')) return 2;
    if (l.startsWith('bishop')) return 3;
    if (l.startsWith('rook')) return 4;
    if (l.startsWith('queen')) return 5;
    if (l.startsWith('king')) return 6;
    return 99;
  };
  return [...new Set(labels.filter(Boolean))].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  });
}

/**
 * Extracts optional numeric amount & date string from raw Excel entries like:
 * - "1500(02.12.2026)" -> amount: 1500, paid_date: "02.12.2026"
 * - "₹1,500 (2/12/26)" -> amount: 1500, paid_date: "2/12/26"
 * - "2nd Reminder sent" -> amount: null, paid_date: null
 * - "paid?" -> amount: null, paid_date: null
 * - "break" -> amount: null, paid_date: null
 */
export function parsePawnPaymentText(raw: string | null | undefined): {
  payment_text: string | null;
  amount: number | null;
  paid_date: string | null;
} {
  const text = String(raw ?? '').trim();
  if (!text) return { payment_text: null, amount: null, paid_date: null };

  // Extract date inside parentheses or standalone dd.mm.yyyy / dd/mm/yy
  let paidDate: string | null = null;
  const parenDate = text.match(/\(([^)]*\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?[^)]*)\)/);
  if (parenDate) {
    paidDate = parenDate[1].trim();
  } else {
    const inlineDate = text.match(/\b(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})\b/);
    if (inlineDate) {
      paidDate = inlineDate[1].trim();
    }
  }

  // Extract payment amount (ignore ordinals like "1st", "2nd", "3rd", and ignore dates)
  let amount: number | null = null;
  const cleanedForAmount = text
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ')
    .replace(/\b\d+(?:st|nd|rd|th)\b/gi, ' ')
    .replace(/(?:₹|rs\.?|inr)\s*/gi, ' ')
    .replace(/,/g, '');

  const amtMatch = cleanedForAmount.match(/(?:^|\s)(\d+(?:\.\d{1,2})?)(?:\s*\/-|\s|$)/);
  if (amtMatch) {
    const parsed = Number(amtMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0 && parsed < 1000000) {
      amount = parsed;
    }
  }

  return {
    payment_text: text,
    amount,
    paid_date: paidDate,
  };
}

export type PawnPaymentStatusCategory =
  | 'paid'
  | 'unpaid'
  | 'reminder'
  | 'reminder_2nd'
  | 'break';

export function classifyPawnPaymentStatus(
  text: string | null | undefined,
): PawnPaymentStatusCategory {
  const raw = String(text ?? '').trim();
  if (!raw) return 'unpaid';
  const low = raw.toLowerCase();

  if (
    /\b(?:break|taking\s+break|not\s+picking|no\s+response|not\s+answering|did\s*n'?t\s+pick|paused|left|discontinued|stopped|inactive|drop(?:ped)?)\b/.test(
      low,
    )
  ) {
    return 'break';
  }

  if (/(?:2nd|second|3rd|third|final)\s*reminder/.test(low)) {
    return 'reminder_2nd';
  }

  if (/reminder(?:\s+sent)?|\breminded\b/.test(low)) {
    return 'reminder';
  }

  // Treat "paid?" (case-insensitive) as already paid for reminders & queues
  if (/\bpaid\s*\?/i.test(raw) && !/\bnot\s+paid\b/i.test(raw)) {
    return 'paid';
  }

  if (
    raw.includes('?') ||
    /\b(?:not\s+paid|unpaid|pending|overdue|due|yet\s+to\s+pay|follow\s*up|asked)\b/.test(low)
  ) {
    return 'unpaid';
  }

  const parsed = parsePawnPaymentText(raw);
  if (parsed.amount !== null || /\bpaid\b/.test(low)) {
    return 'paid';
  }

  return 'unpaid';
}

export const PAWN_PAYMENT_STATUS_META: Record<
  PawnPaymentStatusCategory,
  { label: string; filterLabel: string; tone: 'green' | 'amber' | 'red' | 'slate' | 'blue' }
> = {
  paid: { label: 'Paid', filterLabel: 'Paid', tone: 'green' },
  unpaid: { label: 'Pending', filterLabel: 'Unpaid / Pending (paid? or blank)', tone: 'slate' },
  reminder: { label: 'Reminder Sent', filterLabel: 'Reminder Sent', tone: 'amber' },
  reminder_2nd: { label: '2nd Reminder Sent', filterLabel: '2nd Reminder Sent', tone: 'red' },
  break: { label: 'Break / Not Picking', filterLabel: 'Break / Not Picking', tone: 'slate' },
};

const FULL_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function getNextMonthLabel(monthLabel: string): string {
  const parsed = parseMonthHeader(monthLabel);
  if (!parsed) return 'January 2027';
  const year = Math.floor(parsed.sortKey / 100);
  const monthIdx = parsed.sortKey % 100;
  if (monthIdx === 11) {
    return `January ${year + 1}`;
  }
  return `${FULL_MONTH_NAMES[monthIdx + 1]} ${year}`;
}

function resolveBillingMonthLabel(rawMonth?: string | null): {
  billingMonth: string;
  monthName: string;
} {
  const parsed = parseMonthHeader(rawMonth ?? undefined);
  if (parsed) {
    const monthIdx = parsed.sortKey % 100;
    const monthName = FULL_MONTH_NAMES[monthIdx] ?? parsed.label.split(' ')[0];
    return { billingMonth: parsed.label, monthName };
  }
  const now = new Date();
  const monthName = FULL_MONTH_NAMES[now.getMonth()] ?? 'January';
  return { billingMonth: `${monthName} ${now.getFullYear()}`, monthName };
}

/**
 * Dedicated Pawn Batch ONLY WhatsApp reminder templates.
 * Does NOT reuse `buildRenewalReminderMessage` (non-Pawn Batch students) or
 * `buildCompletionReportInvoiceMessage` (Report & Invoice modal).
 *
 * - Step 1 (1st reminder / general billing month reminder): asks parent to pay
 *   for the billing month on the 7th (omits Fee parentheses when no amount is provided).
 * - Step 2 OR 7th of the month: final-day / last-date reminder asking for screenshot
 *   if already paid.
 */
export function buildPawnBatchReminderMessage(
  studentName: string,
  billingMonthRaw?: string | null,
  step: 1 | 2 = 1,
  feeAmount?: string | number | null,
): string {
  const { billingMonth, monthName } = resolveBillingMonthLabel(billingMonthRaw);
  const useFinalDayTemplate = step === 2 || new Date().getDate() === 7;

  if (useFinalDayTemplate) {
    return `Hi Sir/Mam, kind reminder from Coimbatore Chess Centre! Today (7th ${monthName}) is the last date for making the payment for ${studentName} for the month of ${billingMonth}. If you have already paid, kindly share the transaction details / screenshot so we can update our records. Thank you!`;
  }

  const cleanFee =
    feeAmount !== null && feeAmount !== undefined && String(feeAmount).trim() !== ''
      ? String(feeAmount).trim()
      : '';
  const feePart = cleanFee ? ` (Fee: ${cleanFee})` : '';
  return `Hi Sir/Mam, Namaste from Coimbatore Chess Centre! Hope ${studentName}'s classes are going well. Kindly make the payment for the month of ${billingMonth}${feePart}. The fee has to be paid on the 7th of ${monthName}. Thank you!`;
}

export function buildPawnReminderWhatsAppUrl(
  phone: string | null | undefined,
  studentName: string,
  _parentName: string | null | undefined,
  monthYear: string,
  step: 1 | 2,
  feeAmount?: string | number | null,
): string | null {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length < 7) return null;
  const normalizedDigits = digits.length === 10 ? `91${digits}` : digits;

  const msg = buildPawnBatchReminderMessage(studentName, monthYear, step, feeAmount);
  return `https://wa.me/${normalizedDigits}?text=${encodeURIComponent(msg)}`;
}

export function getPawnCellTone(text: string | null | undefined): string {
  const raw = String(text ?? '').trim();
  if (!raw) return 'bg-white text-slate-400 hover:bg-slate-50';
  const low = raw.toLowerCase();

  if (/\b(?:break|taking break|not picking|paused|left|discontinued|stopped|inactive)\b/.test(low)) {
    return 'bg-slate-100 text-slate-600 hover:bg-slate-200/70';
  }
  if (/(?:2nd|second|3rd|third|final)\s*reminder|\b(?:not paid|unpaid|overdue|pending fee)\b/.test(low)) {
    return 'bg-rose-50 text-rose-800 hover:bg-rose-100/80 font-medium';
  }
  if (raw.includes('?') || /\b(?:reminder|follow\s*up|pending|due|asked)\b/.test(low)) {
    return 'bg-amber-50 text-amber-900 hover:bg-amber-100/80 font-medium';
  }

  const parsed = parsePawnPaymentText(raw);
  if (parsed.amount !== null || /\bpaid\b/.test(low)) {
    return 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100/70 font-medium';
  }

  return 'bg-sky-50/70 text-sky-900 hover:bg-sky-100/70';
}

export function buildPawnWhatsAppUrl(
  phone: string | null | undefined,
  studentName: string,
  batchLabel?: string | null,
  _parentName?: string | null,
  billingMonth?: string | null,
  feeAmount?: string | number | null,
): string | null {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length < 7) return null;
  const normalizedDigits = digits.length === 10 ? `91${digits}` : digits;
  const resolvedMonth =
    billingMonth?.trim() ||
    (parseMonthHeader(batchLabel ?? undefined) ? batchLabel : undefined);
  const msg = buildPawnBatchReminderMessage(
    studentName,
    resolvedMonth,
    new Date().getDate() === 7 ? 2 : 1,
    feeAmount,
  );
  return `https://wa.me/${normalizedDigits}?text=${encodeURIComponent(msg)}`;
}

export function parsePawnBatchCsv(text: string): PawnCsvParseResult {
  const warnings: string[] = [];
  const allRows = parseRfc4180CsvWithBlanks(text);

  if (allRows.length === 0) {
    return {
      headerRowNumber: 0,
      monthLabels: [],
      students: [],
      activeCount: 0,
      inactiveCount: 0,
      paymentCellCount: 0,
      foundTakingBreakMarker: false,
      warnings: ['CSV file is empty.'],
    };
  }

  // Row 3 (index 2) is the expected header row after 2 blank rows.
  // Fallback: scan first 10 rows for a row containing "student" or "name".
  let headerIdx = 2;
  const looksLikeHeader = (r: string[] | undefined) =>
    Boolean(
      r &&
        r.some((c) => {
          const n = normHeader(c);
          return n === 'student name' || n === 'student' || n === 'name' || n === 'batch';
        }),
    );

  if (!looksLikeHeader(allRows[headerIdx])) {
    const found = allRows.slice(0, 10).findIndex((r) => looksLikeHeader(r));
    if (found >= 0) {
      headerIdx = found;
      if (found !== 2) {
        warnings.push(`Detected header at row ${found + 1} instead of row 3.`);
      }
    } else {
      headerIdx = allRows.findIndex((r) => r.some((c) => c !== ''));
      if (headerIdx < 0) headerIdx = 0;
      warnings.push(`Could not auto-detect standard header names; using row ${headerIdx + 1}.`);
    }
  }

  const headerRow = allRows[headerIdx] ?? [];

  // Map fixed student info columns + dynamic month columns
  let studentCol = -1;
  let parentCol = -1;
  let locationCol = -1;
  let batchCol = -1;
  let cutoffCol = -1;
  let phoneCol = -1;
  let altPhone1Col = -1;
  let altPhone2Col = -1;
  const monthColumns: Array<{ colIndex: number; label: string }> = [];

  headerRow.forEach((rawCell, idx) => {
    const parsedMonth = parseMonthHeader(rawCell);
    if (parsedMonth) {
      monthColumns.push({ colIndex: idx, label: parsedMonth.label });
      return;
    }

    const h = normHeader(rawCell);
    if (!h) return;

    if (studentCol < 0 && (h === 'student name' || h === 'student' || h === 'name' || h.includes('student name'))) {
      studentCol = idx;
    } else if (parentCol < 0 && (h.includes('parent') || h.includes('father') || h.includes('mother') || h.includes('guardian'))) {
      parentCol = idx;
    } else if (locationCol < 0 && (h.includes('location') || h.includes('city') || h.includes('place') || h.includes('address'))) {
      locationCol = idx;
    } else if (batchCol < 0 && (h === 'batch' || h.includes('batch'))) {
      batchCol = idx;
    } else if (cutoffCol < 0 && (h.includes('cutoff') || h.includes('cut off') || h.includes('due date') || h.includes('fee date') || h === 'date')) {
      cutoffCol = idx;
    } else if (
      h.includes('alt') ||
      h.includes('alternate') ||
      h.includes('secondary') ||
      h === 'phone 2' ||
      h === 'phone2' ||
      h === 'contact 2' ||
      h === 'number 2'
    ) {
      if (altPhone1Col < 0) altPhone1Col = idx;
      else if (altPhone2Col < 0) altPhone2Col = idx;
    } else if (
      phoneCol < 0 &&
      (h.includes('phone') || h.includes('mobile') || h.includes('whatsapp') || h.includes('contact') || h === 'number' || h === 'no' && idx > 1)
    ) {
      phoneCol = idx;
    } else if (phoneCol >= 0 && (h.includes('phone') || h.includes('mobile') || h.includes('number'))) {
      if (altPhone1Col < 0) altPhone1Col = idx;
      else if (altPhone2Col < 0) altPhone2Col = idx;
    }
  });

  // Positional fallback for unnamed alt phone columns immediately after Phone and before first month column
  const firstMonthCol = monthColumns.length > 0 ? Math.min(...monthColumns.map((m) => m.colIndex)) : headerRow.length;
  if (phoneCol >= 0) {
    for (let idx = phoneCol + 1; idx < firstMonthCol; idx++) {
      if (
        idx === studentCol ||
        idx === parentCol ||
        idx === locationCol ||
        idx === batchCol ||
        idx === cutoffCol ||
        idx === altPhone1Col ||
        idx === altPhone2Col
      ) {
        continue;
      }
      if (!headerRow[idx]?.trim()) {
        if (altPhone1Col < 0) altPhone1Col = idx;
        else if (altPhone2Col < 0) altPhone2Col = idx;
      }
    }
  }

  if (studentCol < 0) {
    // Fallback to column B (index 1) if A is "No"
    studentCol = 1;
    warnings.push('Could not find a "Student Name" header column; defaulting to Column B.');
  }

  const orderedMonthLabels = sortMonthLabelsDesc(monthColumns.map((m) => m.label));

  const students: ParsedPawnStudentRow[] = [];
  let inInactiveSection = false;
  let foundTakingBreakMarker = false;
  let sortCounter = 0;
  let paymentCellCount = 0;

  for (let rIdx = headerIdx + 1; rIdx < allRows.length; rIdx++) {
    const row = allRows[rIdx] ?? [];

    // Check for "Taking break" section divider anywhere in the row
    const hasTakingBreak = row.some((cell) => /taking\s+break/i.test(cell));
    if (hasTakingBreak) {
      inInactiveSection = true;
      foundTakingBreakMarker = true;
      continue;
    }

    // Ignore completely blank rows
    if (!row.some((cell) => cell.trim() !== '')) continue;

    const studentName = (row[studentCol] ?? '').trim();
    if (!studentName) continue;

    // Skip repeated header lines or summary rows
    const normName = normHeader(studentName);
    if (normName === 'student name' || normName === 'student' || normName === 'name' || normName === 'total') {
      continue;
    }

    const payments: ParsedPawnPaymentCell[] = [];
    for (const mc of monthColumns) {
      const rawPay = (row[mc.colIndex] ?? '').trim();
      if (!rawPay) continue;
      const parsed = parsePawnPaymentText(rawPay);
      if (parsed.payment_text) {
        payments.push({
          month_label: mc.label,
          payment_text: parsed.payment_text,
          amount: parsed.amount,
          paid_date: parsed.paid_date,
        });
        paymentCellCount++;
      }
    }

    sortCounter++;
    students.push({
      rowNumber: rIdx + 1,
      student_name: studentName,
      parent_name: parentCol >= 0 ? row[parentCol]?.trim() || null : null,
      location: locationCol >= 0 ? row[locationCol]?.trim() || null : null,
      batch_label: batchCol >= 0 ? row[batchCol]?.trim() || null : null,
      cutoff_date: cutoffCol >= 0 ? row[cutoffCol]?.trim() || null : null,
      phone: phoneCol >= 0 ? row[phoneCol]?.trim() || null : null,
      alt_phone_1: altPhone1Col >= 0 ? row[altPhone1Col]?.trim() || null : null,
      alt_phone_2: altPhone2Col >= 0 ? row[altPhone2Col]?.trim() || null : null,
      status: inInactiveSection ? 'inactive' : 'active',
      sort_order: sortCounter,
      payments,
    });
  }

  if (!foundTakingBreakMarker && students.length > 0) {
    warnings.push('No "Taking break" divider row was found — all rows are marked as Active.');
  }
  if (monthColumns.length === 0) {
    warnings.push('No monthly payment columns (e.g., "December 2026") were detected in the header row.');
  }

  const activeCount = students.filter((s) => s.status === 'active').length;
  const inactiveCount = students.length - activeCount;

  return {
    headerRowNumber: headerIdx + 1,
    monthLabels: orderedMonthLabels,
    students,
    activeCount,
    inactiveCount,
    paymentCellCount,
    foundTakingBreakMarker,
    warnings,
  };
}
