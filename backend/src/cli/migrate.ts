import { loadConfig } from '../config.js';
import { DatabaseManager } from '../database/connection.js';
import { runMigrations } from '../database/migrate.js';

async function main() {
  const config = loadConfig();
  const dbManager = new DatabaseManager({
    databasePath: config.databasePath,
    tursoDatabaseUrl: config.tursoDatabaseUrl,
    tursoAuthToken: config.tursoAuthToken,
  });
  const applied = await runMigrations(dbManager);
  console.log(
    applied.length > 0
      ? `Applied migrations: ${applied.join(', ')} (${dbManager.url})`
      : `Database is up to date (${dbManager.url})`
  );
  dbManager.close();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
