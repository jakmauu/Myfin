import express from 'express';

let appPromise: Promise<express.Express> | null = null;

function getApp(): Promise<express.Express> {
  if (!appPromise) {
    appPromise = (async () => {
      const [{ loadConfig }, { createApp }] = await Promise.all([
        import('./config.js'),
        import('./app.js'),
      ]);
      const config = loadConfig();
      const instance = await createApp(config);
      return instance.app;
    })().catch((err) => {
      // Reset cached promise so subsequent requests can retry after transient failure
      appPromise = null;
      throw err;
    });
  }
  return appPromise;
}

/**
 * Genuine Express app exported as default for Vercel Express Service (`entrypoint: "src/index.ts"`).
 * Lazily loads config, Turso/libSQL pure-JS web client, and schema migrations once per cold start.
 */
const rootApp = express();

rootApp.use(async (req, res, next) => {
  try {
    const app = await getApp();
    app(req, res, next);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[MYFIN VERCEL INIT ERROR]', msg);
    res.status(500).json({
      error: {
        code: 'SERVER_INIT_ERROR',
        message: msg,
      },
    });
  }
});

export default rootApp;

// Start standalone HTTP listener only when running locally or in self-hosted Docker/Node
if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  Promise.all([import('./config.js'), import('./app.js')])
    .then(async ([{ loadConfig }, { createApp }]) => {
      const config = loadConfig();
      const { app, dbManager } = await createApp(config);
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
