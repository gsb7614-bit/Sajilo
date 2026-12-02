import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { DiscordUser } from '../types/dashboard';
import {
  EmptyState,
  InlineBanner,
  PageHeader,
  SurfaceCard,
  formatDateTime,
} from '../components/ui/Primitives';

interface SupportRequestRecord {
  id: number;
  subject: string;
  category: string;
  message: string;
  status: string;
  created_at: string;
}

export function SupportPage({
  user,
  selectedGuildId,
  discordRedirectUri,
  isCustomRedirectUri,
  onLogin,
}: {
  user: DiscordUser | null;
  selectedGuildId: string;
  discordRedirectUri: string | null;
  isCustomRedirectUri: boolean;
  onLogin: () => void;
}) {
  const [requests, setRequests] = useState<SupportRequestRecord[]>([]);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('general');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadRequests = async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ requests: SupportRequestRecord[] }>('/api/support');
      setRequests(res.requests || []);
    } catch {
      // ignore initial unauth
    }
  };

  useEffect(() => {
    void loadRequests();
  }, [user?.discordId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/support', {
        method: 'POST',
        body: JSON.stringify({
          guildId: selectedGuildId || undefined,
          subject,
          category,
          message,
        }),
      });
      setSubject('');
      setMessage('');
      setSuccess('Support ticket submitted to the dashboard owner queue.');
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const callbackUri = discordRedirectUri || 'Loading configured redirect URL...';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support"
        description="Submit verified support requests directly to the SAJILO Owner Panel and verify OAuth callback configuration."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
            Submit Support Request
          </h2>
          {!user ? (
            <EmptyState
              title="Sign in with Discord to open a support ticket"
              description="Authenticated tickets are linked directly to your Discord ID and visible in the Owner Panel."
              action={
                <button
                  type="button"
                  onClick={onLogin}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED]"
                >
                  Login with Discord
                </button>
              }
            />
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Summary of issue or premium inquiry"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                >
                  <option value="general">General Assistance</option>
                  <option value="premium">Premium Inquiry</option>
                  <option value="bot_setup">Bot Connection / Permissions</option>
                  <option value="bug">Bug Report</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#71717A] dark:text-[#A1A1AA]">
                  Details
                </label>
                <textarea
                  rows={4}
                  required
                  minLength={10}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe the steps, server ID, or request details..."
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] text-[#09090B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-[#8B5CF6] text-white hover:bg-[#7C3AED] disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Ticket'}
                </button>
              </div>
            </form>
          )}
        </SurfaceCard>

        <div className="space-y-6">
          <SurfaceCard className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
                Discord Developer Portal Reference
              </h2>
              <span className="text-[11px] font-mono text-[#71717A] dark:text-[#A1A1AA]">
                {isCustomRedirectUri ? 'Custom Override' : 'Default'}
              </span>
            </div>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              Ensure this exact OAuth2 Redirect URI is registered in your Discord Developer Portal application settings (configurable in Owner Panel → Authentication):
            </p>
            <div className="p-3 rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929] font-mono text-xs text-[#09090B] dark:text-white break-all">
              {callbackUri}
            </div>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              Required OAuth2 scopes: <span className="font-mono">identify</span>, <span className="font-mono">guilds</span>. Recommended Bot Privileged Gateway Intents: Server Members Intent and Message Content Intent.
            </p>
          </SurfaceCard>

          <SurfaceCard className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
              Your Support History ({requests.length})
            </h2>
            {requests.length === 0 ? (
              <EmptyState
                title="No support tickets submitted"
                description="Tickets you submit will appear here with live resolution status."
              />
            ) : (
              <div className="divide-y divide-[#E4E4E7] dark:divide-[#292929]">
                {requests.map((r) => (
                  <div key={r.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#09090B] dark:text-white">{r.subject}</span>
                      <span className="font-mono uppercase text-[#8B5CF6]">{r.status}</span>
                    </div>
                    <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">{r.message}</p>
                    <p className="text-[11px] font-mono text-[#71717A]">
                      {r.category} · {formatDateTime(r.created_at)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
}
