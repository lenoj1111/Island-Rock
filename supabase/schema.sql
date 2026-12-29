-- Water Refilling Station Management System (Philippines - PHP / ₱)
-- Complete PostgreSQL / Supabase Schema, Views, Triggers, RLS Policies, and RPCs

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. PROFILES & AUTH HELPERS
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('owner', 'encoder')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create or replace function public.is_owner()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'owner'
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('owner', 'encoder')
  );
$$;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id or public.is_owner());

create policy "Owners can manage profiles"
  on public.profiles for all
  using (public.is_owner())
  with check (public.is_owner());

-- ============================================================================
-- 2. EMPLOYEES & SUBSTITUTES
-- ============================================================================
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  contact_info text,
  position text not null,
  employment_type text not null default 'regular' check (employment_type in ('regular', 'substitute')),
  default_daily_rate numeric(10,2),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now()
);

alter table public.employees enable row level security;

-- Only Owner can read/write employees table directly (contains default_daily_rate)
create policy "Owners have full access to employees"
  on public.employees for all
  using (public.is_owner())
  with check (public.is_owner());

-- Restricted directory view for Encoder & Owner (no rate column)
create or replace view public.employee_directory as
select
  id,
  full_name,
  position,
  employment_type,
  status
from public.employees
where status = 'active';

grant select on public.employee_directory to authenticated;

-- RPC for Encoder/Owner to register new employee/substitute with NULL rate
create or replace function public.register_employee(
  p_full_name text,
  p_position text,
  p_contact_info text default null,
  p_employment_type text default 'substitute'
)
returns table (
  id uuid,
  full_name text,
  "position" text,
  employment_type text,
  status text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := trim(coalesce(p_full_name, ''));
  v_pos text := trim(coalesce(p_position, ''));
  v_type text := coalesce(p_employment_type, 'substitute');
begin
  if not public.is_staff() then
    raise exception 'Unauthorized: staff account required';
  end if;

  if v_name = '' then
    raise exception 'Full name is required';
  end if;

  if v_pos = '' then
    raise exception 'Position is required';
  end if;

  if v_type not in ('regular', 'substitute') then
    raise exception 'Invalid employment_type';
  end if;

  -- Optional guard: if encoder, force substitute only
  if not public.is_owner() then
    v_type := 'substitute';
  end if;

  return query
  insert into public.employees (full_name, contact_info, position, employment_type, default_daily_rate, status)
  values (v_name, nullif(trim(coalesce(p_contact_info, '')), ''), v_pos, v_type, null, 'active')
  returning employees.id, employees.full_name, employees."position", employees.employment_type, employees.status;
end;
$$;

grant execute on function public.register_employee(text, text, text, text) to authenticated;

-- ============================================================================
-- 3. ATTENDANCE & FLEXIBLE DAILY PAY
-- ============================================================================
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  work_date date not null,
  status text not null check (status in ('present', 'in_progress', 'absent', 'on_leave')),
  day_fraction numeric(4,2) not null default 1.00 check (day_fraction >= 0 and day_fraction <= 2.00),
  morning_in time,
  morning_out time,
  afternoon_in time,
  afternoon_out time,
  daily_rate_snapshot numeric(10,2),
  bonus_amount numeric(10,2) not null default 0.00,
  rate_override_reason text,
  covering_for_id uuid references public.employees(id) on delete set null,
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint attendance_unique_emp_date unique (employee_id, work_date),
  constraint attendance_no_self_cover check (covering_for_id is null or covering_for_id <> employee_id),
  constraint attendance_morning_pair_check check (
    morning_out is null or (morning_in is not null and morning_out > morning_in)
  ),
  constraint attendance_afternoon_pair_check check (
    afternoon_out is null or (afternoon_in is not null and afternoon_out > afternoon_in)
  )
);

alter table public.attendance enable row level security;

create policy "Staff can view and log attendance"
  on public.attendance for select
  using (public.is_staff());

