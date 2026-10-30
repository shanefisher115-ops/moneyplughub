const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = 3000;
const STATE_FILE = path.join(__dirname, 'primordia_state_persistent.json');

const server = http.createServer((req, res) => {
    let filePath = path.join(__dirname, 'public', req.url === '/' ? 'index.html' : req.url);
    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(404);
            res.end('Not Found');
        } else {
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end(content, 'utf-8');
        }
    });
});

const wss = new WebSocket.Server({ server });

setInterval(() => {
    if (fs.existsSync(STATE_FILE)) {
        try {
            // Read file synchronously with retry guard or check integrity
            const data = fs.readFileSync(STATE_FILE, 'utf8');
            if (data && data.trim().startsWith('{') && data.trim().endsWith('}')) {
                // Validate parseability before broadcasting
                JSON.parse(data);
                wss.clients.forEach(client => {
                    if (client.readyState === WebSocket.OPEN) {
                        client.send(data);
                    }
                });
            }
        } catch (e) {
            // Ignore mid-write partial JSON read errors safely
        }
    }
}, 150);

server.listen(PORT, () => {
    console.log(`[PRIMORDIA] Telemetry relay active on port ${PORT}`);
});
