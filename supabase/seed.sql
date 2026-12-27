-- Optional Seed Data for Water Refilling Station Management System

-- Default Products
insert into public.products (name, container_type, default_price, delivery_price, is_active) values
  ('Slim Refill', 'slim', 25.00, 30.00, true),
  ('Round Refill', 'round', 25.00, 30.00, true),
  ('10L Refill', '10L', 15.00, 20.00, true),
  ('New Slim Gallon (with Water)', 'slim', 180.00, 185.00, true),
  ('New Round Gallon (with Water)', 'round', 180.00, 185.00, true)
on conflict do nothing;

-- Default Expense Categories
insert into public.expense_categories (name) values
  ('Electricity'),
  ('Water'),
  ('Filters'),
  ('Caps/Seals'),
  ('Fuel'),
  ('Supplies'),
  ('Repairs'),
  ('Permits')
on conflict (name) do nothing;

-- Sample 8 Regular Employees (including 2 Panday)
insert into public.employees (full_name, contact_info, position, employment_type, default_daily_rate, status) values
  ('Juan Dela Cruz', '0917-111-0001', 'Refiller', 'regular', 450.00, 'active'),
  ('Pedro Santos', '0917-111-0002', 'Refiller', 'regular', 450.00, 'active'),
  ('Mark Reyes', '0917-111-0003', 'Driver', 'regular', 500.00, 'active'),
  ('Carlo Mendoza', '0917-111-0004', 'Driver', 'regular', 500.00, 'active'),
  ('Ramon Garcia', '0917-111-0005', 'Helper', 'regular', 420.00, 'active'),
  ('Lito Bautista', '0917-111-0006', 'Helper', 'regular', 420.00, 'active'),
  ('Ernesto Ramos', '0917-111-0007', 'Panday', 'regular', 600.00, 'active'),
  ('Benito Aquino', '0917-111-0008', 'Panday', 'regular', 600.00, 'active');
