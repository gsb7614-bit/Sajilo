import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { DiscordUser, GuildBundle } from '../types/dashboard';
import {
  EmptyState,
  GuildSelectionGate,
  InlineBanner,
  PageHeader,
  SurfaceCard,
  ToggleSwitch,
} from '../components/ui/Primitives';

export function LevelingPage({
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
  const [enabled, setEnabled] = useState(true);
  const [xpPerMessage, setXpPerMessage] = useState(15);
  const [cooldownSeconds, setCooldownSeconds] = useState(60);
  const [announceChannelId, setAnnounceChannelId] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (bundle?.levelConfig) {
      setEnabled(bundle.levelConfig.enabled);
      setXpPerMessage(bundle.levelConfig.xpPerMessage);
      setCooldownSeconds(bundle.levelConfig.cooldownSeconds);
      setAnnounceChannelId(bundle.levelConfig.announceChannelId);
    }
  }, [bundle?.levelConfig]);

  if (!user || !selectedGuildId || !bundle) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Leveling & XP"
          description="Configure /levelconfig XP progression, cooldowns, and inspect server leaderboards."
        />
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Leveling & XP"
        />
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/leveling/config`, {
        method: 'PUT',
        body: JSON.stringify({ enabled, xpPerMessage, cooldownSeconds, announceChannelId }),
      });
      setSuccess('Leveling settings saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save leveling settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetUser = async (userId: string) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/leveling/users/${userId}`, { method: 'DELETE' });
      setSuccess(`Reset XP record for ${userId}.`);
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset user XP.');
    }
  };

  const handleResetAll = async () => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/leveling/reset`, { method: 'POST' });
      setConfirmResetAll(false);
      setSuccess('All server leaderboard XP records cleared.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset server XP.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leveling & XP"
        description="Configure /levelconfig XP gain rates, cooldowns, level-up announcements, and member /leaderboard standings."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
            XP Progression Settings
          </h2>
          <form onSubmit={handleSave} className="space-y-4">
            <ToggleSwitch
              checked={enabled}
              onChange={setEnabled}
              label="Enable Leveling System"
              description="Award XP on Discord messages and track /rank & /leaderboard."
            />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  XP Per Message
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={xpPerMessage}
                  onChange={(e) => setXpPerMessage(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Cooldown (seconds)
                </label>
                <input
                  type="number"
                  min={5}
                  max={3600}
                  value={cooldownSeconds}
                  onChange={(e) => setCooldownSeconds(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Level-Up Announcement Channel ID
              </label>
              <input
                type="text"
                value={announceChannelId}
                onChange={(e) => setAnnounceChannelId(e.target.value)}
                placeholder="Optional Channel ID (defaults to active channel)"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Leveling Config'}
              </button>
            </div>
          </form>
        </SurfaceCard>

        <SurfaceCard className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              Server Leaderboard ({bundle.levelLeaderboard.length})
            </h2>
            {bundle.levelLeaderboard.length > 0 ? (
              confirmResetAll ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleResetAll()}
                    className="px-2.5 py-1 text-xs rounded bg-rose-600 text-white"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(false)}
                    className="px-2.5 py-1 text-xs rounded border border-[#E2E8F0] dark:border-[#262934]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(true)}
                  className="px-2.5 py-1 text-xs rounded border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                >
                  Reset All XP
                </button>
              )
            ) : null}
          </div>

          {bundle.levelLeaderboard.length === 0 ? (
            <EmptyState
              title="No XP activity yet"
              description="Members chatting in Discord earn XP automatically once leveling is enabled."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8]">
                    <th className="py-2 pr-3 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">Member</th>
                    <th className="py-2 pr-3 font-medium">Level</th>
                    <th className="py-2 pr-3 font-medium">XP</th>
                    <th className="py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
                  {bundle.levelLeaderboard.map((row, idx) => (
                    <tr key={row.user_id}>
                      <td className="py-2.5 pr-3 font-mono text-[#64748B]">{idx + 1}</td>
                      <td className="py-2.5 pr-3 font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                        {row.username || row.user_id}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#7C3AED] dark:text-[#A78BFA]">
                        Lvl {row.level}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                        {row.xp.toLocaleString()} ({row.messages_count} msgs)
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleResetUser(row.user_id)}
                          className="p-1 text-[#64748B] hover:text-rose-500"
                          title="Reset user XP"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
