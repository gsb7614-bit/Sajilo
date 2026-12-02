import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from '../db/database.ts';
import {
  createDiscordSession,
  deleteDiscordSession,
  getDiscordSessionWithUser,
  getGlobalSetting,
  logActivity,
  recordAppError,
  setGlobalSetting,
  updateSessionGuilds,
  upsertDiscordUser,
} from '../db/repositories.ts';
import {
  cleanEnvValue,
  getBackendRequestOrigin,
  getPrimaryAllowedFrontendOrigin,
  isOriginAllowedByCors,
} from './cors.ts';

export { cleanEnvValue };

export interface DiscordUserProfile {
  id: string;
  username: string;
  global_name: string | null;
  avatar: string | null;
  email?: string | null;
}

export interface DiscordGuild {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
  features?: string[];
}

export interface AuthenticatedRequest extends Request {
  discordUser?: {
    discordId: string;
    username: string;
    globalName: string | null;
    avatarUrl: string | null;
    guilds: DiscordGuild[];
    sessionToken: string;
    accessToken: string;
  };
  ownerUser?: {
    username: string;
    sessionToken: string;
  };
}

export interface DiscordOAuthRedirectConfig {
  redirectUrl: string;
  customRedirectUrl: string;
  defaultRedirectUrl: string;
  isCustom: boolean;
  oauthConfigured: boolean;
}

export interface DiscordOAuthDiagnostics {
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
}

const ownerLoginAttempts = new Map<string, { count: number; resetAt: number }>();

const MANAGE_GUILD_BIT = 0x20n;
const ADMINISTRATOR_BIT = 0x8n;

export function getDiscordOAuthCredentials(): {
  clientId: string;
  clientSecret: string;
  hasConflict: boolean;
} {
  const primaryId = cleanEnvValue(process.env.DISCORD_CLIENT_ID);
  const fallbackId =
    cleanEnvValue(process.env.DISCORD_OAUTH_CLIENT_ID) ||
    cleanEnvValue(process.env.DISCORD_APPLICATION_ID) ||
    cleanEnvValue(process.env.DISCORD_APP_ID);

  const primarySecret = cleanEnvValue(process.env.DISCORD_CLIENT_SECRET);
  const fallbackSecret = cleanEnvValue(process.env.DISCORD_OAUTH_CLIENT_SECRET);

  const clientId = primaryId || fallbackId;
  const clientSecret = primarySecret || fallbackSecret;
  const hasConflict = Boolean(
    (primaryId && fallbackId && primaryId !== fallbackId) ||
    (primarySecret && fallbackSecret && primarySecret !== fallbackSecret)
  );

  return { clientId, clientSecret, hasConflict };
}

export function hasGuildManagePermission(guild: DiscordGuild): boolean {
  if (guild.owner) return true;
  try {
    const perms = BigInt(guild.permissions || '0');
    return (perms & ADMINISTRATOR_BIT) === ADMINISTRATOR_BIT || (perms & MANAGE_GUILD_BIT) === MANAGE_GUILD_BIT;
  } catch {
    return false;
  }
}

export function getDiscordAvatarUrl(userId: string, avatarHash: string | null): string | null {
  if (!avatarHash) return null;
  const ext = avatarHash.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${userId}/${avatarHash}.${ext}?size=128`;
}

export function getDiscordGuildIconUrl(guildId: string, iconHash: string | null): string | null {
  if (!iconHash) return null;
  const ext = iconHash.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/icons/${guildId}/${iconHash}.${ext}?size=128`;
}

export function isDiscordOAuthConfigured(): boolean {
  const { clientId, clientSecret } = getDiscordOAuthCredentials();
  return Boolean(clientId && clientSecret);
}

export function resolveAllowedRedirectOrigin(backendOrigin?: string): string {
  const envUrl = cleanEnvValue(process.env.APP_URL);
  if (envUrl && envUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        const cleanPath = parsed.pathname.replace(/\/+$/, '');
        return `${parsed.origin}${cleanPath}`;
      }
    } catch {
      // fall through to backend request host if APP_URL is malformed
    }
  }
  if (backendOrigin) {
    try {
      const parsed = new URL(backendOrigin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // fall through
    }
  }
  return 'http://localhost:3000';
}

