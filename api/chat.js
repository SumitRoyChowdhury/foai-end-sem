export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const payload = req.body;
    
    // We fetch the HF_TOKEN securely from Vercel's environment variables
    const token = process.env.HF_TOKEN;

    if (!token) {
      return res.status(500).json({ error: 'HF_TOKEN is missing in environment variables' });
    }

    const response = await fetch('https://router.huggingface.co/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status}`);
    }

    const data = await response.json();
    return res.status(200).json(data);
  } catch (error) {
    console.error("Chat API backend error:", error);
    return res.status(500).json({ error: 'Service temporarily unavailable' });
  }
}
