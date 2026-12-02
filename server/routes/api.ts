import { Router } from 'express';
import { HANDLED_COMMAND_NAMES } from '../bot/commandHandlers.ts';
import { REGISTERED_COMMANDS } from '../bot/commands.ts';
import { getBotClient, getBotSnapshot } from '../bot/discordManager.ts';
import { db } from '../db/database.ts';
import {
  adjustEconomyBalance,
  checkGuildAiExecutionAllowed,
  closeGuildPoll,
  createAutoResponse,
  createGiveaway,
  createGuildPoll,
  createGuildSuggestion,
  createGuildTicket,
  createModerationCase,
  createServerBackupRecord,
  createWorkflow,
  deleteAutoResponse,
  deleteCommandPermission,
  deleteCustomCommand,
  deleteGuildPoll,
  deleteReactionRole,
  deleteTicketCategory,
  deleteWorkflow,
  getAiUsageStats,
  getAllGlobalSettings,
  getAutoResponses,
  getCommandPermissions,
  getCustomCommands,
  getDatabaseStats,
  getEconomyBalances,
  getEffectiveGuildPlan,
  getFeaturePlans,
  getGiveaways,
  getGuildAiConfig,
  getGuildAutomod,
  getGuildEconomyConfig,
  getGuildFeatureSummary,
  getGuildLevelConfig,
  getGuildLevelLeaderboard,
  getGuildModConfig,
  getGuildPolls,
  getGuildSettings,
  getGuildSuggestions,
  getGuildTicketConfig,
  getGuildTickets,
  getGuildWelcome,
  getMusicQueue,
  getOverviewAggregate,
  getReactionRoles,
  getServerBackups,
  getStarboardConfig,
  getStarboardMessages,
  getTempVoiceChannels,
  getTempVoiceConfig,
  getTicketCategories,
  getWorkflows,
  hasActivePremium,
  logActivity,
  recordAiUsage,
  recordAppError,
  resetGuildUserXp,
  reviewGuildSuggestion,
  saveGuildAiConfig,
  saveGuildAutomod,
  saveGuildEconomyConfig,
  saveGuildLevelConfig,
  saveGuildModConfig,
  saveGuildSettings,
  saveGuildTicketConfig,
  saveGuildWelcome,
  saveMusicQueue,
  saveStarboardConfig,
  saveTempVoiceConfig,
  toggleWorkflow,
  updateGiveawayStatus,
  updateGuildTicketStatus,
  upsertCommandPermission,
  upsertCustomCommand,
  upsertReactionRole,
  upsertTicketCategory,
} from '../db/repositories.ts';
import {
  type AuthenticatedRequest,
  completeDiscordOAuthCallback,
  createDiscordOAuthUrl,
  getDiscordGuildIconUrl,
  getDiscordOAuthDiagnostics,
  getDiscordOAuthRedirectConfig,
  hasGuildManagePermission,
  isDiscordOAuthConfigured,
  logoutDiscordSession,
  optionalDiscordAuth,
  refreshSessionGuilds,
  requireDiscordAuth,
  requireGuildManager,
  resolveAllowedFrontendOrigin,
  setAuthCookie,
} from '../services/auth.ts';
import { getBackendRequestOrigin } from '../services/cors.ts';
import { ALLOWED_GEMINI_MODELS, generateAiReply, resolveSafeGeminiModel } from '../services/gemini.ts';

export const apiRouter = Router();

function resolveCommandSection(name: string, category: string): string {
  if (name === 'ai') return 'ai-chat';
  if (name === 'aiadmin') return 'ai-admin';
  if (name === 'poll') return 'polls';
  if (name === 'reactionrole') return 'reaction-roles';
  if (name === 'suggest' || name === 'suggestion') return 'suggestions';
  if (name === 'tempvoice') return 'temp-voice';
  if (name === 'analytics') return 'analytics';
  if (name === 'auditlog' || name === 'serverhistory') return 'logs';
  if (name === 'giveaway') return 'giveaways';
  if (name === 'welcomeconfig') return 'welcome';
  if (name === 'automod') return 'automod';
  switch (category) {
    case 'Moderation':
      return 'moderation';
    case 'Tickets':
      return 'tickets';
    case 'Economy':
      return 'economy';
    case 'Leveling & XP':
      return 'leveling';
    case 'Music':
      return 'music';
    case 'Giveaways':
      return 'giveaways';
    case 'Welcome & Goodbye':
      return 'welcome';
    case 'Configuration':
    case 'Administration':
      return 'settings';
    default:
      return 'commands';
  }
}

// Public status & overview telemetry (strictly real data)
apiRouter.get('/status', optionalDiscordAuth, (req: AuthenticatedRequest, res) => {
  const bot = getBotSnapshot();
  const dbStats = getDatabaseStats();
  const globalSettings = getAllGlobalSettings();
  const requestedGuildId =
    typeof req.query.guildId === 'string' && /^\d{15,22}$/.test(req.query.guildId) ? req.query.guildId : null;
  const authorizedGuildId =
    requestedGuildId &&
    req.discordUser?.guilds.some((g) => g.id === requestedGuildId && hasGuildManagePermission(g))
      ? requestedGuildId
      : null;

  const announcements = db
    .prepare(`SELECT id, title, body, severity, published_by, created_at FROM announcements WHERE active = 1 ORDER BY id DESC LIMIT 10`)
    .all();

  const recentActivity = authorizedGuildId
    ? db
        .prepare(`SELECT id, guild_id, actor_name, category, action, details, created_at FROM activity_logs WHERE guild_id = ? ORDER BY id DESC LIMIT 25`)
        .all(authorizedGuildId)
    : db
        .prepare(`SELECT id, guild_id, actor_name, category, action, details, created_at FROM activity_logs ORDER BY id DESC LIMIT 25`)
        .all();

  // Real activity aggregation by day (last 7 days) from actual activity_logs
  const dailyActivity = authorizedGuildId
    ? db
        .prepare(`
          SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count
          FROM activity_logs
          WHERE guild_id = ? AND created_at >= date('now', '-6 days')
          GROUP BY day
          ORDER BY day ASC
        `)
        .all(authorizedGuildId)
    : db
        .prepare(`
          SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count
          FROM activity_logs
          WHERE created_at >= date('now', '-6 days')
          GROUP BY day
          ORDER BY day ASC
        `)
        .all();

  const backendOrigin = getBackendRequestOrigin(req) ?? undefined;
  const oauthConfig = getDiscordOAuthRedirectConfig(backendOrigin);
  const totalBotMembers = bot.guilds.reduce((acc, g) => acc + (g.memberCount || 0), 0);

  res.json({
    oauthConfigured: isDiscordOAuthConfigured(),
    discordRedirectUri: oauthConfig.redirectUrl,
    isCustomRedirectUri: oauthConfig.isCustom,
    bot,
    dbStats,
    totalBotMembers,
    overviewAggregate: getOverviewAggregate(authorizedGuildId ?? undefined),
    globalOverviewAggregate: getOverviewAggregate(),
    activeGuildFilter: authorizedGuildId,
    globalSettings,
    announcements,
    recentActivity,
    dailyActivity,
    registeredCommandsCount: REGISTERED_COMMANDS.length,
    authenticatedUser: req.discordUser
      ? {
          discordId: req.discordUser.discordId,
          username: req.discordUser.username,
          globalName: req.discordUser.globalName,
          avatarUrl: req.discordUser.avatarUrl,
        }
      : null,
  });
});

// Public feature plans matrix (non-secret)
apiRouter.get('/plans', optionalDiscordAuth, (req: AuthenticatedRequest, res) => {
  const guildId =
    typeof req.query.guildId === 'string' && /^\d{15,22}$/.test(req.query.guildId) ? req.query.guildId : '';
  const plans = getFeaturePlans();
  let activeTier: 'free' | 'pro' | 'enterprise' | null = null;
  let isPremium = false;

  if (
    guildId &&
    req.discordUser?.guilds.some((g) => g.id === guildId && hasGuildManagePermission(g))
  ) {
    const eff = getEffectiveGuildPlan(guildId);
    activeTier = eff.tier;
    isPremium = eff.isPremium;
  }

  res.json({
    plans,
    guildId: guildId || null,
    activeTier,
    isPremium,
    allowedModels: ALLOWED_GEMINI_MODELS,
  });
});

