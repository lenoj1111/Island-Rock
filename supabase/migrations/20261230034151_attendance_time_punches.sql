-- Add AM/PM punch fields and derive payroll day fractions from completed shifts.
alter table public.attendance
  add column if not exists morning_in time,
  add column if not exists morning_out time,
  add column if not exists afternoon_in time,
  add column if not exists afternoon_out time;

alter table public.attendance
  drop constraint if exists attendance_status_check,
  drop constraint if exists attendance_morning_pair_check,
  drop constraint if exists attendance_afternoon_pair_check;

alter table public.attendance
  add constraint attendance_status_check
    check (status in ('present', 'in_progress', 'absent', 'on_leave')),
  add constraint attendance_morning_pair_check
    check (morning_out is null or (morning_in is not null and morning_out > morning_in)),
  add constraint attendance_afternoon_pair_check
    check (afternoon_out is null or (afternoon_in is not null and afternoon_out > afternoon_in));

create or replace function public.fn_set_attendance_rate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_default_rate numeric(10,2);
  v_completed_periods integer;
begin
  if new.status in ('absent', 'on_leave') then
    new.day_fraction := 0.00;
    new.daily_rate_snapshot := 0.00;
  elsif new.morning_in is not null
     or new.morning_out is not null
     or new.afternoon_in is not null
     or new.afternoon_out is not null then
    v_completed_periods :=
      (case when new.morning_in is not null and new.morning_out is not null then 1 else 0 end)
      + (case when new.afternoon_in is not null and new.afternoon_out is not null then 1 else 0 end);
    new.day_fraction := v_completed_periods * 0.50;
    new.status := case when v_completed_periods > 0 then 'present' else 'in_progress' end;
  elsif new.status = 'in_progress' then
    new.day_fraction := 0.00;
  end if;

  if new.status = 'present' then
    if new.daily_rate_snapshot is null
       or (tg_op = 'UPDATE' and old.status <> 'present' and new.daily_rate_snapshot = 0.00) then
      select default_daily_rate into v_default_rate
      from public.employees
      where id = new.employee_id;

      new.daily_rate_snapshot := v_default_rate;
    end if;
  end if;

  return new;
end;
$$;

notify pgrst, 'reload schema';
