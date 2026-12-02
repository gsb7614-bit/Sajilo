import { ApplicationCommandOptionType, PermissionFlagsBits } from 'discord.js';

export type CommandCategory =
  | 'Economy'
  | 'AI'
  | 'Moderation'
  | 'Administration'
  | 'Tickets'
  | 'Giveaways'
  | 'Welcome & Goodbye'
  | 'Utility'
  | 'Music'
  | 'Fun & Games'
  | 'Leveling & XP'
  | 'Social'
  | 'Configuration';

export interface CommandOptionDef {
  name: string;
  description: string;
  type: number;
  required?: boolean;
  min_value?: number;
  max_value?: number;
  min_length?: number;
  max_length?: number;
  choices?: Array<{ name: string; value: string | number }>;
  options?: CommandOptionDef[];
}

export interface RegisteredCommand {
  name: string;
  description: string;
  category: CommandCategory;
  usage: string;
  permissions: string;
  cooldownSeconds: number;
  premiumOnly: boolean;
  slashOptions?: CommandOptionDef[];
  defaultMemberPermissions?: string;
}

const S = ApplicationCommandOptionType.String;
const I = ApplicationCommandOptionType.Integer;
const B = ApplicationCommandOptionType.Boolean;
const U = ApplicationCommandOptionType.User;
const C = ApplicationCommandOptionType.Channel;
const R = ApplicationCommandOptionType.Role;
const SUB = ApplicationCommandOptionType.Subcommand;

