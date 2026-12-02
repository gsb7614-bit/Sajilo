import React, { useState } from 'react';

export function ActivityBarChart({
  data,
  emptyLabel = 'No recorded activity yet',
}: {
  data: Array<{ label: string; value: number }>;
  emptyLabel?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const hasValues = data.some((d) => d.value > 0);

  if (!data.length || !hasValues) {
    return (
      <div className="h-52 flex flex-col items-center justify-center border border-dashed border-[#E4E4E7] dark:border-[#292929] rounded-lg text-center px-4">
        <p className="text-sm font-medium text-[#09090B] dark:text-white">{emptyLabel}</p>
        <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-1">
          Real command executions, moderation actions, and configuration events will appear here automatically.
        </p>
      </div>
    );
  }

  const max = Math.max(...data.map((d) => d.value), 1);

  return (
    <div className="space-y-3">
      <div className="h-48 flex items-end gap-2 pt-6 pb-2 border-b border-[#E4E4E7] dark:border-[#292929]">
        {data.map((item, idx) => {
          const heightPct = Math.max(4, Math.round((item.value / max) * 100));
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={item.label}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex-1 h-full flex flex-col justify-end items-center relative group cursor-default"
            >
              {isHovered ? (
                <div className="absolute -top-6 px-2 py-0.5 rounded bg-[#09090B] dark:bg-white text-white dark:text-[#09090B] text-[11px] font-mono tabular-nums whitespace-nowrap z-10">
                  {item.value}
                </div>
              ) : null}
              <div
                style={{ height: `${heightPct}%` }}
                className={`w-full max-w-[36px] rounded-t transition-colors duration-150 ${
                  isHovered
                    ? 'bg-[#8B5CF6]'
                    : 'bg-[#D4D4D8] dark:bg-[#3F3F46] group-hover:bg-[#8B5CF6]'
                }`}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2">
        {data.map((item) => (
          <span
            key={item.label}
            className="flex-1 text-center text-[11px] font-mono text-[#71717A] dark:text-[#A1A1AA] truncate"
          >
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function HorizontalDistributionChart({
  items,
  emptyLabel = 'No distribution data available',
}: {
  items: Array<{ label: string; count: number }>;
  emptyLabel?: string;
}) {
  if (!items.length) {
    return (
      <div className="py-10 text-center border border-dashed border-[#E4E4E7] dark:border-[#292929] rounded-lg">
        <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">{emptyLabel}</p>
      </div>
    );
  }

  const total = items.reduce((acc, i) => acc + i.count, 0) || 1;

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.round((item.count / total) * 100);
        return (
          <div key={item.label} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#09090B] dark:text-white capitalize">
                {item.label}
              </span>
              <span className="font-mono tabular-nums text-[#71717A] dark:text-[#A1A1AA]">
                {item.count} · {pct}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#F4F4F5] dark:bg-[#111111] overflow-hidden">
              <div
                style={{ width: `${pct}%` }}
                className="h-full bg-[#8B5CF6] rounded-full transition-all duration-300"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
