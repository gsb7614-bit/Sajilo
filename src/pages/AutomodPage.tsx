import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { DiscordUser, GuildBundle } from '../types/dashboard';
import {
  GuildSelectionGate,
  InlineBanner,
  PageHeader,
  SurfaceCard,
  ToggleSwitch,
} from '../components/ui/Primitives';

export function AutomodPage({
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
  const [antiSpam, setAntiSpam] = useState(false);
  const [antiLinks, setAntiLinks] = useState(false);
  const [antiInvites, setAntiInvites] = useState(false);
  const [capsFilter, setCapsFilter] = useState(false);
  const [capsThreshold, setCapsThreshold] = useState(75);
  const [action, setAction] = useState('delete');
  const [wordsText, setWordsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (bundle?.automod) {
      setEnabled(bundle.automod.enabled);
      setAntiSpam(bundle.automod.antiSpam);
      setAntiLinks(bundle.automod.antiLinks);
      setAntiInvites(bundle.automod.antiInvites);
      setCapsFilter(bundle.automod.capsFilter);
      setCapsThreshold(bundle.automod.capsThreshold);
      setAction(bundle.automod.action || 'delete');
      setWordsText((bundle.automod.bannedWords || []).join(', '));
    }
  }, [bundle?.automod]);

  if (!user || !selectedGuildId || !bundle) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Automod"
          description="Automated message inspection, anti-invite enforcement, and keyword filters."
        />
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Automod"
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
      const bannedWords = wordsText
        .split(',')
        .map((w) => w.trim())
        .filter(Boolean);
      await apiFetch(`/api/guilds/${selectedGuildId}/automod`, {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          antiSpam,
          antiLinks,
          antiInvites,
          capsFilter,
          capsThreshold: Number(capsThreshold),
          bannedWords,
          action,
        }),
      });
      setSuccess('Automod rules saved and active.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save automod configuration.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automod"
        description="Configure automated content moderation evaluated by SAJILO in real time."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <form onSubmit={handleSave} className="space-y-6">
        <SurfaceCard className="p-5">
          <ToggleSwitch
            checked={enabled}
            onChange={setEnabled}
            label="Enable Automod Engine"
            description="Master toggle for real-time Discord message filtering on this server."
          />
          <ToggleSwitch
            checked={antiInvites}
            onChange={setAntiInvites}
            label="Block Discord Invite Links"
            description="Detect and remove unauthorized discord.gg and discord.com/invite URLs."
          />
          <ToggleSwitch
            checked={antiLinks}
            onChange={setAntiLinks}
            label="Block External URLs"
            description="Filter all http:// and https:// links posted by non-moderators."
          />
          <ToggleSwitch
            checked={antiSpam}
            onChange={setAntiSpam}
            label="Anti-Spam Protection"
            description="Detect rapid repeated message bursts across channels."
          />
          <ToggleSwitch
            checked={capsFilter}
            onChange={setCapsFilter}
            label="Excessive Uppercase Filter"
            description="Flag messages exceeding the configured uppercase percentage threshold."
          />
        </SurfaceCard>

        <SurfaceCard className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
              Enforcement Action
            </label>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            >
              <option value="delete">Delete Message</option>
              <option value="warn">Delete & Log Warning</option>
              <option value="timeout">Delete & Timeout Member</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
              Uppercase Threshold (%)
            </label>
            <input
              type="number"
              min={30}
              max={100}
              value={capsThreshold}
              onChange={(e) => setCapsThreshold(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
              Blocked Keywords (comma-separated)
            </label>
            <textarea
              rows={3}
              value={wordsText}
              onChange={(e) => setWordsText(e.target.value)}
              placeholder="Enter comma-separated terms to block..."
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
            />
          </div>
          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] disabled:opacity-50 transition-colors"
            >
              {saving ? 'Saving Rules...' : 'Save Automod Rules'}
            </button>
          </div>
        </SurfaceCard>
      </form>
    </div>
  );
}
