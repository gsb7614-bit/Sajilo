import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { apiFetch, getApiBaseOrigin, setDiscordToken } from './lib/api';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { InlineBanner } from './components/ui/Primitives';
import { OverviewPage } from './pages/OverviewPage';
import { ServersPage } from './pages/ServersPage';
import { CommandsPage } from './pages/CommandsPage';
import { PremiumPage } from './pages/PremiumPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ModerationPage } from './pages/ModerationPage';
import { AutomodPage } from './pages/AutomodPage';
import { WelcomePage } from './pages/WelcomePage';
import { TicketsPage } from './pages/TicketsPage';
import { GiveawaysPage } from './pages/GiveawaysPage';
import { EconomyPage } from './pages/EconomyPage';
import { LevelingPage } from './pages/LevelingPage';
import { PollsPage } from './pages/PollsPage';
import { ReactionRolesPage } from './pages/ReactionRolesPage';
import { SuggestionsPage } from './pages/SuggestionsPage';
import { MusicPage } from './pages/MusicPage';
import { TempVoicePage } from './pages/TempVoicePage';
import { AiChatPage } from './pages/AiChatPage';
import { AiAdminPage } from './pages/AiAdminPage';
import { LogsPage } from './pages/LogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SupportPage } from './pages/SupportPage';
import { OwnerPanelPage } from './pages/OwnerPanelPage';
import type {
  DiscordGuildSummary,
  DiscordUser,
  GuildBundle,
  RegisteredCommand,
  SectionId,
  StatusResponse,
} from './types/dashboard';

