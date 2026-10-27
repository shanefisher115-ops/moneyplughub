const fs = require('fs');

const encodeImageToBase64 = (filePath) => {
  const fileBuffer = fs.readFileSync(filePath);
  return fileBuffer.toString('base64');
};

const queryPrimordiaVision = async (prompt, imagePath = null) => {
  const payload = {
    model: 'primordia-vision',
    prompt: prompt,
    stream: false,
    options: {
      num_ctx: 8192,
      temperature: 0.2
    }
  };

  if (imagePath) {
    payload.images = [encodeImageToBase64(imagePath)];
  }

  const response = await fetch('http://localhost:11434/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const data = await response.json();
  return data.response;
};

// Execute Image Analysis
(async () => {
  const imagePath = './sample_ui.png'; // Target local file
  if (fs.existsSync(imagePath)) {
    const result = await queryPrimordiaVision("Extract bounding boxes and UI elements in JSON.", imagePath);
    console.log("\n[PrimordiaOS Vision Response]:\n", result);
  } else {
    console.log(`\n[PrimordiaOS] Place a test file at ${imagePath} to trigger spatial multimodal analysis.`);
  }
})();
