import crypto from 'node:crypto';
import {
  ChannelType,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
  type Client,
  type GuildMember,
  type Message,
  type TextBasedChannel,
} from 'discord.js';
import { db } from '../db/database.ts';
import {
  adjustEconomyBalance,
  awardGuildXp,
  checkGuildAiExecutionAllowed,
  claimEconomyCooldownReward,
  clearModerationWarnings,
  createGiveaway,
  createGuildTicket,
  createModerationCase,
  getAllGlobalSettings,
  getEconomyAccount,
  getEconomyBalances,
  getEffectiveGuildPlan,
  getGiveaways,
  getGuildAiConfig,
  getGuildAutomod,
  getGuildEconomyConfig,
  getGuildLevelConfig,
  getGuildLevelLeaderboard,
  getGuildLevelRank,
  getGuildModConfig,
  getGuildSettings,
  getGuildTicketConfig,
  getGuildTickets,
  getGuildWelcome,
  getModerationWarnings,
  getMusicQueue,
  getStarboardConfig,
  getTempVoiceConfig,
  getUserModerationHistory,
  hasActivePremium,
  isCommandAllowedForMemberRoles,
  logActivity,
  recordAiUsage,
  recordAppError,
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
  transferEconomyBalance,
  updateGiveawayStatus,
  updateGuildTicketStatus,
  xpNeededForLevel,
} from '../db/repositories.ts';
import { generateAiReply } from '../services/gemini.ts';
import { REGISTERED_COMMANDS } from './commands.ts';

export const HANDLED_COMMAND_NAMES: string[] = [
  'balance', 'daily', 'pay', 'weekly',
  'ai', 'aiadmin',
  'ban', 'clear', 'clearwarnings', 'kick', 'lock', 'modhistory', 'timeout', 'unlock', 'untimeout', 'warn', 'warnings',
  'announce', 'announcement', 'auditlog', 'autoresponse', 'customcmd', 'playerdm', 'serverbackup', 'serverhealth', 'serverhistory', 'staff', 'workflow',
  'ticket', 'ticket-category', 'ticket-setup',
  'giveaway',
  'welcomeconfig',
  'analytics', 'avatar', 'botstats', 'dashboard', 'help', 'ping', 'roleinfo', 'serverinfo', 'serverstats', 'tempvoice', 'tts', 'userinfo',
  'clearqueue', 'disconnect', 'join', 'leave', 'loop', 'nowplaying', 'pause', 'play', 'previous', 'queue', 'remove', 'resume', 'search', 'shuffle', 'skip', 'stop', 'volume',
  'coinflip', 'dice',
  'leaderboard', 'rank',
  'poll', 'reactionrole', 'starboard', 'suggest', 'suggestion',
  'automod', 'economyconfig', 'levelconfig', 'modconfig', 'permissions', 'serverconfig',
];

const cooldownMap = new Map<string, number>();

function hasPerm(interaction: ChatInputCommandInteraction, bit: bigint): boolean {
  if (!interaction.inGuild()) return false;
  return Boolean(interaction.memberPermissions?.has(bit));
}

