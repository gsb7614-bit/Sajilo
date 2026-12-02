export type SectionId =
  | 'overview'
  | 'servers'
  | 'commands'
  | 'moderation'
  | 'tickets'
  | 'automod'
  | 'welcome'
  | 'economy'
  | 'leveling'
  | 'giveaways'
  | 'polls'
  | 'reaction-roles'
  | 'suggestions'
  | 'music'
  | 'temp-voice'
  | 'ai-chat'
  | 'ai-admin'
  | 'analytics'
  | 'settings'
  | 'logs'
  | 'premium'
  | 'support'
  | 'owner';

export interface DiscordUser {
  discordId: string;
  username: string;
  globalName: string | null;
  avatarUrl: string | null;
}

export interface DiscordGuildSummary {
  id: string;
  name: string;
  iconUrl: string | null;
  owner: boolean;
  permissions: string;
  canManage: boolean;
  botPresent: boolean | null;
  memberCount?: number | null;
  isPremium?: boolean;
  planTier?: 'free' | 'pro' | 'enterprise';
  configuredModulesCount?: number;
}

export interface BotSnapshot {
  tokenConfigured: boolean;
  status: 'offline' | 'connecting' | 'online' | 'error' | 'not_configured';
  isConnected: boolean;
  botUser: {
    id: string;
    username: string;
    tag: string;
    avatarUrl: string | null;
  } | null;
  guildCount: number | null;
  guilds: Array<{
    id: string;
    name: string;
    memberCount: number;
    iconUrl: string | null;
    ownerId: string;
    joinedAt: string | null;
  }>;
  wsPingMs: number | null;
  processUptimeSeconds: number;
  connectedAt: string | null;
  intentsMode: 'full' | 'standard' | 'none';
  lastError: string | null;
  registeredCommandsCount: number;
  discordGlobalCommandsCount?: number | null;
  missingDiscordCommands?: string[];
  commandSyncError?: string | null;
  commandSyncStatus: string;
  lastCommandSyncAt: string | null;
  connectionLogs: Array<{
    id: number;
    level: 'info' | 'warn' | 'error';
    event: string;
    message: string;
    created_at: string;
  }>;
}

export interface OverviewAggregate {
  openTickets: number;
  totalTickets: number;
  activeGiveaways: number;
  moderationCases: number;
  modWarnCases: number;
  economyAccounts: number;
  economyCirculation: number;
  xpTrackedMembers: number;
  activePolls: number;
  pendingSuggestions: number;
  aiRequestsTotal: number;
  aiAdminEnabledServers: number;
  aiChatEnabledServers: number;
}

export interface StatusResponse {
  oauthConfigured: boolean;
  discordRedirectUri?: string;
  isCustomRedirectUri?: boolean;
  bot: BotSnapshot;
  totalBotMembers?: number;
  overviewAggregate?: OverviewAggregate;
  globalOverviewAggregate?: OverviewAggregate;
  activeGuildFilter?: string | null;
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
  globalSettings: Record<string, string>;
  announcements: Array<{
    id: number;
    title: string;
    body: string;
    severity: string;
    published_by: string;
    created_at: string;
  }>;
  recentActivity: Array<{
    id: number;
    guild_id: string;
    actor_name: string;
    category: string;
    action: string;
    details: string;
    created_at: string;
  }>;
  dailyActivity: Array<{
    day: string;
    count: number;
  }>;
  registeredCommandsCount: number;
  authenticatedUser: DiscordUser | null;
}

export interface CommandOptionDef {
  name: string;
  description: string;
  type: number;
  required?: boolean;
  min_value?: number;
  max_value?: number;
  choices?: Array<{ name: string; value: string | number }>;
  options?: CommandOptionDef[];
}

export interface RegisteredCommand {
  name: string;
  description: string;
  category: string;
  usage: string;
  permissions: string;
  cooldownSeconds: number;
  premiumOnly: boolean;
  slashOptions?: CommandOptionDef[];
  hasHandler?: boolean;
  registeredWithDiscord?: boolean | null;
  configurableSection?: string;
}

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

