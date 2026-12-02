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

export function SuggestionsPage({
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
  const [content, setContent] = useState('');
  const [notesById, setNotesById] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!user || !selectedGuildId || !bundle) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Suggestions"
          description="Submit, review, approve, or deny server improvement ideas from /suggest."
        />
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Suggestions"
        />
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/suggestions`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      });
      setContent('');
      setSuccess('Suggestion recorded.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create suggestion.');
    } finally {
      setSaving(false);
    }
  };

  const handleReview = async (id: number, status: 'approved' | 'denied' | 'implemented') => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/suggestions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reviewerNotes: notesById[id] || '' }),
      });
      setSuccess(`Suggestion #${id} marked ${status}.`);
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update suggestion.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suggestions"
        description="Manage /suggest and /suggestion community feedback workflows."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <SurfaceCard className="p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Add Suggestion</h2>
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            required
            minLength={5}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Describe a server suggestion or feature idea..."
            className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] whitespace-nowrap"
          >
            Submit Suggestion
          </button>
        </form>
      </SurfaceCard>

      <SurfaceCard className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
          Suggestion Queue ({bundle.suggestions.length})
        </h2>
        {bundle.suggestions.length === 0 ? (
          <EmptyState
            title="No suggestions recorded"
            description="Suggestions submitted in Discord with /suggest appear here for staff review."
          />
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
            {bundle.suggestions.map((s) => (
              <div key={s.id} className="py-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                    #{s.id} · {s.username}
                  </span>
                  <span
                    className={`font-mono uppercase ${
                      s.status === 'approved' || s.status === 'implemented'
                        ? 'text-emerald-500'
                        : s.status === 'denied'
                        ? 'text-rose-500'
                        : 'text-[#7C3AED]'
                    }`}
                  >
                    {s.status} · {formatDateTime(s.created_at)}
                  </span>
                </div>
                <p className="text-xs text-[#0F172A] dark:text-[#E2E8F0]">{s.content}</p>
                {s.reviewer_notes ? (
                  <p className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                    Note ({s.reviewed_by}): {s.reviewer_notes}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={notesById[s.id] ?? ''}
                    onChange={(e) => setNotesById((prev) => ({ ...prev, [s.id]: e.target.value }))}
                    placeholder="Optional staff review note..."
                    className="flex-1 min-w-[200px] px-3 py-1.5 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleReview(s.id, 'approved')}
                    className="px-2.5 py-1.5 text-xs rounded border border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReview(s.id, 'implemented')}
                    className="px-2.5 py-1.5 text-xs rounded border border-[#7C3AED]/40 text-[#7C3AED] dark:text-[#A78BFA] hover:bg-[#7C3AED]/10"
                  >
                    Implemented
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReview(s.id, 'denied')}
                    className="px-2.5 py-1.5 text-xs rounded border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                  >
                    Deny
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
