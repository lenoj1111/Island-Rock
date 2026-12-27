import AppShell from '@/components/AppShell';
import CashAdvancesClient from '@/components/CashAdvancesClient';
import { requireOwner } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { todayISO } from '@/lib/format';

export const instant = false;

export default async function CashAdvancesPage() {
  const { profile } = await requireOwner();
  const supabase = await createClient();

  const [{ data: advances }, { data: employees }, { data: repayments }] = await Promise.all([
    supabase
      .from('cash_advances')
      .select('*, employees(full_name)')
      .order('status', { ascending: true })
      .order('date_issued', { ascending: false }),
    supabase.from('employees').select('id, full_name').eq('status', 'active').order('full_name'),
    supabase
      .from('cash_advance_repayments')
      .select('*, cash_advances(employees(full_name))')
      .order('payment_date', { ascending: false })
      .limit(30),
  ]);

  return (
    <AppShell profile={profile}>
      <CashAdvancesClient
        initialAdvances={advances || []}
        employees={employees || []}
        repayments={repayments || []}
        today={todayISO()}
      />
    </AppShell>
  );
}
