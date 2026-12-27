import AppShell from '@/components/AppShell';
import PayrollClient from '@/components/PayrollClient';
import { requireOwner } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { todayISO } from '@/lib/format';

function getDefaultWeek() {
  const todayStr = todayISO(); // YYYY-MM-DD in Asia/Manila
  const [y, m, d] = todayStr.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  const day = base.getUTCDay(); // 0=Sun, 1=Mon...6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;

  const mon = new Date(base);
  mon.setUTCDate(base.getUTCDate() + diffToMon);
  const sat = new Date(mon);
  sat.setUTCDate(mon.getUTCDate() + 5);

  const toISO = (dt) => dt.toISOString().slice(0, 10);
  return { weekStart: toISO(mon), weekEnd: toISO(sat), payday: toISO(sat), today: todayStr };
}

export const instant = false;

export default async function PayrollPage() {
  const { profile } = await requireOwner();
  const supabase = await createClient();
  const defaultDates = getDefaultWeek();

  const [{ data: runs }, { data: activeAdvances }] = await Promise.all([
    supabase.from('payroll_runs').select('*').order('week_start', { ascending: false }).limit(20),
    supabase.from('cash_advances').select('*').eq('status', 'active'),
  ]);

  return (
    <AppShell profile={profile}>
      <PayrollClient
        defaultDates={defaultDates}
        initialRuns={runs || []}
        activeAdvances={activeAdvances || []}
      />
    </AppShell>
  );
}
