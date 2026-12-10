import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, sanitizePeerMessage, sanitizePeerData, safeColor } from '../js/util/html.js';

test('escapeHtml maskiert alle HTML-Sonderzeichen', () => {
  assert.equal(escapeHtml('<img src=x onerror="a()">'), '&lt;img src=x onerror=&quot;a()&quot;&gt;');
  assert.equal(escapeHtml("Bob's & Co"), 'Bob&#39;s &amp; Co');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(42), '42');
});

test('sanitizePeerData entfernt Tags und Anführungszeichen, auch verschachtelt', () => {
  const clean = sanitizePeerData({
    playerProfile: { name: '<img src=x onerror=alert(1)>', avatar: '"><script>' },
    list: ['<b>fett</b>', 7, true, null]
  });
  assert.equal(clean.playerProfile.name, 'img src=x onerror=alert(1)');
  assert.ok(!/[<>"']/.test(clean.playerProfile.avatar));
  assert.deepEqual(clean.list, ['bfett/b', 7, true, null]);
});

test('sanitizePeerData lässt nur Hex-Farben zu', () => {
  const clean = sanitizePeerData({ color: 'red;background:url(//evil)', playerColor: '#ff2a70' });
  assert.equal(clean.color, '#00e5ff');
  assert.equal(clean.playerColor, '#ff2a70');
  assert.equal(safeColor('#abc'), '#abc');
  assert.equal(safeColor(undefined, '#123456'), '#123456');
});

test('sanitizePeerData ignoriert __proto__-Schlüssel', () => {
  const evil = JSON.parse('{"__proto__": {"polluted": true}, "ok": 1}');
  const clean = sanitizePeerData(evil);
  assert.equal(clean.ok, 1);
  assert.equal({}.polluted, undefined);
  assert.equal(clean.polluted, undefined);
});

test('sanitizePeerMessage hält den Spielstand-Snapshot als gültiges JSON', () => {
  const snapshot = JSON.stringify({ players: [{ name: '<svg onload=x>', currentScore: 501 }] });
  const msg = sanitizePeerMessage({ type: 'FULL_SYNC', snapshot });
  const parsed = JSON.parse(msg.snapshot);
  assert.equal(parsed.players[0].name, 'svg onload=x');
  assert.equal(parsed.players[0].currentScore, 501);
  assert.equal(msg.type, 'FULL_SYNC');
});

test('sanitizePeerMessage verwirft einen ungültigen Snapshot', () => {
  const msg = sanitizePeerMessage({ type: 'FULL_SYNC', snapshot: '{kaputt' });
  assert.equal('snapshot' in msg, false);
});
