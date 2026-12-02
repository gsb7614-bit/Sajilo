import React, { useEffect, useState } from 'react';
import { BotMessageSquare, Lock, Send } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { DiscordUser, GuildBundle } from '../types/dashboard';
import {
  EmptyState,
  InlineBanner,
  KpiMetric,
  PageHeader,
  SurfaceCard,
  formatDateTime,
} from '../components/ui/Primitives';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  model?: string;
  timestamp: string;
}

const DEFAULT_ALLOWED_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
];

export function AiChatPage({
  user,
  selectedGuildId,
  selectedGuildName,
  bundle,
  loggingIn,
  onLogin,
  onRefreshBundle,
}: {
  user: DiscordUser | null;
  selectedGuildId: string;
  selectedGuildName: string | null;
  bundle: GuildBundle | null;
  loggingIn: boolean;
  onLogin: () => void;
  onRefreshBundle: () => Promise<void>;
}) {
  const [prompt, setPrompt] = useState('');
  const [selectedModel, setSelectedModel] = useState('gemini-4-hydrogen');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableModels =
    bundle?.effectivePlan?.planConfig?.allowedModels?.length
      ? bundle.effectivePlan.planConfig.allowedModels
      : DEFAULT_ALLOWED_MODELS;

  useEffect(() => {
    if (bundle?.aiConfig?.allowedModel && availableModels.includes(bundle.aiConfig.allowedModel)) {
      setSelectedModel(bundle.aiConfig.allowedModel);
    } else if (availableModels[0]) {
      setSelectedModel(availableModels[0]);
    }
  }, [bundle?.aiConfig?.allowedModel, availableModels]);

  const effectiveLimit = bundle
    ? Math.min(
        bundle.aiConfig.dailyLimit,
        bundle.effectivePlan?.planConfig?.dailyAiLimit ?? bundle.aiConfig.dailyLimit
      )
    : null;

  const isLockedByOwner = bundle ? !bundle.aiConfig.adminEnabled : false;
  const isDisabledOnServer = bundle ? !bundle.aiConfig.enabled : false;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = prompt.trim();
    if (clean.length < 2) return;

    setSending(true);
    setError(null);
    const userTurn: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userTurn]);
    setPrompt('');

    try {
      const res = await apiFetch<{ text: string; model: string }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          guildId: selectedGuildId || undefined,
          prompt: clean,
          model: selectedModel,
        }),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.text,
          model: res.model,
          timestamp: new Date().toISOString(),
        },
      ]);
      if (selectedGuildId) {
        await onRefreshBundle();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Chat (/ai)"
        description="Execute server-side Gemini AI prompts using your server's configured /ai personality, tone, model, and quota."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}

      {bundle && isLockedByOwner ? (
        <InlineBanner
          variant="error"
          message="AI execution for this server has been disabled by the SAJILO Owner in Owner Control Center."
        />
      ) : null}

      {bundle && !isLockedByOwner && isDisabledOnServer ? (
        <InlineBanner
          variant="info"
          message="The /ai command is currently disabled for Discord members on this server. Enable it in AI Admin."
        />
      ) : null}

      {!user ? (
        <SurfaceCard className="p-8 text-center space-y-4">
          <div className="w-10 h-10 rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] flex items-center justify-center mx-auto">
            <Lock className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8]" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              Sign in with Discord to run /ai Chat
            </h3>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] max-w-md mx-auto">
              All Gemini requests are executed server-side with real per-guild quotas and model entitlements.
            </p>
          </div>
          <button
            type="button"
            onClick={onLogin}
            disabled={loggingIn}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50"
          >
            {loggingIn ? 'Connecting...' : 'Login with Discord'}
          </button>
        </SurfaceCard>
      ) : (
        <div className="space-y-6">
          {bundle ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <KpiMetric
                label="Server Context"
                value={selectedGuildName || bundle.settings.guildName || bundle.settings.guildId}
                subtext={`Tier: ${bundle.effectivePlan.tier.toUpperCase()}`}
              />
              <KpiMetric
                label="Active Model"
                value={selectedModel}
                subtext={`Tone: ${bundle.aiConfig.tone}`}
                tone="accent"
              />
              <KpiMetric
                label="Daily AI Usage"
                value={`${bundle.aiConfig.requestsToday} / ${effectiveLimit ?? bundle.aiConfig.dailyLimit}`}
                subtext={`Reset date: ${bundle.aiConfig.lastResetDate || 'Today'}`}
              />
              <KpiMetric
                label="Total Recorded Calls"
                value={bundle.aiUsage.totalCalls}
                subtext={`${bundle.aiUsage.todayCalls} today across /ai & web`}
              />
            </div>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <SurfaceCard className="lg:col-span-2 p-5 flex flex-col gap-4 min-h-[420px]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0] dark:border-[#262934]">
                <div className="flex items-center gap-2">
                  <BotMessageSquare className="w-4 h-4 text-[#7C3AED] dark:text-[#A78BFA]" />
                  <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                    Interactive AI Session
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">Model</label>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="px-2.5 py-1 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                  >
                    {availableModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto max-h-[380px] pr-1">
                {messages.length === 0 ? (
                  <EmptyState
                    title="Ready for /ai execution"
                    description={
                      bundle
                        ? `System instruction (${bundle.aiConfig.tone}): ${bundle.aiConfig.systemPrompt}`
                        : 'Select a server for server-scoped prompts, or send a prompt directly.'
                    }
                  />
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3.5 rounded-lg border text-xs space-y-1.5 ${
                        m.role === 'user'
                          ? 'bg-[#F1F5F9] dark:bg-[#181B23] border-[#E2E8F0] dark:border-[#262934] ml-6'
                          : 'bg-[#7C3AED]/8 border-[#7C3AED]/30 mr-6'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                        <span>{m.role === 'user' ? user.username : `SAJILO (${m.model || selectedModel})`}</span>
                        <span>{formatDateTime(m.timestamp)}</span>
                      </div>
                      <p className="text-[#0F172A] dark:text-[#E2E8F0] whitespace-pre-wrap leading-relaxed">
                        {m.text}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSend} className="pt-3 border-t border-[#E2E8F0] dark:border-[#262934] flex gap-2.5">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={2000}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  disabled={sending || isLockedByOwner}
                  placeholder={
                    isLockedByOwner
                      ? 'Disabled by SAJILO Owner'
                      : 'Ask SAJILO AI a question...'
                  }
                  className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED] disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={sending || isLockedByOwner}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending ? 'Running...' : 'Send'}</span>
                </button>
              </form>
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Recent Recorded AI Calls
              </h2>
              {!bundle || bundle.aiUsage.recent.length === 0 ? (
                <EmptyState
                  title="No AI logs yet"
                  description="Completed /ai Discord commands and dashboard prompts for this server are recorded here."
                />
              ) : (
                <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs">
                  {bundle.aiUsage.recent.slice(0, 12).map((row) => (
                    <div key={row.id} className="py-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                          {row.username || row.user_id}
                        </span>
                        <span className="font-mono text-[11px] text-[#7C3AED] dark:text-[#A78BFA]">
                          {row.source}
                        </span>
                      </div>
                      <div className="flex items-center justify-between font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        <span>{row.model}</span>
                        <span>
                          {row.prompt_chars}→{row.response_chars}ch · {formatDateTime(row.created_at)}
                        </span>
                      </div>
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