export function resolveAllowedFrontendOrigin(requestedFrontendOrigin?: string, req?: Request): string {
  if (requestedFrontendOrigin && requestedFrontendOrigin.trim()) {
    let parsed: URL;
    try {
      parsed = new URL(requestedFrontendOrigin.trim());
    } catch {
      throw new Error('Invalid frontendOrigin URL for OAuth popup messaging.');
    }
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !isOriginAllowedByCors(parsed.origin, req)) {
      throw new Error('Untrusted frontend origin for OAuth popup messaging.');
    }
    return parsed.origin;
  }

  const headerOrigin = typeof req?.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (headerOrigin && isOriginAllowedByCors(headerOrigin, req)) {
    return new URL(headerOrigin).origin;
  }

  return (
    getPrimaryAllowedFrontendOrigin() ||
    resolveAllowedRedirectOrigin(req ? (getBackendRequestOrigin(req) ?? undefined) : undefined)
  );
}

export function validateDiscordRedirectUrl(rawUrl: string): string {
  if (typeof rawUrl !== 'string') {
    throw new Error('Redirect URL must be a valid URL string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Redirect URL cannot be empty. Use "Restore Default URL" to clear a custom override.');
  }
  if (trimmed.length > 512) {
    throw new Error('Redirect URL must be 512 characters or fewer.');
  }
  if (/\s/.test(trimmed)) {
    throw new Error('Redirect URL must not contain spaces or whitespace.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format. Enter a full HTTP or HTTPS URL (for example, https://your-domain.com/auth/discord/callback).');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Redirect URL must start with https:// or http://.');
  }
  if (!parsed.hostname) {
    throw new Error('Redirect URL must include a valid domain or host.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Redirect URL must not contain embedded credentials.');
  }
  if (parsed.hash) {
    throw new Error('Discord OAuth2 redirect URLs must not contain URL hash (#) fragments.');
  }
  if (parsed.pathname === '/api' || parsed.pathname.startsWith('/api/')) {
    throw new Error('Redirect URL path cannot point to an internal /api route.');
  }

  return parsed.toString();
}

export function getDefaultDiscordRedirectUri(requestedOrigin?: string): string {
  const origin = resolveAllowedRedirectOrigin(requestedOrigin);
  return `${origin}/auth/discord/callback`;
}

export function getDiscordOAuthRedirectConfig(requestedOrigin?: string): DiscordOAuthRedirectConfig {
  const defaultRedirectUrl = getDefaultDiscordRedirectUri(requestedOrigin);
  const rawSaved = getGlobalSetting('discord_oauth_redirect_url');
  if (rawSaved && rawSaved.trim()) {
    try {
      const validated = validateDiscordRedirectUrl(rawSaved);
      return {
        redirectUrl: validated,
        customRedirectUrl: validated,
        defaultRedirectUrl,
        isCustom: true,
        oauthConfigured: isDiscordOAuthConfigured(),
      };
    } catch {
      // Fall back safely to default if a corrupted value exists in DB
    }
  }
  return {
    redirectUrl: defaultRedirectUrl,
    customRedirectUrl: '',
    defaultRedirectUrl,
    isCustom: false,
    oauthConfigured: isDiscordOAuthConfigured(),
  };
}

