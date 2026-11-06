import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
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
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

io.on('connection', (socket) => {
    console.log('[WebSocket] Client connected: ' + socket.id);
    socket.emit('system_status', { status: 'connected', message: 'Substrate telemetry stream active' });
});

app.get('/health', (req, res) => {
    res.json({ status: 'online', system: 'PrimordiaOS / Osmium Substrate' });
});

app.get('/records', (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 50;
        const offset = parseInt(req.query.offset) || 0;
        const start = req.query.start;
        const end = req.query.end;
        const search = req.query.search;

        let baseQuery = 'FROM system_records WHERE 1=1';
        const params = [];

        if (start) {
            baseQuery += ' AND timestamp >= ?';
            params.push(start);
        }
        if (end) {
            baseQuery += ' AND timestamp <= ?';
            params.push(end);
        }
        if (search) {
            baseQuery += ' AND data LIKE ?';
            params.push('%' + search + '%');
        }

        const dataStmt = db.prepare('SELECT * ' + baseQuery + ' ORDER BY id DESC LIMIT ? OFFSET ?');
        const rows = dataStmt.all(...params, limit, offset);

        const countStmt = db.prepare('SELECT COUNT(*) as count ' + baseQuery);
        const totalCount = countStmt.get(...params).count;

        res.json({ 
            success: true, 
            meta: { total: totalCount, limit, offset, returned: rows.length, start: start || null, end: end || null, search: search || null },
            data: rows 
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/records', (req, res) => {
    try {
        const payload = req.body.data ? JSON.stringify(req.body.data) : JSON.stringify(req.body);
        const stmt = db.prepare('INSERT INTO system_records (data) VALUES (?)');
        const info = stmt.run(payload);
        
        const newRecord = db.prepare('SELECT * FROM system_records WHERE id = ?').get(info.lastInsertRowid);
        io.emit('new_record', newRecord);

        res.json({ success: true, id: info.lastInsertRowid });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

server.listen(PORT, () => {
    console.log('[API Server] Listening on port ' + PORT);
});
