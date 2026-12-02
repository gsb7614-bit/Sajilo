import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { GuildBundle, SectionId, StatusResponse } from '../types/dashboard';
import { ActivityBarChart } from '../components/Charts';
import {
  EmptyState,
  KpiMetric,
  PageHeader,
  StatusText,
  SurfaceCard,
  formatDateTime,
  formatDuration,
} from '../components/ui/Primitives';

export function OverviewPage({
  statusData,
  loading,
  selectedGuildName,
  bundle,
  onRefresh,
  onNavigate,
}: {
  statusData: StatusResponse | null;
  loading: boolean;
  selectedGuildName: string | null;
  bundle: GuildBundle | null;
  onRefresh: () => void;
  onNavigate: (section: SectionId) => void;
}) {
  const bot = statusData?.bot;
  const dbStats = statusData?.dbStats;
  const agg = statusData?.overviewAggregate;

  const last7Days = Array.from({ length: 7 }).map((_, idx) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - idx));
    const iso = d.toISOString().slice(0, 10);
    const match = statusData?.dailyActivity.find((row) => row.day === iso);
    return {
      label: iso.slice(5),
      value: match ? match.count : 0,
    };
  });

  const openTicketsCount = bundle
    ? bundle.tickets.filter((t) => t.status === 'open').length
    : agg?.openTickets ?? dbStats?.ticketsOpenCount ?? 0;
  const activeGiveawaysCount = bundle
    ? bundle.giveaways.filter((g) => g.status === 'active').length
    : agg?.activeGiveaways ?? dbStats?.giveawaysActiveCount ?? 0;
  const modCasesCount = bundle
    ? bundle.moderationCases.length
    : agg?.moderationCases ?? dbStats?.moderationCasesCount ?? 0;
  const aiCallsCount = bundle
    ? bundle.aiUsage.totalCalls
    : agg?.aiRequestsTotal ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description={
          selectedGuildName
            ? `Real-time gateway telemetry and live database metrics scoped to ${selectedGuildName}.`
            : 'Real-time Discord gateway telemetry, registered command inventory, and live database activity for SAJILO.'
        }
        actions={
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] bg-white dark:bg-[#14161D] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Telemetry</span>
          </button>
        }
      />

      {/* Bot Connection Identity Banner */}
      <SurfaceCard className="p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-[#262934] bg-[#0D0E12] shrink-0">
              <img
                src={
                  bot?.botUser?.avatarUrl ||
                  '/src/assets/images/sajilo_emblem_1796112942150.jpg'
                }
                alt={bot?.botUser?.username || 'SAJILO Bot'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#E2E8F0] truncate">
                  {bot?.botUser?.tag || 'SAJILO Bot'}
                </h2>
                <span className="text-[#CBD5E1] dark:text-[#383D4E]" aria-hidden="true">
                  ·
                </span>
                <StatusText status={bot?.status || 'offline'} />
                {bundle?.effectivePlan ? (
                  <>
                    <span className="text-[#CBD5E1] dark:text-[#383D4E]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs font-mono uppercase text-[#7C3AED] dark:text-[#A78BFA]">
                      {bundle.effectivePlan.planConfig.name} Tier
                    </span>
                  </>
                ) : null}
              </div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] font-mono truncate">
                {bot?.isConnected && bot.botUser
                  ? `Bot ID ${bot.botUser.id} · Gateway Ping ${bot.wsPingMs ?? 'N/A'}ms · Intents ${bot.intentsMode} · Uptime ${formatDuration(bot.processUptimeSeconds)}`
                  : bot?.lastError || 'Discord bot client is not connected.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('servers')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] transition-colors whitespace-nowrap"
            >
              My Servers
            </button>
            <button
              type="button"
              onClick={() => onNavigate('commands')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] transition-colors whitespace-nowrap"
            >
              77 Commands
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ai-chat')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] transition-colors whitespace-nowrap"
            >
              AI Chat
            </button>
          </div>
        </div>
      </SurfaceCard>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiMetric
          label="Connected Servers"
          value={bot?.isConnected && bot.guildCount !== null ? bot.guildCount : 'Offline'}
          subtext={
            bot?.isConnected && statusData?.totalBotMembers
              ? `${statusData.totalBotMembers.toLocaleString()} total cached Discord members`
              : `${dbStats?.usersCount ?? 0} dashboard users authenticated`
          }
          tone={bot?.isConnected ? 'positive' : 'neutral'}
        />
        <KpiMetric
          label="Registered Commands"
          value={
            bot?.discordGlobalCommandsCount !== null && bot?.discordGlobalCommandsCount !== undefined
              ? `${bot.discordGlobalCommandsCount} / ${statusData?.registeredCommandsCount ?? 77}`
              : statusData?.registeredCommandsCount ?? 77
          }
          subtext={bot?.commandSyncStatus || 'Active slash command registry'}
          tone="accent"
        />
        <KpiMetric
          label={bundle ? 'Server Open Tickets' : 'Open Tickets'}
          value={openTicketsCount}
          subtext={`${activeGiveawaysCount} active giveaways · ${agg?.activePolls ?? 0} active polls`}
        />
        <KpiMetric
          label={bundle ? 'Server Mod Cases' : 'Moderation Cases'}
          value={modCasesCount}
          subtext={`${aiCallsCount} recorded AI completions · ${dbStats?.premiumActiveCount ?? 0} active premium plans`}
        />
      </div>

      {/* Main Analytics + Announcements Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <SurfaceCard className="p-5 lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Recorded Activity (7 Days)
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Verified database events across commands, automod, moderation, AI, and configuration updates.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
              {dbStats?.activityLogsCount ?? 0} total events
            </span>
          </div>
          <ActivityBarChart data={last7Days} />
        </SurfaceCard>

        <SurfaceCard className="p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              Global Announcements
            </h3>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Published from the Owner Control Center.
            </p>
          </div>
          {statusData?.announcements && statusData.announcements.length > 0 ? (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
              {statusData.announcements.slice(0, 4).map((ann) => (
                <div key={ann.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                      {ann.title}
                    </span>
                    <span className="text-[11px] font-mono uppercase text-[#7C3AED] dark:text-[#A78BFA]">
                      {ann.severity}
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{ann.body}</p>
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] font-mono">
                    {ann.published_by} · {formatDateTime(ann.created_at)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No active announcements"
              description="Owner announcements will appear here when published."
            />
          )}
        </SurfaceCard>
      </div>

      {/* Quick Module Shortcuts when a server is active */}
      {bundle ? (
        <SurfaceCard className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              {bundle.settings.guildName || 'Active Server'} Status Snapshot
            </h3>
            <span className="text-xs font-mono text-[#64748B] dark:text-[#94A3B8]">
              Prefix {bundle.settings.prefix} · Locale {bundle.settings.locale}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            {[
              { label: 'Automod', active: bundle.automod.enabled, sec: 'automod' as SectionId },
              { label: 'Welcome', active: bundle.welcome.welcomeEnabled, sec: 'welcome' as SectionId },
              { label: 'Economy', active: bundle.economyConfig.enabled, sec: 'economy' as SectionId },
              { label: 'Leveling', active: bundle.levelConfig.enabled, sec: 'leveling' as SectionId },
              { label: 'Tickets', active: bundle.ticketConfig.enabled, sec: 'tickets' as SectionId },
              { label: 'AI Chat', active: bundle.aiConfig.enabled && bundle.aiConfig.adminEnabled, sec: 'ai-chat' as SectionId },
            ].map((m) => (
              <button
                key={m.label}
                type="button"
                onClick={() => onNavigate(m.sec)}
                className="p-3 rounded-lg border border-[#E2E8F0] dark:border-[#262934] bg-[#F8FAFC] dark:bg-[#181B23] text-left hover:border-[#7C3AED]/50 transition-colors"
              >
                <div className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">{m.label}</div>
                <div className={`text-[11px] font-mono mt-1 ${m.active ? 'text-emerald-500' : 'text-[#64748B]'}`}>
                  {m.active ? 'Enabled' : 'Disabled'}
                </div>
              </button>
            ))}
          </div>
        </SurfaceCard>
      ) : null}

      {/* Recent Activity Log Table */}
      <SurfaceCard className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              Recent Activity
            </h3>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Latest verified actions stored in the persistent database.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('logs')}
            className="text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline whitespace-nowrap"
          >
            View all audit logs
          </button>
        </div>

        {statusData?.recentActivity && statusData.recentActivity.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8]">
                  <th className="py-2.5 pr-4 font-medium">Category</th>
                  <th className="py-2.5 pr-4 font-medium">Action</th>
                  <th className="py-2.5 pr-4 font-medium">Actor</th>
                  <th className="py-2.5 pr-4 font-medium">Details</th>
                  <th className="py-2.5 text-right font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
                {statusData.recentActivity.slice(0, 8).map((row) => (
                  <tr key={row.id} className="hover:bg-[#F8FAFC] dark:hover:bg-[#181B23]">
                    <td className="py-2.5 pr-4 font-mono text-[#7C3AED] dark:text-[#A78BFA] capitalize whitespace-nowrap">
                      {row.category}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[#0F172A] dark:text-[#E2E8F0] whitespace-nowrap">
                      {row.action}
                    </td>
                    <td className="py-2.5 pr-4 text-[#0F172A] dark:text-[#E2E8F0] whitespace-nowrap">
                      {row.actor_name || 'System'}
                    </td>
                    <td className="py-2.5 pr-4 text-[#64748B] dark:text-[#94A3B8] max-w-md truncate">
                      {row.details || '—'}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">
                      {formatDateTime(row.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No recorded activity yet"
            description="Sign in with Discord, configure a server, or run a bot command to record real audit events."
          />
        )}
      </SurfaceCard>
    </div>
  );
}