export function getDiscordOAuthDiagnostics(
  requestedOrigin?: string,
  botClientId?: string | null
): DiscordOAuthDiagnostics {
  const { clientId, clientSecret, hasConflict } = getDiscordOAuthCredentials();
  const redirectConfig = getDiscordOAuthRedirectConfig(requestedOrigin);
  const clientIdFormatValid = Boolean(clientId && /^\d{15,22}$/.test(clientId));
  const clientIdMatchesBot =
    botClientId && clientId ? clientId === botClientId : null;

  const issues: string[] = [];
  if (!clientId) {
    issues.push('DISCORD_CLIENT_ID is missing in server environment secrets.');
  } else if (!clientIdFormatValid) {
    issues.push('DISCORD_CLIENT_ID does not look like a valid 15-22 digit Discord Application ID.');
  }
  if (!clientSecret) {
    issues.push('DISCORD_CLIENT_SECRET is missing in server environment secrets.');
  }
  if (hasConflict) {
    issues.push('Conflicting DISCORD_CLIENT_* and fallback OAuth environment variables detected; primary DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET is being used.');
  }
  if (clientIdMatchesBot === false) {
    issues.push(`DISCORD_CLIENT_ID (${clientId}) does not match the connected Discord bot user ID (${botClientId}). Ensure both belong to the same Discord Developer Portal application.`);
  }

  return {
    clientIdConfigured: Boolean(clientId),
    clientIdFormatValid,
    clientIdPreview: clientId ? `${clientId.slice(0, 4)}…${clientId.slice(-4)}` : null,
    clientSecretConfigured: Boolean(clientSecret),
    oauthConfigured: Boolean(clientId && clientSecret),
    clientIdMatchesBot,
    activeRedirectUri: redirectConfig.redirectUrl,
    defaultRedirectUri: redirectConfig.defaultRedirectUrl,
    isCustomRedirectUri: redirectConfig.isCustom,
    issues,
  };
}

export function saveCustomDiscordRedirectUrl(rawUrl: string, requestedOrigin?: string): DiscordOAuthRedirectConfig {
  const validated = validateDiscordRedirectUrl(rawUrl);
  setGlobalSetting('discord_oauth_redirect_url', validated);
  return getDiscordOAuthRedirectConfig(requestedOrigin);
}

export function resetCustomDiscordRedirectUrl(requestedOrigin?: string): DiscordOAuthRedirectConfig {
  setGlobalSetting('discord_oauth_redirect_url', '');
  return getDiscordOAuthRedirectConfig(requestedOrigin);
}

export function createDiscordOAuthUrl(
  backendOrigin?: string,
  frontendOrigin?: string,
  req?: Request
): { url: string; redirectUri: string; frontendOrigin: string } {
  const { clientId, clientSecret } = getDiscordOAuthCredentials();
  if (!clientId || !clientSecret) {
    throw new Error(
      'Discord OAuth2 is not configured. Set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in server environment secrets.'
    );
  }
  if (!/^\d{15,22}$/.test(clientId)) {
    throw new Error(
      'DISCORD_CLIENT_ID is invalid. It must be your numeric Discord Application ID (15-22 digits) from Discord Developer Portal → General Information.'
    );
  }

  const { redirectUrl: redirectUri } = getDiscordOAuthRedirectConfig(backendOrigin);
  const resolvedFrontendOrigin = resolveAllowedFrontendOrigin(frontendOrigin, req);
  const state = crypto.randomBytes(24).toString('hex');
  const now = Date.now();
  const expiresAt = now + 10 * 60 * 1000;

  // Persist state, exact callback URI, and validated frontend targetOrigin in SQLite
  db.prepare(`DELETE FROM oauth_states WHERE expires_at < ?`).run(now);
  db.prepare(`
    INSERT INTO oauth_states (state, redirect_uri, frontend_origin, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(state, redirectUri, resolvedFrontendOrigin, expiresAt, new Date(now).toISOString());

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify guilds',
    state,
    prompt: 'consent',
  });

  return {
    url: `https://discord.com/oauth2/authorize?${params.toString()}`,
    redirectUri,
    frontendOrigin: resolvedFrontendOrigin,
  };
}

