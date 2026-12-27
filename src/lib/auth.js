import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export async function getSessionProfile() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, full_name, role')
    .eq('id', user.id)
    .single();

  if (!profile) {
    return null;
  }

  return { user, profile };
}

export async function requireStaff() {
  const session = await getSessionProfile();
  if (!session) {
    redirect('/login');
  }
  return session;
}

export async function requireOwner() {
  const session = await requireStaff();
  if (session.profile.role !== 'owner') {
    redirect('/');
  }
  return session;
}
