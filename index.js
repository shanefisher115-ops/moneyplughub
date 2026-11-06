import express from 'express';
import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrimordiaBoot, PrimordiaShell } from './shell/PrimordiaShell.js';

PrimordiaBoot();
PrimordiaShell();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, 'database', 'osmium.sqlite');
const db = new Database(dbPath);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (req, res) => {
    res.json({ status: 'online', system: 'PrimordiaOS / Osmium Substrate' });
});

// Retrieve recent records from the database
app.get('/records', (req, res) => {
    try {
        const rows = db.prepare('SELECT * FROM system_records ORDER BY id DESC LIMIT 50').all();
        res.json({ success: true, count: rows.length, data: rows });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Insert a new record into the database
app.post('/records', (req, res) => {
    try {
        const payload = req.body.data ? JSON.stringify(req.body.data) : JSON.stringify(req.body);
        const stmt = db.prepare('INSERT INTO system_records (data) VALUES (?)');
        const info = stmt.run(payload);
        res.json({ success: true, id: info.lastInsertRowid });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.listen(PORT, () => {
    console.log('[API Server] Listening on port ' + PORT);
});
