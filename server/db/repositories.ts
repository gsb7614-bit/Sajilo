import { db, getDatabasePath } from './database.ts';
import fs from 'node:fs';

export interface DbUser {
  discord_id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
  email: string | null;
  is_banned: number;
  last_login_at: string;
  created_at: string;
}

export interface DbSession {
  token: string;
  discord_id: string;
  access_token: string;
  guilds_json: string;
  guilds_fetched_at: string;
  expires_at: string;
  created_at: string;
}

export function logBotConnection(level: 'info' | 'warn' | 'error', event: string, message: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO bot_connection_logs (level, event, message, created_at)
    VALUES (?, ?, ?, ?)
  `).run(level, event, message.slice(0, 1000), now);
}

export function getBotConnectionLogs(limit = 50) {
  return db.prepare(`
    SELECT id, level, event, message, created_at
    FROM bot_connection_logs
    ORDER BY id DESC
    LIMIT ?
  `).all(limit);
}

export function recordAppError(source: string, err: unknown): void {
  const now = new Date().toISOString();
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error && err.stack ? err.stack : '';
  try {
    db.prepare(`
      INSERT INTO app_errors (source, message, stack, resolved, created_at)
      VALUES (?, ?, ?, 0, ?)
    `).run(source.slice(0, 120), message.slice(0, 2000), stack.slice(0, 4000), now);
  } catch (dbErr) {
    console.error('Failed to record app error:', dbErr);
  }
}

export function logActivity(params: {
  guildId?: string;
  actorId?: string;
  actorName?: string;
  category: string;
  action: string;
  details?: string;
}): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO activity_logs (guild_id, actor_id, actor_name, category, action, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.guildId ?? '',
    params.actorId ?? '',
    params.actorName ?? '',
    params.category,
    params.action,
    (params.details ?? '').slice(0, 1000),
    now
  );
}

export function upsertDiscordUser(user: {
  discordId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
  email?: string | null;
}): DbUser {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO users (discord_id, username, global_name, avatar, email, is_banned, last_login_at, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?, ?)
    ON CONFLICT(discord_id) DO UPDATE SET
      username = excluded.username,
      global_name = excluded.global_name,
      avatar = excluded.avatar,
      email = COALESCE(excluded.email, users.email),
      last_login_at = excluded.last_login_at
  `).run(user.discordId, user.username, user.globalName, user.avatar, user.email ?? null, now, now);

  return db.prepare(`SELECT * FROM users WHERE discord_id = ?`).get(user.discordId) as DbUser;
}

export function createDiscordSession(params: {
  token: string;
  discordId: string;
  accessToken: string;
  guildsJson: string;
  expiresAt: string;
}): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO sessions (token, discord_id, access_token, guilds_json, guilds_fetched_at, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(params.token, params.discordId, params.accessToken, params.guildsJson, now, params.expiresAt, now);
}

export function getDiscordSessionWithUser(token: string) {
  const now = new Date().toISOString();
  const row = db.prepare(`
    SELECT s.*, u.username, u.global_name, u.avatar, u.email, u.is_banned, u.last_login_at, u.created_at AS user_created_at
    FROM sessions s
    JOIN users u ON u.discord_id = s.discord_id
    WHERE s.token = ? AND s.expires_at > ?
  `).get(token, now) as (DbSession & {
    username: string;
    global_name: string | null;
    avatar: string | null;
    email: string | null;
    is_banned: number;
    last_login_at: string;
    user_created_at: string;
  }) | undefined;
  return row ?? null;
}

export function updateSessionGuilds(token: string, guildsJson: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE sessions SET guilds_json = ?, guilds_fetched_at = ? WHERE token = ?
  `).run(guildsJson, now, token);
}

export function deleteDiscordSession(token: string): void {
  db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
}

export function getGuildSettings(guildId: string) {
  let row = db.prepare(`SELECT * FROM guild_settings WHERE guild_id = ?`).get(guildId) as any;
  if (!row) {
    const now = new Date().toISOString();
    const globalPrefix = getGlobalSetting('bot_prefix') || '!';
    db.prepare(`
      INSERT OR IGNORE INTO guild_settings (guild_id, guild_name, prefix, locale, mod_log_channel, mute_role_id, disabled_commands_json, updated_at)
      VALUES (?, '', ?, 'en', '', '', '[]', ?)
    `).run(guildId, globalPrefix, now);
    row = db.prepare(`SELECT * FROM guild_settings WHERE guild_id = ?`).get(guildId);
  }
  return {
    guildId: row.guild_id as string,
    guildName: row.guild_name as string,
    prefix: row.prefix as string,
    locale: row.locale as string,
    modLogChannel: row.mod_log_channel as string,
    muteRoleId: row.mute_role_id as string,
    disabledCommands: JSON.parse(row.disabled_commands_json || '[]') as string[],
    updatedAt: row.updated_at as string,
  };
}

export function saveGuildSettings(guildId: string, data: {
  guildName?: string;
  prefix: string;
  locale: string;
  modLogChannel: string;
  muteRoleId: string;
  disabledCommands: string[];
}) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO guild_settings (guild_id, guild_name, prefix, locale, mod_log_channel, mute_role_id, disabled_commands_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      guild_name = CASE WHEN excluded.guild_name != '' THEN excluded.guild_name ELSE guild_settings.guild_name END,
      prefix = excluded.prefix,
      locale = excluded.locale,
      mod_log_channel = excluded.mod_log_channel,
      mute_role_id = excluded.mute_role_id,
      disabled_commands_json = excluded.disabled_commands_json,
      updated_at = excluded.updated_at
  `).run(
    guildId,
    data.guildName ?? '',
    data.prefix,
    data.locale,
    data.modLogChannel,
    data.muteRoleId,
    JSON.stringify(data.disabledCommands),
    now
  );
  return getGuildSettings(guildId);
}

export function getGuildAutomod(guildId: string) {
  let row = db.prepare(`SELECT * FROM guild_automod WHERE guild_id = ?`).get(guildId) as any;
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT OR IGNORE INTO guild_automod (guild_id, updated_at) VALUES (?, ?)
    `).run(guildId, now);
    row = db.prepare(`SELECT * FROM guild_automod WHERE guild_id = ?`).get(guildId);
  }
  return {
    guildId: row.guild_id as string,
    enabled: Boolean(row.enabled),
    antiSpam: Boolean(row.anti_spam),
    antiLinks: Boolean(row.anti_links),
    antiInvites: Boolean(row.anti_invites),
    capsFilter: Boolean(row.caps_filter),
    capsThreshold: row.caps_threshold as number,
    bannedWords: JSON.parse(row.banned_words_json || '[]') as string[],
    action: row.action as string,
    updatedAt: row.updated_at as string,
  };
}

export function saveGuildAutomod(guildId: string, data: {
  enabled: boolean;
  antiSpam: boolean;
  antiLinks: boolean;
  antiInvites: boolean;
  capsFilter: boolean;
  capsThreshold: number;
  bannedWords: string[];
  action: string;
}) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO guild_automod (guild_id, enabled, anti_spam, anti_links, anti_invites, caps_filter, caps_threshold, banned_words_json, action, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      enabled = excluded.enabled,
      anti_spam = excluded.anti_spam,
      anti_links = excluded.anti_links,
      anti_invites = excluded.anti_invites,
      caps_filter = excluded.caps_filter,
      caps_threshold = excluded.caps_threshold,
      banned_words_json = excluded.banned_words_json,
      action = excluded.action,
      updated_at = excluded.updated_at
  `).run(
    guildId,
    data.enabled ? 1 : 0,
    data.antiSpam ? 1 : 0,
    data.antiLinks ? 1 : 0,
    data.antiInvites ? 1 : 0,
    data.capsFilter ? 1 : 0,
    data.capsThreshold,
    JSON.stringify(data.bannedWords),
    data.action,
    now
  );
  return getGuildAutomod(guildId);
}

