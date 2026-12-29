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
