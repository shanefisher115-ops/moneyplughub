const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = 3000;
const STATE_FILE = path.join(__dirname, 'primordia_state_persistent.json');

const server = http.createServer((req, res) => {
    let filePath = path.join(__dirname, 'public', req.url === '/' ? 'index.html' : req.url);
    let extname = path.extname(filePath);
    let contentType = 'text/html';

    if (extname === '.js') contentType = 'text/javascript';
    else if (extname === '.css') contentType = 'text/css';

    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(404);
            res.end('Not Found');
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content, 'utf-8');
        }
    });
});

const wss = new WebSocket.Server({ server });

wss.on('connection', (ws) => {
    console.log('[PRIMORDIA-WS] Client connected.');
});

// Broadcast state every 100ms with robust read safety
setInterval(() => {
    if (fs.existsSync(STATE_FILE)) {
        fs.readFile(STATE_FILE, 'utf8', (err, data) => {
            if (!err && data && data.trim().startsWith('{') && data.trim().endsWith('}')) {
                wss.clients.forEach(client => {
                    if (client.readyState === WebSocket.OPEN) {
                        client.send(data);
                    }
                });
            }
        });
    }
}, 100);

server.listen(PORT, () => {
    console.log(`[PRIMORDIA-KERNEL] WebGL telemetry server active at http://localhost:${PORT}`);
});
