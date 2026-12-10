import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const handler = require('../api/turn-credentials.js');
const { getTurnServers, normalizeIceServers } = handler;

function fakeFetch(body, { ok = true, status = 200 } = {}) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    return { ok, status, json: async () => body };
  };
  impl.calls = calls;
  return impl;
}

function fakeRes() {
  return {
    headers: {}, statusCode: 0, body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(b = '') { this.body = b; }
  };
}

test('ohne Konfiguration: leere Liste, kein Upstream-Aufruf', async () => {
  const f = fakeFetch([]);
  const r = await getTurnServers({}, f);
  assert.deepEqual(r, { provider: 'none', iceServers: [] });
  assert.equal(f.calls.length, 0);
});

test('Cloudflare: POST mit Bearer-Token, STUN und Port 53 werden gefiltert', async () => {
  const f = fakeFetch({
    iceServers: [
      { urls: ['stun:stun.cloudflare.com:3478'] },
      {
        urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:53?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'],
        username: 'u', credential: 'c'
      }
    ]
  });
  const r = await getTurnServers({ CLOUDFLARE_TURN_KEY_ID: 'abc', CLOUDFLARE_TURN_KEY_API_TOKEN: 'secret', TURN_TTL_SECONDS: '3600' }, f);
  assert.equal(r.provider, 'cloudflare');
  assert.deepEqual(r.iceServers, [{
    urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'],
    username: 'u', credential: 'c'
  }]);
  const { url, init } = f.calls[0];
  assert.equal(url, 'https://rtc.live.cloudflare.com/v1/turn/keys/abc/credentials/generate-ice-servers');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer secret');
  assert.deepEqual(JSON.parse(init.body), { ttl: 3600 });
});

test('Metered: GET mit API-Key, Array-Antwort', async () => {
  const f = fakeFetch([{ urls: 'stun:stun.relay.metered.ca:80' }, { urls: 'turn:global.relay.metered.ca:80', username: 'x', credential: 'y' }]);
  const r = await getTurnServers({ METERED_DOMAIN: 'https://demo.metered.live/', METERED_API_KEY: 'k&1' }, f);
  assert.equal(r.provider, 'metered');
  assert.equal(f.calls[0].url, 'https://demo.metered.live/api/v1/turn/credentials?apiKey=k%261');
  assert.deepEqual(r.iceServers, [{ urls: ['turn:global.relay.metered.ca:80'], username: 'x', credential: 'y' }]);
});

test('Statischer TURN-Server aus Umgebungsvariablen', async () => {
  const r = await getTurnServers({ TURN_URLS: 'turn:t.example.com:3478, turns:t.example.com:5349', TURN_USERNAME: 'a', TURN_CREDENTIAL: 'b' });
  assert.deepEqual(r, { provider: 'static', iceServers: [{ urls: ['turn:t.example.com:3478', 'turns:t.example.com:5349'], username: 'a', credential: 'b' }] });
});

test('normalizeIceServers verwirft Müll', () => {
  assert.deepEqual(normalizeIceServers(null), []);
  assert.deepEqual(normalizeIceServers([null, 5, { urls: 'http://evil' }, { urls: [] }]), []);
});

test('Handler: Upstream-Fehler → 502 ohne Secrets, kein Caching', async () => {
  const origFetch = globalThis.fetch;
  const origEnv = { ...process.env };
  globalThis.fetch = fakeFetch({}, { ok: false, status: 401 });
  process.env.CLOUDFLARE_TURN_KEY_ID = 'abc';
  process.env.CLOUDFLARE_TURN_KEY_API_TOKEN = 'topsecret';
  const origError = console.error;
  console.error = () => {};
  try {
    const res = fakeRes();
    await handler({ method: 'GET' }, res);
    assert.equal(res.statusCode, 502);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.ok(!res.body.includes('topsecret'));
  } finally {
    globalThis.fetch = origFetch;
    process.env = origEnv;
    console.error = origError;
  }
});

test('Handler: andere Methoden → 405', async () => {
  const res = fakeRes();
  await handler({ method: 'POST' }, res);
  assert.equal(res.statusCode, 405);
});
