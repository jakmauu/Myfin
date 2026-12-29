# MYFIN Backup and Recovery Guide

## Security Warning
SQLite backup files (`.db`) and exported CSV files contain your complete private financial history. Store backups only in encrypted storage (e.g., encrypted drive, password manager vault, or private encrypted cloud folder). Never commit them to Git.

## 1. Creating a Safe Backup
### From the MYFIN App (Recommended)
1. Open **Settings → Database Backup & Restore**.
2. Tap **Download SQLite Backup**.
3. MYFIN uses SQLite's native online backup API (`better-sqlite3` `.backup()`) rather than copying an active WAL database file, ensuring a consistent snapshot even during writes.

### From the Host Server (CLI / Cron)
```bash
docker compose exec myfin node -e "
  const Database = require('better-sqlite3');
  const db = new Database('/app/data/myfin.db', { readonly: true });
  db.backup('/app/data/backups/manual-' + Date.now() + '.db').then(() => { db.close(); console.log('Backup complete'); });
"
```

## 2. Restoring from a Backup
### From the MYFIN App
1. Open **Settings → Database Backup & Restore**.
2. Tap **Restore from Backup** and select your `.db` backup file.
3. Confirm the restoration prompt.
4. MYFIN performs the following safety steps automatically:
   - Verifies the SQLite file signature and runs `PRAGMA integrity_check`.
   - Verifies all required tables and schema migration compatibility.
   - Takes an automatic safety backup of the current database (`data/backups/pre-restore-*.db`) before replacing anything.
   - Atomically replaces the database file (rolling back automatically if any step fails).
   - Invalidates all existing login sessions so you sign in freshly against the restored database.

## 3. CSV Data Export
- **Custom Date Range Export**: Settings → Data Export → choose From/To dates → **Export Transactions CSV**.
- **Monthly Report Export**: Settings → Data Export → select month → **Monthly Report** (includes monthly summary, category breakdown, and full transaction list).
- All CSV exports are protected against spreadsheet formula injection (`=`, `+`, `-`, `@` prefixed safely).
