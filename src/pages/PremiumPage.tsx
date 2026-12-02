import React, { useEffect, useState } from 'react';
import { Crown, Check } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { DiscordUser, FeaturePlanConfig } from '../types/dashboard';
import {
  EmptyState,
  InlineBanner,
  LoadingSpinner,
  PageHeader,
  SurfaceCard,
  formatDateTime,
} from '../components/ui/Primitives';

interface SubscriptionRecord {
  id: number;
  target_type: string;
  target_id: string;
  target_name: string;
  plan: string;
  status: string;
  expires_at: string | null;
  notes: string;
  created_at: string;
}

export function PremiumPage({
  user,
  selectedGuildId,
  onLogin,
  onGoSupport,
}: {
  user: DiscordUser | null;
  selectedGuildId: string;
  onLogin: () => void;
  onGoSupport: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [subs, setSubs] = useState<SubscriptionRecord[]>([]);
  const [plans, setPlans] = useState<Record<'free' | 'pro' | 'enterprise', FeaturePlanConfig> | null>(null);
  const [activeTier, setActiveTier] = useState<'free' | 'pro' | 'enterprise' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const planQs = selectedGuildId ? `?guildId=${encodeURIComponent(selectedGuildId)}` : '';
    Promise.all([
      apiFetch<{ authenticated: boolean; subscriptions: SubscriptionRecord[] }>('/api/premium'),
      apiFetch<{ plans: Record<'free' | 'pro' | 'enterprise', FeaturePlanConfig>; activeTier: 'free' | 'pro' | 'enterprise' | null }>(`/api/plans${planQs}`),
    ])
      .then(([premRes, plansRes]) => {
        if (!active) return;
        setSubs(premRes.subscriptions || []);
        setPlans(plansRes.plans || null);
        setActiveTier(plansRes.activeTier);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load premium subscriptions.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.discordId, selectedGuildId]);

  const orderedPlans = plans ? [plans.free, plans.pro, plans.enterprise] : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Premium"
        description="Verified premium subscription records and live Owner-configured feature plan entitlements."
      />

      {error ? <InlineBanner variant="error" message={error} /> : null}

      {/* Current Database Subscriptions */}
      <SurfaceCard className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Crown className="w-4 h-4 text-[#7C3AED]" />
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              Your Active & Historical Subscriptions
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
            {subs.length} record{subs.length === 1 ? '' : 's'}
          </span>
        </div>

        {!user ? (
          <EmptyState
            title="Sign in with Discord to check premium status"
            description="Premium entitlements are matched against your real Discord User ID and server IDs."
            action={
              <button
                type="button"
                onClick={onLogin}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] transition-colors"
              >
                Login with Discord
              </button>
            }
          />
        ) : loading ? (
          <LoadingSpinner label="Checking database subscription records..." />
        ) : subs.length === 0 ? (
          <EmptyState
            title="No premium subscription records found"
            description="Your Discord account and servers currently run on the Standard tier. Subscriptions assigned in the Owner Control Center appear here immediately."
            action={
              <button
                type="button"
                onClick={onGoSupport}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] transition-colors"
              >
                Request Upgrade via Support
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8]">
                  <th className="py-2.5 pr-4 font-medium">Target</th>
                  <th className="py-2.5 pr-4 font-medium">Type</th>
                  <th className="py-2.5 pr-4 font-medium">Plan</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 pr-4 font-medium">Expires</th>
                  <th className="py-2.5 text-right font-medium">Assigned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
                {subs.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-4 font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                      {s.target_name} <span className="font-mono text-[#64748B]">({s.target_id})</span>
                    </td>
                    <td className="py-2.5 pr-4 capitalize text-[#64748B] dark:text-[#94A3B8]">
                      {s.target_type}
                    </td>
                    <td className="py-2.5 pr-4 font-mono uppercase text-[#7C3AED] dark:text-[#A78BFA]">{s.plan}</td>
                    <td className="py-2.5 pr-4 font-mono capitalize text-[#0F172A] dark:text-[#E2E8F0]">
                      {s.status}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[#64748B] dark:text-[#94A3B8]">
                      {s.expires_at ? formatDateTime(s.expires_at) : 'Lifetime'}
                    </td>
                    <td className="py-2.5 text-right font-mono text-[#64748B] dark:text-[#94A3B8]">
                      {formatDateTime(s.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>

      {/* Live Owner-Configured Plan Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {orderedPlans.map((tier) => {
          const isCurrent = activeTier === tier.id;
          return (
            <SurfaceCard
              key={tier.id}
              className={`p-5 flex flex-col justify-between gap-4 ${
                isCurrent ? 'ring-1 ring-[#7C3AED] border-[#7C3AED]' : ''
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[#64748B] dark:text-[#94A3B8]">
                  <span>{tier.audience}</span>
                  {isCurrent ? (
                    <span className="font-mono text-[#7C3AED] dark:text-[#A78BFA] font-semibold">
                      Active Server
                    </span>
                  ) : null}
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                    {tier.name}
                  </h3>
                  <span className="text-xs font-mono text-[#7C3AED] dark:text-[#A78BFA]">
                    {tier.priceLabel}
                  </span>
                </div>
                <ul className="pt-2.5 space-y-2 text-xs text-[#64748B] dark:text-[#94A3B8] border-t border-[#E2E8F0] dark:border-[#262934]">
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
                    <span>Up to {tier.dailyAiLimit} AI requests / day</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
                    <span>AI Admin Access: {tier.aiAdminAccess ? 'Included' : 'Owner-restricted'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
                    <span>Up to {tier.maxCustomCommands} custom commands</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
                    <span>Up to {tier.maxWorkflows} automation workflows</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
                    <span className="font-mono text-[11px]">
                      Models: {tier.allowedModels.join(', ')}
                    </span>
                  </li>
                </ul>
              </div>
            </SurfaceCard>
          );
        })}
      </div>
    </div>
  );
}