export function getGuildWelcome(guildId: string) {
  let row = db.prepare(`SELECT * FROM guild_welcome WHERE guild_id = ?`).get(guildId) as any;
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT OR IGNORE INTO guild_welcome (guild_id, updated_at) VALUES (?, ?)
    `).run(guildId, now);
    row = db.prepare(`SELECT * FROM guild_welcome WHERE guild_id = ?`).get(guildId);
  }
  return {
    guildId: row.guild_id as string,
    welcomeEnabled: Boolean(row.welcome_enabled),
    welcomeChannelId: row.welcome_channel_id as string,
    welcomeMessage: row.welcome_message as string,
    welcomeEmbed: Boolean(row.welcome_embed),
    leaveEnabled: Boolean(row.leave_enabled),
    leaveChannelId: row.leave_channel_id as string,
    leaveMessage: row.leave_message as string,
    autoRoleId: row.auto_role_id as string,
    updatedAt: row.updated_at as string,
  };
}

export function saveGuildWelcome(guildId: string, data: {
  welcomeEnabled: boolean;
  welcomeChannelId: string;
  welcomeMessage: string;
  welcomeEmbed: boolean;
  leaveEnabled: boolean;
  leaveChannelId: string;
  leaveMessage: string;
  autoRoleId: string;
}) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO guild_welcome (guild_id, welcome_enabled, welcome_channel_id, welcome_message, welcome_embed, leave_enabled, leave_channel_id, leave_message, auto_role_id, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      welcome_enabled = excluded.welcome_enabled,
      welcome_channel_id = excluded.welcome_channel_id,
      welcome_message = excluded.welcome_message,
      welcome_embed = excluded.welcome_embed,
      leave_enabled = excluded.leave_enabled,
      leave_channel_id = excluded.leave_channel_id,
      leave_message = excluded.leave_message,
      auto_role_id = excluded.auto_role_id,
      updated_at = excluded.updated_at
  `).run(
    guildId,
    data.welcomeEnabled ? 1 : 0,
    data.welcomeChannelId,
    data.welcomeMessage,
    data.welcomeEmbed ? 1 : 0,
    data.leaveEnabled ? 1 : 0,
    data.leaveChannelId,
    data.leaveMessage,
    data.autoRoleId,
    now
  );
  return getGuildWelcome(guildId);
}

export function getGuildTicketConfig(guildId: string) {
  let row = db.prepare(`SELECT * FROM guild_ticket_configs WHERE guild_id = ?`).get(guildId) as any;
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT OR IGNORE INTO guild_ticket_configs (guild_id, updated_at) VALUES (?, ?)
    `).run(guildId, now);
    row = db.prepare(`SELECT * FROM guild_ticket_configs WHERE guild_id = ?`).get(guildId);
  }
  return {
    guildId: row.guild_id as string,
    enabled: Boolean(row.enabled),
    categoryId: row.category_id as string,
    supportRoleId: row.support_role_id as string,
    transcriptChannelId: row.transcript_channel_id as string,
    panelTitle: row.panel_title as string,
    panelDescription: row.panel_description as string,
    updatedAt: row.updated_at as string,
  };
}

export function saveGuildTicketConfig(guildId: string, data: {
  enabled: boolean;
  categoryId: string;
  supportRoleId: string;
  transcriptChannelId: string;
  panelTitle: string;
  panelDescription: string;
}) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO guild_ticket_configs (guild_id, enabled, category_id, support_role_id, transcript_channel_id, panel_title, panel_description, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      enabled = excluded.enabled,
      category_id = excluded.category_id,
      support_role_id = excluded.support_role_id,
      transcript_channel_id = excluded.transcript_channel_id,
      panel_title = excluded.panel_title,
      panel_description = excluded.panel_description,
      updated_at = excluded.updated_at
  `).run(
    guildId,
    data.enabled ? 1 : 0,
    data.categoryId,
    data.supportRoleId,
    data.transcriptChannelId,
    data.panelTitle,
    data.panelDescription,
    now
  );
  return getGuildTicketConfig(guildId);
}

export function getGuildTickets(guildId: string) {
  return db.prepare(`
    SELECT * FROM tickets WHERE guild_id = ? ORDER BY id DESC LIMIT 100
  `).all(guildId);
}

export function createGuildTicket(params: {
  guildId: string;
  userId: string;
  username: string;
  subject: string;
}) {
  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO tickets (guild_id, user_id, username, subject, status, claimed_by, created_at)
    VALUES (?, ?, ?, ?, 'open', '', ?)
  `).run(params.guildId, params.userId, params.username, params.subject, now);
  return db.prepare(`SELECT * FROM tickets WHERE id = ?`).get(result.lastInsertRowid);
}

export function updateGuildTicketStatus(guildId: string, ticketId: number, status: 'open' | 'closed', actor: string) {
  const closedAt = status === 'closed' ? new Date().toISOString() : null;
  const result = db.prepare(`
    UPDATE tickets
    SET status = ?, claimed_by = CASE WHEN claimed_by = '' THEN ? ELSE claimed_by END, closed_at = ?
    WHERE id = ? AND guild_id = ?
  `).run(status, actor, closedAt, ticketId, guildId);
  return result.changes > 0;
}

export function getModerationCases(guildId: string) {
  return db.prepare(`
    SELECT * FROM moderation_cases WHERE guild_id = ? ORDER BY id DESC LIMIT 100
  `).all(guildId);
}

export function createModerationCase(params: {
  guildId: string;
  targetUserId: string;
  targetUsername: string;
  moderatorId: string;
  moderatorUsername: string;
  action: string;
  reason: string;
  duration?: string;
}) {
  const now = new Date().toISOString();
  const res = db.prepare(`
    INSERT INTO moderation_cases (guild_id, target_user_id, target_username, moderator_id, moderator_username, action, reason, duration, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.guildId,
    params.targetUserId,
    params.targetUsername,
    params.moderatorId,
    params.moderatorUsername,
    params.action,
    params.reason,
    params.duration ?? '',
    now
  );
  return db.prepare(`SELECT * FROM moderation_cases WHERE id = ?`).get(res.lastInsertRowid);
}

export function getGiveaways(guildId: string) {
  return db.prepare(`
    SELECT * FROM giveaways WHERE guild_id = ? ORDER BY id DESC LIMIT 100
  `).all(guildId);
}

export function createGiveaway(params: {
  guildId: string;
  channelId: string;
  prize: string;
  winnerCount: number;
  endsAt: string;
  createdBy: string;
}) {
  const now = new Date().toISOString();
  const res = db.prepare(`
    INSERT INTO giveaways (guild_id, channel_id, prize, winner_count, ends_at, status, entries_count, winners_json, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, 'active', 0, '[]', ?, ?)
  `).run(params.guildId, params.channelId, params.prize, params.winnerCount, params.endsAt, params.createdBy, now);
  return db.prepare(`SELECT * FROM giveaways WHERE id = ?`).get(res.lastInsertRowid);
}

export function updateGiveawayStatus(guildId: string, id: number, status: 'active' | 'ended') {
  const res = db.prepare(`UPDATE giveaways SET status = ? WHERE id = ? AND guild_id = ?`).run(status, id, guildId);
  return res.changes > 0;
}

export function getGuildEconomyConfig(guildId: string) {
  let row = db.prepare(`SELECT * FROM guild_economy_configs WHERE guild_id = ?`).get(guildId) as any;
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(`INSERT OR IGNORE INTO guild_economy_configs (guild_id, updated_at) VALUES (?, ?)`).run(guildId, now);
    row = db.prepare(`SELECT * FROM guild_economy_configs WHERE guild_id = ?`).get(guildId);
  }
  return {
    guildId: row.guild_id as string,
    enabled: Boolean(row.enabled),
    currencyName: row.currency_name as string,
    currencySymbol: row.currency_symbol as string,
    dailyAmount: row.daily_amount as number,
    workMin: row.work_min as number,
    workMax: row.work_max as number,
    updatedAt: row.updated_at as string,
  };
}

