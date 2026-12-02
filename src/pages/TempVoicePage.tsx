import React, { useEffect, useState } from 'react';
import { Mic } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { DiscordUser, GuildBundle } from '../types/dashboard';
import {
  EmptyState,
  GuildSelectionGate,
  InlineBanner,
  KpiMetric,
  PageHeader,
  SurfaceCard,
  ToggleSwitch,
  formatDateTime,
} from '../components/ui/Primitives';

export function TempVoicePage({
  user,
  selectedGuildId,
  bundle,
  loggingIn,
  onLogin,
  onSelectServerPage,
  onRefreshBundle,
}: {
  user: DiscordUser | null;
  selectedGuildId: string;
  bundle: GuildBundle | null;
  loggingIn: boolean;
  onLogin: () => void;
  onSelectServerPage: () => void;
  onRefreshBundle: () => Promise<void>;
}) {
  const [enabled, setEnabled] = useState(false);
  const [lobbyChannelId, setLobbyChannelId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [nameTemplate, setNameTemplate] = useState("{user}'s VC");
  const [userLimit, setUserLimit] = useState(0);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (bundle?.tempVoiceConfig) {
      setEnabled(bundle.tempVoiceConfig.enabled);
      setLobbyChannelId(bundle.tempVoiceConfig.lobbyChannelId || '');
      setCategoryId(bundle.tempVoiceConfig.categoryId || '');
      setNameTemplate(bundle.tempVoiceConfig.nameTemplate || "{user}'s VC");
      setUserLimit(bundle.tempVoiceConfig.userLimit ?? 0);
    }
  }, [bundle?.tempVoiceConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuildId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/temp-voice/config`, {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          lobbyChannelId,
          categoryId,
          nameTemplate,
          userLimit: Number(userLimit),
        }),
      });
      setSuccess('Temporary voice configuration saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save temporary voice configuration.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Temporary Voice"
        description="Configure Join-to-Create temporary voice rooms managed by /tempvc, /vc-name, /vc-limit, /vc-lock, and /vc-claim."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      {!user || !selectedGuildId || !bundle ? (
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Temporary Voice"
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiMetric
              label="Join-to-Create Status"
              value={bundle.tempVoiceConfig.enabled ? 'Enabled' : 'Disabled'}
              subtext={bundle.tempVoiceConfig.lobbyChannelId ? `Lobby ${bundle.tempVoiceConfig.lobbyChannelId}` : 'No lobby set'}
              tone={bundle.tempVoiceConfig.enabled ? 'positive' : 'neutral'}
            />
            <KpiMetric
              label="Default Room Limit"
              value={bundle.tempVoiceConfig.userLimit === 0 ? 'Unlimited' : `${bundle.tempVoiceConfig.userLimit} users`}
              subtext={`Template: ${bundle.tempVoiceConfig.nameTemplate}`}
            />
            <KpiMetric
              label="Active Temp Rooms"
              value={bundle.tempVoiceChannels.length}
              subtext="Currently tracked in SQLite"
              tone={bundle.tempVoiceChannels.length > 0 ? 'accent' : 'neutral'}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SurfaceCard className="p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#7C3AED] dark:text-[#A78BFA]" />
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                  Join-to-Create Configuration
                </h2>
              </div>

              <form onSubmit={handleSave} className="space-y-4">
                <ToggleSwitch
                  checked={enabled}
                  onChange={setEnabled}
                  label="Enable Temporary Voice Channels"
                  description="Automatically spawn a private user-owned channel whenever someone joins the lobby channel."
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      Join-to-Create Lobby Channel ID
                    </label>
                    <input
                      type="text"
                      value={lobbyChannelId}
                      onChange={(e) => setLobbyChannelId(e.target.value)}
                      placeholder="17-20 digit voice channel ID"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      Parent Category ID (optional)
                    </label>
                    <input
                      type="text"
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      placeholder="Inherit lobby category if blank"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      Channel Name Template
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={64}
                      value={nameTemplate}
                      onChange={(e) => setNameTemplate(e.target.value)}
                      placeholder="{user}'s VC"
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      Default User Limit (0 = unlimited)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={userLimit}
                      onChange={(e) => setUserLimit(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50 transition-colors"
                  >
                    {saving ? 'Saving...' : 'Save Temp Voice Settings'}
                  </button>
                </div>
              </form>
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Active Temporary Channels ({bundle.tempVoiceChannels.length})
              </h2>
              {bundle.tempVoiceChannels.length === 0 ? (
                <EmptyState
                  title="No active temporary voice rooms"
                  description="Active channels spawned when members join your lobby channel appear here until they empty and auto-delete."
                />
              ) : (
                <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs">
                  {bundle.tempVoiceChannels.map((ch) => (
                    <div key={ch.channel_id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <div className="font-mono text-[#0F172A] dark:text-[#E2E8F0]">
                          Channel {ch.channel_id}
                        </div>
                        <div className="font-mono text-[#64748B] dark:text-[#94A3B8]">
                          Owner ID: {ch.owner_id}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                        {formatDateTime(ch.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>
        </div>
      )}
    </div>
  );
}
