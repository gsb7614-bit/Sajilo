import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  Terminal,
  Trash2,
} from 'lucide-react';
import { apiFetch, setOwnerToken } from '../lib/api';
import type {
  BotSnapshot,
  FeaturePlanConfig,
  OverviewAggregate,
  RegisteredCommand,
} from '../types/dashboard';
import {
  EmptyState,
  InlineBanner,
  KpiMetric,
  LoadingSpinner,
  PageHeader,
  StatusText,
  SurfaceCard,
  ToggleSwitch,
  formatDateTime,
  formatDuration,
} from '../components/ui/Primitives';

interface OwnerStatus {
  configured: boolean;
  source: 'env' | 'claimed' | 'unconfigured';
  canClaim: boolean;
  expectedUsername: string | null;
  hashFormatValid?: boolean;
  authIssue?: string | null;
  authenticated: boolean;
  ownerUsername: string | null;
}

interface OwnerGuildRow {
  guildId: string;
  guildName: string;
  iconUrl: string | null;
  memberCount: number | null;
  botPresent: boolean | null;
  prefix: string;
  locale: string;
  planTier: 'free' | 'pro' | 'enterprise';
  isPremium: boolean;
  subscription: any;
  aiConfig: {
    guildId: string;
    enabled: boolean;
    channelId: string;
    systemPrompt: string;
    tone: string;
    modAssist: boolean;
    adminEnabled: boolean;
    allowedModel: string;
    dailyLimit: number;
    requestsToday: number;
    lastResetDate: string;
    totalRequests: number;
    lastUsedAt: string | null;
    updatedAt: string;
  };
  featureSummary: Record<string, boolean>;
  lastActivityAt: string | null;
  lastAction: string | null;
}

interface AuditLogRow {
  id: number;
  guild_id: string;
  actor_id: string;
  actor_name: string;
  category: string;
  action: string;
  details: string;
  created_at: string;
}

interface OwnerOverview {
  bot: BotSnapshot;
  dbStats: {
    fileSizeBytes: number;
    usersCount: number;
    configuredGuildsCount: number;
    premiumActiveCount: number;
    moderationCasesCount: number;
    ticketsOpenCount: number;
    giveawaysActiveCount: number;
    activityLogsCount: number;
    unresolvedErrorsCount: number;
  };
  overviewAggregate: OverviewAggregate;
  totalBotMembers: number;
  globalSettings: Record<string, string>;
  oauthConfig: {
    redirectUrl: string;
    customRedirectUrl: string;
    defaultRedirectUrl: string;
    isCustom: boolean;
    oauthConfigured: boolean;
  };
  oauthDiagnostics?: {
    clientIdConfigured: boolean;
    clientIdFormatValid: boolean;
    clientIdPreview: string | null;
    clientSecretConfigured: boolean;
    oauthConfigured: boolean;
    clientIdMatchesBot: boolean | null;
    activeRedirectUri: string;
    defaultRedirectUri: string;
    isCustomRedirectUri: boolean;
    issues: string[];
  };
  envPresence?: {
    discordBotToken: boolean;
    discordClientId: boolean;
    discordClientSecret: boolean;
    geminiApiKey: boolean;
    ownerPasswordConfigured: boolean;
    appUrlConfigured: boolean;
  };
  systemHealth: {
    nodeVersion: string;
    platform: string;
    uptimeSeconds: number;
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
  };
  users: Array<{
    discord_id: string;
    username: string;
    global_name: string | null;
    avatarUrl: string | null;
    is_banned: boolean;
    last_login_at: string;
    created_at: string;
  }>;
  premiumSubscriptions: Array<{
    id: number;
    target_type: string;
    target_id: string;
    target_name: string;
    plan: string;
    status: string;
    expires_at: string | null;
    assigned_by: string;
    notes: string;
    created_at: string;
  }>;
  premiumHistory?: Array<{
    id: number;
    subscription_id: number | null;
    target_type: string;
    target_id: string;
    target_name: string;
    plan: string;
    action: string;
    actor: string;
    notes: string;
    created_at: string;
  }>;
  featurePlans?: Record<'free' | 'pro' | 'enterprise', FeaturePlanConfig>;
  aiAdminGuilds?: OwnerGuildRow[];
  aiUsageGlobal?: {
    totalCalls: number;
    todayCalls: number;
    byModel: Array<{ model: string; count: number }>;
    recent: Array<{
      id: number;
      guild_id: string;
      user_id: string;
      username: string;
      source: string;
      model: string;
      prompt_chars: number;
      response_chars: number;
      created_at: string;
    }>;
  };
  allowedGeminiModels?: string[];
  commandAudit?: {
    localCount: number;
    totalHandled: number;
    duplicates: string[];
    withoutHandler: string[];
    discordGlobalCommandsCount: number | null;
    missingDiscordCommands?: string[];
    categoryCounts: Record<string, number>;
    commands: RegisteredCommand[];
  };
  recentAuditLogs?: AuditLogRow[];
  announcements: Array<{
    id: number;
    title: string;
    body: string;
    severity: string;
    published_by: string;
    active: number;
    created_at: string;
  }>;
  appErrors: Array<{
    id: number;
    source: string;
    message: string;
    stack: string;
    resolved: number;
    created_at: string;
  }>;
  supportRequests: Array<{
    id: number;
    user_id: string;
    username: string;
    guild_id: string;
    subject: string;
    category: string;
    message: string;
    status: string;
    created_at: string;
  }>;
  configuredGuilds: Array<{
    guild_id: string;
    guild_name: string;
    prefix: string;
    locale: string;
    updated_at: string;
  }>;
}

type OwnerTab = 'overview' | 'premium' | 'ai-admin' | 'plans' | 'servers' | 'commands' | 'system';

const FEATURE_KEYS: Array<{ key: string; label: string }> = [
  { key: 'automod', label: 'Automod' },
  { key: 'welcome', label: 'Welcome' },
  { key: 'goodbye', label: 'Goodbye' },
  { key: 'economy', label: 'Economy' },
  { key: 'leveling', label: 'Leveling' },
  { key: 'tickets', label: 'Tickets' },
  { key: 'starboard', label: 'Starboard' },
  { key: 'tempVoice', label: 'Temp VC' },
  { key: 'aiChat', label: 'AI Chat' },
  { key: 'aiAdmin', label: 'AI Admin' },
];

