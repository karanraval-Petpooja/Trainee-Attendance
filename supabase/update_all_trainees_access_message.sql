-- Only updates the notification text of the existing "all trainees" switch (Trainers page) – nothing else.
create or replace function public.profiles_notify_report_access() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.report_access is distinct from old.report_access then
    insert into notifications (user_id, notification_type, title, message)
    values (new.id, 'system',
            case when new.report_access then 'You can now see all trainees and batches' else 'Access to all trainees removed' end,
            case when new.report_access
                 then 'Trainees & Batches, the Date-wise Calendar and Reports now show every trainer''s batches and attendance (choose a trainer at the top). You still mark attendance and make changes only for your own trainees.'
                 else 'You now see only your own trainees again.' end);
  end if;
  return new;
end $$;
