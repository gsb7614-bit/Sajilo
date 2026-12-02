import { Router } from 'express';
import { HANDLED_COMMAND_NAMES } from '../bot/commandHandlers.ts';
import { REGISTERED_COMMANDS } from '../bot/commands.ts';
import {
  connectBot,
  fetchDiscordRegisteredCommands,
  getBotSnapshot,
  syncBotSlashCommands,
  updateBotPresence,
} from '../bot/discordManager.ts';
import { db } from '../db/database.ts';
import {
  assignPremiumTx,
  deletePremiumTx,
  getAiUsageStats,
  getAllGlobalSettings,
  getDatabaseStats,
  getEffectiveGuildPlan,
  getFeaturePlans,
  getGuildAiConfig,
  getGuildAutomod,
  getGuildEconomyConfig,
  getGuildFeatureSummary,
  getGuildLevelConfig,
  getGuildSettings,
  getGuildTicketConfig,
  getGuildWelcome,
  getOverviewAggregate,
  getPremiumHistory,
  getStarboardConfig,
  getTempVoiceConfig,
  logActivity,
  saveFeaturePlans,
  saveGuildAiConfig,
  saveGuildAutomod,
  saveGuildEconomyConfig,
  saveGuildLevelConfig,
  saveGuildTicketConfig,
  saveGuildWelcome,
  saveStarboardConfig,
  saveTempVoiceConfig,
  setGlobalSetting,
  updatePremiumTx,
} from '../db/repositories.ts';
import {
  type AuthenticatedRequest,
  claimFirstRunOwner,
  getDiscordAvatarUrl,
  getDiscordOAuthDiagnostics,
  getDiscordOAuthRedirectConfig,
  getOwnerAuthStatus,
  getOwnerSession,
  isDiscordOAuthConfigured,
  loginOwner,
  logoutOwnerSession,
  requireOwnerAuth,
  resetCustomDiscordRedirectUrl,
  saveCustomDiscordRedirectUrl,
  setAuthCookie,
} from '../services/auth.ts';
import { getBackendRequestOrigin } from '../services/cors.ts';
import { ALLOWED_GEMINI_MODELS, resolveSafeGeminiModel } from '../services/gemini.ts';

function buildCommandAuditPayload() {
  const bot = getBotSnapshot();
  const handledSet = new Set(HANDLED_COMMAND_NAMES);
  const missingSet = new Set(bot.missingDiscordCommands || []);
  const seen = new Set<string>();
  const duplicates: string[] = [];
  const categoryCounts: Record<string, number> = {};

  for (const cmd of REGISTERED_COMMANDS) {
    if (seen.has(cmd.name)) duplicates.push(cmd.name);
    seen.add(cmd.name);
    categoryCounts[cmd.category] = (categoryCounts[cmd.category] || 0) + 1;
  }

  const withoutHandler = REGISTERED_COMMANDS.filter((c) => !handledSet.has(c.name)).map((c) => c.name);
  const commands = REGISTERED_COMMANDS.map((cmd) => ({
    ...cmd,
    hasHandler: handledSet.has(cmd.name),
    registeredWithDiscord: bot.discordGlobalCommandsCount !== null ? !missingSet.has(cmd.name) : null,
  }));

  return {
    localCount: REGISTERED_COMMANDS.length,
    totalHandled: HANDLED_COMMAND_NAMES.length,
    duplicates,
    withoutHandler,
    discordGlobalCommandsCount: bot.discordGlobalCommandsCount,
    missingDiscordCommands: bot.missingDiscordCommands,
    categoryCounts,
    commands,
  };
}

