import type { IncomingMessage, ServerResponse } from 'node:http';
import type express from 'express';
import { loadConfig } from './config.js';
import { createApp } from './app.js';

let appPromise: Promise<express.Express> | null = null;

function getApp(): Promise<express.Express> {
  if (!appPromise) {
    const config = loadConfig();
    appPromise = createApp(config).then((instance) => instance.app);
  }
  return appPromise;
}

/**
 * Default Express serverless handler for Vercel Services (`framework: "express"`).
 */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = await getApp();
    return app(req as express.Request, res as express.Response);
  } catch (err) {
    console.error('[MYFIN VERCEL INIT ERROR]', err instanceof Error ? err.message : err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: {
          code: 'SERVER_MISCONFIGURED',
          message:
            err instanceof Error
              ? err.message
              : 'Server initialization failed. Check Vercel environment variables.',
        },
      })
    );
  }
}

// Start standalone HTTP listener only when running locally or in self-hosted Docker/Node
if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  const config = loadConfig();
  createApp(config)
    .then(({ app, dbManager }) => {
      const server = app.listen(config.port, config.host, () => {
        console.log(`MYFIN API listening on http://${config.host}:${config.port} (${config.nodeEnv})`);
        console.log(`Database: ${dbManager.url}`);
      });

      const shutdown = (signal: string) => {
        console.log(`\nReceived ${signal}, closing MYFIN gracefully...`);
        server.close(() => {
          dbManager.close();
          process.exit(0);
        });
      };

      process.on('SIGINT', () => shutdown('SIGINT'));
      process.on('SIGTERM', () => shutdown('SIGTERM'));
    })
    .catch((err) => {
      console.error('Failed to start MYFIN server:', err);
      process.exit(1);
    });
}