// Registered command registry (actual command definitions + handler/Discord status)
apiRouter.get('/commands', optionalDiscordAuth, (req: AuthenticatedRequest, res) => {
  const guildId = typeof req.query.guildId === 'string' ? req.query.guildId : '';
  let disabledCommands: string[] = [];
  if (guildId && /^\d{15,22}$/.test(guildId)) {
    const guildCfg = getGuildSettings(guildId);
    disabledCommands = guildCfg.disabledCommands;
  }

  const bot = getBotSnapshot();
  const handledSet = new Set(HANDLED_COMMAND_NAMES);
  const missingSet = new Set(bot.missingDiscordCommands || []);

  const commands = REGISTERED_COMMANDS.map((cmd) => ({
    ...cmd,
    hasHandler: handledSet.has(cmd.name),
    registeredWithDiscord: bot.discordGlobalCommandsCount !== null ? !missingSet.has(cmd.name) : null,
    configurableSection: resolveCommandSection(cmd.name, cmd.category),
  }));

  res.json({
    commands,
    totalCount: REGISTERED_COMMANDS.length,
    discordGlobalCommandsCount: bot.discordGlobalCommandsCount,
    disabledCommands,
  });
});

// Discord OAuth2 URL generator
apiRouter.get('/auth/discord/url', (req, res) => {
  try {
    const backendOrigin = getBackendRequestOrigin(req) ?? undefined;
    const frontendOrigin =
      typeof req.query.frontendOrigin === 'string' && req.query.frontendOrigin.trim()
        ? req.query.frontendOrigin
        : undefined;
    const result = createDiscordOAuthUrl(backendOrigin, frontendOrigin, req);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Discord OAuth2 is not configured.';
    const statusCode =
      message.includes('invalid') || message.includes('Invalid') || message.includes('Untrusted')
        ? 400
        : 503;
    res.status(statusCode).json({ error: message });
  }
});

// Safe non-secret Discord OAuth2 diagnostics
apiRouter.get('/auth/discord/diagnostics', (req, res) => {
  const backendOrigin = getBackendRequestOrigin(req) ?? undefined;
  const bot = getBotSnapshot();
  res.json(getDiscordOAuthDiagnostics(backendOrigin, bot.botUser?.id ?? null));
});

// Current authenticated Discord user + servers
apiRouter.get('/auth/me', optionalDiscordAuth, (req: AuthenticatedRequest, res) => {
  if (!req.discordUser) {
    res.json({ authenticated: false, user: null, guilds: [] });
    return;
  }

  const botSnapshot = getBotSnapshot();
  const botGuildMap = new Map(botSnapshot.guilds.map((g) => [g.id, g]));

  const guilds = req.discordUser.guilds.map((g) => {
    const botGuild = botGuildMap.get(g.id);
    const effPlan = getEffectiveGuildPlan(g.id);
    const summary = getGuildFeatureSummary(g.id);
    const configuredModulesCount = [
      summary.automod,
      summary.welcome,
      summary.goodbye,
      summary.economy,
      summary.leveling,
      summary.tickets,
      summary.starboard,
      summary.tempVoice,
      summary.aiChat,
    ].filter(Boolean).length;

    return {
      id: g.id,
      name: g.name,
      iconUrl: getDiscordGuildIconUrl(g.id, g.icon),
      owner: g.owner,
      permissions: g.permissions,
      canManage: hasGuildManagePermission(g),
      botPresent: botSnapshot.isConnected ? Boolean(botGuild) : null,
      memberCount: botGuild?.memberCount ?? null,
      isPremium: effPlan.isPremium,
      planTier: effPlan.tier,
      configuredModulesCount,
    };
  });

  res.json({
    authenticated: true,
    user: {
      discordId: req.discordUser.discordId,
      username: req.discordUser.username,
      globalName: req.discordUser.globalName,
      avatarUrl: req.discordUser.avatarUrl,
    },
    guilds,
  });
});

// Refresh user's Discord servers from Discord API
apiRouter.post('/auth/guilds/refresh', requireDiscordAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const guilds = await refreshSessionGuilds(req.discordUser!.sessionToken, req.discordUser!.accessToken);
    const botSnapshot = getBotSnapshot();
    const botGuildMap = new Map(botSnapshot.guilds.map((g) => [g.id, g]));

    res.json({
      guilds: guilds.map((g) => {
        const botGuild = botGuildMap.get(g.id);
        const effPlan = getEffectiveGuildPlan(g.id);
        const summary = getGuildFeatureSummary(g.id);
        const configuredModulesCount = [
          summary.automod,
          summary.welcome,
          summary.goodbye,
          summary.economy,
          summary.leveling,
          summary.tickets,
          summary.starboard,
          summary.tempVoice,
          summary.aiChat,
        ].filter(Boolean).length;

        return {
          id: g.id,
          name: g.name,
          iconUrl: getDiscordGuildIconUrl(g.id, g.icon),
          owner: g.owner,
          permissions: g.permissions,
          canManage: hasGuildManagePermission(g),
          botPresent: botSnapshot.isConnected ? Boolean(botGuild) : null,
          memberCount: botGuild?.memberCount ?? null,
          isPremium: effPlan.isPremium,
          planTier: effPlan.tier,
          configuredModulesCount,
        };
      }),
    });
  } catch (err) {
    recordAppError('discord_refresh_guilds', err);
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to refresh servers from Discord.' });
  }
});

apiRouter.post('/auth/logout', (req, res) => {
  logoutDiscordSession(req, res);
  res.json({ ok: true });
});

// Premium subscriptions visible to logged-in user (strictly real DB records)
apiRouter.get('/premium', optionalDiscordAuth, (req: AuthenticatedRequest, res) => {
  if (!req.discordUser) {
    res.json({ authenticated: false, subscriptions: [] });
    return;
  }
  const guildIds = req.discordUser.guilds.map((g) => g.id);
  const allRows = db
    .prepare(`SELECT * FROM premium_subscriptions ORDER BY id DESC`)
    .all() as Array<{
      id: number;
      target_type: string;
      target_id: string;
      target_name: string;
      plan: string;
      status: string;
      expires_at: string | null;
      notes: string;
      created_at: string;
    }>;

  const userSubs = allRows.filter(
    (r) =>
      (r.target_type === 'user' && r.target_id === req.discordUser!.discordId) ||
      (r.target_type === 'guild' && guildIds.includes(r.target_id))
  );

  res.json({
    authenticated: true,
    subscriptions: userSubs,
  });
});

// Analytics endpoint (strictly computed from real DB records)
apiRouter.get('/analytics', optionalDiscordAuth, (req: AuthenticatedRequest, res) => {
  const guildId = typeof req.query.guildId === 'string' && /^\d{15,22}$/.test(req.query.guildId)
    ? req.query.guildId
    : null;

  const whereClause = guildId ? `WHERE guild_id = ?` : '';
  const args = guildId ? [guildId] : [];

  const byCategory = db
    .prepare(`SELECT category, COUNT(*) AS count FROM activity_logs ${whereClause} GROUP BY category ORDER BY count DESC`)
    .all(...args);

  const byDay = db
    .prepare(`
      SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count
      FROM activity_logs
      ${guildId ? 'WHERE guild_id = ? AND' : 'WHERE'} created_at >= date('now', '-13 days')
      GROUP BY day
      ORDER BY day ASC
    `)
    .all(...args);

  const modBreakdown = db
    .prepare(`SELECT action, COUNT(*) AS count FROM moderation_cases ${whereClause} GROUP BY action ORDER BY count DESC`)
    .all(...args);

  const totalEvents = (db.prepare(`SELECT COUNT(*) AS cnt FROM activity_logs ${whereClause}`).get(...args) as { cnt: number }).cnt;
  const totalModCases = (db.prepare(`SELECT COUNT(*) AS cnt FROM moderation_cases ${whereClause}`).get(...args) as { cnt: number }).cnt;
  const totalTickets = (db.prepare(`SELECT COUNT(*) AS cnt FROM tickets ${whereClause}`).get(...args) as { cnt: number }).cnt;
  const totalGiveaways = (db.prepare(`SELECT COUNT(*) AS cnt FROM giveaways ${whereClause}`).get(...args) as { cnt: number }).cnt;

  res.json({
    guildId,
    totalEvents,
    totalModCases,
    totalTickets,
    totalGiveaways,
    byCategory,
    byDay,
    modBreakdown,
  });
});