function buildMergedGuildDirectory() {
  const bot = getBotSnapshot();
  const botMap = new Map(bot.guilds.map((g) => [g.id, g]));
  const dbSettings = db
    .prepare(`SELECT guild_id, guild_name, prefix, locale, updated_at FROM guild_settings ORDER BY updated_at DESC`)
    .all() as Array<{ guild_id: string; guild_name: string; prefix: string; locale: string; updated_at: string }>;
  const dbAi = db
    .prepare(`SELECT guild_id FROM guild_ai_configs`)
    .all() as Array<{ guild_id: string }>;

  const ids = new Set<string>([
    ...bot.guilds.map((g) => g.id),
    ...dbSettings.map((g) => g.guild_id),
    ...dbAi.map((g) => g.guild_id),
  ]);

  const settingsMap = new Map(dbSettings.map((s) => [s.guild_id, s]));

  return Array.from(ids).map((guildId) => {
    const botGuild = botMap.get(guildId);
    const dbGuild = settingsMap.get(guildId);
    const effPlan = getEffectiveGuildPlan(guildId);
    const aiConfig = getGuildAiConfig(guildId);
    const featureSummary = getGuildFeatureSummary(guildId);
    const lastLog = db
      .prepare(`SELECT created_at, action FROM activity_logs WHERE guild_id = ? ORDER BY id DESC LIMIT 1`)
      .get(guildId) as { created_at: string; action: string } | undefined;

    return {
      guildId,
      guildName: botGuild?.name || dbGuild?.guild_name || `Server ${guildId}`,
      iconUrl: botGuild?.iconUrl ?? null,
      memberCount: botGuild?.memberCount ?? null,
      botPresent: bot.isConnected ? Boolean(botGuild) : null,
      prefix: dbGuild?.prefix || '!',
      locale: dbGuild?.locale || 'en',
      planTier: effPlan.tier,
      isPremium: effPlan.isPremium,
      subscription: effPlan.subscription,
      aiConfig,
      featureSummary,
      lastActivityAt: lastLog?.created_at ?? dbGuild?.updated_at ?? null,
      lastAction: lastLog?.action ?? null,
    };
  });
}

export const ownerRouter = Router();

// Public owner auth status check
ownerRouter.get('/status', (req, res) => {
  const status = getOwnerAuthStatus();
  const session = getOwnerSession(req);
  res.json({
    ...status,
    authenticated: Boolean(session),
    ownerUsername: session?.username ?? null,
  });
});

// First-run owner claim (locked permanently once claimed or when env credentials exist)
ownerRouter.post('/claim', (req, res) => {
  try {
    const { username, password } = req.body ?? {};
    const result = claimFirstRunOwner(String(username || ''), String(password || ''));
    setAuthCookie(res, 'sajilo_owner_session', result.sessionToken, 12 * 60 * 60 * 1000, req);
    res.status(201).json({
      ok: true,
      username: result.username,
      sessionToken: result.sessionToken,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to claim owner credentials.' });
  }
});

// Owner login
ownerRouter.post('/login', (req, res) => {
  try {
    const { username, password } = req.body ?? {};
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const result = loginOwner(String(username || ''), String(password || ''), clientIp);
    setAuthCookie(res, 'sajilo_owner_session', result.sessionToken, 12 * 60 * 60 * 1000, req);
    res.json({
      ok: true,
      username: result.username,
      sessionToken: result.sessionToken,
    });
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'Invalid credentials.' });
  }
});

ownerRouter.post('/logout', (req, res) => {
  logoutOwnerSession(req, res);
  res.json({ ok: true });
});

// All routes below require authenticated Owner session
ownerRouter.use(requireOwnerAuth);

