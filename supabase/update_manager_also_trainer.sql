-- =====================================================================
-- One login, two views: a MANAGER who also trains (Durgesh Shukla, durgesh.shukla@petpooja.com).
-- • profiles.also_trainer = true → he is accepted everywhere a trainer is needed: Switch trainer,
--   New batch, retraining trainer, missed-attendance reminders, KPI, reports.
-- • In the app he gets a "Trainer view / Manager view" switch in the top bar.
-- His manager rights stay exactly as they are. No data is changed. Run once in Supabase → SQL Editor.
-- =====================================================================
alter table public.profiles add column if not exists also_trainer boolean not null default false;
update public.profiles set also_trainer = true
where lower(email) = 'durgesh.shukla@petpooja.com' and role = 'manager';

-- The database functions that only accept trainers ("role = 'trainer'") also accept a manager who trains.
-- Your CURRENT functions are updated in place – only that one condition changes; checks that limit what a
-- trainer may do ("me.role = 'trainer' …") are not touched.
do $$
declare f record; def text; newdef text; n int := 0;
begin
  for f in
    select p.oid, p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) ~ '[^.a-z_]role = ''trainer'''
  loop
    def := pg_get_functiondef(f.oid);
    newdef := regexp_replace(def, '([^.a-z_(])role = ''trainer''', '\1(role = ''trainer'' or coalesce(also_trainer, false))', 'g');
    if newdef <> def then
      execute newdef;
      n := n + 1;
      raise notice 'updated: %', f.proname;
    end if;
  end loop;
  raise notice '% function(s) updated', n;
end $$;

notify pgrst, 'reload schema';

-- Check: he is marked as also a trainer
select name, email, role, also_trainer from public.profiles where also_trainer;
