import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { cleanEnvValue, createApiCorsMiddleware } from './server/services/cors.ts';

let recordAppErrorFn: ((source: string, err: unknown) => void) | null = null;

async function startServer() {
  const isFrontendOnly = cleanEnvValue(process.env.SAJILO_FRONTEND_ONLY).toLowerCase() === 'true';

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  if (isFrontendOnly) {
    app.use('/api', (_req, res) => {
      res.status(503).json({
        error: 'SAJILO is running in frontend-only mode (SAJILO_FRONTEND_ONLY=true). Configure VITE_API_BASE_URL to connect to the backend server.',
      });
    });
  } else {
    const [
      { initDatabase },
      { recordAppError },
      { connectBot },
      { apiRouter, handleDiscordOAuthCallback },
      { ownerRouter },
      { getDiscordOAuthRedirectConfig },
    ] = await Promise.all([
      import('./server/db/database.ts'),
      import('./server/db/repositories.ts'),
      import('./server/bot/discordManager.ts'),
      import('./server/routes/api.ts'),
      import('./server/routes/owner.ts'),
      import('./server/services/auth.ts'),
    ]);

    recordAppErrorFn = recordAppError;
    initDatabase();

    // Strict origin-allowlist CORS middleware for API and Owner routes (supports credentials & preflight)
    app.use('/api', createApiCorsMiddleware());

    // Mount API and OAuth callback routes
    app.use('/api/owner', ownerRouter);
    app.use('/api', apiRouter);
    app.get(['/auth/discord/callback', '/auth/discord/callback/'], handleDiscordOAuthCallback);
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      const oauthConfig = getDiscordOAuthRedirectConfig();
      if (!oauthConfig.isCustom) return next();
      try {
        const configuredPath = new URL(oauthConfig.redirectUrl).pathname.replace(/\/+$/, '') || '/';
        const reqPath = req.path.replace(/\/+$/, '') || '/';
        if (
          configuredPath !== '/' &&
          configuredPath !== '/auth/discord/callback' &&
          !configuredPath.startsWith('/api') &&
          reqPath === configuredPath
        ) {
          void handleDiscordOAuthCallback(req, res);
          return;
        }
      } catch {
        // ignore invalid URL fallback
      }
      next();
    });

    // Express JSON error handler
    app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      recordAppError('express_middleware', err);
      res.status(500).json({ error: 'Internal server error.' });
    });

    const isProd = process.env.NODE_ENV === 'production';
    if (!isProd) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      if (fs.existsSync(distDir)) {
        app.use(express.static(distDir));
        app.get('*', (_req, res) => {
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    }

    const port = Number(process.env.PORT || 3000);
    app.listen(port, '0.0.0.0', () => {
      console.log(`SAJILO server listening on http://0.0.0.0:${port}`);
      // Attempt Discord bot connection cleanly without blocking HTTP startup
      void connectBot();
    });
    return;
  }

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`SAJILO frontend-only server listening on http://0.0.0.0:${port}`);
  });
}

process.on('unhandledRejection', (reason) => {
  if (recordAppErrorFn) {
    recordAppErrorFn('unhandled_rejection', reason);
  }
  console.error('Unhandled rejection:', reason);
});

process.on('uncaughtException', (err) => {
  if (recordAppErrorFn) {
    recordAppErrorFn('uncaught_exception', err);
  }
  console.error('Uncaught exception:', err);
});

void startServer();