ownerRouter.get('/overview', (req: AuthenticatedRequest, res) => {
  const bot = getBotSnapshot();
  const dbStats = getDatabaseStats();
  const globalSettings = getAllGlobalSettings();
  const backendOrigin = getBackendRequestOrigin(req) ?? undefined;
  const oauthConfig = getDiscordOAuthRedirectConfig(backendOrigin);
  const oauthDiagnostics = getDiscordOAuthDiagnostics(backendOrigin, bot.botUser?.id ?? null);
  const mem = process.memoryUsage();

  const users = db
    .prepare(`SELECT discord_id, username, global_name, avatar, email, is_banned, last_login_at, created_at FROM users ORDER BY last_login_at DESC`)
    .all()
    .map((u: any) => ({
      ...u,
      is_banned: Boolean(u.is_banned),
      avatarUrl: getDiscordAvatarUrl(u.discord_id, u.avatar),
    }));

  const premiumSubscriptions = db
    .prepare(`SELECT * FROM premium_subscriptions ORDER BY id DESC`)
    .all();

  const announcements = db
    .prepare(`SELECT * FROM announcements ORDER BY id DESC LIMIT 50`)
    .all();

  const appErrors = db
    .prepare(`SELECT * FROM app_errors ORDER BY id DESC LIMIT 100`)
    .all();

  const supportRequests = db
    .prepare(`SELECT * FROM support_requests ORDER BY id DESC LIMIT 100`)
    .all();

  const configuredGuilds = db
    .prepare(`SELECT guild_id, guild_name, prefix, locale, updated_at FROM guild_settings ORDER BY updated_at DESC`)
    .all();

  const recentAuditLogs = db
    .prepare(`SELECT * FROM activity_logs ORDER BY id DESC LIMIT 100`)
    .all();

  const envPresence = {
    discordBotToken: Boolean((process.env.DISCORD_BOT_TOKEN || process.env.DISCORD_TOKEN || '').trim()),
    discordClientId: Boolean((process.env.DISCORD_CLIENT_ID || process.env.DISCORD_APPLICATION_ID || '').trim()),
    discordClientSecret: isDiscordOAuthConfigured(),
    geminiApiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    ownerPasswordConfigured: getOwnerAuthStatus().configured,
    appUrlConfigured: Boolean((process.env.APP_URL || '').trim()),
  };

  res.json({
    bot,
    dbStats,
    overviewAggregate: getOverviewAggregate(),
    totalBotMembers: bot.guilds.reduce((acc, g) => acc + (g.memberCount || 0), 0),
    globalSettings,
    oauthConfig,
    oauthDiagnostics,
    envPresence,
    systemHealth: {
      nodeVersion: process.version,
      platform: process.platform,
      uptimeSeconds: Math.floor(process.uptime()),
      rssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
      heapTotalMb: Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10,
    },
    users,
    premiumSubscriptions,
    premiumHistory: getPremiumHistory(100),
    featurePlans: getFeaturePlans(),
    aiAdminGuilds: buildMergedGuildDirectory(),
    aiUsageGlobal: getAiUsageStats(),
    allowedGeminiModels: ALLOWED_GEMINI_MODELS,
    commandAudit: buildCommandAuditPayload(),
    recentAuditLogs,
    announcements,
    appErrors,
    supportRequests,
    configuredGuilds,
  });
});

// Authentication & Discord OAuth2 Redirect URL Settings
ownerRouter.get('/auth-settings', (req: AuthenticatedRequest, res) => {
  const backendOrigin = getBackendRequestOrigin(req) ?? undefined;
  const bot = getBotSnapshot();
  res.json({
    oauthConfig: getDiscordOAuthRedirectConfig(backendOrigin),
    oauthDiagnostics: getDiscordOAuthDiagnostics(backendOrigin, bot.botUser?.id ?? null),
  });
});

ownerRouter.put('/auth-settings', (req: AuthenticatedRequest, res) => {
  try {
    const rawUrl = typeof req.body?.redirectUrl === 'string' ? req.body.redirectUrl : '';
    const backendOrigin = getBackendRequestOrigin(req) ?? undefined;
    const oauthConfig = saveCustomDiscordRedirectUrl(rawUrl, backendOrigin);

    logActivity({
      actorId: 'owner',
      actorName: req.ownerUser!.username,
      category: 'owner',
      action: 'oauth_redirect_updated',
      details: `Updated Discord OAuth2 redirect URL to ${oauthConfig.redirectUrl}`,
    });

    res.json({ ok: true, oauthConfig, globalSettings: getAllGlobalSettings() });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Invalid Discord OAuth2 Redirect URL.',
    });
  }
});

