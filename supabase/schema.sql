-- ============================================================================
-- Coimbatore Chess Centre (coimbatorechesscentre.com)
-- Academy Dashboard — Production PostgreSQL + Supabase Schema & RLS Policies
-- ============================================================================
-- Clean, idempotent schema (NO mock/seed rows). Safe to re-run on a fresh
-- or partially initialized Supabase project.
-- Run this entire script in the Supabase SQL Editor.
-- ============================================================================

-- 1. EXTENSIONS
create extension if not exists "pgcrypto";

-- 2. ENUM TYPES
do $$ begin
  create type public.user_role as enum ('master_admin', 'coach', 'student');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.class_type as enum (
    'offline_group',
    'online_group_8',
    'online_group_4',
    'one_on_one',
    'small_group',
    'batch_beginner',
    'batch_intermediate',
    'tournament_prep'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.student_status as enum ('active', 'paused', 'trial', 'inactive', 'graduated');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.currency_code as enum ('INR', 'USD', 'GBP', 'EUR', 'SGD', 'AED');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.rate_type as enum ('hourly', 'monthly');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.attendance_status as enum (
    'present',
    'absent_excused',
    'absent_unexcused',
    'rescheduled',
    'holiday'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_mode as enum (
    'upi',
    'bank_transfer',
    'razorpay',
    'stripe',
    'paypal',
    'cash',
    'card'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum ('paid', 'pending', 'overdue', 'refunded');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.invoice_status as enum ('pending', 'sent', 'paid', 'overdue');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.homework_status as enum ('pending_review', 'reviewed', 'needs_revision');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.homework_puzzle_status as enum ('pending', 'solved', 'needs_review');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.lead_stage as enum (
    'new_lead',
    'contacted',
    'evaluation_scheduled',
    'evaluation_completed',
    'trial_done',
    'quote_sent',
    'followup_pending',
    'enrolled',
    'lost'
  );
exception when duplicate_object then null; end $$;

-- 3. CORE TABLES

-- 3.1 Profiles (extends Supabase auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text unique not null,
  full_name text not null,
  role public.user_role not null default 'student',
  phone text,
  avatar_url text,
  timezone text not null default 'Asia/Kolkata',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.2 Coaches
create table if not exists public.coaches (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles (id) on delete set null,
  name text not null,
  title text not null, -- e.g. 'GM', 'IM', 'FM', 'CM', 'NM', 'FIDE Trainer', 'Coach'
  email text unique not null,
  phone text,
  fide_rating integer check (fide_rating is null or (fide_rating >= 1000 and fide_rating <= 3000)),
  specialization text not null,
  timezone text not null default 'Asia/Kolkata',
  rate_type public.rate_type not null default 'monthly',
  hourly_or_monthly_rate numeric(12, 2) check (hourly_or_monthly_rate is null or hourly_or_monthly_rate >= 0),
  currency public.currency_code not null default 'INR',
  max_students integer not null default 100 check (max_students > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.3 Fee Plans
create table if not exists public.fee_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  class_type public.class_type not null,
  classes_included integer not null check (classes_included > 0),
  duration_days integer not null default 30 check (duration_days > 0),
  amount numeric(12, 2) not null check (amount >= 0),
  currency public.currency_code not null default 'INR',
  inr_equivalent numeric(12, 2) not null check (inr_equivalent >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.4 Batches
create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  class_type public.class_type not null,
  coach_id uuid references public.coaches (id) on delete set null,
  schedule_days text[] not null default '{}',
  schedule_time_ist text not null,
  max_students integer not null default 8 check (max_students > 0),
  meeting_link text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.5 Students
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles (id) on delete set null,
  student_code text unique,
  full_name text not null,
  email text, -- non-unique so siblings can share a parent email
  phone text,
  parent_name text,
  parent_email text,
  parent_phone text,
  parent_whatsapp text,
  batch_start_date date,
  package_size integer not null default 8 check (package_size > 0),
  country text not null default 'India',
  timezone text not null default 'Asia/Kolkata',
  currency public.currency_code not null default 'INR',
  age integer check (age is null or (age >= 4 and age <= 99)),
  fide_or_lichess_rating integer,
  assigned_coach_id uuid references public.coaches (id) on delete set null,
  primary_batch_id uuid references public.batches (id) on delete set null,
  class_type public.class_type not null default 'small_group',
  fee_plan_id uuid references public.fee_plans (id) on delete set null,
  fee_plan text not null,
  balance_classes numeric(6, 2) not null default 0,
  status public.student_status not null default 'active',
  joined_at date not null default current_date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.6 Batch Enrollments (supports students enrolled in multiple batches)
create table if not exists public.batch_enrollments (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  unique (batch_id, student_id)
);

-- 3.7 Attendance Logs
create table if not exists public.attendance_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  coach_id uuid references public.coaches (id) on delete set null,
  batch_id uuid references public.batches (id) on delete set null,
  session_date date not null default current_date,
  session_time time,
  status public.attendance_status not null,
  classes_deducted numeric(6, 2) not null default 1 check (classes_deducted >= 0),
  coach_fee numeric(10, 2) not null default 0 check (coach_fee >= 0),
  notes text,
  recorded_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.8 Payments
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  fee_plan_id uuid references public.fee_plans (id) on delete set null,
  amount numeric(12, 2) not null check (amount >= 0),
  currency public.currency_code not null default 'INR',
  inr_equivalent numeric(12, 2) not null check (inr_equivalent >= 0),
  classes_credited numeric(6, 2) not null default 0 check (classes_credited >= 0),
  cycle_extended_until date,
  payment_mode public.payment_mode not null,
  gateway_ref text,
  status public.payment_status not null default 'paid',
  receipt_ref text unique not null,
  paid_at timestamptz,
  notes text,
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.9 Homework Submissions (Google Drive references, max 100 MB)
create table if not exists public.homework_submissions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  coach_id uuid references public.coaches (id) on delete set null,
  title text not null,
  drive_file_url text not null,
  drive_file_name text not null,
  file_size_mb numeric(8, 2) not null default 0 check (file_size_mb >= 0 and file_size_mb <= 100),
  lichess_url text,
  status public.homework_status not null default 'pending_review',
  coach_feedback text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 3.10 Leads CRM
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  parent_name text not null,
  student_name text not null,
  student_age integer check (student_age is null or (student_age >= 4 and student_age <= 99)),
  phone text not null,
  email text,
  country text not null default 'India',
  timezone text not null default 'Asia/Kolkata',
  source text not null default 'Website',
  stage public.lead_stage not null default 'new_lead',
  notes text,
  assigned_coach_id uuid references public.coaches (id) on delete set null,
  converted_student_id uuid references public.students (id) on delete set null,
  trial_date timestamptz,
  next_followup_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.11 Training Puzzles & Endgames (bulk CSV / PGN upload)
create table if not exists public.puzzles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  fen text not null,
  solution_moves text[] not null default '{}',
  theme text not null default 'Tactics',
  difficulty text not null default 'Intermediate' check (difficulty in ('Beginner', 'Intermediate', 'Advanced')),
  created_by uuid references public.profiles (id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3.12 Puzzle Attempts
create table if not exists public.puzzle_attempts (
  id uuid primary key default gen_random_uuid(),
  puzzle_id uuid not null references public.puzzles (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  solved boolean not null default false,
  attempts integer not null default 1 check (attempts >= 1),
  completed_at timestamptz,
  unique (puzzle_id, student_id)
);

-- 3.13 Assigned Homework PGN Puzzles (per-student interactive board assignments)
create table if not exists public.homework_puzzles (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  coach_id uuid references public.coaches (id) on delete set null,
  title text not null,
  pgn text not null,
  fen text not null,
  solution_moves text[] not null default '{}',
  hint text,
  due_date date,
  status public.homework_puzzle_status not null default 'pending',
  attempts integer not null default 0 check (attempts >= 0),
  solved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.14 Invoices (created from Report & Invoice modal, tracked in Payments & Fees)
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  student_name text not null,
  student_code text,
  invoice_number text unique not null,
  subtotal numeric(12, 2) not null default 0 check (subtotal >= 0),
  discount_percent numeric(6, 2) not null default 0 check (discount_percent >= 0 and discount_percent <= 100),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  total_amount numeric(12, 2) not null default 0 check (total_amount >= 0),
  currency public.currency_code not null default 'INR',
  inr_equivalent numeric(12, 2) not null default 0 check (inr_equivalent >= 0),
  issued_date date not null default current_date,
  due_date date not null,
  sent_via_whatsapp boolean not null default false,
  status public.invoice_status not null default 'pending',
  paid_at timestamptz,
  payment_mode public.payment_mode,
  transaction_ref text,
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.12 Pawn Batch Students (Standalone Group-of-8 monthly billing ledger)
-- Completely isolated from public.students, public.batches, public.attendance_logs, and public.coaches.
create table if not exists public.pawn_batch_students (
  id uuid primary key default gen_random_uuid(),
  student_name text not null,
  parent_name text,
  location text,
  batch_label text,
  cutoff_date text,
  phone text,
  alt_phone_1 text,
  alt_phone_2 text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  sort_order integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pawn_batch_payments (
  id uuid primary key default gen_random_uuid(),
  pawn_student_id uuid not null references public.pawn_batch_students (id) on delete cascade,
  month_label text not null,
  payment_text text,
  amount numeric(10, 2),
  paid_date text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pawn_student_id, month_label)
);

-- 4. INDEXES
create index if not exists idx_students_coach on public.students (assigned_coach_id);
create index if not exists idx_students_status on public.students (status);
create index if not exists idx_students_balance on public.students (balance_classes);
create index if not exists idx_students_email on public.students (lower(email));
create index if not exists idx_students_parent_phone on public.students (parent_phone);
create index if not exists idx_students_phone on public.students (phone);
create index if not exists idx_batches_coach on public.batches (coach_id);
create index if not exists idx_attendance_student_date on public.attendance_logs (student_id, session_date desc);
create index if not exists idx_attendance_coach_date on public.attendance_logs (coach_id, session_date desc);
create index if not exists idx_attendance_batch_date on public.attendance_logs (batch_id, session_date desc);
create index if not exists idx_payments_student on public.payments (student_id, created_at desc);
create index if not exists idx_payments_status on public.payments (status);
create index if not exists idx_payments_paid_at on public.payments (paid_at desc);
create index if not exists idx_homework_student on public.homework_submissions (student_id, submitted_at desc);
create index if not exists idx_homework_coach_status on public.homework_submissions (coach_id, status);
create index if not exists idx_leads_stage on public.leads (stage);
create index if not exists idx_leads_followup on public.leads (next_followup_at);
create index if not exists idx_homework_puzzles_student_status on public.homework_puzzles (student_id, status);
create index if not exists idx_homework_puzzles_coach on public.homework_puzzles (coach_id);
create index if not exists idx_invoices_student on public.invoices (student_id);
create index if not exists idx_invoices_status on public.invoices (status);
create index if not exists idx_invoices_due_date on public.invoices (due_date);
create index if not exists idx_pawn_students_status_order on public.pawn_batch_students (status, sort_order);
create index if not exists idx_pawn_students_batch_label on public.pawn_batch_students (batch_label);
create index if not exists idx_pawn_payments_student on public.pawn_batch_payments (pawn_student_id);
create index if not exists idx_pawn_payments_month on public.pawn_batch_payments (month_label);

-- 5. UTILITY TRIGGERS

-- 5.1 Auto-update updated_at
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_coaches_updated_at on public.coaches;
create trigger trg_coaches_updated_at before update on public.coaches
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_fee_plans_updated_at on public.fee_plans;
create trigger trg_fee_plans_updated_at before update on public.fee_plans
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_batches_updated_at on public.batches;
create trigger trg_batches_updated_at before update on public.batches
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_students_updated_at on public.students;
create trigger trg_students_updated_at before update on public.students
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at before update on public.payments
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_homework_updated_at on public.homework_submissions;
create trigger trg_homework_updated_at before update on public.homework_submissions
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_leads_updated_at on public.leads;
create trigger trg_leads_updated_at before update on public.leads
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_attendance_updated_at on public.attendance_logs;
create trigger trg_attendance_updated_at before update on public.attendance_logs
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_homework_puzzles_updated_at on public.homework_puzzles;
create trigger trg_homework_puzzles_updated_at before update on public.homework_puzzles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_invoices_updated_at on public.invoices;
create trigger trg_invoices_updated_at before update on public.invoices
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_pawn_students_updated_at on public.pawn_batch_students;
create trigger trg_pawn_students_updated_at before update on public.pawn_batch_students
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_pawn_payments_updated_at on public.pawn_batch_payments;
create trigger trg_pawn_payments_updated_at before update on public.pawn_batch_payments
  for each row execute function public.handle_updated_at();

-- 5.2 Auto-create profile AND auto-link coaches/students by email when a Supabase Auth user is created
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    case
      when lower(new.email) in ('coimbatorechesscentre@gmail.com', 'naveen64squares@gmail.com') then 'master_admin'::public.user_role
      else coalesce((new.raw_user_meta_data->>'role')::public.user_role, 'student')
    end
  )
  on conflict (id) do nothing;

  -- Auto-link matching coach or student profile_id by email
  update public.coaches
  set profile_id = new.id
  where lower(email) = lower(new.email) and profile_id is null;

  update public.students
  set profile_id = new.id
  where id = (
    select id from public.students
    where email is not null and lower(email) = lower(new.email) and profile_id is null
    order by created_at asc
    limit 1
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 5.3 Automatically adjust balance_classes on attendance INSERT, UPDATE, and DELETE
-- Allows negative balance so overdue renewals are flagged automatically.
-- On UPDATE, applies only the difference (new.classes_deducted - old.classes_deducted)
-- so editing a record never double-deducts.
-- On DELETE, restores old.classes_deducted back to the student's balance.
create or replace function public.deduct_class_balance_on_attendance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.classes_deducted > 0 then
      update public.students
      set balance_classes = balance_classes - new.classes_deducted
      where id = new.student_id;
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if new.classes_deducted <> old.classes_deducted then
      update public.students
      set balance_classes = balance_classes - (new.classes_deducted - old.classes_deducted)
      where id = new.student_id;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.classes_deducted > 0 then
      update public.students
      set balance_classes = balance_classes + old.classes_deducted
      where id = old.student_id;
    end if;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_attendance_deduct_balance on public.attendance_logs;
create trigger trg_attendance_deduct_balance
  after insert or update of classes_deducted or delete on public.attendance_logs
  for each row execute function public.deduct_class_balance_on_attendance();

-- 5.4 Automatically credit balance_classes when a payment is recorded as paid
create or replace function public.credit_class_balance_on_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' and new.status = 'paid' and new.classes_credited > 0 then
    update public.students
    set balance_classes = balance_classes + new.classes_credited
    where id = new.student_id;
  elsif tg_op = 'UPDATE' and old.status <> 'paid' and new.status = 'paid' and new.classes_credited > 0 then
    update public.students
    set balance_classes = balance_classes + new.classes_credited
    where id = new.student_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_payment_credit_balance on public.payments;
create trigger trg_payment_credit_balance
  after insert or update of status on public.payments
  for each row execute function public.credit_class_balance_on_payment();

-- 6. RBAC HELPER FUNCTIONS (SECURITY DEFINER + SET search_path = '' prevents recursive RLS)

create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.is_master_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'master_admin'
      and p.is_active is not false
  )
  or exists (
    select 1
    from auth.users u
    where u.id = auth.uid()
      and lower(u.email) in ('coimbatorechesscentre@gmail.com', 'naveen64squares@gmail.com')
  );
$$;

create or replace function public.current_coach_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.coaches c
  left join auth.users u on u.id = auth.uid()
  where c.profile_id = auth.uid()
     or (u.email is not null and lower(c.email) = lower(u.email))
  order by case when c.profile_id = auth.uid() then 0 else 1 end
  limit 1;
$$;

create or replace function public.current_student_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
  from public.students s
  left join auth.users u on u.id = auth.uid()
  where s.profile_id = auth.uid()
     or (u.email is not null and s.email is not null and lower(s.email) = lower(u.email))
  order by case when s.profile_id = auth.uid() then 0 else 1 end
  limit 1;
$$;

create or replace function public.is_coach_of_batch(p_batch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.batches b
    where b.id = p_batch_id
      and b.coach_id = public.current_coach_id()
  );
$$;

create or replace function public.is_coach_of_student(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    where s.id = p_student_id
      and (
        s.assigned_coach_id = public.current_coach_id()
        or (s.primary_batch_id is not null and public.is_coach_of_batch(s.primary_batch_id))
        or exists (
          select 1
          from public.batch_enrollments be
          join public.batches b on b.id = be.batch_id
          where be.student_id = s.id
            and b.coach_id = public.current_coach_id()
        )
      )
  );
$$;

create or replace function public.is_student_in_batch(p_batch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.batch_enrollments be
    where be.batch_id = p_batch_id
      and be.student_id = public.current_student_id()
  )
  or exists (
    select 1
    from public.students s
    where s.id = public.current_student_id()
      and s.primary_batch_id = p_batch_id
  );
$$;

create or replace function public.student_assigned_coach_id(p_student_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.assigned_coach_id
  from public.students s
  where s.id = p_student_id
  limit 1;
$$;

-- 7. ENABLE ROW LEVEL SECURITY ON ALL TABLES
alter table public.profiles enable row level security;
alter table public.coaches enable row level security;
alter table public.fee_plans enable row level security;
alter table public.batches enable row level security;
alter table public.students enable row level security;
alter table public.batch_enrollments enable row level security;
alter table public.attendance_logs enable row level security;
alter table public.payments enable row level security;
alter table public.homework_submissions enable row level security;
alter table public.leads enable row level security;
alter table public.puzzles enable row level security;
alter table public.puzzle_attempts enable row level security;
alter table public.homework_puzzles enable row level security;
alter table public.invoices enable row level security;

-- 8. ROW LEVEL SECURITY POLICIES (Idempotent: DROP IF EXISTS before CREATE)

-- 8.1 PROFILES
drop policy if exists "profiles_admin_all" on public.profiles;
create policy "profiles_admin_all" on public.profiles
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "profiles_self_select" on public.profiles;
create policy "profiles_self_select" on public.profiles
  for select using (id = auth.uid());

drop policy if exists "profiles_self_update" on public.profiles;
create policy "profiles_self_update" on public.profiles
  for update using (id = auth.uid())
  with check (id = auth.uid() and role = public.current_user_role());

-- 8.2 COACHES
drop policy if exists "coaches_admin_all" on public.coaches;
create policy "coaches_admin_all" on public.coaches
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "coaches_self_select" on public.coaches;
create policy "coaches_self_select" on public.coaches
  for select using (
    profile_id = auth.uid()
    or id = public.current_coach_id()
  );

drop policy if exists "coaches_student_read_assigned" on public.coaches;
create policy "coaches_student_read_assigned" on public.coaches
  for select using (id = public.student_assigned_coach_id(public.current_student_id()));

-- 8.3 FEE PLANS
drop policy if exists "fee_plans_admin_all" on public.fee_plans;
create policy "fee_plans_admin_all" on public.fee_plans
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "fee_plans_authenticated_select" on public.fee_plans;
create policy "fee_plans_authenticated_select" on public.fee_plans
  for select using (auth.role() = 'authenticated' and active = true);

-- 8.4 BATCHES
drop policy if exists "batches_admin_all" on public.batches;
create policy "batches_admin_all" on public.batches
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "batches_coach_select" on public.batches;
create policy "batches_coach_select" on public.batches
  for select using (coach_id = public.current_coach_id());

drop policy if exists "batches_student_select" on public.batches;
create policy "batches_student_select" on public.batches
  for select using (public.is_student_in_batch(id));

-- 8.5 STUDENTS
drop policy if exists "students_admin_all" on public.students;
create policy "students_admin_all" on public.students
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "students_coach_select_assigned" on public.students;
create policy "students_coach_select_assigned" on public.students
  for select using (public.is_coach_of_student(id));

drop policy if exists "students_coach_update_assigned" on public.students;
create policy "students_coach_update_assigned" on public.students
  for update
  using (
    assigned_coach_id = public.current_coach_id()
    or (primary_batch_id is not null and public.is_coach_of_batch(primary_batch_id))
  )
  with check (
    assigned_coach_id = public.current_coach_id()
    or (primary_batch_id is not null and public.is_coach_of_batch(primary_batch_id))
  );

drop policy if exists "students_self_select" on public.students;
create policy "students_self_select" on public.students
  for select using (profile_id = auth.uid());

-- 8.6 BATCH ENROLLMENTS
drop policy if exists "enrollments_admin_all" on public.batch_enrollments;
create policy "enrollments_admin_all" on public.batch_enrollments
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "enrollments_coach_select" on public.batch_enrollments;
create policy "enrollments_coach_select" on public.batch_enrollments
  for select using (public.is_coach_of_batch(batch_id));

drop policy if exists "enrollments_student_select" on public.batch_enrollments;
create policy "enrollments_student_select" on public.batch_enrollments
  for select using (student_id = public.current_student_id());

-- 8.7 ATTENDANCE LOGS
drop policy if exists "attendance_admin_all" on public.attendance_logs;
create policy "attendance_admin_all" on public.attendance_logs
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "attendance_coach_select" on public.attendance_logs;
create policy "attendance_coach_select" on public.attendance_logs
  for select using (
    coach_id = public.current_coach_id()
    or public.is_coach_of_student(student_id)
  );

-- Coaches may SELECT logs for their own classes/assigned students, and INSERT/UPDATE today's attendance only.
-- Past-date edits and DELETE remain strictly Master-Admin-only (via attendance_admin_all).
drop policy if exists "attendance_coach_insert" on public.attendance_logs;
create policy "attendance_coach_insert" on public.attendance_logs
  for insert with check (
    coach_id = public.current_coach_id()
    and session_date = current_date
    and public.is_coach_of_student(student_id)
  );

drop policy if exists "attendance_coach_update" on public.attendance_logs;
create policy "attendance_coach_update" on public.attendance_logs
  for update
  using (
    session_date = current_date
    and (
      coach_id = public.current_coach_id()
      or public.is_coach_of_student(student_id)
    )
  )
  with check (
    session_date = current_date
    and (
      coach_id = public.current_coach_id()
      or public.is_coach_of_student(student_id)
    )
  );

drop policy if exists "attendance_student_select" on public.attendance_logs;
create policy "attendance_student_select" on public.attendance_logs
  for select using (student_id = public.current_student_id());

-- 8.8 PAYMENTS
drop policy if exists "payments_admin_all" on public.payments;
create policy "payments_admin_all" on public.payments
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "payments_student_select" on public.payments;
create policy "payments_student_select" on public.payments
  for select using (student_id = public.current_student_id());

-- 8.9 HOMEWORK SUBMISSIONS
drop policy if exists "homework_admin_all" on public.homework_submissions;
create policy "homework_admin_all" on public.homework_submissions
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "homework_coach_select" on public.homework_submissions;
create policy "homework_coach_select" on public.homework_submissions
  for select using (
    coach_id = public.current_coach_id()
    or exists (
      select 1 from public.students s
      where s.id = homework_submissions.student_id and s.assigned_coach_id = public.current_coach_id()
    )
  );

drop policy if exists "homework_coach_review" on public.homework_submissions;
create policy "homework_coach_review" on public.homework_submissions
  for update using (
    coach_id = public.current_coach_id()
    or exists (
      select 1 from public.students s
      where s.id = homework_submissions.student_id and s.assigned_coach_id = public.current_coach_id()
    )
  )
  with check (
    coach_id = public.current_coach_id()
    or exists (
      select 1 from public.students s
      where s.id = homework_submissions.student_id and s.assigned_coach_id = public.current_coach_id()
    )
  );

drop policy if exists "homework_student_select" on public.homework_submissions;
create policy "homework_student_select" on public.homework_submissions
  for select using (student_id = public.current_student_id());

drop policy if exists "homework_student_insert" on public.homework_submissions;
create policy "homework_student_insert" on public.homework_submissions
  for insert with check (student_id = public.current_student_id());

-- 8.10 LEADS
drop policy if exists "leads_admin_all" on public.leads;
create policy "leads_admin_all" on public.leads
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "leads_coach_trial_select" on public.leads;
create policy "leads_coach_trial_select" on public.leads
  for select using (assigned_coach_id = public.current_coach_id());

-- 8.11 PUZZLES
drop policy if exists "puzzles_read_authenticated" on public.puzzles;
create policy "puzzles_read_authenticated" on public.puzzles
  for select using (auth.role() = 'authenticated' and active = true);

drop policy if exists "puzzles_admin_coach_manage" on public.puzzles;
create policy "puzzles_admin_coach_manage" on public.puzzles
  for all using (public.is_master_admin() or public.current_user_role() = 'coach')
  with check (public.is_master_admin() or public.current_user_role() = 'coach');

-- 8.12 PUZZLE ATTEMPTS
drop policy if exists "puzzle_attempts_admin_coach_select" on public.puzzle_attempts;
drop policy if exists "puzzle_attempts_admin_all" on public.puzzle_attempts;
create policy "puzzle_attempts_admin_all" on public.puzzle_attempts
  for all to authenticated
  using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "puzzle_attempts_coach_select" on public.puzzle_attempts;
create policy "puzzle_attempts_coach_select" on public.puzzle_attempts
  for select to authenticated
  using (public.is_coach_of_student(student_id));

drop policy if exists "puzzle_attempts_student_self" on public.puzzle_attempts;
create policy "puzzle_attempts_student_self" on public.puzzle_attempts
  for all using (student_id = public.current_student_id())
  with check (student_id = public.current_student_id());

-- 8.13 HOMEWORK PGN PUZZLES (per-student board assignments)
drop policy if exists "homework_puzzles_admin_all" on public.homework_puzzles;
create policy "homework_puzzles_admin_all" on public.homework_puzzles
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "homework_puzzles_coach_assigned" on public.homework_puzzles;
create policy "homework_puzzles_coach_assigned" on public.homework_puzzles
  for all
  using (
    coach_id = public.current_coach_id()
    or exists (
      select 1 from public.students s
      where s.id = homework_puzzles.student_id and s.assigned_coach_id = public.current_coach_id()
    )
  )
  with check (
    coach_id = public.current_coach_id()
    or exists (
      select 1 from public.students s
      where s.id = homework_puzzles.student_id and s.assigned_coach_id = public.current_coach_id()
    )
  );

drop policy if exists "homework_puzzles_student_select" on public.homework_puzzles;
create policy "homework_puzzles_student_select" on public.homework_puzzles
  for select using (student_id = public.current_student_id());

drop policy if exists "homework_puzzles_student_update" on public.homework_puzzles;
create policy "homework_puzzles_student_update" on public.homework_puzzles
  for update using (student_id = public.current_student_id())
  with check (student_id = public.current_student_id());

-- 8.14 INVOICES (Master Admin full access; Student read own; hidden from Coaches)
drop policy if exists "invoices_admin_all" on public.invoices;
create policy "invoices_admin_all" on public.invoices
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "invoices_student_select" on public.invoices;
create policy "invoices_student_select" on public.invoices
  for select using (student_id = public.current_student_id());

-- 8.16 PAWN BATCH STUDENTS & PAYMENTS (Master Admin full access; isolated billing ledger)
alter table public.pawn_batch_students enable row level security;
alter table public.pawn_batch_payments enable row level security;

grant select, insert, update, delete on table public.pawn_batch_students to authenticated;
grant select, insert, update, delete on table public.pawn_batch_payments to authenticated;
grant all on table public.pawn_batch_students to service_role;
grant all on table public.pawn_batch_payments to service_role;

drop policy if exists "pawn_students_admin_all" on public.pawn_batch_students;
create policy "pawn_students_admin_all" on public.pawn_batch_students
  for all using (public.is_master_admin()) with check (public.is_master_admin());

drop policy if exists "pawn_payments_admin_all" on public.pawn_batch_payments;
create policy "pawn_payments_admin_all" on public.pawn_batch_payments
  for all using (public.is_master_admin()) with check (public.is_master_admin());

-- 8.15 DATABASE-LEVEL GUARD: Prevent non-Master Admins from editing fees, rates, or balances
create or replace function public.protect_attendance_financial_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_master_admin() then
    if tg_op = 'INSERT' then
      -- Coaches can never self-assign coach_fee on insert
      new.coach_fee := 0;
    elsif tg_op = 'UPDATE' then
      if new.coach_fee is distinct from old.coach_fee then
        raise exception 'Only Master Admins can modify coach_fee.';
      end if;
      if new.coach_id is distinct from old.coach_id then
        raise exception 'Only Master Admins can reassign coach_id on attendance logs.';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_attendance_fees on public.attendance_logs;
create trigger trg_protect_attendance_fees
  before insert or update on public.attendance_logs
  for each row execute function public.protect_attendance_financial_fields();

create or replace function public.protect_student_financial_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- pg_trigger_depth() > 1 allows trusted SECURITY DEFINER triggers
  -- (like deduct_class_balance_on_attendance) to adjust balance_classes safely.
  if pg_trigger_depth() = 1 and auth.uid() is not null and not public.is_master_admin() then
    if new.fee_plan is distinct from old.fee_plan
       or new.fee_plan_id is distinct from old.fee_plan_id
       or new.class_type is distinct from old.class_type
       or new.currency is distinct from old.currency
       or new.balance_classes is distinct from old.balance_classes
       or new.assigned_coach_id is distinct from old.assigned_coach_id then
      raise exception 'Only Master Admins can modify student pricing, plan, balance, or assigned coach.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_student_financials on public.students;
create trigger trg_protect_student_financials
  before update on public.students
  for each row execute function public.protect_student_financial_fields();

-- 9. PRIVILEGE LOCKDOWN & RELOAD POSTGREST SCHEMA CACHE
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function public.current_user_role() to authenticated, service_role;
grant execute on function public.is_master_admin() to authenticated, service_role;
grant execute on function public.current_coach_id() to authenticated, service_role;
grant execute on function public.current_student_id() to authenticated, service_role;
grant execute on function public.is_coach_of_batch(uuid) to authenticated, service_role;
grant execute on function public.is_coach_of_student(uuid) to authenticated, service_role;
grant execute on function public.is_student_in_batch(uuid) to authenticated, service_role;
grant execute on function public.student_assigned_coach_id(uuid) to authenticated, service_role;
revoke execute on function public.handle_updated_at() from public, anon, authenticated;
revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;
revoke execute on function public.deduct_class_balance_on_attendance() from public, anon, authenticated;
revoke execute on function public.credit_class_balance_on_payment() from public, anon, authenticated;
revoke execute on function public.protect_attendance_financial_fields() from public, anon, authenticated;
revoke execute on function public.protect_student_financial_fields() from public, anon, authenticated;

notify pgrst, 'reload schema';
