import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { loadConfig } from '../config.js';
import { DatabaseManager } from '../database/connection.js';
import { runMigrations } from '../database/migrate.js';
import { AuthService } from '../services/authService.js';

async function main() {
  const config = loadConfig();
  const dbManager = new DatabaseManager({
    databasePath: config.databasePath,
    tursoDatabaseUrl: config.tursoDatabaseUrl,
    tursoAuthToken: config.tursoAuthToken,
  });
  await runMigrations(dbManager);

  const authService = new AuthService(dbManager, config);

  const allowReplace = process.argv.includes('--reset-password');
  let username = process.env.MYFIN_SETUP_USERNAME || '';
  let password = process.env.MYFIN_SETUP_PASSWORD || '';

  if (!username || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      console.log('\n=== MYFIN Secure Account Setup ===');
      console.log(`Database: ${dbManager.url}\n`);
      if (!username) {
        username = (await rl.question('Username (3-32 chars): ')).trim();
      }
      if (!password) {
        password = (await rl.question('Password (min 10 chars): ')).trim();
        const confirm = (await rl.question('Confirm password: ')).trim();
        if (password !== confirm) {
          throw new Error('Passwords do not match.');
        }
      }
    } finally {
      rl.close();
    }
  }

  const user = await authService.createInitialUser(username, password, { allowReplace });
  console.log(`\nAccount ready: "${user.username}" (timezone: ${user.timezone}, currency: ${user.currency})`);
  console.log('Default expense & income categories and categorization rules have been initialized.');
  console.log('No sample financial records were created.\n');
  dbManager.close();
}

main().catch((err) => {
  console.error('\nSetup failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