ownerRouter.post('/auth-settings/reset', (req: AuthenticatedRequest, res) => {
  const backendOrigin = getBackendRequestOrigin(req) ?? undefined;
  const oauthConfig = resetCustomDiscordRedirectUrl(backendOrigin);

  logActivity({
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'owner',
    action: 'oauth_redirect_restored',
    details: `Restored default Discord OAuth2 redirect URL (${oauthConfig.redirectUrl})`,
  });

  res.json({ ok: true, oauthConfig, globalSettings: getAllGlobalSettings() });
});

// Manage dashboard users (ban/unban + revoke active sessions)
ownerRouter.patch('/users/:discordId', (req: AuthenticatedRequest, res) => {
  const discordId = req.params.discordId;
  const isBanned = Boolean(req.body?.isBanned);
  const result = db.prepare(`UPDATE users SET is_banned = ? WHERE discord_id = ?`).run(isBanned ? 1 : 0, discordId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (isBanned) {
    db.prepare(`DELETE FROM sessions WHERE discord_id = ?`).run(discordId);
  }
  logActivity({
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'owner',
    action: isBanned ? 'user_suspended' : 'user_restored',
    details: `Discord ID ${discordId}`,
  });
  res.json({ ok: true });
});

// Manage premium subscriptions (searchable guilds, transactional assign/update/delete, full audit history)
ownerRouter.get('/premium/search-guilds', (req: AuthenticatedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const all = buildMergedGuildDirectory();
  const filtered = q
    ? all.filter((g) => g.guildName.toLowerCase().includes(q) || g.guildId.includes(q))
    : all;
  res.json({ guilds: filtered.slice(0, 50) });
});

ownerRouter.get('/premium/history', (_req: AuthenticatedRequest, res) => {
  res.json({ history: getPremiumHistory(150) });
});

ownerRouter.post('/premium', (req: AuthenticatedRequest, res) => {
  const { targetType, targetId, targetName, plan, status, expiresAt, durationDays, lifetime, notes } = req.body ?? {};
  if (targetType !== 'guild' && targetType !== 'user') {
    res.status(400).json({ error: 'Target type must be "guild" or "user".' });
    return;
  }
  if (typeof targetId !== 'string' || !/^\d{15,22}$/.test(targetId.trim())) {
    res.status(400).json({ error: 'Target Discord ID must be a valid 15-22 digit snowflake.' });
    return;
  }
  if (typeof targetName !== 'string' || targetName.trim().length < 1 || targetName.trim().length > 100) {
    res.status(400).json({ error: 'Target name is required.' });
    return;
  }
  const allowedPlans = ['pro', 'enterprise'] as const;
  const allowedStatuses = ['active', 'canceled', 'expired'] as const;
  if (!allowedPlans.includes(plan)) {
    res.status(400).json({ error: 'Plan must be "pro" or "enterprise".' });
    return;
  }
  const cleanStatus: 'active' | 'canceled' | 'expired' = allowedStatuses.includes(status) ? status : 'active';

  let resolvedExpiresAt: string | null = null;
  if (!lifetime) {
    if (typeof durationDays === 'number' && Number.isFinite(durationDays) && durationDays > 0) {
      resolvedExpiresAt = new Date(Date.now() + Math.min(durationDays, 3650) * 86_400_000).toISOString();
    } else if (typeof expiresAt === 'string' && expiresAt.trim()) {
      const parsed = Date.parse(expiresAt.trim());
      if (Number.isNaN(parsed)) {
        res.status(400).json({ error: 'Invalid expiration date format.' });
        return;
      }
      resolvedExpiresAt = new Date(parsed).toISOString();
    }
  }

  const subscription = assignPremiumTx({
    targetType,
    targetId: targetId.trim(),
    targetName: targetName.trim(),
    plan,
    status: cleanStatus,
    expiresAt: resolvedExpiresAt,
    assignedBy: req.ownerUser!.username,
    notes: typeof notes === 'string' ? notes.trim().slice(0, 300) : '',
  });

  logActivity({
    guildId: targetType === 'guild' ? targetId.trim() : '',
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'premium',
    action: 'premium_assigned',
    details: `${plan.toUpperCase()} (${cleanStatus}) assigned to ${targetName.trim()}${resolvedExpiresAt ? ` until ${resolvedExpiresAt.slice(0, 10)}` : ' (Lifetime)'}`,
  });

  res.status(201).json({ subscription, history: getPremiumHistory(100) });
});

ownerRouter.patch('/premium/:id', (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid subscription ID.' });
    return;
  }
  const b = req.body ?? {};
  const status = b.status !== undefined ? (['active', 'canceled', 'expired'].includes(b.status) ? b.status : null) : undefined;
  if (status === null) {
    res.status(400).json({ error: 'Invalid subscription status.' });
    return;
  }
  const plan = b.plan !== undefined ? (['pro', 'enterprise'].includes(b.plan) ? b.plan : null) : undefined;
  if (plan === null) {
    res.status(400).json({ error: 'Plan must be "pro" or "enterprise".' });
    return;
  }
  const extendDays = b.extendDays !== undefined ? Number(b.extendDays) : undefined;
  if (extendDays !== undefined && (!Number.isFinite(extendDays) || extendDays <= 0 || extendDays > 3650)) {
    res.status(400).json({ error: 'Extend days must be between 1 and 3650.' });
    return;
  }
  let expiresAt = b.expiresAt;
  if (typeof expiresAt === 'string' && expiresAt.trim()) {
    const parsed = Date.parse(expiresAt.trim());
    if (Number.isNaN(parsed)) {
      res.status(400).json({ error: 'Invalid expiration date format.' });
      return;
    }
    expiresAt = new Date(parsed).toISOString();
  } else if (expiresAt === '') {
    expiresAt = null;
  }

  const subscription = updatePremiumTx(id, {
    status,
    plan,
    expiresAt,
    extendDays,
    lifetime: Boolean(b.lifetime),
    notes: typeof b.notes === 'string' ? b.notes.trim().slice(0, 300) : undefined,
    actor: req.ownerUser!.username,
  });

  if (!subscription) {
    res.status(404).json({ error: 'Subscription not found.' });
    return;
  }

  logActivity({
    guildId: (subscription as any).target_type === 'guild' ? (subscription as any).target_id : '',
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'premium',
    action: 'premium_updated',
    details: `Subscription #${id} updated (${(subscription as any).plan.toUpperCase()} / ${(subscription as any).status})`,
  });
  res.json({ ok: true, subscription, history: getPremiumHistory(100) });
});