create policy "Staff can insert attendance"
  on public.attendance for insert
  with check (public.is_staff());

create policy "Staff can update attendance"
  on public.attendance for update
  using (public.is_staff())
  with check (public.is_staff());

create policy "Owners can delete attendance"
  on public.attendance for delete
  using (public.is_owner());

-- Rate snapshotting trigger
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

drop trigger if exists trg_set_attendance_rate on public.attendance;
create trigger trg_set_attendance_rate
  before insert or update on public.attendance
  for each row
  execute function public.fn_set_attendance_rate();

-- ============================================================================
-- 4. CUSTOMERS, PRODUCTS & FLEXIBLE GALLON PRICING
-- ============================================================================
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_info text,
  address text,
  notes text,
  created_at timestamptz not null default now()
);

alter table public.customers enable row level security;

create policy "Staff can read customers"
  on public.customers for select
  using (public.is_staff());

create policy "Staff can insert customers"
  on public.customers for insert
  with check (public.is_staff());

create policy "Staff can update customers"
  on public.customers for update
  using (public.is_staff())
  with check (public.is_staff());

create policy "Owners can delete customers"
  on public.customers for delete
  using (public.is_owner());

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  container_type text not null check (container_type in ('slim', 'round', '10L', 'other')),
  default_price numeric(10,2) not null,
  delivery_price numeric(10,2),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.products enable row level security;

create policy "Staff can read products"
  on public.products for select
  using (public.is_staff());

create policy "Owners can manage products"
  on public.products for all
  using (public.is_owner())
  with check (public.is_owner());

create table if not exists public.customer_prices (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  custom_price numeric(10,2) not null,
  created_at timestamptz not null default now(),
  unique (customer_id, product_id)
);

alter table public.customer_prices enable row level security;

create policy "Staff can read customer_prices"
  on public.customer_prices for select
  using (public.is_staff());

create policy "Owners can manage customer_prices"
  on public.customer_prices for all
  using (public.is_owner())
  with check (public.is_owner());

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  order_date date not null default current_date,
  regular_amount numeric(10,2) not null default 0.00,
  discount_amount numeric(10,2) not null default 0.00,
  final_amount numeric(10,2) generated always as (regular_amount - discount_amount) stored,
  payment_status text not null default 'paid' check (payment_status in ('paid', 'unpaid', 'partial')),
  amount_paid numeric(10,2) not null default 0.00,
  payment_method text not null default 'cash' check (payment_method in ('cash', 'gcash', 'bank', 'credit')),
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.orders enable row level security;

create policy "Staff can read orders"
  on public.orders for select
  using (public.is_staff());

create policy "Staff can insert orders"
  on public.orders for insert
  with check (public.is_staff());

create policy "Staff can update orders"
  on public.orders for update
  using (public.is_staff())
  with check (public.is_staff());

create policy "Owners can delete orders"
  on public.orders for delete
  using (public.is_owner());

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  description text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(10,2) not null,
  standard_unit_price numeric(10,2) not null,
  price_override_reason text,
  line_total numeric(10,2) generated always as (quantity * unit_price) stored,
  is_customer_owned boolean not null default false
);

alter table public.order_items enable row level security;

create policy "Staff can read order_items"
  on public.order_items for select
  using (public.is_staff());

create policy "Staff can insert order_items"
  on public.order_items for insert
  with check (public.is_staff());

create policy "Staff can update order_items"
  on public.order_items for update
  using (public.is_staff())
  with check (public.is_staff());

create policy "Owners can delete order_items"
  on public.order_items for delete
  using (public.is_owner());

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  payment_date date not null default current_date,
  amount numeric(10,2) not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash', 'gcash', 'bank')),
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.payments enable row level security;

create policy "Staff can read payments"
  on public.payments for select
  using (public.is_staff());

create policy "Staff can insert payments"
  on public.payments for insert
  with check (public.is_staff());

create policy "Owners can manage payments"
  on public.payments for all
  using (public.is_owner())
  with check (public.is_owner());

