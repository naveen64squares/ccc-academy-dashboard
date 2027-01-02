-- Coimbatore Chess Centre — Coach Monthly Payouts Table
-- Run once in Supabase SQL Editor (Project: oepmrbisthbcayuokbvi).
-- Safe & idempotent: can be re-run without errors.

create table if not exists public.coach_payouts (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  amount_paid numeric(12, 2) not null default 0 check (amount_paid >= 0),
  paid_date date,
  payment_mode text,
  notes text,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (coach_id, month)
);

create index if not exists idx_coach_payouts_month on public.coach_payouts (month);
create index if not exists idx_coach_payouts_coach_id on public.coach_payouts (coach_id);

-- Reuse existing updated_at trigger if present
drop trigger if exists trg_coach_payouts_updated_at on public.coach_payouts;
create trigger trg_coach_payouts_updated_at
  before update on public.coach_payouts
  for each row execute function public.handle_updated_at();

-- Strict Row-Level Security
alter table public.coach_payouts enable row level security;

revoke all on public.coach_payouts from public, anon;
grant select, insert, update, delete on public.coach_payouts to authenticated;

drop policy if exists "coach_payouts_admin_all" on public.coach_payouts;
create policy "coach_payouts_admin_all" on public.coach_payouts
  for all
  to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

drop policy if exists "coach_payouts_coach_select_own" on public.coach_payouts;
create policy "coach_payouts_coach_select_own" on public.coach_payouts
  for select
  to authenticated
  using (coach_id = public.current_coach_id());

notify pgrst, 'reload schema';