export function saveGuildEconomyConfig(guildId: string, data: {
  enabled: boolean;
  currencyName: string;
  currencySymbol: string;
  dailyAmount: number;
  workMin: number;
  workMax: number;
}) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO guild_economy_configs (guild_id, enabled, currency_name, currency_symbol, daily_amount, work_min, work_max, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      enabled = excluded.enabled,
      currency_name = excluded.currency_name,
      currency_symbol = excluded.currency_symbol,
      daily_amount = excluded.daily_amount,
      work_min = excluded.work_min,
      work_max = excluded.work_max,
      updated_at = excluded.updated_at
  `).run(
    guildId,
    data.enabled ? 1 : 0,
    data.currencyName,
    data.currencySymbol,
    data.dailyAmount,
    data.workMin,
    data.workMax,
    now
  );
  return getGuildEconomyConfig(guildId);
}

export function getEconomyBalances(guildId: string) {
  return db.prepare(`
    SELECT * FROM economy_balances WHERE guild_id = ? ORDER BY (balance + bank) DESC LIMIT 50
  `).all(guildId);
}

export function adjustEconomyBalance(params: {
  guildId: string;
  userId: string;
  username: string;
  amount: number;
}) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO economy_balances (guild_id, user_id, username, balance, bank, updated_at)
    VALUES (?, ?, ?, MAX(0, ?), 0, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      username = excluded.username,
      balance = MAX(0, economy_balances.balance + ?),
      updated_at = excluded.updated_at
  `).run(params.guildId, params.userId, params.username, params.amount, now, params.amount);
  return db.prepare(`SELECT * FROM economy_balances WHERE guild_id = ? AND user_id = ?`).get(params.guildId, params.userId);
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getGuildAiConfig(guildId: string) {
  let row = db.prepare(`SELECT * FROM guild_ai_configs WHERE guild_id = ?`).get(guildId) as any;
  const today = todayIsoDate();
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(`INSERT OR IGNORE INTO guild_ai_configs (guild_id, last_reset_date, updated_at) VALUES (?, ?, ?)`)
      .run(guildId, today, now);
    row = db.prepare(`SELECT * FROM guild_ai_configs WHERE guild_id = ?`).get(guildId);
  }
  const requestsToday = row.last_reset_date === today ? Number(row.requests_today || 0) : 0;
  const dailyLimit = Number(row.daily_limit ?? 50);
  return {
    guildId: row.guild_id as string,
    enabled: Boolean(row.enabled),
    channelId: row.channel_id as string,
    systemPrompt: row.system_prompt as string,
    tone: row.tone as string,
    modAssist: Boolean(row.mod_assist),
    adminEnabled: row.admin_enabled === undefined ? true : Boolean(row.admin_enabled),
    allowedModel: (row.allowed_model as string) || 'gemini-4-hydrogen',
    dailyLimit,
    requestsToday,
    lastResetDate: (row.last_reset_date as string) || today,
    totalRequests: Number(row.total_requests || 0),
    lastUsedAt: (row.last_used_at as string | null) ?? null,
    updatedAt: row.updated_at as string,
  };
}

export function saveGuildAiConfig(
  guildId: string,
  data: {
    enabled: boolean;
    channelId: string;
    systemPrompt: string;
    tone: string;
    modAssist: boolean;
    adminEnabled?: boolean;
    allowedModel?: string;
    dailyLimit?: number;
  }
) {
  const existing = getGuildAiConfig(guildId);
  const now = new Date().toISOString();
  const adminEnabled = data.adminEnabled !== undefined ? data.adminEnabled : existing.adminEnabled;
  const allowedModel = data.allowedModel !== undefined ? data.allowedModel : existing.allowedModel;
  const dailyLimit = data.dailyLimit !== undefined ? data.dailyLimit : existing.dailyLimit;

  db.prepare(`
    INSERT INTO guild_ai_configs (guild_id, enabled, channel_id, system_prompt, tone, mod_assist, admin_enabled, allowed_model, daily_limit, last_reset_date, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      enabled = excluded.enabled,
      channel_id = excluded.channel_id,
      system_prompt = excluded.system_prompt,
      tone = excluded.tone,
      mod_assist = excluded.mod_assist,
      admin_enabled = excluded.admin_enabled,
      allowed_model = excluded.allowed_model,
      daily_limit = excluded.daily_limit,
      updated_at = excluded.updated_at
  `).run(
    guildId,
    data.enabled ? 1 : 0,
    data.channelId,
    data.systemPrompt,
    data.tone,
    data.modAssist ? 1 : 0,
    adminEnabled ? 1 : 0,
    allowedModel,
    dailyLimit,
    existing.lastResetDate || todayIsoDate(),
    now
  );
  return getGuildAiConfig(guildId);
}

export function getGlobalSetting(key: string): string | null {
  const row = db.prepare(`SELECT value FROM global_settings WHERE key = ?`).get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function getAllGlobalSettings(): Record<string, string> {
  const rows = db.prepare(`SELECT key, value FROM global_settings`).all() as { key: string; value: string }[];
  const result: Record<string, string> = {};
  for (const row of rows) {
    result[row.key] = row.value;
  }
  return result;
}

export function setGlobalSetting(key: string, value: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO global_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, value, now);
}

export function getDatabaseStats() {
  const count = (table: string) => {
    const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number };
    return row.cnt;
  };
  let fileSizeBytes = 0;
  try {
    fileSizeBytes = fs.statSync(getDatabasePath()).size;
  } catch {
    fileSizeBytes = 0;
  }
  return {
    fileSizeBytes,
    usersCount: count('users'),
    configuredGuildsCount: count('guild_settings'),
    premiumActiveCount: (db.prepare(`SELECT COUNT(*) AS cnt FROM premium_subscriptions WHERE status = 'active'`).get() as { cnt: number }).cnt,
    moderationCasesCount: count('moderation_cases'),
    ticketsOpenCount: (db.prepare(`SELECT COUNT(*) AS cnt FROM tickets WHERE status = 'open'`).get() as { cnt: number }).cnt,
    giveawaysActiveCount: (db.prepare(`SELECT COUNT(*) AS cnt FROM giveaways WHERE status = 'active'`).get() as { cnt: number }).cnt,
    activityLogsCount: count('activity_logs'),
    unresolvedErrorsCount: (db.prepare(`SELECT COUNT(*) AS cnt FROM app_errors WHERE resolved = 0`).get() as { cnt: number }).cnt,
  };
}

// =========================================================================
// RESTORED SAJILO FEATURE REPOSITORIES (Premium, Economy, Levels, Mod, etc.)
// =========================================================================

export function hasActivePremium(guildId: string, userId?: string): boolean {
  const now = new Date().toISOString();
  const row = db
    .prepare(`
      SELECT id FROM premium_subscriptions
      WHERE status = 'active'
        AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)
        AND (
          (target_type = 'guild' AND target_id = ?)
          OR (target_type = 'user' AND target_id = ?)
        )
      LIMIT 1
    `)
    .get(now, guildId || '', userId || '') as { id: number } | undefined;
  return Boolean(row);
}

export function getEconomyAccount(guildId: string, userId: string) {
  return db
    .prepare(`SELECT * FROM economy_balances WHERE guild_id = ? AND user_id = ?`)
    .get(guildId, userId) as
    | {
        id: number;
        guild_id: string;
        user_id: string;
        username: string;
        balance: number;
        bank: number;
        last_daily_at: string | null;
        last_weekly_at: string | null;
        updated_at: string;
      }
    | undefined;
}

export function claimEconomyCooldownReward(params: {
  guildId: string;
  userId: string;
  username: string;
  amount: number;
  kind: 'daily' | 'weekly';
}): { ok: true; balance: number } | { ok: false; retryAfterMs: number } {
  const cooldownMs = params.kind === 'weekly' ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const existing = getEconomyAccount(params.guildId, params.userId);
  const lastClaim = params.kind === 'weekly' ? existing?.last_weekly_at : existing?.last_daily_at;

  if (lastClaim) {
    const elapsed = nowMs - Date.parse(lastClaim);
    if (Number.isFinite(elapsed) && elapsed < cooldownMs) {
      return { ok: false, retryAfterMs: cooldownMs - elapsed };
    }
  }

  const col = params.kind === 'weekly' ? 'last_weekly_at' : 'last_daily_at';
  db.prepare(`
    INSERT INTO economy_balances (guild_id, user_id, username, balance, bank, ${col}, updated_at)
    VALUES (?, ?, ?, ?, 0, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      username = excluded.username,
      balance = economy_balances.balance + ?,
      ${col} = excluded.${col},
      updated_at = excluded.updated_at
  `).run(params.guildId, params.userId, params.username, params.amount, nowIso, nowIso, params.amount);

  const updated = getEconomyAccount(params.guildId, params.userId)!;
  return { ok: true, balance: updated.balance };
}

