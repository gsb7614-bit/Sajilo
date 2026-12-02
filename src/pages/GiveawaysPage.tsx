import React, { useState } from 'react';
import { apiFetch } from '../lib/api';
import type { DiscordUser, GuildBundle } from '../types/dashboard';
import {
  EmptyState,
  GuildSelectionGate,
  InlineBanner,
  PageHeader,
  SurfaceCard,
  formatDateTime,
} from '../components/ui/Primitives';

export function GiveawaysPage({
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
  const [prize, setPrize] = useState('');
  const [channelId, setChannelId] = useState('');
  const [winnerCount, setWinnerCount] = useState(1);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!user || !selectedGuildId || !bundle) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Giveaways"
          description="Schedule and monitor server giveaways with persistent end timestamps."
        />
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Giveaways"
        />
      </div>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/giveaways`, {
        method: 'POST',
        body: JSON.stringify({
          prize,
          channelId,
          winnerCount: Number(winnerCount),
          durationMinutes: Number(durationMinutes),
        }),
      });
      setPrize('');
      setChannelId('');
      setSuccess('Giveaway created.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create giveaway.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnd = async (id: number) => {
    setError(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/giveaways/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'ended' }),
      });
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to end giveaway.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Giveaways"
        description="Launch community giveaways and manage active prize draws."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <SurfaceCard className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
          Create Giveaway
        </h2>
        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="space-y-1.5 md:col-span-2">
            <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
              Prize Title
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={prize}
              onChange={(e) => setPrize(e.target.value)}
              placeholder="e.g. Discord Nitro Monthly"
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
              Channel ID (optional)
            </label>
            <input
              type="text"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              placeholder="Channel ID"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                Winners
              </label>
              <input
                type="number"
                min={1}
                max={25}
                value={winnerCount}
                onChange={(e) => setWinnerCount(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                Minutes
              </label>
              <input
                type="number"
                min={1}
                max={43200}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
            </div>
          </div>
          <div className="md:col-span-4 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] disabled:opacity-50 transition-colors"
            >
              {saving ? 'Creating...' : 'Launch Giveaway'}
            </button>
          </div>
        </form>
      </SurfaceCard>

      <SurfaceCard className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
            Giveaway History
          </h2>
          <span className="text-xs font-mono tabular-nums text-[#71717A] dark:text-[#A1A1AA]">
            {bundle.giveaways.length} record{bundle.giveaways.length === 1 ? '' : 's'}
          </span>
        </div>

        {bundle.giveaways.length === 0 ? (
          <EmptyState
            title="No giveaways created yet"
            description="Launch a giveaway above to track winners, duration, and status."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E4E4E7] dark:border-[#292929] text-[#71717A] dark:text-[#A1A1AA]">
                  <th className="py-2.5 pr-4 font-medium">Prize</th>
                  <th className="py-2.5 pr-4 font-medium">Winners</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 pr-4 font-medium">Ends</th>
                  <th className="py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] dark:divide-[#292929]">
                {bundle.giveaways.map((g) => (
                  <tr key={g.id}>
                    <td className="py-2.5 pr-4 font-medium text-[#09090B] dark:text-white">
                      {g.prize}
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-[#71717A]">
                      {g.winner_count}
                    </td>
                    <td className="py-2.5 pr-4 font-mono uppercase text-[#8B5CF6]">
                      {g.status}
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-[#71717A] whitespace-nowrap">
                      {formatDateTime(g.ends_at)}
                    </td>
                    <td className="py-2.5 text-right">
                      {g.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => void handleEnd(g.id)}
                          className="px-2.5 py-1 text-xs rounded-md border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white hover:bg-[#F4F4F5] dark:hover:bg-[#111111]"
                        >
                          End Now
                        </button>
                      ) : (
                        <span className="text-[#71717A]">Completed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
