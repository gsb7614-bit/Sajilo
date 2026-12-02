import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ActivityBarChart, HorizontalDistributionChart } from '../components/Charts';
import {
  InlineBanner,
  KpiMetric,
  LoadingSpinner,
  PageHeader,
  SurfaceCard,
} from '../components/ui/Primitives';

interface AnalyticsData {
  guildId: string | null;
  totalEvents: number;
  totalModCases: number;
  totalTickets: number;
  totalGiveaways: number;
  byCategory: Array<{ category: string; count: number }>;
  byDay: Array<{ day: string; count: number }>;
  modBreakdown: Array<{ action: string; count: number }>;
}

export function AnalyticsPage({
  selectedGuildId,
  selectedGuildName,
}: {
  selectedGuildId: string;
  selectedGuildName: string | null;
}) {
  const [scope, setScope] = useState<'global' | 'guild'>(selectedGuildId ? 'guild' : 'global');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = scope === 'guild' && selectedGuildId ? `?guildId=${encodeURIComponent(selectedGuildId)}` : '';
      const res = await apiFetch<AnalyticsData>(`/api/analytics${qs}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchAnalytics();
  }, [scope, selectedGuildId]);

  const dailySeries = Array.from({ length: 14 }).map((_, idx) => {
    const d = new Date();
    d.setDate(d.getDate() - (13 - idx));
    const iso = d.toISOString().slice(0, 10);
    const hit = data?.byDay.find((r) => r.day === iso);
    return { label: iso.slice(5), value: hit ? hit.count : 0 };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Aggregated statistics computed strictly from persisted database events, moderation cases, tickets, and giveaways."
        actions={
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F4F4F5] dark:bg-[#111111] border border-[#E4E4E7] dark:border-[#292929]">
              <button
                type="button"
                onClick={() => setScope('global')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  scope === 'global'
                    ? 'bg-white dark:bg-[#171717] text-[#09090B] dark:text-white shadow-sm'
                    : 'text-[#71717A] dark:text-[#A1A1AA]'
                }`}
              >
                All Recorded
              </button>
              <button
                type="button"
                disabled={!selectedGuildId}
                onClick={() => setScope('guild')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap disabled:opacity-40 ${
                  scope === 'guild'
                    ? 'bg-white dark:bg-[#171717] text-[#09090B] dark:text-white shadow-sm'
                    : 'text-[#71717A] dark:text-[#A1A1AA]'
                }`}
              >
                {selectedGuildName ? selectedGuildName : 'Active Server'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => void fetchAnalytics()}
              className="p-2 rounded-lg border border-[#E4E4E7] dark:border-[#292929] text-[#71717A] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-white"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        }
      />

      {error ? <InlineBanner variant="error" message={error} /> : null}

      {loading && !data ? (
        <LoadingSpinner label="Computing database analytics..." />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiMetric label="Total Activity Events" value={data.totalEvents} subtext="Logged system & bot actions" />
            <KpiMetric label="Moderation Cases" value={data.totalModCases} subtext="Warn, timeout, kick & ban logs" />
            <KpiMetric label="Support Tickets" value={data.totalTickets} subtext="Created via dashboard or bot" />
            <KpiMetric label="Giveaways" value={data.totalGiveaways} subtext="Tracked community giveaways" />
          </div>

          <SurfaceCard className="p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
                14-Day Event Volume
              </h2>
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Daily distribution of actual logged actions.
              </p>
            </div>
            <ActivityBarChart data={dailySeries} />
          </SurfaceCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SurfaceCard className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
                Events by Module Category
              </h2>
              <HorizontalDistributionChart
                items={data.byCategory.map((c) => ({ label: c.category, count: c.count }))}
                emptyLabel="No categorized events recorded yet."
              />
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
                Moderation Actions Breakdown
              </h2>
              <HorizontalDistributionChart
                items={data.modBreakdown.map((m) => ({ label: m.action, count: m.count }))}
                emptyLabel="No moderation cases logged yet."
              />
            </SurfaceCard>
          </div>
        </>
      ) : null}
    </div>
  );
}