function formatDurationMs(ms: number): string {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function resolveDashboardUrl(): string {
  const raw = (process.env.APP_URL || '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  if (raw && raw !== 'MY_APP_URL') return raw;
  return 'http://localhost:3000';
}

function isSendableTextChannel(ch: unknown): ch is { id: string; send: (opts: any) => Promise<any> } {
  return Boolean(ch && typeof (ch as any).send === 'function');
}

export async function handleSlashCommand(client: Client, interaction: ChatInputCommandInteraction): Promise<void> {
  const cmdName = interaction.commandName;
  const cmdDef = REGISTERED_COMMANDS.find((c) => c.name === cmdName);
  const guildId = interaction.guildId || '';

  const globalSettings = getAllGlobalSettings();
  if (globalSettings.maintenance_mode === 'true') {
    await interaction.reply({ content: 'SAJILO is currently in global maintenance mode.', ephemeral: true });
    return;
  }

  if (guildId) {
    const guildCfg = getGuildSettings(guildId);
    if (guildCfg.disabledCommands.includes(cmdName)) {
      await interaction.reply({
        content: `Command \`/${cmdName}\` is disabled in this server.`,
        ephemeral: true,
      });
      return;
    }

    const member = interaction.member as GuildMember | null;
    const roleIds = member?.roles && 'cache' in member.roles ? Array.from(member.roles.cache.keys()) : [];
    const isAdmin = hasPerm(interaction, PermissionFlagsBits.Administrator);
    if (!isAdmin && !isCommandAllowedForMemberRoles(guildId, cmdName, roleIds)) {
      await interaction.reply({
        content: `Your role does not have permission to use \`/${cmdName}\` under this server's \`/permissions\` rules.`,
        ephemeral: true,
      });
      return;
    }
  }

  // Enforce Free vs Premium restriction before consuming cooldown
  if (cmdDef?.premiumOnly && !hasActivePremium(guildId, interaction.user.id)) {
    await interaction.reply({
      content: `\`/${cmdName}\` is a **SAJILO Premium** command. Activate a Pro or Enterprise subscription for this server or your account in the SAJILO Dashboard.`,
      ephemeral: true,
    });
    return;
  }

  // Per-command cooldown check
  const cooldownSec = cmdDef?.cooldownSeconds ?? 3;
  const cdKey = `${guildId || 'dm'}:${interaction.user.id}:${cmdName}`;
  const nowMs = Date.now();
  const until = cooldownMap.get(cdKey) ?? 0;
  if (until > nowMs) {
    const rem = Math.ceil((until - nowMs) / 1000);
    await interaction.reply({
      content: `Please wait **${rem}s** before using \`/${cmdName}\` again.`,
      ephemeral: true,
    });
    return;
  }
  cooldownMap.set(cdKey, nowMs + cooldownSec * 1000);

  const requireGuild = async (): Promise<boolean> => {
    if (!interaction.guild || !guildId) {
      await interaction.reply({ content: `\`/${cmdName}\` can only be used inside a Discord server.`, ephemeral: true });
      return false;
    }
    return true;
  };

  const requirePermission = async (bit: bigint, label: string): Promise<boolean> => {
    if (!hasPerm(interaction, bit)) {
      await interaction.reply({
        content: `Missing required permission: **${label}**.`,
        ephemeral: true,
      });
      return false;
    }
    return true;
  };

  switch (cmdName) {
    // =====================================================================
    // 1. ECONOMY (4)
    // =====================================================================
    case 'balance': {
      if (!(await requireGuild())) return;
      const target = interaction.options.getUser('user') || interaction.user;
      const eco = getGuildEconomyConfig(guildId);
      const acct = getEconomyAccount(guildId, target.id);
      await interaction.reply({
        content: `**${target.username}** — Wallet: **${eco.currencySymbol} ${acct?.balance ?? 0} ${eco.currencyName}** · Bank: **${eco.currencySymbol} ${acct?.bank ?? 0}**`,
      });
      break;
    }
    case 'daily': {
      if (!(await requireGuild())) return;
      const eco = getGuildEconomyConfig(guildId);
      if (!eco.enabled) {
        await interaction.reply({ content: 'Economy is disabled in this server. Enable it with `/economyconfig`.', ephemeral: true });
        return;
      }
      const res = claimEconomyCooldownReward({
        guildId,
        userId: interaction.user.id,
        username: interaction.user.username,
        amount: eco.dailyAmount,
        kind: 'daily',
      });
      if (!res.ok) {
        await interaction.reply({
          content: `You already claimed your daily reward. Try again in **${formatDurationMs(res.retryAfterMs)}**.`,
          ephemeral: true,
        });
        return;
      }
      await interaction.reply({
        content: `Claimed **${eco.currencySymbol} ${eco.dailyAmount} ${eco.currencyName}**! New wallet balance: **${eco.currencySymbol} ${res.balance}**.`,
      });
      break;
    }
    case 'weekly': {
      if (!(await requireGuild())) return;
      const eco = getGuildEconomyConfig(guildId);
      if (!eco.enabled) {
        await interaction.reply({ content: 'Economy is disabled in this server. Enable it with `/economyconfig`.', ephemeral: true });
        return;
      }
      const weeklyAmount = eco.dailyAmount * 5;
      const res = claimEconomyCooldownReward({
        guildId,
        userId: interaction.user.id,
        username: interaction.user.username,
        amount: weeklyAmount,
        kind: 'weekly',
      });
      if (!res.ok) {
        await interaction.reply({
          content: `You already claimed your weekly bonus. Try again in **${formatDurationMs(res.retryAfterMs)}**.`,
          ephemeral: true,
        });
        return;
      }
      await interaction.reply({
        content: `Claimed weekly bonus **${eco.currencySymbol} ${weeklyAmount} ${eco.currencyName}**! New balance: **${eco.currencySymbol} ${res.balance}**.`,
      });
      break;
    }
    case 'pay': {
      if (!(await requireGuild())) return;
      const eco = getGuildEconomyConfig(guildId);
      if (!eco.enabled) {
        await interaction.reply({ content: 'Economy is disabled in this server.', ephemeral: true });
        return;
      }
      const target = interaction.options.getUser('user', true);
      const amount = interaction.options.getInteger('amount', true);
      if (target.id === interaction.user.id || target.bot) {
        await interaction.reply({ content: 'You cannot transfer currency to yourself or a bot.', ephemeral: true });
        return;
      }
      const res = transferEconomyBalance({
        guildId,
        fromUserId: interaction.user.id,
        fromUsername: interaction.user.username,
        toUserId: target.id,
        toUsername: target.username,
        amount,
      });
      if (!res.ok) {
        await interaction.reply({ content: res.error, ephemeral: true });
        return;
      }
      await interaction.reply({
        content: `Sent **${eco.currencySymbol} ${amount} ${eco.currencyName}** to **${target.username}**. Your balance: **${eco.currencySymbol} ${res.senderBalance}**.`,
      });
      break;
    }

    // =====================================================================
    // 2. AI (2)
    // =====================================================================
    case 'ai': {
      if (globalSettings.ai_globally_enabled === 'false') {
        await interaction.reply({ content: 'AI features are globally paused by the bot owner.', ephemeral: true });
        return;
      }
      if (guildId) {
        const aiCfg = getGuildAiConfig(guildId);
        if (!aiCfg.adminEnabled) {
          await interaction.reply({ content: 'AI Admin is disabled for this server by the SAJILO Owner.', ephemeral: true });
          return;
        }
        if (!aiCfg.enabled) {
          await interaction.reply({ content: 'Server AI is disabled. Enable it with `/aiadmin enabled:true` or the SAJILO Dashboard.', ephemeral: true });
          return;
        }
        const gate = checkGuildAiExecutionAllowed(guildId);
        if (!gate.allowed) {
          await interaction.reply({ content: gate.reason || 'AI request blocked by server quota.', ephemeral: true });
          return;
        }
        await interaction.deferReply();
        const prompt = interaction.options.getString('prompt', true);
        const result = await generateAiReply({
          prompt,
          systemInstruction: aiCfg.systemPrompt,
          tone: aiCfg.tone,
          model: gate.modelToUse,
        });
        recordAiUsage({
          guildId,
          userId: interaction.user.id,
          username: interaction.user.username,
          source: 'slash_ai',
          model: result.model,
          promptChars: prompt.length,
          responseChars: result.text.length,
        });
        await interaction.editReply({ content: result.text.slice(0, 1950) });
      } else {
        await interaction.deferReply();
        const prompt = interaction.options.getString('prompt', true);
        const result = await generateAiReply({ prompt });
        recordAiUsage({
          userId: interaction.user.id,
          username: interaction.user.username,
          source: 'slash_ai',
          model: result.model,
          promptChars: prompt.length,
          responseChars: result.text.length,
        });
        await interaction.editReply({ content: result.text.slice(0, 1950) });
      }
      break;
    }
    case 'aiadmin': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const current = getGuildAiConfig(guildId);
      const { planConfig } = getEffectiveGuildPlan(guildId);
      if (!current.adminEnabled || !planConfig.aiAdminAccess) {
        await interaction.reply({
          content: 'AI Admin is disabled for this server by Owner/plan settings.',
          ephemeral: true,
        });
        return;
      }
      const enabled = interaction.options.getBoolean('enabled', true);
      const tone = interaction.options.getString('tone') || current.tone;
      const ch = interaction.options.getChannel('channel');
      const prompt = interaction.options.getString('prompt') || current.systemPrompt;
      const updated = saveGuildAiConfig(guildId, {
        enabled,
        channelId: ch ? ch.id : current.channelId,
        tone,
        systemPrompt: prompt,
        modAssist: current.modAssist,
      });
      await interaction.reply({
        content: `AI Assistant **${updated.enabled ? 'Enabled' : 'Disabled'}** · Model: **${updated.allowedModel}** · Tone: **${updated.tone}** · Channel: ${updated.channelId ? `<#${updated.channelId}>` : 'Any'}`,
        ephemeral: true,
      });
      break;
    }

    // =====================================================================
    // 3. MODERATION (11)
    // =====================================================================
    case 'ban': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.BanMembers, 'Ban Members'))) return;
      const targetUser = interaction.options.getUser('user', true);
      const reason = interaction.options.getString('reason') || 'No reason provided';
      const deleteDays = interaction.options.getInteger('delete_days') ?? 0;

      if (targetUser.id === interaction.user.id || targetUser.id === client.user?.id) {
        await interaction.reply({ content: 'You cannot ban yourself or the bot.', ephemeral: true });
        return;
      }
      const member = await interaction.guild!.members.fetch(targetUser.id).catch(() => null);
      if (member && !member.bannable) {
        await interaction.reply({ content: 'Cannot ban this member due to role hierarchy or missing bot permissions.', ephemeral: true });
        return;
      }
      await interaction.guild!.members.ban(targetUser.id, {
        reason: `${interaction.user.username}: ${reason}`.slice(0, 500),
        deleteMessageSeconds: deleteDays * 86400,
      });
      const modCase = createModerationCase({
        guildId,
        targetUserId: targetUser.id,
        targetUsername: targetUser.username,
        moderatorId: interaction.user.id,
        moderatorUsername: interaction.user.username,
        action: 'ban',
        reason,
      }) as { id: number };
      await interaction.reply({ content: `Banned **${targetUser.username}** (Case #${modCase.id}) — ${reason}` });
      break;
    }
    case 'kick': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.KickMembers, 'Kick Members'))) return;
      const targetUser = interaction.options.getUser('user', true);
      const reason = interaction.options.getString('reason') || 'No reason provided';
      const member = await interaction.guild!.members.fetch(targetUser.id).catch(() => null);
      if (!member) {
        await interaction.reply({ content: 'That user is not currently in this server.', ephemeral: true });
        return;
      }
      if (!member.kickable) {
        await interaction.reply({ content: 'Cannot kick this member due to role hierarchy or missing bot permissions.', ephemeral: true });
        return;
      }
      await member.kick(`${interaction.user.username}: ${reason}`.slice(0, 500));
      const modCase = createModerationCase({
        guildId,
        targetUserId: targetUser.id,
        targetUsername: targetUser.username,
        moderatorId: interaction.user.id,
        moderatorUsername: interaction.user.username,
        action: 'kick',
        reason,
      }) as { id: number };
      await interaction.reply({ content: `Kicked **${targetUser.username}** (Case #${modCase.id}) — ${reason}` });
      break;
    }
    case 'timeout': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ModerateMembers, 'Moderate Members'))) return;
      const targetUser = interaction.options.getUser('user', true);
      const minutes = interaction.options.getInteger('minutes', true);
      const reason = interaction.options.getString('reason') || 'No reason provided';
      const member = await interaction.guild!.members.fetch(targetUser.id).catch(() => null);
      if (!member || !member.moderatable) {
        await interaction.reply({ content: 'Cannot timeout this member (not found or higher role hierarchy).', ephemeral: true });
        return;
      }
      await member.timeout(minutes * 60_000, `${interaction.user.username}: ${reason}`.slice(0, 500));
      const modCase = createModerationCase({
        guildId,
        targetUserId: targetUser.id,
        targetUsername: targetUser.username,
        moderatorId: interaction.user.id,
        moderatorUsername: interaction.user.username,
        action: 'timeout',
        reason,
        duration: `${minutes}m`,
      }) as { id: number };
      await interaction.reply({ content: `Timed out **${targetUser.username}** for **${minutes}m** (Case #${modCase.id}) — ${reason}` });
      break;
    }
    case 'untimeout': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ModerateMembers, 'Moderate Members'))) return;
      const targetUser = interaction.options.getUser('user', true);
      const reason = interaction.options.getString('reason') || 'Timeout removed';
      const member = await interaction.guild!.members.fetch(targetUser.id).catch(() => null);
      if (!member || !member.moderatable) {
        await interaction.reply({ content: 'Cannot modify timeout for this member.', ephemeral: true });
        return;
      }
      await member.timeout(null, `${interaction.user.username}: ${reason}`.slice(0, 500));
      createModerationCase({
        guildId,
        targetUserId: targetUser.id,
        targetUsername: targetUser.username,
        moderatorId: interaction.user.id,
        moderatorUsername: interaction.user.username,
        action: 'unban',
        reason: `Untimeout: ${reason}`,
      });
      await interaction.reply({ content: `Removed timeout for **${targetUser.username}** — ${reason}` });
      break;
    }
    case 'warn': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ModerateMembers, 'Moderate Members'))) return;
      const targetUser = interaction.options.getUser('user', true);
      const reason = interaction.options.getString('reason', true);
      const modCase = createModerationCase({
        guildId,
        targetUserId: targetUser.id,
        targetUsername: targetUser.username,
        moderatorId: interaction.user.id,
        moderatorUsername: interaction.user.username,
        action: 'warn',
        reason,
      }) as { id: number };
      const allWarns = getModerationWarnings(guildId, targetUser.id);
      const modCfg = getGuildModConfig(guildId);
      let extra = '';
      if (modCfg.dmOnAction) {
        await targetUser.send(`You received a warning in **${interaction.guild!.name}**: ${reason}`).catch(() => {});
      }
      if (modCfg.autoAction !== 'none' && allWarns.length >= modCfg.warnThreshold) {
        const member = await interaction.guild!.members.fetch(targetUser.id).catch(() => null);
        if (member && member.moderatable && modCfg.autoAction === 'timeout') {
          await member.timeout(10 * 60_000, `Warn threshold (${modCfg.warnThreshold}) reached`).catch(() => {});
          extra = ` · Auto-timeout (10m) applied at ${allWarns.length} warnings.`;
        } else if (member && member.kickable && modCfg.autoAction === 'kick') {
          await member.kick(`Warn threshold (${modCfg.warnThreshold}) reached`).catch(() => {});
          extra = ` · Auto-kick applied at ${allWarns.length} warnings.`;
        }
      }
      await interaction.reply({
        content: `Warned **${targetUser.username}** (Case #${modCase.id}, Total warnings: **${allWarns.length}**) — ${reason}${extra}`,
      });
      break;
    }
    case 'warnings': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ModerateMembers, 'Moderate Members'))) return;
      const targetUser = interaction.options.getUser('user', true);
      const warns = getModerationWarnings(guildId, targetUser.id);
      if (warns.length === 0) {
        await interaction.reply({ content: `**${targetUser.username}** has 0 warnings.`, ephemeral: true });
        return;
      }
      const lines = warns.slice(0, 10).map((w) => `• **#${w.id}** by ${w.moderator_username}: ${w.reason}`);
      await interaction.reply({
        content: `**Warnings for ${targetUser.username} (${warns.length} total):**\n${lines.join('\n')}`,
        ephemeral: true,
      });
      break;
    }
    case 'clearwarnings': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ModerateMembers, 'Moderate Members'))) return;
      const targetUser = interaction.options.getUser('user', true);
      const cleared = clearModerationWarnings(guildId, targetUser.id);
      await interaction.reply({
        content: `Cleared **${cleared}** warning(s) for **${targetUser.username}**.`,
      });
      break;
    }
    case 'modhistory': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ModerateMembers, 'Moderate Members'))) return;
      const targetUser = interaction.options.getUser('user');
      const cases = getUserModerationHistory(guildId, targetUser?.id);
      if (cases.length === 0) {
        await interaction.reply({ content: 'No moderation cases recorded.', ephemeral: true });
        return;
      }
      const lines = cases
        .slice(0, 10)
        .map((c) => `• **#${c.id}** \`${c.action.toUpperCase()}\` → **${c.target_username}** by ${c.moderator_username}: ${c.reason}`);
      await interaction.reply({
        content: `**Moderation History${targetUser ? ` for ${targetUser.username}` : ''} (${cases.length} shown):**\n${lines.join('\n')}`,
        ephemeral: true,
      });
      break;
    }
    case 'clear': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageMessages, 'Manage Messages'))) return;
      const count = interaction.options.getInteger('count', true);
      const filterUser = interaction.options.getUser('user');
      const ch = interaction.channel;
      if (!ch || !('bulkDelete' in ch)) {
        await interaction.reply({ content: 'Bulk delete is not supported in this channel.', ephemeral: true });
        return;
      }
      await interaction.deferReply({ ephemeral: true });
      const fetched = await ch.messages.fetch({ limit: 100 });
      const eligible = fetched
        .filter((m) => (!filterUser || m.author.id === filterUser.id) && Date.now() - m.createdTimestamp < 14 * 86400 * 1000)
        .first(count);
      const deleted = await (ch as any).bulkDelete(eligible, true);
      await interaction.editReply({ content: `Deleted **${deleted.size}** message(s).` });
      break;
    }
    case 'lock':
    case 'unlock': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageChannels, 'Manage Channels'))) return;
      const ch = (interaction.options.getChannel('channel') || interaction.channel) as any;
      const reason = interaction.options.getString('reason') || (cmdName === 'lock' ? 'Channel locked by staff' : 'Channel unlocked by staff');
      if (!ch || !ch.permissionOverwrites) {
        await interaction.reply({ content: 'Target channel does not support permission overwrites.', ephemeral: true });
        return;
      }
      await ch.permissionOverwrites.edit(interaction.guild!.roles.everyone, {
        SendMessages: cmdName === 'lock' ? false : null,
      }, { reason });
      await interaction.reply({
        content: `${cmdName === 'lock' ? 'Locked' : 'Unlocked'} <#${ch.id}> — ${reason}`,
      });
      break;
    }

    // =====================================================================
    // 4. ADMINISTRATION (11)
    // =====================================================================
    case 'announce': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const channel = interaction.options.getChannel('channel', true);
      const title = interaction.options.getString('title', true);
      const message = interaction.options.getString('message', true);
      if (!isSendableTextChannel(channel)) {
        await interaction.reply({ content: 'Please choose a valid text channel.', ephemeral: true });
        return;
      }
      await channel.send({ content: `**${title}**\n${message}` });
      await interaction.reply({ content: `Announcement sent to <#${channel.id}>.`, ephemeral: true });
      break;
    }
    case 'announcement': {
      const action = interaction.options.getString('action', true);
      if (action === 'latest') {
        const latest = db.prepare(`SELECT title, body, severity, created_at FROM announcements WHERE active = 1 ORDER BY id DESC LIMIT 1`).get() as any;
        await interaction.reply({
          content: latest ? `**[${latest.severity.toUpperCase()}] ${latest.title}**\n${latest.body}` : 'No active announcements right now.',
          ephemeral: true,
        });
        return;
      }
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const message = interaction.options.getString('message');
      if (!message) {
        await interaction.reply({ content: 'Provide a `message` when publishing an announcement.', ephemeral: true });
        return;
      }
      const ch = interaction.options.getChannel('channel') || interaction.channel;
      if (isSendableTextChannel(ch)) {
        await ch.send({ content: `**Server Announcement**\n${message}` });
      }
      await interaction.reply({ content: 'Announcement published.', ephemeral: true });
      break;
    }
    case 'auditlog': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ViewAuditLog, 'View Audit Log'))) return;
      const limit = interaction.options.getInteger('limit') ?? 8;
      const logs = await interaction.guild!.fetchAuditLogs({ limit });
      const lines = Array.from(logs.entries.values()).map(
        (e) => `• Action \`${e.action}\` by **${e.executor?.username || 'Unknown'}** → ${e.targetId || 'N/A'}`
      );
      await interaction.reply({
        content: lines.length ? `**Recent Discord Audit Logs:**\n${lines.join('\n')}` : 'No audit log entries found.',
        ephemeral: true,
      });
      break;
    }
    case 'autoresponse': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'add') {
        const trigger = interaction.options.getString('trigger', true).trim();
        const response = interaction.options.getString('response', true).trim();
        const mode = interaction.options.getString('mode') || 'contains';
        const res = db
          .prepare(`INSERT INTO auto_responses (guild_id, trigger_text, response_text, match_mode, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
          .run(guildId, trigger, response, mode, interaction.user.username, new Date().toISOString());
        await interaction.reply({
          content: `Auto-response **#${res.lastInsertRowid}** added (${mode}): \`${trigger}\``,
          ephemeral: true,
        });
      } else if (sub === 'list') {
        const rows = db.prepare(`SELECT id, trigger_text, match_mode FROM auto_responses WHERE guild_id = ? ORDER BY id DESC LIMIT 20`).all(guildId) as any[];
        await interaction.reply({
          content: rows.length
            ? rows.map((r) => `• **#${r.id}** (${r.match_mode}) \`${r.trigger_text}\``).join('\n')
            : 'No auto-responses configured.',
          ephemeral: true,
        });
      } else {
        const id = interaction.options.getInteger('id', true);
        const del = db.prepare(`DELETE FROM auto_responses WHERE id = ? AND guild_id = ?`).run(id, guildId);
        await interaction.reply({
          content: del.changes ? `Deleted auto-response #${id}.` : `Auto-response #${id} not found.`,
          ephemeral: true,
        });
      }
      break;
    }
    case 'customcmd': {
      if (!(await requireGuild())) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'run') {
        const name = interaction.options.getString('name', true).trim().toLowerCase();
        const row = db.prepare(`SELECT response_text FROM custom_commands WHERE guild_id = ? AND name = ?`).get(guildId, name) as { response_text: string } | undefined;
        if (!row) {
          await interaction.reply({ content: `Custom command \`${name}\` does not exist.`, ephemeral: true });
          return;
        }
        await interaction.reply({ content: row.response_text });
        return;
      }
      if (sub === 'list') {
        const rows = db.prepare(`SELECT name, created_by FROM custom_commands WHERE guild_id = ? ORDER BY name ASC LIMIT 30`).all(guildId) as any[];
        await interaction.reply({
          content: rows.length ? `**Custom Commands:** ${rows.map((r) => `\`${r.name}\``).join(', ')}` : 'No custom commands configured.',
          ephemeral: true,
        });
        return;
      }
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      if (sub === 'create') {
        const name = interaction.options.getString('name', true).trim().toLowerCase();
        const response = interaction.options.getString('response', true).trim();
        db.prepare(`
          INSERT INTO custom_commands (guild_id, name, response_text, embed, created_by, created_at)
          VALUES (?, ?, ?, 0, ?, ?)
          ON CONFLICT(guild_id, name) DO UPDATE SET response_text = excluded.response_text
        `).run(guildId, name, response, interaction.user.username, new Date().toISOString());
        await interaction.reply({ content: `Saved custom command \`${name}\`. Run it anytime via \`/customcmd run name:${name}\`.`, ephemeral: true });
      } else {
        const name = interaction.options.getString('name', true).trim().toLowerCase();
        const del = db.prepare(`DELETE FROM custom_commands WHERE guild_id = ? AND name = ?`).run(guildId, name);
        await interaction.reply({ content: del.changes ? `Deleted custom command \`${name}\`.` : `Command \`${name}\` not found.`, ephemeral: true });
      }
      break;
    }
    case 'playerdm': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const target = interaction.options.getUser('user', true);
      const message = interaction.options.getString('message', true);
      try {
        await target.send(`**Message from ${interaction.guild!.name} Staff:**\n${message}`);
        await interaction.reply({ content: `Delivered DM to **${target.username}**.`, ephemeral: true });
      } catch {
        await interaction.reply({ content: `Unable to DM **${target.username}** (user DMs may be closed).`, ephemeral: true });
      }
      break;
    }
    case 'serverbackup': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.Administrator, 'Administrator'))) return;
      const sub = interaction.options.getSubcommand();
      const guild = interaction.guild!;
      if (sub === 'create') {
        const snapshot = {
          roles: guild.roles.cache.map((r) => ({ id: r.id, name: r.name, color: r.hexColor, position: r.position })),
          channels: guild.channels.cache.map((c) => ({ id: c.id, name: c.name, type: c.type })),
          settings: getGuildSettings(guildId),
          automod: getGuildAutomod(guildId),
          welcome: getGuildWelcome(guildId),
        };
        const res = db
          .prepare(`INSERT INTO server_backups (guild_id, guild_name, snapshot_json, created_by, created_at) VALUES (?, ?, ?, ?, ?)`)
          .run(guildId, guild.name, JSON.stringify(snapshot), interaction.user.username, new Date().toISOString());
        await interaction.reply({
          content: `Created backup **#${res.lastInsertRowid}** (${snapshot.roles.length} roles, ${snapshot.channels.length} channels, and SAJILO config).`,
          ephemeral: true,
        });
      } else if (sub === 'list') {
        const rows = db.prepare(`SELECT id, created_by, created_at FROM server_backups WHERE guild_id = ? ORDER BY id DESC LIMIT 10`).all(guildId) as any[];
        await interaction.reply({
          content: rows.length
            ? rows.map((r) => `• Backup **#${r.id}** by ${r.created_by} (${r.created_at.slice(0, 10)})`).join('\n')
            : 'No backups created yet.',
          ephemeral: true,
        });
      } else {
        const id = interaction.options.getInteger('id', true);
        const row = db.prepare(`SELECT * FROM server_backups WHERE id = ? AND guild_id = ?`).get(id, guildId) as any;
        if (!row) {
          await interaction.reply({ content: `Backup #${id} not found.`, ephemeral: true });
          return;
        }
        const snap = JSON.parse(row.snapshot_json);
        await interaction.reply({
          content: `**Backup #${row.id}** (${row.guild_name}) — Roles: **${snap.roles.length}** · Channels: **${snap.channels.length}** · Prefix: \`${snap.settings.prefix}\` · Created by ${row.created_by}`,
          ephemeral: true,
        });
      }
      break;
    }
    case 'serverhealth': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const guild = interaction.guild!;
      const automod = getGuildAutomod(guildId);
      const modCfg = getGuildModConfig(guildId);
      const me = guild.members.me;
      const botAdmin = Boolean(me?.permissions.has(PermissionFlagsBits.Administrator));
      await interaction.reply({
        content: [
          `**Server Health — ${guild.name}**`,
          `• Gateway Ping: **${client.ws.ping}ms**`,
          `• Bot Administrator Permission: **${botAdmin ? 'Yes' : 'Limited'}**`,
          `• Automod Protection: **${automod.enabled ? 'Enabled' : 'Disabled'}**`,
          `• Mod Auto-Escalation: **${modCfg.autoAction}** (threshold ${modCfg.warnThreshold})`,
          `• Premium Status: **${hasActivePremium(guildId) ? 'Active' : 'Free Tier'}**`,
        ].join('\n'),
        ephemeral: true,
      });
      break;
    }
    case 'serverhistory': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const limit = interaction.options.getInteger('limit') ?? 10;
      const logs = db.prepare(`SELECT category, action, actor_name, details, created_at FROM activity_logs WHERE guild_id = ? ORDER BY id DESC LIMIT ?`).all(guildId, limit) as any[];
      await interaction.reply({
        content: logs.length
          ? `**Server History:**\n${logs.map((l) => `• [${l.category}] \`${l.action}\` by **${l.actor_name || 'system'}**: ${l.details}`).join('\n').slice(0, 1900)}`
          : 'No activity recorded for this server yet.',
        ephemeral: true,
      });
      break;
    }
    case 'staff': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const members = await interaction.guild!.members.fetch({ limit: 100 }).catch(() => interaction.guild!.members.cache);
      const staffList = Array.from(members.values())
        .filter((m) => !m.user.bot && (m.permissions.has(PermissionFlagsBits.Administrator) || m.permissions.has(PermissionFlagsBits.ManageGuild) || m.permissions.has(PermissionFlagsBits.ModerateMembers)))
        .slice(0, 20)
        .map((m) => `• **${m.user.username}** (${m.permissions.has(PermissionFlagsBits.Administrator) ? 'Admin' : 'Mod'})`);
      await interaction.reply({
        content: staffList.length ? `**Server Staff (${staffList.length}):**\n${staffList.join('\n')}` : 'No human staff detected.',
        ephemeral: true,
      });
      break;
    }
    case 'workflow': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.Administrator, 'Administrator'))) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'create') {
        const name = interaction.options.getString('name', true).trim();
        const trigger = interaction.options.getString('trigger', true);
        const channel = interaction.options.getChannel('channel', true);
        const payload = interaction.options.getString('payload', true);
        const res = db
          .prepare(`INSERT INTO workflows (guild_id, name, trigger_event, action_type, target_channel_id, action_payload, enabled, created_by, created_at) VALUES (?, ?, ?, 'send_message', ?, ?, 1, ?, ?)`)
          .run(guildId, name, trigger, channel.id, payload, interaction.user.username, new Date().toISOString());
        await interaction.reply({ content: `Workflow **#${res.lastInsertRowid}** (\`${name}\`) created on trigger \`${trigger}\`.`, ephemeral: true });
      } else if (sub === 'list') {
        const rows = db.prepare(`SELECT id, name, trigger_event, enabled FROM workflows WHERE guild_id = ? ORDER BY id DESC LIMIT 20`).all(guildId) as any[];
        await interaction.reply({
          content: rows.length
            ? rows.map((r) => `• **#${r.id}** \`${r.name}\` (${r.trigger_event}) — ${r.enabled ? 'Enabled' : 'Paused'}`).join('\n')
            : 'No workflows configured.',
          ephemeral: true,
        });
      } else if (sub === 'toggle') {
        const id = interaction.options.getInteger('id', true);
        const enabled = interaction.options.getBoolean('enabled', true);
        const u = db.prepare(`UPDATE workflows SET enabled = ? WHERE id = ? AND guild_id = ?`).run(enabled ? 1 : 0, id, guildId);
        await interaction.reply({ content: u.changes ? `Workflow #${id} ${enabled ? 'enabled' : 'paused'}.` : `Workflow #${id} not found.`, ephemeral: true });
      } else {
        const id = interaction.options.getInteger('id', true);
        const d = db.prepare(`DELETE FROM workflows WHERE id = ? AND guild_id = ?`).run(id, guildId);
        await interaction.reply({ content: d.changes ? `Deleted workflow #${id}.` : `Workflow #${id} not found.`, ephemeral: true });
      }
      break;
    }

    // =====================================================================
    // 5. TICKETS (3)
    // =====================================================================
    case 'ticket': {
      if (!(await requireGuild())) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'open') {
        const subject = interaction.options.getString('subject', true);
        const cat = interaction.options.getString('category');
        const label = cat ? `[${cat}] ${subject}` : subject;
        const ticket = createGuildTicket({
          guildId,
          userId: interaction.user.id,
          username: interaction.user.username,
          subject: label.slice(0, 140),
        }) as { id: number };
        await interaction.reply({
          content: `Ticket **#${ticket.id}** opened: "${label}". Staff can track and resolve it in the SAJILO Dashboard.`,
          ephemeral: true,
        });
      } else if (sub === 'close') {
        const explicitId = interaction.options.getInteger('id');
        let ticketId = explicitId;
        if (!ticketId) {
          const row = db
            .prepare(`SELECT id FROM tickets WHERE guild_id = ? AND user_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1`)
            .get(guildId, interaction.user.id) as { id: number } | undefined;
          ticketId = row?.id ?? null;
        }
        if (!ticketId) {
          await interaction.reply({ content: 'No open ticket found to close.', ephemeral: true });
          return;
        }
        const ok = updateGuildTicketStatus(guildId, ticketId, 'closed', interaction.user.username);
        await interaction.reply({
          content: ok ? `Closed ticket **#${ticketId}**.` : `Ticket #${ticketId} not found.`,
          ephemeral: true,
        });
      } else {
        const list = (getGuildTickets(guildId) as any[]).filter((t) => t.status === 'open');
        await interaction.reply({
          content: list.length
            ? `**Open Tickets (${list.length}):**\n${list.slice(0, 12).map((t) => `• **#${t.id}** by ${t.username}: ${t.subject}`).join('\n')}`
            : 'No open tickets in this server.',
          ephemeral: true,
        });
      }
      break;
    }
    case 'ticket-category': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageChannels, 'Manage Channels'))) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'add') {
        const name = interaction.options.getString('name', true).trim();
        const description = interaction.options.getString('description') || '';
        const role = interaction.options.getRole('role');
        db.prepare(`
          INSERT INTO ticket_categories (guild_id, name, description, support_role_id, created_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(guild_id, name) DO UPDATE SET description = excluded.description, support_role_id = excluded.support_role_id
        `).run(guildId, name, description, role?.id || '', new Date().toISOString());
        await interaction.reply({ content: `Saved ticket category **${name}**.`, ephemeral: true });
      } else if (sub === 'list') {
        const rows = db.prepare(`SELECT name, description, support_role_id FROM ticket_categories WHERE guild_id = ?`).all(guildId) as any[];
        await interaction.reply({
          content: rows.length
            ? rows.map((r) => `• **${r.name}**${r.description ? ` — ${r.description}` : ''}${r.support_role_id ? ` (<@&${r.support_role_id}>)` : ''}`).join('\n')
            : 'No custom ticket categories configured.',
          ephemeral: true,
        });
      } else {
        const name = interaction.options.getString('name', true).trim();
        const del = db.prepare(`DELETE FROM ticket_categories WHERE guild_id = ? AND name = ?`).run(guildId, name);
        await interaction.reply({ content: del.changes ? `Removed category **${name}**.` : `Category **${name}** not found.`, ephemeral: true });
      }
      break;
    }
    case 'ticket-setup': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const cur = getGuildTicketConfig(guildId);
      const enabled = interaction.options.getBoolean('enabled', true);
      const supportRole = interaction.options.getRole('support_role');
      const catChannel = interaction.options.getChannel('category_channel');
      const transChannel = interaction.options.getChannel('transcript_channel');
      const title = interaction.options.getString('title');
      const updated = saveGuildTicketConfig(guildId, {
        enabled,
        supportRoleId: supportRole?.id || cur.supportRoleId,
        categoryId: catChannel?.id || cur.categoryId,
        transcriptChannelId: transChannel?.id || cur.transcriptChannelId,
        panelTitle: title || cur.panelTitle,
        panelDescription: cur.panelDescription,
      });
      await interaction.reply({
        content: `Ticket System **${updated.enabled ? 'Enabled' : 'Disabled'}** · Title: **${updated.panelTitle}**`,
        ephemeral: true,
      });
      break;
    }

    // =====================================================================
    // 6. GIVEAWAYS (1)
    // =====================================================================
    case 'giveaway': {
      if (!(await requireGuild())) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'start') {
        if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
        const prize = interaction.options.getString('prize', true);
        const minutes = interaction.options.getInteger('minutes', true);
        const winners = interaction.options.getInteger('winners') ?? 1;
        const endsAt = new Date(Date.now() + minutes * 60_000).toISOString();
        const g = createGiveaway({
          guildId,
          channelId: interaction.channelId,
          prize,
          winnerCount: winners,
          endsAt,
          createdBy: interaction.user.username,
        }) as { id: number };
        await interaction.reply({
          content: `Giveaway **#${g.id}** started! Prize: **${prize}** · Winners: **${winners}** · Ends in **${minutes}m**. Use \`/giveaway join id:${g.id}\` to enter!`,
        });
      } else if (sub === 'join') {
        const id = interaction.options.getInteger('id', true);
        const g = db.prepare(`SELECT * FROM giveaways WHERE id = ? AND guild_id = ?`).get(id, guildId) as any;
        if (!g || g.status !== 'active') {
          await interaction.reply({ content: `Active giveaway #${id} not found.`, ephemeral: true });
          return;
        }
        const ins = db
          .prepare(`INSERT OR IGNORE INTO giveaway_entries (giveaway_id, user_id, username, created_at) VALUES (?, ?, ?, ?)`)
          .run(id, interaction.user.id, interaction.user.username, new Date().toISOString());
        if (ins.changes > 0) {
          db.prepare(`UPDATE giveaways SET entries_count = entries_count + 1 WHERE id = ?`).run(id);
        }
        await interaction.reply({
          content: ins.changes > 0 ? `You entered giveaway **#${id}** (**${g.prize}**)!` : `You are already entered in giveaway #${id}.`,
          ephemeral: true,
        });
      } else if (sub === 'end' || sub === 'reroll') {
        if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
        const id = interaction.options.getInteger('id', true);
        const g = db.prepare(`SELECT * FROM giveaways WHERE id = ? AND guild_id = ?`).get(id, guildId) as any;
        if (!g) {
          await interaction.reply({ content: `Giveaway #${id} not found.`, ephemeral: true });
          return;
        }
        const entries = db.prepare(`SELECT user_id, username FROM giveaway_entries WHERE giveaway_id = ?`).all(id) as Array<{ user_id: string; username: string }>;
        const pool = [...entries];
        const picked: string[] = [];
        while (picked.length < g.winner_count && pool.length > 0) {
          const idx = crypto.randomInt(0, pool.length);
          const w = pool.splice(idx, 1)[0];
          picked.push(`<@${w.user_id}>`);
        }
        updateGiveawayStatus(guildId, id, 'ended');
        db.prepare(`UPDATE giveaways SET winners_json = ? WHERE id = ?`).run(JSON.stringify(picked), id);
        await interaction.reply({
          content: picked.length
            ? `Giveaway **#${id}** (**${g.prize}**) ${sub === 'reroll' ? 'rerolled' : 'ended'}! Winner(s): ${picked.join(', ')}`
            : `Giveaway **#${id}** ended with 0 entries.`,
        });
      } else {
        const list = (getGiveaways(guildId) as any[]).filter((g) => g.status === 'active');
        await interaction.reply({
          content: list.length
            ? list.slice(0, 10).map((g) => `• **#${g.id}** **${g.prize}** (${g.entries_count} entries, ${g.winner_count} winner(s))`).join('\n')
            : 'No active giveaways in this server.',
          ephemeral: true,
        });
      }
      break;
    }

    // =====================================================================
    // 7. WELCOME & GOODBYE (1)
    // =====================================================================
    case 'welcomeconfig': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const cur = getGuildWelcome(guildId);
      const welcomeEnabled = interaction.options.getBoolean('welcome_enabled', true);
      const welcomeCh = interaction.options.getChannel('welcome_channel');
      const welcomeMsg = interaction.options.getString('welcome_message');
      const leaveEnabled = interaction.options.getBoolean('leave_enabled');
      const leaveCh = interaction.options.getChannel('leave_channel');
      const leaveMsg = interaction.options.getString('leave_message');
      const autoRole = interaction.options.getRole('autorole');

      const updated = saveGuildWelcome(guildId, {
        welcomeEnabled,
        welcomeChannelId: welcomeCh?.id || cur.welcomeChannelId,
        welcomeMessage: welcomeMsg || cur.welcomeMessage,
        welcomeEmbed: cur.welcomeEmbed,
        leaveEnabled: leaveEnabled ?? cur.leaveEnabled,
        leaveChannelId: leaveCh?.id || cur.leaveChannelId,
        leaveMessage: leaveMsg || cur.leaveMessage,
        autoRoleId: autoRole?.id || cur.autoRoleId,
      });
      await interaction.reply({
        content: `Welcome: **${updated.welcomeEnabled ? 'Enabled' : 'Disabled'}** (${updated.welcomeChannelId ? `<#${updated.welcomeChannelId}>` : 'No channel'}) · Goodbye: **${updated.leaveEnabled ? 'Enabled' : 'Disabled'}**`,
        ephemeral: true,
      });
      break;
    }

    // =====================================================================
    // 8. UTILITY (12)
    // =====================================================================
    case 'ping': {
      await interaction.reply({
        content: `SAJILO Gateway Ping: **${client.ws.ping}ms** · Process Uptime: **${Math.floor(process.uptime())}s**`,
      });
      break;
    }
    case 'help': {
      const target = interaction.options.getString('command')?.trim().toLowerCase();
      const cat = interaction.options.getString('category')?.trim().toLowerCase();
      if (target) {
        const found = REGISTERED_COMMANDS.find((c) => c.name === target);
        await interaction.reply({
          content: found
            ? `**/${found.name}** (${found.category}${found.premiumOnly ? ' · Premium' : ''})\n${found.description}\nUsage: \`${found.usage}\` · Permissions: **${found.permissions}**`
            : `No command named \`/${target}\` found.`,
          ephemeral: true,
        });
        return;
      }
      if (cat) {
        const matches = REGISTERED_COMMANDS.filter((c) => c.category.toLowerCase().includes(cat));
        await interaction.reply({
          content: matches.length
            ? `**${matches[0].category} (${matches.length}):**\n${matches.map((c) => `\`/${c.name}\` — ${c.description}`).join('\n').slice(0, 1900)}`
            : `No command category matching "${cat}".`,
          ephemeral: true,
        });
        return;
      }
      const grouped = new Map<string, string[]>();
      for (const c of REGISTERED_COMMANDS) {
        const arr = grouped.get(c.category) || [];
        arr.push(`\`/${c.name}\``);
        grouped.set(c.category, arr);
      }
      const summary = Array.from(grouped.entries())
        .map(([k, list]) => `**${k} (${list.length}):** ${list.join(', ')}`)
        .join('\n');
      await interaction.reply({
        content: `**SAJILO Slash Commands (${REGISTERED_COMMANDS.length} Total)**\n${summary.slice(0, 1900)}`,
        ephemeral: true,
      });
      break;
    }
    case 'avatar': {
      const user = interaction.options.getUser('user') || interaction.user;
      await interaction.reply({ content: `**${user.username}'s Avatar:**\n${user.displayAvatarURL({ size: 1024 })}` });
      break;
    }
    case 'userinfo': {
      const target = interaction.options.getUser('user') || interaction.user;
      const member = interaction.guild ? await interaction.guild.members.fetch(target.id).catch(() => null) : null;
      const joined = member?.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : 'N/A';
      await interaction.reply({
        content: `**${target.username}** (\`${target.id}\`)\nCreated: <t:${Math.floor(target.createdTimestamp / 1000)}:R> · Joined Server: ${joined}`,
      });
      break;
    }
    case 'serverinfo': {
      if (!(await requireGuild())) return;
      const g = interaction.guild!;
      await interaction.reply({
        content: `**${g.name}** (\`${g.id}\`)\nOwner: <@${g.ownerId}> · Members: **${g.memberCount}** · Channels: **${g.channels.cache.size}** · Roles: **${g.roles.cache.size}** · Boost Tier: **${g.premiumTier}**`,
      });
      break;
    }
    case 'serverstats': {
      if (!(await requireGuild())) return;
      const g = interaction.guild!;
      const textCount = g.channels.cache.filter((c) => c.type === ChannelType.GuildText).size;
      const voiceCount = g.channels.cache.filter((c) => c.type === ChannelType.GuildVoice).size;
      const modCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM moderation_cases WHERE guild_id = ?`).get(guildId) as { cnt: number }).cnt;
      await interaction.reply({
        content: `**${g.name} Statistics**\nMembers: **${g.memberCount}** · Text Channels: **${textCount}** · Voice Channels: **${voiceCount}** · Roles: **${g.roles.cache.size}** · Logged Mod Cases: **${modCount}**`,
      });
      break;
    }
    case 'roleinfo': {
      if (!(await requireGuild())) return;
      const role = interaction.options.getRole('role', true);
      await interaction.reply({
        content: `**Role: ${role.name}** (\`${role.id}\`)\nColor: \`#${role.color.toString(16).padStart(6, '0')}\` · Position: **${role.position}** · Mentionable: **${role.mentionable ? 'Yes' : 'No'}**`,
      });
      break;
    }
    case 'botstats': {
      const memMb = Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
      await interaction.reply({
        content: `**SAJILO Bot Stats**\nServers: **${client.guilds.cache.size}** · Commands: **${REGISTERED_COMMANDS.length}** · WS Ping: **${client.ws.ping}ms** · Uptime: **${Math.floor(process.uptime())}s** · RSS: **${memMb} MB**`,
      });
      break;
    }
    case 'analytics': {
      const scopeSql = guildId ? 'WHERE guild_id = ?' : '';
      const args = guildId ? [guildId] : [];
      const events = (db.prepare(`SELECT COUNT(*) AS cnt FROM activity_logs ${scopeSql}`).get(...args) as { cnt: number }).cnt;
      const cases = (db.prepare(`SELECT COUNT(*) AS cnt FROM moderation_cases ${scopeSql}`).get(...args) as { cnt: number }).cnt;
      const tix = (db.prepare(`SELECT COUNT(*) AS cnt FROM tickets ${scopeSql}`).get(...args) as { cnt: number }).cnt;
      await interaction.reply({
        content: `**SAJILO Analytics${guildId ? ' (This Server)' : ''}**\nActivity Events: **${events}** · Moderation Cases: **${cases}** · Tickets: **${tix}**`,
        ephemeral: true,
      });
      break;
    }
    case 'dashboard': {
      await interaction.reply({
        content: `Open the SAJILO Web Dashboard: ${resolveDashboardUrl()}`,
        ephemeral: true,
      });
      break;
    }
    case 'tts': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.SendTTSMessages, 'Send TTS Messages'))) return;
      const text = interaction.options.getString('text', true);
      if (!isSendableTextChannel(interaction.channel)) {
        await interaction.reply({ content: 'Cannot send TTS message in this channel.', ephemeral: true });
        return;
      }
      await interaction.reply({ content: 'Dispatching TTS message...', ephemeral: true });
      await interaction.channel.send({ content: text, tts: true });
      break;
    }
    case 'tempvoice': {
      if (!(await requireGuild())) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'setup') {
        if (!(await requirePermission(PermissionFlagsBits.ManageChannels, 'Manage Channels'))) return;
        const cur = getTempVoiceConfig(guildId);
        const enabled = interaction.options.getBoolean('enabled', true);
        const lobby = interaction.options.getChannel('lobby');
        const category = interaction.options.getChannel('category');
        const limit = interaction.options.getInteger('limit');
        const updated = saveTempVoiceConfig(guildId, {
          enabled,
          lobbyChannelId: lobby?.id || cur.lobbyChannelId,
          categoryId: category?.id || cur.categoryId,
          nameTemplate: cur.nameTemplate,
          userLimit: limit ?? cur.userLimit,
        });
        await interaction.reply({
          content: `Temp Voice **${updated.enabled ? 'Enabled' : 'Disabled'}** · Lobby: ${updated.lobbyChannelId ? `<#${updated.lobbyChannelId}>` : 'Not set'} · Limit: **${updated.userLimit || 'Unlimited'}**`,
          ephemeral: true,
        });
      } else if (sub === 'status') {
        const cur = getTempVoiceConfig(guildId);
        await interaction.reply({
          content: `Temp Voice: **${cur.enabled ? 'Enabled' : 'Disabled'}** · Lobby: ${cur.lobbyChannelId ? `<#${cur.lobbyChannelId}>` : 'Unset'}`,
          ephemeral: true,
        });
      } else {
        const member = interaction.member as GuildMember;
        const vc = member.voice?.channel;
        if (!vc) {
          await interaction.reply({ content: 'Join your temporary voice channel first.', ephemeral: true });
          return;
        }
        const owned = db
          .prepare(`SELECT owner_id FROM temp_voice_channels WHERE channel_id = ? AND guild_id = ?`)
          .get(vc.id, guildId) as { owner_id: string } | undefined;
        if (!owned || owned.owner_id !== interaction.user.id) {
          await interaction.reply({ content: 'You can only modify a temporary voice channel you own.', ephemeral: true });
          return;
        }
        if (sub === 'rename') {
          const name = interaction.options.getString('name', true);
          await vc.setName(name);
          await interaction.reply({ content: `Renamed your voice channel to **${name}**.`, ephemeral: true });
        } else {
          const users = interaction.options.getInteger('users', true);
          await vc.setUserLimit(users);
          await interaction.reply({ content: `Updated user limit to **${users || 'Unlimited'}**.`, ephemeral: true });
        }
      }
      break;
    }

    // =====================================================================
    // 9. MUSIC (17)
    // =====================================================================
    case 'join':
    case 'leave':
    case 'disconnect':
    case 'play':
    case 'search':
    case 'queue':
    case 'nowplaying':
    case 'pause':
    case 'resume':
    case 'skip':
    case 'previous':
    case 'stop':
    case 'clearqueue':
    case 'shuffle':
    case 'loop':
    case 'volume':
    case 'remove': {
      if (!(await requireGuild())) return;
      const member = interaction.member as GuildMember;
      const voiceChannel = member.voice?.channel;
      const q = getMusicQueue(guildId);

      if (cmdName === 'join') {
        if (!voiceChannel) {
          await interaction.reply({ content: 'Join a Discord voice channel first.', ephemeral: true });
          return;
        }
        q.channelId = voiceChannel.id;
        q.textChannelId = interaction.channelId;
        saveMusicQueue(q);
        await interaction.reply({
          content: `Bound SAJILO music session to **${voiceChannel.name}**. Note: persistent queue & playback controls are active; live audio streaming requires installing \`@discordjs/voice\` + \`ffmpeg\` on the bot host.`,
        });
        return;
      }

      if (cmdName === 'leave' || cmdName === 'disconnect') {
        q.channelId = '';
        q.paused = false;
        saveMusicQueue(q);
        await interaction.reply({ content: 'Cleared voice session binding and left queue session.' });
        return;
      }

      if (cmdName === 'play') {
        const query = interaction.options.getString('query', true).trim();
        if (voiceChannel && !q.channelId) q.channelId = voiceChannel.id;
        q.textChannelId = interaction.channelId;
        q.tracks.push({
          title: query,
          query,
          requestedBy: interaction.user.username,
          durationLabel: 'Queued',
          addedAt: new Date().toISOString(),
        });
        saveMusicQueue(q);
        await interaction.reply({
          content: `Queued **#${q.tracks.length}**: \`${query}\` (requested by **${interaction.user.username}**).`,
        });
        return;
      }

      if (cmdName === 'search') {
        const query = interaction.options.getString('query', true).trim();
        const matches = q.tracks
          .map((t, i) => ({ t, idx: i + 1 }))
          .filter(({ t }) => t.title.toLowerCase().includes(query.toLowerCase()));
        await interaction.reply({
          content: matches.length
            ? `**Matching Queue Tracks:**\n${matches.slice(0, 10).map((m) => `• **#${m.idx}** ${m.t.title} (${m.t.requestedBy})`).join('\n')}`
            : `No tracks matching \`${query}\` currently in queue. Use \`/play\` to add it.`,
          ephemeral: true,
        });
        return;
      }

      if (cmdName === 'queue') {
        if (q.tracks.length === 0) {
          await interaction.reply({ content: 'The music queue is currently empty. Add tracks with `/play`.', ephemeral: true });
          return;
        }
        const page = interaction.options.getInteger('page') ?? 1;
        const perPage = 10;
        const start = (page - 1) * perPage;
        const slice = q.tracks.slice(start, start + perPage);
        if (slice.length === 0) {
          await interaction.reply({ content: `Page ${page} is empty.`, ephemeral: true });
          return;
        }
        const lines = slice.map((t, i) => {
          const pos = start + i;
          return `${pos === q.currentIndex ? '▶ ' : ''}${pos + 1}. **${t.title}** (${t.requestedBy})`;
        });
        await interaction.reply({
          content: `**Music Queue (Loop: ${q.loopMode} · Vol: ${q.volume}% · ${q.paused ? 'Paused' : 'Playing'}):**\n${lines.join('\n')}`,
        });
        return;
      }

      if (cmdName === 'nowplaying') {
        const track = q.tracks[q.currentIndex];
        await interaction.reply({
          content: track
            ? `Now Playing (**#${q.currentIndex + 1}/${q.tracks.length}**): **${track.title}** · Volume **${q.volume}%** · Loop **${q.loopMode}** · Status **${q.paused ? 'Paused' : 'Active'}**`
            : 'Nothing is currently playing.',
          ephemeral: true,
        });
        return;
      }

      if (cmdName === 'pause') {
        q.paused = true;
        saveMusicQueue(q);
        await interaction.reply({ content: 'Music queue **paused**.' });
        return;
      }

      if (cmdName === 'resume') {
        q.paused = false;
        saveMusicQueue(q);
        await interaction.reply({ content: 'Music queue **resumed**.' });
        return;
      }

      if (cmdName === 'skip') {
        if (q.tracks.length === 0) {
          await interaction.reply({ content: 'Queue is empty.', ephemeral: true });
          return;
        }
        if (q.currentIndex + 1 < q.tracks.length) {
          q.currentIndex += 1;
        } else if (q.loopMode === 'queue') {
          q.currentIndex = 0;
        } else {
          await interaction.reply({ content: 'Reached the end of the queue.', ephemeral: true });
          return;
        }
        saveMusicQueue(q);
        await interaction.reply({ content: `Skipped to **#${q.currentIndex + 1}**: **${q.tracks[q.currentIndex].title}**.` });
        return;
      }

      if (cmdName === 'previous') {
        if (q.tracks.length === 0 || q.currentIndex <= 0) {
          await interaction.reply({ content: 'No previous track available.', ephemeral: true });
          return;
        }
        q.currentIndex -= 1;
        saveMusicQueue(q);
        await interaction.reply({ content: `Moved back to **#${q.currentIndex + 1}**: **${q.tracks[q.currentIndex].title}**.` });
        return;
      }

      if (cmdName === 'stop') {
        q.tracks = [];
        q.currentIndex = 0;
        q.paused = false;
        saveMusicQueue(q);
        await interaction.reply({ content: 'Stopped playback and cleared the queue.' });
        return;
      }

      if (cmdName === 'clearqueue') {
        const active = q.tracks[q.currentIndex];
        q.tracks = active ? [active] : [];
        q.currentIndex = 0;
        saveMusicQueue(q);
        await interaction.reply({ content: 'Cleared all upcoming tracks from the queue.' });
        return;
      }

      if (cmdName === 'shuffle') {
        if (q.tracks.length <= 2) {
          await interaction.reply({ content: 'Need at least 3 tracks to shuffle upcoming items.', ephemeral: true });
          return;
        }
        const head = q.tracks.slice(0, q.currentIndex + 1);
        const tail = q.tracks.slice(q.currentIndex + 1);
        for (let i = tail.length - 1; i > 0; i--) {
          const j = crypto.randomInt(0, i + 1);
          [tail[i], tail[j]] = [tail[j], tail[i]];
        }
        q.tracks = [...head, ...tail];
        saveMusicQueue(q);
        await interaction.reply({ content: `Shuffled **${tail.length}** upcoming tracks.` });
        return;
      }

      if (cmdName === 'loop') {
        const mode = interaction.options.getString('mode', true) as 'off' | 'track' | 'queue';
        q.loopMode = mode;
        saveMusicQueue(q);
        await interaction.reply({ content: `Music loop mode set to **${mode}**.` });
        return;
      }

      if (cmdName === 'volume') {
        const percent = interaction.options.getInteger('percent', true);
        q.volume = percent;
        saveMusicQueue(q);
        await interaction.reply({ content: `Music player volume set to **${percent}%**.` });
        return;
      }

      if (cmdName === 'remove') {
        const pos = interaction.options.getInteger('position', true);
        if (pos < 1 || pos > q.tracks.length) {
          await interaction.reply({ content: `Track #${pos} does not exist in queue.`, ephemeral: true });
          return;
        }
        const [removed] = q.tracks.splice(pos - 1, 1);
        if (q.currentIndex >= q.tracks.length) q.currentIndex = Math.max(0, q.tracks.length - 1);
        saveMusicQueue(q);
        await interaction.reply({ content: `Removed **#${pos}**: **${removed.title}**.` });
        return;
      }
      break;
    }

    // =====================================================================
    // 10. FUN & GAMES (2)
    // =====================================================================
    case 'coinflip': {
      const call = interaction.options.getString('choice');
      const flip = crypto.randomInt(0, 2) === 0 ? 'heads' : 'tails';
      const label = flip === 'heads' ? 'Heads' : 'Tails';
      const resultText = call ? (call === flip ? ' — You guessed right!' : ' — Better luck next time!') : '';
      await interaction.reply({ content: `Coin landed on **${label}**${resultText}` });
      break;
    }
    case 'dice': {
      const sides = interaction.options.getInteger('sides') ?? 6;
      const count = interaction.options.getInteger('count') ?? 1;
      const rolls: number[] = [];
      for (let i = 0; i < count; i++) {
        rolls.push(crypto.randomInt(1, sides + 1));
      }
      const sum = rolls.reduce((a, b) => a + b, 0);
      await interaction.reply({
        content: `Rolled **${count}d${sides}**: [${rolls.join(', ')}]${count > 1 ? ` · Total: **${sum}**` : ''}`,
      });
      break;
    }

    // =====================================================================
    // 11. LEVELING & XP (2)
    // =====================================================================
    case 'rank': {
      if (!(await requireGuild())) return;
      const target = interaction.options.getUser('user') || interaction.user;
      const info = getGuildLevelRank(guildId, target.id);
      const nextXp = xpNeededForLevel(info.level);
      await interaction.reply({
        content: `**${target.username}** — Rank: **${info.rank ? `#${info.rank}` : 'Unranked'}** · Level **${info.level}** · XP **${info.xp}/${nextXp}** · Messages **${info.messagesCount}**`,
      });
      break;
    }
    case 'leaderboard': {
      if (!(await requireGuild())) return;
      const type = interaction.options.getString('type') || 'xp';
      if (type === 'economy') {
        const eco = getGuildEconomyConfig(guildId);
        const top = getEconomyBalances(guildId) as any[];
        await interaction.reply({
          content: top.length
            ? `**Economy Leaderboard**\n${top.slice(0, 10).map((r, i) => `${i + 1}. **${r.username}** — ${eco.currencySymbol} ${r.balance + r.bank}`).join('\n')}`
            : 'No economy balances recorded yet.',
        });
      } else {
        const top = getGuildLevelLeaderboard(guildId, 10);
        await interaction.reply({
          content: top.length
            ? `**XP & Level Leaderboard**\n${top.map((r, i) => `${i + 1}. **${r.username}** — Level **${r.level}** (${r.xp} XP)`).join('\n')}`
            : 'No XP recorded yet in this server.',
        });
      }
      break;
    }

    // =====================================================================
    // 12. SOCIAL (5)
    // =====================================================================
    case 'poll': {
      if (!(await requireGuild())) return;
      const question = interaction.options.getString('question', true);
      const rawOpts = interaction.options
        .getString('options', true)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 5);
      if (rawOpts.length < 2) {
        await interaction.reply({ content: 'Provide at least 2 comma-separated options.', ephemeral: true });
        return;
      }
      const emojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];
      const body = rawOpts.map((opt, idx) => `${emojis[idx]} ${opt}`).join('\n');
      const reply = await interaction.reply({
        content: `**Poll: ${question}**\n${body}`,
        fetchReply: true,
      });
      for (let i = 0; i < rawOpts.length; i++) {
        if (typeof (reply as any)?.react === 'function') {
          await (reply as any).react(emojis[i]).catch(() => {});
        }
      }
      db.prepare(`INSERT INTO polls (guild_id, channel_id, message_id, question, options_json, votes_json, closed, created_by, created_at) VALUES (?, ?, ?, ?, ?, '{}', 0, ?, ?)`)
        .run(guildId, interaction.channelId, reply.id, question, JSON.stringify(rawOpts), interaction.user.username, new Date().toISOString());
      break;
    }
    case 'reactionrole': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageRoles, 'Manage Roles'))) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'add') {
        const messageId = interaction.options.getString('message_id', true).trim();
        const emoji = interaction.options.getString('emoji', true).trim();
        const role = interaction.options.getRole('role', true);
        if (!/^\d{15,22}$/.test(messageId)) {
          await interaction.reply({ content: 'Provide a valid Discord message ID.', ephemeral: true });
          return;
        }
        const msg = await (interaction.channel as any)?.messages?.fetch(messageId).catch(() => null);
        if (!msg) {
          await interaction.reply({ content: 'Message not found in this channel.', ephemeral: true });
          return;
        }
        await msg.react(emoji).catch(() => {});
        db.prepare(`
          INSERT INTO reaction_roles (guild_id, channel_id, message_id, emoji, role_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(guild_id, message_id, emoji) DO UPDATE SET role_id = excluded.role_id
        `).run(guildId, interaction.channelId, messageId, emoji, role.id, new Date().toISOString());
        await interaction.reply({ content: `Bound reaction ${emoji} on message \`${messageId}\` to <@&${role.id}>.`, ephemeral: true });
      } else if (sub === 'list') {
        const rows = db.prepare(`SELECT id, message_id, emoji, role_id FROM reaction_roles WHERE guild_id = ?`).all(guildId) as any[];
        await interaction.reply({
          content: rows.length
            ? rows.map((r) => `• **#${r.id}** ${r.emoji} on \`${r.message_id}\` → <@&${r.role_id}>`).join('\n')
            : 'No reaction roles configured.',
          ephemeral: true,
        });
      } else {
        const id = interaction.options.getInteger('id', true);
        const del = db.prepare(`DELETE FROM reaction_roles WHERE id = ? AND guild_id = ?`).run(id, guildId);
        await interaction.reply({ content: del.changes ? `Removed reaction role #${id}.` : `Rule #${id} not found.`, ephemeral: true });
      }
      break;
    }
    case 'starboard': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const cur = getStarboardConfig(guildId);
      const enabled = interaction.options.getBoolean('enabled', true);
      const ch = interaction.options.getChannel('channel');
      const threshold = interaction.options.getInteger('threshold') ?? cur.threshold;
      const emoji = interaction.options.getString('emoji') || cur.emoji;
      const updated = saveStarboardConfig(guildId, {
        enabled,
        channelId: ch?.id || cur.channelId,
        threshold,
        emoji,
      });
      await interaction.reply({
        content: `Starboard **${updated.enabled ? 'Enabled' : 'Disabled'}** · Channel: ${updated.channelId ? `<#${updated.channelId}>` : 'Unset'} · Threshold: **${updated.threshold}** ${updated.emoji}`,
        ephemeral: true,
      });
      break;
    }
    case 'suggest': {
      if (!(await requireGuild())) return;
      const idea = interaction.options.getString('idea', true).trim();
      const now = new Date().toISOString();
      const res = db
        .prepare(`INSERT INTO suggestions (guild_id, user_id, username, content, status, channel_id, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`)
        .run(guildId, interaction.user.id, interaction.user.username, idea, interaction.channelId, now, now);
      const reply = await interaction.reply({
        content: `**Suggestion #${res.lastInsertRowid}** by **${interaction.user.username}** (Status: Pending)\n${idea}`,
        fetchReply: true,
      });
      if (typeof (reply as any)?.react === 'function') {
        await (reply as any).react('👍').catch(() => {});
        await (reply as any).react('👎').catch(() => {});
      }
      db.prepare(`UPDATE suggestions SET message_id = ? WHERE id = ?`).run(reply.id, res.lastInsertRowid);
      break;
    }
    case 'suggestion': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'list') {
        const rows = db.prepare(`SELECT id, username, status, content FROM suggestions WHERE guild_id = ? ORDER BY id DESC LIMIT 10`).all(guildId) as any[];
        await interaction.reply({
          content: rows.length
            ? rows.map((r) => `• **#${r.id}** [${r.status}] by ${r.username}: ${r.content.slice(0, 80)}`).join('\n')
            : 'No suggestions submitted yet.',
          ephemeral: true,
        });
      } else {
        const id = interaction.options.getInteger('id', true);
        const notes = interaction.options.getString('notes') || '';
        const status = sub === 'approve' ? 'approved' : 'denied';
        const u = db
          .prepare(`UPDATE suggestions SET status = ?, reviewer_notes = ?, reviewed_by = ?, updated_at = ? WHERE id = ? AND guild_id = ?`)
          .run(status, notes, interaction.user.username, new Date().toISOString(), id, guildId);
        await interaction.reply({
          content: u.changes ? `Suggestion **#${id}** marked **${status}**${notes ? `: ${notes}` : '.'}` : `Suggestion #${id} not found.`,
        });
      }
      break;
    }

    // =====================================================================
    // 13. CONFIGURATION (6)
    // =====================================================================
    case 'automod': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const cur = getGuildAutomod(guildId);
      const enabled = interaction.options.getBoolean('enabled');
      const antiLinks = interaction.options.getBoolean('anti_links');
      const antiInvites = interaction.options.getBoolean('anti_invites');
      const capsFilter = interaction.options.getBoolean('caps_filter');
      const action = interaction.options.getString('action');
      const updated = saveGuildAutomod(guildId, {
        enabled: enabled ?? cur.enabled,
        antiSpam: cur.antiSpam,
        antiLinks: antiLinks ?? cur.antiLinks,
        antiInvites: antiInvites ?? cur.antiInvites,
        capsFilter: capsFilter ?? cur.capsFilter,
        capsThreshold: cur.capsThreshold,
        bannedWords: cur.bannedWords,
        action: action || cur.action,
      });
      await interaction.reply({
        content: `Automod **${updated.enabled ? 'Enabled' : 'Disabled'}** · Links: **${updated.antiLinks}** · Invites: **${updated.antiInvites}** · Caps: **${updated.capsFilter}** · Action: **${updated.action}**`,
        ephemeral: true,
      });
      break;
    }
    case 'economyconfig': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const cur = getGuildEconomyConfig(guildId);
      const updated = saveGuildEconomyConfig(guildId, {
        enabled: interaction.options.getBoolean('enabled', true),
        currencyName: interaction.options.getString('currency_name') || cur.currencyName,
        currencySymbol: interaction.options.getString('currency_symbol') || cur.currencySymbol,
        dailyAmount: interaction.options.getInteger('daily_amount') ?? cur.dailyAmount,
        workMin: cur.workMin,
        workMax: cur.workMax,
      });
      await interaction.reply({
        content: `Economy **${updated.enabled ? 'Enabled' : 'Disabled'}** · ${updated.currencySymbol} ${updated.currencyName} · Daily: **${updated.dailyAmount}**`,
        ephemeral: true,
      });
      break;
    }
    case 'levelconfig': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const cur = getGuildLevelConfig(guildId);
      const ch = interaction.options.getChannel('channel');
      const updated = saveGuildLevelConfig(guildId, {
        enabled: interaction.options.getBoolean('enabled', true),
        xpPerMessage: interaction.options.getInteger('xp_per_message') ?? cur.xpPerMessage,
        cooldownSeconds: interaction.options.getInteger('cooldown_seconds') ?? cur.cooldownSeconds,
        announceChannelId: ch?.id || cur.announceChannelId,
      });
      await interaction.reply({
        content: `Leveling **${updated.enabled ? 'Enabled' : 'Disabled'}** · **${updated.xpPerMessage} XP** / **${updated.cooldownSeconds}s**`,
        ephemeral: true,
      });
      break;
    }
    case 'modconfig': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const cur = getGuildModConfig(guildId);
      const logCh = interaction.options.getChannel('log_channel');
      const updated = saveGuildModConfig(guildId, {
        warnThreshold: interaction.options.getInteger('warn_threshold') ?? cur.warnThreshold,
        autoAction: interaction.options.getString('auto_action') || cur.autoAction,
        logChannelId: logCh?.id || cur.logChannelId,
        dmOnAction: interaction.options.getBoolean('dm_on_action') ?? cur.dmOnAction,
      });
      await interaction.reply({
        content: `Mod Config saved · Warn Threshold: **${updated.warnThreshold}** · Auto-Action: **${updated.autoAction}** · DM: **${updated.dmOnAction}**`,
        ephemeral: true,
      });
      break;
    }
    case 'permissions': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.Administrator, 'Administrator'))) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'set') {
        const command = interaction.options.getString('command', true).trim().toLowerCase().replace(/^\//, '');
        const role = interaction.options.getRole('role', true);
        const allow = interaction.options.getBoolean('allow', true);
        if (!REGISTERED_COMMANDS.some((c) => c.name === command)) {
          await interaction.reply({ content: `Unknown command \`/${command}\`.`, ephemeral: true });
          return;
        }
        db.prepare(`
          INSERT INTO guild_command_permissions (guild_id, command_name, role_id, allow, updated_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(guild_id, command_name, role_id) DO UPDATE SET allow = excluded.allow, updated_at = excluded.updated_at
        `).run(guildId, command, role.id, allow ? 1 : 0, new Date().toISOString());
        await interaction.reply({ content: `Updated \`/${command}\`: <@&${role.id}> → **${allow ? 'Allow' : 'Deny'}**.`, ephemeral: true });
      } else if (sub === 'clear') {
        const command = interaction.options.getString('command', true).trim().toLowerCase().replace(/^\//, '');
        const del = db.prepare(`DELETE FROM guild_command_permissions WHERE guild_id = ? AND command_name = ?`).run(guildId, command);
        await interaction.reply({ content: `Cleared ${del.changes} rule(s) for \`/${command}\`.`, ephemeral: true });
      } else {
        const rows = db.prepare(`SELECT command_name, role_id, allow FROM guild_command_permissions WHERE guild_id = ?`).all(guildId) as any[];
        await interaction.reply({
          content: rows.length
            ? rows.map((r) => `• \`/${r.command_name}\` → <@&${r.role_id}> (${r.allow ? 'Allow' : 'Deny'})`).join('\n')
            : 'No custom command permissions configured.',
          ephemeral: true,
        });
      }
      break;
    }
    case 'serverconfig': {
      if (!(await requireGuild())) return;
      if (!(await requirePermission(PermissionFlagsBits.ManageGuild, 'Manage Guild'))) return;
      const cur = getGuildSettings(guildId);
      const prefix = interaction.options.getString('prefix')?.trim() || cur.prefix;
      const locale = interaction.options.getString('locale')?.trim() || cur.locale;
      const modLog = interaction.options.getChannel('mod_log');
      const muteRole = interaction.options.getRole('mute_role');
      const updated = saveGuildSettings(guildId, {
        guildName: interaction.guild!.name,
        prefix: prefix.slice(0, 5),
        locale: locale.slice(0, 12),
        modLogChannel: modLog?.id || cur.modLogChannel,
        muteRoleId: muteRole?.id || cur.muteRoleId,
        disabledCommands: cur.disabledCommands,
      });
      await interaction.reply({
        content: `Server Config updated · Prefix: \`${updated.prefix}\` · Locale: \`${updated.locale}\``,
        ephemeral: true,
      });
      break;
    }
  }

  logActivity({
    guildId,
    actorId: interaction.user.id,
    actorName: interaction.user.username,
    category: 'command',
    action: `slash_${cmdName}`,
    details: `Executed /${cmdName}`,
  });
}

