import React from 'react';
import { LogOut, Menu, Moon, Sun } from 'lucide-react';
import type { DiscordUser, SectionId } from '../types/dashboard';
import { DASHBOARD_NAV_ITEMS } from './Sidebar';

export function TopBar({
  activeSection,
  selectedGuildName,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  user,
  onLogin,
  onLogout,
  loggingIn,
}: {
  activeSection: SectionId;
  selectedGuildName: string | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  user: DiscordUser | null;
  onLogin: () => void;
  onLogout: () => void;
  loggingIn: boolean;
}) {
  const sectionLabel =
    activeSection === 'owner'
      ? 'Owner Control Center'
      : DASHBOARD_NAV_ITEMS.find((i) => i.id === activeSection)?.label || 'Overview';

  return (
    <header className="h-14 px-4 sm:px-6 border-b border-[#E2E8F0] dark:border-[#262934] bg-[#F8FAFC]/90 dark:bg-[#0D0E12]/90 backdrop-blur flex items-center justify-between gap-4 sticky top-0 z-30">
      {/* Left: Mobile Trigger & Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
          className="lg:hidden p-2 -ml-2 rounded-lg text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E2E8F0]"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="font-medium text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">
            SAJILO
          </span>
          <span className="text-[#CBD5E1] dark:text-[#262934]" aria-hidden="true">
            /
          </span>
          <span className="font-semibold text-[#0F172A] dark:text-[#E2E8F0] truncate">
            {sectionLabel}
          </span>
          {selectedGuildName && activeSection !== 'owner' ? (
            <>
              <span className="hidden sm:inline text-[#CBD5E1] dark:text-[#383D4E]" aria-hidden="true">
                ·
              </span>
              <span className="hidden sm:inline text-xs text-[#64748B] dark:text-[#94A3B8] truncate max-w-[180px]">
                {selectedGuildName}
              </span>
            </>
          ) : null}
        </div>
      </div>

      {/* Right: Theme Toggle & Discord Account Action */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="p-2 rounded-lg border border-[#E2E8F0] dark:border-[#262934] bg-white dark:bg-[#14161D] text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E2E8F0] transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {user ? (
          <div className="flex items-center gap-2.5 pl-2">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.username}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full border border-[#E2E8F0] dark:border-[#262934] object-cover shrink-0"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-[#7C3AED]/20 text-[#A78BFA] flex items-center justify-center text-xs font-semibold shrink-0">
                {user.username.slice(0, 2).toUpperCase()}
              </div>
            )}
            <span className="hidden sm:inline text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0] whitespace-nowrap max-w-[140px] truncate">
              {user.globalName || user.username}
            </span>
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="p-2 rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8] hover:text-rose-500 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onLogin}
            disabled={loggingIn}
            className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {loggingIn ? 'Connecting...' : 'Login with Discord'}
          </button>
        )}
      </div>
    </header>
  );
}
