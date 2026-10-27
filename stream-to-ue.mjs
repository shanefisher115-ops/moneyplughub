import net from 'net';

async function generateAndStreamToUE(promptText) {
  console.log('[PrimordiaOS] Querying Gemma 4...');
  const startTime = Date.now();

  try {
    const res = await fetch('http://localhost:11434/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gemma4:latest',
        prompt: promptText,
        format: 'json',
        stream: false
      })
    });

    const data = await res.json();
    const manifest = data.response;
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`[PrimordiaOS] Gemma generated payload in ${duration}s.`);

    const client = new net.Socket();
    client.connect(9999, '127.0.0.1', () => {
      console.log('[PrimordiaOS] Pushing manifest directly into UE runtime...');
      client.write(manifest);
      client.end();
    });

    client.on('error', (err) => {
      console.error('[Socket Error] Ensure Unreal Engine Python listener is running:', err.message);
    });

  } catch (err) {
    console.error('[Pipeline Error]:', err.message);
  }
}

const prompt = `Generate a JSON object for spawning a futuristic pillar asset:
{
  "asset_path": "/Engine/BasicShapes/Cylinder.Cylinder",
  "label": "Gemma_Pillar_01",
  "location": {"x": 500, "y": 200, "z": 0},
  "rotation": {"pitch": 0, "yaw": 45, "roll": 0},
  "scale": {"x": 1.5, "y": 1.5, "z": 4.0}
}`;

generateAndStreamToUE(prompt);
