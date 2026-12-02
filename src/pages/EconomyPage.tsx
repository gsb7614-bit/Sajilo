import React, { useEffect, useState } from 'react';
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

export function EconomyPage({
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
  const [currencyName, setCurrencyName] = useState('Credits');
  const [currencySymbol, setCurrencySymbol] = useState('◈');
  const [dailyAmount, setDailyAmount] = useState(250);
  const [workMin, setWorkMin] = useState(50);
  const [workMax, setWorkMax] = useState(200);

  const [adjUserId, setAdjUserId] = useState('');
  const [adjUsername, setAdjUsername] = useState('');
  const [adjAmount, setAdjAmount] = useState(100);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (bundle?.economyConfig) {
      setEnabled(bundle.economyConfig.enabled);
      setCurrencyName(bundle.economyConfig.currencyName);
      setCurrencySymbol(bundle.economyConfig.currencySymbol);
      setDailyAmount(bundle.economyConfig.dailyAmount);
      setWorkMin(bundle.economyConfig.workMin);
      setWorkMax(bundle.economyConfig.workMax);
    }
  }, [bundle?.economyConfig]);

  if (!user || !selectedGuildId || !bundle) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Economy"
          description="Configure server virtual currency, daily rewards, and member balances."
        />
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Economy"
        />
      </div>
    );
  }

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/economy/config`, {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          currencyName,
          currencySymbol,
          dailyAmount: Number(dailyAmount),
          workMin: Number(workMin),
          workMax: Number(workMax),
        }),
      });
      setSuccess('Economy configuration saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save economy settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/economy/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          userId: adjUserId,
          username: adjUsername,
          amount: Number(adjAmount),
        }),
      });
      setAdjUserId('');
      setAdjUsername('');
      setSuccess('Member balance updated.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to adjust balance.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Economy"
        description="Manage virtual currency parameters and real member balances persisted for this server."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
            Currency & Reward Settings
          </h2>
          <form onSubmit={handleSaveConfig} className="space-y-4">
            <ToggleSwitch
              checked={enabled}
              onChange={setEnabled}
              label="Enable Economy Module"
              description="Allow /balance, /daily, and /leaderboard commands on this server."
            />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                  Currency Name
                </label>
                <input
                  type="text"
                  required
                  value={currencyName}
                  onChange={(e) => setCurrencyName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                  Symbol
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={currencySymbol}
                  onChange={(e) => setCurrencySymbol(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                  Daily Reward
                </label>
                <input
                  type="number"
                  min={1}
                  value={dailyAmount}
                  onChange={(e) => setDailyAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                    Work Min
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={workMin}
                    onChange={(e) => setWorkMin(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                    Work Max
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={workMax}
                    onChange={(e) => setWorkMax(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] disabled:opacity-50 transition-colors"
              >
                {saving ? 'Saving...' : 'Save Economy Config'}
              </button>
            </div>
          </form>
        </SurfaceCard>

        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
            Adjust Member Balance
          </h2>
          <form onSubmit={handleAdjust} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              pattern="\d{15,22}"
              value={adjUserId}
              onChange={(e) => setAdjUserId(e.target.value)}
              placeholder="Discord User ID"
              className="px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            />
            <input
              type="text"
              required
              value={adjUsername}
              onChange={(e) => setAdjUsername(e.target.value)}
              placeholder="Username"
              className="px-3 py-2 text-xs rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            />
            <div className="flex gap-2">
              <input
                type="number"
                required
                value={adjAmount}
                onChange={(e) => setAdjAmount(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-3 py-2 text-xs font-medium rounded-lg bg-[#09090B] dark:bg-white text-white dark:text-[#09090B] whitespace-nowrap"
              >
                Apply
              </button>
            </div>
          </form>

          <div className="pt-3 border-t border-[#E4E4E7] dark:border-[#292929] space-y-3">
            <h3 className="text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
              Leaderboard ({bundle.economyBalances.length})
            </h3>
            {bundle.economyBalances.length === 0 ? (
              <EmptyState
                title="No member balances recorded"
                description="Balances appear once members run /daily or are credited above."
              />
            ) : (
              <div className="divide-y divide-[#E4E4E7] dark:divide-[#292929]">
                {bundle.economyBalances.map((row, idx) => (
                  <div key={row.id} className="py-2.5 flex items-center justify-between text-xs">
                    <span className="text-[#09090B] dark:text-white">
                      <span className="font-mono text-[#71717A] mr-2">#{idx + 1}</span>
                      {row.username}
                    </span>
                    <span className="font-mono tabular-nums text-[#8B5CF6]">
                      {currencySymbol} {(row.balance + row.bank).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </SurfaceCard>
      </div>
    </div>
  );
}
