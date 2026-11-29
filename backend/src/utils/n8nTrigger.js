/**
 * Shared non-blocking, loop-safe n8n Webhook Trigger helper for Vercel Serverless.
 * Fires webhook events to n8n with a 300ms timeout so it never stalls Serverless responses.
 */

const N8N_BASE_TUNNEL =
  process.env.N8N_WEBHOOK_BASE_URL || 'https://ray-islands-news-usa.trycloudflare.com/webhook';

async function triggerN8nWebhook(req, webhookPath, payload = {}, extraHeaders = {}) {
  if (req?.headers?.['x-from-n8n']) return;

  const cleanPath = String(webhookPath || '').replace(/^\/+/, '');
  const url = `${N8N_BASE_TUNNEL}/${cleanPath}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 300);
    await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-from-n8n': 'true',
        ...extraHeaders,
      },
      body: JSON.stringify({
        ...payload,
        source: 'vercel-production',
        timestamp: new Date().toISOString(),
      }),
      signal: controller.signal,
    }).catch(() => {});
    clearTimeout(timer);
  } catch (_) {}
}

module.exports = { triggerN8nWebhook };