export function formatDiscordTokenError(status: number, bodyText: string, usedRedirectUri: string): string {
  let code = '';
  let description = '';
  try {
    const parsed = JSON.parse(bodyText) as { error?: string; error_description?: string };
    code = (parsed.error || '').trim();
    description = (parsed.error_description || '').trim();
  } catch {
    // non-JSON response
  }

  const lowerDesc = description.toLowerCase();
  if (code === 'invalid_redirect_uri' || lowerDesc.includes('redirect_uri')) {
    return `Discord OAuth error (invalid_redirect_uri): The callback URL "${usedRedirectUri}" does not match an Authorized Redirect URI in Discord Developer Portal → OAuth2 → Redirects.`;
  }
  if (code === 'invalid_client') {
    return 'Discord OAuth error (invalid_client): Discord rejected DISCORD_CLIENT_ID or DISCORD_CLIENT_SECRET. Verify both secrets match your Discord Developer Portal → OAuth2 credentials and regenerate the Client Secret if needed.';
  }
  if (code === 'invalid_grant') {
    return `Discord OAuth error (invalid_grant): The authorization code expired, was already used, or the redirect_uri mismatch occurred for "${usedRedirectUri}". Please try Login with Discord again.`;
  }
  if (code === 'unauthorized_client') {
    return 'Discord OAuth error (unauthorized_client): This Discord application is not authorized for authorization_code grant.';
  }
  if (code) {
    return `Discord OAuth error (${code}${description ? `: ${description}` : ''}) while exchanging authorization code for "${usedRedirectUri}".`;
  }
  return `Discord token exchange failed (${status}) for callback "${usedRedirectUri}".`;
}

export async function completeDiscordOAuthCallback(code: string, state: string): Promise<{
  sessionToken: string;
  user: DiscordUserProfile;
  guilds: DiscordGuild[];
  redirectUri: string;
  frontendOrigin: string;
}> {
  const { clientId, clientSecret } = getDiscordOAuthCredentials();
  if (!clientId || !clientSecret) {
    throw new Error('Discord OAuth2 credentials (DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET) are missing on the server.');
  }

  const now = Date.now();
  const stateEntry = db
    .prepare(`SELECT state, redirect_uri, frontend_origin, expires_at FROM oauth_states WHERE state = ?`)
    .get(state) as { state: string; redirect_uri: string; frontend_origin?: string; expires_at: number } | undefined;

  db.prepare(`DELETE FROM oauth_states WHERE state = ? OR expires_at < ?`).run(state, now);

  if (!stateEntry) {
    throw new Error(
      'OAuth state validation failed (invalid_state): Unknown or already-used state parameter. Please restart Login with Discord.'
    );
  }
  if (stateEntry.expires_at < now) {
    throw new Error(
      'OAuth state validation failed (expired_state): Authorization took longer than 10 minutes. Please restart Login with Discord.'
    );
  }

  const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: stateEntry.redirect_uri,
    }),
  });

  if (!tokenRes.ok) {
    const bodyText = await tokenRes.text();
    throw new Error(formatDiscordTokenError(tokenRes.status, bodyText, stateEntry.redirect_uri));
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    token_type: string;
    expires_in: number;
  };

  const [userRes, guildsRes] = await Promise.all([
    fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    }),
    fetch('https://discord.com/api/v10/users/@me/guilds', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    }),
  ]);

  if (!userRes.ok) {
    throw new Error(`Failed to fetch Discord user profile (${userRes.status}).`);
  }
  if (!guildsRes.ok) {
    throw new Error(`Failed to fetch Discord user servers (${guildsRes.status}).`);
  }

  const user = (await userRes.json()) as DiscordUserProfile;
  const guilds = (await guildsRes.json()) as DiscordGuild[];

  const dbUser = upsertDiscordUser({
    discordId: user.id,
    username: user.username,
    globalName: user.global_name ?? null,
    avatar: user.avatar ?? null,
    email: user.email ?? null,
  });

  if (dbUser.is_banned) {
    throw new Error('This Discord account has been suspended by the dashboard owner.');
  }

  const sessionToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  createDiscordSession({
    token: sessionToken,
    discordId: user.id,
    accessToken: tokenData.access_token,
    guildsJson: JSON.stringify(guilds),
    expiresAt,
  });

  logActivity({
    actorId: user.id,
    actorName: user.global_name || user.username,
    category: 'auth',
    action: 'discord_oauth_login',
    details: `Authenticated via Discord OAuth2 (${guilds.length} servers retrieved)`,
  });

  return {
    sessionToken,
    user,
    guilds,
    redirectUri: stateEntry.redirect_uri,
    frontendOrigin: stateEntry.frontend_origin || '',
  };
}

