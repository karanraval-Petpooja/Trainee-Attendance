-- =====================================================================
-- After the trainer marks "Training complete", the trainee needs no attendance from the next day –
-- also when the manager's handover has a later TCD. No missed-attendance alerts for those days.
-- A "Training complete" date from an EARLIER training (before a retraining / rejoin) no longer blocks the new one.
-- Only this one check changes. No data is changed. Run once in Supabase → SQL Editor.
-- =====================================================================
create or replace function public.trainee_needs_mark(t public.trainees, d date) returns boolean
language sql stable as $f$
  select public.trainee_active_on(t, d)
     and (t.trainer_handover_date is null
          or d <= t.trainer_handover_date
          -- the date belongs to an earlier training: ignore it
          or t.trainer_handover_date < coalesce(
               (t.training_periods -> (jsonb_array_length(t.training_periods) - 1) ->> 'start')::date,
               t.joining_date))
$f$;

-- Alerts already raised for those days are cleared by the next automatic check (every 15 minutes).

notify pgrst, 'reload schema';
