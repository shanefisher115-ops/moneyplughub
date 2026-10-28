const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));

const statePath = path.join(__dirname, 'primordia_state_persistent.json');

wss.on('connection', (ws) => {
    console.log('[PRIMORDIA-WS] WebGL client connected.');

    const pollInterval = setInterval(() => {
        if (fs.existsSync(statePath)) {
            try {
                const rawData = fs.readFileSync(statePath, 'utf8');
                ws.send(rawData);
            } catch (err) {}
        }
    }, 50);

    ws.on('close', () => {
        clearInterval(pollInterval);
        console.log('[PRIMORDIA-WS] WebGL client disconnected.');
    });
});

server.listen(3000, () => {
    console.log('[SWARM GRID] PrimordiaOS Multi-Agent Ingress active on port 3000');
});