-- ============================================================================
-- 5. GALLON TRACKING LEDGER
-- ============================================================================
create table if not exists public.gallon_transactions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  tx_date date not null default current_date,
  container_type text not null check (container_type in ('slim', 'round', '10L', 'other')),
  tx_type text not null check (tx_type in ('released', 'returned', 'damaged')),
  quantity integer not null check (quantity > 0),
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.gallon_transactions enable row level security;

create policy "Staff can read gallon_transactions"
  on public.gallon_transactions for select
  using (public.is_staff());

create policy "Staff can insert gallon_transactions"
  on public.gallon_transactions for insert
  with check (public.is_staff());

create policy "Owners can update/delete gallon_transactions"
  on public.gallon_transactions for all
  using (public.is_owner())
  with check (public.is_owner());

create or replace view public.customer_gallon_balances as
select
  gt.customer_id,
  c.name as customer_name,
  gt.container_type,
  coalesce(sum(case when gt.tx_type = 'released' then gt.quantity else 0 end), 0)::integer as total_released,
  coalesce(sum(case when gt.tx_type = 'returned' then gt.quantity else 0 end), 0)::integer as total_returned,
  coalesce(sum(case when gt.tx_type = 'damaged' then gt.quantity else 0 end), 0)::integer as total_damaged,
  (
    coalesce(sum(case when gt.tx_type = 'released' then gt.quantity else 0 end), 0)
    - coalesce(sum(case when gt.tx_type = 'returned' then gt.quantity else 0 end), 0)
    - coalesce(sum(case when gt.tx_type = 'damaged' then gt.quantity else 0 end), 0)
  )::integer as outstanding_balance
from public.gallon_transactions gt
join public.customers c on c.id = gt.customer_id
group by gt.customer_id, c.name, gt.container_type;

grant select on public.customer_gallon_balances to authenticated;

-- ============================================================================
-- 6. CASH ADVANCES (OWNER ONLY)
-- ============================================================================
create table if not exists public.cash_advances (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  date_issued date not null default current_date,
  amount_borrowed numeric(10,2) not null check (amount_borrowed > 0),
  repayment_weeks integer,
  weekly_deduction numeric(10,2) not null default 0.00 check (weekly_deduction >= 0),
  remaining_balance numeric(10,2) not null check (remaining_balance >= 0),
  status text not null default 'active' check (status in ('active', 'paid')),
  notes text,
  created_at timestamptz not null default now()
);

alter table public.cash_advances enable row level security;

create policy "Owners only cash_advances"
  on public.cash_advances for all
  using (public.is_owner())
  with check (public.is_owner());

-- ============================================================================
-- 7. WEEKLY PAYROLL (OWNER ONLY)
-- ============================================================================
create table if not exists public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  week_end date not null,
  payday date not null,
  status text not null default 'draft' check (status in ('draft', 'paid')),
  created_at timestamptz not null default now(),
  unique (week_start, week_end)
);

alter table public.payroll_runs enable row level security;

create policy "Owners only payroll_runs"
  on public.payroll_runs for all
  using (public.is_owner())
  with check (public.is_owner());

