// scan-receipt — Supabase Edge Function (Deno)
//
// Receives a receipt photo (base64) from an authenticated user, sends it to
// Google Gemini's vision API, and returns structured line items + tax + tip +
// total. The GEMINI_API_KEY secret lives here on the server — it is NEVER
// shipped to the app. JWT verification is on by default, so only signed-in
// users can call this.
//
// Uses the plain REST generateContent endpoint (no SDK). We ask for JSON via
// responseMimeType and pin the exact shape in the prompt (rather than a strict
// responseSchema, whose dialect varies between Gemini versions).
//
// Get a free key at https://aistudio.google.com/apikey and set it with:
//   supabase secrets set GEMINI_API_KEY=...   (optionally GEMINI_MODEL=...)

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Default to a cheap, free-tier-friendly Flash model; override via GEMINI_MODEL.
const MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash';

const PROMPT = `You are a receipt parser. Return ONLY a JSON object with EXACTLY these keys:
{
  "merchant": string,            // store/restaurant name, or "" if unclear
  "expense_date": string,        // "YYYY-MM-DD" or "" if not found
  "currency": string,            // 3-letter ISO like "USD" (best guess)
  "subtotal_cents": integer,     // items total before tax/tip
  "tax_cents": integer,          // 0 if none
  "tip_cents": integer,          // tip/gratuity, 0 if none
  "total_cents": integer,        // grand total
  "category": string,            // one of: food, groceries, transport, lodging, entertainment, shopping, utilities, general
  "line_items": [ { "description": string, "amount_cents": integer } ]
}
Rules:
- ALL money values are integer cents (multiply the printed amount by 100, e.g. $12.34 -> 1234).
- line_items contains ONLY purchased items. Never put subtotal, tax, tip, or total rows in line_items.
- If a field is unreadable, use "" for strings and 0 for numbers.`;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return json({ error: 'Server is missing GEMINI_API_KEY secret' }, 500);
    }

    const { image, mediaType } = await req.json();
    if (!image || typeof image !== 'string') {
      return json({ error: 'Missing image (base64 string)' }, 400);
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: (mediaType as string) ?? 'image/jpeg', data: image } },
                { text: PROMPT },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0,
          },
        }),
      }
    );

    if (!res.ok) {
      const detail = await res.text();
      console.error('gemini error:', res.status, detail);
      return json({ error: `Gemini ${res.status}: ${detail.slice(0, 400)}` }, 502);
    }

    const data = await res.json();
    const text: string = (data?.candidates?.[0]?.content?.parts ?? [])
      .map((p: { text?: string }) => p.text ?? '')
      .join('')
      .trim();
    if (!text) {
      console.error('gemini: no text in response', JSON.stringify(data).slice(0, 800));
      return json({ error: 'Model returned no content (possibly blocked or empty)' }, 502);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      console.error('gemini: non-JSON output', text.slice(0, 400));
      return json({ error: 'Model did not return valid JSON' }, 502);
    }

    return json({ receipt: parsed });
  } catch (err) {
    console.error('scan-receipt error:', err);
    const message = err instanceof Error ? err.message : 'Unknown error';
    return json({ error: message }, 500);
  }
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
