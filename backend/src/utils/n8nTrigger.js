/**
 * Shared non-blocking, loop-safe n8n Webhook Trigger helper for Vercel Serverless.
 * Reads the active Cloudflare Tunnel URL dynamically from MySQL StoreSetting (cached 15s),
 * so start-n8n-demo.bat auto-registers new tunnel URLs without code edits.
 */

const prisma = require('../config/prisma');

const FALLBACK_TUNNEL_BASE =
  process.env.N8N_WEBHOOK_BASE_URL || 'https://ray-islands-news-usa.trycloudflare.com/webhook';

const N8N_SETTING_KEY = 'n8n_webhook_base_url';
let cachedBase = { url: null, expiresAt: 0 };

async function getActiveN8nBaseUrl() {
  if (cachedBase.url && Date.now() < cachedBase.expiresAt) {
    return cachedBase.url;
  }
  try {
    const row = await prisma.storeSetting.findUnique({
      where: { settingKey: N8N_SETTING_KEY },
      select: { settingValue: true },
    });
    const dbUrl = row?.settingValue?.trim();
    const resolved = dbUrl && dbUrl.startsWith('http') ? dbUrl : FALLBACK_TUNNEL_BASE;
    cachedBase = { url: resolved, expiresAt: Date.now() + 15000 };
    return resolved;
  } catch (_) {
    return FALLBACK_TUNNEL_BASE;
  }
}

async function registerN8nTunnelUrl(rawUrl) {
  const clean = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!clean.startsWith('https://')) {
    throw new Error('URL tunnel phải bắt đầu bằng https://');
  }
  const webhookBase = clean.endsWith('/webhook') ? clean : `${clean}/webhook`;
  await prisma.storeSetting.upsert({
    where: { settingKey: N8N_SETTING_KEY },
    update: {
      settingValue: webhookBase,
      description: 'Active n8n Cloudflare Tunnel webhook base URL',
    },
    create: {
      settingKey: N8N_SETTING_KEY,
      settingValue: webhookBase,
      description: 'Active n8n Cloudflare Tunnel webhook base URL',
    },
  });
  cachedBase = { url: webhookBase, expiresAt: Date.now() + 15000 };
  return webhookBase;
}

async function triggerN8nWebhook(req, webhookPath, payload = {}, extraHeaders = {}) {
  if (req?.headers?.['x-from-n8n']) return;

  const baseUrl = await getActiveN8nBaseUrl();
  const cleanPath = String(webhookPath || '').replace(/^\/+/, '');
  const url = `${baseUrl}/${cleanPath}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 400);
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

module.exports = { triggerN8nWebhook, registerN8nTunnelUrl, getActiveN8nBaseUrl };
