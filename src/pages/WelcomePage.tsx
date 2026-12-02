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

export function WelcomePage({
  user,
  selectedGuildId,
  selectedGuildName,
  bundle,
  loggingIn,
  onLogin,
  onSelectServerPage,
  onRefreshBundle,
}: {
  user: DiscordUser | null;
  selectedGuildId: string;
  selectedGuildName: string | null;
  bundle: GuildBundle | null;
  loggingIn: boolean;
  onLogin: () => void;
  onSelectServerPage: () => void;
  onRefreshBundle: () => Promise<void>;
}) {
  const [welcomeEnabled, setWelcomeEnabled] = useState(false);
  const [welcomeChannelId, setWelcomeChannelId] = useState('');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [welcomeEmbed, setWelcomeEmbed] = useState(true);
  const [leaveEnabled, setLeaveEnabled] = useState(false);
  const [leaveChannelId, setLeaveChannelId] = useState('');
  const [leaveMessage, setLeaveMessage] = useState('');
  const [autoRoleId, setAutoRoleId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (bundle?.welcome) {
      setWelcomeEnabled(bundle.welcome.welcomeEnabled);
      setWelcomeChannelId(bundle.welcome.welcomeChannelId);
      setWelcomeMessage(bundle.welcome.welcomeMessage);
      setWelcomeEmbed(bundle.welcome.welcomeEmbed);
      setLeaveEnabled(bundle.welcome.leaveEnabled);
      setLeaveChannelId(bundle.welcome.leaveChannelId);
      setLeaveMessage(bundle.welcome.leaveMessage);
      setAutoRoleId(bundle.welcome.autoRoleId);
    }
  }, [bundle?.welcome]);

  if (!user || !selectedGuildId || !bundle) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Welcome System"
          description="Automate member join greetings, goodbye alerts, and starter role assignments."
        />
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Welcome System"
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
      await apiFetch(`/api/guilds/${selectedGuildId}/welcome`, {
        method: 'PUT',
        body: JSON.stringify({
          welcomeEnabled,
          welcomeChannelId,
          welcomeMessage,
          welcomeEmbed,
          leaveEnabled,
          leaveChannelId,
          leaveMessage,
          autoRoleId,
        }),
      });
      setSuccess('Welcome configuration saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save welcome settings.');
    } finally {
      setSaving(false);
    }
  };

  const previewText = (welcomeMessage || 'Welcome {user} to {server}!')
    .replace(/\{user\}/g, `@${user.globalName || user.username}`)
    .replace(/\{username\}/g, user.username)
    .replace(/\{server\}/g, selectedGuildName || 'Your Server');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Welcome System"
        description="Configure member greeting channels, templates ({user}, {username}, {server}), and auto-roles."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <SurfaceCard className="p-5 lg:col-span-2 space-y-4">
          <ToggleSwitch
            checked={welcomeEnabled}
            onChange={setWelcomeEnabled}
            label="Enable Join Welcome Messages"
            description="Send a greeting when a new member joins the Discord server."
          />
          <ToggleSwitch
            checked={welcomeEmbed}
            onChange={setWelcomeEmbed}
            label="Format as Rich Embed"
            description="Render the welcome greeting in a structured Discord embed card."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                Welcome Channel ID
              </label>
              <input
                type="text"
                value={welcomeChannelId}
                onChange={(e) => setWelcomeChannelId(e.target.value)}
                placeholder="Discord Channel ID"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                Auto-Assign Role ID (optional)
              </label>
              <input
                type="text"
                value={autoRoleId}
                onChange={(e) => setAutoRoleId(e.target.value)}
                placeholder="Discord Role ID"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                Welcome Message Template
              </label>
              <textarea
                rows={3}
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[#E4E4E7] dark:border-[#292929]">
            <ToggleSwitch
              checked={leaveEnabled}
              onChange={setLeaveEnabled}
              label="Enable Member Leave Notifications"
              description="Notify moderators when a member leaves the server."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                Leave Channel ID
              </label>
              <input
                type="text"
                value={leaveChannelId}
                onChange={(e) => setLeaveChannelId(e.target.value)}
                placeholder="Discord Channel ID"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                Leave Message Template
              </label>
              <input
                type="text"
                value={leaveMessage}
                onChange={(e) => setLeaveMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] disabled:opacity-50 transition-colors"
            >
              {saving ? 'Saving...' : 'Save Welcome Configuration'}
            </button>
          </div>
        </SurfaceCard>

        <SurfaceCard className="p-5 space-y-4 h-fit">
          <div>
            <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
              Message Preview
            </h2>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              Live variable substitution preview.
            </p>
          </div>
          <div className="p-4 rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] space-y-2">
            <div className="text-xs font-semibold text-[#8B5CF6]">SAJILO</div>
            <p className="text-xs text-[#09090B] dark:text-[#D4D4D8] whitespace-pre-wrap">
              {previewText}
            </p>
          </div>
        </SurfaceCard>
      </form>
    </div>
  );
}
