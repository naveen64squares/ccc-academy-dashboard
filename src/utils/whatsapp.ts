export type ParentSalutation = 'Sir/Mam';

/**
 * Global Coimbatore Chess Centre WhatsApp salutation rule:
 * Always address parents politely as "Sir/Mam" (never print parent names).
 */
export function getParentSalutation(_parentName?: string | null): ParentSalutation {
  return 'Sir/Mam';
}

/**
 * Single source of truth for the WhatsApp payment/renewal reminder message.
 * - Always addresses parents as "Sir/Mam" (never parent names).
 * - Never mentions sending a payment link (parents pay directly into our account).
 * - Asks for screenshot if already paid, or direct payment by today or tomorrow if not.
 */
export function buildRenewalReminderMessage(
  studentName: string,
  planName?: string | null,
  invoiceNumber?: string | null,
): string {
  const cleanPlan = planName?.trim();
  const planPart = cleanPlan ? ` (${cleanPlan})` : '';
  const invoicePart = invoiceNumber?.trim() ? ` (Invoice: ${invoiceNumber.trim()})` : '';
  return `Hi Sir/Mam, Namaste from Coimbatore Chess Centre! Just checking in regarding the renewal fee for ${studentName}${planPart}${invoicePart}. Could you please confirm if the payment has already been made? If already paid, kindly share the transaction screenshot here so we can update your account right away. If not, we kindly request you to make the payment directly to our account by today or tomorrow so upcoming classes continue smoothly. Thank you!`;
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