export function transferEconomyBalance(params: {
  guildId: string;
  fromUserId: string;
  fromUsername: string;
  toUserId: string;
  toUsername: string;
  amount: number;
}): { ok: true; senderBalance: number; recipientBalance: number } | { ok: false; error: string } {
  const tx = db.transaction(() => {
    const sender = getEconomyAccount(params.guildId, params.fromUserId);
    const senderBal = sender?.balance ?? 0;
    if (senderBal < params.amount) {
      return { ok: false as const, error: `Insufficient balance (${senderBal} available).` };
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE economy_balances SET balance = balance - ?, username = ?, updated_at = ?
      WHERE guild_id = ? AND user_id = ?
    `).run(params.amount, params.fromUsername, now, params.guildId, params.fromUserId);

    db.prepare(`
      INSERT INTO economy_balances (guild_id, user_id, username, balance, bank, updated_at)
      VALUES (?, ?, ?, ?, 0, ?)
      ON CONFLICT(guild_id, user_id) DO UPDATE SET
        username = excluded.username,
        balance = economy_balances.balance + ?,
        updated_at = excluded.updated_at
    `).run(params.guildId, params.toUserId, params.toUsername, params.amount, now, params.amount);

    const updatedSender = getEconomyAccount(params.guildId, params.fromUserId)!;
    const updatedRecipient = getEconomyAccount(params.guildId, params.toUserId)!;
    return {
      ok: true as const,
      senderBalance: updatedSender.balance,
      recipientBalance: updatedRecipient.balance,
    };
  });
  return tx();
}

export function getModerationWarnings(guildId: string, targetUserId: string) {
  return db
    .prepare(`
      SELECT * FROM moderation_cases
      WHERE guild_id = ? AND target_user_id = ? AND action = 'warn'
      ORDER BY id DESC LIMIT 50
    `)
    .all(guildId, targetUserId) as Array<{
    id: number;
    moderator_username: string;
    reason: string;
    created_at: string;
  }>;
}

export function getUserModerationHistory(guildId: string, targetUserId?: string) {
  if (targetUserId) {
    return db
      .prepare(`
        SELECT * FROM moderation_cases
        WHERE guild_id = ? AND target_user_id = ?
        ORDER BY id DESC LIMIT 25
      `)
      .all(guildId, targetUserId) as Array<any>;
  }
  return db
    .prepare(`SELECT * FROM moderation_cases WHERE guild_id = ? ORDER BY id DESC LIMIT 25`)
    .all(guildId) as Array<any>;
}

export function clearModerationWarnings(guildId: string, targetUserId: string): number {
  const res = db
    .prepare(`DELETE FROM moderation_cases WHERE guild_id = ? AND target_user_id = ? AND action = 'warn'`)
    .run(guildId, targetUserId);
  return res.changes;
}

export function getGuildModConfig(guildId: string) {
  let row = db.prepare(`SELECT * FROM guild_mod_configs WHERE guild_id = ?`).get(guildId) as any;
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(`INSERT OR IGNORE INTO guild_mod_configs (guild_id, updated_at) VALUES (?, ?)`).run(guildId, now);
    row = db.prepare(`SELECT * FROM guild_mod_configs WHERE guild_id = ?`).get(guildId);
  }
  return {
    guildId: row.guild_id as string,
    warnThreshold: row.warn_threshold as number,
    autoAction: row.auto_action as string,
    logChannelId: row.log_channel_id as string,
    dmOnAction: Boolean(row.dm_on_action),
    updatedAt: row.updated_at as string,
  };
}

export function saveGuildModConfig(
  guildId: string,
  data: { warnThreshold: number; autoAction: string; logChannelId: string; dmOnAction: boolean }
) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO guild_mod_configs (guild_id, warn_threshold, auto_action, log_channel_id, dm_on_action, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      warn_threshold = excluded.warn_threshold,
      auto_action = excluded.auto_action,
      log_channel_id = excluded.log_channel_id,
      dm_on_action = excluded.dm_on_action,
      updated_at = excluded.updated_at
  `).run(guildId, data.warnThreshold, data.autoAction, data.logChannelId, data.dmOnAction ? 1 : 0, now);
  return getGuildModConfig(guildId);
}

export function getGuildLevelConfig(guildId: string) {
  let row = db.prepare(`SELECT * FROM guild_level_configs WHERE guild_id = ?`).get(guildId) as any;
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(`INSERT OR IGNORE INTO guild_level_configs (guild_id, updated_at) VALUES (?, ?)`).run(guildId, now);
    row = db.prepare(`SELECT * FROM guild_level_configs WHERE guild_id = ?`).get(guildId);
  }
  return {
    guildId: row.guild_id as string,
    enabled: Boolean(row.enabled),
    xpPerMessage: row.xp_per_message as number,
    cooldownSeconds: row.cooldown_seconds as number,
    announceChannelId: row.announce_channel_id as string,
    updatedAt: row.updated_at as string,
  };
}

export function saveGuildLevelConfig(
  guildId: string,
  data: { enabled: boolean; xpPerMessage: number; cooldownSeconds: number; announceChannelId: string }
) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO guild_level_configs (guild_id, enabled, xp_per_message, cooldown_seconds, announce_channel_id, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      enabled = excluded.enabled,
      xp_per_message = excluded.xp_per_message,
      cooldown_seconds = excluded.cooldown_seconds,
      announce_channel_id = excluded.announce_channel_id,
      updated_at = excluded.updated_at
  `).run(guildId, data.enabled ? 1 : 0, data.xpPerMessage, data.cooldownSeconds, data.announceChannelId, now);
  return getGuildLevelConfig(guildId);
}

export function xpNeededForLevel(level: number): number {
  return 100 * (level + 1) * (level + 1);
}

export function awardGuildXp(guildId: string, userId: string, username: string): { leveledUp: boolean; level: number; xp: number } | null {
  const cfg = getGuildLevelConfig(guildId);
  if (!cfg.enabled) return null;

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const existing = db
    .prepare(`SELECT xp, level, last_xp_at FROM guild_levels WHERE guild_id = ? AND user_id = ?`)
    .get(guildId, userId) as { xp: number; level: number; last_xp_at: number } | undefined;

  if (existing && nowMs - existing.last_xp_at < cfg.cooldownSeconds * 1000) {
    return null;
  }

  const nextXp = (existing?.xp ?? 0) + cfg.xpPerMessage;
  let nextLevel = existing?.level ?? 0;
  while (nextXp >= xpNeededForLevel(nextLevel)) {
    nextLevel += 1;
  }
  const leveledUp = nextLevel > (existing?.level ?? 0);

  db.prepare(`
    INSERT INTO guild_levels (guild_id, user_id, username, xp, level, messages_count, last_xp_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET
      username = excluded.username,
      xp = excluded.xp,
      level = excluded.level,
      messages_count = guild_levels.messages_count + 1,
      last_xp_at = excluded.last_xp_at,
      updated_at = excluded.updated_at
  `).run(guildId, userId, username, nextXp, nextLevel, nowMs, nowIso);

  return { leveledUp, level: nextLevel, xp: nextXp };
}

export function getGuildLevelRank(guildId: string, userId: string) {
  const row = db
    .prepare(`SELECT * FROM guild_levels WHERE guild_id = ? AND user_id = ?`)
    .get(guildId, userId) as any;
  if (!row) {
    return { xp: 0, level: 0, messagesCount: 0, rank: null as number | null };
  }
  const higher = (
    db
      .prepare(`SELECT COUNT(*) AS cnt FROM guild_levels WHERE guild_id = ? AND xp > ?`)
      .get(guildId, row.xp) as { cnt: number }
  ).cnt;
  return {
    xp: row.xp as number,
    level: row.level as number,
    messagesCount: row.messages_count as number,
    rank: higher + 1,
  };
}

export function getGuildLevelLeaderboard(guildId: string, limit = 10) {
  return db
    .prepare(`SELECT user_id, username, xp, level, messages_count FROM guild_levels WHERE guild_id = ? ORDER BY xp DESC LIMIT ?`)
    .all(guildId, limit) as Array<{
    user_id: string;
    username: string;
    xp: number;
    level: number;
    messages_count: number;
  }>;
}

export interface MusicTrack {
  title: string;
  query: string;
  requestedBy: string;
  durationLabel: string;
  addedAt: string;
}

export interface MusicQueueState {
  guildId: string;
  channelId: string;
  textChannelId: string;
  currentIndex: number;
  loopMode: 'off' | 'track' | 'queue';
  volume: number;
  paused: boolean;
  tracks: MusicTrack[];
}

export function getMusicQueue(guildId: string): MusicQueueState {
  let row = db.prepare(`SELECT * FROM music_queues WHERE guild_id = ?`).get(guildId) as any;
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(`INSERT OR IGNORE INTO music_queues (guild_id, updated_at) VALUES (?, ?)`).run(guildId, now);
    row = db.prepare(`SELECT * FROM music_queues WHERE guild_id = ?`).get(guildId);
  }
  let tracks: MusicTrack[] = [];
  try {
    tracks = JSON.parse(row.tracks_json || '[]');
  } catch {
    tracks = [];
  }
  return {
    guildId: row.guild_id,
    channelId: row.channel_id,
    textChannelId: row.text_channel_id,
    currentIndex: row.current_index,
    loopMode: (['off', 'track', 'queue'].includes(row.loop_mode) ? row.loop_mode : 'off') as 'off' | 'track' | 'queue',
    volume: row.volume,
    paused: Boolean(row.paused),
    tracks,
  };
}

export function saveMusicQueue(queue: MusicQueueState): MusicQueueState {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO music_queues (guild_id, channel_id, text_channel_id, current_index, loop_mode, volume, paused, tracks_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      channel_id = excluded.channel_id,
      text_channel_id = excluded.text_channel_id,
      current_index = excluded.current_index,
      loop_mode = excluded.loop_mode,
      volume = excluded.volume,
      paused = excluded.paused,
      tracks_json = excluded.tracks_json,
      updated_at = excluded.updated_at
  `).run(
    queue.guildId,
    queue.channelId,
    queue.textChannelId,
    queue.currentIndex,
    queue.loopMode,
    queue.volume,
    queue.paused ? 1 : 0,
    JSON.stringify(queue.tracks),
    now
  );
  return getMusicQueue(queue.guildId);
}

export function getStarboardConfig(guildId: string) {
  let row = db.prepare(`SELECT * FROM starboard_configs WHERE guild_id = ?`).get(guildId) as any;
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(`INSERT OR IGNORE INTO starboard_configs (guild_id, updated_at) VALUES (?, ?)`).run(guildId, now);
    row = db.prepare(`SELECT * FROM starboard_configs WHERE guild_id = ?`).get(guildId);
  }
  return {
    guildId: row.guild_id as string,
    enabled: Boolean(row.enabled),
    channelId: row.channel_id as string,
    threshold: row.threshold as number,
    emoji: row.emoji as string,
  };
}

