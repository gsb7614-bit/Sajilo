import React, { useMemo, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import type { GuildBundle, RegisteredCommand, SectionId } from '../types/dashboard';
import { InlineBanner, PageHeader, SurfaceCard, ToggleSwitch } from '../components/ui/Primitives';

const OPTION_TYPE_LABELS: Record<number, string> = {
  1: 'subcommand',
  3: 'string',
  4: 'integer',
  5: 'boolean',
  6: 'user',
  7: 'channel',
  8: 'role',
};

export function CommandsPage({
  commands,
  bundle,
  selectedGuildId,
  onSaveDisabledCommands,
  onNavigate,
}: {
  commands: RegisteredCommand[];
  bundle: GuildBundle | null;
  selectedGuildId: string;
  onSaveDisabledCommands: (disabledCommands: string[]) => Promise<void>;
  onNavigate: (section: SectionId) => void;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [selectedCmdName, setSelectedCmdName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(commands.map((c) => c.category)))],
    [commands]
  );

  const disabledSet = new Set(bundle?.settings.disabledCommands ?? []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return commands.filter((c) => {
      const catMatch = category === 'All' || c.category === category;
      const textMatch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [commands, category, search]);

  const activeCmd = useMemo(
    () => commands.find((c) => c.name === selectedCmdName) || filtered[0] || null,
    [commands, filtered, selectedCmdName]
  );

  const handleToggle = async (cmdName: string, enable: boolean) => {
    if (!selectedGuildId || !bundle) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const next = new Set(bundle.settings.disabledCommands);
      if (enable) {
        next.delete(cmdName);
      } else {
        next.add(cmdName);
      }
      await onSaveDisabledCommands(Array.from(next));
      setFeedback(`/${cmdName} ${enable ? 'enabled' : 'disabled'} for ${bundle.settings.guildName || selectedGuildId}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update command state.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Commands"
        description={`${commands.length} registered SAJILO slash commands across 13 categories. Inspect slash parameters, Discord registration sync, and server enablement.`}
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {feedback ? <InlineBanner variant="success" message={feedback} onDismiss={() => setFeedback(null)} /> : null}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F1F5F9] dark:bg-[#14161D] border border-[#E2E8F0] dark:border-[#262934] overflow-x-auto">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                category === cat
                  ? 'bg-white dark:bg-[#181B23] text-[#0F172A] dark:text-[#E2E8F0] shadow-sm'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E2E8F0]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter commands..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-white dark:bg-[#14161D] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <SurfaceCard className="xl:col-span-2 divide-y divide-[#E2E8F0] dark:divide-[#262934]">
          {filtered.map((cmd) => {
            const isEnabled = !disabledSet.has(cmd.name);
            const isSelected = activeCmd?.name === cmd.name;
            return (
              <div
                key={cmd.name}
                onClick={() => setSelectedCmdName(cmd.name)}
                className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer transition-colors ${
                  isSelected ? 'bg-[#F8FAFC] dark:bg-[#181B23]' : 'hover:bg-[#F8FAFC]/60 dark:hover:bg-[#181B23]/60'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                      /{cmd.name}
                    </span>
                    <span className="text-[#CBD5E1] dark:text-[#383D4E]" aria-hidden="true">·</span>
                    <span className="text-xs text-[#7C3AED] dark:text-[#A78BFA] font-medium">{cmd.category}</span>
                    <span className="text-[#CBD5E1] dark:text-[#383D4E]" aria-hidden="true">·</span>
                    <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      {cmd.permissions}
                    </span>
                    <span className="text-[#CBD5E1] dark:text-[#383D4E]" aria-hidden="true">·</span>
                    <span className="text-xs font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                      {cmd.cooldownSeconds}s
                    </span>
                    {cmd.premiumOnly ? (
                      <>
                        <span className="text-[#CBD5E1] dark:text-[#383D4E]" aria-hidden="true">·</span>
                        <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                          Premium
                        </span>
                      </>
                    ) : null}
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{cmd.description}</p>
                </div>

                {selectedGuildId && bundle ? (
                  <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                    <ToggleSwitch
                      checked={isEnabled}
                      onChange={(next) => void handleToggle(cmd.name, next)}
                      disabled={saving}
                      label={isEnabled ? 'Enabled' : 'Disabled'}
                    />
                  </div>
                ) : (
                  <span className="text-xs text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap shrink-0">
                    Inspect
                  </span>
                )}
              </div>
            );
          })}
        </SurfaceCard>

        {/* Command Details Inspector */}
        <SurfaceCard className="p-5 space-y-4 sticky top-20">
          {activeCmd ? (
            <>
              <div className="space-y-1 pb-3 border-b border-[#E2E8F0] dark:border-[#262934]">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-mono text-base font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                    /{activeCmd.name}
                  </h3>
                  <span className="text-xs font-mono text-[#7C3AED] dark:text-[#A78BFA]">
                    {activeCmd.category}
                  </span>
                </div>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {activeCmd.description}
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-[#64748B] dark:text-[#94A3B8]">Usage</span>
                  <span className="font-mono text-[#0F172A] dark:text-[#E2E8F0] text-right">
                    {activeCmd.usage}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#64748B] dark:text-[#94A3B8]">Required Permissions</span>
                  <span className="text-[#0F172A] dark:text-[#E2E8F0]">{activeCmd.permissions}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#64748B] dark:text-[#94A3B8]">Handler Verification</span>
                  <span className={`font-mono ${activeCmd.hasHandler !== false ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {activeCmd.hasHandler !== false ? 'Verified' : 'Missing'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#64748B] dark:text-[#94A3B8]">Discord Global Sync</span>
                  <span className="font-mono text-[#0F172A] dark:text-[#E2E8F0]">
                    {activeCmd.registeredWithDiscord === null || activeCmd.registeredWithDiscord === undefined
                      ? 'Pending Bot Check'
                      : activeCmd.registeredWithDiscord
                      ? 'Registered'
                      : 'Not Synced'}
                  </span>
                </div>
              </div>

              {activeCmd.slashOptions && activeCmd.slashOptions.length > 0 ? (
                <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#262934] space-y-2">
                  <div className="text-xs font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                    Slash Parameters ({activeCmd.slashOptions.length})
                  </div>
                  <div className="space-y-2">
                    {activeCmd.slashOptions.map((opt) => (
                      <div
                        key={opt.name}
                        className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-xs space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 font-mono">
                          <span className="text-[#0F172A] dark:text-[#E2E8F0] font-medium">
                            {opt.name}
                            {opt.required ? '*' : ''}
                          </span>
                          <span className="text-[11px] text-[#7C3AED] dark:text-[#A78BFA]">
                            {OPTION_TYPE_LABELS[opt.type] || `type:${opt.type}`}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                          {opt.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {activeCmd.configurableSection && activeCmd.configurableSection !== 'commands' ? (
                <button
                  type="button"
                  onClick={() => onNavigate(activeCmd.configurableSection as SectionId)}
                  className="w-full inline-flex items-center justify-between px-3.5 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] transition-colors"
                >
                  <span>Open {activeCmd.category} Controls</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : null}
            </>
          ) : (
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Select a command to inspect its slash options and sync status.
            </p>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