// Logs endpoint (real activity logs + bot connection logs)
apiRouter.get('/logs', optionalDiscordAuth, (req: AuthenticatedRequest, res) => {
  const guildId = typeof req.query.guildId === 'string' && /^\d{15,22}$/.test(req.query.guildId)
    ? req.query.guildId
    : null;
  const category = typeof req.query.category === 'string' && req.query.category !== 'all' ? req.query.category : null;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (guildId) {
    conditions.push('guild_id = ?');
    params.push(guildId);
  }
  if (category) {
    conditions.push('category = ?');
    params.push(category);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const activityLogs = db
    .prepare(`SELECT * FROM activity_logs ${where} ORDER BY id DESC LIMIT 100`)
    .all(...params);

  const botLogs = db
    .prepare(`SELECT * FROM bot_connection_logs ORDER BY id DESC LIMIT 60`)
    .all();

  res.json({ activityLogs, botLogs });
});

// Support tickets / requests
apiRouter.get('/support', optionalDiscordAuth, (req: AuthenticatedRequest, res) => {
  if (!req.discordUser) {
    res.json({ authenticated: false, requests: [] });
    return;
  }
  const requests = db
    .prepare(`SELECT * FROM support_requests WHERE user_id = ? ORDER BY id DESC LIMIT 50`)
    .all(req.discordUser.discordId);
  res.json({ authenticated: true, requests });
});

apiRouter.post('/support', requireDiscordAuth, (req: AuthenticatedRequest, res) => {
  const { guildId, subject, category, message } = req.body ?? {};
  if (typeof subject !== 'string' || subject.trim().length < 3 || subject.trim().length > 140) {
    res.status(400).json({ error: 'Subject must be between 3 and 140 characters.' });
    return;
  }
  if (typeof message !== 'string' || message.trim().length < 10 || message.trim().length > 2000) {
    res.status(400).json({ error: 'Message must be between 10 and 2000 characters.' });
    return;
  }
  const cleanCategory = typeof category === 'string' && category.trim() ? category.trim().slice(0, 40) : 'general';
  const cleanGuildId = typeof guildId === 'string' && /^\d{15,22}$/.test(guildId) ? guildId : '';
  const now = new Date().toISOString();

  const result = db.prepare(`
    INSERT INTO support_requests (user_id, username, guild_id, subject, category, message, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'open', ?)
  `).run(
    req.discordUser!.discordId,
    req.discordUser!.globalName || req.discordUser!.username,
    cleanGuildId,
    subject.trim(),
    cleanCategory,
    message.trim(),
    now
  );

  logActivity({
    guildId: cleanGuildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'support',
    action: 'support_ticket_created',
    details: subject.trim(),
  });

  const created = db.prepare(`SELECT * FROM support_requests WHERE id = ?`).get(result.lastInsertRowid);
  res.status(201).json({ request: created });
});

// =========================================================================
// PER-GUILD MANAGEMENT ROUTES (Protected by Discord OAuth + Manage Guild)
// =========================================================================

apiRouter.get('/guilds/:guildId/bundle', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  res.json({
    settings: getGuildSettings(guildId),
    automod: getGuildAutomod(guildId),
    welcome: getGuildWelcome(guildId),
    ticketConfig: getGuildTicketConfig(guildId),
    ticketCategories: getTicketCategories(guildId),
    tickets: getGuildTickets(guildId),
    modConfig: getGuildModConfig(guildId),
    moderationCases: getModerationCasesForGuild(guildId),
    giveaways: getGiveaways(guildId),
    economyConfig: getGuildEconomyConfig(guildId),
    economyBalances: getEconomyBalances(guildId),
    levelConfig: getGuildLevelConfig(guildId),
    levelLeaderboard: getGuildLevelLeaderboard(guildId, 25),
    polls: getGuildPolls(guildId),
    reactionRoles: getReactionRoles(guildId),
    suggestions: getGuildSuggestions(guildId),
    starboardConfig: getStarboardConfig(guildId),
    starboardMessages: getStarboardMessages(guildId),
    tempVoiceConfig: getTempVoiceConfig(guildId),
    tempVoiceChannels: getTempVoiceChannels(guildId),
    musicQueue: getMusicQueue(guildId),
    autoResponses: getAutoResponses(guildId),
    customCommands: getCustomCommands(guildId),
    workflows: getWorkflows(guildId),
    commandPermissions: getCommandPermissions(guildId),
    backups: getServerBackups(guildId),
    aiConfig: getGuildAiConfig(guildId),
    aiUsage: getAiUsageStats(guildId),
    effectivePlan: getEffectiveGuildPlan(guildId),
  });
});

function getModerationCasesForGuild(guildId: string) {
  return db.prepare(`SELECT * FROM moderation_cases WHERE guild_id = ? ORDER BY id DESC LIMIT 100`).all(guildId);
}

apiRouter.put('/guilds/:guildId/settings', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const body = req.body ?? {};
  const prefix = typeof body.prefix === 'string' ? body.prefix.trim() : '!';
  if (prefix.length < 1 || prefix.length > 5) {
    res.status(400).json({ error: 'Command prefix must be 1 to 5 characters.' });
    return;
  }
  const locale = typeof body.locale === 'string' ? body.locale.trim().slice(0, 12) : 'en';
  const modLogChannel = typeof body.modLogChannel === 'string' ? body.modLogChannel.trim().slice(0, 32) : '';
  const muteRoleId = typeof body.muteRoleId === 'string' ? body.muteRoleId.trim().slice(0, 32) : '';
  const disabledCommands = Array.isArray(body.disabledCommands)
    ? body.disabledCommands.filter((c: unknown) => typeof c === 'string').slice(0, 50)
    : [];

  const matchingGuild = req.discordUser!.guilds.find((g) => g.id === guildId);
  const updated = saveGuildSettings(guildId, {
    guildName: matchingGuild?.name || '',
    prefix,
    locale,
    modLogChannel,
    muteRoleId,
    disabledCommands,
  });

  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'settings',
    action: 'guild_settings_updated',
    details: `Prefix "${prefix}", ${disabledCommands.length} disabled commands`,
  });

  res.json({ settings: updated });
});

apiRouter.put('/guilds/:guildId/automod', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const b = req.body ?? {};
  const capsThreshold = Number(b.capsThreshold ?? 75);
  if (!Number.isFinite(capsThreshold) || capsThreshold < 30 || capsThreshold > 100) {
    res.status(400).json({ error: 'Caps threshold must be between 30 and 100.' });
    return;
  }
  const allowedActions = ['delete', 'warn', 'timeout'];
  const action = allowedActions.includes(b.action) ? b.action : 'delete';
  const bannedWords = Array.isArray(b.bannedWords)
    ? b.bannedWords.filter((w: unknown) => typeof w === 'string' && w.trim().length > 0).map((w: string) => w.trim().slice(0, 64)).slice(0, 100)
    : [];

  const updated = saveGuildAutomod(guildId, {
    enabled: Boolean(b.enabled),
    antiSpam: Boolean(b.antiSpam),
    antiLinks: Boolean(b.antiLinks),
    antiInvites: Boolean(b.antiInvites),
    capsFilter: Boolean(b.capsFilter),
    capsThreshold: Math.round(capsThreshold),
    bannedWords,
    action,
  });

  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'automod',
    action: 'automod_updated',
    details: `Automod ${updated.enabled ? 'enabled' : 'disabled'} (${bannedWords.length} blocked words)`,
  });

  res.json({ automod: updated });
});

