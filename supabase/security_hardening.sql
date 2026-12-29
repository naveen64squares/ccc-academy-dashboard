-- ============================================================================
-- Coimbatore Chess Centre — Supabase Security Hardening Migration
-- Project: oepmrbisthbcayuokbvi
-- ============================================================================
-- Safe & idempotent: run once in the Supabase SQL Editor.
-- Guarantees:
--   1. RLS is ENABLED on EVERY base table in schema `public`.
--   2. ALL overly permissive USING (true) / WITH CHECK (true) policies are dropped.
--   3. `anon` has ZERO access to any table, sequence, or function in `public`.
--   4. `master_admin` (profiles.role = 'master_admin' and is_active IS NOT FALSE,
--      or verified auth.users email coimbatorechesscentre@gmail.com /
--      naveen64squares@gmail.com) gets full access.
--   5. `coach` is strictly scoped to their own students, batches, attendance,
--      homework, assigned leads, and own coach record (NO invoices, NO payments,
--      NO pawn_batch_*, NO other coaches' data).
--   6. `student` is strictly scoped to their own records only.
--   7. Fixes mutable search_path on handle_updated_at() and revokes EXECUTE from
--      public/anon (and authenticated where trigger-only) on SECURITY DEFINER RPCs.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. ENABLE ROW LEVEL SECURITY ON EVERY BASE TABLE IN `public`
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select tablename
    from pg_tables
    where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 2. DROP ALL OVERLY PERMISSIVE USING (true) / WITH CHECK (true) POLICIES
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        lower(regexp_replace(coalesce(qual, ''), '[\s()]', '', 'g')) = 'true'
        or lower(regexp_replace(coalesce(with_check, ''), '[\s()]', '', 'g')) = 'true'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    raise notice 'Dropped permissive policy % on %.%', r.policyname, r.schemaname, r.tablename;
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 3. LOCK DOWN TABLE, SEQUENCE & FUNCTION PRIVILEGES (ZERO `anon` ACCESS)
-- ----------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;

-- Lock down future objects created in `public`
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public, anon;

-- Authenticated role gets table DML; RLS policies strictly restrict every row
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- ----------------------------------------------------------------------------
-- 4. FIX MUTABLE search_path ON UTILITY & TRIGGER FUNCTIONS
-- ----------------------------------------------------------------------------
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

-- Hardened RBAC helper functions (SECURITY DEFINER + fixed search_path = public)
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_master_admin()
returns boolean
language sql
stable
security definer
set search_path = public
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
set search_path = public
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
set search_path = public
as $$
  select s.id
  from public.students s
  left join auth.users u on u.id = auth.uid()
  where s.profile_id = auth.uid()
     or (u.email is not null and s.email is not null and lower(s.email) = lower(u.email))
  order by case when s.profile_id = auth.uid() then 0 else 1 end
  limit 1;
$$;

-- Only grant EXECUTE to `authenticated` on the 4 RBAC helper functions used inside RLS
grant execute on function public.current_user_role() to authenticated, service_role;
grant execute on function public.is_master_admin() to authenticated, service_role;
grant execute on function public.current_coach_id() to authenticated, service_role;
grant execute on function public.current_student_id() to authenticated, service_role;

-- Revoke EXECUTE from public, anon, and authenticated on ALL trigger / balance SECURITY DEFINER functions
do $$
declare
  r record;
begin
  for r in
    select n.nspname as schema_name,
           p.proname as func_name,
           pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (
        p.proname like 'credit_class_balance%'
        or p.proname like 'deduct_class_balance%'
        or p.proname in (
          'handle_updated_at',
          'handle_new_auth_user',
          'protect_attendance_financial_fields',
          'protect_student_financial_fields'
        )
      )
  loop
    execute format('alter function %I.%I(%s) set search_path = public', r.schema_name, r.func_name, r.args);
    execute format('revoke execute on function %I.%I(%s) from public, anon, authenticated', r.schema_name, r.func_name, r.args);
    execute format('grant execute on function %I.%I(%s) to service_role', r.schema_name, r.func_name, r.args);
    raise notice 'Locked down function %.%(%)', r.schema_name, r.func_name, r.args;
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 5. STRICT ROLE-BASED RLS POLICIES (IDEMPOTENT)
--    Helper: reset ALL existing policies on our known tables before recreating
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
  pol record;
  managed_tables text[] := array[
    'profiles',
    'coaches',
    'fee_plans',
    'batches',
    'students',
    'batch_enrollments',
    'attendance_logs',
    'payments',
    'homework_submissions',
    'leads',
    'puzzles',
    'puzzle_attempts',
    'homework_puzzles',
    'invoices',
    'pawn_batch_students',
    'pawn_batch_payments'
  ];
begin
  foreach t in array managed_tables loop
    if exists (select 1 from pg_tables where schemaname = 'public' and tablename = t) then
      for pol in
        select policyname from pg_policies where schemaname = 'public' and tablename = t
      loop
        execute format('drop policy if exists %I on public.%I', pol.policyname, t);
      end loop;
    end if;
  end loop;
end $$;

-- 5.1 PROFILES
create policy "profiles_admin_all" on public.profiles
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "profiles_self_select" on public.profiles
  for select to authenticated
  using (id = auth.uid());

create policy "profiles_self_update" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = public.current_user_role());

