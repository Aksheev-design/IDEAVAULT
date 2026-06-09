export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { idea } = req.body;
  if (!idea?.trim()) return res.status(400).json({ error: 'No idea provided' });

  const GROQ_API_KEY = process.env.GROQ_API_KEY;
  if (!GROQ_API_KEY) return res.status(500).json({ error: 'API key not configured' });

  const SYSTEM_PROMPT = `You are an idea refinement assistant inside an app called IdeaVault. The user gives you a raw idea they just captured. Do two things:
1. Rewrite the idea to be clearer, more detailed, and more actionable. Keep the user's original intent but make it stronger.
2. Recommend the single best AI tool for this idea from this list: Claude, ChatGPT, Lovable, Stitch AI, Midjourney, DALL-E, Gemini, Perplexity, Hugging Face, Phind.
Respond ONLY in this exact JSON format with no extra text, no markdown, no backticks:
{"refined":"The refined idea text here","recommended_ai":"Tool Name","reason":"One sentence explaining why this tool is best"}`;

  try {
    let attempt = 0;
    while (attempt < 3) {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${GROQ_API_KEY}`
        },
        body: JSON.stringify({
          model: 'llama3-8b-8192',
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: `User idea: ${idea}` }
          ],
          temperature: 0.7,
          max_tokens: 600,
          response_format: { type: 'json_object' }
        })
      });

      if (response.status === 429) {
        attempt++;
        await new Promise(r => setTimeout(r, attempt * 2000));
        continue;
      }

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        return res.status(response.status).json({ error: err?.error?.message || 'Groq API error' });
      }

      const data = await response.json();
      const raw = data?.choices?.[0]?.message?.content || '';

      let parsed;
      try {
        parsed = JSON.parse(raw.replace(/^```json\s*|\s*```$/g, '').trim());
      } catch (e) {
        const match = raw.match(/\{[\s\S]*\}/);
        parsed = match ? JSON.parse(match[0]) : null;
      }

      if (!parsed?.refined) return res.status(500).json({ error: 'Invalid AI response' });
      return res.status(200).json(parsed);
    }

    return res.status(429).json({ error: 'Rate limit hit. Try again in a moment.' });

  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
