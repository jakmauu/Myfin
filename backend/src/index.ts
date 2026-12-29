import vercelApp, { createApp } from './app.js';
import { loadConfig } from './config.js';

export default vercelApp;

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