// =========================================================================
// LIVE MESSAGE HOOKS (Automod + XP Leveling + AutoResponses + Workflows)
// =========================================================================

export async function handleMessageHooks(message: Message): Promise<void> {
  if (message.author.bot || !message.guild) return;
  const guildId = message.guild.id;

  // 1. Automod enforcement
  try {
    const automod = getGuildAutomod(guildId);
    if (automod.enabled) {
      const text = message.content || '';
      let violation: string | null = null;
      if (automod.antiInvites && /(discord\.gg|discord\.com\/invite)\//i.test(text)) {
        violation = 'Discord invite link detected';
      } else if (automod.antiLinks && /https?:\/\/\S+/i.test(text)) {
        violation = 'External URL detected';
      } else if (automod.bannedWords.length > 0) {
        const lower = text.toLowerCase();
        if (automod.bannedWords.some((w) => w && lower.includes(w.toLowerCase()))) {
          violation = 'Blocked keyword matched';
        }
      } else if (automod.capsFilter && text.length >= 12) {
        const letters = text.replace(/[^a-zA-Z]/g, '');
        if (letters.length >= 8) {
          const upper = letters.replace(/[^A-Z]/g, '').length;
          if ((upper / letters.length) * 100 >= automod.capsThreshold) {
            violation = `Excessive uppercase (${Math.round((upper / letters.length) * 100)}%)`;
          }
        }
      }
      if (violation) {
        if (message.deletable) await message.delete().catch(() => {});
        logActivity({
          guildId,
          actorId: message.author.id,
          actorName: message.author.username,
          category: 'automod',
          action: `automod_${automod.action}`,
          details: violation,
        });
        return;
      }
    }
  } catch (err) {
    recordAppError('discord_automod', err);
  }

  // 2. XP & Leveling
  try {
    const xpResult = awardGuildXp(guildId, message.author.id, message.author.username);
    if (xpResult?.leveledUp) {
      const lvlCfg = getGuildLevelConfig(guildId);
      const targetCh = lvlCfg.announceChannelId
        ? message.guild.channels.cache.get(lvlCfg.announceChannelId)
        : message.channel;
      if (isSendableTextChannel(targetCh)) {
        await targetCh.send({ content: `<@${message.author.id}> leveled up to **Level ${xpResult.level}**!` }).catch(() => {});
      }
    }
  } catch (err) {
    recordAppError('discord_xp', err);
  }

  // 3. Auto-responses (premium)
  try {
    if (hasActivePremium(guildId)) {
      const rules = db.prepare(`SELECT trigger_text, response_text, match_mode FROM auto_responses WHERE guild_id = ?`).all(guildId) as Array<{
        trigger_text: string;
        response_text: string;
        match_mode: string;
      }>;
      const lower = (message.content || '').trim().toLowerCase();
      for (const r of rules) {
        const trig = r.trigger_text.trim().toLowerCase();
        const hit = r.match_mode === 'exact' ? lower === trig : trig.length > 0 && lower.includes(trig);
        if (hit && isSendableTextChannel(message.channel)) {
          await message.channel.send({ content: r.response_text }).catch(() => {});
          break;
        }
      }
    }
  } catch (err) {
    recordAppError('discord_autoresponse', err);
  }

  // 4. Workflows (message_keyword)
  try {
    if (hasActivePremium(guildId)) {
      const wfs = db
        .prepare(`SELECT target_channel_id, action_payload FROM workflows WHERE guild_id = ? AND enabled = 1 AND trigger_event = 'message_keyword'`)
        .all(guildId) as Array<{ target_channel_id: string; action_payload: string }>;
      const lower = (message.content || '').toLowerCase();
      for (const wf of wfs) {
        const [kw, reply] = wf.action_payload.split('|');
        if (kw && lower.includes(kw.trim().toLowerCase())) {
          const ch = message.guild.channels.cache.get(wf.target_channel_id);
          if (isSendableTextChannel(ch)) {
            await ch.send({ content: (reply || wf.action_payload).replace(/\{user\}/g, `<@${message.author.id}>`) }).catch(() => {});
          }
        }
      }
    }
  } catch (err) {
    recordAppError('discord_workflow_msg', err);
  }
}
