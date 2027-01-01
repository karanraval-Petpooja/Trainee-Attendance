-- =====================================================================
-- E CODE FROM CONTACT DETAILS, BY DOJ.
-- Trainees without an E Code get it from Contact Details (the HR employee list), matched by:
--   1) official email, 2) personal email, 3) the same name + DOJ (within 3 days) – only when exactly one person matches.
-- Also fills a missing official email / mobile from the same contact. Nothing that is already filled is changed.
-- • "Fetch E Codes" button on Trainees & Batches (manager) runs it any time.
-- • Runs automatically every day at 09:31 AM too.
-- Run once in Supabase → SQL Editor.
-- =====================================================================
alter table public.contacts add column if not exists joining_date date;

create or replace function public.fill_trainee_codes() returns table (trainee text, doj date, e_code text, matched_by text)
language plpgsql security definer set search_path = public as $$
declare t record; c record; hits int; how text;
begin
  if auth.uid() is not null and not public.is_manager() then raise exception 'Only a manager can do this'; end if;
  for t in
    select tr.* from trainees tr
    where tr.deleted_at is null and coalesce(trim(tr.employee_code), '') = ''
  loop
    c := null; how := null;
    -- 1) official email
    if coalesce(t.official_email, '') <> '' then
      select ct.* into c from contacts ct where ct.employee_code is not null and lower(ct.official_email) = lower(t.official_email) limit 1;
      if c.employee_code is not null then how := 'official email'; end if;
    end if;
    -- 2) personal email
    if how is null and coalesce(t.personal_email, '') <> '' then
      select ct.* into c from contacts ct where ct.employee_code is not null
        and (lower(ct.personal_email) = lower(t.personal_email) or lower(ct.official_email) = lower(t.personal_email)) limit 1;
      if c.employee_code is not null then how := 'personal email'; end if;
    end if;
    -- 3) same name + DOJ (± 3 days), only if exactly one person matches
    if how is null then
      select count(*) into hits from contacts ct
      where ct.employee_code is not null and ct.joining_date is not null
        and lower(regexp_replace(trim(ct.name), '\s+', ' ', 'g')) = lower(regexp_replace(trim(t.name), '\s+', ' ', 'g'))
        and abs(ct.joining_date - t.joining_date) <= 3;
      if hits = 1 then
        select ct.* into c from contacts ct
        where ct.employee_code is not null and ct.joining_date is not null
          and lower(regexp_replace(trim(ct.name), '\s+', ' ', 'g')) = lower(regexp_replace(trim(t.name), '\s+', ' ', 'g'))
          and abs(ct.joining_date - t.joining_date) <= 3;
        how := 'name + DOJ';
      end if;
    end if;
    continue when how is null;
    -- never give a code that another trainee already has
    continue when exists (select 1 from trainees x where x.id <> t.id and x.deleted_at is null and trim(x.employee_code) = trim(c.employee_code));
    update trainees set
      employee_code  = c.employee_code,
      official_email = coalesce(nullif(official_email, ''), c.official_email),
      phone          = coalesce(nullif(phone, ''), c.phone)
    where id = t.id;
    trainee := t.name; doj := t.joining_date; e_code := c.employee_code; matched_by := how;
    return next;
  end loop;
end $$;
grant execute on function public.fill_trainee_codes() to authenticated;

select cron.unschedule('fill-trainee-codes') where exists (select 1 from cron.job where jobname = 'fill-trainee-codes');
select cron.schedule('fill-trainee-codes', '1 4 * * *', $$select count(*) from public.fill_trainee_codes()$$);   -- 09:31 India time

notify pgrst, 'reload schema';

-- run once now: who got an E Code
select * from public.fill_trainee_codes();
