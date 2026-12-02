// In-memory token storage (never stored in localStorage)
let discordBearerToken: string | null = null;
let ownerBearerToken: string | null = null;

export function setDiscordToken(token: string | null) {
  discordBearerToken = token;
}

export function setOwnerToken(token: string | null) {
  ownerBearerToken = token;
}

export function normalizeApiBaseUrl(raw?: string): string {
  if (!raw) return '';
  let trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

export function getApiBaseUrl(): string {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return normalizeApiBaseUrl(env?.VITE_API_BASE_URL);
}

export function getApiBaseOrigin(): string {
  const base = getApiBaseUrl();
  if (!base) return '';
  try {
    return new URL(base).origin;
  } catch {
    return '';
  }
}

export function buildApiUrl(path: string, baseUrlOverride?: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base =
    baseUrlOverride !== undefined ? normalizeApiBaseUrl(baseUrlOverride) : getApiBaseUrl();
  if (!base) {
    return normalizedPath;
  }

  // Prevent /api/api/... when VITE_API_BASE_URL already ends with /api
  if (base.endsWith('/api') && (normalizedPath === '/api' || normalizedPath.startsWith('/api/'))) {
    return `${base.slice(0, -4)}${normalizedPath}`;
  }

  return `${base}${normalizedPath}`;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { useOwnerToken?: boolean } = {}
): Promise<T> {
  const { useOwnerToken, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);
  headers.set('X-Requested-With', 'SAJILO');

  if (rest.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (discordBearerToken) {
    headers.set('Authorization', `Bearer ${discordBearerToken}`);
  }
  if (useOwnerToken && ownerBearerToken) {
    headers.set('X-Owner-Token', ownerBearerToken);
  }

  const res = await fetch(buildApiUrl(path), {
    ...rest,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { error: text || `Request failed with status ${res.status}` };
  }

  if (!res.ok) {
    throw new Error(parsed?.error || `Request failed (${res.status})`);
  }

  return parsed as T;
}