export function saveStarboardConfig(
  guildId: string,
  data: { enabled: boolean; channelId: string; threshold: number; emoji: string }
) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO starboard_configs (guild_id, enabled, channel_id, threshold, emoji, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      enabled = excluded.enabled,
      channel_id = excluded.channel_id,
      threshold = excluded.threshold,
      emoji = excluded.emoji,
      updated_at = excluded.updated_at
  `).run(guildId, data.enabled ? 1 : 0, data.channelId, data.threshold, data.emoji, now);
  return getStarboardConfig(guildId);
}

export function getTempVoiceConfig(guildId: string) {
  let row = db.prepare(`SELECT * FROM temp_voice_configs WHERE guild_id = ?`).get(guildId) as any;
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(`INSERT OR IGNORE INTO temp_voice_configs (guild_id, updated_at) VALUES (?, ?)`).run(guildId, now);
    row = db.prepare(`SELECT * FROM temp_voice_configs WHERE guild_id = ?`).get(guildId);
  }
  return {
    guildId: row.guild_id as string,
    enabled: Boolean(row.enabled),
    lobbyChannelId: row.lobby_channel_id as string,
    categoryId: row.category_id as string,
    nameTemplate: row.name_template as string,
    userLimit: row.user_limit as number,
  };
}

export function saveTempVoiceConfig(
  guildId: string,
  data: { enabled: boolean; lobbyChannelId: string; categoryId: string; nameTemplate: string; userLimit: number }
) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO temp_voice_configs (guild_id, enabled, lobby_channel_id, category_id, name_template, user_limit, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET
      enabled = excluded.enabled,
      lobby_channel_id = excluded.lobby_channel_id,
      category_id = excluded.category_id,
      name_template = excluded.name_template,
      user_limit = excluded.user_limit,
      updated_at = excluded.updated_at
  `).run(
    guildId,
    data.enabled ? 1 : 0,
    data.lobbyChannelId,
    data.categoryId,
    data.nameTemplate,
    data.userLimit,
    now
  );
  return getTempVoiceConfig(guildId);
}

export function isCommandAllowedForMemberRoles(
  guildId: string,
  commandName: string,
  memberRoleIds: string[]
): boolean {
  const rules = db
    .prepare(`SELECT role_id, allow FROM guild_command_permissions WHERE guild_id = ? AND command_name = ?`)
    .all(guildId, commandName) as Array<{ role_id: string; allow: number }>;
  if (rules.length === 0) return true;
  const allowRules = rules.filter((r) => r.allow === 1);
  const denyRules = rules.filter((r) => r.allow === 0);
  if (denyRules.some((r) => memberRoleIds.includes(r.role_id))) return false;
  if (allowRules.length > 0 && !allowRules.some((r) => memberRoleIds.includes(r.role_id))) return false;
  return true;
}

// =========================================================================
// FEATURE PLANS, AI USAGE TELEMETRY & OWNER PREMIUM TRANSACTIONS
// =========================================================================

export interface FeaturePlanConfig {
  id: 'free' | 'pro' | 'enterprise';
  name: string;
  audience: string;
  priceLabel: string;
  aiAdminAccess: boolean;
  dailyAiLimit: number;
  allowedModels: string[];
  premiumCommandsAllowed: boolean;
  maxCustomCommands: number;
  maxWorkflows: number;
  maxAutoResponses: number;
  features: Record<string, boolean>;
}

export const DEFAULT_FEATURE_PLANS: Record<'free' | 'pro' | 'enterprise', FeaturePlanConfig> = {
  free: {
    id: 'free',
    name: 'Standard',
    audience: 'For community servers',
    priceLabel: 'Free',
    aiAdminAccess: false,
    dailyAiLimit: 20,
    allowedModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
    premiumCommandsAllowed: false,
    maxCustomCommands: 5,
    maxWorkflows: 2,
    maxAutoResponses: 5,
    features: {
      moderation: true,
      automod: true,
      welcome: true,
      tickets: true,
      giveaways: true,
      economy: true,
      leveling: true,
      polls: true,
      reactionRoles: true,
      suggestions: true,
      music: true,
      tempVoice: false,
      aiChat: false,
      aiAdmin: false,
      workflows: false,
      autoResponses: false,
      backups: true,
    },
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    audience: 'For growing communities',
    priceLabel: 'Owner Assigned',
    aiAdminAccess: true,
    dailyAiLimit: 250,
    allowedModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-4-neon'],
    premiumCommandsAllowed: true,
    maxCustomCommands: 50,
    maxWorkflows: 25,
    maxAutoResponses: 50,
    features: {
      moderation: true,
      automod: true,
      welcome: true,
      tickets: true,
      giveaways: true,
      economy: true,
      leveling: true,
      polls: true,
      reactionRoles: true,
      suggestions: true,
      music: true,
      tempVoice: true,
      aiChat: true,
      aiAdmin: true,
      workflows: true,
      autoResponses: true,
      backups: true,
    },
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise',
    audience: 'For large networks',
    priceLabel: 'Custom Allocation',
    aiAdminAccess: true,
    dailyAiLimit: 2000,
    allowedModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-4-neon', 'gemini-4-carbon'],
    premiumCommandsAllowed: true,
    maxCustomCommands: 250,
    maxWorkflows: 100,
    maxAutoResponses: 250,
    features: {
      moderation: true,
      automod: true,
      welcome: true,
      tickets: true,
      giveaways: true,
      economy: true,
      leveling: true,
      polls: true,
      reactionRoles: true,
      suggestions: true,
      music: true,
      tempVoice: true,
      aiChat: true,
      aiAdmin: true,
      workflows: true,
      autoResponses: true,
      backups: true,
    },
  },
};

function parsePlanJson(raw: string | null, fallback: FeaturePlanConfig): FeaturePlanConfig {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return {
      ...fallback,
      ...parsed,
      id: fallback.id,
      allowedModels: Array.isArray(parsed.allowedModels) ? parsed.allowedModels.filter((m: unknown) => typeof m === 'string') : fallback.allowedModels,
      features: { ...fallback.features, ...(parsed.features && typeof parsed.features === 'object' ? parsed.features : {}) },
    };
  } catch {
    return fallback;
  }
}

export function getFeaturePlans(): Record<'free' | 'pro' | 'enterprise', FeaturePlanConfig> {
  return {
    free: parsePlanJson(getGlobalSetting('plan_config_free'), DEFAULT_FEATURE_PLANS.free),
    pro: parsePlanJson(getGlobalSetting('plan_config_premium'), DEFAULT_FEATURE_PLANS.pro),
    enterprise: parsePlanJson(getGlobalSetting('plan_config_enterprise'), DEFAULT_FEATURE_PLANS.enterprise),
  };
}

export function saveFeaturePlans(plans: Partial<Record<'free' | 'pro' | 'enterprise', FeaturePlanConfig>>) {
  const current = getFeaturePlans();
  if (plans.free) {
    const next = { ...current.free, ...plans.free, id: 'free' as const };
    setGlobalSetting('plan_config_free', JSON.stringify(next));
  }
  if (plans.pro) {
    const next = { ...current.pro, ...plans.pro, id: 'pro' as const };
    setGlobalSetting('plan_config_premium', JSON.stringify(next));
  }
  if (plans.enterprise) {
    const next = { ...current.enterprise, ...plans.enterprise, id: 'enterprise' as const };
    setGlobalSetting('plan_config_enterprise', JSON.stringify(next));
  }
  return getFeaturePlans();
}

