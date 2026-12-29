import AppShell from '@/components/AppShell';
import AttendanceClient from '@/components/AttendanceClient';
import { requireStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { todayISO } from '@/lib/format';

export const instant = false;

export default async function AttendancePage() {
  const { user, profile } = await requireStaff();
  const supabase = await createClient();
  const today = todayISO();

  const [{ data: directory }, { data: attendanceRows }] = await Promise.all([
    supabase
      .from('employee_directory')
      .select('id, full_name, position, employment_type, status')
      .order('employment_type', { ascending: true })
      .order('full_name', { ascending: true }),
    supabase
      .from('attendance')
      .select(
        'id, employee_id, work_date, status, day_fraction, morning_in, morning_out, afternoon_in, afternoon_out, covering_for_id, notes'
      )
      .eq('work_date', today),
  ]);

  return (
    <AppShell profile={profile}>
      <AttendanceClient
        initialDate={today}
        initialDirectory={directory || []}
        initialAttendance={attendanceRows || []}
        userId={user.id}
      />
    </AppShell>
  );
}
