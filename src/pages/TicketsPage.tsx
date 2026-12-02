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
  formatDateTime,
} from '../components/ui/Primitives';

export function TicketsPage({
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
  const [categoryId, setCategoryId] = useState('');
  const [supportRoleId, setSupportRoleId] = useState('');
  const [transcriptChannelId, setTranscriptChannelId] = useState('');
  const [panelTitle, setPanelTitle] = useState('Support Tickets');
  const [panelDescription, setPanelDescription] = useState('');
  const [newSubject, setNewSubject] = useState('');

  // Ticket category form
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catRole, setCatRole] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (bundle?.ticketConfig) {
      setEnabled(bundle.ticketConfig.enabled);
      setCategoryId(bundle.ticketConfig.categoryId);
      setSupportRoleId(bundle.ticketConfig.supportRoleId);
      setTranscriptChannelId(bundle.ticketConfig.transcriptChannelId);
      setPanelTitle(bundle.ticketConfig.panelTitle);
      setPanelDescription(bundle.ticketConfig.panelDescription);
    }
  }, [bundle?.ticketConfig]);

  if (!user || !selectedGuildId || !bundle) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Tickets"
          description="Configure Discord support ticket panels, ticket categories, and manage active member tickets."
        />
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Tickets"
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
      await apiFetch(`/api/guilds/${selectedGuildId}/tickets/config`, {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          categoryId,
          supportRoleId,
          transcriptChannelId,
          panelTitle,
          panelDescription,
        }),
      });
      setSuccess('Ticket panel configuration saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save ticket configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/tickets/categories`, {
        method: 'POST',
        body: JSON.stringify({ name: catName.trim(), description: catDesc.trim(), supportRoleId: catRole.trim() }),
      });
      setCatName('');
      setCatDesc('');
      setCatRole('');
      setSuccess('Ticket category saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save ticket category.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async (id: number) => {
    setError(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/tickets/categories/${id}`, { method: 'DELETE' });
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete ticket category.');
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubject.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/tickets`, {
        method: 'POST',
        body: JSON.stringify({ subject: newSubject.trim() }),
      });
      setNewSubject('');
      setSuccess('Ticket opened.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ticket.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTicket = async (ticketId: number, currentStatus: 'open' | 'closed') => {
    setError(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/tickets/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: currentStatus === 'open' ? 'closed' : 'open' }),
      });
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ticket status.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tickets"
        description="Manage /ticket-setup panel configuration, /ticket-category routing, and live support tickets."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
            Ticket Panel Settings
          </h2>
          <form onSubmit={handleSaveConfig} className="space-y-4">
            <ToggleSwitch
              checked={enabled}
              onChange={setEnabled}
              label="Enable Ticket System"
              description="Allow members to open tracked tickets via /ticket."
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Category ID
                </label>
                <input
                  type="text"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  placeholder="Discord Category ID"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Support Role ID
                </label>
                <input
                  type="text"
                  value={supportRoleId}
                  onChange={(e) => setSupportRoleId(e.target.value)}
                  placeholder="Discord Role ID"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Transcript Channel ID
              </label>
              <input
                type="text"
                value={transcriptChannelId}
                onChange={(e) => setTranscriptChannelId(e.target.value)}
                placeholder="Discord Channel ID"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Panel Title
              </label>
              <input
                type="text"
                value={panelTitle}
                onChange={(e) => setPanelTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Panel Description
              </label>
              <textarea
                rows={2}
                value={panelDescription}
                onChange={(e) => setPanelDescription(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50 transition-colors"
              >
                {saving ? 'Saving...' : 'Save Panel Settings'}
              </button>
            </div>
          </form>
        </SurfaceCard>

        <div className="space-y-6">
          {/* Ticket Categories */}
          <SurfaceCard className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              Ticket Categories (/ticket-category)
            </h2>
            <form onSubmit={handleCreateCategory} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                minLength={2}
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Category name"
                className="px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
              <input
                type="text"
                value={catRole}
                onChange={(e) => setCatRole(e.target.value)}
                placeholder="Support Role ID"
                className="px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-3 py-2 text-xs font-medium rounded-lg bg-[#0F172A] dark:bg-[#E2E8F0] text-white dark:text-[#0D0E12] hover:opacity-90"
              >
                Add Category
              </button>
              <input
                type="text"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Optional category description..."
                className="sm:col-span-3 px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
            </form>

            {bundle.ticketCategories.length > 0 ? (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs">
                {bundle.ticketCategories.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">{c.name}</div>
                      <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                        {c.description || 'No description'} {c.support_role_id ? `· Role ${c.support_role_id}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCategory(c.id)}
                      className="p-1.5 text-[#64748B] hover:text-rose-500"
                      title="Delete category"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                No custom ticket categories configured yet.
              </p>
            )}
          </SurfaceCard>

          <SurfaceCard className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              Server Ticket Queue ({bundle.tickets.length})
            </h2>
            <form onSubmit={handleCreateTicket} className="flex gap-2">
              <input
                type="text"
                required
                minLength={3}
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="Open ticket manually..."
                className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] whitespace-nowrap"
              >
                Open Ticket
              </button>
            </form>

            {bundle.tickets.length === 0 ? (
              <EmptyState
                title="No tickets yet"
                description="Tickets created in Discord with /ticket or via this dashboard appear here."
              />
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
                {bundle.tickets.map((t) => (
                  <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0] truncate">
                        #{t.id} · {t.subject}
                      </div>
                      <div className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                        {t.username} · {t.status.toUpperCase()} · {formatDateTime(t.created_at)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleTicket(t.id, t.status)}
                      className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] whitespace-nowrap shrink-0"
                    >
                      {t.status === 'open' ? 'Close' : 'Reopen'}
                    </button>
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