apiRouter.put('/guilds/:guildId/welcome', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const b = req.body ?? {};
  const welcomeMessage = typeof b.welcomeMessage === 'string' ? b.welcomeMessage.trim().slice(0, 1000) : '';
  const leaveMessage = typeof b.leaveMessage === 'string' ? b.leaveMessage.trim().slice(0, 1000) : '';
  if (b.welcomeEnabled && !welcomeMessage) {
    res.status(400).json({ error: 'Welcome message cannot be empty when welcome system is enabled.' });
    return;
  }

  const updated = saveGuildWelcome(guildId, {
    welcomeEnabled: Boolean(b.welcomeEnabled),
    welcomeChannelId: typeof b.welcomeChannelId === 'string' ? b.welcomeChannelId.trim().slice(0, 32) : '',
    welcomeMessage: welcomeMessage || 'Welcome {user} to {server}!',
    welcomeEmbed: Boolean(b.welcomeEmbed),
    leaveEnabled: Boolean(b.leaveEnabled),
    leaveChannelId: typeof b.leaveChannelId === 'string' ? b.leaveChannelId.trim().slice(0, 32) : '',
    leaveMessage: leaveMessage || '{user} has left {server}.',
    autoRoleId: typeof b.autoRoleId === 'string' ? b.autoRoleId.trim().slice(0, 32) : '',
  });

  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'welcome',
    action: 'welcome_updated',
    details: `Welcome ${updated.welcomeEnabled ? 'enabled' : 'disabled'}`,
  });

  res.json({ welcome: updated });
});

apiRouter.put('/guilds/:guildId/tickets/config', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const b = req.body ?? {};
  const panelTitle = typeof b.panelTitle === 'string' ? b.panelTitle.trim().slice(0, 120) : 'Support Tickets';
  const panelDescription = typeof b.panelDescription === 'string' ? b.panelDescription.trim().slice(0, 1000) : '';

  const updated = saveGuildTicketConfig(guildId, {
    enabled: Boolean(b.enabled),
    categoryId: typeof b.categoryId === 'string' ? b.categoryId.trim().slice(0, 32) : '',
    supportRoleId: typeof b.supportRoleId === 'string' ? b.supportRoleId.trim().slice(0, 32) : '',
    transcriptChannelId: typeof b.transcriptChannelId === 'string' ? b.transcriptChannelId.trim().slice(0, 32) : '',
    panelTitle: panelTitle || 'Support Tickets',
    panelDescription,
  });

  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'tickets',
    action: 'ticket_config_updated',
    details: `Tickets ${updated.enabled ? 'enabled' : 'disabled'}`,
  });

  res.json({ ticketConfig: updated });
});

apiRouter.post('/guilds/:guildId/tickets', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
  if (subject.length < 3 || subject.length > 140) {
    res.status(400).json({ error: 'Ticket subject must be between 3 and 140 characters.' });
    return;
  }
  const ticket = createGuildTicket({
    guildId,
    userId: req.discordUser!.discordId,
    username: req.discordUser!.globalName || req.discordUser!.username,
    subject,
  });
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'tickets',
    action: 'ticket_created',
    details: subject,
  });
  res.status(201).json({ ticket });
});

apiRouter.patch('/guilds/:guildId/tickets/:ticketId', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const ticketId = Number(req.params.ticketId);
  const status = req.body?.status === 'closed' ? 'closed' : 'open';
  if (!Number.isInteger(ticketId) || ticketId <= 0) {
    res.status(400).json({ error: 'Invalid ticket ID.' });
    return;
  }
  const ok = updateGuildTicketStatus(guildId, ticketId, status, req.discordUser!.username);
  if (!ok) {
    res.status(404).json({ error: 'Ticket not found for this server.' });
    return;
  }
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'tickets',
    action: `ticket_${status}`,
    details: `Ticket #${ticketId} marked ${status}`,
  });
  res.json({ ok: true });
});

apiRouter.post('/guilds/:guildId/moderation/cases', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const { targetUserId, targetUsername, action, reason, duration } = req.body ?? {};
  const allowedActions = ['warn', 'timeout', 'kick', 'ban', 'unban'];
  if (typeof targetUserId !== 'string' || !/^\d{15,22}$/.test(targetUserId.trim())) {
    res.status(400).json({ error: 'Target Discord User ID must be a valid 15-22 digit snowflake.' });
    return;
  }
  if (typeof targetUsername !== 'string' || targetUsername.trim().length < 1 || targetUsername.trim().length > 64) {
    res.status(400).json({ error: 'Target username is required.' });
    return;
  }
  if (!allowedActions.includes(action)) {
    res.status(400).json({ error: 'Invalid moderation action.' });
    return;
  }
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 500) {
    res.status(400).json({ error: 'Moderation reason must be between 3 and 500 characters.' });
    return;
  }

  const created = createModerationCase({
    guildId,
    targetUserId: targetUserId.trim(),
    targetUsername: targetUsername.trim(),
    moderatorId: req.discordUser!.discordId,
    moderatorUsername: req.discordUser!.globalName || req.discordUser!.username,
    action,
    reason: reason.trim(),
    duration: typeof duration === 'string' ? duration.trim().slice(0, 40) : '',
  });

  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'moderation',
    action: `mod_${action}`,
    details: `${action.toUpperCase()} on ${targetUsername.trim()}: ${reason.trim()}`,
  });

  res.status(201).json({ moderationCase: created });
});

apiRouter.post('/guilds/:guildId/giveaways', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const { channelId, prize, winnerCount, durationMinutes } = req.body ?? {};
  if (typeof prize !== 'string' || prize.trim().length < 2 || prize.trim().length > 140) {
    res.status(400).json({ error: 'Prize must be between 2 and 140 characters.' });
    return;
  }
  const winners = Number(winnerCount ?? 1);
  const mins = Number(durationMinutes ?? 60);
  if (!Number.isInteger(winners) || winners < 1 || winners > 25) {
    res.status(400).json({ error: 'Winner count must be between 1 and 25.' });
    return;
  }
  if (!Number.isFinite(mins) || mins < 1 || mins > 43200) {
    res.status(400).json({ error: 'Duration must be between 1 and 43200 minutes.' });
    return;
  }
  const endsAt = new Date(Date.now() + mins * 60 * 1000).toISOString();
  const created = createGiveaway({
    guildId,
    channelId: typeof channelId === 'string' ? channelId.trim().slice(0, 32) : '',
    prize: prize.trim(),
    winnerCount: winners,
    endsAt,
    createdBy: req.discordUser!.globalName || req.discordUser!.username,
  });

  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'giveaways',
    action: 'giveaway_created',
    details: `${prize.trim()} (${winners} winner${winners > 1 ? 's' : ''})`,
  });

  res.status(201).json({ giveaway: created });
});

apiRouter.patch('/guilds/:guildId/giveaways/:giveawayId', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const id = Number(req.params.giveawayId);
  const status = req.body?.status === 'ended' ? 'ended' : 'active';
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid giveaway ID.' });
    return;
  }
  const ok = updateGiveawayStatus(guildId, id, status);
  if (!ok) {
    res.status(404).json({ error: 'Giveaway not found.' });
    return;
  }
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'giveaways',
    action: `giveaway_${status}`,
    details: `Giveaway #${id} marked ${status}`,
  });
  res.json({ ok: true });
});

apiRouter.put('/guilds/:guildId/economy/config', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const b = req.body ?? {};
  const currencyName = typeof b.currencyName === 'string' ? b.currencyName.trim().slice(0, 32) : 'Credits';
  const currencySymbol = typeof b.currencySymbol === 'string' ? b.currencySymbol.trim().slice(0, 6) : '◈';
  const dailyAmount = Number(b.dailyAmount ?? 250);
  const workMin = Number(b.workMin ?? 50);
  const workMax = Number(b.workMax ?? 200);

  if (!Number.isFinite(dailyAmount) || dailyAmount < 1 || dailyAmount > 1000000) {
    res.status(400).json({ error: 'Daily amount must be between 1 and 1,000,000.' });
    return;
  }
  if (!Number.isFinite(workMin) || !Number.isFinite(workMax) || workMin < 0 || workMax < workMin) {
    res.status(400).json({ error: 'Invalid work reward range.' });
    return;
  }

  const updated = saveGuildEconomyConfig(guildId, {
    enabled: Boolean(b.enabled),
    currencyName: currencyName || 'Credits',
    currencySymbol: currencySymbol || '◈',
    dailyAmount: Math.round(dailyAmount),
    workMin: Math.round(workMin),
    workMax: Math.round(workMax),
  });

  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'economy',
    action: 'economy_config_updated',
    details: `${updated.currencyName} (${updated.currencySymbol}), daily ${updated.dailyAmount}`,
  });

  res.json({ economyConfig: updated });
});

