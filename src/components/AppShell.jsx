'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  CalendarCheck,
  ShoppingCart,
  Users,
  Droplets,
  UserCog,
  Wallet,
  Banknote,
  Receipt,
  BarChart3,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['owner', 'encoder'], mobile: true },
  { href: '/attendance', label: 'Attendance', icon: CalendarCheck, roles: ['owner', 'encoder'], mobile: true },
  { href: '/orders', label: 'Orders', icon: ShoppingCart, roles: ['owner', 'encoder'], mobile: true },
  { href: '/gallons', label: 'Gallons', icon: Droplets, roles: ['owner', 'encoder'], mobile: true },
  { href: '/customers', label: 'Customers', icon: Users, roles: ['owner', 'encoder'], mobile: false },
  { href: '/employees', label: 'Employees', icon: UserCog, roles: ['owner', 'encoder'], mobile: false },
  { href: '/payroll', label: 'Payroll', icon: Wallet, roles: ['owner'], mobile: false },
  { href: '/cash-advances', label: 'Cash Advances', icon: Banknote, roles: ['owner'], mobile: false },
  { href: '/expenses', label: 'Expenses', icon: Receipt, roles: ['owner'], mobile: false },
  { href: '/reports', label: 'Reports', icon: BarChart3, roles: ['owner'], mobile: true },
];

export default function AppShell({ profile, children }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const role = profile?.role || 'encoder';

  const allowedItems = NAV_ITEMS.filter((item) => item.roles.includes(role));
  const bottomItems = allowedItems.filter((item) => item.mobile).slice(0, 5);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.href = '/login';
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white/90 backdrop-blur border-r border-sky-100 z-30">
        <div className="h-16 flex items-center gap-3 px-5 border-b border-sky-100">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500 to-cyan-500 text-white flex items-center justify-center font-extrabold text-lg shadow-sm shadow-sky-200">
            💧
          </div>
          <div>
            <div className="font-extrabold text-slate-900 leading-tight tracking-tight">IslandRock</div>
            <div className="text-xs font-medium text-sky-600 capitalize">{role} Mode</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {allowedItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition-all ${
                  active
                    ? 'bg-gradient-to-r from-sky-500 to-cyan-500 text-white shadow-sm shadow-sky-200'
                    : 'text-slate-600 hover:bg-sky-50 hover:text-sky-700'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200">
          <div className="px-3 py-2 mb-1">
            <div className="text-sm font-semibold text-slate-800 truncate">{profile?.full_name}</div>
            <div className="text-xs text-slate-500 capitalize">{role}</div>
          </div>
          <button
            onClick={handleSignOut}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50 transition-colors"
          >
            <LogOut className="w-5 h-5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-sky-100 h-14 px-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 rounded-xl text-slate-700 hover:bg-sky-50"
            aria-label="Open sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 to-cyan-500 text-white flex items-center justify-center text-sm shadow-sm shadow-sky-200">
            💧
          </div>
          <div>
            <div className="font-extrabold text-sm text-slate-900 leading-tight">IslandRock</div>
            <div className="text-[11px] font-medium text-sky-600 capitalize">{role} Mode</div>
          </div>
        </div>
      </header>

      {/* Mobile Sidebar Backdrop */}
      <div
        onClick={() => setMobileMenuOpen(false)}
        className={`md:hidden fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px] transition-opacity duration-200 ${
          mobileMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden="true"
      />

      {/* Mobile Slide-in Left Sidebar */}
      <aside
        className={`md:hidden fixed inset-y-0 left-0 z-50 w-72 max-w-[82vw] bg-white border-r border-sky-100 shadow-2xl flex flex-col transform transition-transform duration-200 ease-out ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Mobile navigation"
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-sky-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-sky-500 to-cyan-500 text-white flex items-center justify-center text-base shadow-sm shadow-sky-200">
              💧
            </div>
            <div>
              <div className="font-extrabold text-slate-900 leading-tight">IslandRock</div>
              <div className="text-xs font-medium text-sky-600 capitalize">{role} Mode</div>
            </div>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {allowedItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition-all ${
                  active
                    ? 'bg-gradient-to-r from-sky-500 to-cyan-500 text-white shadow-sm shadow-sky-200'
                    : 'text-slate-600 hover:bg-sky-50 hover:text-sky-700'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200">
          <div className="px-3 py-2 mb-1">
            <div className="text-sm font-semibold text-slate-800 truncate">{profile?.full_name}</div>
            <div className="text-xs text-slate-500 capitalize">{role}</div>
          </div>
          <button
            onClick={handleSignOut}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
          >
            <LogOut className="w-5 h-5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 md:pl-64 pb-20 md:pb-8">
        <div className="max-w-7xl mx-auto p-4 md:p-6">{children}</div>
      </main>

      {/* Mobile Fixed Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 flex items-center justify-around h-16 px-1">
        {bottomItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 flex-1 py-1 text-[11px] font-medium ${
                active ? 'text-sky-600' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[64px]">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
