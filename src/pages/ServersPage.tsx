import React from 'react';
import { Check, RefreshCw, ShieldCheck } from 'lucide-react';
import type { DiscordGuildSummary, DiscordUser } from '../types/dashboard';
import { EmptyState, InlineBanner, PageHeader, SurfaceCard } from '../components/ui/Primitives';

export function ServersPage({
  user,
  guilds,
  selectedGuildId,
  oauthConfigured,
  loggingIn,
  refreshing,
  error,
  onLogin,
  onRefreshGuilds,
  onSelectGuild,
  onOpenGuildSettings,
}: {
  user: DiscordUser | null;
  guilds: DiscordGuildSummary[];
  selectedGuildId: string;
  oauthConfigured: boolean;
  loggingIn: boolean;
  refreshing: boolean;
  error: string | null;
  onLogin: () => void;
  onRefreshGuilds: () => void;
  onSelectGuild: (guildId: string) => void;
  onOpenGuildSettings: (guildId: string) => void;
}) {
  const manageable = guilds.filter((g) => g.canManage);
  const readOnly = guilds.filter((g) => !g.canManage);

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Servers"
        description="Discord servers retrieved directly from your authenticated Discord OAuth2 session."
        actions={
          user ? (
            <button
              type="button"
              onClick={onRefreshGuilds}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] bg-white dark:bg-[#14161D] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Sync from Discord</span>
            </button>
          ) : null
        }
      />

      {error ? <InlineBanner variant="error" message={error} /> : null}

      {!user ? (
        <SurfaceCard className="p-8 text-center space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              {oauthConfigured
                ? 'Connect your Discord account'
                : 'Discord OAuth2 credentials required'}
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] max-w-lg mx-auto">
              {oauthConfigured
                ? 'Sign in with Discord OAuth2 to fetch your actual Discord username, avatar, and server list with Manage Server permission verification.'
                : 'Set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in your server environment variables to enable Discord OAuth2 login.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogin}
            disabled={loggingIn || !oauthConfigured}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {loggingIn ? 'Waiting for Discord...' : 'Login with Discord'}
          </button>
        </SurfaceCard>
      ) : (
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Manageable Servers ({manageable.length})
              </h2>
              <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Requires Administrator or Manage Server permission
              </span>
            </div>

            {manageable.length === 0 ? (
              <EmptyState
                title="No manageable Discord servers found"
                description="Your Discord account does not hold Manage Server or Administrator permissions on any servers."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {manageable.map((g) => {
                  const isSelected = g.id === selectedGuildId;
                  return (
                    <SurfaceCard
                      key={g.id}
                      className={`p-5 flex flex-col justify-between gap-4 ${
                        isSelected ? 'ring-1 ring-[#7C3AED] border-[#7C3AED]' : ''
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        {g.iconUrl ? (
                          <img
                            src={g.iconUrl}
                            alt={g.name}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-xl border border-[#E2E8F0] dark:border-[#262934] object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] flex items-center justify-center text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0] shrink-0">
                            {g.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0] truncate">
                              {g.name}
                            </span>
                            <span className="text-[11px] font-mono uppercase text-[#7C3AED] dark:text-[#A78BFA] shrink-0">
                              {g.planTier || 'free'}
                            </span>
                          </div>
                          <div className="text-xs font-mono text-[#64748B] dark:text-[#94A3B8] truncate">
                            {g.id}
                          </div>
                          <div className="text-xs text-[#64748B] dark:text-[#94A3B8] flex items-center gap-1.5 flex-wrap">
                            <ShieldCheck className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
                            <span>{g.owner ? 'Owner' : 'Manager'}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {g.botPresent === null
                                ? 'Bot offline'
                                : g.botPresent
                                ? 'Bot online'
                                : 'Bot not invited'}
                            </span>
                            {g.memberCount !== null && g.memberCount !== undefined ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {g.memberCount.toLocaleString()} members
                                </span>
                              </>
                            ) : null}
                          </div>
                          {typeof g.configuredModulesCount === 'number' ? (
                            <div className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                              {g.configuredModulesCount} active module{g.configuredModulesCount === 1 ? '' : 's'}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-[#E2E8F0] dark:border-[#262934]">
                        <button
                          type="button"
                          onClick={() => onSelectGuild(g.id)}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                            isSelected
                              ? 'bg-[#7C3AED] text-white'
                              : 'border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23]'
                          }`}
                        >
                          {isSelected ? <Check className="w-3.5 h-3.5" /> : null}
                          <span>{isSelected ? 'Selected' : 'Select Server'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenGuildSettings(g.id)}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E2E8F0] transition-colors whitespace-nowrap"
                        >
                          Configure
                        </button>
                      </div>
                    </SurfaceCard>
                  );
                })}
              </div>
            )}
          </div>

          {readOnly.length > 0 ? (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-[#64748B] dark:text-[#94A3B8]">
                Other Member Servers ({readOnly.length})
              </h2>
              <SurfaceCard className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
                {readOnly.slice(0, 12).map((g) => (
                  <div key={g.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                    <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0] truncate">
                      {g.name}
                    </span>
                    <span className="font-mono text-[#64748B] dark:text-[#94A3B8] shrink-0">
                      Read-only member · {g.id}
                    </span>
                  </div>
                ))}
              </SurfaceCard>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