export function getActiveGuildSubscription(guildId: string) {
  const now = new Date().toISOString();
  const row = db
    .prepare(`
      SELECT * FROM premium_subscriptions
      WHERE target_type = 'guild'
        AND target_id = ?
        AND status = 'active'
        AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)
      ORDER BY CASE WHEN plan = 'enterprise' THEN 2 ELSE 1 END DESC, id DESC
      LIMIT 1
    `)
    .get(guildId, now) as any;
  return row ?? null;
}

export function getEffectiveGuildPlan(guildId: string): {
  tier: 'free' | 'pro' | 'enterprise';
  isPremium: boolean;
  subscription: any;
  planConfig: FeaturePlanConfig;
} {
  const plans = getFeaturePlans();
  const sub = guildId ? getActiveGuildSubscription(guildId) : null;
  if (!sub) {
    return {
      tier: 'free',
      isPremium: false,
      subscription: null,
      planConfig: plans.free,
    };
  }
  const tier = sub.plan === 'enterprise' ? 'enterprise' : 'pro';
  return {
    tier,
    isPremium: true,
    subscription: sub,
    planConfig: plans[tier],
  };
}

export function recordAiUsage(params: {
  guildId?: string;
  userId?: string;
  username?: string;
  source: 'slash_ai' | 'dashboard' | 'mod_assist';
  model: string;
  promptChars: number;
  responseChars: number;
}) {
  const now = new Date().toISOString();
  const today = todayIsoDate();
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO ai_usage_logs (guild_id, user_id, username, source, model, prompt_chars, response_chars, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.guildId ?? '',
      params.userId ?? '',
      params.username ?? '',
      params.source,
      params.model,
      params.promptChars,
      params.responseChars,
      now
    );

    if (params.guildId) {
      const cfg = getGuildAiConfig(params.guildId);
      const nextToday = cfg.lastResetDate === today ? cfg.requestsToday + 1 : 1;
      db.prepare(`
        UPDATE guild_ai_configs
        SET requests_today = ?, last_reset_date = ?, total_requests = total_requests + 1, last_used_at = ?, updated_at = ?
        WHERE guild_id = ?
      `).run(nextToday, today, now, now, params.guildId);
    }
  });
  tx();
}

export function checkGuildAiExecutionAllowed(guildId: string): {
  allowed: boolean;
  reason?: string;
  effectiveLimit: number;
  requestsToday: number;
  modelToUse: string;
  aiConfig: ReturnType<typeof getGuildAiConfig>;
  planTier: 'free' | 'pro' | 'enterprise';
} {
  const aiCfg = getGuildAiConfig(guildId);
  const { tier, planConfig } = getEffectiveGuildPlan(guildId);

  if (getGlobalSetting('ai_globally_enabled') === 'false') {
    return {
      allowed: false,
      reason: 'AI features are currently paused globally by the bot owner.',
      effectiveLimit: aiCfg.dailyLimit,
      requestsToday: aiCfg.requestsToday,
      modelToUse: aiCfg.allowedModel,
      aiConfig: aiCfg,
      planTier: tier,
    };
  }

  if (!aiCfg.adminEnabled) {
    return {
      allowed: false,
      reason: 'AI Admin has been disabled for this server by the SAJILO Owner.',
      effectiveLimit: aiCfg.dailyLimit,
      requestsToday: aiCfg.requestsToday,
      modelToUse: aiCfg.allowedModel,
      aiConfig: aiCfg,
      planTier: tier,
    };
  }

  const effectiveLimit = Math.max(1, Math.min(aiCfg.dailyLimit, planConfig.dailyAiLimit));
  if (aiCfg.requestsToday >= effectiveLimit) {
    return {
      allowed: false,
      reason: `Daily AI request limit reached (${aiCfg.requestsToday}/${effectiveLimit}) for ${tier.toUpperCase()} tier.`,
      effectiveLimit,
      requestsToday: aiCfg.requestsToday,
      modelToUse: aiCfg.allowedModel,
      aiConfig: aiCfg,
      planTier: tier,
    };
  }

  const modelToUse = planConfig.allowedModels.includes(aiCfg.allowedModel)
    ? aiCfg.allowedModel
    : planConfig.allowedModels[0] || 'gemini-4-hydrogen';

  return {
    allowed: true,
    effectiveLimit,
    requestsToday: aiCfg.requestsToday,
    modelToUse,
    aiConfig: aiCfg,
    planTier: tier,
  };
}

export function getAiUsageStats(guildId?: string) {
  const where = guildId ? 'WHERE guild_id = ?' : '';
  const args = guildId ? [guildId] : [];
  const totalCalls = (db.prepare(`SELECT COUNT(*) AS cnt FROM ai_usage_logs ${where}`).get(...args) as { cnt: number }).cnt;
  const todayCalls = (
    db
      .prepare(`SELECT COUNT(*) AS cnt FROM ai_usage_logs ${guildId ? 'WHERE guild_id = ? AND' : 'WHERE'} substr(created_at, 1, 10) = ?`)
      .get(...(guildId ? [guildId, todayIsoDate()] : [todayIsoDate()])) as { cnt: number }
  ).cnt;
  const byModel = db
    .prepare(`SELECT model, COUNT(*) AS count FROM ai_usage_logs ${where} GROUP BY model ORDER BY count DESC`)
    .all(...args) as Array<{ model: string; count: number }>;
  const recent = db
    .prepare(`SELECT * FROM ai_usage_logs ${where} ORDER BY id DESC LIMIT 30`)
    .all(...args);
  return { totalCalls, todayCalls, byModel, recent };
}

