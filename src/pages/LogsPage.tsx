import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  EmptyState,
  InlineBanner,
  LoadingSpinner,
  PageHeader,
  SurfaceCard,
  formatDateTime,
} from '../components/ui/Primitives';

interface LogsResponse {
  activityLogs: Array<{
    id: number;
    guild_id: string;
    actor_name: string;
    category: string;
    action: string;
    details: string;
    created_at: string;
  }>;
  botLogs: Array<{
    id: number;
    level: 'info' | 'warn' | 'error';
    event: string;
    message: string;
    created_at: string;
  }>;
}

export function LogsPage({ selectedGuildId }: { selectedGuildId: string }) {
  const [tab, setTab] = useState<'activity' | 'bot'>('activity');
  const [category, setCategory] = useState('all');
  const [filterGuild, setFilterGuild] = useState(false);
  const [data, setData] = useState<LogsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filterGuild && selectedGuildId) params.set('guildId', selectedGuildId);
      if (category !== 'all') params.set('category', category);
      const res = await apiFetch<LogsResponse>(`/api/logs?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [category, filterGuild, selectedGuildId]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Logs"
        description="Real audit trail and Discord.js gateway connection diagnostics."
        actions={
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E4E4E7] dark:border-[#292929] bg-white dark:bg-[#171717] text-[#09090B] dark:text-white hover:bg-[#F4F4F5] dark:hover:bg-[#1F1F1F]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        }
      />

      {error ? <InlineBanner variant="error" message={error} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929]">
          <button
            type="button"
            onClick={() => setTab('activity')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'activity'
                ? 'bg-white dark:bg-[#171717] text-[#09090B] dark:text-white shadow-sm'
                : 'text-[#71717A] dark:text-[#A1A1AA]'
            }`}
          >
            Activity Logs
          </button>
          <button
            type="button"
            onClick={() => setTab('bot')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'bot'
                ? 'bg-white dark:bg-[#171717] text-[#09090B] dark:text-white shadow-sm'
                : 'text-[#71717A] dark:text-[#A1A1AA]'
            }`}
          >
            Bot Connection Logs
          </button>
        </div>

        {tab === 'activity' ? (
          <div className="flex items-center gap-3">
            {selectedGuildId ? (
              <label className="flex items-center gap-2 text-xs text-[#71717A] dark:text-[#A1A1AA] cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterGuild}
                  onChange={(e) => setFilterGuild(e.target.checked)}
                  className="accent-[#8B5CF6]"
                />
                <span>Active server only</span>
              </label>
            ) : null}
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white"
            >
              <option value="all">All Categories</option>
              <option value="auth">Auth</option>
              <option value="command">Commands</option>
              <option value="moderation">Moderation</option>
              <option value="automod">Automod</option>
              <option value="welcome">Welcome</option>
              <option value="tickets">Tickets</option>
              <option value="giveaways">Giveaways</option>
              <option value="economy">Economy</option>
              <option value="ai">AI</option>
              <option value="settings">Settings</option>
              <option value="owner">Owner</option>
            </select>
          </div>
        ) : null}
      </div>

      <SurfaceCard className="p-5">
        {loading && !data ? (
          <LoadingSpinner label="Loading logs..." />
        ) : tab === 'activity' ? (
          data?.activityLogs.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E4E4E7] dark:border-[#292929] text-[#71717A] dark:text-[#A1A1AA]">
                    <th className="py-2.5 pr-4 font-medium">Category</th>
                    <th className="py-2.5 pr-4 font-medium">Action</th>
                    <th className="py-2.5 pr-4 font-medium">Actor</th>
                    <th className="py-2.5 pr-4 font-medium">Details</th>
                    <th className="py-2.5 text-right font-medium">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7] dark:divide-[#292929]">
                  {data.activityLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-4 font-mono text-[#8B5CF6] capitalize whitespace-nowrap">
                        {log.category}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[#09090B] dark:text-white whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-2.5 pr-4 text-[#09090B] dark:text-[#D4D4D8] whitespace-nowrap">
                        {log.actor_name || 'System'}
                      </td>
                      <td className="py-2.5 pr-4 text-[#71717A] dark:text-[#A1A1AA] max-w-md truncate">
                        {log.details || '—'}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#71717A] whitespace-nowrap">
                        {formatDateTime(log.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No activity logs recorded"
              description="Real actions across authentication, bot commands, and server configuration will appear here."
            />
          )
        ) : data?.botLogs.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E4E4E7] dark:border-[#292929] text-[#71717A] dark:text-[#A1A1AA]">
                  <th className="py-2.5 pr-4 font-medium">Level</th>
                  <th className="py-2.5 pr-4 font-medium">Event</th>
                  <th className="py-2.5 pr-4 font-medium">Message</th>
                  <th className="py-2.5 text-right font-medium">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] dark:divide-[#292929]">
                {data.botLogs.map((log) => (
                  <tr key={log.id}>
                    <td
                      className={`py-2.5 pr-4 font-mono uppercase whitespace-nowrap ${
                        log.level === 'error'
                          ? 'text-rose-500'
                          : log.level === 'warn'
                          ? 'text-amber-500'
                          : 'text-emerald-500'
                      }`}
                    >
                      {log.level}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[#09090B] dark:text-white whitespace-nowrap">
                      {log.event}
                    </td>
                    <td className="py-2.5 pr-4 text-[#71717A] dark:text-[#A1A1AA] break-words">
                      {log.message}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#71717A] whitespace-nowrap">
                      {formatDateTime(log.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No bot connection logs yet"
            description="Discord.js gateway lifecycle events will appear here."
          />
        )}
      </SurfaceCard>
    </div>
  );
}
