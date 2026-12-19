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

export const CURRENCY_TO_INR: Record<CurrencyCode, number> = {
  INR: 1,
  USD: 84,
  GBP: 107,
  SGD: 63,
  AED: 23,
};

export function formatCurrency(amount: number, currency: CurrencyCode = 'INR'): string {
  const locales: Record<CurrencyCode, string> = {
    INR: 'en-IN',
    USD: 'en-US',
    GBP: 'en-GB',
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

export function formatInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export const ROLE_LABELS: Record<UserRole, string> = {
  master_admin: 'Master Admin',
  coach: 'Coach',
  student: 'Student / Parent',
};

export const CLASS_TYPE_LABELS: Record<ClassType, string> = {
  one_on_one: '1-on-1 Private',
  small_group: 'Small Group',
  batch_beginner: 'Beginner Batch',
  batch_intermediate: 'Intermediate Batch',
  tournament_prep: 'Tournament Prep',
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
  absent_excused: 'Excused',
  absent_unexcused: 'Absent',
  rescheduled: 'Rescheduled',
};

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
  new: 'New Inquiry',
  contacted: 'Contacted',
  trial_scheduled: 'Trial Scheduled',
  trial_completed: 'Trial Completed',
  enrolled: 'Enrolled',
  lost: 'Closed / Lost',
};

export const LEAD_STAGES: LeadStage[] = [
  'new',
  'contacted',
  'trial_scheduled',
  'trial_completed',
  'enrolled',
  'lost',
];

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