export async function refreshSessionGuilds(sessionToken: string, accessToken: string): Promise<DiscordGuild[]> {
  const res = await fetch('https://discord.com/api/v10/users/@me/guilds', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Discord API returned ${res.status} while refreshing servers.`);
  }
  const guilds = (await res.json()) as DiscordGuild[];
  updateSessionGuilds(sessionToken, JSON.stringify(guilds));
  return guilds;
}

function extractToken(req: Request, cookieName: string, headerName = 'authorization'): string | null {
  const headerVal = req.headers[headerName.toLowerCase()];
  if (typeof headerVal === 'string') {
    if (headerName.toLowerCase() === 'authorization' && headerVal.startsWith('Bearer ')) {
      return headerVal.slice(7).trim();
    }
    if (headerName.toLowerCase() !== 'authorization' && headerVal.trim()) {
      return headerVal.trim();
    }
  }
  const cookieToken = req.cookies?.[cookieName];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }
  return null;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.startsWith('https://')) return true;
  return false;
}

export function setAuthCookie(res: Response, name: string, value: string, maxAgeMs: number, req?: Request): void {
  const https = req ? isHttpsRequest(req) : true;
  res.cookie(name, value, {
    httpOnly: true,
    secure: https,
    sameSite: https ? 'none' : 'lax',
    ...(https ? { partitioned: true } : {}),
    maxAge: maxAgeMs,
    path: '/',
  });
}

export function clearAuthCookie(res: Response, name: string, req?: Request): void {
  const https = req ? isHttpsRequest(req) : true;
  res.clearCookie(name, {
    httpOnly: true,
    secure: https,
    sameSite: https ? 'none' : 'lax',
    ...(https ? { partitioned: true } : {}),
    path: '/',
  });
}

export function verifyCsrfHeaderOnCookieMutation(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  if (req.headers['x-owner-token']) return true;
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'SAJILO') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function optionalDiscordAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req, 'sajilo_session', 'authorization');
  if (token) {
    const session = getDiscordSessionWithUser(token);
    if (session && !session.is_banned) {
      let guilds: DiscordGuild[] = [];
      try {
        guilds = JSON.parse(session.guilds_json || '[]');
      } catch {
        guilds = [];
      }
      req.discordUser = {
        discordId: session.discord_id,
        username: session.username,
        globalName: session.global_name,
        avatarUrl: getDiscordAvatarUrl(session.discord_id, session.avatar),
        guilds,
        sessionToken: session.token,
        accessToken: session.access_token,
      };
    }
  }
  next();
}

export function requireDiscordAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  optionalDiscordAuth(req, res, () => {
    if (!req.discordUser) {
      res.status(401).json({ error: 'Authentication required. Please sign in with Discord.' });
      return;
    }
    if (!verifyCsrfHeaderOnCookieMutation(req)) {
      res.status(403).json({ error: 'CSRF validation failed.' });
      return;
    }
    next();
  });
}

export function requireGuildManager(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  requireDiscordAuth(req, res, () => {
    const guildId = req.params.guildId || req.body?.guildId;
    if (!guildId || !/^\d{15,22}$/.test(String(guildId))) {
      res.status(400).json({ error: 'Valid Discord guild ID is required.' });
      return;
    }
    const matchingGuild = req.discordUser!.guilds.find((g) => g.id === String(guildId));
    if (!matchingGuild || !hasGuildManagePermission(matchingGuild)) {
      res.status(403).json({ error: 'You do not have Manage Server or Administrator permission for this Discord server.' });
      return;
    }
    next();
  });
}

export function logoutDiscordSession(req: Request, res: Response): void {
  const token = extractToken(req, 'sajilo_session', 'authorization');
  if (token) {
    deleteDiscordSession(token);
  }
  clearAuthCookie(res, 'sajilo_session', req);
}

// =========================================================================
// SECURE OWNER AUTHENTICATION (scrypt / sha256 + timingSafeEqual + env override)
// =========================================================================

const OWNER_COMPARE_HMAC_KEY = crypto.randomBytes(32);

function constantTimeStringEqual(a: string, b: string): boolean {
  const digestA = crypto.createHmac('sha256', OWNER_COMPARE_HMAC_KEY).update(a).digest();
  const digestB = crypto.createHmac('sha256', OWNER_COMPARE_HMAC_KEY).update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function isSupportedPasswordHash(storedHash: string): boolean {
  if (/^scrypt([$:])[^\s$:]+\1[a-f0-9]+$/i.test(storedHash)) {
    const sep = storedHash.startsWith('scrypt:') ? ':' : '$';
    const [, salt, hex] = storedHash.split(sep);
    return Boolean(salt && hex && hex.length % 2 === 0 && hex.length >= 32);
  }
  if (/^(sha256[$:])?[a-f0-9]{64}$/i.test(storedHash)) {
    return true;
  }
  if (/^(sha512[$:])?[a-f0-9]{128}$/i.test(storedHash)) {
    return true;
  }
  if (/^pbkdf2([$:](sha256|sha512)\1\d+\1[^\s$:]+\1[a-f0-9]+)$/i.test(storedHash)) {
    return true;
  }
  return false;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  if (storedHash.startsWith('scrypt$') || storedHash.startsWith('scrypt:')) {
    const sep = storedHash.startsWith('scrypt:') ? ':' : '$';
    const parts = storedHash.split(sep);
    if (parts.length !== 3) return false;
    const [, salt, hashHex] = parts;
    if (!salt || !hashHex || !/^[a-f0-9]+$/i.test(hashHex) || hashHex.length % 2 !== 0) return false;
    try {
      const expected = Buffer.from(hashHex, 'hex');
      const actual = crypto.scryptSync(password, salt, expected.length);
      if (expected.length !== actual.length) return false;
      return crypto.timingSafeEqual(expected, actual);
    } catch (err) {
      recordAppError('owner_auth_verify', err);
      return false;
    }
  }

  if (/^(sha256[$:])?[a-f0-9]{64}$/i.test(storedHash)) {
    const hexPart =
      storedHash.startsWith('sha256$') || storedHash.startsWith('sha256:')
        ? storedHash.slice(7)
        : storedHash;
    const expected = Buffer.from(hexPart, 'hex');
    const actual = crypto.createHash('sha256').update(password).digest();
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  }

  if (/^(sha512[$:])?[a-f0-9]{128}$/i.test(storedHash)) {
    const hexPart =
      storedHash.startsWith('sha512$') || storedHash.startsWith('sha512:')
        ? storedHash.slice(7)
        : storedHash;
    const expected = Buffer.from(hexPart, 'hex');
    const actual = crypto.createHash('sha512').update(password).digest();
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  }

  if (storedHash.startsWith('pbkdf2$') || storedHash.startsWith('pbkdf2:')) {
    const sep = storedHash.startsWith('pbkdf2:') ? ':' : '$';
    const parts = storedHash.split(sep);
    if (parts.length !== 5) return false;
    const [, digest, iterStr, salt, hashHex] = parts;
    const iterations = Number(iterStr);
    if (
      (digest !== 'sha256' && digest !== 'sha512') ||
      !Number.isInteger(iterations) ||
      iterations < 1000 ||
      iterations > 5000000 ||
      !salt ||
      !/^[a-f0-9]+$/i.test(hashHex) ||
      hashHex.length % 2 !== 0
    ) {
      return false;
    }
    try {
      const expected = Buffer.from(hashHex, 'hex');
      const actual = crypto.pbkdf2Sync(password, salt, iterations, expected.length, digest);
      if (expected.length !== actual.length) return false;
      return crypto.timingSafeEqual(expected, actual);
    } catch (err) {
      recordAppError('owner_auth_verify', err);
      return false;
    }
  }

  return false;
}

let cachedEnvPlainPassword: string | null = null;
let cachedEnvPlainHash: string | null = null;

function getConfiguredEnvOwnerCredential(): {
  username: string;
  passwordHash: string;
  hashFormatValid: boolean;
  authIssue: string | null;
} | null {
  const username = cleanEnvValue(process.env.OWNER_USERNAME) || 'owner';
  const envHash = cleanEnvValue(process.env.OWNER_PASSWORD_HASH);
  const envPlain = cleanEnvValue(process.env.OWNER_PASSWORD) || cleanEnvValue(process.env.BOT_OWNER_PASSCODE);

  if (envHash) {
    if (isSupportedPasswordHash(envHash)) {
      return { username, passwordHash: envHash, hashFormatValid: true, authIssue: null };
    }
    // If OWNER_PASSWORD_HASH is malformed and OWNER_PASSWORD is also provided, fall back to OWNER_PASSWORD
    if (envPlain) {
      if (cachedEnvPlainPassword !== envPlain || !cachedEnvPlainHash) {
        cachedEnvPlainPassword = envPlain;
        cachedEnvPlainHash = hashPasswordScrypt(envPlain);
      }
      return {
        username,
        passwordHash: cachedEnvPlainHash,
        hashFormatValid: true,
        authIssue: null,
      };
    }
    return {
      username,
      passwordHash: envHash,
      hashFormatValid: false,
      authIssue:
        'OWNER_PASSWORD_HASH in server secrets is not in a supported hash format (expected scrypt$<salt>$<hex>, sha256/sha512 hex, or pbkdf2). Set OWNER_PASSWORD in server secrets or replace OWNER_PASSWORD_HASH with a valid hash.',
    };
  }

  if (envPlain) {
    if (cachedEnvPlainPassword !== envPlain || !cachedEnvPlainHash) {
      cachedEnvPlainPassword = envPlain;
      cachedEnvPlainHash = hashPasswordScrypt(envPlain);
    }
    return { username, passwordHash: cachedEnvPlainHash, hashFormatValid: true, authIssue: null };
  }
  return null;
}

export function getOwnerAuthStatus(): {
  configured: boolean;
  source: 'env' | 'claimed' | 'unconfigured';
  canClaim: boolean;
  expectedUsername: string | null;
  hashFormatValid: boolean;
  authIssue: string | null;
} {
  const envCred = getConfiguredEnvOwnerCredential();
  if (envCred) {
    return {
      configured: true,
      source: 'env',
      canClaim: false,
      expectedUsername: envCred.username,
      hashFormatValid: envCred.hashFormatValid,
      authIssue: envCred.authIssue,
    };
  }
  const dbCred = db.prepare(`SELECT username FROM owner_credentials WHERE id = 1`).get() as { username: string } | undefined;
  if (dbCred) {
    return {
      configured: true,
      source: 'claimed',
      canClaim: false,
      expectedUsername: dbCred.username,
      hashFormatValid: true,
      authIssue: null,
    };
  }
  return {
    configured: false,
    source: 'unconfigured',
    canClaim: true,
    expectedUsername: null,
    hashFormatValid: true,
    authIssue: null,
  };
}

export function claimFirstRunOwner(username: string, password: string): { username: string; sessionToken: string } {
  const status = getOwnerAuthStatus();
  if (!status.canClaim) {
    throw new Error('Owner credentials are already configured and locked.');
  }
  const cleanUser = username.trim();
  if (!cleanUser || cleanUser.length < 3 || cleanUser.length > 40) {
    throw new Error('Owner username must be between 3 and 40 characters.');
  }
  if (!password || password.length < 10) {
    throw new Error('Owner password must be at least 10 characters.');
  }
  const hash = hashPasswordScrypt(password);
  const now = new Date().toISOString();
  const res = db.prepare(`
    INSERT OR IGNORE INTO owner_credentials (id, username, password_hash, claimed_at)
    VALUES (1, ?, ?, ?)
  `).run(cleanUser, hash, now);
  if (res.changes === 0) {
    throw new Error('Owner credentials were already claimed.');
  }
  const sessionToken = createOwnerSession(cleanUser);
  logActivity({
    actorId: 'owner',
    actorName: cleanUser,
    category: 'owner',
    action: 'owner_claimed',
    details: 'Initial owner credentials hashed with scrypt and locked',
  });
  return { username: cleanUser, sessionToken };
}

function createOwnerSession(username: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT INTO owner_sessions (token, username, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(token, username, expiresAt, now);
  return token;
}

export function loginOwner(username: string, password: string, clientIp: string): { username: string; sessionToken: string } {
  const nowMs = Date.now();
  const attempt = ownerLoginAttempts.get(clientIp);
  if (attempt && attempt.resetAt > nowMs && attempt.count >= 8) {
    throw new Error('Too many failed owner login attempts. Please wait 15 minutes.');
  }

  const envCred = getConfiguredEnvOwnerCredential();
  if (envCred && !envCred.hashFormatValid) {
    throw new Error(envCred.authIssue || 'Server OWNER_PASSWORD_HASH format is invalid.');
  }

  let storedCred: { username: string; passwordHash: string } | null = envCred;
  if (!storedCred) {
    const dbCred = db.prepare(`SELECT username, password_hash FROM owner_credentials WHERE id = 1`).get() as
      | { username: string; password_hash: string }
      | undefined;
    if (dbCred) {
      storedCred = { username: dbCred.username, passwordHash: dbCred.password_hash };
    }
  }

  if (!storedCred) {
    throw new Error('Owner credentials are not configured yet.');
  }

  const usernameMatches = constantTimeStringEqual(username.trim().toLowerCase(), storedCred.username.toLowerCase());
  const passwordMatches = verifyPasswordHash(password, storedCred.passwordHash);

  if (!usernameMatches || !passwordMatches) {
    const currentCount = attempt && attempt.resetAt > nowMs ? attempt.count : 0;
    ownerLoginAttempts.set(clientIp, {
      count: currentCount + 1,
      resetAt: nowMs + 15 * 60 * 1000,
    });
    if (!usernameMatches) {
      throw new Error(`Invalid owner username. Expected username configured on server is "${storedCred.username}".`);
    }
    throw new Error('Invalid owner password. Verify the password matches your configured server secret or claimed owner credential.');
  }

  ownerLoginAttempts.delete(clientIp);
  const sessionToken = createOwnerSession(storedCred.username);
  logActivity({
    actorId: 'owner',
    actorName: storedCred.username,
    category: 'owner',
    action: 'owner_login',
    details: 'Authenticated to Private Owner Panel',
  });
  return { username: storedCred.username, sessionToken };
}

export function getOwnerSession(req: Request): { username: string; sessionToken: string } | null {
  const token = extractToken(req, 'sajilo_owner_session', 'x-owner-token');
  if (!token) return null;
  const now = new Date().toISOString();
  const row = db.prepare(`
    SELECT token, username FROM owner_sessions WHERE token = ? AND expires_at > ?
  `).get(token, now) as { token: string; username: string } | undefined;
  return row ? { username: row.username, sessionToken: row.token } : null;
}

export function requireOwnerAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const session = getOwnerSession(req);
  if (!session) {
    res.status(401).json({ error: 'Owner authentication required.' });
    return;
  }
  if (!verifyCsrfHeaderOnCookieMutation(req)) {
    res.status(403).json({ error: 'CSRF validation failed.' });
    return;
  }
  req.ownerUser = session;
  next();
}

export function logoutOwnerSession(req: Request, res: Response): void {
  const token = extractToken(req, 'sajilo_owner_session', 'x-owner-token');
  if (token) {
    db.prepare(`DELETE FROM owner_sessions WHERE token = ?`).run(token);
  }
  clearAuthCookie(res, 'sajilo_owner_session', req);
}
