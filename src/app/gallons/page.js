import AppShell from '@/components/AppShell';
import GallonsClient from '@/components/GallonsClient';
import { requireStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { todayISO } from '@/lib/format';

export const instant = false;

export default async function GallonsPage() {
  const { user, profile } = await requireStaff();
  const supabase = await createClient();

  const [{ data: balances }, { data: transactions }, { data: customers }] = await Promise.all([
    supabase.from('customer_gallon_balances').select('*').order('customer_name'),
    supabase
      .from('gallon_transactions')
      .select('*, customers(name)')
      .order('tx_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
    supabase.from('customers').select('id, name').order('name'),
  ]);

  return (
    <AppShell profile={profile}>
      <GallonsClient
        initialBalances={balances || []}
        initialTransactions={transactions || []}
        customers={customers || []}
        userId={user.id}
        today={todayISO()}
      />
    </AppShell>
  );
}
