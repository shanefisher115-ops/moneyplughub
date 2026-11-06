const { spawn } = require('child_process');
const path = require('path');

const services = [
    { name: 'API Server', script: 'index.js', color: '\x1b[36m' },
    { name: 'Worker Daemon', script: 'event-bus.js', color: '\x1b[35m' }
];

const RESET = '\x1b[0m';

function startService(service) {
    console.log('[Supervisor] Spawning ' + service.name + '...');
    
    const child = spawn('node', [path.join(__dirname, service.script)], {
        stdio: ['inherit', 'pipe', 'pipe'],
        shell: true
    });

    child.stdout.on('data', (data) => {
        process.stdout.write(service.color + '[' + service.name + ']' + RESET + ' ' + data);
    });

    child.stderr.on('data', (data) => {
        process.stderr.write(service.color + '[' + service.name + ' ERR]' + RESET + ' ' + data);
    });

    child.on('exit', (code, signal) => {
        console.log('[Supervisor] ' + service.name + ' exited (code: ' + code + '). Restarting in 3 seconds...');
        setTimeout(() => startService(service), 3000);
    });
}

console.log('[Supervisor] Initializing Osmium process mesh...');
services.forEach(startService);

process.on('SIGINT', () => {
    console.log('\n[Supervisor] Shutting down all services gracefully...');
    process.exit(0);
});