ownerRouter.delete('/premium/:id', (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid subscription ID.' });
    return;
  }
  if (!deletePremiumTx(id, req.ownerUser!.username)) {
    res.status(404).json({ error: 'Subscription not found.' });
    return;
  }
  logActivity({
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'premium',
    action: 'premium_deleted',
    details: `Deleted subscription #${id}`,
  });
  res.json({ ok: true, history: getPremiumHistory(100) });
});

// Owner AI Admin Control Center
ownerRouter.get('/ai-admin', (_req: AuthenticatedRequest, res) => {
  res.json({
    guilds: buildMergedGuildDirectory(),
    aiUsageGlobal: getAiUsageStats(),
    allowedModels: ALLOWED_GEMINI_MODELS,
    globalAiEnabled: getAllGlobalSettings().ai_globally_enabled !== 'false',
  });
});

ownerRouter.put('/ai-admin/:guildId', (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId.trim();
  if (!/^\d{15,22}$/.test(guildId)) {
    res.status(400).json({ error: 'Invalid Discord guild ID.' });
    return;
  }
  const existing = getGuildAiConfig(guildId);
  const b = req.body ?? {};
  const dailyLimit = b.dailyLimit !== undefined ? Number(b.dailyLimit) : existing.dailyLimit;
  if (!Number.isFinite(dailyLimit) || dailyLimit < 1 || dailyLimit > 50000) {
    res.status(400).json({ error: 'Daily AI limit must be between 1 and 50,000.' });
    return;
  }

  const updated = saveGuildAiConfig(guildId, {
    enabled: b.enabled !== undefined ? Boolean(b.enabled) : existing.enabled,
    channelId: typeof b.channelId === 'string' ? b.channelId.trim().slice(0, 32) : existing.channelId,
    systemPrompt:
      typeof b.systemPrompt === 'string' && b.systemPrompt.trim()
        ? b.systemPrompt.trim().slice(0, 1500)
        : existing.systemPrompt,
    tone: ['professional', 'concise', 'friendly', 'technical'].includes(b.tone) ? b.tone : existing.tone,
    modAssist: b.modAssist !== undefined ? Boolean(b.modAssist) : existing.modAssist,
    adminEnabled: b.adminEnabled !== undefined ? Boolean(b.adminEnabled) : existing.adminEnabled,
    allowedModel: typeof b.allowedModel === 'string' ? resolveSafeGeminiModel(b.allowedModel) : existing.allowedModel,
    dailyLimit: Math.round(dailyLimit),
  });

  logActivity({
    guildId,
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'owner',
    action: 'owner_ai_admin_updated',
    details: `Guild ${guildId}: adminEnabled=${updated.adminEnabled}, enabled=${updated.enabled}, model=${updated.allowedModel}, limit=${updated.dailyLimit}/d`,
  });

  res.json({ aiConfig: updated, guilds: buildMergedGuildDirectory() });
});