export function OwnerPanelPage({ onTelemetryChanged }: { onTelemetryChanged: () => void }) {
  const [authStatus, setAuthStatus] = useState<OwnerStatus | null>(null);
  const [overview, setOverview] = useState<OwnerOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<OwnerTab>('overview');

  const [username, setUsername] = useState('owner');
  const [password, setPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Bot Command Sync
  const [syncGuildId, setSyncGuildId] = useState('');
  const [syncingCommands, setSyncingCommands] = useState(false);

  // Premium state
  const [guildSearchQuery, setGuildSearchQuery] = useState('');
  const [searchedGuilds, setSearchedGuilds] = useState<OwnerGuildRow[]>([]);
  const [premType, setPremType] = useState<'guild' | 'user'>('guild');
  const [premId, setPremId] = useState('');
  const [premName, setPremName] = useState('');
  const [premPlan, setPremPlan] = useState<'pro' | 'enterprise'>('pro');
  const [premDurationPreset, setPremDurationPreset] = useState<'30' | '90' | '365' | 'lifetime' | 'custom'>('30');
  const [premExpires, setPremExpires] = useState('');
  const [premNotes, setPremNotes] = useState('');

  // AI Admin state
  const [aiSearch, setAiSearch] = useState('');
  const [selectedAiGuildId, setSelectedAiGuildId] = useState('');
  const [aiAdminDraft, setAiAdminDraft] = useState({
    adminEnabled: true,
    enabled: true,
    allowedModel: 'gemini-4-hydrogen',
    dailyLimit: 50,
    modAssist: false,
    tone: 'professional',
    channelId: '',
    systemPrompt: '',
  });
  const [savingAiAdmin, setSavingAiAdmin] = useState(false);

  // Feature Plans state
  const [plansDraft, setPlansDraft] = useState<Record<'free' | 'pro' | 'enterprise', FeaturePlanConfig> | null>(null);
  const [savingPlans, setSavingPlans] = useState(false);

  // Servers & Users state
  const [serverSearch, setServerSearch] = useState('');
  const [serverList, setServerList] = useState<OwnerGuildRow[] | null>(null);
  const [expandedServerId, setExpandedServerId] = useState<string | null>(null);

  // Command audit state
  const [cmdSearch, setCmdSearch] = useState('');
  const [cmdCatFilter, setCmdCatFilter] = useState('All');

  // System, Auth & Logs state
  const [botPrefix, setBotPrefix] = useState('!');
  const [botStatusText, setBotStatusText] = useState('SAJILO Control Plane');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [aiGloballyEnabled, setAiGloballyEnabled] = useState(true);
  const [oauthRedirectInput, setOauthRedirectInput] = useState('');
  const [oauthSaving, setOauthSaving] = useState(false);
  const [oauthResetting, setOauthResetting] = useState(false);
  const [copiedRedirect, setCopiedRedirect] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'warning' | 'critical'>('info');
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[] | null>(null);
  const [auditCat, setAuditCat] = useState('all');
  const [auditQuery, setAuditQuery] = useState('');

  const syncAiDraftFromGuild = (guild: OwnerGuildRow | undefined) => {
    if (!guild) return;
    setSelectedAiGuildId(guild.guildId);
    setAiAdminDraft({
      adminEnabled: guild.aiConfig.adminEnabled,
      enabled: guild.aiConfig.enabled,
      allowedModel: guild.aiConfig.allowedModel,
      dailyLimit: guild.aiConfig.dailyLimit,
      modAssist: guild.aiConfig.modAssist,
      tone: guild.aiConfig.tone || 'professional',
      channelId: guild.aiConfig.channelId || '',
      systemPrompt: guild.aiConfig.systemPrompt || '',
    });
  };

  const loadOwnerOverview = async () => {
    const data = await apiFetch<OwnerOverview>('/api/owner/overview', { useOwnerToken: true });
    setOverview(data);
    setBotPrefix(data.globalSettings.bot_prefix || '!');
    setBotStatusText(data.globalSettings.bot_status_text || 'SAJILO Control Plane');
    setMaintenanceMode(data.globalSettings.maintenance_mode === 'true');
    setAiGloballyEnabled(data.globalSettings.ai_globally_enabled !== 'false');
    setOauthRedirectInput(data.oauthConfig?.redirectUrl || '');
    if (data.featurePlans) {
      setPlansDraft(data.featurePlans);
    }
    if (data.aiAdminGuilds) {
      setSearchedGuilds(data.aiAdminGuilds.slice(0, 20));
      setServerList(data.aiAdminGuilds);
      const current = data.aiAdminGuilds.find((g) => g.guildId === selectedAiGuildId) || data.aiAdminGuilds[0];
      if (current) syncAiDraftFromGuild(current);
    }
    if (data.recentAuditLogs) {
      setAuditLogs(data.recentAuditLogs);
    }
  };

  const checkStatus = async () => {
    setLoading(true);
    try {
      const status = await apiFetch<OwnerStatus>('/api/owner/status', { useOwnerToken: true });
      setAuthStatus(status);
      if (status.expectedUsername) {
        setUsername(status.expectedUsername);
      }
      if (status.authenticated) {
        await loadOwnerOverview();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect owner session.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void checkStatus();
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const endpoint = authStatus?.canClaim ? '/api/owner/claim' : '/api/owner/login';
      const res = await apiFetch<{ ok: boolean; username: string; sessionToken: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setOwnerToken(res.sessionToken);
      setPassword('');
      await checkStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleOwnerLogout = async () => {
    await apiFetch('/api/owner/logout', { method: 'POST', useOwnerToken: true }).catch(() => {});
    setOwnerToken(null);
    setOverview(null);
    await checkStatus();
  };

  const handleReconnectBot = async () => {
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/owner/bot/reconnect', {
        method: 'POST',
        useOwnerToken: true,
      });
      if (res.ok) setSuccess(res.message);
      else setError(res.message);
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reconnect failed.');
    }
  };

  const handleSyncCommands = async (scope: 'global' | 'guild' = 'global') => {
    setError(null);
    setSuccess(null);
    setSyncingCommands(true);
    try {
      const res = await apiFetch<{ ok: boolean; count: number; localCount: number; message: string }>(
        '/api/owner/bot/sync-commands',
        {
          method: 'POST',
          useOwnerToken: true,
          body: JSON.stringify({ scope, guildId: scope === 'guild' ? syncGuildId.trim() : undefined }),
        }
      );
      setSuccess(res.message);
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Command sync failed.');
    } finally {
      setSyncingCommands(false);
    }
  };

  const handleSearchPremiumGuilds = async (q: string) => {
    setGuildSearchQuery(q);
    try {
      const res = await apiFetch<{ guilds: OwnerGuildRow[] }>(
        `/api/owner/premium/search-guilds?q=${encodeURIComponent(q)}`,
        { useOwnerToken: true }
      );
      setSearchedGuilds(res.guilds || []);
    } catch {
      // ignore incremental search failures
    }
  };

  const handleAssignPremium = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const payload: Record<string, unknown> = {
        targetType: premType,
        targetId: premId.trim(),
        targetName: premName.trim(),
        plan: premPlan,
        status: 'active',
        notes: premNotes.trim(),
      };
      if (premDurationPreset === 'lifetime') {
        payload.lifetime = true;
      } else if (premDurationPreset === 'custom') {
        payload.expiresAt = premExpires || null;
      } else {
        payload.durationDays = Number(premDurationPreset);
      }

      await apiFetch('/api/owner/premium', {
        method: 'POST',
        useOwnerToken: true,
        body: JSON.stringify(payload),
      });
      setPremId('');
      setPremName('');
      setPremExpires('');
      setPremNotes('');
      setSuccess('Premium subscription assigned.');
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create subscription.');
    }
  };

  const handlePatchPremium = async (
    id: number,
    patch: { status?: 'active' | 'canceled' | 'expired'; extendDays?: number; lifetime?: boolean },
    msg: string
  ) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/owner/premium/${id}`, {
        method: 'PATCH',
        useOwnerToken: true,
        body: JSON.stringify(patch),
      });
      setSuccess(msg);
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update subscription.');
    }
  };

  const handleDeletePremium = async (id: number) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/owner/premium/${id}`, {
        method: 'DELETE',
        useOwnerToken: true,
      });
      setSuccess(`Deleted subscription #${id}.`);
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete subscription.');
    }
  };

  const handleSaveOwnerAiAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAiGuildId) return;
    setSavingAiAdmin(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/owner/ai-admin/${selectedAiGuildId}`, {
        method: 'PUT',
        useOwnerToken: true,
        body: JSON.stringify(aiAdminDraft),
      });
      setSuccess(`Updated AI Admin configuration for guild ${selectedAiGuildId}.`);
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update AI Admin settings.');
    } finally {
      setSavingAiAdmin(false);
    }
  };

  const handleSavePlans = async () => {
    if (!plansDraft) return;
    setSavingPlans(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/owner/plans', {
        method: 'PUT',
        useOwnerToken: true,
        body: JSON.stringify({ plans: plansDraft }),
      });
      setSuccess('Feature plan entitlements saved.');
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save feature plans.');
    } finally {
      setSavingPlans(false);
    }
  };

  const handleSearchServers = async (q: string) => {
    setServerSearch(q);
    try {
      const res = await apiFetch<{ servers: OwnerGuildRow[] }>(
        `/api/owner/servers?q=${encodeURIComponent(q)}`,
        { useOwnerToken: true }
      );
      setServerList(res.servers || []);
    } catch {
      // ignore incremental search error
    }
  };

  const handleToggleServerFeature = async (guildId: string, featureKey: string, nextValue: boolean) => {
    setError(null);
    try {
      await apiFetch(`/api/owner/servers/${guildId}/features`, {
        method: 'PATCH',
        useOwnerToken: true,
        body: JSON.stringify({ [featureKey]: nextValue }),
      });
      setSuccess(`Updated ${featureKey} for server ${guildId}.`);
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle server feature.');
    }
  };

  const handleToggleUserBan = async (discordId: string, isBanned: boolean) => {
    setError(null);
    try {
      await apiFetch(`/api/owner/users/${discordId}`, {
        method: 'PATCH',
        useOwnerToken: true,
        body: JSON.stringify({ isBanned }),
      });
      setSuccess(`User ${discordId} ${isBanned ? 'suspended' : 'restored'}.`);
      await loadOwnerOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user status.');
    }
  };

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/owner/settings', {
        method: 'PUT',
        useOwnerToken: true,
        body: JSON.stringify({
          bot_prefix: botPrefix,
          bot_status_text: botStatusText,
          maintenance_mode: maintenanceMode,
          ai_globally_enabled: aiGloballyEnabled,
        }),
      });
      setSuccess('Global bot settings saved.');
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update global settings.');
    }
  };

  const handleSaveOAuthRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const trimmed = oauthRedirectInput.trim();
    if (!trimmed) {
      setError('Please enter a valid Discord OAuth2 Redirect URL or click "Restore Default URL".');
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setError('Redirect URL must begin with https:// or http://.');
        return;
      }
      if (parsed.hash) {
        setError('Discord OAuth2 redirect URLs must not contain URL hash (#) fragments.');
        return;
      }
    } catch {
      setError('Invalid URL format. Enter a complete URL such as https://your-domain.com/auth/discord/callback.');
      return;
    }
    setOauthSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; oauthConfig: OwnerOverview['oauthConfig'] }>(
        '/api/owner/auth-settings',
        {
          method: 'PUT',
          useOwnerToken: true,
          body: JSON.stringify({ redirectUrl: trimmed }),
        }
      );
      setOauthRedirectInput(res.oauthConfig.redirectUrl);
      setSuccess(`Discord OAuth2 Redirect URL saved and active: ${res.oauthConfig.redirectUrl}`);
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Discord OAuth2 Redirect URL.');
    } finally {
      setOauthSaving(false);
    }
  };

  const handleResetOAuthRedirect = async () => {
    setError(null);
    setSuccess(null);
    setOauthResetting(true);
    try {
      const res = await apiFetch<{ ok: boolean; oauthConfig: OwnerOverview['oauthConfig'] }>(
        '/api/owner/auth-settings/reset',
        { method: 'POST', useOwnerToken: true }
      );
      setOauthRedirectInput(res.oauthConfig.redirectUrl);
      setSuccess(`Restored default Discord OAuth2 Redirect URL: ${res.oauthConfig.redirectUrl}`);
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore default Discord OAuth2 Redirect URL.');
    } finally {
      setOauthResetting(false);
    }
  };

  const handleCopyRedirectUrl = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedRedirect(true);
      window.setTimeout(() => setCopiedRedirect(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/owner/announcements', {
        method: 'POST',
        useOwnerToken: true,
        body: JSON.stringify({ title: annTitle, body: annBody, severity: annSeverity }),
      });
      setAnnTitle('');
      setAnnBody('');
      setSuccess('Global announcement published.');
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish announcement.');
    }
  };

  const handleToggleAnnouncement = async (id: number, active: boolean) => {
    try {
      await apiFetch(`/api/owner/announcements/${id}`, {
        method: 'PATCH',
        useOwnerToken: true,
        body: JSON.stringify({ active }),
      });
      await loadOwnerOverview();
      onTelemetryChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update announcement.');
    }
  };

  const handleResolveError = async (id: number) => {
    await apiFetch(`/api/owner/errors/${id}/resolve`, {
      method: 'PATCH',
      useOwnerToken: true,
    });
    await loadOwnerOverview();
  };

  const handleResolveSupport = async (id: number, status: 'open' | 'resolved') => {
    await apiFetch(`/api/owner/support/${id}`, {
      method: 'PATCH',
      useOwnerToken: true,
      body: JSON.stringify({ status }),
    });
    await loadOwnerOverview();
  };

  const handleFilterAuditLogs = async (category: string, q: string) => {
    setAuditCat(category);
    setAuditQuery(q);
    try {
      const res = await apiFetch<{ logs: AuditLogRow[] }>(
        `/api/owner/audit-logs?category=${encodeURIComponent(category)}&q=${encodeURIComponent(q)}`,
        { useOwnerToken: true }
      );
      setAuditLogs(res.logs || []);
    } catch {
      // ignore
    }
  };

  const filteredAiGuilds = useMemo(() => {
    const q = aiSearch.trim().toLowerCase();
    const list = overview?.aiAdminGuilds || [];
    if (!q) return list;
    return list.filter((g) => g.guildName.toLowerCase().includes(q) || g.guildId.includes(q));
  }, [overview?.aiAdminGuilds, aiSearch]);

  const filteredCommands = useMemo(() => {
    const cmds = overview?.commandAudit?.commands || [];
    const q = cmdSearch.trim().toLowerCase();
    return cmds.filter((c) => {
      const catOk = cmdCatFilter === 'All' || c.category === cmdCatFilter;
      const textOk = !q || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
      return catOk && textOk;
    });
  }, [overview?.commandAudit?.commands, cmdSearch, cmdCatFilter]);

  if (loading && !authStatus) {
    return <LoadingSpinner label="Verifying owner authorization..." />;
  }

  if (authStatus?.authenticated && !overview) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Owner Control Center"
          description={`Signed in as ${authStatus.ownerUsername}.`}
          actions={
            <button
              type="button"
              onClick={() => void handleOwnerLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Lock Panel</span>
            </button>
          }
        />
        {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
        <SurfaceCard className="p-6 flex items-center justify-between gap-4">
          <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            {loading ? 'Loading Owner Control Center telemetry...' : 'Owner session verified, but overview telemetry failed to load.'}
          </div>
          <button
            type="button"
            onClick={() => void checkStatus()}
            className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
          >
            Retry Load
          </button>
        </SurfaceCard>
      </div>
    );
  }

  if (!authStatus?.authenticated || !overview) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Owner Control Center"
          description="Restricted infrastructure console protected by scrypt password verification."
        />
        {authStatus?.authIssue ? <InlineBanner variant="error" message={authStatus.authIssue} /> : null}
        {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
        <div className="max-w-md mx-auto pt-4">
          <SurfaceCard className="p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#7C3AED]/10 border border-[#7C3AED]/30 flex items-center justify-center">
                <Lock className="w-4 h-4 text-[#7C3AED]" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                  {authStatus?.canClaim ? 'Claim First-Run Owner Access' : 'Owner Sign In'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {authStatus?.canClaim
                    ? 'No OWNER_PASSWORD_HASH env var detected. Set your initial scrypt-hashed owner credentials once.'
                    : `Credential source: ${authStatus?.source === 'env' ? 'Server environment' : 'Claimed database hash'}`}
                </p>
              </div>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Owner Username
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Owner Password {authStatus?.canClaim ? '(min 10 chars)' : ''}
                </label>
                <input
                  type="password"
                  required
                  minLength={authStatus?.canClaim ? 10 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter owner password"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                />
              </div>
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50 transition-colors"
              >
                {authSubmitting
                  ? 'Verifying...'
                  : authStatus?.canClaim
                  ? 'Claim & Lock Owner Credentials'
                  : 'Sign In to Owner Control Center'}
              </button>
            </form>
          </SurfaceCard>
        </div>
      </div>
    );
  }

  const displayedServers = serverList ?? overview.aiAdminGuilds ?? [];
  const displayedLogs = auditLogs ?? overview.recentAuditLogs ?? [];
  const commandCats = ['All', ...Object.keys(overview.commandAudit?.categoryCounts || {})];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Owner Control Center"
        description={`Signed in as ${authStatus.ownerUsername} · Global infrastructure, AI Admin, feature plans, premium entitlements, and 77-command sync.`}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadOwnerOverview()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void handleOwnerLogout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Lock Panel</span>
            </button>
          </div>
        }
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      {/* 7-Tab Owner Control Center Navigation */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F1F5F9] dark:bg-[#14161D] border border-[#E2E8F0] dark:border-[#262934] overflow-x-auto">
        {[
          { id: 'overview', label: 'Overview & Bot' },
          { id: 'premium', label: `Premium (${overview.premiumSubscriptions.length})` },
          { id: 'ai-admin', label: 'AI Admin' },
          { id: 'plans', label: 'Feature Plans' },
          { id: 'servers', label: `Servers & Users (${displayedServers.length})` },
          { id: 'commands', label: `Commands (${overview.commandAudit?.localCount ?? overview.bot.registeredCommandsCount})` },
          { id: 'system', label: `System, Auth & Logs (${overview.dbStats.unresolvedErrorsCount})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as OwnerTab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-white dark:bg-[#181B23] text-[#0F172A] dark:text-[#E2E8F0] shadow-sm border border-[#E2E8F0] dark:border-[#262934]'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E2E8F0] border border-transparent'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW & BOT */}
      {tab === 'overview' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiMetric
              label="Bot Gateway"
              value={overview.bot.isConnected ? 'Online' : 'Offline'}
              subtext={overview.bot.botUser ? `${overview.bot.botUser.tag} · ${overview.bot.wsPingMs ?? '—'} ms` : 'No gateway session'}
              tone={overview.bot.isConnected ? 'positive' : 'danger'}
            />
            <KpiMetric
              label="Servers & Members"
              value={overview.bot.guildCount ?? overview.dbStats.configuredGuildsCount}
              subtext={`${overview.totalBotMembers.toLocaleString()} cached Discord members`}
            />
            <KpiMetric
              label="Slash Commands"
              value={
                overview.bot.discordGlobalCommandsCount !== null && overview.bot.discordGlobalCommandsCount !== undefined
                  ? `${overview.bot.discordGlobalCommandsCount} / ${overview.bot.registeredCommandsCount}`
                  : `${overview.bot.registeredCommandsCount} Local`
              }
              subtext={overview.bot.commandSyncStatus}
              tone={
                overview.bot.discordGlobalCommandsCount === overview.bot.registeredCommandsCount
                  ? 'positive'
                  : 'neutral'
              }
            />
            <KpiMetric
              label="Premium & AI Usage"
              value={`${overview.dbStats.premiumActiveCount} Pro/Ent`}
              subtext={`${overview.aiUsageGlobal?.totalCalls ?? 0} total AI calls (${overview.aiUsageGlobal?.todayCalls ?? 0} today)`}
              tone="accent"
            />
          </div>

          <SurfaceCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                    Discord Gateway & 77-Command Registry Sync
                  </h3>
                  <StatusText status={overview.bot.status} />
                </div>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {overview.bot.lastError ||
                    'Global sync propagates all 77 commands across Discord; guild sync applies instantly to a single server.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleReconnectBot()}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
                >
                  Reconnect Bot
                </button>
                <button
                  type="button"
                  onClick={() => void handleSyncCommands('global')}
                  disabled={syncingCommands || !overview.bot.tokenConfigured}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] disabled:opacity-40"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>{syncingCommands ? 'Syncing...' : `Sync All ${overview.bot.registeredCommandsCount} Global`}</span>
                </button>
              </div>
            </div>

            {overview.bot.guilds.length > 0 ? (
              <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#262934] flex flex-wrap items-center gap-2.5">
                <select
                  value={syncGuildId}
                  onChange={(e) => setSyncGuildId(e.target.value)}
                  className="flex-1 min-w-[220px] px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                >
                  <option value="">Select server for instant Guild Command Sync...</option>
                  {overview.bot.guilds.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.id})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleSyncCommands('guild')}
                  disabled={syncingCommands || !syncGuildId}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] disabled:opacity-40"
                >
                  Instant Guild Sync
                </button>
              </div>
            ) : null}

            {overview.bot.missingDiscordCommands && overview.bot.missingDiscordCommands.length > 0 ? (
              <InlineBanner
                variant="error"
                message={`Missing from Discord global registry (${overview.bot.missingDiscordCommands.length}): ${overview.bot.missingDiscordCommands.slice(0, 12).join(', ')}${overview.bot.missingDiscordCommands.length > 12 ? '...' : ''}`}
              />
            ) : null}
          </SurfaceCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SurfaceCard className="p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Runtime & Environment Checks (Presence Only)
              </h3>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {[
                  { label: 'DISCORD_BOT_TOKEN', ok: Boolean(overview.envPresence?.discordBotToken) },
                  { label: 'DISCORD_CLIENT_ID', ok: Boolean(overview.envPresence?.discordClientId) },
                  { label: 'DISCORD_CLIENT_SECRET', ok: Boolean(overview.envPresence?.discordClientSecret) },
                  { label: 'GEMINI_API_KEY', ok: Boolean(overview.envPresence?.geminiApiKey) },
                  { label: 'Owner Auth', ok: Boolean(overview.envPresence?.ownerPasswordConfigured) },
                  { label: 'APP_URL', ok: Boolean(overview.envPresence?.appUrlConfigured) },
                ].map((env) => (
                  <div
                    key={env.label}
                    className="px-3 py-2 rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] flex items-center justify-between gap-2"
                  >
                    <span className="font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                      {env.label}
                    </span>
                    <span className={`font-mono text-[11px] ${env.ok ? 'text-emerald-500' : 'text-amber-500'}`}>
                      {env.ok ? 'Set' : 'Missing'}
                    </span>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#262934] grid grid-cols-3 gap-3 text-xs font-mono">
                <div>
                  <span className="text-[#64748B] dark:text-[#94A3B8] block">Uptime</span>
                  <span className="text-[#0F172A] dark:text-[#E2E8F0]">{formatDuration(overview.systemHealth.uptimeSeconds)}</span>
                </div>
                <div>
                  <span className="text-[#64748B] dark:text-[#94A3B8] block">Memory RSS</span>
                  <span className="text-[#0F172A] dark:text-[#E2E8F0]">{overview.systemHealth.rssMb} MB</span>
                </div>
                <div>
                  <span className="text-[#64748B] dark:text-[#94A3B8] block">SQLite Size</span>
                  <span className="text-[#0F172A] dark:text-[#E2E8F0]">{Math.round(overview.dbStats.fileSizeBytes / 1024)} KB</span>
                </div>
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Recent Gateway Logs
              </h3>
              {overview.bot.connectionLogs.length === 0 ? (
                <EmptyState title="No connection logs" description="Connection events appear here." />
              ) : (
                <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs max-h-64 overflow-y-auto">
                  {overview.bot.connectionLogs.slice(0, 12).map((l) => (
                    <div key={l.id} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="font-mono uppercase text-[#7C3AED] dark:text-[#A78BFA] mr-2">[{l.level}]</span>
                        <span className="font-mono text-[#0F172A] dark:text-[#E2E8F0] mr-2">{l.event}</span>
                        <span className="text-[#64748B] dark:text-[#94A3B8] break-words">{l.message}</span>
                      </div>
                      <span className="font-mono tabular-nums text-[#64748B] shrink-0">{formatDateTime(l.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>
        </div>
      ) : null}

      {/* TAB 2: PREMIUM MANAGEMENT */}
      {tab === 'premium' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <SurfaceCard className="p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Quick Server Picker
              </h2>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={guildSearchQuery}
                  onChange={(e) => void handleSearchPremiumGuilds(e.target.value)}
                  placeholder="Search server name or ID..."
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                />
              </div>
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] max-h-64 overflow-y-auto text-xs">
                {searchedGuilds.map((g) => (
                  <button
                    key={g.guildId}
                    type="button"
                    onClick={() => {
                      setPremType('guild');
                      setPremId(g.guildId);
                      setPremName(g.guildName);
                    }}
                    className="w-full py-2 px-1 text-left flex items-center justify-between gap-2 hover:bg-[#F1F5F9] dark:hover:bg-[#181B23] rounded transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#0F172A] dark:text-[#E2E8F0] truncate">{g.guildName}</div>
                      <div className="font-mono text-[11px] text-[#64748B]">{g.guildId}</div>
                    </div>
                    <span className="font-mono text-[11px] uppercase text-[#7C3AED] dark:text-[#A78BFA] shrink-0">
                      {g.planTier}
                    </span>
                  </button>
                ))}
              </div>
            </SurfaceCard>

            <SurfaceCard className="lg:col-span-2 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Assign / Grant Premium Entitlement
              </h2>
              <form onSubmit={handleAssignPremium} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Target Type</label>
                  <select
                    value={premType}
                    onChange={(e) => setPremType(e.target.value as 'guild' | 'user')}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                  >
                    <option value="guild">Discord Server (Guild)</option>
                    <option value="user">Discord User</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Plan Tier</label>
                  <select
                    value={premPlan}
                    onChange={(e) => setPremPlan(e.target.value as 'pro' | 'enterprise')}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                  >
                    <option value="pro">Pro</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Target Discord ID</label>
                  <input
                    type="text"
                    required
                    pattern="\d{15,22}"
                    value={premId}
                    onChange={(e) => setPremId(e.target.value)}
                    placeholder="Select from picker or enter 15-22 digit ID"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Target Name</label>
                  <input
                    type="text"
                    required
                    value={premName}
                    onChange={(e) => setPremName(e.target.value)}
                    placeholder="Server or user name"
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Duration Preset</label>
                  <select
                    value={premDurationPreset}
                    onChange={(e) => setPremDurationPreset(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                  >
                    <option value="30">30 Days</option>
                    <option value="90">90 Days</option>
                    <option value="365">365 Days</option>
                    <option value="lifetime">Lifetime (No Expiration)</option>
                    <option value="custom">Custom Expiration Date</option>
                  </select>
                </div>
                {premDurationPreset === 'custom' ? (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Expiration Date</label>
                    <input
                      type="date"
                      required
                      value={premExpires}
                      onChange={(e) => setPremExpires(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Notes (optional)</label>
                    <input
                      type="text"
                      value={premNotes}
                      onChange={(e) => setPremNotes(e.target.value)}
                      placeholder="Invoice or reason"
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                    />
                  </div>
                )}
                {premDurationPreset === 'custom' ? (
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Notes (optional)</label>
                    <input
                      type="text"
                      value={premNotes}
                      onChange={(e) => setPremNotes(e.target.value)}
                      placeholder="Invoice or reason"
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                    />
                  </div>
                ) : null}
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
                  >
                    Assign Subscription
                  </button>
                </div>
              </form>
            </SurfaceCard>
          </div>

          <SurfaceCard className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              Subscription Records ({overview.premiumSubscriptions.length})
            </h2>
            {overview.premiumSubscriptions.length === 0 ? (
              <EmptyState
                title="No premium subscriptions in database"
                description="Use the form above to assign Pro or Enterprise entitlements."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8]">
                      <th className="py-2.5 pr-4 font-medium">Target</th>
                      <th className="py-2.5 pr-4 font-medium">Plan</th>
                      <th className="py-2.5 pr-4 font-medium">Status</th>
                      <th className="py-2.5 pr-4 font-medium">Expires</th>
                      <th className="py-2.5 text-right font-medium">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
                    {overview.premiumSubscriptions.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-4 text-[#0F172A] dark:text-[#E2E8F0]">
                          {s.target_name} <span className="font-mono text-[#64748B]">({s.target_id})</span>
                        </td>
                        <td className="py-2.5 pr-4 font-mono uppercase text-[#7C3AED] dark:text-[#A78BFA]">{s.plan}</td>
                        <td className="py-2.5 pr-4 font-mono capitalize">{s.status}</td>
                        <td className="py-2.5 pr-4 font-mono text-[#64748B] dark:text-[#94A3B8]">
                          {s.expires_at ? formatDateTime(s.expires_at) : 'Lifetime'}
                        </td>
                        <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void handlePatchPremium(s.id, { extendDays: 30 }, `Extended subscription #${s.id} by 30 days.`)}
                            className="px-2 py-1 rounded border border-[#E2E8F0] dark:border-[#262934] hover:border-[#7C3AED]/50"
                          >
                            +30d
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePatchPremium(s.id, { lifetime: true }, `Converted subscription #${s.id} to Lifetime.`)}
                            className="px-2 py-1 rounded border border-[#E2E8F0] dark:border-[#262934] hover:border-[#7C3AED]/50"
                          >
                            Lifetime
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handlePatchPremium(
                                s.id,
                                { status: s.status === 'active' ? 'canceled' : 'active' },
                                `Subscription #${s.id} marked ${s.status === 'active' ? 'canceled' : 'active'}.`
                              )
                            }
                            className="px-2 py-1 rounded border border-[#E2E8F0] dark:border-[#262934]"
                          >
                            {s.status === 'active' ? 'Cancel' : 'Reactivate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeletePremium(s.id)}
                            className="px-2 py-1 rounded border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>

          <SurfaceCard className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              Transactional Premium History ({overview.premiumHistory?.length ?? 0})
            </h2>
            {!overview.premiumHistory || overview.premiumHistory.length === 0 ? (
              <EmptyState title="No subscription history recorded" description="Assignments, extensions, status updates, and removals appear here." />
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs max-h-72 overflow-y-auto">
                {overview.premiumHistory.map((h) => (
                  <div key={h.id} className="py-2.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <span className="font-mono text-[#7C3AED] dark:text-[#A78BFA] uppercase mr-2">{h.action}</span>
                      <span className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">{h.target_name}</span>
                      <span className="font-mono text-[#64748B] ml-2">({h.plan.toUpperCase()} · by {h.actor})</span>
                    </div>
                    <span className="font-mono tabular-nums text-[#64748B] shrink-0">{formatDateTime(h.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      ) : null}

      {/* TAB 3: OWNER AI ADMIN */}
      {tab === 'ai-admin' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiMetric
              label="Global AI Master Switch"
              value={aiGloballyEnabled ? 'Enabled' : 'Paused Globally'}
              subtext="Configure under System & Auth"
              tone={aiGloballyEnabled ? 'positive' : 'danger'}
            />
            <KpiMetric
              label="Total AI Executions"
              value={overview.aiUsageGlobal?.totalCalls ?? 0}
              subtext={`${overview.aiUsageGlobal?.todayCalls ?? 0} executions today`}
              tone="accent"
            />
            <KpiMetric
              label="AI Admin Guilds"
              value={filteredAiGuilds.filter((g) => g.aiConfig.adminEnabled).length}
              subtext={`Out of ${overview.aiAdminGuilds?.length ?? 0} tracked guilds`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <SurfaceCard className="p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Select Server
              </h2>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={aiSearch}
                  onChange={(e) => setAiSearch(e.target.value)}
                  placeholder="Filter servers..."
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                />
              </div>
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] max-h-96 overflow-y-auto text-xs">
                {filteredAiGuilds.map((g) => (
                  <button
                    key={g.guildId}
                    type="button"
                    onClick={() => syncAiDraftFromGuild(g)}
                    className={`w-full py-2.5 px-2 text-left flex items-center justify-between gap-2 rounded transition-colors ${
                      selectedAiGuildId === g.guildId
                        ? 'bg-[#7C3AED]/10 text-[#0F172A] dark:text-[#E2E8F0]'
                        : 'hover:bg-[#F1F5F9] dark:hover:bg-[#181B23]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate text-[#0F172A] dark:text-[#E2E8F0]">{g.guildName}</div>
                      <div className="font-mono text-[11px] text-[#64748B]">
                        {g.aiConfig.allowedModel} · {g.aiConfig.requestsToday}/{g.aiConfig.dailyLimit}
                      </div>
                    </div>
                    <span className={`font-mono text-[11px] shrink-0 ${g.aiConfig.adminEnabled ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {g.aiConfig.adminEnabled ? 'Unlocked' : 'Locked'}
                    </span>
                  </button>
                ))}
              </div>
            </SurfaceCard>

            <SurfaceCard className="lg:col-span-2 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Owner AI Admin Controls {selectedAiGuildId ? `· Guild ${selectedAiGuildId}` : ''}
              </h2>
              {!selectedAiGuildId ? (
                <EmptyState title="No server selected" description="Select a server on the left to manage its AI Admin configuration." />
              ) : (
                <form onSubmit={handleSaveOwnerAiAdmin} className="space-y-4">
                  <ToggleSwitch
                    checked={aiAdminDraft.adminEnabled}
                    onChange={(v) => setAiAdminDraft((p) => ({ ...p, adminEnabled: v }))}
                    label="Owner AI Admin Unlock"
                    description="Master owner lock for this server. Disabling blocks /ai, /aiadmin, and dashboard AI edits."
                  />
                  <ToggleSwitch
                    checked={aiAdminDraft.enabled}
                    onChange={(v) => setAiAdminDraft((p) => ({ ...p, enabled: v }))}
                    label="Server /ai Command Enabled"
                    description="Enable or pause member /ai invocations on this guild."
                  />
                  <ToggleSwitch
                    checked={aiAdminDraft.modAssist}
                    onChange={(v) => setAiAdminDraft((p) => ({ ...p, modAssist: v }))}
                    label="Moderation AI Context Assist"
                    description="Allow moderators to request AI context summaries."
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Allowed Gemini Model</label>
                      <select
                        value={aiAdminDraft.allowedModel}
                        onChange={(e) => setAiAdminDraft((p) => ({ ...p, allowedModel: e.target.value }))}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                      >
                        {(overview.allowedGeminiModels || ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-4-neon', 'gemini-4-carbon']).map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Daily Limit Override</label>
                      <input
                        type="number"
                        min={1}
                        max={50000}
                        value={aiAdminDraft.dailyLimit}
                        onChange={(e) => setAiAdminDraft((p) => ({ ...p, dailyLimit: Number(e.target.value) }))}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">Tone</label>
                      <select
                        value={aiAdminDraft.tone}
                        onChange={(e) => setAiAdminDraft((p) => ({ ...p, tone: e.target.value }))}
                        className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                      >
                        <option value="professional">Professional</option>
                        <option value="concise">Concise</option>
                        <option value="friendly">Friendly</option>
                        <option value="technical">Technical</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">System Prompt</label>
                    <textarea
                      rows={3}
                      value={aiAdminDraft.systemPrompt}
                      onChange={(e) => setAiAdminDraft((p) => ({ ...p, systemPrompt: e.target.value }))}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingAiAdmin}
                      className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50"
                    >
                      {savingAiAdmin ? 'Saving...' : 'Save Owner AI Policy'}
                    </button>
                  </div>
                </form>
              )}
            </SurfaceCard>
          </div>
        </div>
      ) : null}

      {/* TAB 4: FEATURE PLANS */}
      {tab === 'plans' && plansDraft ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {(['free', 'pro', 'enterprise'] as const).map((tierKey) => {
              const plan = plansDraft[tierKey];
              const updateTier = (patch: Partial<FeaturePlanConfig>) =>
                setPlansDraft((prev) => (prev ? { ...prev, [tierKey]: { ...prev[tierKey], ...patch } } : prev));
              const availableModels = overview.allowedGeminiModels || [
                'gemini-4-hydrogen',
                'gemini-3.1-flash-lite',
                'gemini-4-neon',
                'gemini-4-carbon',
              ];

              return (
                <SurfaceCard key={tierKey} className="p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs uppercase text-[#7C3AED] dark:text-[#A78BFA]">{tierKey}</span>
                    <span className="font-mono text-xs text-[#64748B]">{plan.priceLabel}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1">
                      <label className="block text-[11px] text-[#64748B]">Display Name</label>
                      <input
                        type="text"
                        value={plan.name}
                        onChange={(e) => updateTier({ name: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] text-[#64748B]">Price Label</label>
                      <input
                        type="text"
                        value={plan.priceLabel}
                        onChange={(e) => updateTier({ priceLabel: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1">
                      <label className="block text-[11px] text-[#64748B]">Daily AI Limit</label>
                      <input
                        type="number"
                        min={1}
                        max={50000}
                        value={plan.dailyAiLimit}
                        onChange={(e) => updateTier({ dailyAiLimit: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 font-mono rounded bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] text-[#64748B]">Max Custom Cmds</label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={plan.maxCustomCommands}
                        onChange={(e) => updateTier({ maxCustomCommands: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 font-mono rounded bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] text-[#64748B]">Max Workflows</label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={plan.maxWorkflows}
                        onChange={(e) => updateTier({ maxWorkflows: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 font-mono rounded bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] text-[#64748B]">Max Auto-Responses</label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={plan.maxAutoResponses}
                        onChange={(e) => updateTier({ maxAutoResponses: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 font-mono rounded bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                      />
                    </div>
                  </div>

                  <ToggleSwitch
                    checked={plan.aiAdminAccess}
                    onChange={(v) => updateTier({ aiAdminAccess: v })}
                    label="AI Admin Access"
                    description="Allow guild managers to edit /aiadmin policy."
                  />
                  <ToggleSwitch
                    checked={plan.premiumCommandsAllowed}
                    onChange={(v) => updateTier({ premiumCommandsAllowed: v })}
                    label="Premium Slash Commands"
                  />

                  <div className="space-y-1.5 pt-2 border-t border-[#E2E8F0] dark:border-[#262934]">
                    <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">Permitted Gemini Models</div>
                    <div className="space-y-1">
                      {availableModels.map((model) => {
                        const checked = plan.allowedModels.includes(model);
                        return (
                          <label key={model} className="flex items-center gap-2 text-xs font-mono cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? Array.from(new Set([...plan.allowedModels, model]))
                                  : plan.allowedModels.filter((m) => m !== model);
                                updateTier({ allowedModels: next.length ? next : ['gemini-4-hydrogen'] });
                              }}
                              className="accent-[#7C3AED]"
                            />
                            <span>{model}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </SurfaceCard>
              );
            })}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingPlans}
              onClick={() => void handleSavePlans()}
              className="px-5 py-2.5 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50"
            >
              {savingPlans ? 'Saving Plans...' : 'Save Feature Plan Entitlements'}
            </button>
          </div>
        </div>
      ) : null}

      {/* TAB 5: SERVERS & USERS */}
      {tab === 'servers' ? (
        <div className="space-y-6">
          <SurfaceCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Connected & Configured Servers ({displayedServers.length})
              </h2>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={serverSearch}
                  onChange={(e) => void handleSearchServers(e.target.value)}
                  placeholder="Search server name or ID..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                />
              </div>
            </div>

            {displayedServers.length === 0 ? (
              <EmptyState title="No matching servers" description="Servers appear once connected by the bot or configured in SQLite." />
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs">
                {displayedServers.map((s) => {
                  const isOpen = expandedServerId === s.guildId;
                  return (
                    <div key={s.guildId} className="py-3 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                            {s.guildName}{' '}
                            <span className="font-mono text-[#7C3AED] dark:text-[#A78BFA] uppercase ml-1">
                              [{s.planTier}]
                            </span>
                          </div>
                          <div className="font-mono text-[#64748B] dark:text-[#94A3B8]">
                            {s.guildId} · {s.memberCount !== null ? `${s.memberCount} members` : 'DB only'} ·{' '}
                            {s.lastActivityAt ? `Last active ${formatDateTime(s.lastActivityAt)}` : 'No recent logs'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setExpandedServerId(isOpen ? null : s.guildId)}
                          className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#262934] hover:border-[#7C3AED]/50"
                        >
                          {isOpen ? 'Hide Features' : 'Manage Features'}
                        </button>
                      </div>

                      {isOpen ? (
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2">
                          {FEATURE_KEYS.map((f) => {
                            const active = Boolean(s.featureSummary?.[f.key]);
                            return (
                              <button
                                key={f.key}
                                type="button"
                                onClick={() => void handleToggleServerFeature(s.guildId, f.key, !active)}
                                className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                                  active
                                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                    : 'border-[#E2E8F0] dark:border-[#262934] bg-[#F1F5F9] dark:bg-[#181B23] text-[#64748B]'
                                }`}
                              >
                                <div className="font-medium">{f.label}</div>
                                <div className="font-mono text-[10px]">{active ? 'ON' : 'OFF'}</div>
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </SurfaceCard>

          <SurfaceCard className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
              Registered Discord Accounts ({overview.users.length})
            </h2>
            {overview.users.length === 0 ? (
              <EmptyState title="No registered Discord users yet" description="Accounts appear here once users sign in via Discord OAuth2." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8]">
                      <th className="py-2.5 pr-4 font-medium">User</th>
                      <th className="py-2.5 pr-4 font-medium">Discord ID</th>
                      <th className="py-2.5 pr-4 font-medium">Status</th>
                      <th className="py-2.5 pr-4 font-medium">Last Login</th>
                      <th className="py-2.5 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
                    {overview.users.map((u) => (
                      <tr key={u.discord_id}>
                        <td className="py-2.5 pr-4 font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                          {u.global_name || u.username} <span className="text-[#64748B] font-normal">@{u.username}</span>
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-[#64748B]">{u.discord_id}</td>
                        <td className="py-2.5 pr-4 font-mono">
                          <span className={u.is_banned ? 'text-rose-500' : 'text-emerald-500'}>
                            {u.is_banned ? 'Suspended' : 'Active'}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums text-[#64748B]">{formatDateTime(u.last_login_at)}</td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => void handleToggleUserBan(u.discord_id, !u.is_banned)}
                            className="px-2.5 py-1 rounded border border-[#E2E8F0] dark:border-[#262934]"
                          >
                            {u.is_banned ? 'Restore' : 'Suspend'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>
        </div>
      ) : null}

      {/* TAB 6: 77-COMMAND AUDIT */}
      {tab === 'commands' && overview.commandAudit ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiMetric
              label="Local Commands"
              value={overview.commandAudit.localCount}
              subtext="Registered in bot/commands.ts"
            />
            <KpiMetric
              label="Handled Commands"
              value={overview.commandAudit.totalHandled}
              subtext={`${overview.commandAudit.withoutHandler.length} missing handler`}
              tone={overview.commandAudit.withoutHandler.length === 0 ? 'positive' : 'danger'}
            />
            <KpiMetric
              label="Discord Global Registry"
              value={overview.commandAudit.discordGlobalCommandsCount ?? 'Not Fetched'}
              subtext={`${overview.commandAudit.missingDiscordCommands?.length ?? 0} missing remotely`}
            />
            <KpiMetric
              label="Duplicate Definitions"
              value={overview.commandAudit.duplicates.length}
              subtext={overview.commandAudit.duplicates.length === 0 ? 'Zero name collisions' : overview.commandAudit.duplicates.join(', ')}
              tone={overview.commandAudit.duplicates.length === 0 ? 'positive' : 'danger'}
            />
          </div>

          <SurfaceCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={cmdSearch}
                  onChange={(e) => setCmdSearch(e.target.value)}
                  placeholder="Search commands..."
                  className="px-3 py-1.5 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                />
                <select
                  value={cmdCatFilter}
                  onChange={(e) => setCmdCatFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                >
                  {commandCats.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => void handleSyncCommands('global')}
                disabled={syncingCommands || !overview.bot.tokenConfigured}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-45"
              >
                {syncingCommands ? 'Syncing...' : 'Sync All 77 Global Commands'}
              </button>
            </div>

            <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8]">
                    <th className="py-2 pr-4 font-medium">Command</th>
                    <th className="py-2 pr-4 font-medium">Category</th>
                    <th className="py-2 pr-4 font-medium">Permissions</th>
                    <th className="py-2 pr-4 font-medium">Handler</th>
                    <th className="py-2 text-right font-medium">Discord Global</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#262934]">
                  {filteredCommands.map((cmd) => (
                    <tr key={cmd.name}>
                      <td className="py-2 pr-4 font-mono text-[#0F172A] dark:text-[#E2E8F0]">/{cmd.name}</td>
                      <td className="py-2 pr-4 text-[#64748B] dark:text-[#94A3B8]">{cmd.category}</td>
                      <td className="py-2 pr-4 font-mono text-[#64748B]">{cmd.permissions}</td>
                      <td className="py-2 pr-4 font-mono">
                        <span className={cmd.hasHandler ? 'text-emerald-500' : 'text-rose-500'}>
                          {cmd.hasHandler ? 'Bound' : 'Missing'}
                        </span>
                      </td>
                      <td className="py-2 text-right font-mono">
                        {cmd.registeredWithDiscord === null || cmd.registeredWithDiscord === undefined ? (
                          <span className="text-[#64748B]">Unknown</span>
                        ) : cmd.registeredWithDiscord ? (
                          <span className="text-emerald-500">Synced</span>
                        ) : (
                          <span className="text-amber-500">Missing</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SurfaceCard>
        </div>
      ) : null}

      {/* TAB 7: SYSTEM, AUTH & LOGS */}
      {tab === 'system' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SurfaceCard className="p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#7C3AED]/10 border border-[#7C3AED]/30 flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4 text-[#7C3AED]" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                    Discord OAuth2 Redirect URL
                  </h2>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Persisted callback URL used during OAuth authorization and token exchange.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveOAuthRedirect} noValidate className="space-y-3">
                <input
                  id="discord-oauth-redirect-url"
                  type="url"
                  required
                  maxLength={512}
                  value={oauthRedirectInput}
                  onChange={(e) => setOauthRedirectInput(e.target.value)}
                  placeholder={overview.oauthConfig.defaultRedirectUrl}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleResetOAuthRedirect()}
                    disabled={oauthResetting || oauthSaving || !overview.oauthConfig.isCustom}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] disabled:opacity-45"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{oauthResetting ? 'Restoring...' : 'Restore Default URL'}</span>
                  </button>
                  <button
                    type="submit"
                    disabled={oauthSaving || oauthResetting}
                    className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50"
                  >
                    {oauthSaving ? 'Saving...' : 'Save & Update URL'}
                  </button>
                </div>
              </form>

              <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#262934] space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]">
                  <code className="font-mono break-all text-[#0F172A] dark:text-[#E2E8F0]">
                    {overview.oauthConfig.redirectUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyRedirectUrl(overview.oauthConfig.redirectUrl)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E2E8F0] dark:border-[#262934] shrink-0"
                  >
                    {copiedRedirect ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedRedirect ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                {overview.oauthDiagnostics?.issues.length ? (
                  <InlineBanner variant="error" message={overview.oauthDiagnostics.issues.join(' ')} />
                ) : null}
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Global Bot Settings
              </h2>
              <form onSubmit={handleSaveGlobalSettings} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs text-[#64748B]">Default Global Prefix</label>
                    <input
                      type="text"
                      required
                      maxLength={5}
                      value={botPrefix}
                      onChange={(e) => setBotPrefix(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs text-[#64748B]">Presence Text</label>
                    <input
                      type="text"
                      maxLength={128}
                      value={botStatusText}
                      onChange={(e) => setBotStatusText(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                    />
                  </div>
                </div>
                <ToggleSwitch
                  checked={maintenanceMode}
                  onChange={setMaintenanceMode}
                  label="Global Maintenance Mode"
                  description="Pause slash command execution globally."
                />
                <ToggleSwitch
                  checked={aiGloballyEnabled}
                  onChange={setAiGloballyEnabled}
                  label="Global AI Features"
                  description="Allow Gemini AI endpoints and /ai commands globally."
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
                  >
                    Save Global Settings
                  </button>
                </div>
              </form>
            </SurfaceCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SurfaceCard className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Broadcast Announcements
              </h2>
              <form onSubmit={handlePublishAnnouncement} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Announcement title"
                    className="sm:col-span-2 px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                  />
                  <select
                    value={annSeverity}
                    onChange={(e) => setAnnSeverity(e.target.value as any)}
                    className="px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                  >
                    <option value="info">Info</option>
                    <option value="warning">Warning</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  required
                  minLength={5}
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  placeholder="Write dashboard broadcast announcement..."
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#0F172A] dark:bg-[#E2E8F0] text-white dark:text-[#0D0E12]"
                  >
                    Broadcast
                  </button>
                </div>
              </form>
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] max-h-48 overflow-y-auto text-xs">
                {overview.announcements.map((a) => (
                  <div key={a.id} className="py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-[#0F172A] dark:text-[#E2E8F0] truncate">{a.title}</div>
                      <div className="text-[#64748B] truncate">{a.body}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleAnnouncement(a.id, !a.active)}
                      className="px-2.5 py-1 rounded border border-[#E2E8F0] dark:border-[#262934] shrink-0"
                    >
                      {a.active ? 'Archive' : 'Activate'}
                    </button>
                  </div>
                ))}
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Support & Error Queues ({overview.appErrors.length} errors · {overview.supportRequests.length} tickets)
              </h2>
              <div className="space-y-4 max-h-80 overflow-y-auto text-xs divide-y divide-[#E2E8F0] dark:divide-[#262934]">
                {overview.appErrors.slice(0, 10).map((err) => (
                  <div key={`err-${err.id}`} className="pt-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono text-rose-500">
                        [{err.source}] {err.resolved ? 'Resolved' : 'Open'}
                      </div>
                      <div className="text-[#0F172A] dark:text-[#E2E8F0] break-words">{err.message}</div>
                    </div>
                    {!err.resolved ? (
                      <button
                        type="button"
                        onClick={() => void handleResolveError(err.id)}
                        className="px-2 py-1 rounded border border-[#E2E8F0] dark:border-[#262934] shrink-0"
                      >
                        Resolve
                      </button>
                    ) : null}
                  </div>
                ))}
                {overview.supportRequests.slice(0, 10).map((req) => (
                  <div key={`sup-${req.id}`} className="pt-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                        Support #{req.id} · {req.subject}{' '}
                        <span className="font-mono text-[#7C3AED]">({req.status})</span>
                      </div>
                      <div className="text-[#64748B] truncate">{req.message}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleResolveSupport(req.id, req.status === 'open' ? 'resolved' : 'open')}
                      className="px-2 py-1 rounded border border-[#E2E8F0] dark:border-[#262934] shrink-0"
                    >
                      {req.status === 'open' ? 'Resolve' : 'Reopen'}
                    </button>
                  </div>
                ))}
                {overview.appErrors.length === 0 && overview.supportRequests.length === 0 ? (
                  <EmptyState title="Queues clean" description="Zero errors and zero pending support items." />
                ) : null}
              </div>
            </SurfaceCard>
          </div>

          <SurfaceCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                System Audit Logs ({displayedLogs.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={auditCat}
                  onChange={(e) => void handleFilterAuditLogs(e.target.value, auditQuery)}
                  className="px-2.5 py-1.5 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                >
                  <option value="all">All Categories</option>
                  <option value="owner">Owner</option>
                  <option value="premium">Premium</option>
                  <option value="ai">AI</option>
                  <option value="bot">Bot</option>
                  <option value="moderation">Moderation</option>
                  <option value="settings">Settings</option>
                </select>
                <input
                  type="text"
                  value={auditQuery}
                  onChange={(e) => void handleFilterAuditLogs(auditCat, e.target.value)}
                  placeholder="Search audit events..."
                  className="px-3 py-1.5 text-xs rounded-lg bg-[#F1F5F9] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934]"
                />
              </div>
            </div>
            {displayedLogs.length === 0 ? (
              <EmptyState title="No audit logs found" description="Try clearing the category or search filter." />
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] max-h-80 overflow-y-auto text-xs">
                {displayedLogs.map((log) => (
                  <div key={log.id} className="py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-mono text-[#7C3AED] dark:text-[#A78BFA] mr-2">[{log.category}]</span>
                      <span className="font-mono text-[#0F172A] dark:text-[#E2E8F0] mr-2">{log.action}</span>
                      <span className="text-[#64748B] dark:text-[#94A3B8]">{log.details}</span>
                    </div>
                    <span className="font-mono tabular-nums text-[#64748B] shrink-0">
                      {log.actor_name} · {formatDateTime(log.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      ) : null}
    </div>
  );
}
