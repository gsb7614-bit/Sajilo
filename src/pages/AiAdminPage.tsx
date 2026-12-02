import React, { useEffect, useState } from 'react';
import { Cpu } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { DiscordUser, GuildBundle } from '../types/dashboard';
import {
  EmptyState,
  GuildSelectionGate,
  InlineBanner,
  KpiMetric,
  PageHeader,
  SurfaceCard,
  ToggleSwitch,
  formatDateTime,
} from '../components/ui/Primitives';

export function AiAdminPage({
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
  const [modAssist, setModAssist] = useState(false);
  const [channelId, setChannelId] = useState('');
  const [tone, setTone] = useState('professional');
  const [allowedModel, setAllowedModel] = useState('gemini-4-hydrogen');
  const [dailyLimit, setDailyLimit] = useState(50);
  const [systemPrompt, setSystemPrompt] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (bundle?.aiConfig) {
      setEnabled(bundle.aiConfig.enabled);
      setModAssist(bundle.aiConfig.modAssist);
      setChannelId(bundle.aiConfig.channelId || '');
      setTone(bundle.aiConfig.tone || 'professional');
      setAllowedModel(bundle.aiConfig.allowedModel || 'gemini-4-hydrogen');
      setDailyLimit(bundle.aiConfig.dailyLimit || 50);
      setSystemPrompt(bundle.aiConfig.systemPrompt || '');
    }
  }, [bundle?.aiConfig]);

  const planConfig = bundle?.effectivePlan?.planConfig;
  const ownerLocked = bundle ? !bundle.aiConfig.adminEnabled : false;
  const planBlocksAdmin = planConfig ? !planConfig.aiAdminAccess : false;
  const readOnly = ownerLocked || planBlocksAdmin;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuildId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/ai/admin`, {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          modAssist,
          channelId,
          tone,
          allowedModel,
          dailyLimit: Number(dailyLimit),
          systemPrompt,
        }),
      });
      setSuccess('AI Admin configuration saved for /ai and /aiadmin.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save AI Admin settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Admin (/aiadmin)"
        description="Control server-level Gemini models, daily usage quotas, channel restrictions, and system instructions synced with /aiadmin."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      {!user || !selectedGuildId || !bundle ? (
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="AI Admin"
        />
      ) : (
        <div className="space-y-6">
          {ownerLocked ? (
            <InlineBanner
              variant="error"
              message="AI Admin for this server is currently locked by the SAJILO Owner. Contact support or ask the owner to unlock it in the Owner Control Center."
            />
          ) : planBlocksAdmin ? (
            <InlineBanner
              variant="info"
              message={`Current plan tier (${bundle.effectivePlan.tier.toUpperCase()}) does not allow modifying AI Admin controls.`}
            />
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiMetric
              label="Owner AI Lock"
              value={bundle.aiConfig.adminEnabled ? 'Unlocked' : 'Locked'}
              subtext={`Plan: ${bundle.effectivePlan.tier.toUpperCase()}`}
              tone={bundle.aiConfig.adminEnabled ? 'positive' : 'danger'}
            />
            <KpiMetric
              label="Assigned Model"
              value={bundle.aiConfig.allowedModel}
              subtext={`${planConfig?.allowedModels.length || 1} model(s) permitted`}
              tone="accent"
            />
            <KpiMetric
              label="Daily Quota"
              value={`${bundle.aiConfig.requestsToday} / ${bundle.aiConfig.dailyLimit}`}
              subtext={`Plan max: ${planConfig?.dailyAiLimit ?? bundle.aiConfig.dailyLimit}/day`}
            />
            <KpiMetric
              label="Lifetime AI Calls"
              value={bundle.aiUsage.totalCalls}
              subtext={
                bundle.aiConfig.lastUsedAt
                  ? `Last used ${formatDateTime(bundle.aiConfig.lastUsedAt)}`
                  : 'No calls recorded'
              }
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <SurfaceCard className="lg:col-span-2 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#7C3AED] dark:text-[#A78BFA]" />
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                  Server AI Policy & Quotas
                </h2>
              </div>

              <form onSubmit={handleSave} className="space-y-4">
                <ToggleSwitch
                  checked={enabled}
                  onChange={setEnabled}
                  disabled={readOnly}
                  label="Enable /ai Command"
                  description="Allow server members to run the /ai slash command."
                />
                <ToggleSwitch
                  checked={modAssist}
                  onChange={setModAssist}
                  disabled={readOnly}
                  label="Moderation AI Context Assist"
                  description="Allow moderators to invoke AI triage summaries."
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      Allowed Gemini Model
                    </label>
                    <select
                      value={allowedModel}
                      disabled={readOnly}
                      onChange={(e) => setAllowedModel(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] disabled:opacity-50"
                    >
                      {(planConfig?.allowedModels || [allowedModel]).map((model) => (
                        <option key={model} value={model}>
                          {model}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      Daily Request Limit (Max {planConfig?.dailyAiLimit ?? 500})
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={planConfig?.dailyAiLimit ?? 50000}
                      disabled={readOnly}
                      value={dailyLimit}
                      onChange={(e) => setDailyLimit(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      Restricted Channel ID (optional)
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={channelId}
                      onChange={(e) => setChannelId(e.target.value)}
                      placeholder="Leave blank for all channels"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] disabled:opacity-50"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      Response Tone
                    </label>
                    <select
                      value={tone}
                      disabled={readOnly}
                      onChange={(e) => setTone(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] disabled:opacity-50"
                    >
                      <option value="professional">Professional</option>
                      <option value="concise">Concise</option>
                      <option value="friendly">Friendly</option>
                      <option value="technical">Technical</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                    System Instruction
                  </label>
                  <textarea
                    rows={4}
                    disabled={readOnly}
                    value={systemPrompt}
                    onChange={(e) => setSystemPrompt(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] disabled:opacity-50"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving || readOnly}
                    className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-45 transition-colors"
                  >
                    {saving ? 'Saving...' : 'Save AI Admin Policy'}
                  </button>
                </div>
              </form>
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Usage by Model
              </h2>
              {bundle.aiUsage.byModel.length === 0 ? (
                <EmptyState
                  title="No model telemetry yet"
                  description="Model usage breakdown populates automatically as /ai runs."
                />
              ) : (
                <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs">
                  {bundle.aiUsage.byModel.map((m) => (
                    <div key={m.model} className="py-2.5 flex items-center justify-between">
                      <span className="font-mono text-[#0F172A] dark:text-[#E2E8F0]">{m.model}</span>
                      <span className="font-mono tabular-nums text-[#7C3AED] dark:text-[#A78BFA]">
                        {m.count} calls
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>
        </div>
      )}
    </div>
  );
}