export function assignPremiumTx(params: {
  targetType: 'guild' | 'user';
  targetId: string;
  targetName: string;
  plan: 'pro' | 'enterprise';
  status: 'active' | 'canceled' | 'expired';
  expiresAt: string | null;
  assignedBy: string;
  notes: string;
}) {
  const tx = db.transaction(() => {
    const now = new Date().toISOString();
    const res = db
      .prepare(`
        INSERT INTO premium_subscriptions (target_type, target_id, target_name, plan, status, expires_at, assigned_by, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.targetType,
        params.targetId,
        params.targetName,
        params.plan,
        params.status,
        params.expiresAt,
        params.assignedBy,
        params.notes,
        now,
        now
      );

    const subscriptionId = Number(res.lastInsertRowid);
    db.prepare(`
      INSERT INTO premium_history (subscription_id, target_type, target_id, target_name, action, plan, previous_status, new_status, expires_at, actor, notes, created_at)
      VALUES (?, ?, ?, ?, 'assigned', ?, '', ?, ?, ?, ?, ?)
    `).run(
      subscriptionId,
      params.targetType,
      params.targetId,
      params.targetName,
      params.plan,
      params.status,
      params.expiresAt,
      params.assignedBy,
      params.notes,
      now
    );

    return db.prepare(`SELECT * FROM premium_subscriptions WHERE id = ?`).get(subscriptionId);
  });
  return tx();
}

export function updatePremiumTx(
  id: number,
  updates: {
    status?: 'active' | 'canceled' | 'expired';
    plan?: 'pro' | 'enterprise';
    expiresAt?: string | null;
    extendDays?: number;
    lifetime?: boolean;
    notes?: string;
    actor: string;
  }
) {
  const tx = db.transaction(() => {
    const existing = db.prepare(`SELECT * FROM premium_subscriptions WHERE id = ?`).get(id) as any;
    if (!existing) return null;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const nextPlan = updates.plan ?? existing.plan;
    let nextStatus = updates.status ?? existing.status;
    let nextExpiresAt: string | null = existing.expires_at;

    if (updates.lifetime) {
      nextExpiresAt = null;
    } else if (typeof updates.extendDays === 'number' && Number.isFinite(updates.extendDays) && updates.extendDays > 0) {
      const baseMs = existing.expires_at && Date.parse(existing.expires_at) > nowMs ? Date.parse(existing.expires_at) : nowMs;
      nextExpiresAt = new Date(baseMs + updates.extendDays * 86_400_000).toISOString();
      if (!updates.status && existing.status !== 'active') {
        nextStatus = 'active';
      }
    } else if (updates.expiresAt !== undefined) {
      nextExpiresAt = updates.expiresAt;
    }

    const nextNotes = updates.notes !== undefined ? updates.notes : existing.notes;
    const actionLabel = updates.extendDays
      ? `extended_${updates.extendDays}d`
      : updates.status && updates.status !== existing.status
      ? `status_${updates.status}`
      : 'updated';

    db.prepare(`
      UPDATE premium_subscriptions
      SET plan = ?, status = ?, expires_at = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `).run(nextPlan, nextStatus, nextExpiresAt, nextNotes, nowIso, id);

    db.prepare(`
      INSERT INTO premium_history (subscription_id, target_type, target_id, target_name, action, plan, previous_status, new_status, expires_at, actor, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      existing.target_type,
      existing.target_id,
      existing.target_name,
      actionLabel,
      nextPlan,
      existing.status,
      nextStatus,
      nextExpiresAt,
      updates.actor,
      nextNotes,
      nowIso
    );

    return db.prepare(`SELECT * FROM premium_subscriptions WHERE id = ?`).get(id);
  });
  return tx();
}

export function deletePremiumTx(id: number, actor: string): boolean {
  const tx = db.transaction(() => {
    const existing = db.prepare(`SELECT * FROM premium_subscriptions WHERE id = ?`).get(id) as any;
    if (!existing) return false;
    const nowIso = new Date().toISOString();
    db.prepare(`
      INSERT INTO premium_history (subscription_id, target_type, target_id, target_name, action, plan, previous_status, new_status, expires_at, actor, notes, created_at)
      VALUES (?, ?, ?, ?, 'deleted', ?, ?, 'deleted', ?, ?, ?, ?)
    `).run(
      id,
      existing.target_type,
      existing.target_id,
      existing.target_name,
      existing.plan,
      existing.status,
      existing.expires_at,
      actor,
      existing.notes,
      nowIso
    );
    const res = db.prepare(`DELETE FROM premium_subscriptions WHERE id = ?`).run(id);
    return res.changes > 0;
  });
  return tx();
}

export function getPremiumHistory(limit = 100) {
  return db.prepare(`SELECT * FROM premium_history ORDER BY id DESC LIMIT ?`).all(limit);
}

export function getOverviewAggregate(guildId?: string) {
  const count = (sql: string, ...args: any[]) =>
    (db.prepare(sql).get(...args) as { cnt: number }).cnt;

  const isGuild = Boolean(guildId);
  const gArgs = guildId ? [guildId] : [];
  const whereGuild = isGuild ? 'WHERE guild_id = ?' : '';

  return {
    openTickets: count(
      `SELECT COUNT(*) AS cnt FROM tickets WHERE status = 'open'${isGuild ? ' AND guild_id = ?' : ''}`,
      ...gArgs
    ),
    totalTickets: count(`SELECT COUNT(*) AS cnt FROM tickets ${whereGuild}`, ...gArgs),
    activeGiveaways: count(
      `SELECT COUNT(*) AS cnt FROM giveaways WHERE status = 'active'${isGuild ? ' AND guild_id = ?' : ''}`,
      ...gArgs
    ),
    moderationCases: count(`SELECT COUNT(*) AS cnt FROM moderation_cases ${whereGuild}`, ...gArgs),
    modWarnCases: count(
      `SELECT COUNT(*) AS cnt FROM moderation_cases WHERE action = 'warn'${isGuild ? ' AND guild_id = ?' : ''}`,
      ...gArgs
    ),
    economyAccounts: count(`SELECT COUNT(*) AS cnt FROM economy_balances ${whereGuild}`, ...gArgs),
    economyCirculation: (
      db
        .prepare(`SELECT COALESCE(SUM(balance + bank), 0) AS total FROM economy_balances ${whereGuild}`)
        .get(...gArgs) as { total: number }
    ).total,
    xpTrackedMembers: count(`SELECT COUNT(*) AS cnt FROM guild_levels ${whereGuild}`, ...gArgs),
    activePolls: count(
      `SELECT COUNT(*) AS cnt FROM polls WHERE closed = 0${isGuild ? ' AND guild_id = ?' : ''}`,
      ...gArgs
    ),
    pendingSuggestions: count(
      `SELECT COUNT(*) AS cnt FROM suggestions WHERE status = 'pending'${isGuild ? ' AND guild_id = ?' : ''}`,
      ...gArgs
    ),
    aiRequestsTotal: count(`SELECT COUNT(*) AS cnt FROM ai_usage_logs ${whereGuild}`, ...gArgs),
    aiAdminEnabledServers: count(`SELECT COUNT(*) AS cnt FROM guild_ai_configs WHERE admin_enabled = 1`),
    aiChatEnabledServers: count(`SELECT COUNT(*) AS cnt FROM guild_ai_configs WHERE enabled = 1`),
  };
}

// =========================================================================
// REMAINING GUILD MODULE REPOSITORIES (Tickets Categories, Polls, Reactions, Suggestions, Admin, Backups)
// =========================================================================

export function getTicketCategories(guildId: string) {
  return db.prepare(`SELECT * FROM ticket_categories WHERE guild_id = ? ORDER BY name ASC`).all(guildId);
}

export function upsertTicketCategory(guildId: string, name: string, description: string, supportRoleId: string) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO ticket_categories (guild_id, name, description, support_role_id, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, name) DO UPDATE SET description = excluded.description, support_role_id = excluded.support_role_id
  `).run(guildId, name, description, supportRoleId, now);
  return getTicketCategories(guildId);
}

export function deleteTicketCategory(guildId: string, id: number): boolean {
  const res = db.prepare(`DELETE FROM ticket_categories WHERE id = ? AND guild_id = ?`).run(id, guildId);
  return res.changes > 0;
}

export function resetGuildUserXp(guildId: string, userId?: string): number {
  if (userId) {
    return db.prepare(`DELETE FROM guild_levels WHERE guild_id = ? AND user_id = ?`).run(guildId, userId).changes;
  }
  return db.prepare(`DELETE FROM guild_levels WHERE guild_id = ?`).run(guildId).changes;
}

export function getGuildPolls(guildId: string) {
  return db
    .prepare(`SELECT * FROM polls WHERE guild_id = ? ORDER BY id DESC LIMIT 50`)
    .all(guildId)
    .map((p: any) => ({
      ...p,
      closed: Boolean(p.closed),
      options: JSON.parse(p.options_json || '[]') as string[],
      votes: JSON.parse(p.votes_json || '{}') as Record<string, string>,
    }));
}

export function createGuildPoll(params: {
  guildId: string;
  channelId: string;
  question: string;
  options: string[];
  endsAt?: string | null;
  createdBy: string;
}) {
  const now = new Date().toISOString();
  const res = db
    .prepare(`
      INSERT INTO polls (guild_id, channel_id, message_id, question, options_json, votes_json, ends_at, closed, created_by, created_at)
      VALUES (?, ?, '', ?, ?, '{}', ?, 0, ?, ?)
    `)
    .run(params.guildId, params.channelId, params.question, JSON.stringify(params.options), params.endsAt ?? null, params.createdBy, now);
  return db.prepare(`SELECT * FROM polls WHERE id = ?`).get(res.lastInsertRowid);
}

export function closeGuildPoll(guildId: string, id: number, closed: boolean): boolean {
  return db.prepare(`UPDATE polls SET closed = ? WHERE id = ? AND guild_id = ?`).run(closed ? 1 : 0, id, guildId).changes > 0;
}

export function deleteGuildPoll(guildId: string, id: number): boolean {
  return db.prepare(`DELETE FROM polls WHERE id = ? AND guild_id = ?`).run(id, guildId).changes > 0;
}

export function getReactionRoles(guildId: string) {
  return db.prepare(`SELECT * FROM reaction_roles WHERE guild_id = ? ORDER BY id DESC LIMIT 100`).all(guildId);
}

export function upsertReactionRole(params: {
  guildId: string;
  channelId: string;
  messageId: string;
  emoji: string;
  roleId: string;
}) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO reaction_roles (guild_id, channel_id, message_id, emoji, role_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, message_id, emoji) DO UPDATE SET role_id = excluded.role_id, channel_id = excluded.channel_id
  `).run(params.guildId, params.channelId, params.messageId, params.emoji, params.roleId, now);
  return getReactionRoles(params.guildId);
}

export function deleteReactionRole(guildId: string, id: number): boolean {
  return db.prepare(`DELETE FROM reaction_roles WHERE id = ? AND guild_id = ?`).run(id, guildId).changes > 0;
}

export function getGuildSuggestions(guildId: string) {
  return db.prepare(`SELECT * FROM suggestions WHERE guild_id = ? ORDER BY id DESC LIMIT 100`).all(guildId);
}

export function createGuildSuggestion(params: {
  guildId: string;
  userId: string;
  username: string;
  content: string;
  channelId?: string;
}) {
  const now = new Date().toISOString();
  const res = db
    .prepare(`
      INSERT INTO suggestions (guild_id, user_id, username, content, status, channel_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)
    `)
    .run(params.guildId, params.userId, params.username, params.content, params.channelId ?? '', now, now);
  return db.prepare(`SELECT * FROM suggestions WHERE id = ?`).get(res.lastInsertRowid);
}

