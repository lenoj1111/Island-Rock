import AppShell from '@/components/AppShell';
import ExpensesClient from '@/components/ExpensesClient';
import { requireOwner } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { todayISO } from '@/lib/format';

export const instant = false;

export default async function ExpensesPage() {
  const { user, profile } = await requireOwner();
  const supabase = await createClient();

  const [{ data: expenses }, { data: categories }] = await Promise.all([
    supabase
      .from('expenses')
      .select('*, expense_categories(name)')
      .order('expense_date', { ascending: false })
      .limit(50),
    supabase.from('expense_categories').select('*').order('name'),
  ]);

  return (
    <AppShell profile={profile}>
      <ExpensesClient
        initialExpenses={expenses || []}
        initialCategories={categories || []}
        userId={user.id}
        today={todayISO()}
      />
    </AppShell>
  );
}
