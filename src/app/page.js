import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { requireStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { formatPeso, todayISO } from '@/lib/format';
import { CalendarCheck, ShoppingCart, Droplets, Wallet, TrendingUp, Banknote } from 'lucide-react';

export const instant = false;

export default async function DashboardPage() {
  const { profile } = await requireStaff();
  const supabase = await createClient();
  const isOwner = profile.role === 'owner';
  const today = todayISO();
  const monthStart = `${today.slice(0, 7)}-01`;

  const [{ data: todayAtt }, { data: todayOrders }, { data: balances }] = await Promise.all([
    supabase.from('attendance').select('id, status').eq('work_date', today),
    supabase.from('orders').select('id, final_amount, amount_paid').eq('order_date', today),
    supabase.from('customer_gallon_balances').select('outstanding_balance'),
  ]);

  const presentCount = (todayAtt || []).filter((a) => a.status === 'present').length;
  const todayOrderCount = (todayOrders || []).length;
  const totalBorrowedGallons = (balances || []).reduce(
    (sum, b) => sum + Number(b.outstanding_balance || 0),
    0
  );

  let ownerMetrics = null;
  if (isOwner) {
    const [{ data: monthOrders }, { data: monthExpenses }, { data: monthPayroll }, { data: activeAdv }] =
      await Promise.all([
        supabase
          .from('orders')
          .select('final_amount, amount_paid, payment_method')
          .gte('order_date', monthStart),
        supabase.from('expenses').select('amount').gte('expense_date', monthStart),
        supabase
          .from('payroll_items')
          .select('gross_pay, payroll_runs!inner(payday, status)')
          .gte('payroll_runs.payday', monthStart),
        supabase.from('cash_advances').select('remaining_balance').eq('status', 'active'),
      ]);

    const totalRevenue = (monthOrders || []).reduce((s, o) => s + Number(o.final_amount || 0), 0);
    const cashCollected = (monthOrders || []).reduce((s, o) => s + Number(o.amount_paid || 0), 0);
    const totalExpenses = (monthExpenses || []).reduce((s, e) => s + Number(e.amount || 0), 0);
    const grossPayroll = (monthPayroll || []).reduce((s, p) => s + Number(p.gross_pay || 0), 0);
    const netProfit = totalRevenue - totalExpenses - grossPayroll;
    const advancesReceivable = (activeAdv || []).reduce(
      (s, a) => s + Number(a.remaining_balance || 0),
      0
    );

    ownerMetrics = {
      totalRevenue,
      cashCollected,
      totalExpenses,
      grossPayroll,
      netProfit,
      advancesReceivable,
    };
  }

  return (
    <AppShell profile={profile}>
      <div className="space-y-6">
        <div className="rounded-3xl bg-gradient-to-r from-sky-500 via-cyan-500 to-teal-400 p-6 text-white shadow-md shadow-sky-200">
          <div className="flex items-center gap-4">
            <div
              className="island-rock-mark h-14 w-14 rounded-2xl border-white/50 shadow-lg"
              role="img"
              aria-label="Island Rock logo"
            />
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-sky-100">
                Island Rock Water Station
              </div>
              <h1 className="mt-1 text-2xl font-extrabold md:text-3xl">
                Kamusta, {profile.full_name}! 👋
              </h1>
              <p className="mt-1 text-sm text-sky-50">
                {isOwner
                  ? "Here's how the station is doing today and this month."
                  : "Ready to log today's attendance, orders, and gallons."}
              </p>
            </div>
          </div>
        </div>

        {/* Daily Ops Cards (Visible to both Encoder & Owner) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Present Today</div>
              <div className="text-xl font-bold text-slate-900">{presentCount}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Orders Today</div>
              <div className="text-xl font-bold text-slate-900">{todayOrderCount}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Droplets className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Borrowed Gallons Out</div>
              <div className="text-xl font-bold text-slate-900">{totalBorrowedGallons}</div>
            </div>
          </div>
        </div>

        {/* Owner-Only Financial Summary */}
        {isOwner && ownerMetrics && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
              This Month ({today.slice(0, 7)})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="text-xs text-slate-500">Total Sales (Billed)</div>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  {formatPeso(ownerMetrics.totalRevenue)}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="text-xs text-slate-500">Cash Collected</div>
                <div className="text-xl font-bold text-emerald-700 mt-1">
                  {formatPeso(ownerMetrics.cashCollected)}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="text-xs text-slate-500">Business Expenses</div>
                <div className="text-xl font-bold text-rose-600 mt-1">
                  {formatPeso(ownerMetrics.totalExpenses)}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="text-xs text-slate-500">Gross Payroll</div>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  {formatPeso(ownerMetrics.grossPayroll)}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="text-xs text-slate-500 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-sky-600" />
                  Estimated Net Profit
                </div>
                <div
                  className={`text-xl font-bold mt-1 ${
                    ownerMetrics.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {formatPeso(ownerMetrics.netProfit)}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="text-xs text-slate-500 flex items-center gap-1">
                  <Banknote className="w-3.5 h-3.5 text-amber-600" />
                  Cash Advances Receivable
                </div>
                <div className="text-xl font-bold text-amber-700 mt-1">
                  {formatPeso(ownerMetrics.advancesReceivable)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Link
            href="/attendance"
            className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-sky-300 text-center space-y-1.5"
          >
            <CalendarCheck className="w-6 h-6 text-sky-600 mx-auto" />
            <div className="text-sm font-semibold text-slate-800">Log Attendance</div>
          </Link>
          <Link
            href="/orders"
            className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-sky-300 text-center space-y-1.5"
          >
            <ShoppingCart className="w-6 h-6 text-sky-600 mx-auto" />
            <div className="text-sm font-semibold text-slate-800">New Order</div>
          </Link>
          <Link
            href="/gallons"
            className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-sky-300 text-center space-y-1.5"
          >
            <Droplets className="w-6 h-6 text-sky-600 mx-auto" />
            <div className="text-sm font-semibold text-slate-800">Gallon Ledger</div>
          </Link>
          {isOwner && (
            <Link
              href="/payroll"
              className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-sky-300 text-center space-y-1.5"
            >
              <Wallet className="w-6 h-6 text-sky-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-800">Run Payroll</div>
            </Link>
          )}
        </div>
      </div>
    </AppShell>
  );
}
