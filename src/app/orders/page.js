import AppShell from '@/components/AppShell';
import OrdersClient from '@/components/OrdersClient';
import { requireStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { todayISO } from '@/lib/format';

export const instant = false;

export default async function OrdersPage() {
  const { user, profile } = await requireStaff();
  const supabase = await createClient();

  const [{ data: orders }, { data: customers }, { data: products }, { data: customerPrices }] =
    await Promise.all([
      supabase
        .from('orders')
        .select('*, customers(name), order_items(*)')
        .order('order_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(50),
      supabase.from('customers').select('id, name').order('name'),
      supabase.from('products').select('*').eq('is_active', true).order('name'),
      supabase.from('customer_prices').select('*'),
    ]);

  return (
    <AppShell profile={profile}>
      <OrdersClient
        initialOrders={orders || []}
        customers={customers || []}
        products={products || []}
        customerPrices={customerPrices || []}
        userId={user.id}
        today={todayISO()}
      />
    </AppShell>
  );
}