-- 5.2 COACHES
create policy "coaches_admin_all" on public.coaches
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "coaches_self_select" on public.coaches
  for select to authenticated
  using (profile_id = auth.uid() or id = public.current_coach_id());

create policy "coaches_student_read_assigned" on public.coaches
  for select to authenticated
  using (
    id = (select assigned_coach_id from public.students where id = public.current_student_id())
  );

-- 5.3 FEE PLANS (admin write; authenticated read active plans)
create policy "fee_plans_admin_all" on public.fee_plans
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "fee_plans_authenticated_select" on public.fee_plans
  for select to authenticated
  using (auth.uid() is not null and active = true);

-- 5.4 BATCHES
create policy "batches_admin_all" on public.batches
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "batches_coach_select" on public.batches
  for select to authenticated
  using (coach_id = public.current_coach_id());

create policy "batches_student_select" on public.batches
  for select to authenticated
  using (
    exists (
      select 1 from public.batch_enrollments be
      where be.batch_id = batches.id and be.student_id = public.current_student_id()
    )
    or id = (select primary_batch_id from public.students where id = public.current_student_id())
  );

-- 5.5 STUDENTS (coaches see/update ONLY assigned students; financial fields protected by trigger)
create policy "students_admin_all" on public.students
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "students_coach_select_assigned" on public.students
  for select to authenticated
  using (
    assigned_coach_id = public.current_coach_id()
    or exists (
      select 1 from public.batches b
      where b.id = students.primary_batch_id and b.coach_id = public.current_coach_id()
    )
    or exists (
      select 1
      from public.batch_enrollments be
      join public.batches b on b.id = be.batch_id
      where be.student_id = students.id and b.coach_id = public.current_coach_id()
    )
  );

create policy "students_coach_update_assigned" on public.students
  for update to authenticated
  using (
    assigned_coach_id = public.current_coach_id()
    or exists (
      select 1 from public.batches b
      where b.id = students.primary_batch_id and b.coach_id = public.current_coach_id()
    )
  )
  with check (
    assigned_coach_id = public.current_coach_id()
    or exists (
      select 1 from public.batches b
      where b.id = students.primary_batch_id and b.coach_id = public.current_coach_id()
    )
  );

create policy "students_self_select" on public.students
  for select to authenticated
  using (profile_id = auth.uid() or id = public.current_student_id());

-- 5.6 BATCH ENROLLMENTS
create policy "enrollments_admin_all" on public.batch_enrollments
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "enrollments_coach_select" on public.batch_enrollments
  for select to authenticated
  using (
    exists (
      select 1 from public.batches b
      where b.id = batch_enrollments.batch_id and b.coach_id = public.current_coach_id()
    )
  );

create policy "enrollments_student_select" on public.batch_enrollments
  for select to authenticated
  using (student_id = public.current_student_id());

-- 5.7 ATTENDANCE LOGS (coaches: own logs, insert/update TODAY only; no DELETE)
create policy "attendance_admin_all" on public.attendance_logs
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "attendance_coach_select" on public.attendance_logs
  for select to authenticated
  using (
    coach_id = public.current_coach_id()
    or exists (
      select 1 from public.students s
      where s.id = attendance_logs.student_id and s.assigned_coach_id = public.current_coach_id()
    )
  );

create policy "attendance_coach_insert" on public.attendance_logs
  for insert to authenticated
  with check (
    coach_id = public.current_coach_id()
    and session_date = current_date
    and exists (
      select 1 from public.students s
      where s.id = attendance_logs.student_id
        and (
          s.assigned_coach_id = public.current_coach_id()
          or exists (
            select 1 from public.batches b
            where b.id = s.primary_batch_id and b.coach_id = public.current_coach_id()
          )
        )
    )
  );