function DashboardShell() {
  const [activeSection, setActiveSection] = useState<SectionId>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('sajilo_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [statusData, setStatusData] = useState<StatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  const [user, setUser] = useState<DiscordUser | null>(null);
  const [guilds, setGuilds] = useState<DiscordGuildSummary[]>([]);
  const [selectedGuildId, setSelectedGuildId] = useState('');
  const [guildBundle, setGuildBundle] = useState<GuildBundle | null>(null);
  const [commands, setCommands] = useState<RegisteredCommand[]>([]);

  const [loggingIn, setLoggingIn] = useState(false);
  const [refreshingGuilds, setRefreshingGuilds] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const applyTheme = useCallback((next: 'dark' | 'light') => {
    setTheme(next);
    try {
      localStorage.setItem('sajilo_theme', next);
    } catch {
      // ignore storage failure
    }
    if (next === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  const fetchStatus = useCallback(async (guildId?: string) => {
    setStatusLoading(true);
    try {
      const qs = guildId ? `?guildId=${encodeURIComponent(guildId)}` : '';
      const data = await apiFetch<StatusResponse>(`/api/status${qs}`);
      setStatusData(data);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to reach SAJILO backend.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const fetchMe = useCallback(async () => {
    try {
      const me = await apiFetch<{
        authenticated: boolean;
        user: DiscordUser | null;
        guilds: DiscordGuildSummary[];
      }>('/api/auth/me');
      setUser(me.user);
      setGuilds(me.guilds || []);
      const manageable = (me.guilds || []).filter((g) => g.canManage);
      setSelectedGuildId((prev) => {
        if (prev && manageable.some((g) => g.id === prev)) return prev;
        return manageable[0]?.id || '';
      });
    } catch {
      setUser(null);
      setGuilds([]);
    }
  }, []);

  const fetchCommands = useCallback(async (guildId?: string) => {
    try {
      const qs = guildId ? `?guildId=${encodeURIComponent(guildId)}` : '';
      const res = await apiFetch<{ commands: RegisteredCommand[] }>(`/api/commands${qs}`);
      setCommands(res.commands || []);
    } catch {
      // ignore
    }
  }, []);

  const fetchGuildBundle = useCallback(async (guildId: string) => {
    if (!guildId) {
      setGuildBundle(null);
      return;
    }
    try {
      const bundle = await apiFetch<GuildBundle>(`/api/guilds/${guildId}/bundle`);
      setGuildBundle(bundle);
    } catch (err) {
      setGuildBundle(null);
      setGlobalError(err instanceof Error ? err.message : 'Failed to load server configuration.');
    }
  }, []);

  useEffect(() => {
    void fetchMe();
    void fetchCommands();
  }, [fetchMe, fetchCommands]);

  useEffect(() => {
    void fetchStatus(user && selectedGuildId ? selectedGuildId : undefined);
  }, [fetchStatus, user, selectedGuildId]);

  useEffect(() => {
    if (user && selectedGuildId) {
      void fetchGuildBundle(selectedGuildId);
      void fetchCommands(selectedGuildId);
    } else {
      setGuildBundle(null);
    }
  }, [user, selectedGuildId, fetchGuildBundle, fetchCommands]);

  // Listen for Discord OAuth2 popup completion (postMessage + BroadcastChannel fallback)
  useEffect(() => {
    const handleOAuthPayload = (data: any) => {
      if (data?.type === 'DISCORD_AUTH_SUCCESS') {
        if (data.sessionToken) {
          setDiscordToken(data.sessionToken);
        }
        setLoggingIn(false);
        setGlobalError(null);
        void fetchMe();
        void fetchStatus(selectedGuildId || undefined);
      } else if (data?.type === 'DISCORD_AUTH_ERROR') {
        setLoggingIn(false);
        setGlobalError(data.error || 'Discord authentication failed.');
      }
    };

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin || '';
      const expectedBackendOrigins = new Set<string>([window.location.origin]);
      const configuredApiOrigin = getApiBaseOrigin();
      if (configuredApiOrigin) {
        expectedBackendOrigins.add(configuredApiOrigin);
      }
      if (statusData?.discordRedirectUri) {
        try {
          expectedBackendOrigins.add(new URL(statusData.discordRedirectUri).origin);
        } catch {
          // ignore invalid redirect URI
        }
      }

      if (!expectedBackendOrigins.has(origin)) {
        return;
      }
      handleOAuthPayload(event.data);
    };

    window.addEventListener('message', handleMessage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('sajilo_oauth');
        channel.onmessage = (ev) => handleOAuthPayload(ev.data);
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      if (channel) {
        channel.close();
      }
    };
  }, [fetchMe, fetchStatus, selectedGuildId, statusData?.discordRedirectUri]);

  const handleDiscordLogin = async () => {
    setLoggingIn(true);
    setGlobalError(null);
    try {
      const frontendOrigin = encodeURIComponent(window.location.origin);
      const { url } = await apiFetch<{ url: string }>(`/api/auth/discord/url?frontendOrigin=${frontendOrigin}`);
      const popup = window.open(url, 'sajilo_discord_oauth', 'width=520,height=740');
      if (!popup) {
        setLoggingIn(false);
        setGlobalError('Popup was blocked by the browser. Please allow popups for this site and click Login with Discord again.');
        return;
      }
      const watcher = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(watcher);
          setLoggingIn(false);
          void fetchMe();
          void fetchStatus(selectedGuildId || undefined);
        }
      }, 600);
    } catch (err) {
      setLoggingIn(false);
      setGlobalError(err instanceof Error ? err.message : 'Unable to start Discord OAuth2 flow.');
    }
  };

  const handleDiscordLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setDiscordToken(null);
    setUser(null);
    setGuilds([]);
    setSelectedGuildId('');
    setGuildBundle(null);
    void fetchStatus();
  };

  const handleRefreshGuilds = async () => {
    setRefreshingGuilds(true);
    setGlobalError(null);
    try {
      const res = await apiFetch<{ guilds: DiscordGuildSummary[] }>('/api/auth/guilds/refresh', {
        method: 'POST',
      });
      setGuilds(res.guilds || []);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to refresh servers.');
    } finally {
      setRefreshingGuilds(false);
    }
  };

  const handleSaveDisabledCommands = async (disabledCommands: string[]) => {
    if (!selectedGuildId || !guildBundle) return;
    await apiFetch(`/api/guilds/${selectedGuildId}/settings`, {
      method: 'PUT',
      body: JSON.stringify({
        prefix: guildBundle.settings.prefix,
        locale: guildBundle.settings.locale,
        modLogChannel: guildBundle.settings.modLogChannel,
        muteRoleId: guildBundle.settings.muteRoleId,
        disabledCommands,
      }),
    });
    await fetchGuildBundle(selectedGuildId);
  };

  const manageableGuilds = guilds.filter((g) => g.canManage);
  const selectedGuild = manageableGuilds.find((g) => g.id === selectedGuildId) || null;

  const refreshActiveBundle = async () => {
    await fetchGuildBundle(selectedGuildId);
    void fetchStatus(user && selectedGuildId ? selectedGuildId : undefined);
  };

  const renderSection = () => {
    switch (activeSection) {
      case 'overview':
        return (
          <OverviewPage
            statusData={statusData}
            loading={statusLoading}
            selectedGuildName={selectedGuild?.name || null}
            bundle={guildBundle}
            onRefresh={() => void fetchStatus(user && selectedGuildId ? selectedGuildId : undefined)}
            onNavigate={(sec) => setActiveSection(sec)}
          />
        );
      case 'servers':
        return (
          <ServersPage
            user={user}
            guilds={guilds}
            selectedGuildId={selectedGuildId}
            oauthConfigured={Boolean(statusData?.oauthConfigured)}
            loggingIn={loggingIn}
            refreshing={refreshingGuilds}
            error={globalError}
            onLogin={() => void handleDiscordLogin()}
            onRefreshGuilds={() => void handleRefreshGuilds()}
            onSelectGuild={(id) => setSelectedGuildId(id)}
            onOpenGuildSettings={(id) => {
              setSelectedGuildId(id);
              setActiveSection('settings');
            }}
          />
        );
      case 'commands':
        return (
          <CommandsPage
            commands={commands}
            bundle={guildBundle}
            selectedGuildId={selectedGuildId}
            onSaveDisabledCommands={handleSaveDisabledCommands}
            onNavigate={(sec) => setActiveSection(sec)}
          />
        );
      case 'premium':
        return (
          <PremiumPage
            user={user}
            selectedGuildId={selectedGuildId}
            onLogin={() => void handleDiscordLogin()}
            onGoSupport={() => setActiveSection('support')}
          />
        );
      case 'analytics':
        return (
          <AnalyticsPage
            selectedGuildId={selectedGuildId}
            selectedGuildName={selectedGuild?.name || null}
          />
        );
      case 'moderation':
        return (
          <ModerationPage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'automod':
        return (
          <AutomodPage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'welcome':
        return (
          <WelcomePage
            user={user}
            selectedGuildId={selectedGuildId}
            selectedGuildName={selectedGuild?.name || null}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'tickets':
        return (
          <TicketsPage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'giveaways':
        return (
          <GiveawaysPage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'economy':
        return (
          <EconomyPage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'leveling':
        return (
          <LevelingPage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'polls':
        return (
          <PollsPage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'reaction-roles':
        return (
          <ReactionRolesPage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'suggestions':
        return (
          <SuggestionsPage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'music':
        return (
          <MusicPage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'temp-voice':
        return (
          <TempVoicePage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'ai-chat':
        return (
          <AiChatPage
            user={user}
            selectedGuildId={selectedGuildId}
            selectedGuildName={selectedGuild?.name || null}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'ai-admin':
        return (
          <AiAdminPage
            user={user}
            selectedGuildId={selectedGuildId}
            bundle={guildBundle}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'logs':
        return <LogsPage selectedGuildId={selectedGuildId} />;
      case 'settings':
        return (
          <SettingsPage
            user={user}
            selectedGuildId={selectedGuildId}
            selectedGuildName={selectedGuild?.name || null}
            bundle={guildBundle}
            commands={commands}
            theme={theme}
            onSetTheme={applyTheme}
            loggingIn={loggingIn}
            onLogin={() => void handleDiscordLogin()}
            onSelectServerPage={() => setActiveSection('servers')}
            onRefreshBundle={refreshActiveBundle}
          />
        );
      case 'support':
        return (
          <SupportPage
            user={user}
            selectedGuildId={selectedGuildId}
            discordRedirectUri={statusData?.discordRedirectUri || null}
            isCustomRedirectUri={Boolean(statusData?.isCustomRedirectUri)}
            onLogin={() => void handleDiscordLogin()}
          />
        );
      case 'owner':
        return (
          <OwnerPanelPage
            onTelemetryChanged={() => {
              void fetchStatus(user && selectedGuildId ? selectedGuildId : undefined);
              if (user && selectedGuildId) {
                void fetchGuildBundle(selectedGuildId);
              }
            }}
          />
        );
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0D0E12] text-[#0F172A] dark:text-[#E2E8F0]">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        manageableGuilds={manageableGuilds}
        selectedGuildId={selectedGuildId}
        onSelectGuild={setSelectedGuildId}
        botOnline={Boolean(statusData?.bot.isConnected)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          selectedGuildName={selectedGuild?.name || null}
          theme={theme}
          onToggleTheme={() => applyTheme(theme === 'dark' ? 'light' : 'dark')}
          onOpenMobileMenu={() => setMobileOpen(true)}
          user={user}
          onLogin={() => void handleDiscordLogin()}
          onLogout={() => void handleDiscordLogout()}
          loggingIn={loggingIn}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1360px] w-full mx-auto space-y-6">
          {globalError && activeSection !== 'servers' ? (
            <InlineBanner
              variant="error"
              message={globalError}
              onDismiss={() => setGlobalError(null)}
            />
          ) : null}

          <AnimatePresence mode="wait">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {renderSection()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DashboardShell />
    </ErrorBoundary>
  );
}