// Owner Feature Plans Matrix
ownerRouter.get('/plans', (_req: AuthenticatedRequest, res) => {
  res.json({ plans: getFeaturePlans(), allowedModels: ALLOWED_GEMINI_MODELS });
});

ownerRouter.put('/plans', (req: AuthenticatedRequest, res) => {
  const bodyPlans = req.body?.plans;
  if (!bodyPlans || typeof bodyPlans !== 'object') {
    res.status(400).json({ error: 'Missing plans payload.' });
    return;
  }
  const saved = saveFeaturePlans(bodyPlans);
  logActivity({
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'owner',
    action: 'feature_plans_updated',
    details: 'Updated Standard / Pro / Enterprise plan entitlements',
  });
  res.json({ plans: saved });
});

// Owner Server Management & Safe Feature Toggling
ownerRouter.get('/servers', (req: AuthenticatedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const all = buildMergedGuildDirectory();
  const filtered = q
    ? all.filter((g) => g.guildName.toLowerCase().includes(q) || g.guildId.includes(q))
    : all;
  res.json({ servers: filtered, totalCount: all.length });
});

ownerRouter.patch('/servers/:guildId/features', (req: AuthenticatedRequest, res) => {
  const guildId = req.params.guildId.trim();
  if (!/^\d{15,22}$/.test(guildId)) {
    res.status(400).json({ error: 'Invalid Discord guild ID.' });
    return;
  }
  const b = req.body ?? {};
  // Ensure guild_settings row exists
  getGuildSettings(guildId);

  if (typeof b.automod === 'boolean') {
    const cur = getGuildAutomod(guildId);
    saveGuildAutomod(guildId, { ...cur, enabled: b.automod });
  }
  if (typeof b.welcome === 'boolean' || typeof b.goodbye === 'boolean') {
    const cur = getGuildWelcome(guildId);
    saveGuildWelcome(guildId, {
      ...cur,
      welcomeEnabled: typeof b.welcome === 'boolean' ? b.welcome : cur.welcomeEnabled,
      leaveEnabled: typeof b.goodbye === 'boolean' ? b.goodbye : cur.leaveEnabled,
    });
  }
  if (typeof b.economy === 'boolean') {
    const cur = getGuildEconomyConfig(guildId);
    saveGuildEconomyConfig(guildId, { ...cur, enabled: b.economy });
  }
  if (typeof b.leveling === 'boolean') {
    const cur = getGuildLevelConfig(guildId);
    saveGuildLevelConfig(guildId, { ...cur, enabled: b.leveling });
  }
  if (typeof b.tickets === 'boolean') {
    const cur = getGuildTicketConfig(guildId);
    saveGuildTicketConfig(guildId, { ...cur, enabled: b.tickets });
  }
  if (typeof b.starboard === 'boolean') {
    const cur = getStarboardConfig(guildId);
    saveStarboardConfig(guildId, { ...cur, enabled: b.starboard });
  }
  if (typeof b.tempVoice === 'boolean') {
    const cur = getTempVoiceConfig(guildId);
    saveTempVoiceConfig(guildId, { ...cur, enabled: b.tempVoice });
  }
  if (typeof b.aiChat === 'boolean' || typeof b.aiAdmin === 'boolean') {
    const cur = getGuildAiConfig(guildId);
    saveGuildAiConfig(guildId, {
      ...cur,
      enabled: typeof b.aiChat === 'boolean' ? b.aiChat : cur.enabled,
      adminEnabled: typeof b.aiAdmin === 'boolean' ? b.aiAdmin : cur.adminEnabled,
    });
  }

  logActivity({
    guildId,
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'owner',
    action: 'server_features_toggled',
    details: `Updated feature toggles for guild ${guildId}`,
  });

  res.json({
    ok: true,
    featureSummary: getGuildFeatureSummary(guildId),
    servers: buildMergedGuildDirectory(),
  });
});

