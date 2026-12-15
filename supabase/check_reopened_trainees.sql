-- Trainees who show "in training" but probably finished (only READS, changes nothing).
-- Probable handover date already passed, or a sheet "Retraining" split after a finished training.
select t.employee_code, t.name, b.code as batch, p.name as trainer, t.joining_date,
       t.probable_handover_date, t.training_periods
from public.trainees t
left join public.batches b on b.id = t.batch_id
left join public.profiles p on p.id = t.trainer_id
where t.deleted_at is null and t.status = 'active' and t.exit_reason is null and t.tcd_lwd is null
  and (t.probable_handover_date < current_date
       or jsonb_array_length(t.training_periods) > 1)
order by t.probable_handover_date nulls last, t.name;