apiRouter.post('/guilds/:guildId/economy/adjust', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const { userId, username, amount } = req.body ?? {};
  if (typeof userId !== 'string' || !/^\d{15,22}$/.test(userId.trim())) {
    res.status(400).json({ error: 'Valid Discord User ID is required.' });
    return;
  }
  if (typeof username !== 'string' || !username.trim()) {
    res.status(400).json({ error: 'Username is required.' });
    return;
  }
  const numAmount = Number(amount);
  if (!Number.isInteger(numAmount) || numAmount === 0 || Math.abs(numAmount) > 1000000) {
    res.status(400).json({ error: 'Adjustment amount must be a non-zero integer up to ±1,000,000.' });
    return;
  }

  const updated = adjustEconomyBalance({
    guildId,
    userId: userId.trim(),
    username: username.trim().slice(0, 64),
    amount: numAmount,
  });

  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'economy',
    action: 'balance_adjusted',
    details: `${numAmount > 0 ? '+' : ''}${numAmount} for ${username.trim()}`,
  });

  res.json({ balance: updated });
});

apiRouter.put('/guilds/:guildId/ai/config', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const b = req.body ?? {};
  const systemPrompt = typeof b.systemPrompt === 'string' ? b.systemPrompt.trim().slice(0, 1500) : '';
  const allowedTones = ['professional', 'concise', 'friendly', 'technical'];
  const tone = allowedTones.includes(b.tone) ? b.tone : 'professional';
  const existing = getGuildAiConfig(guildId);
  const { planConfig } = getEffectiveGuildPlan(guildId);

  const requestedModel = typeof b.allowedModel === 'string' ? resolveSafeGeminiModel(b.allowedModel) : existing.allowedModel;
  const allowedModel = planConfig.allowedModels.includes(requestedModel) ? requestedModel : existing.allowedModel;
  const requestedLimit = Number(b.dailyLimit ?? existing.dailyLimit);
  const dailyLimit = Number.isFinite(requestedLimit)
    ? Math.max(1, Math.min(Math.round(requestedLimit), planConfig.dailyAiLimit))
    : existing.dailyLimit;

  const updated = saveGuildAiConfig(guildId, {
    enabled: Boolean(b.enabled),
    channelId: typeof b.channelId === 'string' ? b.channelId.trim().slice(0, 32) : '',
    systemPrompt: systemPrompt || 'You are SAJILO, a concise and helpful Discord server assistant.',
    tone,
    modAssist: Boolean(b.modAssist),
    adminEnabled: existing.adminEnabled,
    allowedModel,
    dailyLimit,
  });

  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'ai',
    action: 'ai_config_updated',
    details: `AI ${updated.enabled ? 'enabled' : 'disabled'} (${tone} tone, model ${updated.allowedModel})`,
  });

  res.json({ aiConfig: updated });
});

apiRouter.put('/guilds/:guildId/ai/admin', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const b = req.body ?? {};
  const existing = getGuildAiConfig(guildId);
  const { planConfig, tier } = getEffectiveGuildPlan(guildId);

  if (!planConfig.aiAdminAccess) {
    res.status(403).json({
      error: `AI Admin management requires a plan with AI Admin Access enabled (current server tier: ${tier.toUpperCase()}).`,
    });
    return;
  }
  if (!existing.adminEnabled) {
    res.status(403).json({
      error: 'AI Admin for this server is currently locked/disabled by the SAJILO Owner.',
    });
    return;
  }

  const systemPrompt = typeof b.systemPrompt === 'string' ? b.systemPrompt.trim().slice(0, 1500) : existing.systemPrompt;
  const allowedTones = ['professional', 'concise', 'friendly', 'technical'];
  const tone = allowedTones.includes(b.tone) ? b.tone : existing.tone;
  const requestedModel = typeof b.allowedModel === 'string' ? resolveSafeGeminiModel(b.allowedModel) : existing.allowedModel;
  const allowedModel = planConfig.allowedModels.includes(requestedModel)
    ? requestedModel
    : planConfig.allowedModels[0] || existing.allowedModel;
  const requestedLimit = Number(b.dailyLimit ?? existing.dailyLimit);
  const dailyLimit = Number.isFinite(requestedLimit)
    ? Math.max(1, Math.min(Math.round(requestedLimit), planConfig.dailyAiLimit))
    : existing.dailyLimit;

  const updated = saveGuildAiConfig(guildId, {
    enabled: b.enabled !== undefined ? Boolean(b.enabled) : existing.enabled,
    channelId: typeof b.channelId === 'string' ? b.channelId.trim().slice(0, 32) : existing.channelId,
    systemPrompt: systemPrompt || existing.systemPrompt,
    tone,
    modAssist: b.modAssist !== undefined ? Boolean(b.modAssist) : existing.modAssist,
    adminEnabled: existing.adminEnabled,
    allowedModel,
    dailyLimit,
  });

  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'ai',
    action: 'ai_admin_updated',
    details: `Model ${updated.allowedModel}, cap ${updated.dailyLimit}/day, modAssist=${updated.modAssist}`,
  });

  res.json({ aiConfig: updated });
});

// =========================================================================
// ADDITIONAL REAL GUILD MODULE ENDPOINTS
// =========================================================================

apiRouter.put('/guilds/:guildId/moderation/config', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const b = req.body ?? {};
  const warnThreshold = Number(b.warnThreshold ?? 3);
  if (!Number.isInteger(warnThreshold) || warnThreshold < 1 || warnThreshold > 25) {
    res.status(400).json({ error: 'Warn threshold must be between 1 and 25.' });
    return;
  }
  const autoAction = ['none', 'timeout', 'kick', 'ban'].includes(b.autoAction) ? b.autoAction : 'timeout';
  const modConfig = saveGuildModConfig(guildId, {
    warnThreshold,
    autoAction,
    logChannelId: typeof b.logChannelId === 'string' ? b.logChannelId.trim().slice(0, 32) : '',
    dmOnAction: Boolean(b.dmOnAction),
  });
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'moderation',
    action: 'mod_config_updated',
    details: `Threshold ${warnThreshold} -> ${autoAction}`,
  });
  res.json({ modConfig });
});

apiRouter.post('/guilds/:guildId/tickets/categories', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 48) : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 200) : '';
  const supportRoleId = typeof req.body?.supportRoleId === 'string' ? req.body.supportRoleId.trim().slice(0, 32) : '';
  if (name.length < 2) {
    res.status(400).json({ error: 'Category name must be at least 2 characters.' });
    return;
  }
  const ticketCategories = upsertTicketCategory(guildId, name, description, supportRoleId);
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'tickets',
    action: 'ticket_category_saved',
    details: name,
  });
  res.status(201).json({ ticketCategories });
});

apiRouter.delete('/guilds/:guildId/tickets/categories/:id', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid category ID.' });
    return;
  }
  if (!deleteTicketCategory(guildId, id)) {
    res.status(404).json({ error: 'Ticket category not found.' });
    return;
  }
  res.json({ ok: true, ticketCategories: getTicketCategories(guildId) });
});

apiRouter.put('/guilds/:guildId/leveling/config', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const b = req.body ?? {};
  const xpPerMessage = Number(b.xpPerMessage ?? 15);
  const cooldownSeconds = Number(b.cooldownSeconds ?? 60);
  if (!Number.isInteger(xpPerMessage) || xpPerMessage < 1 || xpPerMessage > 500) {
    res.status(400).json({ error: 'XP per message must be between 1 and 500.' });
    return;
  }
  if (!Number.isInteger(cooldownSeconds) || cooldownSeconds < 5 || cooldownSeconds > 3600) {
    res.status(400).json({ error: 'Cooldown must be between 5 and 3600 seconds.' });
    return;
  }
  const levelConfig = saveGuildLevelConfig(guildId, {
    enabled: Boolean(b.enabled),
    xpPerMessage,
    cooldownSeconds,
    announceChannelId: typeof b.announceChannelId === 'string' ? b.announceChannelId.trim().slice(0, 32) : '',
  });
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'leveling',
    action: 'level_config_updated',
    details: `${levelConfig.enabled ? 'Enabled' : 'Disabled'} (${xpPerMessage} XP / ${cooldownSeconds}s)`,
  });
  res.json({ levelConfig });
});

apiRouter.delete('/guilds/:guildId/leveling/users/:userId', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const userId = req.params.userId.trim();
  if (!/^\d{15,22}$/.test(userId)) {
    res.status(400).json({ error: 'Invalid Discord user ID.' });
    return;
  }
  const removed = resetGuildUserXp(guildId, userId);
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'leveling',
    action: 'user_xp_reset',
    details: `Reset XP for user ${userId}`,
  });
  res.json({ ok: true, removed, levelLeaderboard: getGuildLevelLeaderboard(guildId, 25) });
});