export const REGISTERED_COMMANDS: RegisteredCommand[] = [
  // =========================================================================
  // 1. ECONOMY (4)
  // =========================================================================
  {
    name: 'balance',
    description: 'Check wallet and bank balance for yourself or another member.',
    category: 'Economy',
    usage: '/balance [user]',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
    slashOptions: [
      { name: 'user', description: 'Member whose balance to inspect', type: U, required: false },
    ],
  },
  {
    name: 'daily',
    description: 'Claim your daily server currency reward (24h cooldown).',
    category: 'Economy',
    usage: '/daily',
    permissions: 'Everyone',
    cooldownSeconds: 5,
    premiumOnly: false,
  },
  {
    name: 'pay',
    description: 'Transfer server currency from your wallet to another member.',
    category: 'Economy',
    usage: '/pay <user> <amount>',
    permissions: 'Everyone',
    cooldownSeconds: 5,
    premiumOnly: false,
    slashOptions: [
      { name: 'user', description: 'Member to pay', type: U, required: true },
      { name: 'amount', description: 'Amount to transfer', type: I, required: true, min_value: 1, max_value: 1000000 },
    ],
  },
  {
    name: 'weekly',
    description: 'Claim your weekly bonus server currency reward (7d cooldown).',
    category: 'Economy',
    usage: '/weekly',
    permissions: 'Everyone',
    cooldownSeconds: 5,
    premiumOnly: false,
  },

  // =========================================================================
  // 2. AI (2)
  // =========================================================================
  {
    name: 'ai',
    description: 'Ask SAJILO AI a question using the server configured persona.',
    category: 'AI',
    usage: '/ai <prompt>',
    permissions: 'Everyone',
    cooldownSeconds: 8,
    premiumOnly: true,
    slashOptions: [
      { name: 'prompt', description: 'Question or prompt for SAJILO AI', type: S, required: true, max_length: 1500 },
    ],
  },
  {
    name: 'aiadmin',
    description: 'Configure server AI assistant settings, tone, channel, and moderation assist.',
    category: 'AI',
    usage: '/aiadmin <enabled> [tone] [channel] [prompt]',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: true,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'enabled', description: 'Enable or disable AI features in this server', type: B, required: true },
      {
        name: 'tone',
        description: 'Response tone for AI replies',
        type: S,
        required: false,
        choices: [
          { name: 'Professional', value: 'professional' },
          { name: 'Concise', value: 'concise' },
          { name: 'Friendly', value: 'friendly' },
          { name: 'Technical', value: 'technical' },
        ],
      },
      { name: 'channel', description: 'Dedicated channel for AI responses', type: C, required: false },
      { name: 'prompt', description: 'Custom system instruction', type: S, required: false, max_length: 1000 },
    ],
  },

  // =========================================================================
  // 3. MODERATION (11)
  // =========================================================================
  {
    name: 'ban',
    description: 'Ban a member from the server and record a moderation case.',
    category: 'Moderation',
    usage: '/ban <user> [reason] [delete_days]',
    permissions: 'Ban Members',
    cooldownSeconds: 3,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.BanMembers.toString(),
    slashOptions: [
      { name: 'user', description: 'Member to ban', type: U, required: true },
      { name: 'reason', description: 'Reason for the ban', type: S, required: false, max_length: 400 },
      { name: 'delete_days', description: 'Days of recent messages to delete (0-7)', type: I, required: false, min_value: 0, max_value: 7 },
    ],
  },
  {
    name: 'clear',
    description: 'Bulk delete up to 100 recent messages in the current channel.',
    category: 'Moderation',
    usage: '/clear <count> [user]',
    permissions: 'Manage Messages',
    cooldownSeconds: 4,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageMessages.toString(),
    slashOptions: [
      { name: 'count', description: 'Number of messages to delete (1-100)', type: I, required: true, min_value: 1, max_value: 100 },
      { name: 'user', description: 'Only delete messages from this user', type: U, required: false },
    ],
  },
  {
    name: 'clearwarnings',
    description: 'Clear all recorded warnings for a specific member.',
    category: 'Moderation',
    usage: '/clearwarnings <user>',
    permissions: 'Moderate Members',
    cooldownSeconds: 4,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ModerateMembers.toString(),
    slashOptions: [
      { name: 'user', description: 'Member whose warnings will be cleared', type: U, required: true },
    ],
  },
  {
    name: 'kick',
    description: 'Kick a member from the server and log an audit case.',
    category: 'Moderation',
    usage: '/kick <user> [reason]',
    permissions: 'Kick Members',
    cooldownSeconds: 3,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.KickMembers.toString(),
    slashOptions: [
      { name: 'user', description: 'Member to kick', type: U, required: true },
      { name: 'reason', description: 'Reason for the kick', type: S, required: false, max_length: 400 },
    ],
  },
  {
    name: 'lock',
    description: 'Lock the current or specified text channel for @everyone.',
    category: 'Moderation',
    usage: '/lock [channel] [reason]',
    permissions: 'Manage Channels',
    cooldownSeconds: 4,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageChannels.toString(),
    slashOptions: [
      { name: 'channel', description: 'Channel to lock (defaults to current)', type: C, required: false },
      { name: 'reason', description: 'Reason for locking channel', type: S, required: false, max_length: 300 },
    ],
  },
  {
    name: 'modhistory',
    description: 'View server moderation case history or filter by member.',
    category: 'Moderation',
    usage: '/modhistory [user]',
    permissions: 'Moderate Members',
    cooldownSeconds: 4,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ModerateMembers.toString(),
    slashOptions: [
      { name: 'user', description: 'Member to filter moderation cases for', type: U, required: false },
    ],
  },
  {
    name: 'timeout',
    description: 'Temporarily timeout a member for a specified number of minutes.',
    category: 'Moderation',
    usage: '/timeout <user> <minutes> [reason]',
    permissions: 'Moderate Members',
    cooldownSeconds: 3,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ModerateMembers.toString(),
    slashOptions: [
      { name: 'user', description: 'Member to timeout', type: U, required: true },
      { name: 'minutes', description: 'Timeout duration in minutes (1-40320)', type: I, required: true, min_value: 1, max_value: 40320 },
      { name: 'reason', description: 'Reason for timeout', type: S, required: false, max_length: 400 },
    ],
  },
  {
    name: 'unlock',
    description: 'Unlock a previously locked text channel for @everyone.',
    category: 'Moderation',
    usage: '/unlock [channel] [reason]',
    permissions: 'Manage Channels',
    cooldownSeconds: 4,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageChannels.toString(),
    slashOptions: [
      { name: 'channel', description: 'Channel to unlock (defaults to current)', type: C, required: false },
      { name: 'reason', description: 'Reason for unlocking channel', type: S, required: false, max_length: 300 },
    ],
  },
  {
    name: 'untimeout',
    description: 'Remove an active timeout from a member.',
    category: 'Moderation',
    usage: '/untimeout <user> [reason]',
    permissions: 'Moderate Members',
    cooldownSeconds: 3,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ModerateMembers.toString(),
    slashOptions: [
      { name: 'user', description: 'Member to untimeout', type: U, required: true },
      { name: 'reason', description: 'Reason for removing timeout', type: S, required: false, max_length: 300 },
    ],
  },
  {
    name: 'warn',
    description: 'Issue a formal warning saved to the server moderation log.',
    category: 'Moderation',
    usage: '/warn <user> <reason>',
    permissions: 'Moderate Members',
    cooldownSeconds: 3,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ModerateMembers.toString(),
    slashOptions: [
      { name: 'user', description: 'Member to warn', type: U, required: true },
      { name: 'reason', description: 'Reason for the warning', type: S, required: true, max_length: 400 },
    ],
  },
  {
    name: 'warnings',
    description: 'List all formal warnings recorded for a member.',
    category: 'Moderation',
    usage: '/warnings <user>',
    permissions: 'Moderate Members',
    cooldownSeconds: 3,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ModerateMembers.toString(),
    slashOptions: [
      { name: 'user', description: 'Member to inspect warnings for', type: U, required: true },
    ],
  },

  // =========================================================================
  // 4. ADMINISTRATION (11)
  // =========================================================================
  {
    name: 'announce',
    description: 'Send a formatted server announcement to a chosen channel.',
    category: 'Administration',
    usage: '/announce <channel> <title> <message>',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'channel', description: 'Destination text channel', type: C, required: true },
      { name: 'title', description: 'Announcement headline', type: S, required: true, max_length: 120 },
      { name: 'message', description: 'Announcement body text', type: S, required: true, max_length: 1500 },
    ],
  },
  {
    name: 'announcement',
    description: 'Manage server and global dashboard announcements.',
    category: 'Administration',
    usage: '/announcement <action> [message] [channel]',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      {
        name: 'action',
        description: 'View or publish an announcement',
        type: S,
        required: true,
        choices: [
          { name: 'Latest', value: 'latest' },
          { name: 'Publish', value: 'publish' },
        ],
      },
      { name: 'message', description: 'Message to publish', type: S, required: false, max_length: 1500 },
      { name: 'channel', description: 'Channel to post in', type: C, required: false },
    ],
  },
  {
    name: 'auditlog',
    description: 'Inspect recent Discord native audit log entries for this server.',
    category: 'Administration',
    usage: '/auditlog [limit]',
    permissions: 'View Audit Log',
    cooldownSeconds: 6,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ViewAuditLog.toString(),
    slashOptions: [
      { name: 'limit', description: 'Number of audit entries to display (1-15)', type: I, required: false, min_value: 1, max_value: 15 },
    ],
  },
  {
    name: 'autoresponse',
    description: 'Create, list, or delete keyword auto-responses for chat messages.',
    category: 'Administration',
    usage: '/autoresponse <add|list|delete> ...',
    permissions: 'Manage Guild',
    cooldownSeconds: 4,
    premiumOnly: true,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      {
        name: 'add',
        description: 'Add a new keyword auto-response',
        type: SUB,
        options: [
          { name: 'trigger', description: 'Trigger phrase', type: S, required: true, max_length: 100 },
          { name: 'response', description: 'Reply message text', type: S, required: true, max_length: 1000 },
          {
            name: 'mode',
            description: 'How to match the trigger phrase',
            type: S,
            required: false,
            choices: [
              { name: 'Contains', value: 'contains' },
              { name: 'Exact', value: 'exact' },
            ],
          },
        ],
      },
      { name: 'list', description: 'List all configured auto-responses', type: SUB },
      {
        name: 'delete',
        description: 'Delete an auto-response by ID',
        type: SUB,
        options: [{ name: 'id', description: 'Auto-response ID', type: I, required: true, min_value: 1 }],
      },
    ],
  },
  {
    name: 'customcmd',
    description: 'Create, run, list, or delete custom text commands for this server.',
    category: 'Administration',
    usage: '/customcmd <create|run|list|delete> ...',
    permissions: 'Manage Guild',
    cooldownSeconds: 4,
    premiumOnly: true,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      {
        name: 'create',
        description: 'Create or update a custom command',
        type: SUB,
        options: [
          { name: 'name', description: 'Custom command name', type: S, required: true, max_length: 32 },
          { name: 'response', description: 'Response text', type: S, required: true, max_length: 1500 },
        ],
      },
      {
        name: 'run',
        description: 'Execute a saved custom command',
        type: SUB,
        options: [{ name: 'name', description: 'Custom command name', type: S, required: true, max_length: 32 }],
      },
      { name: 'list', description: 'List custom commands configured in this server', type: SUB },
      {
        name: 'delete',
        description: 'Remove a custom command',
        type: SUB,
        options: [{ name: 'name', description: 'Custom command name', type: S, required: true, max_length: 32 }],
      },
    ],
  },
  {
    name: 'playerdm',
    description: 'Send a direct message from the server staff to a member.',
    category: 'Administration',
    usage: '/playerdm <user> <message>',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'user', description: 'Recipient member', type: U, required: true },
      { name: 'message', description: 'Message content to send', type: S, required: true, max_length: 1500 },
    ],
  },
  {
    name: 'serverbackup',
    description: 'Create, list, or inspect snapshots of server roles, channels, and SAJILO config.',
    category: 'Administration',
    usage: '/serverbackup <create|list|inspect> [id]',
    permissions: 'Administrator',
    cooldownSeconds: 10,
    premiumOnly: true,
    defaultMemberPermissions: PermissionFlagsBits.Administrator.toString(),
    slashOptions: [
      { name: 'create', description: 'Save a new server structure and config snapshot', type: SUB },
      { name: 'list', description: 'List saved server backups', type: SUB },
      {
        name: 'inspect',
        description: 'Inspect details of a saved backup ID',
        type: SUB,
        options: [{ name: 'id', description: 'Backup ID', type: I, required: true, min_value: 1 }],
      },
    ],
  },
  {
    name: 'serverhealth',
    description: 'Check server security, bot permissions, automod, and gateway health.',
    category: 'Administration',
    usage: '/serverhealth',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
  },
  {
    name: 'serverhistory',
    description: 'View recent SAJILO activity and configuration history for this server.',
    category: 'Administration',
    usage: '/serverhistory [limit]',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'limit', description: 'Number of events to show (1-20)', type: I, required: false, min_value: 1, max_value: 20 },
    ],
  },
  {
    name: 'staff',
    description: 'List server administrators and moderators currently in the server.',
    category: 'Administration',
    usage: '/staff',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
  },
  {
    name: 'workflow',
    description: 'Create, list, toggle, or delete automated server workflows.',
    category: 'Administration',
    usage: '/workflow <create|list|toggle|delete> ...',
    permissions: 'Administrator',
    cooldownSeconds: 5,
    premiumOnly: true,
    defaultMemberPermissions: PermissionFlagsBits.Administrator.toString(),
    slashOptions: [
      {
        name: 'create',
        description: 'Create an automated workflow rule',
        type: SUB,
        options: [
          { name: 'name', description: 'Workflow name', type: S, required: true, max_length: 60 },
          {
            name: 'trigger',
            description: 'Trigger event',
            type: S,
            required: true,
            choices: [
              { name: 'Member Join', value: 'member_join' },
              { name: 'Message Keyword', value: 'message_keyword' },
            ],
          },
          { name: 'channel', description: 'Target text channel for notification', type: C, required: true },
          { name: 'payload', description: 'Message template or keyword|message', type: S, required: true, max_length: 500 },
        ],
      },
      { name: 'list', description: 'List configured workflows', type: SUB },
      {
        name: 'toggle',
        description: 'Enable or disable a workflow by ID',
        type: SUB,
        options: [
          { name: 'id', description: 'Workflow ID', type: I, required: true, min_value: 1 },
          { name: 'enabled', description: 'Enable workflow', type: B, required: true },
        ],
      },
      {
        name: 'delete',
        description: 'Delete a workflow by ID',
        type: SUB,
        options: [{ name: 'id', description: 'Workflow ID', type: I, required: true, min_value: 1 }],
      },
    ],
  },

  // =========================================================================
  // 5. TICKETS (3)
  // =========================================================================
  {
    name: 'ticket',
    description: 'Open, close, or list support tickets in this server.',
    category: 'Tickets',
    usage: '/ticket <open|close|list> ...',
    permissions: 'Everyone',
    cooldownSeconds: 5,
    premiumOnly: false,
    slashOptions: [
      {
        name: 'open',
        description: 'Open a new support ticket',
        type: SUB,
        options: [
          { name: 'subject', description: 'Brief summary of your issue', type: S, required: true, max_length: 140 },
          { name: 'category', description: 'Optional ticket category', type: S, required: false, max_length: 40 },
        ],
      },
      {
        name: 'close',
        description: 'Close an open support ticket by ID',
        type: SUB,
        options: [{ name: 'id', description: 'Ticket ID (defaults to your latest open ticket)', type: I, required: false, min_value: 1 }],
      },
      { name: 'list', description: 'View open tickets in this server', type: SUB },
    ],
  },
  {
    name: 'ticket-category',
    description: 'Create, list, or delete support ticket categories.',
    category: 'Tickets',
    usage: '/ticket-category <add|list|delete> ...',
    permissions: 'Manage Channels',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageChannels.toString(),
    slashOptions: [
      {
        name: 'add',
        description: 'Add a ticket category',
        type: SUB,
        options: [
          { name: 'name', description: 'Category name', type: S, required: true, max_length: 40 },
          { name: 'description', description: 'Category description', type: S, required: false, max_length: 140 },
          { name: 'role', description: 'Support role for this category', type: R, required: false },
        ],
      },
      { name: 'list', description: 'List ticket categories', type: SUB },
      {
        name: 'delete',
        description: 'Delete a ticket category by name',
        type: SUB,
        options: [{ name: 'name', description: 'Category name', type: S, required: true, max_length: 40 }],
      },
    ],
  },
  {
    name: 'ticket-setup',
    description: 'Configure ticket system settings and support role for this server.',
    category: 'Tickets',
    usage: '/ticket-setup <enabled> [support_role] [category_channel] [transcript_channel] [title]',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'enabled', description: 'Enable or disable the ticket system', type: B, required: true },
      { name: 'support_role', description: 'Staff role that manages tickets', type: R, required: false },
      { name: 'category_channel', description: 'Discord category for ticket channels', type: C, required: false },
      { name: 'transcript_channel', description: 'Channel for ticket transcripts', type: C, required: false },
      { name: 'title', description: 'Ticket panel title', type: S, required: false, max_length: 100 },
    ],
  },

  // =========================================================================
  // 6. GIVEAWAYS (1)
  // =========================================================================
  {
    name: 'giveaway',
    description: 'Start, join, end, reroll, or list server giveaways.',
    category: 'Giveaways',
    usage: '/giveaway <start|join|end|reroll|list> ...',
    permissions: 'Everyone / Manage Guild',
    cooldownSeconds: 4,
    premiumOnly: false,
    slashOptions: [
      {
        name: 'start',
        description: 'Start a new giveaway (Manage Guild required)',
        type: SUB,
        options: [
          { name: 'prize', description: 'Giveaway prize description', type: S, required: true, max_length: 120 },
          { name: 'minutes', description: 'Duration in minutes', type: I, required: true, min_value: 1, max_value: 43200 },
          { name: 'winners', description: 'Number of winners (1-25)', type: I, required: false, min_value: 1, max_value: 25 },
        ],
      },
      {
        name: 'join',
        description: 'Enter an active giveaway by ID',
        type: SUB,
        options: [{ name: 'id', description: 'Giveaway ID', type: I, required: true, min_value: 1 }],
      },
      {
        name: 'end',
        description: 'End a giveaway early and pick winners (Manage Guild required)',
        type: SUB,
        options: [{ name: 'id', description: 'Giveaway ID', type: I, required: true, min_value: 1 }],
      },
      {
        name: 'reroll',
        description: 'Reroll winners for a giveaway (Manage Guild required)',
        type: SUB,
        options: [{ name: 'id', description: 'Giveaway ID', type: I, required: true, min_value: 1 }],
      },
      { name: 'list', description: 'List active giveaways in this server', type: SUB },
    ],
  },

  // =========================================================================
  // 7. WELCOME & GOODBYE (1)
  // =========================================================================
  {
    name: 'welcomeconfig',
    description: 'Configure welcome/goodbye messages, channels, and auto-role.',
    category: 'Welcome & Goodbye',
    usage: '/welcomeconfig <welcome_enabled> [welcome_channel] [welcome_message] ...',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'welcome_enabled', description: 'Enable or disable welcome messages', type: B, required: true },
      { name: 'welcome_channel', description: 'Channel for welcome messages', type: C, required: false },
      { name: 'welcome_message', description: 'Use {user}, {username}, {server}', type: S, required: false, max_length: 500 },
      { name: 'leave_enabled', description: 'Enable or disable goodbye messages', type: B, required: false },
      { name: 'leave_channel', description: 'Channel for goodbye messages', type: C, required: false },
      { name: 'leave_message', description: 'Goodbye message template', type: S, required: false, max_length: 500 },
      { name: 'autorole', description: 'Role assigned automatically to new members', type: R, required: false },
    ],
  },

  // =========================================================================
  // 8. UTILITY (12)
  // =========================================================================
  {
    name: 'analytics',
    description: 'View live SAJILO command, moderation, ticket, and event analytics.',
    category: 'Utility',
    usage: '/analytics',
    permissions: 'Everyone',
    cooldownSeconds: 5,
    premiumOnly: false,
  },
  {
    name: 'avatar',
    description: 'Display a member avatar image link in high resolution.',
    category: 'Utility',
    usage: '/avatar [user]',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
    slashOptions: [
      { name: 'user', description: 'Member whose avatar to display', type: U, required: false },
    ],
  },
  {
    name: 'botstats',
    description: 'Display SAJILO bot uptime, memory usage, guilds, and command stats.',
    category: 'Utility',
    usage: '/botstats',
    permissions: 'Everyone',
    cooldownSeconds: 5,
    premiumOnly: false,
  },
  {
    name: 'dashboard',
    description: 'Get the direct link to the SAJILO web control dashboard.',
    category: 'Utility',
    usage: '/dashboard',
    permissions: 'Everyone',
    cooldownSeconds: 5,
    premiumOnly: false,
  },
  {
    name: 'help',
    description: 'Browse all 77 SAJILO slash commands by category or inspect one command.',
    category: 'Utility',
    usage: '/help [command] [category]',
    permissions: 'Everyone',
    cooldownSeconds: 4,
    premiumOnly: false,
    slashOptions: [
      { name: 'command', description: 'Specific command name to inspect', type: S, required: false, max_length: 32 },
      { name: 'category', description: 'Filter commands by category', type: S, required: false, max_length: 32 },
    ],
  },
  {
    name: 'ping',
    description: 'Check SAJILO gateway latency, API response time, and uptime.',
    category: 'Utility',
    usage: '/ping',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
  },
  {
    name: 'roleinfo',
    description: 'Inspect a Discord server role ID, color, position, and member count.',
    category: 'Utility',
    usage: '/roleinfo <role>',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
    slashOptions: [
      { name: 'role', description: 'Role to inspect', type: R, required: true },
    ],
  },
  {
    name: 'serverinfo',
    description: 'Display live Discord server metadata, owner, member count, and boosts.',
    category: 'Utility',
    usage: '/serverinfo',
    permissions: 'Everyone',
    cooldownSeconds: 4,
    premiumOnly: false,
  },
  {
    name: 'serverstats',
    description: 'Display detailed channel, role, boost, and activity metrics for this server.',
    category: 'Utility',
    usage: '/serverstats',
    permissions: 'Everyone',
    cooldownSeconds: 5,
    premiumOnly: false,
  },
  {
    name: 'tempvoice',
    description: 'Configure automatic temporary voice channels or rename your temp channel.',
    category: 'Utility',
    usage: '/tempvoice <setup|rename|limit|status> ...',
    permissions: 'Everyone / Manage Channels',
    cooldownSeconds: 5,
    premiumOnly: true,
    slashOptions: [
      {
        name: 'setup',
        description: 'Configure Join-to-Create temporary voice lobby (Manage Channels required)',
        type: SUB,
        options: [
          { name: 'enabled', description: 'Enable temporary voice channels', type: B, required: true },
          { name: 'lobby', description: 'Join-to-Create voice channel', type: C, required: false },
          { name: 'category', description: 'Category where temp channels are created', type: C, required: false },
          { name: 'limit', description: 'Default member limit (0 = unlimited)', type: I, required: false, min_value: 0, max_value: 99 },
        ],
      },
      {
        name: 'rename',
        description: 'Rename the temporary voice channel you own',
        type: SUB,
        options: [{ name: 'name', description: 'New channel name', type: S, required: true, max_length: 60 }],
      },
      {
        name: 'limit',
        description: 'Set user limit on your temporary voice channel',
        type: SUB,
        options: [{ name: 'users', description: 'Max users (0 = unlimited)', type: I, required: true, min_value: 0, max_value: 99 }],
      },
      { name: 'status', description: 'Show temporary voice configuration', type: SUB },
    ],
  },
  {
    name: 'tts',
    description: 'Send a native Discord Text-to-Speech message in the current channel.',
    category: 'Utility',
    usage: '/tts <text>',
    permissions: 'Send TTS Messages',
    cooldownSeconds: 8,
    premiumOnly: true,
    defaultMemberPermissions: PermissionFlagsBits.SendTTSMessages.toString(),
    slashOptions: [
      { name: 'text', description: 'Message text to speak', type: S, required: true, max_length: 300 },
    ],
  },
  {
    name: 'userinfo',
    description: 'Inspect Discord account creation date, roles, and server join date.',
    category: 'Utility',
    usage: '/userinfo [user]',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
    slashOptions: [
      { name: 'user', description: 'Target member', type: U, required: false },
    ],
  },

  // =========================================================================
  // 9. MUSIC (17)
  // =========================================================================
  {
    name: 'clearqueue',
    description: 'Remove all upcoming tracks from the server music queue.',
    category: 'Music',
    usage: '/clearqueue',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
  },
  {
    name: 'disconnect',
    description: 'Clear active voice session state and leave the voice channel.',
    category: 'Music',
    usage: '/disconnect',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
  },
  {
    name: 'join',
    description: 'Bind the SAJILO music queue session to your current voice channel.',
    category: 'Music',
    usage: '/join',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
  },
  {
    name: 'leave',
    description: 'Exit the current server voice queue session.',
    category: 'Music',
    usage: '/leave',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
  },
  {
    name: 'loop',
    description: 'Set music queue repeat mode (off, track, or queue).',
    category: 'Music',
    usage: '/loop <mode>',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
    slashOptions: [
      {
        name: 'mode',
        description: 'Loop mode',
        type: S,
        required: true,
        choices: [
          { name: 'Off', value: 'off' },
          { name: 'Track', value: 'track' },
          { name: 'Queue', value: 'queue' },
        ],
      },
    ],
  },
  {
    name: 'nowplaying',
    description: 'Show the currently active track and playback state.',
    category: 'Music',
    usage: '/nowplaying',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
  },
  {
    name: 'pause',
    description: 'Pause the active music queue playback state.',
    category: 'Music',
    usage: '/pause',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
  },
  {
    name: 'play',
    description: 'Add a song name or URL to your server music queue.',
    category: 'Music',
    usage: '/play <query>',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
    slashOptions: [
      { name: 'query', description: 'Track title or URL', type: S, required: true, max_length: 250 },
    ],
  },
  {
    name: 'previous',
    description: 'Jump back to the previous track in the music queue.',
    category: 'Music',
    usage: '/previous',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
  },
  {
    name: 'queue',
    description: 'List tracks currently queued in this server.',
    category: 'Music',
    usage: '/queue [page]',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
    slashOptions: [
      { name: 'page', description: 'Queue page number', type: I, required: false, min_value: 1, max_value: 50 },
    ],
  },
  {
    name: 'remove',
    description: 'Remove a specific track number from the music queue.',
    category: 'Music',
    usage: '/remove <position>',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
    slashOptions: [
      { name: 'position', description: 'Track number in queue (1-based)', type: I, required: true, min_value: 1, max_value: 500 },
    ],
  },
  {
    name: 'resume',
    description: 'Resume a paused music queue.',
    category: 'Music',
    usage: '/resume',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
  },
  {
    name: 'search',
    description: 'Search saved queue history or stage a track query.',
    category: 'Music',
    usage: '/search <query>',
    permissions: 'Everyone',
    cooldownSeconds: 4,
    premiumOnly: false,
    slashOptions: [
      { name: 'query', description: 'Keywords to search', type: S, required: true, max_length: 150 },
    ],
  },
  {
    name: 'shuffle',
    description: 'Randomize the order of upcoming tracks in the music queue.',
    category: 'Music',
    usage: '/shuffle',
    permissions: 'Everyone',
    cooldownSeconds: 4,
    premiumOnly: false,
  },
  {
    name: 'skip',
    description: 'Skip to the next track in the music queue.',
    category: 'Music',
    usage: '/skip',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
  },
  {
    name: 'stop',
    description: 'Stop playback and clear the active server music queue.',
    category: 'Music',
    usage: '/stop',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
  },
  {
    name: 'volume',
    description: 'Adjust the music player volume level (1-100%).',
    category: 'Music',
    usage: '/volume <percent>',
    permissions: 'Everyone',
    cooldownSeconds: 3,
    premiumOnly: false,
    slashOptions: [
      { name: 'percent', description: 'Volume percentage (1-100)', type: I, required: true, min_value: 1, max_value: 100 },
    ],
  },

  // =========================================================================
  // 10. FUN & GAMES (2)
  // =========================================================================
  {
    name: 'coinflip',
    description: 'Flip a fair coin (Heads or Tails) with optional side call.',
    category: 'Fun & Games',
    usage: '/coinflip [choice]',
    permissions: 'Everyone',
    cooldownSeconds: 2,
    premiumOnly: false,
    slashOptions: [
      {
        name: 'choice',
        description: 'Call heads or tails',
        type: S,
        required: false,
        choices: [
          { name: 'Heads', value: 'heads' },
          { name: 'Tails', value: 'tails' },
        ],
      },
    ],
  },
  {
    name: 'dice',
    description: 'Roll one or more dice with customizable sides.',
    category: 'Fun & Games',
    usage: '/dice [sides] [count]',
    permissions: 'Everyone',
    cooldownSeconds: 2,
    premiumOnly: false,
    slashOptions: [
      { name: 'sides', description: 'Number of sides per die (2-1000, default 6)', type: I, required: false, min_value: 2, max_value: 1000 },
      { name: 'count', description: 'Number of dice to roll (1-10, default 1)', type: I, required: false, min_value: 1, max_value: 10 },
    ],
  },

  // =========================================================================
  // 11. LEVELING & XP (2)
  // =========================================================================
  {
    name: 'leaderboard',
    description: 'Display top server XP and economy rankings.',
    category: 'Leveling & XP',
    usage: '/leaderboard [type]',
    permissions: 'Everyone',
    cooldownSeconds: 5,
    premiumOnly: false,
    slashOptions: [
      {
        name: 'type',
        description: 'Leaderboard type (XP or Economy)',
        type: S,
        required: false,
        choices: [
          { name: 'XP & Levels', value: 'xp' },
          { name: 'Economy Balance', value: 'economy' },
        ],
      },
    ],
  },
  {
    name: 'rank',
    description: 'Check XP, current level, and server rank for yourself or a member.',
    category: 'Leveling & XP',
    usage: '/rank [user]',
    permissions: 'Everyone',
    cooldownSeconds: 4,
    premiumOnly: false,
    slashOptions: [
      { name: 'user', description: 'Member whose rank to inspect', type: U, required: false },
    ],
  },

  // =========================================================================
  // 12. SOCIAL (5)
  // =========================================================================
  {
    name: 'poll',
    description: 'Create an interactive reaction poll or view/close poll results.',
    category: 'Social',
    usage: '/poll <question> <options>',
    permissions: 'Everyone',
    cooldownSeconds: 5,
    premiumOnly: false,
    slashOptions: [
      { name: 'question', description: 'Poll question', type: S, required: true, max_length: 200 },
      { name: 'options', description: 'Comma-separated choices (2-5 options)', type: S, required: true, max_length: 400 },
    ],
  },
  {
    name: 'reactionrole',
    description: 'Bind or remove a reaction role on a specific Discord message.',
    category: 'Social',
    usage: '/reactionrole <add|remove|list> ...',
    permissions: 'Manage Roles',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageRoles.toString(),
    slashOptions: [
      {
        name: 'add',
        description: 'Bind an emoji on a message to a role',
        type: SUB,
        options: [
          { name: 'message_id', description: 'Target message ID in this channel', type: S, required: true },
          { name: 'emoji', description: 'Emoji character or name', type: S, required: true, max_length: 64 },
          { name: 'role', description: 'Role to grant/remove on reaction', type: R, required: true },
        ],
      },
      {
        name: 'remove',
        description: 'Remove a reaction role binding by ID',
        type: SUB,
        options: [{ name: 'id', description: 'Reaction role rule ID', type: I, required: true, min_value: 1 }],
      },
      { name: 'list', description: 'List reaction roles configured in this server', type: SUB },
    ],
  },
  {
    name: 'starboard',
    description: 'Configure starboard channel, threshold, and emoji for highlighted messages.',
    category: 'Social',
    usage: '/starboard <enabled> [channel] [threshold] [emoji]',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'enabled', description: 'Enable or disable starboard', type: B, required: true },
      { name: 'channel', description: 'Channel to repost starred messages', type: C, required: false },
      { name: 'threshold', description: 'Minimum reactions required (1-50)', type: I, required: false, min_value: 1, max_value: 50 },
      { name: 'emoji', description: 'Starboard reaction emoji (default ⭐)', type: S, required: false, max_length: 32 },
    ],
  },
  {
    name: 'suggest',
    description: 'Submit a community suggestion tracked in the server suggestions log.',
    category: 'Social',
    usage: '/suggest <idea>',
    permissions: 'Everyone',
    cooldownSeconds: 15,
    premiumOnly: false,
    slashOptions: [
      { name: 'idea', description: 'Your suggestion for the server', type: S, required: true, max_length: 800 },
    ],
  },
  {
    name: 'suggestion',
    description: 'Approve, deny, or inspect community suggestions.',
    category: 'Social',
    usage: '/suggestion <approve|deny|list> ...',
    permissions: 'Manage Guild',
    cooldownSeconds: 4,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      {
        name: 'approve',
        description: 'Approve a suggestion by ID',
        type: SUB,
        options: [
          { name: 'id', description: 'Suggestion ID', type: I, required: true, min_value: 1 },
          { name: 'notes', description: 'Staff review notes', type: S, required: false, max_length: 300 },
        ],
      },
      {
        name: 'deny',
        description: 'Deny a suggestion by ID',
        type: SUB,
        options: [
          { name: 'id', description: 'Suggestion ID', type: I, required: true, min_value: 1 },
          { name: 'notes', description: 'Staff reason', type: S, required: false, max_length: 300 },
        ],
      },
      { name: 'list', description: 'List recent server suggestions', type: SUB },
    ],
  },

  // =========================================================================
  // 13. CONFIGURATION (6)
  // =========================================================================
  {
    name: 'automod',
    description: 'Inspect or configure anti-spam, anti-links, anti-invites, and caps filters.',
    category: 'Configuration',
    usage: '/automod [enabled] [anti_links] [anti_invites] [caps_filter] [action]',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'enabled', description: 'Enable or disable automod', type: B, required: false },
      { name: 'anti_links', description: 'Block external URLs', type: B, required: false },
      { name: 'anti_invites', description: 'Block Discord invite links', type: B, required: false },
      { name: 'caps_filter', description: 'Filter excessive uppercase messages', type: B, required: false },
      {
        name: 'action',
        description: 'Automod action on violation',
        type: S,
        required: false,
        choices: [
          { name: 'Delete', value: 'delete' },
          { name: 'Warn', value: 'warn' },
          { name: 'Timeout', value: 'timeout' },
        ],
      },
    ],
  },
  {
    name: 'economyconfig',
    description: 'Configure server currency name, symbol, and daily reward amount.',
    category: 'Configuration',
    usage: '/economyconfig <enabled> [currency_name] [currency_symbol] [daily_amount]',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'enabled', description: 'Enable or disable server economy', type: B, required: true },
      { name: 'currency_name', description: 'Currency name (e.g. Credits)', type: S, required: false, max_length: 32 },
      { name: 'currency_symbol', description: 'Currency symbol (e.g. ◈)', type: S, required: false, max_length: 6 },
      { name: 'daily_amount', description: 'Daily claim reward amount', type: I, required: false, min_value: 1, max_value: 1000000 },
    ],
  },
  {
    name: 'levelconfig',
    description: 'Configure XP leveling status, XP per message, cooldown, and level-up channel.',
    category: 'Configuration',
    usage: '/levelconfig <enabled> [xp_per_message] [cooldown_seconds] [channel]',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'enabled', description: 'Enable or disable XP leveling', type: B, required: true },
      { name: 'xp_per_message', description: 'XP granted per eligible message (1-100)', type: I, required: false, min_value: 1, max_value: 100 },
      { name: 'cooldown_seconds', description: 'Seconds between XP awards (5-600)', type: I, required: false, min_value: 5, max_value: 600 },
      { name: 'channel', description: 'Channel for level-up announcements', type: C, required: false },
    ],
  },
  {
    name: 'modconfig',
    description: 'Configure warning thresholds, auto-escalation, and moderation log channel.',
    category: 'Configuration',
    usage: '/modconfig [warn_threshold] [auto_action] [log_channel] [dm_on_action]',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'warn_threshold', description: 'Warnings before auto-action (1-20)', type: I, required: false, min_value: 1, max_value: 20 },
      {
        name: 'auto_action',
        description: 'Automatic moderation escalation',
        type: S,
        required: false,
        choices: [
          { name: 'None', value: 'none' },
          { name: 'Timeout 10m', value: 'timeout' },
          { name: 'Kick', value: 'kick' },
        ],
      },
      { name: 'log_channel', description: 'Moderation log channel', type: C, required: false },
      { name: 'dm_on_action', description: 'DM members when moderated', type: B, required: false },
    ],
  },
  {
    name: 'permissions',
    description: 'Grant or deny role access to specific SAJILO slash commands.',
    category: 'Configuration',
    usage: '/permissions <set|clear|list> ...',
    permissions: 'Administrator',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.Administrator.toString(),
    slashOptions: [
      {
        name: 'set',
        description: 'Allow or deny a role from using a command',
        type: SUB,
        options: [
          { name: 'command', description: 'Command name (without /)', type: S, required: true, max_length: 32 },
          { name: 'role', description: 'Discord role', type: R, required: true },
          { name: 'allow', description: 'Allow (true) or deny (false)', type: B, required: true },
        ],
      },
      {
        name: 'clear',
        description: 'Clear custom role overrides for a command',
        type: SUB,
        options: [{ name: 'command', description: 'Command name (without /)', type: S, required: true, max_length: 32 }],
      },
      { name: 'list', description: 'List all custom command permission rules', type: SUB },
    ],
  },
  {
    name: 'serverconfig',
    description: 'View or update core SAJILO settings (prefix, locale, mod log, mute role).',
    category: 'Configuration',
    usage: '/serverconfig [prefix] [locale] [mod_log] [mute_role]',
    permissions: 'Manage Guild',
    cooldownSeconds: 5,
    premiumOnly: false,
    defaultMemberPermissions: PermissionFlagsBits.ManageGuild.toString(),
    slashOptions: [
      { name: 'prefix', description: 'Server legacy prefix (1-5 chars)', type: S, required: false, max_length: 5 },
      { name: 'locale', description: 'Server language code (e.g. en)', type: S, required: false, max_length: 12 },
      { name: 'mod_log', description: 'Moderation log channel', type: C, required: false },
      { name: 'mute_role', description: 'Mute role', type: R, required: false },
    ],
  },
];

