import type { NextFunction, Request, Response } from 'express';

export function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseHttpOrigin(raw: string): string | null {
  const cleaned = cleanEnvValue(raw);
  if (!cleaned || cleaned === 'MY_APP_URL') return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getCorsConfiguredOrigins(): string[] {
  const rawList = cleanEnvValue(process.env.CORS_ALLOWED_ORIGINS);
  if (!rawList) return [];
  const origins: string[] = [];
  for (const part of rawList.split(',')) {
    const origin = parseHttpOrigin(part);
    if (origin && !origins.includes(origin)) {
      origins.push(origin);
    }
  }
  return origins;
}

export function getPrimaryAllowedFrontendOrigin(): string | null {
  const configured = getCorsConfiguredOrigins();
  return configured[0] || null;
}

export function getAllowedCorsOrigins(): Set<string> {
  const allowed = new Set<string>(getCorsConfiguredOrigins());
  const appUrlOrigin = parseHttpOrigin(process.env.APP_URL || '');
  if (appUrlOrigin) {
    allowed.add(appUrlOrigin);
  }
  return allowed;
}

export function getBackendRequestOrigin(req: Request): string | null {
  const rawProto = req.headers['x-forwarded-proto'];
  const protoCandidate =
    typeof rawProto === 'string' && rawProto.trim()
      ? rawProto.split(',')[0].trim().toLowerCase()
      : req.protocol.toLowerCase();
  const proto = protoCandidate === 'https' || protoCandidate === 'http' ? protoCandidate : 'http';

  const rawHost = req.headers['x-forwarded-host'] || req.headers.host;
  const hostCandidate =
    typeof rawHost === 'string' && rawHost.trim() ? rawHost.split(',')[0].trim() : '';
  if (!hostCandidate) return null;

  return parseHttpOrigin(`${proto}://${hostCandidate}`);
}

export function isOriginAllowedByCors(originHeader: string, req?: Request): boolean {
  const trimmed = cleanEnvValue(originHeader);
  if (!trimmed) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.origin !== trimmed) {
    return false;
  }

  const allowed = getAllowedCorsOrigins();
  if (allowed.has(parsed.origin)) {
    return true;
  }

  if (req) {
    const sameServerOrigin = getBackendRequestOrigin(req);
    if (sameServerOrigin && sameServerOrigin === parsed.origin) {
      return true;
    }
  }

  return false;
}

export function createApiCorsMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('Vary', 'Origin');

    const rawOrigin = req.headers.origin;
    const originHeader = typeof rawOrigin === 'string' ? rawOrigin.trim() : '';

    if (!originHeader) {
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
      return;
    }

    if (!isOriginAllowedByCors(originHeader, req)) {
      res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', originHeader);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Owner-Token, X-Requested-With'
    );
    res.setHeader('Access-Control-Max-Age', '86400');

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}
