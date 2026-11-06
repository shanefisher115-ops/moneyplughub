const Database = require('better-sqlite3');
const cluster = require('cluster');
const os = require('os');

const DB_PATH = './database/osmium.sqlite';

if (cluster.isPrimary) {
    console.log(`[Master] Starting concurrency test with ${os.cpus().length} worker processes...`);
    
    const initDb = new Database(DB_PATH);
    initDb.pragma('journal_mode = WAL');
    initDb.pragma('busy_timeout = 5000');
    initDb.exec(`
        CREATE TABLE IF NOT EXISTS concurrency_test (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            worker_id INTEGER,
            payload TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
    initDb.close();

    let completedWorkers = 0;
    const totalWorkers = 4;

    for (let i = 0; i < totalWorkers; i++) {
        const worker = cluster.fork({ WORKER_ID: i + 1 });
        
        worker.on('exit', (code) => {
            completedWorkers++;
            if (completedWorkers === totalWorkers) {
                console.log('[Master] All concurrent workers finished execution.');
                
                const checkDb = new Database(DB_PATH, { readonly: true });
                const count = checkDb.prepare('SELECT COUNT(*) as cnt FROM concurrency_test').get().cnt;
                console.log(`[Master] Total rows successfully written: ${count}`);
                checkDb.close();
            }
        });
    }
} else {
    const workerId = process.env.WORKER_ID;
    const db = new Database(DB_PATH);
    db.pragma('busy_timeout = 5000');

    const insert = db.prepare('INSERT INTO concurrency_test (worker_id, payload) VALUES (?, ?)');
    const iterations = 50;

    try {
        const insertMany = db.transaction((rows) => {
            for (const row of rows) {
                insert.run(row.workerId, row.payload);
            }
        });

        const rows = Array.from({ length: iterations }, (_, index) => ({
            workerId: parseInt(workerId),
            payload: `Data payload packet ${index} from worker ${workerId}`
        }));

        const start = Date.now();
        insertMany(rows);
        console.log(`[Worker ${workerId}] Completed ${iterations} writes in ${Date.now() - start}ms`);
    } catch (err) {
        console.error(`[Worker ${workerId}] Write failed:`, err.message);
    } finally {
        db.close();
        process.exit(0);
    }
}
