import {
  ActivityType,
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  REST,
  Routes,
} from 'discord.js';
import { db } from '../db/database.ts';
import {
  getAllGlobalSettings,
  getBotConnectionLogs,
  getGuildWelcome,
  getStarboardConfig,
  getTempVoiceConfig,
  hasActivePremium,
  logActivity,
  logBotConnection,
  recordAppError,
} from '../db/repositories.ts';
import {
  buildDiscordCommandPayloads,
  REGISTERED_COMMANDS,
  validateCommandDefinitions,
} from './commands.ts';
import { handleMessageHooks, handleSlashCommand } from './commandHandlers.ts';

function cleanEnv(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function getBotTokenFromEnv(): string {
  return cleanEnv(process.env.DISCORD_BOT_TOKEN) || cleanEnv(process.env.DISCORD_TOKEN);
}

function resolveApplicationId(): string | null {
  if (state.client?.application?.id) return state.client.application.id;
  if (state.client?.user?.id) return state.client.user.id;
  const envId =
    cleanEnv(process.env.DISCORD_CLIENT_ID) ||
    cleanEnv(process.env.DISCORD_APPLICATION_ID) ||
    cleanEnv(process.env.DISCORD_APP_ID);
  return /^\d{15,22}$/.test(envId) ? envId : null;
}

export type BotConnectionState = 'offline' | 'connecting' | 'online' | 'error' | 'not_configured';

interface ManagerState {
  client: Client | null;
  status: BotConnectionState;
  lastError: string | null;
  connectedAt: string | null;
  intentsMode: 'full' | 'standard' | 'none';
  commandSyncStatus: string;
  lastCommandSyncAt: string | null;
  discordGlobalCommandsCount: number | null;
  missingDiscordCommands: string[];
  commandSyncError: string | null;
}

const state: ManagerState = {
  client: null,
  status: 'offline',
  lastError: null,
  connectedAt: null,
  intentsMode: 'none',
  commandSyncStatus: 'Not verified with Discord yet',
  lastCommandSyncAt: null,
  discordGlobalCommandsCount: null,
  missingDiscordCommands: [],
  commandSyncError: null,
};

async function refreshOrAutoSyncGlobalCommands(): Promise<void> {
  const inspection = await fetchDiscordRegisteredCommands();
  if (!inspection.ok) {
    state.commandSyncError = inspection.error || 'Failed to query Discord commands.';
    state.commandSyncStatus = `Discord inspection error: ${state.commandSyncError}`;
    return;
  }

  state.discordGlobalCommandsCount = inspection.count;
  const remoteNames = new Set(inspection.commands.map((c) => c.name));
  state.missingDiscordCommands = REGISTERED_COMMANDS.map((c) => c.name).filter((n) => !remoteNames.has(n));

  if (state.missingDiscordCommands.length > 0 || inspection.count !== REGISTERED_COMMANDS.length) {
    logBotConnection(
      'info',
      'commands_auto_sync',
      `Discord currently has ${inspection.count} global command(s) while local registry defines ${REGISTERED_COMMANDS.length}. Syncing all ${REGISTERED_COMMANDS.length} commands with Discord...`
    );
    await syncBotSlashCommands({ scope: 'global' });
  } else {
    state.commandSyncError = null;
    state.commandSyncStatus = `Confirmed ${inspection.count}/${REGISTERED_COMMANDS.length} global commands registered with Discord`;
  }
}

function attachClientListeners(client: Client): void {
  client.once(Events.ClientReady, async (readyClient) => {
    state.status = 'online';
    state.lastError = null;
    state.connectedAt = new Date().toISOString();

    const settings = getAllGlobalSettings();
    const statusText = settings.bot_status_text || 'SAJILO Control Plane';
    try {
      readyClient.user.setPresence({
        activities: [{ name: statusText, type: ActivityType.Watching }],
        status: 'online',
      });
    } catch {
      // Presence update is non-critical
    }

    logBotConnection(
      'info',
      'gateway_ready',
      `Connected as ${readyClient.user.tag} (${readyClient.user.id}) across ${readyClient.guilds.cache.size} servers [${state.intentsMode} intents]`
    );

    void refreshOrAutoSyncGlobalCommands();
  });

  client.on(Events.Error, (err) => {
    state.lastError = err.message;
    logBotConnection('error', 'client_error', err.message);
    recordAppError('discord_client', err);
  });

  client.on(Events.Warn, (warning) => {
    logBotConnection('warn', 'client_warn', warning);
  });

  client.on(Events.ShardDisconnect, (event, shardId) => {
    state.status = 'offline';
    logBotConnection('warn', 'shard_disconnect', `Shard ${shardId} disconnected (code ${event.code})`);
  });

  client.on(Events.ShardReconnecting, (shardId) => {
    state.status = 'connecting';
    logBotConnection('info', 'shard_reconnecting', `Shard ${shardId} attempting reconnect`);
  });

  client.on(Events.ShardResume, (shardId, replayedEvents) => {
    state.status = 'online';
    logBotConnection('info', 'shard_resume', `Shard ${shardId} resumed (${replayedEvents} events replayed)`);
  });

  client.on(Events.GuildCreate, (guild) => {
    logBotConnection('info', 'guild_join', `Joined server ${guild.name} (${guild.id})`);
    logActivity({
      guildId: guild.id,
      category: 'bot',
      action: 'guild_joined',
      details: `Bot added to ${guild.name} (${guild.memberCount} members)`,
    });
  });

  client.on(Events.GuildDelete, (guild) => {
    logBotConnection('info', 'guild_leave', `Removed from server ${guild.name} (${guild.id})`);
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    try {
      const welcome = getGuildWelcome(member.guild.id);
      if (welcome.autoRoleId) {
        await member.roles.add(welcome.autoRoleId).catch(() => {});
      }
      if (welcome.welcomeEnabled && welcome.welcomeChannelId) {
        const channel = member.guild.channels.cache.get(welcome.welcomeChannelId);
        if (channel && channel.isTextBased()) {
          const content = welcome.welcomeMessage
            .replace(/\{user\}/g, `<@${member.id}>`)
            .replace(/\{username\}/g, member.user.username)
            .replace(/\{server\}/g, member.guild.name);
          await channel.send({ content });
          logActivity({
            guildId: member.guild.id,
            actorId: member.id,
            actorName: member.user.username,
            category: 'welcome',
            action: 'welcome_dispatched',
            details: `Welcomed ${member.user.username} in #${channel.id}`,
          });
        }
      }

      if (hasActivePremium(member.guild.id)) {
        const wfs = db
          .prepare(`SELECT target_channel_id, action_payload FROM workflows WHERE guild_id = ? AND enabled = 1 AND trigger_event = 'member_join'`)
          .all(member.guild.id) as Array<{ target_channel_id: string; action_payload: string }>;
        for (const wf of wfs) {
          const ch = member.guild.channels.cache.get(wf.target_channel_id);
          if (ch && ch.isTextBased()) {
            await ch.send({
              content: wf.action_payload
                .replace(/\{user\}/g, `<@${member.id}>`)
                .replace(/\{server\}/g, member.guild.name),
            }).catch(() => {});
          }
        }
      }
    } catch (err) {
      recordAppError('discord_welcome', err);
    }
  });

  client.on(Events.GuildMemberRemove, async (member) => {
    try {
      const welcome = getGuildWelcome(member.guild.id);
      if (!welcome.leaveEnabled || !welcome.leaveChannelId) return;
      const channel = member.guild.channels.cache.get(welcome.leaveChannelId);
      if (!channel || !channel.isTextBased()) return;
      const content = welcome.leaveMessage
        .replace(/\{user\}/g, member.user.username)
        .replace(/\{username\}/g, member.user.username)
        .replace(/\{server\}/g, member.guild.name);
      await channel.send({ content });
    } catch (err) {
      recordAppError('discord_goodbye', err);
    }
  });

  client.on(Events.MessageCreate, async (message) => {
    await handleMessageHooks(message);
  });

  client.on(Events.MessageReactionAdd, async (reaction, user) => {
    if (user.bot || !reaction.message.guild) return;
    try {
      if (reaction.partial) await reaction.fetch().catch(() => {});
      const guild = reaction.message.guild;
      const emojiName = reaction.emoji.name || reaction.emoji.toString();

      // Reaction Role grant
      const rr = db
        .prepare(`SELECT role_id FROM reaction_roles WHERE guild_id = ? AND message_id = ? AND emoji = ?`)
        .get(guild.id, reaction.message.id, emojiName) as { role_id: string } | undefined;
      if (rr) {
        const member = await guild.members.fetch(user.id).catch(() => null);
        if (member) await member.roles.add(rr.role_id).catch(() => {});
      }

      // Starboard check
      const sb = getStarboardConfig(guild.id);
      if (sb.enabled && sb.channelId && emojiName === sb.emoji && (reaction.count ?? 0) >= sb.threshold) {
        const existing = db
          .prepare(`SELECT starboard_message_id FROM starboard_messages WHERE source_message_id = ?`)
          .get(reaction.message.id) as { starboard_message_id: string } | undefined;
        if (!existing) {
          const targetCh = guild.channels.cache.get(sb.channelId);
          if (targetCh && targetCh.isTextBased()) {
            const msg = reaction.message;
            const author = msg.author?.username || 'Member';
            const posted = await targetCh.send({
              content: `${sb.emoji} **${reaction.count}** in <#${msg.channelId}> · **${author}**\n${msg.content || '(Attachment)'}\n${msg.url}`,
            }).catch(() => null);
            if (posted) {
              db.prepare(`
                INSERT OR REPLACE INTO starboard_messages (source_message_id, guild_id, starboard_message_id, star_count, created_at)
                VALUES (?, ?, ?, ?, ?)
              `).run(msg.id, guild.id, posted.id, reaction.count ?? sb.threshold, new Date().toISOString());
            }
          }
        }
      }
    } catch (err) {
      recordAppError('discord_reaction_add', err);
    }
  });

  client.on(Events.MessageReactionRemove, async (reaction, user) => {
    if (user.bot || !reaction.message.guild) return;
    try {
      const emojiName = reaction.emoji.name || reaction.emoji.toString();
      const rr = db
        .prepare(`SELECT role_id FROM reaction_roles WHERE guild_id = ? AND message_id = ? AND emoji = ?`)
        .get(reaction.message.guild.id, reaction.message.id, emojiName) as { role_id: string } | undefined;
      if (rr) {
        const member = await reaction.message.guild.members.fetch(user.id).catch(() => null);
        if (member) await member.roles.remove(rr.role_id).catch(() => {});
      }
    } catch (err) {
      recordAppError('discord_reaction_remove', err);
    }
  });

  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    try {
      const guild = newState.guild || oldState.guild;
      if (!guild || !hasActivePremium(guild.id)) return;
      const cfg = getTempVoiceConfig(guild.id);
      if (cfg.enabled && cfg.lobbyChannelId && newState.channelId === cfg.lobbyChannelId && newState.member) {
        const channelName = cfg.nameTemplate.replace(/\{user\}/g, newState.member.displayName).slice(0, 90);
        const created = await guild.channels.create({
          name: channelName,
          type: ChannelType.GuildVoice,
          parent: cfg.categoryId || undefined,
          userLimit: cfg.userLimit > 0 ? cfg.userLimit : undefined,
        }).catch(() => null);
        if (created) {
          db.prepare(`INSERT OR REPLACE INTO temp_voice_channels (channel_id, guild_id, owner_id, created_at) VALUES (?, ?, ?, ?)`)
            .run(created.id, guild.id, newState.member.id, new Date().toISOString());
          await newState.member.voice.setChannel(created.id).catch(() => {});
        }
      }

      if (oldState.channelId && oldState.channel && oldState.channel.members.size === 0) {
        const row = db
          .prepare(`SELECT channel_id FROM temp_voice_channels WHERE channel_id = ? AND guild_id = ?`)
          .get(oldState.channelId, guild.id) as { channel_id: string } | undefined;
        if (row) {
          await oldState.channel.delete('Empty temporary voice channel').catch(() => {});
          db.prepare(`DELETE FROM temp_voice_channels WHERE channel_id = ?`).run(oldState.channelId);
        }
      }
    } catch (err) {
      recordAppError('discord_tempvoice', err);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    try {
      await handleSlashCommand(client, interaction);
    } catch (err) {
      recordAppError(`slash_${interaction.commandName}`, err);
      const errMsg = err instanceof Error ? err.message : 'Command execution failed.';
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: `Error: ${errMsg}` }).catch(() => {});
      } else {
        await interaction.reply({ content: `Error: ${errMsg}`, ephemeral: true }).catch(() => {});
      }
    }
  });
}

