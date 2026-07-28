// scan-receipt — Supabase Edge Function (Deno)
//
// Receives a receipt photo (base64) from an authenticated user, sends it to
// Claude's vision API, and returns structured line items + total. The
// ANTHROPIC_API_KEY secret lives here on the server — it is NEVER shipped to
// the app. JWT verification is on by default, so only signed-in users can call
// this.
import Anthropic from 'npm:@anthropic-ai/sdk';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Structured-output schema: Claude is constrained to return exactly this shape.
const RECEIPT_SCHEMA = {
  type: 'object',
  properties: {
    merchant: { type: 'string', description: 'Store or restaurant name, or empty string if unclear' },
    expense_date: { type: 'string', description: 'Date on the receipt as YYYY-MM-DD, or empty string if not found' },
    currency: { type: 'string', description: '3-letter ISO currency code, e.g. USD. Best guess if not printed.' },
    total_cents: { type: 'integer', description: 'Grand total in integer minor units (dollars × 100)' },
    category: {
      type: 'string',
      enum: ['food', 'groceries', 'transport', 'lodging', 'entertainment', 'shopping', 'utilities', 'general'],
      description: 'Best-fit category',
    },
    line_items: {
      type: 'array',
      description: 'Individual purchased items (exclude tax/tip/subtotal lines)',
      items: {
        type: 'object',
        properties: {
          description: { type: 'string' },
          amount_cents: { type: 'integer', description: 'Line price in integer minor units' },
        },
        required: ['description', 'amount_cents'],
        additionalProperties: false,
      },
    },
  },
  required: ['merchant', 'expense_date', 'currency', 'total_cents', 'category', 'line_items'],
  additionalProperties: false,
} as const;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
    if (!apiKey) {
      return json({ error: 'Server is missing ANTHROPIC_API_KEY' }, 500);
    }

    const { image, mediaType } = await req.json();
    if (!image || typeof image !== 'string') {
      return json({ error: 'Missing image (base64 string)' }, 400);
    }

    const anthropic = new Anthropic({ apiKey });

    const response = await anthropic.messages.create({
      model: 'claude-opus-4-8',
      max_tokens: 4096,
      // No thinking: receipt extraction is a constrained vision task; keeping it
      // off makes each scan fast and cheap.
      output_config: { format: { type: 'json_schema', schema: RECEIPT_SCHEMA } },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: (mediaType as string) ?? 'image/jpeg',
                data: image,
              },
            },
            {
              type: 'text',
              text:
                'Extract the receipt details. Report ALL monetary values as integer cents ' +
                '(multiply the printed amount by 100 — e.g. $12.34 becomes 1234). ' +
                'Only include purchased items in line_items; do not include subtotal, tax, ' +
                'tip, or total rows there. If a field is unreadable, use an empty string ' +
                '(or 0 for amounts).',
            },
          ],
        },
      ],
    });

    // With output_config.format the first text block is guaranteed-valid JSON.
    const textBlock = response.content.find((b) => b.type === 'text');
    if (!textBlock || textBlock.type !== 'text') {
      return json({ error: 'No content returned from model' }, 502);
    }
    const parsed = JSON.parse(textBlock.text);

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
