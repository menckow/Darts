/**
 * HTML-Hilfsfunktionen gegen Script-Injection (XSS).
 *
 * escapeHtml: für Werte, die per innerHTML / Template-String in HTML landen.
 * sanitizePeerData: für alles, was über den Live-Raum (WebRTC / BroadcastChannel)
 *   von einem anderen Gerät ankommt. Entfernt bzw. ersetzt Zeichen, mit denen sich
 *   HTML-Tags oder Attribute aufbrechen lassen, damit ein präparierter Spielername
 *   o. Ä. an keiner Stelle der Oberfläche als HTML ausgeführt werden kann.
 */

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
}

/** Entschärft einen einzelnen String aus fremder Quelle (Anzeige bleibt lesbar). */
export function sanitizePeerString(value) {
  return String(value)
    .replace(/[<>`]/g, '')
    .replace(/"/g, '”')
    .replace(/'/g, '’');
}

const MAX_DEPTH = 40;
// Farbwerte landen in style-Attributen (CSS) – dort nur echte Hex-Farben zulassen
const COLOR_KEYS = new Set(['color', 'playerColor', 'accentColor']);

/** Wendet sanitizePeerString rekursiv auf alle Strings (Werte und Schlüssel) an. */
export function sanitizePeerData(value, depth = 0) {
  if (depth > MAX_DEPTH) return null;
  if (typeof value === 'string') return sanitizePeerString(value);
  if (Array.isArray(value)) return value.map(v => sanitizePeerData(v, depth + 1));
  if (value && typeof value === 'object') {
    // Nur einfache Objekte (JSON-artige Nachrichten) durchlaufen; Blobs, ArrayBuffer etc. unverändert lassen
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return value;
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[sanitizePeerString(k)] = COLOR_KEYS.has(k) && typeof v === 'string'
        ? safeColor(v)
        : sanitizePeerData(v, depth + 1);
    }
    return out;
  }
  return value;
}

/** Lässt nur Hex-Farben (#rgb, #rrggbb, #rrggbbaa) durch, sonst Fallback. */
export function safeColor(value, fallback = '#00e5ff') {
  return typeof value === 'string' && /^#[0-9a-f]{3,8}$/i.test(value.trim()) ? value.trim() : fallback;
}

/**
 * Entschärft eine komplette Live-Raum-Nachricht. Ein mitgeschickter Spielstand-Snapshot
 * (JSON-String) wird dafür geparst, bereinigt und wieder serialisiert; ein ungültiger
 * Snapshot wird verworfen.
 */
export function sanitizePeerMessage(msg) {
  if (!msg || typeof msg !== 'object') return msg;
  const rawSnapshot = typeof msg.snapshot === 'string' ? msg.snapshot : null;
  const clean = sanitizePeerData({ ...msg, snapshot: undefined });
  delete clean.snapshot;
  if (rawSnapshot !== null) {
    try {
      clean.snapshot = JSON.stringify(sanitizePeerData(JSON.parse(rawSnapshot)));
    } catch {
      // Ungültiger Snapshot: weglassen
    }
  }
  return clean;
}