async function destroyExistingClient(): Promise<void> {
  if (state.client) {
    try {
      state.client.removeAllListeners();
      await state.client.destroy();
    } catch {
      // ignore destroy errors
    }
    state.client = null;
  }
}

export async function connectBot(): Promise<{ ok: boolean; status: BotConnectionState; message: string }> {
  const token = getBotTokenFromEnv();
  if (!token) {
    await destroyExistingClient();
    state.status = 'not_configured';
    state.lastError = 'DISCORD_BOT_TOKEN is not set in server environment variables.';
    state.connectedAt = null;
    state.intentsMode = 'none';
    logBotConnection('warn', 'token_missing', state.lastError);
    return { ok: false, status: state.status, message: state.lastError };
  }

  await destroyExistingClient();
  state.status = 'connecting';
  state.lastError = null;

  const tryLogin = async (withPrivilegedIntents: boolean) => {
    const intents = withPrivilegedIntents
      ? [
          GatewayIntentBits.Guilds,
          GatewayIntentBits.GuildMessages,
          GatewayIntentBits.GuildModeration,
          GatewayIntentBits.GuildMessageReactions,
          GatewayIntentBits.GuildVoiceStates,
          GatewayIntentBits.GuildMembers,
          GatewayIntentBits.MessageContent,
        ]
      : [
          GatewayIntentBits.Guilds,
          GatewayIntentBits.GuildMessages,
          GatewayIntentBits.GuildModeration,
          GatewayIntentBits.GuildMessageReactions,
          GatewayIntentBits.GuildVoiceStates,
        ];

    state.intentsMode = withPrivilegedIntents ? 'full' : 'standard';
    const client = new Client({ intents });
    state.client = client;
    attachClientListeners(client);

    logBotConnection(
      'info',
      'connect_attempt',
      `Connecting to Discord Gateway (${state.intentsMode} intents)...`
    );
    await client.login(token);
  };

  try {
    await tryLogin(true);
    return { ok: true, status: state.status, message: 'Bot connected to Discord Gateway.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('disallowed') || msg.includes('4014')) {
      logBotConnection(
        'warn',
        'privileged_intents_disallowed',
        'Privileged intents (GuildMembers / MessageContent) are disabled in Discord Developer Portal. Retrying with standard intents...'
      );
      await destroyExistingClient();
      try {
        await tryLogin(false);
        return {
          ok: true,
          status: state.status,
          message:
            'Bot connected with standard intents (enable Server Members & Message Content intents in Discord Developer Portal for full Welcome/Automod).',
        };
      } catch (fallbackErr) {
        const fbMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
        state.status = 'error';
        state.lastError = fbMsg;
        state.connectedAt = null;
        logBotConnection('error', 'connect_failed', fbMsg);
        recordAppError('discord_connect', fallbackErr);
        return { ok: false, status: state.status, message: fbMsg };
      }
    }

    state.status = 'error';
    state.lastError = msg;
    state.connectedAt = null;
    logBotConnection('error', 'connect_failed', msg);
    recordAppError('discord_connect', err);
    return { ok: false, status: state.status, message: msg };
  }
}

