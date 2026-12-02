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
  formatDateTime,
} from '../components/ui/Primitives';

export function PollsPage({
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
  const [question, setQuestion] = useState('');
  const [optionsText, setOptionsText] = useState('Yes\nNo');
  const [channelId, setChannelId] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!user || !selectedGuildId || !bundle) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Polls"
          description="Create server polls, inspect live vote counts, and close or remove finished polls."
        />
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Polls"
        />
      </div>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const options = optionsText
      .split(/\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/polls`, {
        method: 'POST',
        body: JSON.stringify({ question, options, channelId, durationMinutes }),
      });
      setQuestion('');
      setOptionsText('Option A\nOption B');
      setSuccess('Poll created.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create poll.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Polls"
        description="Manage /poll voting sessions and audit community vote distributions."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Create Poll</h2>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Question
              </label>
              <input
                type="text"
                required
                minLength={4}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="What should the next community event be?"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Options (one per line, 2–8 options)
              </label>
              <textarea
                rows={4}
                required
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Channel ID (optional)
                </label>
                <input
                  type="text"
                  value={channelId}
                  onChange={(e) => setChannelId(e.target.value)}
                  placeholder="Discord Channel ID"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Duration (mins, 0 = manual)
                </label>
                <input
                  type="number"
                  min={0}
                  max={43200}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50"
              >
                {saving ? 'Creating...' : 'Create Poll'}
              </button>
            </div>
          </form>
        </SurfaceCard>

        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
            Server Polls ({bundle.polls.length})
          </h2>
          {bundle.polls.length === 0 ? (
            <EmptyState
              title="No polls created yet"
              description="Polls created via /poll or this panel appear here with real vote totals."
            />
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] space-y-3">
              {bundle.polls.map((poll) => {
                const voteValues = Object.values(poll.votes || {});
                return (
                  <div key={poll.id} className="pt-3 first:pt-0 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                          #{poll.id} · {poll.question}
                        </div>
                        <div className="text-[11px] font-mono text-[#64748B]">
                          {poll.closed ? 'CLOSED' : 'ACTIVE'} · {voteValues.length} votes · {formatDateTime(poll.created_at)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/guilds/${selectedGuildId}/polls/${poll.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ closed: !poll.closed }),
                            });
                            await onRefreshBundle();
                          }}
                          className="px-2.5 py-1 text-xs rounded border border-[#E2E8F0] dark:border-[#262934]"
                        >
                          {poll.closed ? 'Reopen' : 'Close'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/guilds/${selectedGuildId}/polls/${poll.id}`, { method: 'DELETE' });
                            await onRefreshBundle();
                          }}
                          className="p-1 text-[#64748B] hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                      {poll.options.map((opt, idx) => {
                        const count = voteValues.filter((v) => v === String(idx) || v === opt).length;
                        return (
                          <div
                            key={`${poll.id}-${idx}`}
                            className="px-2.5 py-1.5 rounded bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] flex justify-between gap-2"
                          >
                            <span className="truncate">{opt}</span>
                            <span className="font-mono text-[#7C3AED] shrink-0">{count}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
