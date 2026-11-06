const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dbPath = path.join(__dirname, 'database', 'osmium.sqlite');
const backupDir = path.join(__dirname, 'database', 'backups');

if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
}

const now = new Date();
const timestamp = now.toISOString().replace(/[:.]/g, '-').replace('T', '_');
const backupFile = path.join(backupDir, 'osmium_' + timestamp + '.sqlite');

try {
    const db = new Database(dbPath);
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.close();
    
    fs.copyFileSync(dbPath, backupFile);
    console.log('\x1b[32m[+] Database backed up successfully to:\x1b[0m', backupFile);

    const sevenDaysAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
    const files = fs.readdirSync(backupDir);
    
    let prunedCount = 0;
    files.forEach(file => {
        if (file.startsWith('osmium_') && file.endsWith('.sqlite')) {
            const filePath = path.join(backupDir, file);
            const stats = fs.statSync(filePath);
            if (stats.mtimeMs < sevenDaysAgo) {
                fs.unlinkSync(filePath);
                prunedCount++;
                console.log('[+] Pruned old backup:', file);
            }
        }
    });

    if (prunedCount > 0) {
        console.log('\x1b[34m[+] Cleanup complete: Removed ' + prunedCount + ' backup(s) older than 7 days.\x1b[0m');
    }
} catch (err) {
    console.error('\x1b[31m[-] Backup or pruning failed:\x1b[0m', err.message);
    process.exit(1);
}