create table if not exists public.payroll_items (
  id uuid primary key default gen_random_uuid(),
  payroll_run_id uuid not null references public.payroll_runs(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  days_worked numeric(5,2) not null default 0.00,
  gross_pay numeric(10,2) not null default 0.00,
  other_additions numeric(10,2) not null default 0.00,
  other_deductions numeric(10,2) not null default 0.00,
  total_deductions numeric(10,2) not null default 0.00,
  net_pay numeric(10,2) generated always as (gross_pay - total_deductions) stored,
  adjustment_notes text,
  unique (payroll_run_id, employee_id)
);

alter table public.payroll_items enable row level security;

create policy "Owners only payroll_items"
  on public.payroll_items for all
  using (public.is_owner())
  with check (public.is_owner());

create table if not exists public.cash_advance_repayments (
  id uuid primary key default gen_random_uuid(),
  cash_advance_id uuid not null references public.cash_advances(id) on delete cascade,
  payroll_item_id uuid references public.payroll_items(id) on delete set null,
  payment_date date not null default current_date,
  amount numeric(10,2) not null check (amount > 0),
  notes text,
  created_at timestamptz not null default now()
);

alter table public.cash_advance_repayments enable row level security;

create policy "Owners only cash_advance_repayments"
  on public.cash_advance_repayments for all
  using (public.is_owner())
  with check (public.is_owner());

-- Atomic RPC to finalize payroll and record cash advance repayments
create or replace function public.finalize_payroll(
  p_payroll_run_id uuid,
  p_repayments jsonb default '[]'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run record;
  v_missing_rates integer;
  v_item jsonb;
  v_ca_id uuid;
  v_payroll_item_id uuid;
  v_amount numeric(10,2);
  v_new_balance numeric(10,2);
begin
  if not public.is_owner() then
    raise exception 'Unauthorized: owner role required';
  end if;

  select * into v_run
  from public.payroll_runs
  where id = p_payroll_run_id
  for update;

  if not found then
    raise exception 'Payroll run not found';
  end if;

  if v_run.status = 'paid' then
    raise exception 'Payroll run is already marked as paid';
  end if;

  -- Block if any present attendance row in the period has NULL daily_rate_snapshot
  select count(*) into v_missing_rates
  from public.attendance
  where work_date between v_run.week_start and v_run.week_end
    and status = 'present'
    and daily_rate_snapshot is null;

  if v_missing_rates > 0 then
    raise exception 'Cannot finalize payroll: % present shift(s) are missing a daily rate', v_missing_rates;
  end if;

  -- Process cash advance repayments
  for v_item in select * from jsonb_array_elements(coalesce(p_repayments, '[]'::jsonb))
  loop
    v_ca_id := (v_item->>'cash_advance_id')::uuid;
    v_payroll_item_id := nullif(v_item->>'payroll_item_id', '')::uuid;
    v_amount := (v_item->>'amount')::numeric(10,2);

    if v_amount is null or v_amount < 0 then
      raise exception 'Invalid repayment amount';
    end if;

    if v_amount > 0 then
      -- Lock and validate cash advance balance to prevent over-deduction
      select remaining_balance into v_new_balance
      from public.cash_advances
      where id = v_ca_id
        and status = 'active'
      for update;

      if not found then
        raise exception 'Active cash advance % not found', v_ca_id;
      end if;

      if v_amount > v_new_balance then
        raise exception 'Repayment amount (%) exceeds remaining balance (%)', v_amount, v_new_balance;
      end if;

      insert into public.cash_advance_repayments (cash_advance_id, payroll_item_id, payment_date, amount, notes)
      values (v_ca_id, v_payroll_item_id, v_run.payday, v_amount, 'Payroll deduction');

      update public.cash_advances
      set remaining_balance = remaining_balance - v_amount,
          status = case when remaining_balance - v_amount = 0 then 'paid' else 'active' end
      where id = v_ca_id;
    end if;
  end loop;

  update public.payroll_runs
  set status = 'paid'
  where id = p_payroll_run_id;
end;
$$;

grant execute on function public.finalize_payroll(uuid, jsonb) to authenticated;

-- ============================================================================
-- 8. BUSINESS EXPENSES (OWNER ONLY)
-- ============================================================================
create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.expense_categories enable row level security;

create policy "Owners only expense_categories"
  on public.expense_categories for all
  using (public.is_owner())
  with check (public.is_owner());

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null default current_date,
  category_id uuid not null references public.expense_categories(id) on delete restrict,
  description text not null,
  amount numeric(10,2) not null check (amount > 0),
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.expenses enable row level security;

create policy "Owners only expenses"
  on public.expenses for all
  using (public.is_owner())
  with check (public.is_owner());