export interface GuildBundle {
  settings: {
    guildId: string;
    guildName: string;
    prefix: string;
    locale: string;
    modLogChannel: string;
    muteRoleId: string;
    disabledCommands: string[];
    updatedAt: string;
  };
  automod: {
    guildId: string;
    enabled: boolean;
    antiSpam: boolean;
    antiLinks: boolean;
    antiInvites: boolean;
    capsFilter: boolean;
    capsThreshold: number;
    bannedWords: string[];
    action: string;
    updatedAt: string;
  };
  welcome: {
    guildId: string;
    welcomeEnabled: boolean;
    welcomeChannelId: string;
    welcomeMessage: string;
    welcomeEmbed: boolean;
    leaveEnabled: boolean;
    leaveChannelId: string;
    leaveMessage: string;
    autoRoleId: string;
    updatedAt: string;
  };
  ticketConfig: {
    guildId: string;
    enabled: boolean;
    categoryId: string;
    supportRoleId: string;
    transcriptChannelId: string;
    panelTitle: string;
    panelDescription: string;
    updatedAt: string;
  };
  ticketCategories: Array<{
    id: number;
    guild_id: string;
    name: string;
    description: string;
    support_role_id: string;
    created_at: string;
  }>;
  tickets: Array<{
    id: number;
    guild_id: string;
    user_id: string;
    username: string;
    subject: string;
    status: 'open' | 'closed';
    claimed_by: string;
    created_at: string;
    closed_at: string | null;
  }>;
  modConfig: {
    guildId: string;
    warnThreshold: number;
    autoAction: 'none' | 'timeout' | 'kick' | 'ban';
    logChannelId: string;
    dmOnAction: boolean;
    updatedAt: string;
  };
  moderationCases: Array<{
    id: number;
    guild_id: string;
    target_user_id: string;
    target_username: string;
    moderator_id: string;
    moderator_username: string;
    action: string;
    reason: string;
    duration: string;
    created_at: string;
  }>;
  giveaways: Array<{
    id: number;
    guild_id: string;
    channel_id: string;
    prize: string;
    winner_count: number;
    ends_at: string;
    status: 'active' | 'ended';
    entries_count: number;
    created_by: string;
    created_at: string;
  }>;
  economyConfig: {
    guildId: string;
    enabled: boolean;
    currencyName: string;
    currencySymbol: string;
    dailyAmount: number;
    workMin: number;
    workMax: number;
    updatedAt: string;
  };
  economyBalances: Array<{
    id: number;
    guild_id: string;
    user_id: string;
    username: string;
    balance: number;
    bank: number;
    updated_at: string;
  }>;
  levelConfig: {
    guildId: string;
    enabled: boolean;
    xpPerMessage: number;
    cooldownSeconds: number;
    announceChannelId: string;
    updatedAt: string;
  };
  levelLeaderboard: Array<{
    user_id: string;
    username: string;
    xp: number;
    level: number;
    messages_count: number;
  }>;
  polls: Array<{
    id: number;
    guild_id: string;
    channel_id: string;
    question: string;
    options: string[];
    votes: Record<string, string>;
    ends_at: string | null;
    closed: boolean;
    created_by: string;
    created_at: string;
  }>;
  reactionRoles: Array<{
    id: number;
    guild_id: string;
    channel_id: string;
    message_id: string;
    emoji: string;
    role_id: string;
    created_at: string;
  }>;
  suggestions: Array<{
    id: number;
    guild_id: string;
    user_id: string;
    username: string;
    content: string;
    status: 'pending' | 'approved' | 'denied' | 'implemented';
    reviewer_notes: string;
    reviewed_by: string;
    channel_id: string;
    created_at: string;
    updated_at: string;
  }>;
  starboardConfig: {
    guildId: string;
    enabled: boolean;
    channelId: string;
    threshold: number;
    emoji: string;
  };
  starboardMessages: Array<{
    id: number;
    guild_id: string;
    source_message_id: string;
    starboard_message_id: string;
    star_count: number;
    created_at: string;
  }>;
  tempVoiceConfig: {
    guildId: string;
    enabled: boolean;
    lobbyChannelId: string;
    categoryId: string;
    nameTemplate: string;
    userLimit: number;
  };
  tempVoiceChannels: Array<{
    channel_id: string;
    guild_id: string;
    owner_id: string;
    created_at: string;
  }>;
  musicQueue: {
    guildId: string;
    channelId: string;
    textChannelId: string;
    currentIndex: number;
    loopMode: 'off' | 'track' | 'queue';
    volume: number;
    paused: boolean;
    tracks: Array<{
      title: string;
      query: string;
      requestedBy: string;
      durationLabel: string;
      addedAt: string;
    }>;
  };
  autoResponses: Array<{
    id: number;
    guild_id: string;
    trigger_text: string;
    response_text: string;
    match_mode: string;
    created_by: string;
    created_at: string;
  }>;
  customCommands: Array<{
    id: number;
    guild_id: string;
    name: string;
    response_text: string;
    embed: number;
    created_by: string;
    created_at: string;
  }>;
  workflows: Array<{
    id: number;
    guild_id: string;
    name: string;
    trigger_event: string;
    action_type: string;
    target_channel_id: string;
    action_payload: string;
    enabled: boolean;
    created_by: string;
    created_at: string;
  }>;
  commandPermissions: Array<{
    id: number;
    guild_id: string;
    command_name: string;
    role_id: string;
    allow: boolean;
    updated_at: string;
  }>;
  backups: Array<{
    id: number;
    guild_id: string;
    guild_name: string;
    created_by: string;
    created_at: string;
    size_bytes: number;
  }>;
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
  aiUsage: {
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
  effectivePlan: {
    tier: 'free' | 'pro' | 'enterprise';
    isPremium: boolean;
    subscription: any;
    planConfig: FeaturePlanConfig;
  };
}
