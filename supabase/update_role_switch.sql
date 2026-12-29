-- =====================================================================
-- Manager ⇄ Trainer switch for one person (Durgesh Shukla).
-- He keeps TWO accounts that are linked: his manager login and a trainer login.
-- A "Switch to Trainer / Manager" button in the top bar moves between them without a password.
-- Nothing else changes. Run once in Supabase → SQL Editor, AFTER the trainer account exists
-- (Data & Setup → Trainers → Add trainer, email durgesh.shukla+trainer@petpooja.com).
-- =====================================================================
alter table public.profiles add column if not exists linked_profile_id uuid references public.profiles(id) on delete set null;

-- link the two accounts both ways
with m as (select id from public.profiles where lower(email) = 'durgesh.shukla@petpooja.com' and role = 'manager'),
     t as (select id from public.profiles where lower(email) = 'durgesh.shukla+trainer@petpooja.com' and role = 'trainer')
update public.profiles p
set linked_profile_id = case when p.id = (select id from m) then (select id from t) else (select id from m) end
where p.id in ((select id from m), (select id from t));

notify pgrst, 'reload schema';

-- Check: two rows, each pointing at the other
select name, email, role, linked_profile_id from public.profiles where linked_profile_id is not null;
