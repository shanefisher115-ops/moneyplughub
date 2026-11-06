import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, 'database', 'osmium.sqlite');
const db = new Database(dbPath);

console.log('[Worker Daemon] Initialized and listening for background events...');

setInterval(() => {
    try {
        const row = db.prepare('SELECT COUNT(*) as count FROM system_records').get();
        console.log('[Worker Heartbeat] Active records in substrate:', row.count);
    } catch (err) {
        console.error('[Worker Error] Heartbeat failed:', err.message);
    }
}, 10000);

process.on('SIGINT', () => {
    db.close();
    console.log('[Worker Daemon] Shutting down gracefully.');
    process.exit(0);
});
