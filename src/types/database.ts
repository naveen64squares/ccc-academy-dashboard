export type UserRole = 'master_admin' | 'coach' | 'student';

export type ClassType =
  | 'offline_group'
  | 'online_group_8'
  | 'online_group_4'
  | 'one_on_one';

export type StudentStatus = 'active' | 'paused' | 'trial' | 'inactive' | 'graduated';

export type CurrencyCode = 'INR' | 'USD' | 'GBP' | 'EUR' | 'SGD' | 'AED';

export type RateType = 'hourly' | 'monthly';

export type AttendanceStatus =
  | 'present'
  | 'absent_excused'
  | 'absent_unexcused'
  | 'rescheduled'
  | 'holiday';

export type PaymentMode =
  | 'upi'
  | 'bank_transfer'
  | 'razorpay'
  | 'stripe'
  | 'paypal'
  | 'cash'
  | 'card';

export type PaymentStatus = 'paid' | 'pending' | 'overdue' | 'refunded';

export type InvoiceStatus = 'pending' | 'sent' | 'paid' | 'overdue';

export interface InvoiceRecord {
  id: string;
  student_id: string;
  student_name: string;
  student_code?: string | null;
  invoice_number: string;
  subtotal: number;
  discount_percent: number;
  discount_amount: number;
  total_amount: number;
  currency: CurrencyCode;
  inr_equivalent: number;
  issued_date: string;
  due_date: string;
  sent_via_whatsapp: boolean;
  status: InvoiceStatus;
  paid_at?: string | null;
  payment_mode?: PaymentMode | null;
  transaction_ref?: string | null;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export type HomeworkStatus = 'pending_review' | 'reviewed' | 'needs_revision';

export type LeadStage =
  | 'new_lead'
  | 'contacted'
  | 'evaluation_scheduled'
  | 'evaluation_completed'
  | 'trial_done'
  | 'quote_sent'
  | 'followup_pending'
  | 'enrolled'
  | 'lost';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  phone?: string | null;
  avatar_url?: string | null;
  timezone: string;
  is_active: boolean;
  linked_coach_id?: string | null;
  linked_student_id?: string | null;
  created_at: string;
}

export interface Coach {
  id: string;
  profile_id?: string | null;
  name: string;
  title: string;
  email: string;
  phone?: string | null;
  fide_rating?: number | null;
  specialization: string;
  timezone: string;
  rate_type: RateType;
  hourly_or_monthly_rate: number | null;
  currency: CurrencyCode;
  max_students: number;
  active: boolean;
  created_at: string;
}

export interface FeePlan {
  id: string;
  name: string;
  description?: string | null;
  class_type: ClassType;
  classes_included: number;
  duration_days: number;
  amount: number;
  currency: CurrencyCode;
  inr_equivalent: number;
  active: boolean;
}

export interface Batch {
  id: string;
  name: string;
  class_type: ClassType;
  coach_id: string | null;
  schedule_days: string[];
  schedule_time_ist: string;
  max_students: number;
  enrolled_count: number;
  meeting_link?: string | null;
  active: boolean;
}

export interface Student {
  id: string;
  profile_id?: string | null;
  student_code: string;
  full_name: string;
  email?: string | null;
  phone?: string | null;
  parent_name?: string | null;
  parent_email?: string | null;
  parent_phone?: string | null;
  batch_start_date?: string | null;
  package_size?: number | null;
  country: string;
  timezone: string;
  currency: CurrencyCode;
  age?: number | null;
  fide_or_lichess_rating?: number | null;
  assigned_coach_id: string | null;
  primary_batch_id?: string | null;
  class_type: ClassType;
  fee_plan_id?: string | null;
  fee_plan: string;
  balance_classes: number;
  status: StudentStatus;
  joined_at: string;
  notes?: string | null;
}

export interface AttendanceLog {
  id: string;
  student_id: string;
  coach_id: string | null;
  batch_id: string | null;
  session_date: string;
  session_time?: string | null;
  status: AttendanceStatus;
  classes_deducted: number;
  coach_fee?: number | null;
  notes?: string | null;
  recorded_by?: string | null;
  updated_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Payment {
  id: string;
  student_id: string;
  fee_plan_id?: string | null;
  amount: number;
  currency: CurrencyCode;
  inr_equivalent: number;
  classes_credited: number;
  cycle_extended_until?: string | null;
  payment_mode: PaymentMode;
  gateway_ref?: string | null;
  status: PaymentStatus;
  receipt_ref: string;
  paid_at: string | null;
  notes?: string | null;
  created_at: string;
}

export interface HomeworkSubmission {
  id: string;
  student_id: string;
  coach_id: string | null;
  title: string;
  drive_file_url: string;
  drive_file_name: string;
  file_size_mb: number;
  lichess_url?: string | null;
  status: HomeworkStatus;
  coach_feedback?: string | null;
  submitted_at: string;
  reviewed_at?: string | null;
}

export type PuzzleDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export type HomeworkPuzzleStatus = 'pending' | 'solved' | 'needs_review';

export interface HomeworkPuzzle {
  id: string;
  student_id: string;
  coach_id: string | null;
  title: string;
  pgn: string;
  fen: string;
  solution_moves: string[];
  hint?: string | null;
  due_date?: string | null;
  status: HomeworkPuzzleStatus;
  attempts: number;
  solved_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Puzzle {
  id: string;
  title: string;
  fen: string;
  solution_moves: string[];
  theme: string;
  difficulty: PuzzleDifficulty;
  created_at: string;
}

export interface Lead {
  id: string;
  parent_name: string;
  student_name: string;
  student_age?: number | null;
  phone: string;
  email?: string | null;
  country: string;
  timezone: string;
  source: string;
  stage: LeadStage;
  notes?: string | null;
  assigned_coach_id: string | null;
  converted_student_id?: string | null;
  trial_date?: string | null;
  next_followup_at?: string | null;
  created_at: string;
}

export type PawnBatchStatus = 'active' | 'inactive';

export interface PawnBatchStudent {
  id: string;
  student_name: string;
  parent_name?: string | null;
  location?: string | null;
  batch_label?: string | null;
  cutoff_date?: string | null;
  phone?: string | null;
  alt_phone_1?: string | null;
  alt_phone_2?: string | null;
  status: PawnBatchStatus;
  sort_order?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface PawnBatchPayment {
  id: string;
  pawn_student_id: string;
  month_label: string;
  payment_text?: string | null;
  amount?: number | null;
  paid_date?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CoachPayout {
  id: string;
  coach_id: string;
  month: string; // e.g. '2026-12'
  amount_paid: number;
  paid_date?: string | null;
  payment_mode?: string | null;
  notes?: string | null;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
}
