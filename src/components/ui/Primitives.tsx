import React from 'react';
import { AlertCircle, CheckCircle2, Lock, RefreshCw } from 'lucide-react';

export function SurfaceCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white dark:bg-[#14161D] border border-[#E2E8F0] dark:border-[#262934] rounded-xl ${className}`}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-[#E2E8F0] dark:border-[#262934]">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#E2E8F0]">
          {title}
        </h1>
        <p className="text-sm text-[#64748B] dark:text-[#94A3B8] max-w-2xl">
          {description}
        </p>
      </div>
      {actions ? <div className="flex items-center gap-3 shrink-0">{actions}</div> : null}
    </div>
  );
}

export function KpiMetric({
  label,
  value,
  subtext,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  subtext: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger' | 'accent';
}) {
  const toneClass =
    tone === 'positive'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'warning'
      ? 'text-amber-600 dark:text-amber-400'
      : tone === 'danger'
      ? 'text-rose-600 dark:text-rose-400'
      : tone === 'accent'
      ? 'text-[#7C3AED] dark:text-[#A78BFA]'
      : 'text-[#0F172A] dark:text-[#E2E8F0]';

  return (
    <SurfaceCard className="p-5 flex flex-col justify-between gap-3">
      <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">{label}</span>
      <div className={`text-2xl font-semibold font-mono tabular-nums tracking-tight ${toneClass}`}>
        {value}
      </div>
      <span className="text-xs text-[#64748B] dark:text-[#94A3B8] truncate">{subtext}</span>
    </SurfaceCard>
  );
}

export function StatusText({
  status,
  label,
}: {
  status: 'online' | 'offline' | 'connecting' | 'error' | 'not_configured';
  label?: string;
}) {
  const color =
    status === 'online'
      ? 'text-emerald-600 dark:text-emerald-400'
      : status === 'connecting'
      ? 'text-amber-600 dark:text-amber-400'
      : status === 'error'
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-[#64748B] dark:text-[#94A3B8]';

  const text =
    label ||
    (status === 'online'
      ? 'Online'
      : status === 'connecting'
      ? 'Connecting'
      : status === 'error'
      ? 'Connection Error'
      : status === 'not_configured'
      ? 'Not connected (token unset)'
      : 'Offline');

  return <span className={`text-xs font-medium font-mono ${color}`}>{text}</span>;
}

export function InlineBanner({
  variant,
  message,
  onDismiss,
}: {
  variant: 'error' | 'success' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const styles =
    variant === 'error'
      ? 'border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-300'
      : variant === 'success'
      ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
      : 'border-[#E2E8F0] dark:border-[#262934] bg-[#F1F5F9] dark:bg-[#181B23] text-[#0F172A] dark:text-[#E2E8F0]';

  return (
    <div className={`flex items-center justify-between gap-4 px-4 py-3 rounded-lg border text-sm ${styles}`}>
      <div className="flex items-center gap-2.5 min-w-0">
        {variant === 'error' ? (
          <AlertCircle className="w-4 h-4 shrink-0" />
        ) : (
          <CheckCircle2 className="w-4 h-4 shrink-0" />
        )}
        <span className="break-words">{message}</span>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs underline underline-offset-2 shrink-0 hover:opacity-80"
        >
          Dismiss
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center border border-dashed border-[#E2E8F0] dark:border-[#262934] rounded-xl space-y-3">
      <p className="text-sm font-medium text-[#0F172A] dark:text-[#E2E8F0]">{title}</p>
      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] max-w-md mx-auto">{description}</p>
      {action ? <div className="pt-2">{action}</div> : null}
    </div>
  );
}

export function GuildSelectionGate({
  authenticated,
  hasSelectedGuild,
  onLogin,
  onSelectServerPage,
  loggingIn,
  title,
}: {
  authenticated: boolean;
  hasSelectedGuild: boolean;
  onLogin: () => void;
  onSelectServerPage: () => void;
  loggingIn: boolean;
  title: string;
}) {
  if (!authenticated) {
    return (
      <SurfaceCard className="p-8 text-center space-y-4">
        <div className="w-10 h-10 rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] flex items-center justify-center mx-auto">
          <Lock className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8]" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
            Sign in with Discord to manage {title}
          </h3>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] max-w-md mx-auto">
            SAJILO verifies your real Discord account and checks Manage Server permissions before loading or modifying server configurations.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogin}
          disabled={loggingIn}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          {loggingIn ? 'Connecting to Discord...' : 'Login with Discord'}
        </button>
      </SurfaceCard>
    );
  }

  if (!hasSelectedGuild) {
    return (
      <SurfaceCard className="p-8 text-center space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
            Select a Discord server
          </h3>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] max-w-md mx-auto">
            Choose a server where you hold Administrator or Manage Server permission to configure {title}.
          </p>
        </div>
        <button
          type="button"
          onClick={onSelectServerPage}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-[#0F172A] dark:bg-[#E2E8F0] text-white dark:text-[#0D0E12] hover:opacity-90 transition-opacity whitespace-nowrap"
        >
          Go to My Servers
        </button>
      </SurfaceCard>
    );
  }

  return null;
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-[#E4E4E7] dark:border-[#292929] last:border-b-0">
      <div className="space-y-0.5">
        <div className="text-sm font-medium text-[#09090B] dark:text-white">{label}</div>
        {description ? (
          <div className="text-xs text-[#71717A] dark:text-[#A1A1AA]">{description}</div>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${
          checked
            ? 'bg-[#8B5CF6] border-[#8B5CF6]'
            : 'bg-[#E4E4E7] dark:bg-[#292929] border-[#D4D4D8] dark:border-[#3F3F46]'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-150 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export function LoadingSpinner({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2.5 text-sm text-[#71717A] dark:text-[#A1A1AA] py-8 justify-center">
      <RefreshCw className="w-4 h-4 animate-spin" />
      <span>{label}</span>
    </div>
  );
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return 'Not available';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not available';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
