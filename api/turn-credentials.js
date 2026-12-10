/**
 * Vercel-Serverless-Funktion: liefert kurzlebige TURN-Zugangsdaten an die App.
 *
 * GET /api/turn-credentials  →  JSON-Array von RTCIceServer-Einträgen (leer, wenn nichts konfiguriert)
 *
 * Die Geheimnisse liegen nur als Umgebungsvariablen in Vercel (Project → Settings →
 * Environment Variables), nie im ausgelieferten Browser-Code. Es wird der erste
 * vollständig konfigurierte Anbieter genutzt:
 *
 * 1. Cloudflare Realtime TURN (empfohlen, 1.000 GB/Monat kostenlos)
 *      CLOUDFLARE_TURN_KEY_ID         – „Turn Token ID“ aus dem Cloudflare-Dashboard
 *      CLOUDFLARE_TURN_KEY_API_TOKEN  – zugehöriger „API Token“ (Secret)
 *      TURN_TTL_SECONDS               – optional, Gültigkeit der Zugangsdaten (Standard 86400)
 *
 * 2. Metered (Open Relay / TURN-Server)
 *      METERED_DOMAIN                 – z. B. „deinname.metered.live“
 *      METERED_API_KEY                – API-Key des TURN-Credentials
 *
 * 3. Eigener TURN-Server (z. B. coturn) mit festen Zugangsdaten
 *      TURN_URLS                      – kommagetrennt, z. B. „turn:turn.example.com:3478,turns:turn.example.com:5349“
 *      TURN_USERNAME / TURN_CREDENTIAL
 */

const UPSTREAM_TIMEOUT_MS = 4000;
const DEFAULT_TTL_SECONDS = 86400;

function hasAll(env, keys) {
  return keys.every((key) => typeof env[key] === 'string' && env[key].trim() !== '');
}

function toUrlList(urls) {
  if (Array.isArray(urls)) return urls.filter((u) => typeof u === 'string');
  return typeof urls === 'string' ? [urls] : [];
}

/**
 * Nur gültige TURN-Einträge durchlassen (STUN hat die App schon selbst).
 * Port-53-URLs werden verworfen: Browser blockieren sie teils und warten dann bis zum Timeout.
 */
function normalizeIceServers(list) {
  if (!Array.isArray(list)) return [];
  const result = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const urls = toUrlList(entry.urls ?? entry.url).filter(
      (u) => /^turns?:/i.test(u) && !/:53(\?|$)/.test(u)
    );
    if (urls.length === 0) continue;
    const server = { urls };
    if (typeof entry.username === 'string') server.username = entry.username;
    if (typeof entry.credential === 'string') server.credential = entry.credential;
    result.push(server);
  }
  return result;
}

async function fetchJson(fetchImpl, url, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { ...init, signal: controller.signal });
    if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ermittelt die TURN-Server für die aktuelle Konfiguration.
 * @returns {Promise<{ provider: string, iceServers: object[] }>}
 */
async function getTurnServers(env = process.env, fetchImpl = globalThis.fetch) {
  if (hasAll(env, ['CLOUDFLARE_TURN_KEY_ID', 'CLOUDFLARE_TURN_KEY_API_TOKEN'])) {
    const ttl = Number.parseInt(env.TURN_TTL_SECONDS, 10) || DEFAULT_TTL_SECONDS;
    const keyId = encodeURIComponent(env.CLOUDFLARE_TURN_KEY_ID.trim());
    const data = await fetchJson(
      fetchImpl,
      `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.CLOUDFLARE_TURN_KEY_API_TOKEN.trim()}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ ttl })
      }
    );
    return { provider: 'cloudflare', iceServers: normalizeIceServers(data?.iceServers) };
  }

  if (hasAll(env, ['METERED_DOMAIN', 'METERED_API_KEY'])) {
    const domain = env.METERED_DOMAIN.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const apiKey = encodeURIComponent(env.METERED_API_KEY.trim());
    const data = await fetchJson(fetchImpl, `https://${domain}/api/v1/turn/credentials?apiKey=${apiKey}`);
    return { provider: 'metered', iceServers: normalizeIceServers(Array.isArray(data) ? data : data?.iceServers) };
  }

  if (hasAll(env, ['TURN_URLS', 'TURN_USERNAME', 'TURN_CREDENTIAL'])) {
    const urls = env.TURN_URLS.split(',').map((u) => u.trim()).filter(Boolean);
    return {
      provider: 'static',
      iceServers: normalizeIceServers([
        { urls, username: env.TURN_USERNAME.trim(), credential: env.TURN_CREDENTIAL.trim() }
      ])
    };
  }

  return { provider: 'none', iceServers: [] };
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    res.end();
    return;
  }

  try {
    const { provider, iceServers } = await getTurnServers();
    res.setHeader('X-Turn-Provider', provider);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 200;
    res.end(JSON.stringify(iceServers));
  } catch (err) {
    // Details nur ins Server-Log, nie Secrets an den Client
    console.error('TURN-Zugangsdaten konnten nicht erzeugt werden:', err?.message || err);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 502;
    res.end(JSON.stringify({ error: 'turn-unavailable' }));
  }
}

module.exports = handler;
module.exports.getTurnServers = getTurnServers;
module.exports.normalizeIceServers = normalizeIceServers;
