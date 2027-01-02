import type {
  AttendanceStatus,
  ClassType,
  CurrencyCode,
  HomeworkStatus,
  LeadStage,
  PaymentMode,
  PaymentStatus,
  StudentStatus,
  UserRole,
} from '../types/database';
import { buildRenewalReminderMessage, getParentSalutation } from '../utils/whatsapp';

export const CURRENCY_TO_INR: Record<CurrencyCode, number> = {
  INR: 1,
  USD: 84,
  GBP: 107,
  EUR: 91,
  SGD: 63,
  AED: 23,
};

export const SUPPORTED_CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'GBP', 'EUR', 'AED', 'SGD'];

export function formatCurrency(amount: number, currency: CurrencyCode = 'INR'): string {
  const locales: Record<CurrencyCode, string> = {
    INR: 'en-IN',
    USD: 'en-US',
    GBP: 'en-GB',
    EUR: 'de-DE',
    SGD: 'en-SG',
    AED: 'en-AE',
  };
  return new Intl.NumberFormat(locales[currency], {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'INR' ? 0 : 2,
  }).format(amount);
}

export function formatINRCompact(amount: number): string {
  if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(2)}Cr`;
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(2)}L`;
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}k`;
  return `₹${amount.toFixed(0)}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTime12Hour(time: string | null | undefined): string {
  if (!time) return '—';
  const match = time.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return time;
  const hour24 = Number(match[1]);
  const minute = match[2];
  if (Number.isNaN(hour24) || hour24 < 0 || hour24 > 23) return time;
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minute} ${suffix}`;
}

export function formatInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function formatClassCount(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(Number(rounded.toFixed(2)));
}

/**
 * Sorts coaches dynamically in strict alphabetical order (A–Z),
 * stripping any leading "Coach " prefix so sorting is by actual first name.
 */
export function sortCoachesAlpha<
  T extends { name?: string | null; full_name?: string | null; coach_name?: string | null },
>(list: T[]): T[] {
  const clean = (s?: string | null) =>
    (s ?? '').replace(/^coach\s+/i, '').trim().toLowerCase();
  return [...list].sort((a, b) =>
    clean(a.name ?? a.full_name ?? a.coach_name).localeCompare(
      clean(b.name ?? b.full_name ?? b.coach_name),
      undefined,
      { sensitivity: 'base' },
    ),
  );
}

export const ROLE_LABELS: Record<UserRole, string> = {
  master_admin: 'Master Admin',
  coach: 'Coach',
  student: 'Student / Parent',
};

export const CLASS_TYPE_LABELS: Record<ClassType, string> = {
  offline_group: 'Offline Group',
  online_group_8: 'Online Group of 8',
  online_group_4: 'Online Group of 4',
  one_on_one: 'Private 1-on-1',
};

export const CLASS_TYPE_PRICING: Record<
  ClassType,
  { scheduleHint: string; defaultFeeLabel: string; classesIncluded: number; defaultInr: number }
> = {
  offline_group: {
    scheduleHint: 'Mon–Sat, 5:30 PM – 7:00 PM IST',
    defaultFeeLabel: '₹1,600 / month',
    classesIncluded: 24,
    defaultInr: 1600,
  },
  online_group_8: {
    scheduleHint: 'Online cohort · max 8 students',
    defaultFeeLabel: '₹1,500 / month',
    classesIncluded: 8,
    defaultInr: 1500,
  },
  online_group_4: {
    scheduleHint: 'Small pod · max 4 students',
    defaultFeeLabel: '₹3,500 / 8 classes',
    classesIncluded: 8,
    defaultInr: 3500,
  },
  one_on_one: {
    scheduleHint: 'Dedicated titled coach',
    defaultFeeLabel: '₹6,400 (or USD 75) / 8 classes',
    classesIncluded: 8,
    defaultInr: 6400,
  },
};

export const STUDENT_STATUS_LABELS: Record<StudentStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  trial: 'Trial',
  inactive: 'Inactive',
  graduated: 'Graduated',
};

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: 'Present',
  absent_excused: 'Absent (Excused)',
  absent_unexcused: 'Absent',
  rescheduled: 'Rescheduled',
  holiday: 'Holiday',
};

export function sanitizeWhatsAppPhone(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

export function buildWhatsAppReminderUrl(
  phone: string,
  studentName: string,
  balanceClasses: number,
  feePlan?: string,
  invoiceNumber?: string,
  _parentName?: string | null,
): string {
  const digits = sanitizeWhatsAppPhone(phone);
  const statusLabel =
    balanceClasses <= 0
      ? `urgent renewal (${formatClassCount(balanceClasses)} classes remaining)`
      : `pending renewal (${formatClassCount(balanceClasses)} ${balanceClasses === 1 ? 'class' : 'classes'} remaining)`;
  const message = buildRenewalReminderMessage(studentName, feePlan, invoiceNumber, statusLabel);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  upi: 'UPI',
  bank_transfer: 'Bank Transfer',
  razorpay: 'Razorpay',
  stripe: 'Stripe',
  paypal: 'PayPal',
  cash: 'Cash',
  card: 'Card',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  paid: 'Paid',
  pending: 'Pending',
  overdue: 'Overdue',
  refunded: 'Refunded',
};

export const HOMEWORK_STATUS_LABELS: Record<HomeworkStatus, string> = {
  pending_review: 'Pending Review',
  reviewed: 'Reviewed',
  needs_revision: 'Needs Revision',
};

export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  new_lead: '1. New Lead',
  contacted: '2. Contacted',
  evaluation_scheduled: '3. Skill Evaluation Scheduled',
  evaluation_completed: '4. Evaluation Completed',
  trial_done: '5. Trial Class Done',
  quote_sent: '6. Quote / Fee Sent',
  followup_pending: '7. Follow-Up Pending',
  enrolled: '8. Enrolled (Won)',
  lost: '9. Closed / Lost',
};

export const LEAD_STAGES: LeadStage[] = [
  'new_lead',
  'contacted',
  'evaluation_scheduled',
  'evaluation_completed',
  'trial_done',
  'quote_sent',
  'followup_pending',
  'enrolled',
  'lost',
];

export function buildLeadWhatsAppUrl(
  phone: string,
  studentName: string,
  stage: LeadStage,
  parentName?: string | null,
): string {
  const digits = sanitizeWhatsAppPhone(phone);
  const salutation = getParentSalutation(parentName);
  const message = `Hi ${salutation}, Namaste from Coimbatore Chess Centre! Reaching out regarding ${studentName}'s chess coaching inquiry (${LEAD_STAGE_LABELS[stage]}). How may we assist you?`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildTelUrl(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

export const TIMEZONE_OFFSETS: Record<string, string> = {
  'Asia/Kolkata': 'IST (UTC+5:30)',
  'America/New_York': 'EST/EDT',
  'America/Chicago': 'CST/CDT',
  'America/Los_Angeles': 'PST/PDT',
  'Europe/London': 'GMT/BST',
  'Asia/Singapore': 'SGT (UTC+8)',
  'Asia/Dubai': 'GST (UTC+4)',
  'Australia/Sydney': 'AEST',
};

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