// Owner 77-Command Audit & System Audit Logs
ownerRouter.get('/commands', (_req: AuthenticatedRequest, res) => {
  res.json(buildCommandAuditPayload());
});

ownerRouter.get('/audit-logs', (req: AuthenticatedRequest, res) => {
  const category = typeof req.query.category === 'string' && req.query.category !== 'all' ? req.query.category.trim() : '';
  const guildId = typeof req.query.guildId === 'string' && /^\d{15,22}$/.test(req.query.guildId) ? req.query.guildId.trim() : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  const where: string[] = [];
  const args: unknown[] = [];
  if (category) {
    where.push('category = ?');
    args.push(category);
  }
  if (guildId) {
    where.push('guild_id = ?');
    args.push(guildId);
  }
  if (q) {
    where.push('(action LIKE ? OR details LIKE ? OR actor_name LIKE ?)');
    args.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const logs = db.prepare(`SELECT * FROM activity_logs ${clause} ORDER BY id DESC LIMIT 150`).all(...args);
  res.json({ logs });
});

// Global bot settings
ownerRouter.put('/settings', (req: AuthenticatedRequest, res) => {
  const { bot_prefix, bot_status_text, maintenance_mode, ai_globally_enabled } = req.body ?? {};
  if (typeof bot_prefix === 'string' && bot_prefix.trim().length >= 1 && bot_prefix.trim().length <= 5) {
    setGlobalSetting('bot_prefix', bot_prefix.trim());
  }
  if (typeof bot_status_text === 'string' && bot_status_text.trim().length <= 128) {
    const cleanText = bot_status_text.trim() || 'SAJILO Control Plane';
    setGlobalSetting('bot_status_text', cleanText);
    updateBotPresence(cleanText);
  }
  if (typeof maintenance_mode === 'boolean' || maintenance_mode === 'true' || maintenance_mode === 'false') {
    setGlobalSetting('maintenance_mode', String(maintenance_mode === true || maintenance_mode === 'true'));
  }
  if (typeof ai_globally_enabled === 'boolean' || ai_globally_enabled === 'true' || ai_globally_enabled === 'false') {
    setGlobalSetting('ai_globally_enabled', String(ai_globally_enabled === true || ai_globally_enabled === 'true'));
  }

  logActivity({
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'owner',
    action: 'global_settings_updated',
    details: 'Updated global bot configuration',
  });

  res.json({ globalSettings: getAllGlobalSettings() });
});

// Global announcements
ownerRouter.post('/announcements', (req: AuthenticatedRequest, res) => {
  const { title, body, severity } = req.body ?? {};
  if (typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 140) {
    res.status(400).json({ error: 'Title must be between 3 and 140 characters.' });
    return;
  }
  if (typeof body !== 'string' || body.trim().length < 5 || body.trim().length > 2000) {
    res.status(400).json({ error: 'Announcement body must be between 5 and 2000 characters.' });
    return;
  }
  const cleanSeverity = ['info', 'warning', 'critical'].includes(severity) ? severity : 'info';
  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO announcements (title, body, severity, published_by, active, created_at)
    VALUES (?, ?, ?, ?, 1, ?)
  `).run(title.trim(), body.trim(), cleanSeverity, req.ownerUser!.username, now);

  logActivity({
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'owner',
    action: 'announcement_published',
    details: title.trim(),
  });

  const announcement = db.prepare(`SELECT * FROM announcements WHERE id = ?`).get(result.lastInsertRowid);
  res.status(201).json({ announcement });
});

ownerRouter.patch('/announcements/:id', (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const active = Boolean(req.body?.active);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid announcement ID.' });
    return;
  }
  const result = db.prepare(`UPDATE announcements SET active = ? WHERE id = ?`).run(active ? 1 : 0, id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Announcement not found.' });
    return;
  }
  res.json({ ok: true });
});

// Resolve application errors
ownerRouter.patch('/errors/:id/resolve', (_req: AuthenticatedRequest, res) => {
  const id = Number(_req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid error ID.' });
    return;
  }
  db.prepare(`UPDATE app_errors SET resolved = 1 WHERE id = ?`).run(id);
  res.json({ ok: true });
});

ownerRouter.patch('/support/:id', (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status === 'resolved' ? 'resolved' : 'open';
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid support request ID.' });
    return;
  }
  db.prepare(`UPDATE support_requests SET status = ? WHERE id = ?`).run(status, id);
  res.json({ ok: true });
});

// Bot connection & slash command sync controls
ownerRouter.post('/bot/reconnect', async (req: AuthenticatedRequest, res) => {
  logActivity({
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'bot',
    action: 'bot_reconnect_requested',
    details: 'Owner initiated Discord gateway reconnect',
  });
  const result = await connectBot();
  res.json({ ...result, bot: getBotSnapshot() });
});

ownerRouter.get('/bot/commands-status', async (req: AuthenticatedRequest, res) => {
  const guildId = typeof req.query.guildId === 'string' ? req.query.guildId.trim() : undefined;
  const globalRes = await fetchDiscordRegisteredCommands();
  const guildRes = guildId ? await fetchDiscordRegisteredCommands(guildId) : null;
  const localNames = REGISTERED_COMMANDS.map((c) => c.name);
  const remoteSet = new Set(globalRes.commands.map((c) => c.name));
  res.json({
    localCount: localNames.length,
    global: globalRes,
    guild: guildRes,
    missingGlobal: localNames.filter((n) => !remoteSet.has(n)),
  });
});

ownerRouter.post('/bot/sync-commands', async (req: AuthenticatedRequest, res) => {
  const scope = req.body?.scope === 'guild' ? 'guild' : 'global';
  const guildId = typeof req.body?.guildId === 'string' ? req.body.guildId.trim() : undefined;
  logActivity({
    actorId: 'owner',
    actorName: req.ownerUser!.username,
    category: 'bot',
    action: 'slash_commands_sync',
    details: `Owner initiated Discord ${scope} slash command registration${guildId ? ` (${guildId})` : ''}`,
  });
  const result = await syncBotSlashCommands({ scope, guildId });
  res.status(result.ok ? 200 : 400).json({ ...result, bot: getBotSnapshot() });
});
