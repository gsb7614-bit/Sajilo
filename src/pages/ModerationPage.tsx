import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { DiscordUser, GuildBundle } from '../types/dashboard';
import {
  EmptyState,
  GuildSelectionGate,
  InlineBanner,
  PageHeader,
  SurfaceCard,
  ToggleSwitch,
  formatDateTime,
} from '../components/ui/Primitives';

export function ModerationPage({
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
  const [targetUserId, setTargetUserId] = useState('');
  const [targetUsername, setTargetUsername] = useState('');
  const [action, setAction] = useState<'warn' | 'timeout' | 'kick' | 'ban' | 'unban'>('warn');
  const [duration, setDuration] = useState('');
  const [reason, setReason] = useState('');
  const [caseFilter, setCaseFilter] = useState('all');

  // Auto-escalation policy state
  const [warnThreshold, setWarnThreshold] = useState(3);
  const [autoAction, setAutoAction] = useState<'none' | 'timeout' | 'kick' | 'ban'>('timeout');
  const [logChannelId, setLogChannelId] = useState('');
  const [dmOnAction, setDmOnAction] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (bundle?.modConfig) {
      setWarnThreshold(bundle.modConfig.warnThreshold);
      setAutoAction(bundle.modConfig.autoAction);
      setLogChannelId(bundle.modConfig.logChannelId);
      setDmOnAction(bundle.modConfig.dmOnAction);
    }
  }, [bundle?.modConfig]);

  const filteredCases = useMemo(() => {
    const list = bundle?.moderationCases || [];
    if (caseFilter === 'all') return list;
    return list.filter((c) => c.action === caseFilter);
  }, [bundle?.moderationCases, caseFilter]);

  if (!user || !selectedGuildId || !bundle) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Moderation"
          description="Log moderation actions, configure auto-escalation rules, and audit case history."
        />
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Moderation"
        />
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/moderation/cases`, {
        method: 'POST',
        body: JSON.stringify({ targetUserId, targetUsername, action, reason, duration }),
      });
      setTargetUserId('');
      setTargetUsername('');
      setDuration('');
      setReason('');
      setSuccess('Moderation case recorded.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record moderation case.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/moderation/config`, {
        method: 'PUT',
        body: JSON.stringify({ warnThreshold, autoAction, logChannelId, dmOnAction }),
      });
      setSuccess('Auto-escalation policy saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save moderation policy.');
    } finally {
      setSavingPolicy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Moderation"
        description="Configure /modconfig warning thresholds, record moderation cases, and review verified enforcement history."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
            Log New Moderation Case
          </h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Target Discord User ID
              </label>
              <input
                type="text"
                required
                pattern="\d{15,22}"
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                placeholder="15–22 digit snowflake"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Target Username
              </label>
              <input
                type="text"
                required
                value={targetUsername}
                onChange={(e) => setTargetUsername(e.target.value)}
                placeholder="Discord username"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Action
              </label>
              <select
                value={action}
                onChange={(e) => setAction(e.target.value as any)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              >
                <option value="warn">Warn</option>
                <option value="timeout">Timeout</option>
                <option value="kick">Kick</option>
                <option value="ban">Ban</option>
                <option value="unban">Unban</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Duration (optional)
              </label>
              <input
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="e.g. 24h or 7d"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Reason
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe the rule violation..."
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50 transition-colors"
              >
                {submitting ? 'Saving Case...' : 'Record Moderation Case'}
              </button>
            </div>
          </form>
        </SurfaceCard>

        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
            Auto-Escalation Policy (/modconfig)
          </h2>
          <form onSubmit={handleSavePolicy} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Warning Threshold
                </label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={warnThreshold}
                  onChange={(e) => setWarnThreshold(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Escalation Action
                </label>
                <select
                  value={autoAction}
                  onChange={(e) => setAutoAction(e.target.value as any)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                >
                  <option value="none">None (Track only)</option>
                  <option value="timeout">Auto-Timeout</option>
                  <option value="kick">Auto-Kick</option>
                  <option value="ban">Auto-Ban</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Mod Log Channel ID
              </label>
              <input
                type="text"
                value={logChannelId}
                onChange={(e) => setLogChannelId(e.target.value)}
                placeholder="Discord Channel ID"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
            </div>
            <ToggleSwitch
              checked={dmOnAction}
              onChange={setDmOnAction}
              label="DM User on Action"
              description="Notify members via direct message when warned or timed out."
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPolicy}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] bg-[#0F172A] dark:bg-[#E2E8F0] text-white dark:text-[#0D0E12] hover:opacity-90 disabled:opacity-50"
              >
                {savingPolicy ? 'Saving Policy...' : 'Save Escalation Policy'}
              </button>
            </div>
          </form>
        </SurfaceCard>
      </div>

      <SurfaceCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
            Case History ({filteredCases.length})
          </h2>
          <select
            value={caseFilter}
            onChange={(e) => setCaseFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
          >
            <option value="all">All Actions</option>
            <option value="warn">Warnings</option>
            <option value="timeout">Timeouts</option>
            <option value="kick">Kicks</option>
            <option value="ban">Bans</option>
            <option value="unban">Unbans</option>
          </select>
        </div>

        {filteredCases.length === 0 ? (
          <EmptyState
            title="No moderation cases recorded"
            description="Cases logged via the form above or Discord moderation commands will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8]">
                  <th className="py-2.5 pr-4 font-medium">Case</th>
                  <th className="py-2.5 pr-4 font-medium">Action</th>
                  <th className="py-2.5 pr-4 font-medium">Target</th>
                  <th className="py-2.5 pr-4 font-medium">Reason</th>
                  <th className="py-2.5 pr-4 font-medium">Moderator</th>
                  <th className="py-2.5 text-right font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
                {filteredCases.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-[#64748B]">#{c.id}</td>
                    <td className="py-2.5 pr-4 font-mono uppercase text-[#7C3AED] dark:text-[#A78BFA]">
                      {c.action} {c.duration ? `(${c.duration})` : ''}
                    </td>
                    <td className="py-2.5 pr-4 text-[#0F172A] dark:text-[#E2E8F0]">
                      {c.target_username}{' '}
                      <span className="font-mono text-[#64748B]">({c.target_user_id})</span>
                    </td>
                    <td className="py-2.5 pr-4 text-[#64748B] dark:text-[#94A3B8] max-w-sm truncate">
                      {c.reason}
                    </td>
                    <td className="py-2.5 pr-4 text-[#0F172A] dark:text-[#E2E8F0]">
                      {c.moderator_username}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-[#64748B] whitespace-nowrap">
                      {formatDateTime(c.created_at)}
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
