const queryPrimordiaVision = async (prompt, base64Image = null) => {
  const payload = {
    model: 'primordia-vision',
    prompt: prompt,
    stream: false,
    options: {
      num_ctx: 8192,
      temperature: 0.2
    }
  };

  if (base64Image) {
    payload.images = [base64Image];
  }

  const response = await fetch('http://localhost:11434/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const data = await response.json();
  return data.response;
};

// Test Execution
(async () => {
  const result = await queryPrimordiaVision("System check: confirm PrimordiaOS Node pipeline operational.");
  console.log("\n[PrimordiaOS Vision Response]:\n", result);
})();