apiRouter.post('/guilds/:guildId/leveling/reset', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const removed = resetGuildUserXp(guildId);
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'leveling',
    action: 'guild_xp_reset',
    details: `Cleared ${removed} leaderboard records`,
  });
  res.json({ ok: true, removed, levelLeaderboard: [] });
});

apiRouter.post('/guilds/:guildId/polls', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 240) : '';
  const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId.trim().slice(0, 32) : '';
  const options = Array.isArray(req.body?.options)
    ? req.body.options.map((o: unknown) => (typeof o === 'string' ? o.trim().slice(0, 80) : '')).filter(Boolean).slice(0, 8)
    : [];
  if (question.length < 4) {
    res.status(400).json({ error: 'Poll question must be at least 4 characters.' });
    return;
  }
  if (options.length < 2) {
    res.status(400).json({ error: 'Provide at least 2 poll options.' });
    return;
  }
  const durationMinutes = Number(req.body?.durationMinutes ?? 0);
  const endsAt =
    Number.isFinite(durationMinutes) && durationMinutes > 0
      ? new Date(Date.now() + Math.min(durationMinutes, 43200) * 60_000).toISOString()
      : null;

  createGuildPoll({
    guildId,
    channelId,
    question,
    options,
    endsAt,
    createdBy: req.discordUser!.globalName || req.discordUser!.username,
  });
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'polls',
    action: 'poll_created',
    details: question,
  });
  res.status(201).json({ polls: getGuildPolls(guildId) });
});

apiRouter.patch('/guilds/:guildId/polls/:pollId', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const pollId = Number(req.params.pollId);
  if (!Number.isInteger(pollId) || pollId <= 0) {
    res.status(400).json({ error: 'Invalid poll ID.' });
    return;
  }
  const closed = Boolean(req.body?.closed);
  if (!closeGuildPoll(guildId, pollId, closed)) {
    res.status(404).json({ error: 'Poll not found.' });
    return;
  }
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'polls',
    action: closed ? 'poll_closed' : 'poll_reopened',
    details: `Poll #${pollId}`,
  });
  res.json({ polls: getGuildPolls(guildId) });
});

apiRouter.delete('/guilds/:guildId/polls/:pollId', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const pollId = Number(req.params.pollId);
  if (!Number.isInteger(pollId) || pollId <= 0) {
    res.status(400).json({ error: 'Invalid poll ID.' });
    return;
  }
  if (!deleteGuildPoll(guildId, pollId)) {
    res.status(404).json({ error: 'Poll not found.' });
    return;
  }
  res.json({ polls: getGuildPolls(guildId) });
});

apiRouter.post('/guilds/:guildId/reaction-roles', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId.trim().slice(0, 32) : '';
  const messageId = typeof req.body?.messageId === 'string' ? req.body.messageId.trim() : '';
  const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim().slice(0, 64) : '';
  const roleId = typeof req.body?.roleId === 'string' ? req.body.roleId.trim() : '';
  if (!/^\d{15,22}$/.test(messageId)) {
    res.status(400).json({ error: 'Message ID must be a valid Discord snowflake.' });
    return;
  }
  if (!/^\d{15,22}$/.test(roleId)) {
    res.status(400).json({ error: 'Role ID must be a valid Discord snowflake.' });
    return;
  }
  if (!emoji) {
    res.status(400).json({ error: 'Emoji is required.' });
    return;
  }
  const reactionRoles = upsertReactionRole({ guildId, channelId, messageId, emoji, roleId });
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'reaction_roles',
    action: 'reaction_role_saved',
    details: `${emoji} -> role ${roleId} on message ${messageId}`,
  });
  res.status(201).json({ reactionRoles });
});

apiRouter.delete('/guilds/:guildId/reaction-roles/:id', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid reaction role ID.' });
    return;
  }
  if (!deleteReactionRole(guildId, id)) {
    res.status(404).json({ error: 'Reaction role binding not found.' });
    return;
  }
  res.json({ reactionRoles: getReactionRoles(guildId) });
});

apiRouter.post('/guilds/:guildId/suggestions', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 1000) : '';
  const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId.trim().slice(0, 32) : '';
  if (content.length < 5) {
    res.status(400).json({ error: 'Suggestion content must be at least 5 characters.' });
    return;
  }
  createGuildSuggestion({
    guildId,
    userId: req.discordUser!.discordId,
    username: req.discordUser!.globalName || req.discordUser!.username,
    content,
    channelId,
  });
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'suggestions',
    action: 'suggestion_created',
    details: content.slice(0, 120),
  });
  res.status(201).json({ suggestions: getGuildSuggestions(guildId) });
});

apiRouter.patch('/guilds/:guildId/suggestions/:id', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid suggestion ID.' });
    return;
  }
  const status = ['pending', 'approved', 'denied', 'implemented'].includes(req.body?.status)
    ? req.body.status
    : 'pending';
  const reviewerNotes = typeof req.body?.reviewerNotes === 'string' ? req.body.reviewerNotes.trim().slice(0, 400) : '';
  const ok = reviewGuildSuggestion({
    guildId,
    id,
    status,
    reviewerNotes,
    reviewedBy: req.discordUser!.globalName || req.discordUser!.username,
  });
  if (!ok) {
    res.status(404).json({ error: 'Suggestion not found.' });
    return;
  }
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'suggestions',
    action: `suggestion_${status}`,
    details: `Suggestion #${id} marked ${status}`,
  });
  res.json({ suggestions: getGuildSuggestions(guildId) });
});

apiRouter.post('/guilds/:guildId/music/action', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const action = typeof req.body?.action === 'string' ? req.body.action : '';
  const q = getMusicQueue(guildId);
  const actor = req.discordUser!.globalName || req.discordUser!.username;

  switch (action) {
    case 'enqueue': {
      const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 180) : '';
      if (query.length < 2) {
        res.status(400).json({ error: 'Track title or URL must be at least 2 characters.' });
        return;
      }
      q.tracks.push({
        title: query,
        query,
        requestedBy: actor,
        durationLabel: 'Queued',
        addedAt: new Date().toISOString(),
      });
      q.paused = false;
      break;
    }
    case 'pause':
      q.paused = true;
      break;
    case 'resume':
      q.paused = false;
      break;
    case 'skip':
      if (q.tracks.length > 0) {
        q.currentIndex = (q.currentIndex + 1) % q.tracks.length;
      }
      break;
    case 'previous':
      if (q.tracks.length > 0) {
        q.currentIndex = (q.currentIndex - 1 + q.tracks.length) % q.tracks.length;
      }
      break;
    case 'stop':
      q.paused = true;
      q.currentIndex = 0;
      break;
    case 'clear':
      q.tracks = [];
      q.currentIndex = 0;
      q.paused = false;
      break;
    case 'shuffle': {
      for (let i = q.tracks.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [q.tracks[i], q.tracks[j]] = [q.tracks[j], q.tracks[i]];
      }
      q.currentIndex = 0;
      break;
    }
    case 'loop': {
      const mode = ['off', 'track', 'queue'].includes(req.body?.loopMode) ? req.body.loopMode : 'off';
      q.loopMode = mode;
      break;
    }
    case 'volume': {
      const vol = Number(req.body?.volume ?? 80);
      if (!Number.isFinite(vol) || vol < 0 || vol > 150) {
        res.status(400).json({ error: 'Volume must be between 0 and 150.' });
        return;
      }
      q.volume = Math.round(vol);
      break;
    }
    case 'remove': {
      const index = Number(req.body?.index ?? -1);
      if (!Number.isInteger(index) || index < 0 || index >= q.tracks.length) {
        res.status(400).json({ error: 'Invalid track index.' });
        return;
      }
      q.tracks.splice(index, 1);
      if (q.currentIndex >= q.tracks.length) {
        q.currentIndex = Math.max(0, q.tracks.length - 1);
      }
      break;
    }
    default:
      res.status(400).json({ error: 'Unsupported music queue action.' });
      return;
  }

  const saved = saveMusicQueue(q);
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'music',
    action: `music_${action}`,
    details: `Queue length: ${saved.tracks.length}, loop: ${saved.loopMode}, vol: ${saved.volume}%`,
  });
  res.json({ musicQueue: saved });
});

