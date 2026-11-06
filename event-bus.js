console.log('[Worker Daemon] Initialized and listening for background events...');

setInterval(async () => {
    try {
        const telemetryPayload = {
            source: 'WorkerDaemon',
            status: 'active_heartbeat',
            uptime: process.uptime(),
            timestamp: new Date().toISOString()
        };

        const res = await fetch('http://localhost:3000/records', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data: telemetryPayload })
        });
        
        const json = await res.json();
        console.log('[Worker Heartbeat] Telemetry ingested, record ID:', json.id);
    } catch (err) {
        console.error('[Worker Error] Failed to post telemetry heartbeat:', err.message);
    }
}, 10000); // Every 10 seconds
