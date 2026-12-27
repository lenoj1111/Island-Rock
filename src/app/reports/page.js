import AppShell from '@/components/AppShell';
import { requireOwner } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { formatPeso, formatDate, todayISO } from '@/lib/format';

export const instant = false;

export default async function ReportsPage() {
  const { profile } = await requireOwner();
  const supabase = await createClient();
  const today = todayISO();
  const monthStart = `${today.slice(0, 7)}-01`;

  const [
    { data: allOrders },
    { data: monthExpenses },
    { data: monthPayroll },
    { data: overrides },
    { data: payments },
  ] = await Promise.all([
    supabase.from('orders').select('order_date, final_amount, discount_amount, amount_paid'),
    supabase.from('expenses').select('amount').gte('expense_date', monthStart),
    supabase
      .from('payroll_items')
      .select('gross_pay, payroll_runs!inner(payday)')
      .gte('payroll_runs.payday', monthStart),
    supabase
      .from('order_items')
      .select('id, description, quantity, unit_price, standard_unit_price, price_override_reason, orders(order_date, customers(name))')
      .limit(50),
    supabase.from('payments').select('amount, payment_method, payment_date').gte('payment_date', monthStart),
  ]);

  const monthOrders = (allOrders || []).filter((o) => o.order_date >= monthStart);
  const totalRevenue = monthOrders.reduce((s, o) => s + Number(o.final_amount || 0), 0);
  const totalDiscounts = monthOrders.reduce((s, o) => s + Number(o.discount_amount || 0), 0);
  const totalExpenses = (monthExpenses || []).reduce((s, e) => s + Number(e.amount || 0), 0);
  const grossPayroll = (monthPayroll || []).reduce((s, p) => s + Number(p.gross_pay || 0), 0);
  const netProfit = totalRevenue - totalExpenses - grossPayroll;

  const cashTotal = (payments || [])
    .filter((p) => p.payment_method === 'cash')
    .reduce((s, p) => s + Number(p.amount), 0);
  const gcashTotal = (payments || [])
    .filter((p) => p.payment_method === 'gcash')
    .reduce((s, p) => s + Number(p.amount), 0);
  const bankTotal = (payments || [])
    .filter((p) => p.payment_method === 'bank')
    .reduce((s, p) => s + Number(p.amount), 0);

  const overrideList = (overrides || []).filter(
    (it) => Number(it.unit_price) !== Number(it.standard_unit_price)
  );

  // Month-by-month sales trend
  const monthlyMap = new Map();
  (allOrders || []).forEach((o) => {
    const ym = (o.order_date || '').slice(0, 7);
    if (!ym) return;
    monthlyMap.set(ym, (monthlyMap.get(ym) || 0) + Number(o.final_amount || 0));
  });
  const monthlyTrend = Array.from(monthlyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-6);
  const maxTrend = Math.max(1, ...monthlyTrend.map(([, v]) => v));

  return (
    <AppShell profile={profile}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Financial Reports & Audit</h1>
          <p className="text-sm text-slate-500">
            Monthly P&L ({today.slice(0, 7)}), cash vs. GCash collections, discounts, and price overrides.
          </p>
        </div>

        {/* P&L Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Total Revenue</div>
            <div className="text-lg font-bold text-slate-900 mt-1">{formatPeso(totalRevenue)}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Business Expenses</div>
            <div className="text-lg font-bold text-rose-600 mt-1">{formatPeso(totalExpenses)}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Gross Payroll</div>
            <div className="text-lg font-bold text-slate-900 mt-1">{formatPeso(grossPayroll)}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Total Discounts</div>
            <div className="text-lg font-bold text-amber-700 mt-1">{formatPeso(totalDiscounts)}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Estimated Net Profit</div>
            <div
              className={`text-lg font-bold mt-1 ${
                netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {formatPeso(netProfit)}
            </div>
          </div>
        </div>

        {/* Cash Collected Split */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-800">Cash Collected This Month</h2>
          <div className="grid grid-cols-3 gap-3 text-sm">
            <div className="p-3 rounded-xl bg-slate-50">
              <div className="text-xs text-slate-500">Cash</div>
              <div className="font-bold text-slate-900">{formatPeso(cashTotal)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50">
              <div className="text-xs text-slate-500">GCash</div>
              <div className="font-bold text-sky-700">{formatPeso(gcashTotal)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50">
              <div className="text-xs text-slate-500">Bank</div>
              <div className="font-bold text-slate-900">{formatPeso(bankTotal)}</div>
            </div>
          </div>
        </div>

        {/* Month-by-Month Sales Trend */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-800">Month-by-Month Sales Trend</h2>
          {monthlyTrend.length === 0 ? (
            <p className="text-sm text-slate-500">No sales data yet.</p>
          ) : (
            <div className="space-y-2">
              {monthlyTrend.map(([ym, val]) => (
                <div key={ym} className="space-y-1">
                  <div className="flex justify-between text-xs font-medium">
                    <span>{ym}</span>
                    <span>{formatPeso(val)}</span>
                  </div>
                  <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-600 rounded-full"
                      style={{ width: `${Math.round((val / maxTrend) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Price Override Audit */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-bold text-sm text-slate-800">
            Price Override Audit
          </div>
          <div className="divide-y divide-slate-100">
            {overrideList.map((it) => (
              <div key={it.id} className="px-4 py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-medium text-slate-900">
                    {it.orders?.customers?.name || 'Walk-in'} — {it.quantity}× {it.description}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatDate(it.orders?.order_date)} • {it.price_override_reason || 'No reason'}
                  </div>
                </div>
                <div className="text-right text-xs">
                  <div className="text-slate-400 line-through">{formatPeso(it.standard_unit_price)}</div>
                  <div className="font-bold text-amber-700">{formatPeso(it.unit_price)}</div>
                </div>
              </div>
            ))}
            {overrideList.length === 0 && (
              <div className="p-6 text-center text-slate-500 text-sm">No price overrides recorded.</div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
