export type ParentSalutation = 'Sir/Mam';

/**
 * Global Coimbatore Chess Centre WhatsApp salutation rule:
 * Always address parents politely as "Sir/Mam" (never print parent names).
 */
export function getParentSalutation(_parentName?: string | null): ParentSalutation {
  return 'Sir/Mam';
}

/**
 * Outside green WA button template — quick payment follow-up ONLY.
 * Strictly separate from the Report & Invoice modal template in `src/lib/pdfReports.ts`.
 * - Always addresses parents as "Sir/Mam" (never parent names).
 * - Mentions student name and current status (e.g., pending / urgent renewal).
 * - Asks if payment is already made and requests transaction details / screenshot.
 */
export function buildRenewalReminderMessage(
  studentName: string,
  planName?: string | null,
  invoiceNumber?: string | null,
  statusLabel?: string | null,
): string {
  const cleanPlan = planName?.trim();
  const planPart = cleanPlan ? ` (${cleanPlan})` : '';
  const invoicePart = invoiceNumber?.trim() ? ` (Invoice: ${invoiceNumber.trim()})` : '';
  const cleanStatus = statusLabel?.trim() || 'pending renewal';
  return `Hi Sir/Mam, Namaste from Coimbatore Chess Centre! This is a quick payment follow-up regarding ${studentName}${planPart}${invoicePart} — status: ${cleanStatus}. Have you made the payment already? If yes, kindly share the transaction details / screenshot so we can update our records. Thank you!`;
}

export interface NormalizedPhoneEntry {
  display: string;
  waDigits: string;
  isPrimary: boolean;
}

/**
 * Combines a student's primary phone with all alternate phone fields,
 * splitting on commas, semicolons, slashes, newlines, or whitespace-separated
 * full numbers. Deduplicates and formats each number for WhatsApp (`wa.me`).
 */
export function getAllStudentPhones(student: {
  phone?: string | null;
  alt_phone_1?: string | null;
  alt_phone_2?: string | null;
}): NormalizedPhoneEntry[] {
  const sources: Array<{ value: string | null | undefined; isPrimary: boolean }> = [
    { value: student.phone, isPrimary: true },
    { value: student.alt_phone_1, isPrimary: false },
    { value: student.alt_phone_2, isPrimary: false },
  ];

  const seen = new Set<string>();
  const results: NormalizedPhoneEntry[] = [];

  for (const src of sources) {
    const raw = String(src.value ?? '').trim();
    if (!raw) continue;

    const chunks = raw
      .split(/[,;/\n]+/)
      .flatMap((chunk) => {
        const trimmed = chunk.trim();
        if (!trimmed) return [];
        const wsTokens = trimmed.split(/\s+/).filter(Boolean);
        if (wsTokens.length > 1 && wsTokens.every((t) => t.replace(/\D/g, '').length >= 7)) {
          return wsTokens;
        }
        return [trimmed];
      });

    for (const part of chunks) {
      const hasLeadingPlus = part.trim().startsWith('+');
      const digits = part.replace(/\D/g, '');
      if (digits.length < 7) continue;

      const waDigits = digits.length === 10 ? `91${digits}` : digits;
      if (seen.has(waDigits)) continue;
      seen.add(waDigits);

      results.push({
        display: hasLeadingPlus ? `+${digits}` : digits,
        waDigits,
        isPrimary: src.isPrimary && results.length === 0,
      });
    }
  }

  return results;
}