apiRouter.put('/guilds/:guildId/temp-voice/config', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const b = req.body ?? {};
  const userLimit = Number(b.userLimit ?? 0);
  if (!Number.isInteger(userLimit) || userLimit < 0 || userLimit > 99) {
    res.status(400).json({ error: 'User limit must be between 0 (unlimited) and 99.' });
    return;
  }
  const nameTemplate = typeof b.nameTemplate === 'string' && b.nameTemplate.trim() ? b.nameTemplate.trim().slice(0, 64) : "{user}'s VC";
  const tempVoiceConfig = saveTempVoiceConfig(guildId, {
    enabled: Boolean(b.enabled),
    lobbyChannelId: typeof b.lobbyChannelId === 'string' ? b.lobbyChannelId.trim().slice(0, 32) : '',
    categoryId: typeof b.categoryId === 'string' ? b.categoryId.trim().slice(0, 32) : '',
    nameTemplate,
    userLimit,
  });
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'temp_voice',
    action: 'temp_voice_updated',
    details: `${tempVoiceConfig.enabled ? 'Enabled' : 'Disabled'} (${nameTemplate})`,
  });
  res.json({ tempVoiceConfig });
});

apiRouter.put('/guilds/:guildId/starboard/config', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const b = req.body ?? {};
  const threshold = Number(b.threshold ?? 3);
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 100) {
    res.status(400).json({ error: 'Starboard threshold must be between 1 and 100.' });
    return;
  }
  const starboardConfig = saveStarboardConfig(guildId, {
    enabled: Boolean(b.enabled),
    channelId: typeof b.channelId === 'string' ? b.channelId.trim().slice(0, 32) : '',
    threshold,
    emoji: typeof b.emoji === 'string' && b.emoji.trim() ? b.emoji.trim().slice(0, 16) : '⭐',
  });
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'starboard',
    action: 'starboard_updated',
    details: `${starboardConfig.enabled ? 'Enabled' : 'Disabled'} (${threshold}x ${starboardConfig.emoji})`,
  });
  res.json({ starboardConfig });
});

apiRouter.post('/guilds/:guildId/autoresponses', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const triggerText = typeof req.body?.triggerText === 'string' ? req.body.triggerText.trim().slice(0, 120) : '';
  const responseText = typeof req.body?.responseText === 'string' ? req.body.responseText.trim().slice(0, 1500) : '';
  const matchMode = req.body?.matchMode === 'exact' ? 'exact' : 'contains';
  if (!triggerText || !responseText) {
    res.status(400).json({ error: 'Trigger phrase and response text are required.' });
    return;
  }
  createAutoResponse({
    guildId,
    triggerText,
    responseText,
    matchMode,
    createdBy: req.discordUser!.username,
  });
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'settings',
    action: 'autoresponse_created',
    details: `Trigger "${triggerText}" (${matchMode})`,
  });
  res.status(201).json({ autoResponses: getAutoResponses(guildId) });
});

apiRouter.delete('/guilds/:guildId/autoresponses/:id', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid autoresponse ID.' });
    return;
  }
  if (!deleteAutoResponse(guildId, id)) {
    res.status(404).json({ error: 'Autoresponse not found.' });
    return;
  }
  res.json({ autoResponses: getAutoResponses(guildId) });
});

apiRouter.post('/guilds/:guildId/custom-commands', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const rawName = typeof req.body?.name === 'string' ? req.body.name.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') : '';
  const responseText = typeof req.body?.responseText === 'string' ? req.body.responseText.trim().slice(0, 1500) : '';
  const embed = Boolean(req.body?.embed);
  if (rawName.length < 2 || rawName.length > 32) {
    res.status(400).json({ error: 'Command name must be 2–32 lowercase alphanumeric characters.' });
    return;
  }
  if (!responseText) {
    res.status(400).json({ error: 'Command response text is required.' });
    return;
  }
  const customCommands = upsertCustomCommand({
    guildId,
    name: rawName,
    responseText,
    embed,
    createdBy: req.discordUser!.username,
  });
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'settings',
    action: 'custom_command_saved',
    details: rawName,
  });
  res.status(201).json({ customCommands });
});

apiRouter.delete('/guilds/:guildId/custom-commands/:id', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid custom command ID.' });
    return;
  }
  if (!deleteCustomCommand(guildId, id)) {
    res.status(404).json({ error: 'Custom command not found.' });
    return;
  }
  res.json({ customCommands: getCustomCommands(guildId) });
});

apiRouter.post('/guilds/:guildId/workflows', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
  const triggerEvent = typeof req.body?.triggerEvent === 'string' ? req.body.triggerEvent.trim().slice(0, 48) : 'member_join';
  const actionType = typeof req.body?.actionType === 'string' ? req.body.actionType.trim().slice(0, 48) : 'send_message';
  const targetChannelId = typeof req.body?.targetChannelId === 'string' ? req.body.targetChannelId.trim().slice(0, 32) : '';
  const actionPayload = typeof req.body?.actionPayload === 'string' ? req.body.actionPayload.trim().slice(0, 1000) : '';
  if (name.length < 2 || !actionPayload) {
    res.status(400).json({ error: 'Workflow name and action payload are required.' });
    return;
  }
  createWorkflow({
    guildId,
    name,
    triggerEvent,
    actionType,
    targetChannelId,
    actionPayload,
    createdBy: req.discordUser!.username,
  });
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'settings',
    action: 'workflow_created',
    details: `${name} (${triggerEvent})`,
  });
  res.status(201).json({ workflows: getWorkflows(guildId) });
});

apiRouter.patch('/guilds/:guildId/workflows/:id', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid workflow ID.' });
    return;
  }
  if (!toggleWorkflow(guildId, id, Boolean(req.body?.enabled))) {
    res.status(404).json({ error: 'Workflow not found.' });
    return;
  }
  res.json({ workflows: getWorkflows(guildId) });
});

apiRouter.delete('/guilds/:guildId/workflows/:id', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid workflow ID.' });
    return;
  }
  if (!deleteWorkflow(guildId, id)) {
    res.status(404).json({ error: 'Workflow not found.' });
    return;
  }
  res.json({ workflows: getWorkflows(guildId) });
});

apiRouter.post('/guilds/:guildId/permissions', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const commandName = typeof req.body?.commandName === 'string' ? req.body.commandName.trim().toLowerCase() : '';
  const roleId = typeof req.body?.roleId === 'string' ? req.body.roleId.trim() : '';
  const allow = req.body?.allow !== false;
  if (!REGISTERED_COMMANDS.some((c) => c.name === commandName)) {
    res.status(400).json({ error: 'Command name must match one of the 77 registered commands.' });
    return;
  }
  if (!/^\d{15,22}$/.test(roleId)) {
    res.status(400).json({ error: 'Role ID must be a valid Discord snowflake.' });
    return;
  }
  const commandPermissions = upsertCommandPermission(guildId, commandName, roleId, allow);
  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'settings',
    action: 'command_permission_saved',
    details: `/${commandName} ${allow ? 'allow' : 'deny'} role ${roleId}`,
  });
  res.status(201).json({ commandPermissions });
});

apiRouter.delete('/guilds/:guildId/permissions/:id', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid permission rule ID.' });
    return;
  }
  if (!deleteCommandPermission(guildId, id)) {
    res.status(404).json({ error: 'Permission rule not found.' });
    return;
  }
  res.json({ commandPermissions: getCommandPermissions(guildId) });
});

