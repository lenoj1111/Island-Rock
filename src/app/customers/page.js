import AppShell from '@/components/AppShell';
import CustomersClient from '@/components/CustomersClient';
import { requireStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

export const instant = false;

export default async function CustomersPage() {
  const { profile } = await requireStaff();
  const supabase = await createClient();
  const isOwner = profile.role === 'owner';

  const [{ data: customers }, { data: products }, { data: customerPrices }, { data: balances }] =
    await Promise.all([
      supabase.from('customers').select('*').order('name', { ascending: true }),
      supabase.from('products').select('id, name, container_type, default_price').eq('is_active', true).order('name'),
      supabase.from('customer_prices').select('id, customer_id, product_id, custom_price'),
      supabase.from('customer_gallon_balances').select('*'),
    ]);

  return (
    <AppShell profile={profile}>
      <CustomersClient
        initialCustomers={customers || []}
        products={products || []}
        initialPrices={customerPrices || []}
        balances={balances || []}
        isOwner={isOwner}
      />
    </AppShell>
  );
}
