-- =====================================================================
-- TCD / LWD typed with the wrong year (e.g. Mohammad Abdallah Fayyad Al Azamat: DOJ 08-Dec-26, TCD 08-Dec-27).
-- STEP 1 only SHOWS trainees whose TCD / LWD is more than 6 months after the training start – usually a typo.
-- STEP 2 fixes ONE trainee: put the right date in, run it. Attendance is not touched.
-- =====================================================================

-- STEP 1 (check)
select employee_code, name, joining_date, tcd_lwd, exit_reason
from public.trainees
where deleted_at is null and tcd_lwd is not null
  and tcd_lwd > coalesce((training_periods -> (jsonb_array_length(training_periods) - 1) ->> 'start')::date, joining_date) + 183
order by tcd_lwd desc;

-- STEP 2 (fix) – Mohammad Abdallah Fayyad Al Azamat → TCD 08-Dec-2026
update public.trainees
set training_periods = jsonb_set(training_periods, array[(jsonb_array_length(training_periods) - 1)::text, 'end'], to_jsonb('2026-12-08'::date))
where deleted_at is null and name ilike '%fayyad%azamat%' and tcd_lwd = '2027-12-08';

select name, joining_date, tcd_lwd, exit_reason from public.trainees where name ilike '%fayyad%azamat%';
