import fetch from 'node-fetch';

async function verifyGemma() {
  console.log('[PrimordiaOS] Querying local gemma4:latest instance...');
  try {
    const res = await fetch('http://localhost:11434/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gemma4:latest',
        prompt: 'Acknowledge swarm connection. Return status OK in JSON format.',
        format: 'json',
        stream: false
      })
    });
    const data = await res.json();
    console.log('[Gemma 4 Response]:', data.response);
  } catch (err) {
    console.error('[Connection Error]:', err.message);
  }
}

verifyGemma();
