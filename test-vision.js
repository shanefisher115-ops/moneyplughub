const fs = require('fs');
const http = require('http');

const imagePath = './viewport.png';
if (!fs.existsSync(imagePath)) {
    console.error('[PrimordiaOS Error]: Missing viewport.png. Place a test screenshot in the workspace.');
    process.exit(1);
}

const imageBase64 = fs.readFileSync(imagePath, { encoding: 'base64' });
console.log('[PrimordiaOS] Encoded viewport frame. Dispatching to Gemma 4 vision core...');

const payload = JSON.stringify({
    model: 'primordia-vision',
    prompt: 'Analyze this viewport frame. Extract spatial layout, component boundaries, and output a valid JSON coordinate manifest for Unreal Engine actor placement.',
    images: [imageBase64],
    stream: false
});

const req = http.request({
    hostname: '127.0.0.1',
    port: 11434,
    path: '/api/generate',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
}, (res) => {
    let body = '';
    res.on('data', chunk => body += chunk);
    res.on('end', () => {
        try {
            const response = JSON.parse(body);
            console.log('\n[PrimordiaOS Spatial Manifest Generated]:\n');
            console.log(response.response);
        } catch (e) {
            console.error('[Theurgy Interference]: Raw response:\n', body);
        }
    });
});

req.on('error', (err) => console.error('[Theurgy Error]:', err.message));
req.write(payload);
req.end();