export function reviewGuildSuggestion(params: {
  guildId: string;
  id: number;
  status: 'pending' | 'approved' | 'denied' | 'implemented';
  reviewerNotes: string;
  reviewedBy: string;
}): boolean {
  const res = db
    .prepare(`
      UPDATE suggestions
      SET status = ?, reviewer_notes = ?, reviewed_by = ?, updated_at = ?
      WHERE id = ? AND guild_id = ?
    `)
    .run(params.status, params.reviewerNotes, params.reviewedBy, new Date().toISOString(), params.id, params.guildId);
  return res.changes > 0;
}

export function getStarboardMessages(guildId: string) {
  return db.prepare(`SELECT * FROM starboard_messages WHERE guild_id = ? ORDER BY created_at DESC LIMIT 30`).all(guildId);
}

export function getTempVoiceChannels(guildId: string) {
  return db.prepare(`SELECT * FROM temp_voice_channels WHERE guild_id = ? ORDER BY created_at DESC LIMIT 50`).all(guildId);
}

export function getAutoResponses(guildId: string) {
  return db.prepare(`SELECT * FROM auto_responses WHERE guild_id = ? ORDER BY id DESC LIMIT 100`).all(guildId);
}

export function createAutoResponse(params: {
  guildId: string;
  triggerText: string;
  responseText: string;
  matchMode: 'contains' | 'exact';
  createdBy: string;
}) {
  const res = db
    .prepare(`INSERT INTO auto_responses (guild_id, trigger_text, response_text, match_mode, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(params.guildId, params.triggerText, params.responseText, params.matchMode, params.createdBy, new Date().toISOString());
  return db.prepare(`SELECT * FROM auto_responses WHERE id = ?`).get(res.lastInsertRowid);
}

export function deleteAutoResponse(guildId: string, id: number): boolean {
  return db.prepare(`DELETE FROM auto_responses WHERE id = ? AND guild_id = ?`).run(id, guildId).changes > 0;
}

export function getCustomCommands(guildId: string) {
  return db.prepare(`SELECT * FROM custom_commands WHERE guild_id = ? ORDER BY name ASC LIMIT 100`).all(guildId);
}

export function upsertCustomCommand(params: {
  guildId: string;
  name: string;
  responseText: string;
  embed: boolean;
  createdBy: string;
}) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO custom_commands (guild_id, name, response_text, embed, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, name) DO UPDATE SET response_text = excluded.response_text, embed = excluded.embed
  `).run(params.guildId, params.name.toLowerCase(), params.responseText, params.embed ? 1 : 0, params.createdBy, now);
  return getCustomCommands(params.guildId);
}

export function deleteCustomCommand(guildId: string, id: number): boolean {
  return db.prepare(`DELETE FROM custom_commands WHERE id = ? AND guild_id = ?`).run(id, guildId).changes > 0;
}

export function getWorkflows(guildId: string) {
  return db
    .prepare(`SELECT * FROM workflows WHERE guild_id = ? ORDER BY id DESC LIMIT 100`)
    .all(guildId)
    .map((w: any) => ({ ...w, enabled: Boolean(w.enabled) }));
}

export function createWorkflow(params: {
  guildId: string;
  name: string;
  triggerEvent: string;
  actionType: string;
  targetChannelId: string;
  actionPayload: string;
  createdBy: string;
}) {
  const res = db
    .prepare(`
      INSERT INTO workflows (guild_id, name, trigger_event, action_type, target_channel_id, action_payload, enabled, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `)
    .run(
      params.guildId,
      params.name,
      params.triggerEvent,
      params.actionType,
      params.targetChannelId,
      params.actionPayload,
      params.createdBy,
      new Date().toISOString()
    );
  return db.prepare(`SELECT * FROM workflows WHERE id = ?`).get(res.lastInsertRowid);
}

export function toggleWorkflow(guildId: string, id: number, enabled: boolean): boolean {
  return db.prepare(`UPDATE workflows SET enabled = ? WHERE id = ? AND guild_id = ?`).run(enabled ? 1 : 0, id, guildId).changes > 0;
}

export function deleteWorkflow(guildId: string, id: number): boolean {
  return db.prepare(`DELETE FROM workflows WHERE id = ? AND guild_id = ?`).run(id, guildId).changes > 0;
}

export function getCommandPermissions(guildId: string) {
  return db
    .prepare(`SELECT * FROM guild_command_permissions WHERE guild_id = ? ORDER BY command_name ASC`)
    .all(guildId)
    .map((r: any) => ({ ...r, allow: Boolean(r.allow) }));
}

export function upsertCommandPermission(guildId: string, commandName: string, roleId: string, allow: boolean) {
  db.prepare(`
    INSERT INTO guild_command_permissions (guild_id, command_name, role_id, allow, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, command_name, role_id) DO UPDATE SET allow = excluded.allow, updated_at = excluded.updated_at
  `).run(guildId, commandName, roleId, allow ? 1 : 0, new Date().toISOString());
  return getCommandPermissions(guildId);
}

export function deleteCommandPermission(guildId: string, id: number): boolean {
  return db.prepare(`DELETE FROM guild_command_permissions WHERE id = ? AND guild_id = ?`).run(id, guildId).changes > 0;
}

export function getServerBackups(guildId: string) {
  return db.prepare(`SELECT id, guild_id, guild_name, created_by, created_at, length(snapshot_json) AS size_bytes FROM server_backups WHERE guild_id = ? ORDER BY id DESC LIMIT 30`).all(guildId);
}

export function createServerBackupRecord(params: {
  guildId: string;
  guildName: string;
  snapshot: unknown;
  createdBy: string;
}) {
  const res = db
    .prepare(`INSERT INTO server_backups (guild_id, guild_name, snapshot_json, created_by, created_at) VALUES (?, ?, ?, ?, ?)`)
    .run(params.guildId, params.guildName, JSON.stringify(params.snapshot), params.createdBy, new Date().toISOString());
  return db.prepare(`SELECT id, guild_id, guild_name, created_by, created_at, length(snapshot_json) AS size_bytes FROM server_backups WHERE id = ?`).get(res.lastInsertRowid);
}

export function getGuildFeatureSummary(guildId: string) {
  const automod = db.prepare(`SELECT enabled FROM guild_automod WHERE guild_id = ?`).get(guildId) as { enabled: number } | undefined;
  const welcome = db.prepare(`SELECT welcome_enabled, leave_enabled FROM guild_welcome WHERE guild_id = ?`).get(guildId) as { welcome_enabled: number; leave_enabled: number } | undefined;
  const economy = db.prepare(`SELECT enabled FROM guild_economy_configs WHERE guild_id = ?`).get(guildId) as { enabled: number } | undefined;
  const leveling = db.prepare(`SELECT enabled FROM guild_level_configs WHERE guild_id = ?`).get(guildId) as { enabled: number } | undefined;
  const tickets = db.prepare(`SELECT enabled FROM guild_ticket_configs WHERE guild_id = ?`).get(guildId) as { enabled: number } | undefined;
  const starboard = db.prepare(`SELECT enabled FROM starboard_configs WHERE guild_id = ?`).get(guildId) as { enabled: number } | undefined;
  const tempVoice = db.prepare(`SELECT enabled FROM temp_voice_configs WHERE guild_id = ?`).get(guildId) as { enabled: number } | undefined;
  const ai = db.prepare(`SELECT enabled, admin_enabled, allowed_model, daily_limit, requests_today, total_requests FROM guild_ai_configs WHERE guild_id = ?`).get(guildId) as any;

  return {
    automod: Boolean(automod?.enabled),
    welcome: Boolean(welcome?.welcome_enabled),
    goodbye: Boolean(welcome?.leave_enabled),
    economy: Boolean(economy?.enabled),
    leveling: leveling ? Boolean(leveling.enabled) : true,
    tickets: Boolean(tickets?.enabled),
    starboard: Boolean(starboard?.enabled),
    tempVoice: Boolean(tempVoice?.enabled),
    aiChat: Boolean(ai?.enabled),
    aiAdmin: ai?.admin_enabled === undefined ? true : Boolean(ai.admin_enabled),
    aiModel: (ai?.allowed_model as string) || 'gemini-4-hydrogen',
    aiDailyLimit: Number(ai?.daily_limit ?? 50),
    aiRequestsToday: Number(ai?.requests_today ?? 0),
    aiTotalRequests: Number(ai?.total_requests ?? 0),
  };
}

