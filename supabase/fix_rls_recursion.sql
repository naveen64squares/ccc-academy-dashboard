-- ============================================================================
-- Coimbatore Chess Centre — Fix Infinite RLS Recursion on `public.batches`
-- Project: oepmrbisthbcayuokbvi
-- ============================================================================
-- Root Cause:
--   1. `batches` policy queried `batch_enrollments` AND `students`.
--   2. `batch_enrollments` policy queried `batches` back  -> CYCLE!
--   3. `students` policy queried `batches` back           -> CYCLE!
--   4. `coaches` policy queried `students` -> `batches`   -> triggers on Coaches page!
--
-- Fix:
--   Break every cross-table policy lookup using small SECURITY DEFINER helpers
--   with `SET search_path = ''` and fully schema-qualified table names.
--   Zero change to access rules; strict RBAC remains identical.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. HARDENED SECURITY DEFINER HELPERS (SET search_path = '')
-- ----------------------------------------------------------------------------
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

-- New cycle-breaking cross-table lookup helpers (bypass RLS cleanly inside function)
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

-- Restrict helper execution strictly to authenticated & service_role (zero anon/public)
revoke execute on function public.current_user_role() from public, anon;
revoke execute on function public.is_master_admin() from public, anon;
revoke execute on function public.current_coach_id() from public, anon;
revoke execute on function public.current_student_id() from public, anon;
revoke execute on function public.is_coach_of_batch(uuid) from public, anon;
revoke execute on function public.is_coach_of_student(uuid) from public, anon;
revoke execute on function public.is_student_in_batch(uuid) from public, anon;
revoke execute on function public.student_assigned_coach_id(uuid) from public, anon;

grant execute on function public.current_user_role() to authenticated, service_role;
grant execute on function public.is_master_admin() to authenticated, service_role;
grant execute on function public.current_coach_id() to authenticated, service_role;
grant execute on function public.current_student_id() to authenticated, service_role;
grant execute on function public.is_coach_of_batch(uuid) to authenticated, service_role;
grant execute on function public.is_coach_of_student(uuid) to authenticated, service_role;
grant execute on function public.is_student_in_batch(uuid) to authenticated, service_role;
grant execute on function public.student_assigned_coach_id(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. REPLACE CYCLIC POLICIES (ZERO DIRECT CROSS-TABLE SUBQUERIES)
-- ----------------------------------------------------------------------------

-- COACHES
drop policy if exists "coaches_student_read_assigned" on public.coaches;
create policy "coaches_student_read_assigned" on public.coaches
  for select to authenticated
  using (id = public.student_assigned_coach_id(public.current_student_id()));

-- BATCHES
drop policy if exists "batches_student_select" on public.batches;
create policy "batches_student_select" on public.batches
  for select to authenticated
  using (public.is_student_in_batch(id));

-- BATCH ENROLLMENTS
drop policy if exists "enrollments_coach_select" on public.batch_enrollments;
create policy "enrollments_coach_select" on public.batch_enrollments
  for select to authenticated
  using (public.is_coach_of_batch(batch_id));

-- STUDENTS
drop policy if exists "students_coach_select_assigned" on public.students;
create policy "students_coach_select_assigned" on public.students
  for select to authenticated
  using (public.is_coach_of_student(id));

drop policy if exists "students_coach_update_assigned" on public.students;
create policy "students_coach_update_assigned" on public.students
  for update to authenticated
  using (
    assigned_coach_id = public.current_coach_id()
    or (primary_batch_id is not null and public.is_coach_of_batch(primary_batch_id))
  )
  with check (
    assigned_coach_id = public.current_coach_id()
    or (primary_batch_id is not null and public.is_coach_of_batch(primary_batch_id))
  );

-- ATTENDANCE LOGS
drop policy if exists "attendance_coach_select" on public.attendance_logs;
create policy "attendance_coach_select" on public.attendance_logs
  for select to authenticated
  using (
    coach_id = public.current_coach_id()
    or public.is_coach_of_student(student_id)
  );

drop policy if exists "attendance_coach_insert" on public.attendance_logs;
create policy "attendance_coach_insert" on public.attendance_logs
  for insert to authenticated
  with check (
    coach_id = public.current_coach_id()
    and session_date = current_date
    and public.is_coach_of_student(student_id)
  );

drop policy if exists "attendance_coach_update" on public.attendance_logs;
create policy "attendance_coach_update" on public.attendance_logs
  for update to authenticated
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

-- HOMEWORK SUBMISSIONS
drop policy if exists "homework_coach_select" on public.homework_submissions;
create policy "homework_coach_select" on public.homework_submissions
  for select to authenticated
  using (
    coach_id = public.current_coach_id()
    or public.is_coach_of_student(student_id)
  );

drop policy if exists "homework_coach_review" on public.homework_submissions;
create policy "homework_coach_review" on public.homework_submissions
  for update to authenticated
  using (
    coach_id = public.current_coach_id()
    or public.is_coach_of_student(student_id)
  )
  with check (
    coach_id = public.current_coach_id()
    or public.is_coach_of_student(student_id)
  );

-- PUZZLE ATTEMPTS
drop policy if exists "puzzle_attempts_coach_select" on public.puzzle_attempts;
create policy "puzzle_attempts_coach_select" on public.puzzle_attempts
  for select to authenticated
  using (public.is_coach_of_student(student_id));

-- HOMEWORK PGN PUZZLES
drop policy if exists "homework_puzzles_coach_assigned" on public.homework_puzzles;
create policy "homework_puzzles_coach_assigned" on public.homework_puzzles
  for all to authenticated
  using (
    coach_id = public.current_coach_id()
    or public.is_coach_of_student(student_id)
  )
  with check (
    coach_id = public.current_coach_id()
    or public.is_coach_of_student(student_id)
  );

commit;

notify pgrst, 'reload schema';
