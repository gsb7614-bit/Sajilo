import React, { useEffect, useState } from 'react';
import {
  Pause,
  Play,
  Plus,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { DiscordUser, GuildBundle } from '../types/dashboard';
import {
  EmptyState,
  GuildSelectionGate,
  InlineBanner,
  KpiMetric,
  PageHeader,
  SurfaceCard,
  formatDateTime,
} from '../components/ui/Primitives';

export function MusicPage({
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
  const [query, setQuery] = useState('');
  const [volumeInput, setVolumeInput] = useState(80);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const queue = bundle?.musicQueue;

  useEffect(() => {
    if (queue) {
      setVolumeInput(queue.volume ?? 80);
    }
  }, [queue]);

  const dispatchAction = async (
    action: string,
    extra?: Record<string, unknown>,
    successMsg?: string
  ) => {
    if (!selectedGuildId) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/music/action`, {
        method: 'POST',
        body: JSON.stringify({ action, ...(extra || {}) }),
      });
      if (successMsg) setSuccess(successMsg);
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Music queue action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEnqueue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    await dispatchAction('enqueue', { query: query.trim() }, 'Track added to server queue.');
    setQuery('');
  };

  const currentTrack =
    queue && queue.tracks.length > 0
      ? queue.tracks[Math.min(queue.currentIndex, queue.tracks.length - 1)]
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Music"
        description="Manage the server voice queue, loop mode, volume level, and live track order persisted with Discord /music commands."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      {!user || !selectedGuildId || !bundle || !queue ? (
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Music"
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiMetric
              label="Playback State"
              value={queue.tracks.length === 0 ? 'Idle' : queue.paused ? 'Paused' : 'Active'}
              subtext={currentTrack ? currentTrack.title : 'Queue empty'}
              tone={queue.tracks.length > 0 && !queue.paused ? 'positive' : 'neutral'}
            />
            <KpiMetric
              label="Queued Tracks"
              value={queue.tracks.length}
              subtext={queue.tracks.length > 0 ? `Index #${queue.currentIndex + 1}` : 'Add tracks below'}
            />
            <KpiMetric
              label="Loop Mode"
              value={queue.loopMode === 'off' ? 'Off' : queue.loopMode === 'track' ? 'Single Track' : 'Full Queue'}
              subtext="/loop mode synced"
              tone={queue.loopMode !== 'off' ? 'accent' : 'neutral'}
            />
            <KpiMetric
              label="Output Volume"
              value={`${queue.volume}%`}
              subtext="Range 0% – 150%"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SurfaceCard className="p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                  Add Track to Queue
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Enter a track title or direct audio/media URL to queue alongside /play.
                </p>
              </div>
              <form onSubmit={handleEnqueue} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={180}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Artist - Track name or media URL"
                  className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Enqueue</span>
                </button>
              </form>

              <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#262934] space-y-3">
                <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Transport Controls
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || queue.tracks.length === 0}
                    onClick={() => void dispatchAction('previous')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] disabled:opacity-45"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                    <span>Previous</span>
                  </button>
                  {queue.paused ? (
                    <button
                      type="button"
                      disabled={busy || queue.tracks.length === 0}
                      onClick={() => void dispatchAction('resume')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-45"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy || queue.tracks.length === 0}
                      onClick={() => void dispatchAction('pause')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] disabled:opacity-45"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy || queue.tracks.length === 0}
                    onClick={() => void dispatchAction('skip')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] disabled:opacity-45"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    <span>Skip</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || queue.tracks.length === 0}
                    onClick={() => void dispatchAction('stop')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] disabled:opacity-45"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Stop</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || queue.tracks.length < 2}
                    onClick={() => void dispatchAction('shuffle', undefined, 'Queue order shuffled.')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] disabled:opacity-45"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>Shuffle</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || queue.tracks.length === 0}
                    onClick={() => void dispatchAction('clear', undefined, 'Queue cleared.')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-45"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Queue</span>
                  </button>
                </div>
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Loop Mode & Audio Volume
              </h2>
              <div className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  <Repeat className="w-3.5 h-3.5" />
                  <span>Repeat Behavior</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['off', 'track', 'queue'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void dispatchAction('loop', { loopMode: mode }, `Loop mode set to ${mode}.`)
                      }
                      className={`px-3 py-2 text-xs font-medium rounded-lg border capitalize transition-colors ${
                        queue.loopMode === mode
                          ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
                          : 'border-[#E2E8F0] dark:border-[#262934] bg-[#F1F5F9] dark:bg-[#181B23] text-[#0F172A] dark:text-[#E2E8F0]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#262934] space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-[#64748B] dark:text-[#94A3B8]">
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Playback Volume</span>
                  </span>
                  <span className="font-mono tabular-nums text-[#0F172A] dark:text-[#E2E8F0]">
                    {volumeInput}%
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={150}
                    step={5}
                    value={volumeInput}
                    onChange={(e) => setVolumeInput(Number(e.target.value))}
                    className="flex-1 accent-[#7C3AED]"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void dispatchAction(
                        'volume',
                        { volume: volumeInput },
                        `Volume updated to ${volumeInput}%.`
                      )
                    }
                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#0F172A] dark:bg-[#E2E8F0] text-white dark:text-[#0D0E12] disabled:opacity-50"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </SurfaceCard>
          </div>

          <SurfaceCard className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Server Track Queue ({queue.tracks.length})
              </h2>
              {queue.channelId ? (
                <span className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                  Voice Channel {queue.channelId}
                </span>
              ) : null}
            </div>

            {queue.tracks.length === 0 ? (
              <EmptyState
                title="Music queue is empty"
                description="Add a song above or use /play in a voice channel on Discord."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8]">
                      <th className="py-2.5 pr-4 font-medium">#</th>
                      <th className="py-2.5 pr-4 font-medium">Track</th>
                      <th className="py-2.5 pr-4 font-medium">Requested By</th>
                      <th className="py-2.5 pr-4 font-medium">Added</th>
                      <th className="py-2.5 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
                    {queue.tracks.map((track, index) => {
                      const isCurrent = index === queue.currentIndex;
                      return (
                        <tr
                          key={`${track.addedAt}-${index}`}
                          className={isCurrent ? 'bg-[#7C3AED]/8' : undefined}
                        >
                          <td className="py-2.5 pr-4 font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                            {index + 1}
                          </td>
                          <td className="py-2.5 pr-4">
                            <div className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                              {track.title}
                              {isCurrent ? (
                                <span className="ml-2 font-mono text-[11px] text-[#7C3AED] dark:text-[#A78BFA]">
                                  ({queue.paused ? 'Current · Paused' : 'Now Playing'})
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-2.5 pr-4 text-[#64748B] dark:text-[#94A3B8]">
                            {track.requestedBy}
                          </td>
                          <td className="py-2.5 pr-4 font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                            {formatDateTime(track.addedAt)}
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void dispatchAction('remove', { index })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E2E8F0] dark:border-[#262934] text-[#64748B] hover:text-rose-500 transition-colors"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>
        </div>
      )}
    </div>
  );
}
