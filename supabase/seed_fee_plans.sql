-- Optional: Run separately in Supabase SQL Editor ONLY if you want to pre-seed
-- Coimbatore Chess Centre's default fee plans.
insert into public.fee_plans (name, description, class_type, classes_included, duration_days, amount, currency, inr_equivalent)
values
  ('Offline Group (Mon–Sat, 5:30–7:00 PM IST)', 'In-person academy group coaching, Mon–Sat evenings.', 'offline_group', 24, 30, 1600, 'INR', 1600),
  ('Online Group of 8 (Monthly)', 'Structured online cohort of up to 8 students.', 'online_group_8', 8, 30, 1500, 'INR', 1500),
  ('Online Group of 4 (8 Classes)', 'Focused small pod of 4 students for faster growth.', 'online_group_4', 8, 30, 3500, 'INR', 3500),
  ('Private 1-on-1 India (8 Classes)', 'Dedicated titled coach tailored curriculum.', 'one_on_one', 8, 30, 6400, 'INR', 6400),
  ('Private 1-on-1 Global (8 Classes)', 'International 1-on-1 coaching billed in USD.', 'one_on_one', 8, 30, 75, 'USD', 6300)
on conflict (name) do nothing;