apiRouter.post('/guilds/:guildId/backups', requireGuildManager, (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId;
  const matchingGuild = req.discordUser!.guilds.find((g) => g.id === guildId);
  const client = getBotClient();
  const discordGuild = client?.guilds.cache.get(guildId);

  const snapshot = {
    createdAt: new Date().toISOString(),
    guildId,
    guildName: discordGuild?.name || matchingGuild?.name || guildId,
    discordStructure: discordGuild
      ? {
          memberCount: discordGuild.memberCount,
          roles: Array.from(discordGuild.roles.cache.values()).map((r) => ({ id: r.id, name: r.name, position: r.position })),
          channels: Array.from(discordGuild.channels.cache.values()).map((c) => ({ id: c.id, name: c.name, type: c.type })),
        }
      : null,
    configs: {
      settings: getGuildSettings(guildId),
      automod: getGuildAutomod(guildId),
      welcome: getGuildWelcome(guildId),
      ticketConfig: getGuildTicketConfig(guildId),
      ticketCategories: getTicketCategories(guildId),
      modConfig: getGuildModConfig(guildId),
      economyConfig: getGuildEconomyConfig(guildId),
      levelConfig: getGuildLevelConfig(guildId),
      starboardConfig: getStarboardConfig(guildId),
      tempVoiceConfig: getTempVoiceConfig(guildId),
      aiConfig: getGuildAiConfig(guildId),
      customCommands: getCustomCommands(guildId),
      autoResponses: getAutoResponses(guildId),
      workflows: getWorkflows(guildId),
    },
  };

  const backup = createServerBackupRecord({
    guildId,
    guildName: discordGuild?.name || matchingGuild?.name || guildId,
    snapshot,
    createdBy: req.discordUser!.globalName || req.discordUser!.username,
  });

  logActivity({
    guildId,
    actorId: req.discordUser!.discordId,
    actorName: req.discordUser!.username,
    category: 'settings',
    action: 'server_backup_created',
    details: `Backup snapshot saved`,
  });

  res.status(201).json({ backup, backups: getServerBackups(guildId) });
});

// Live Gemini AI execution route (server-side @google/genai, protected by Discord Auth + guild quota check)
async function handleAiPromptRequest(req: AuthenticatedRequest, res: import('express').Response) {
  const { guildId, prompt, model: requestedModel } = req.body ?? {};
  if (typeof prompt !== 'string' || prompt.trim().length < 2 || prompt.trim().length > 2000) {
    res.status(400).json({ error: 'Prompt must be between 2 and 2000 characters.' });
    return;
  }

  const globalAi = getAllGlobalSettings().ai_globally_enabled;
  if (globalAi === 'false') {
    res.status(403).json({ error: 'AI features are currently disabled globally by the bot owner.' });
    return;
  }

  let systemInstruction: string | undefined;
  let tone: string | undefined;
  let modelToUse: string | undefined;
  let validGuildId = '';

  if (typeof guildId === 'string' && /^\d{15,22}$/.test(guildId)) {
    const matching = req.discordUser!.guilds.find((g) => g.id === guildId);
    if (!matching || !hasGuildManagePermission(matching)) {
      res.status(403).json({ error: 'You do not have management access for the selected server.' });
      return;
    }
    validGuildId = guildId;
    const gate = checkGuildAiExecutionAllowed(guildId);
    if (!gate.allowed) {
      res.status(429).json({ error: gate.reason || 'AI execution is currently blocked for this server.' });
      return;
    }
    systemInstruction = gate.aiConfig.systemPrompt;
    tone = gate.aiConfig.tone;
    modelToUse = gate.modelToUse;
    if (typeof requestedModel === 'string') {
      const { planConfig } = getEffectiveGuildPlan(guildId);
      const safe = resolveSafeGeminiModel(requestedModel);
      if (planConfig.allowedModels.includes(safe)) {
        modelToUse = safe;
      }
    }
  } else if (typeof requestedModel === 'string') {
    modelToUse = resolveSafeGeminiModel(requestedModel);
  }

  try {
    const result = await generateAiReply({
      prompt: prompt.trim(),
      systemInstruction,
      tone,
      model: modelToUse,
    });

    recordAiUsage({
      guildId: validGuildId,
      userId: req.discordUser!.discordId,
      username: req.discordUser!.username,
      source: 'dashboard',
      model: result.model,
      promptChars: prompt.trim().length,
      responseChars: result.text.length,
    });

    logActivity({
      guildId: validGuildId,
      actorId: req.discordUser!.discordId,
      actorName: req.discordUser!.username,
      category: 'ai',
      action: 'ai_prompt_executed',
      details: `Model ${result.model} responded (${result.text.length} chars)`,
    });

    res.json({
      ...result,
      aiConfig: validGuildId ? getGuildAiConfig(validGuildId) : undefined,
      aiUsage: validGuildId ? getAiUsageStats(validGuildId) : undefined,
    });
  } catch (err) {
    recordAppError('gemini_ai_test', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to generate AI response.',
    });
  }
}

apiRouter.post('/ai/test', requireDiscordAuth, handleAiPromptRequest);
apiRouter.post('/ai/chat', requireDiscordAuth, handleAiPromptRequest);

// OAuth Callback route (mounted at /auth/discord/callback and /auth/discord/callback/)
export async function handleDiscordOAuthCallback(req: import('express').Request, res: import('express').Response) {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
  const oauthErrorDesc = typeof req.query.error_description === 'string' ? req.query.error_description : '';
  const fallbackTargetOrigin = resolveAllowedFrontendOrigin(undefined, req);

  if (oauthError) {
    const msg =
      oauthError === 'access_denied'
        ? 'Discord authorization was canceled (access_denied).'
        : `Discord returned OAuth error (${oauthError})${oauthErrorDesc ? `: ${oauthErrorDesc}` : ''}.`;
    recordAppError('discord_oauth_callback', msg);
    res.status(400).send(renderPopupResponse(false, undefined, msg, fallbackTargetOrigin));
    return;
  }

  if (!code || !state) {
    const msg = 'Missing authorization code or state parameter in callback URL.';
    recordAppError('discord_oauth_callback', msg);
    res.status(400).send(renderPopupResponse(false, undefined, msg, fallbackTargetOrigin));
    return;
  }

  try {
    const result = await completeDiscordOAuthCallback(code, state);
    setAuthCookie(res, 'sajilo_session', result.sessionToken, 7 * 24 * 60 * 60 * 1000, req);
    const targetOrigin = result.frontendOrigin || fallbackTargetOrigin;
    res.send(renderPopupResponse(true, result.sessionToken, undefined, targetOrigin));
  } catch (err) {
    recordAppError('discord_oauth_callback', err);
    const message = err instanceof Error ? err.message : 'Discord authentication failed.';
    res.status(400).send(renderPopupResponse(false, undefined, message, fallbackTargetOrigin));
  }
}

export function renderPopupResponse(
  success: boolean,
  sessionToken?: string,
  errorMessage?: string,
  frontendTargetOrigin?: string
): string {
  const payload = JSON.stringify(
    success
      ? { type: 'DISCORD_AUTH_SUCCESS', sessionToken }
      : { type: 'DISCORD_AUTH_ERROR', error: errorMessage || 'Authentication failed' }
  ).replace(/</g, '\\u003c');
  let safeTargetOrigin = '';
  if (frontendTargetOrigin) {
    try {
      const parsed = new URL(frontendTargetOrigin);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        safeTargetOrigin = parsed.origin;
      }
    } catch {
      safeTargetOrigin = '';
    }
  }
  const safeMsg = (errorMessage || 'Authentication complete.').replace(/[<>&"']/g, '');
  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>SAJILO Discord Auth</title></head>
  <body style="background:#090909;color:#ffffff;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
    <div style="max-width:400px;text-align:center;border:1px solid #292929;background:#111111;padding:24px;border-radius:10px;">
      <p style="margin:0 0 8px;font-weight:600;color:${success ? '#ffffff' : '#f87171'};">${success ? 'Discord Connected' : 'Authentication Failed'}</p>
      <p style="margin:0 0 16px;color:#A1A1AA;font-size:13px;line-height:1.5;">${success ? 'Session established. Returning to SAJILO Dashboard...' : safeMsg}</p>
      <button type="button" onclick="window.close()" style="background:#171717;color:#ffffff;border:1px solid #292929;padding:8px 14px;border-radius:8px;font-size:12px;cursor:pointer;">Close Window</button>
    </div>
    <script>
      (function() {
        var msg = ${payload};
        var targetOrigin = ${JSON.stringify(safeTargetOrigin)};
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            var ch = new BroadcastChannel('sajilo_oauth');
            ch.postMessage(msg);
            ch.close();
          }
        } catch (e) {}
        try {
          if (window.opener && !window.opener.closed && targetOrigin) {
            window.opener.postMessage(msg, targetOrigin);
            setTimeout(function() { window.close(); }, 220);
          } else if (msg.type === 'DISCORD_AUTH_SUCCESS') {
            setTimeout(function() { window.close(); }, 600);
          }
        } catch (e) {}
      })();
    </script>
  </body>
</html>`;
}
