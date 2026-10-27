import fs from 'fs';

async function queryGemma(promptText, imagePath = null) {
  const body = {
    model: 'gemma4:latest',
    prompt: promptText,
    stream: false
  };

  if (imagePath && fs.existsSync(imagePath)) {
    const imageBuffer = fs.readFileSync(imagePath);
    body.images = [imageBuffer.toString('base64')];
    console.log(`[PrimordiaOS] Attaching image: ${imagePath}`);
  }

  console.log('[PrimordiaOS] Dispatching query to gemma4:latest...');
  const startTime = Date.now();

  try {
    const res = await fetch('http://localhost:11434/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    const data = await res.json();
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    
    console.log(`\n[Gemma 4 Response (${duration}s)]:\n`, data.response);
  } catch (err) {
    console.error('[Query Error]:', err.message);
  }
}

// Test text query or pass an image path as the second argument
const promptArg = process.argv[2] || 'Acknowledge PrimordiaOS swarm uplink. Give status.';
const imageArg = process.argv[3] || null;

queryGemma(promptArg, imageArg);
