import React from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bot,
  BotMessageSquare,
  Coins,
  Cpu,
  Crown,
  Gift,
  HelpCircle,
  LayoutDashboard,
  Lightbulb,
  Lock,
  Mic,
  Music,
  ScrollText,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  Sparkles,
  Tag,
  Terminal,
  Ticket,
  UserPlus,
  X,
} from 'lucide-react';
import type { DiscordGuildSummary, SectionId } from '../types/dashboard';

export interface NavItem {
  id: SectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const DASHBOARD_NAV_GROUPS: NavGroup[] = [
  {
    title: 'Core',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'servers', label: 'My Servers', icon: Server },
      { id: 'commands', label: 'Commands', icon: Terminal },
      { id: 'analytics', label: 'Analytics', icon: Activity },
    ],
  },
  {
    title: 'Moderation & Security',
    items: [
      { id: 'moderation', label: 'Moderation', icon: Shield },
      { id: 'automod', label: 'Automod', icon: ShieldAlert },
      { id: 'tickets', label: 'Tickets', icon: Ticket },
      { id: 'logs', label: 'Audit Logs', icon: ScrollText },
    ],
  },
  {
    title: 'Community & Engagement',
    items: [
      { id: 'welcome', label: 'Welcome & Goodbye', icon: UserPlus },
      { id: 'economy', label: 'Economy', icon: Coins },
      { id: 'leveling', label: 'Leveling', icon: Award },
      { id: 'giveaways', label: 'Giveaways', icon: Gift },
      { id: 'polls', label: 'Polls', icon: BarChart3 },
      { id: 'reaction-roles', label: 'Reaction Roles', icon: Tag },
      { id: 'suggestions', label: 'Suggestions', icon: Lightbulb },
    ],
  },
  {
    title: 'Media & AI',
    items: [
      { id: 'music', label: 'Music', icon: Music },
      { id: 'temp-voice', label: 'Temporary Voice', icon: Mic },
      { id: 'ai-chat', label: 'AI Chat', icon: BotMessageSquare },
      { id: 'ai-admin', label: 'AI Admin', icon: Cpu },
    ],
  },
  {
    title: 'Operations',
    items: [
      { id: 'settings', label: 'Server Configuration', icon: Settings },
      { id: 'premium', label: 'Premium', icon: Crown },
      { id: 'support', label: 'Support', icon: HelpCircle },
    ],
  },
];

export const DASHBOARD_NAV_ITEMS: NavItem[] = DASHBOARD_NAV_GROUPS.flatMap((g) => g.items);

export function Sidebar({
  activeSection,
  onSelectSection,
  mobileOpen,
  onCloseMobile,
  manageableGuilds,
  selectedGuildId,
  onSelectGuild,
  botOnline,
}: {
  activeSection: SectionId;
  onSelectSection: (section: SectionId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  manageableGuilds: DiscordGuildSummary[];
  selectedGuildId: string;
  onSelectGuild: (guildId: string) => void;
  botOnline: boolean;
}) {
  const handleNav = (id: SectionId) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const sidebarBody = (
    <div className="flex flex-col h-full bg-[#F8FAFC] dark:bg-[#14161D] border-r border-[#E2E8F0] dark:border-[#262934]">
      {/* Brand Header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#262934] shrink-0">
        <button
          type="button"
          onClick={() => handleNav('overview')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none"
        >
          <div className="w-7 h-7 rounded-md overflow-hidden border border-[#E2E8F0] dark:border-[#262934] bg-[#0D0E12] shrink-0 flex items-center justify-center">
            <img
              src="/src/assets/images/sajilo_emblem_1796112942150.jpg"
              alt="SAJILO Emblem"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-display text-base font-bold tracking-tight text-[#0F172A] dark:text-[#E2E8F0] whitespace-nowrap">
              SAJILO
            </span>
            <Sparkles className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#A78BFA]" />
          </div>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 rounded-md text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E2E8F0]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Active Server Selector */}
      <div className="px-3 py-3 border-b border-[#E2E8F0] dark:border-[#262934]">
        <label className="block text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mb-1.5">
          Active Discord Server
        </label>
        {manageableGuilds.length > 0 ? (
          <select
            value={selectedGuildId}
            onChange={(e) => onSelectGuild(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
          >
            {manageableGuilds.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        ) : (
          <button
            type="button"
            onClick={() => handleNav('servers')}
            className="w-full px-2.5 py-1.5 text-left text-xs rounded-lg bg-white dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E2E8F0] transition-colors truncate"
          >
            No server selected
          </button>
        )}
      </div>

      {/* Categorized Dashboard Sections */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label="Dashboard Navigation">
        {DASHBOARD_NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-0.5">
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#64748B]">
              {group.title}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#7C3AED]/12 text-[#7C3AED] dark:bg-[#181B23] dark:text-[#E2E8F0] border border-[#7C3AED]/30 dark:border-[#7C3AED]/40'
                      : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E2E8F0] hover:bg-black/5 dark:hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#7C3AED] dark:text-[#A78BFA]' : 'text-[#64748B] dark:text-[#94A3B8]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom Gateway Summary & Owner Control Center Link */}
      <div className="p-3 border-t border-[#E2E8F0] dark:border-[#262934] space-y-2 shrink-0">
        <div className="flex items-center justify-between px-2 py-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
          <span className="flex items-center gap-1.5">
            <Bot className="w-3.5 h-3.5" />
            <span>Gateway</span>
          </span>
          <span className={`font-mono ${botOnline ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>
            {botOnline ? 'Online' : 'Offline'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => handleNav('owner')}
          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            activeSection === 'owner'
              ? 'bg-[#7C3AED] text-white'
              : 'bg-white dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:border-[#7C3AED]/50'
          }`}
        >
          <span className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Owner Control Center</span>
          </span>
          <span className="text-[11px] opacity-75">Admin</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {sidebarBody}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-68 max-w-[85vw] h-full z-10">{sidebarBody}</div>
        </div>
      ) : null}
    </>
  );
}