export async function fetchDiscordRegisteredCommands(guildId?: string): Promise<{
  ok: boolean;
  count: number;
  commands: Array<{ id: string; name: string; description: string }>;
  error: string | null;
}> {
  const token = getBotTokenFromEnv();
  const appId = resolveApplicationId();
  if (!token || !appId) {
    return {
      ok: false,
      count: 0,
      commands: [],
      error: !token ? 'DISCORD_BOT_TOKEN is missing.' : 'Discord Application ID could not be resolved.',
    };
  }

  try {
    const rest = new REST({ version: '10' }).setToken(token);
    const route =
      guildId && /^\d{15,22}$/.test(guildId)
        ? Routes.applicationGuildCommands(appId, guildId)
        : Routes.applicationCommands(appId);
    const data = (await rest.get(route)) as Array<{ id: string; name: string; description: string }>;
    const commands = Array.isArray(data) ? data : [];
    return { ok: true, count: commands.length, commands, error: null };
  } catch (err) {
    return {
      ok: false,
      count: 0,
      commands: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function syncBotSlashCommands(options?: {
  scope?: 'global' | 'guild';
  guildId?: string;
}): Promise<{
  ok: boolean;
  count: number;
  localCount: number;
  scope: 'global' | 'guild';
  missingCommands: string[];
  message: string;
}> {
  const scope: 'global' | 'guild' = options?.scope === 'guild' ? 'guild' : 'global';
  const guildId = options?.guildId?.trim();
  const token = getBotTokenFromEnv();
  const appId = resolveApplicationId();

  const validation = validateCommandDefinitions();
  if (!validation.valid) {
    const message = `Command schema validation failed: ${validation.errors.slice(0, 3).join('; ')}`;
    state.commandSyncError = message;
    state.commandSyncStatus = message;
    return {
      ok: false,
      count: 0,
      localCount: REGISTERED_COMMANDS.length,
      scope,
      missingCommands: REGISTERED_COMMANDS.map((c) => c.name),
      message,
    };
  }

  if (!token || !appId) {
    const message = !token
      ? 'Cannot sync slash commands: DISCORD_BOT_TOKEN is missing.'
      : 'Cannot sync slash commands: Discord Application ID could not be resolved.';
    state.commandSyncError = message;
    state.commandSyncStatus = message;
    return {
      ok: false,
      count: 0,
      localCount: REGISTERED_COMMANDS.length,
      scope,
      missingCommands: REGISTERED_COMMANDS.map((c) => c.name),
      message,
    };
  }

  if (scope === 'guild' && (!guildId || !/^\d{15,22}$/.test(guildId))) {
    return {
      ok: false,
      count: 0,
      localCount: REGISTERED_COMMANDS.length,
      scope,
      missingCommands: REGISTERED_COMMANDS.map((c) => c.name),
      message: 'Valid Discord Guild ID is required for guild command sync.',
    };
  }

  try {
    const rest = new REST({ version: '10' }).setToken(token);
    const payloads = buildDiscordCommandPayloads();
    const route =
      scope === 'guild' && guildId
        ? Routes.applicationGuildCommands(appId, guildId)
        : Routes.applicationCommands(appId);

    const registered = (await rest.put(route, { body: payloads })) as Array<{ id: string; name: string }>;
    const registeredCount = Array.isArray(registered) ? registered.length : 0;
    const remoteNames = new Set((Array.isArray(registered) ? registered : []).map((r) => r.name));
    const missing = REGISTERED_COMMANDS.map((c) => c.name).filter((n) => !remoteNames.has(n));

    if (scope === 'global') {
      state.discordGlobalCommandsCount = registeredCount;
      state.missingDiscordCommands = missing;
    }

    if (registeredCount !== payloads.length || missing.length > 0) {
      const msg = `Partial sync: Discord confirmed ${registeredCount}/${payloads.length} ${scope} commands.`;
      state.commandSyncError = msg;
      state.commandSyncStatus = msg;
      logBotConnection('warn', 'commands_partial_sync', msg);
      return {
        ok: false,
        count: registeredCount,
        localCount: payloads.length,
        scope,
        missingCommands: missing,
        message: msg,
      };
    }

    state.commandSyncError = null;
    state.lastCommandSyncAt = new Date().toISOString();
    state.commandSyncStatus =
      scope === 'guild'
        ? `Confirmed ${registeredCount}/${payloads.length} guild commands synced to ${guildId}`
        : `Confirmed ${registeredCount}/${payloads.length} global commands registered with Discord`;
    logBotConnection('info', 'commands_synced', state.commandSyncStatus);
    return {
      ok: true,
      count: registeredCount,
      localCount: payloads.length,
      scope,
      missingCommands: [],
      message: state.commandSyncStatus,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    state.commandSyncError = msg;
    state.commandSyncStatus = `Sync failed: ${msg}`;
    logBotConnection('error', 'commands_sync_failed', msg);
    recordAppError('discord_command_sync', err);
    return {
      ok: false,
      count: 0,
      localCount: REGISTERED_COMMANDS.length,
      scope,
      missingCommands: REGISTERED_COMMANDS.map((c) => c.name),
      message: msg,
    };
  }
}

export function updateBotPresence(statusText: string): void {
  if (state.client && state.client.isReady() && state.client.user) {
    state.client.user.setPresence({
      activities: [{ name: statusText || 'SAJILO Control Plane', type: ActivityType.Watching }],
      status: 'online',
    });
  }
}

export function getBotSnapshot() {
  const client = state.client;
  const isReady = Boolean(client && client.isReady() && client.user);

  const guilds =
    isReady && client
      ? Array.from(client.guilds.cache.values()).map((g) => ({
          id: g.id,
          name: g.name,
          memberCount: g.memberCount,
          iconUrl: g.iconURL({ size: 128 }),
          ownerId: g.ownerId,
          joinedAt: g.joinedAt ? g.joinedAt.toISOString() : null,
        }))
      : [];

  return {
    tokenConfigured: Boolean(getBotTokenFromEnv()),
    status: isReady ? 'online' : state.status,
    isConnected: isReady,
    botUser:
      isReady && client?.user
        ? {
            id: client.user.id,
            username: client.user.username,
            tag: client.user.tag,
            avatarUrl: client.user.displayAvatarURL({ size: 256 }),
          }
        : null,
    guildCount: isReady && client ? client.guilds.cache.size : null,
    guilds,
    wsPingMs: isReady && client ? client.ws.ping : null,
    processUptimeSeconds: Math.floor(process.uptime()),
    connectedAt: state.connectedAt,
    intentsMode: state.intentsMode,
    lastError: state.lastError,
    registeredCommandsCount: REGISTERED_COMMANDS.length,
    discordGlobalCommandsCount: state.discordGlobalCommandsCount,
    missingDiscordCommands: state.missingDiscordCommands,
    commandSyncError: state.commandSyncError,
    commandSyncStatus: state.commandSyncStatus,
    lastCommandSyncAt: state.lastCommandSyncAt,
    connectionLogs: getBotConnectionLogs(40),
  };
}

export function getBotClient(): Client | null {
  return state.client && state.client.isReady() ? state.client : null;
}