function serializeOption(opt: CommandOptionDef): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: opt.name,
    description: opt.description.slice(0, 100),
    type: opt.type,
  };
  if (typeof opt.required === 'boolean') out.required = opt.required;
  if (typeof opt.min_value === 'number') out.min_value = opt.min_value;
  if (typeof opt.max_value === 'number') out.max_value = opt.max_value;
  if (typeof opt.min_length === 'number') out.min_length = opt.min_length;
  if (typeof opt.max_length === 'number') out.max_length = opt.max_length;
  if (opt.choices && opt.choices.length > 0) out.choices = opt.choices;
  if (opt.options && opt.options.length > 0) out.options = opt.options.map(serializeOption);
  return out;
}

export function buildDiscordCommandPayloads() {
  return REGISTERED_COMMANDS.map((cmd) => ({
    name: cmd.name,
    description: cmd.description.slice(0, 100),
    options: (cmd.slashOptions ?? []).map(serializeOption),
    ...(cmd.defaultMemberPermissions ? { default_member_permissions: cmd.defaultMemberPermissions } : {}),
  }));
}

export function validateCommandDefinitions(): { valid: boolean; total: number; errors: string[] } {
  const errors: string[] = [];
  const seen = new Set<string>();

  if (REGISTERED_COMMANDS.length !== 77) {
    errors.push(`Expected 77 command definitions, found ${REGISTERED_COMMANDS.length}.`);
  }

  for (const cmd of REGISTERED_COMMANDS) {
    if (!/^[a-z0-9_-]{1,32}$/.test(cmd.name)) {
      errors.push(`Invalid command name: ${cmd.name}`);
    }
    if (seen.has(cmd.name)) {
      errors.push(`Duplicate command name: ${cmd.name}`);
    }
    seen.add(cmd.name);

    if (!cmd.description || cmd.description.length > 100) {
      errors.push(`Command /${cmd.name} description must be 1-100 characters.`);
    }

    const checkOptionList = (opts: CommandOptionDef[] | undefined, path: string) => {
      if (!opts || opts.length === 0) return;
      if (opts.length > 25) {
        errors.push(`${path} exceeds 25 options.`);
      }
      let sawOptional = false;
      const subSeen = new Set<string>();
      for (const o of opts) {
        if (!/^[a-z0-9_-]{1,32}$/.test(o.name)) {
          errors.push(`Invalid option name ${path}.${o.name}`);
        }
        if (subSeen.has(o.name)) {
          errors.push(`Duplicate option name ${path}.${o.name}`);
        }
        subSeen.add(o.name);
        if (!o.description || o.description.length > 100) {
          errors.push(`Option ${path}.${o.name} description must be 1-100 characters.`);
        }
        if (o.type !== SUB && o.type !== ApplicationCommandOptionType.SubcommandGroup) {
          if (o.required) {
            if (sawOptional) {
              errors.push(`Required option ${path}.${o.name} appears after an optional option.`);
            }
          } else {
            sawOptional = true;
          }
        }
        if (o.options) {
          checkOptionList(o.options, `${path}.${o.name}`);
        }
      }
    };

    checkOptionList(cmd.slashOptions, `/${cmd.name}`);
  }

  return { valid: errors.length === 0, total: REGISTERED_COMMANDS.length, errors };
}
