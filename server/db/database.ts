import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const explicitDbPath = process.env.SAJILO_DB_PATH ? path.resolve(process.env.SAJILO_DB_PATH) : null;
const sajilobotPath = path.resolve(process.cwd(), 'data', 'sajilobot.sqlite');
const defaultDbPath = path.resolve(process.cwd(), 'data', 'sajilo.db');
const dbPath =
  explicitDbPath ??
  (fs.existsSync(sajilobotPath) && !fs.existsSync(defaultDbPath) ? sajilobotPath : defaultDbPath);

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function getDatabasePath(): string {
  return dbPath;
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      discord_id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      global_name TEXT,
      avatar TEXT,
      email TEXT,
      is_banned INTEGER NOT NULL DEFAULT 0,
      last_login_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      discord_id TEXT NOT NULL,
      access_token TEXT NOT NULL,
      guilds_json TEXT NOT NULL DEFAULT '[]',
      guilds_fetched_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (discord_id) REFERENCES users(discord_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS oauth_states (
      state TEXT PRIMARY KEY,
      redirect_uri TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS owner_credentials (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      username TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      claimed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS owner_sessions (
      token TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guild_settings (
      guild_id TEXT PRIMARY KEY,
      guild_name TEXT NOT NULL DEFAULT '',
      prefix TEXT NOT NULL DEFAULT '!',
      locale TEXT NOT NULL DEFAULT 'en',
      mod_log_channel TEXT NOT NULL DEFAULT '',
      mute_role_id TEXT NOT NULL DEFAULT '',
      disabled_commands_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guild_automod (
      guild_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0,
      anti_spam INTEGER NOT NULL DEFAULT 0,
      anti_links INTEGER NOT NULL DEFAULT 0,
      anti_invites INTEGER NOT NULL DEFAULT 0,
      caps_filter INTEGER NOT NULL DEFAULT 0,
      caps_threshold INTEGER NOT NULL DEFAULT 75,
      banned_words_json TEXT NOT NULL DEFAULT '[]',
      action TEXT NOT NULL DEFAULT 'delete',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guild_welcome (
      guild_id TEXT PRIMARY KEY,
      welcome_enabled INTEGER NOT NULL DEFAULT 0,
      welcome_channel_id TEXT NOT NULL DEFAULT '',
      welcome_message TEXT NOT NULL DEFAULT 'Welcome {user} to {server}!',
      welcome_embed INTEGER NOT NULL DEFAULT 1,
      leave_enabled INTEGER NOT NULL DEFAULT 0,
      leave_channel_id TEXT NOT NULL DEFAULT '',
      leave_message TEXT NOT NULL DEFAULT '{user} has left {server}.',
      auto_role_id TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guild_ticket_configs (
      guild_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0,
      category_id TEXT NOT NULL DEFAULT '',
      support_role_id TEXT NOT NULL DEFAULT '',
      transcript_channel_id TEXT NOT NULL DEFAULT '',
      panel_title TEXT NOT NULL DEFAULT 'Support Tickets',
      panel_description TEXT NOT NULL DEFAULT 'Open a support ticket to speak with server moderators.',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      subject TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      claimed_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS moderation_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      target_user_id TEXT NOT NULL,
      target_username TEXT NOT NULL,
      moderator_id TEXT NOT NULL,
      moderator_username TEXT NOT NULL,
      action TEXT NOT NULL,
      reason TEXT NOT NULL,
      duration TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS giveaways (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL DEFAULT '',
      prize TEXT NOT NULL,
      winner_count INTEGER NOT NULL DEFAULT 1,
      ends_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      entries_count INTEGER NOT NULL DEFAULT 0,
      winners_json TEXT NOT NULL DEFAULT '[]',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guild_economy_configs (
      guild_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0,
      currency_name TEXT NOT NULL DEFAULT 'Credits',
      currency_symbol TEXT NOT NULL DEFAULT '◈',
      daily_amount INTEGER NOT NULL DEFAULT 250,
      work_min INTEGER NOT NULL DEFAULT 50,
      work_max INTEGER NOT NULL DEFAULT 200,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS economy_balances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      balance INTEGER NOT NULL DEFAULT 0,
      bank INTEGER NOT NULL DEFAULT 0,
      last_daily_at TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(guild_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS guild_ai_configs (
      guild_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0,
      channel_id TEXT NOT NULL DEFAULT '',
      system_prompt TEXT NOT NULL DEFAULT 'You are SAJILO, a concise and helpful Discord server assistant.',
      tone TEXT NOT NULL DEFAULT 'professional',
      mod_assist INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS premium_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_name TEXT NOT NULL,
      plan TEXT NOT NULL,
      status TEXT NOT NULL,
      expires_at TEXT,
      assigned_by TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS global_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      published_by TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL DEFAULT '',
      actor_id TEXT NOT NULL DEFAULT '',
      actor_name TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bot_connection_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      level TEXT NOT NULL,
      event TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_errors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      message TEXT NOT NULL,
      stack TEXT NOT NULL DEFAULT '',
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      guild_id TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      category TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_activity_logs_guild ON activity_logs(guild_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_mod_cases_guild ON moderation_cases(guild_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tickets_guild ON tickets(guild_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_giveaways_guild ON giveaways(guild_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_economy_guild ON economy_balances(guild_id, balance DESC);

    CREATE TABLE IF NOT EXISTS guild_levels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      xp INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 0,
      messages_count INTEGER NOT NULL DEFAULT 0,
      last_xp_at INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(guild_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS guild_level_configs (
      guild_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      xp_per_message INTEGER NOT NULL DEFAULT 15,
      cooldown_seconds INTEGER NOT NULL DEFAULT 30,
      announce_channel_id TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guild_mod_configs (
      guild_id TEXT PRIMARY KEY,
      warn_threshold INTEGER NOT NULL DEFAULT 3,
      auto_action TEXT NOT NULL DEFAULT 'none',
      log_channel_id TEXT NOT NULL DEFAULT '',
      dm_on_action INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guild_command_permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      command_name TEXT NOT NULL,
      role_id TEXT NOT NULL,
      allow INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      UNIQUE(guild_id, command_name, role_id)
    );

    CREATE TABLE IF NOT EXISTS auto_responses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      trigger_text TEXT NOT NULL,
      response_text TEXT NOT NULL,
      match_mode TEXT NOT NULL DEFAULT 'contains',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS custom_commands (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      name TEXT NOT NULL,
      response_text TEXT NOT NULL,
      embed INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(guild_id, name)
    );

    CREATE TABLE IF NOT EXISTS workflows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      name TEXT NOT NULL,
      trigger_event TEXT NOT NULL,
      action_type TEXT NOT NULL,
      target_channel_id TEXT NOT NULL DEFAULT '',
      action_payload TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS server_backups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      guild_name TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ticket_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      support_role_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(guild_id, name)
    );

    CREATE TABLE IF NOT EXISTS giveaway_entries (
      giveaway_id INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY(giveaway_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS polls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      message_id TEXT NOT NULL DEFAULT '',
      question TEXT NOT NULL,
      options_json TEXT NOT NULL,
      votes_json TEXT NOT NULL DEFAULT '{}',
      ends_at TEXT,
      closed INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reaction_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      emoji TEXT NOT NULL,
      role_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(guild_id, message_id, emoji)
    );

    CREATE TABLE IF NOT EXISTS starboard_configs (
      guild_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0,
      channel_id TEXT NOT NULL DEFAULT '',
      threshold INTEGER NOT NULL DEFAULT 3,
      emoji TEXT NOT NULL DEFAULT '⭐',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS starboard_messages (
      source_message_id TEXT PRIMARY KEY,
      guild_id TEXT NOT NULL,
      starboard_message_id TEXT NOT NULL,
      star_count INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewer_notes TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT NOT NULL DEFAULT '',
      channel_id TEXT NOT NULL DEFAULT '',
      message_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS temp_voice_configs (
      guild_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0,
      lobby_channel_id TEXT NOT NULL DEFAULT '',
      category_id TEXT NOT NULL DEFAULT '',
      name_template TEXT NOT NULL DEFAULT '{user} Channel',
      user_limit INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS temp_voice_channels (
      channel_id TEXT PRIMARY KEY,
      guild_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS music_queues (
      guild_id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL DEFAULT '',
      text_channel_id TEXT NOT NULL DEFAULT '',
      current_index INTEGER NOT NULL DEFAULT 0,
      loop_mode TEXT NOT NULL DEFAULT 'off',
      volume INTEGER NOT NULL DEFAULT 80,
      paused INTEGER NOT NULL DEFAULT 0,
      tracks_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_levels_guild ON guild_levels(guild_id, xp DESC);
    CREATE INDEX IF NOT EXISTS idx_autoresponse_guild ON auto_responses(guild_id);
    CREATE INDEX IF NOT EXISTS idx_suggestions_guild ON suggestions(guild_id, id DESC);
  `);

  // Safe column migrations for existing databases
  const economyCols = db.prepare(`PRAGMA table_info(economy_balances)`).all() as Array<{ name: string }>;
  if (!economyCols.some((c) => c.name === 'last_weekly_at')) {
    db.exec(`ALTER TABLE economy_balances ADD COLUMN last_weekly_at TEXT`);
  }

  const oauthStateCols = db.prepare(`PRAGMA table_info(oauth_states)`).all() as Array<{ name: string }>;
  if (!oauthStateCols.some((c) => c.name === 'frontend_origin')) {
    db.exec(`ALTER TABLE oauth_states ADD COLUMN frontend_origin TEXT NOT NULL DEFAULT ''`);
  }

  const aiCols = db.prepare(`PRAGMA table_info(guild_ai_configs)`).all() as Array<{ name: string }>;
  const addAiCol = (colName: string, ddl: string) => {
    if (!aiCols.some((c) => c.name === colName)) {
      db.exec(`ALTER TABLE guild_ai_configs ADD COLUMN ${ddl}`);
    }
  };
  addAiCol('admin_enabled', `admin_enabled INTEGER NOT NULL DEFAULT 1`);
  addAiCol('allowed_model', `allowed_model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen'`);
  addAiCol('daily_limit', `daily_limit INTEGER NOT NULL DEFAULT 50`);
  addAiCol('requests_today', `requests_today INTEGER NOT NULL DEFAULT 0`);
  addAiCol('last_reset_date', `last_reset_date TEXT NOT NULL DEFAULT ''`);
  addAiCol('total_requests', `total_requests INTEGER NOT NULL DEFAULT 0`);
  addAiCol('last_used_at', `last_used_at TEXT`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS premium_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subscription_id INTEGER,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_name TEXT NOT NULL,
      action TEXT NOT NULL,
      plan TEXT NOT NULL,
      previous_status TEXT NOT NULL DEFAULT '',
      new_status TEXT NOT NULL DEFAULT '',
      expires_at TEXT,
      actor TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL DEFAULT '',
      user_id TEXT NOT NULL DEFAULT '',
      username TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'dashboard',
      model TEXT NOT NULL,
      prompt_chars INTEGER NOT NULL DEFAULT 0,
      response_chars INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_premium_history_target ON premium_history(target_type, target_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_guild ON ai_usage_logs(guild_id, id DESC);
  `);

  const now = new Date().toISOString();
  const insertGlobal = db.prepare(`
    INSERT OR IGNORE INTO global_settings (key, value, updated_at)
    VALUES (?, ?, ?)
  `);
  insertGlobal.run('bot_prefix', '!', now);
  insertGlobal.run('bot_status_text', 'SAJILO Control Plane', now);
  insertGlobal.run('maintenance_mode', 'false', now);
  insertGlobal.run('ai_globally_enabled', 'true', now);
  insertGlobal.run('discord_oauth_redirect_url', '', now);
  insertGlobal.run(
    'plan_config_free',
    JSON.stringify({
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
    }),
    now
  );
  insertGlobal.run(
    'plan_config_premium',
    JSON.stringify({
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
    }),
    now
  );
  insertGlobal.run(
    'plan_config_enterprise',
    JSON.stringify({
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
    }),
    now
  );
}
