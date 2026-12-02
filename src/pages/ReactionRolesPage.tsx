import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { DiscordUser, GuildBundle } from '../types/dashboard';
import {
  EmptyState,
  GuildSelectionGate,
  InlineBanner,
  PageHeader,
  SurfaceCard,
} from '../components/ui/Primitives';

export function ReactionRolesPage({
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
  const [channelId, setChannelId] = useState('');
  const [messageId, setMessageId] = useState('');
  const [emoji, setEmoji] = useState('');
  const [roleId, setRoleId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!user || !selectedGuildId || !bundle) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Reaction Roles"
          description="Bind Discord message reactions to automatic role assignment via /reactionrole."
        />
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Reaction Roles"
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
      await apiFetch(`/api/guilds/${selectedGuildId}/reaction-roles`, {
        method: 'POST',
        body: JSON.stringify({ channelId, messageId, emoji, roleId }),
      });
      setMessageId('');
      setEmoji('');
      setRoleId('');
      setSuccess('Reaction role binding saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save reaction role.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reaction Roles"
        description="Automatically grant and remove Discord roles when members react to target messages."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Add Reaction Role Binding</h2>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Message ID *</label>
              <input
                type="text"
                required
                pattern="\d{15,22}"
                value={messageId}
                onChange={(e) => setMessageId(e.target.value)}
                placeholder="Discord Message Snowflake"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Emoji *</label>
                <input
                  type="text"
                  required
                  value={emoji}
                  onChange={(e) => setEmoji(e.target.value)}
                  placeholder="e.g. ✅ or role_name"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Role ID *</label>
                <input
                  type="text"
                  required
                  pattern="\d{15,22}"
                  value={roleId}
                  onChange={(e) => setRoleId(e.target.value)}
                  placeholder="Discord Role ID"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Channel ID (optional)</label>
              <input
                type="text"
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                placeholder="Discord Channel ID"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Binding'}
              </button>
            </div>
          </form>
        </SurfaceCard>

        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
            Active Bindings ({bundle.reactionRoles.length})
          </h2>
          {bundle.reactionRoles.length === 0 ? (
            <EmptyState
              title="No reaction role bindings configured"
              description="Bindings created here or with /reactionrole automatically trigger on Discord reactions."
            />
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs">
              {bundle.reactionRoles.map((rr) => (
                <div key={rr.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 font-mono space-y-0.5">
                    <div className="text-[#0F172A] dark:text-[#E2E8F0]">
                      {rr.emoji} → Role {rr.role_id}
                    </div>
                    <div className="text-[11px] text-[#64748B]">Message {rr.message_id}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/guilds/${selectedGuildId}/reaction-roles/${rr.id}`, { method: 'DELETE' });
                      await onRefreshBundle();
                    }}
                    className="p-1.5 text-[#64748B] hover:text-rose-500"
                    title="Delete binding"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
