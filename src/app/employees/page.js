import AppShell from '@/components/AppShell';
import EmployeesClient from '@/components/EmployeesClient';
import { requireStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

export const instant = false;

export default async function EmployeesPage() {
  const { profile } = await requireStaff();
  const supabase = await createClient();
  const isOwner = profile.role === 'owner';

  let employees = [];
  if (isOwner) {
    const { data } = await supabase
      .from('employees')
      .select('id, full_name, contact_info, position, employment_type, default_daily_rate, status, created_at')
      .order('employment_type', { ascending: true })
      .order('full_name', { ascending: true });
    employees = data || [];
  } else {
    const { data } = await supabase
      .from('employee_directory')
      .select('id, full_name, position, employment_type, status')
      .order('employment_type', { ascending: true })
      .order('full_name', { ascending: true });
    employees = data || [];
  }

  return (
    <AppShell profile={profile}>
      <EmployeesClient initialEmployees={employees} isOwner={isOwner} />
    </AppShell>
  );
}
