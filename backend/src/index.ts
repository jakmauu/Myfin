import { loadConfig } from './config.js';
import { createApp } from './app.js';

async function main() {
  const config = loadConfig();
  const { app, dbManager } = await createApp(config);

  const server = app.listen(config.port, config.host, () => {
    console.log(`MYFIN API listening on http://${config.host}:${config.port} (${config.nodeEnv})`);
    console.log(`Database: ${dbManager.url}`);
  });

  function shutdown(signal: string) {
    console.log(`\nReceived ${signal}, closing MYFIN gracefully...`);
    server.close(() => {
      dbManager.close();
      process.exit(0);
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Failed to start MYFIN server:', err);
  process.exit(1);
});