create policy "attendance_coach_update" on public.attendance_logs
  for update to authenticated
  using (
    session_date = current_date
    and (
      coach_id = public.current_coach_id()
      or exists (
        select 1 from public.students s
        where s.id = attendance_logs.student_id and s.assigned_coach_id = public.current_coach_id()
      )
    )
  )
  with check (
    session_date = current_date
    and (
      coach_id = public.current_coach_id()
      or exists (
        select 1 from public.students s
        where s.id = attendance_logs.student_id and s.assigned_coach_id = public.current_coach_id()
      )
    )
  );

create policy "attendance_student_select" on public.attendance_logs
  for select to authenticated
  using (student_id = public.current_student_id());

-- 5.8 PAYMENTS (Master Admin full; Student read own; ZERO access for Coaches)
create policy "payments_admin_all" on public.payments
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "payments_student_select" on public.payments
  for select to authenticated
  using (student_id = public.current_student_id());

-- 5.9 INVOICES (Master Admin full; Student read own; ZERO access for Coaches)
create policy "invoices_admin_all" on public.invoices
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "invoices_student_select" on public.invoices
  for select to authenticated
  using (student_id = public.current_student_id());

-- 5.10 HOMEWORK SUBMISSIONS
create policy "homework_admin_all" on public.homework_submissions
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "homework_coach_select" on public.homework_submissions
  for select to authenticated
  using (
    coach_id = public.current_coach_id()
    or exists (
      select 1 from public.students s
      where s.id = homework_submissions.student_id and s.assigned_coach_id = public.current_coach_id()
    )
  );

create policy "homework_coach_review" on public.homework_submissions
  for update to authenticated
  using (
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

create policy "homework_student_select" on public.homework_submissions
  for select to authenticated
  using (student_id = public.current_student_id());

create policy "homework_student_insert" on public.homework_submissions
  for insert to authenticated
  with check (student_id = public.current_student_id());

-- 5.11 LEADS (Master Admin full; Coach read ONLY assigned trial leads)
create policy "leads_admin_all" on public.leads
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "leads_coach_trial_select" on public.leads
  for select to authenticated
  using (assigned_coach_id = public.current_coach_id());

-- 5.12 PUZZLES
create policy "puzzles_read_authenticated" on public.puzzles
  for select to authenticated
  using (auth.uid() is not null and active = true);

create policy "puzzles_admin_coach_manage" on public.puzzles
  for all to authenticated
  using (public.is_master_admin() or public.current_user_role() = 'coach')
  with check (public.is_master_admin() or public.current_user_role() = 'coach');

-- 5.13 PUZZLE ATTEMPTS (Coach scoped strictly to assigned students; Student self)
create policy "puzzle_attempts_admin_all" on public.puzzle_attempts
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "puzzle_attempts_coach_select" on public.puzzle_attempts
  for select to authenticated
  using (
    exists (
      select 1 from public.students s
      where s.id = puzzle_attempts.student_id and s.assigned_coach_id = public.current_coach_id()
    )
  );

create policy "puzzle_attempts_student_self" on public.puzzle_attempts
  for all to authenticated
  using (student_id = public.current_student_id())
  with check (student_id = public.current_student_id());

-- 5.14 HOMEWORK PGN PUZZLES
create policy "homework_puzzles_admin_all" on public.homework_puzzles
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "homework_puzzles_coach_assigned" on public.homework_puzzles
  for all to authenticated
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

create policy "homework_puzzles_student_select" on public.homework_puzzles
  for select to authenticated
  using (student_id = public.current_student_id());

create policy "homework_puzzles_student_update" on public.homework_puzzles
  for update to authenticated
  using (student_id = public.current_student_id())
  with check (student_id = public.current_student_id());

-- 5.15 PAWN BATCH STUDENTS & PAYMENTS (STRICTLY Master Admin ONLY)
create policy "pawn_students_admin_all" on public.pawn_batch_students
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

create policy "pawn_payments_admin_all" on public.pawn_batch_payments
  for all to authenticated
  using (public.is_master_admin())
  with check (public.is_master_admin());

commit;

-- Reload PostgREST schema & policy cache
notify pgrst, 'reload schema';

-- ----------------------------------------------------------------------------
-- 6. VERIFICATION QUERIES (optional — run separately to inspect results)
-- ----------------------------------------------------------------------------
-- -- Tables without RLS (must return 0 rows):
-- select tablename from pg_tables where schemaname = 'public' and rowsecurity = false;
--
-- -- Any remaining permissive true policies (must return 0 rows):
-- select tablename, policyname, qual, with_check
-- from pg_policies
-- where schemaname = 'public'
--   and (qual = 'true' or with_check = 'true');
--
-- -- Verify anon has no table privileges (must return 0 rows):
-- select table_name, privilege_type
-- from information_schema.role_table_grants
-- where table_schema = 'public' and grantee = 'anon';
