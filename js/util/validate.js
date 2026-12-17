/**
 * Prüfungen für Daten aus fremder Quelle: Spielzüge von Mitspielern im Live-Raum,
 * importierte Backup-Dateien und CSV-Export.
 */

import { sanitizePeerData } from './html.js';

// Gültige Felder des Boards, wie sie die Eingabe erzeugt (S20, D16, T19, 25, BULL, 0 …)
const SEGMENT_RE = /^(0|MISS|25|S25|D25|BULL|[SDT]?([1-9]|1[0-9]|20))$/;

export function isValidSegmentCode(code) {
  return typeof code === 'string' && SEGMENT_RE.test(code.trim().toUpperCase());
}

function finiteOrNull(n) {
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/**
 * Prüft einen Spielzug, den ein Mitspieler an den Host schickt.
 * @returns {{ action: string, payload: object } | null} bereinigter Zug oder null, wenn ungültig
 */
export function validateRemoteAction(action, payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  if (action === 'DART') {
    if (!isValidSegmentCode(p.segmentCode)) return null;
    let coords = null;
    if (p.coords && typeof p.coords === 'object') {
      const x = finiteOrNull(p.coords.x);
      const y = finiteOrNull(p.coords.y);
      if (x !== null && y !== null) coords = { x, y };
    }
    return { action, payload: { segmentCode: p.segmentCode.trim().toUpperCase(), coords } };
  }
  if (action === 'SUM') {
    const score = p.score;
    if (!Number.isInteger(score) || score < 0 || score > 180) return null;
    const validDarts = Number.isInteger(p.validDarts) && p.validDarts >= 1 && p.validDarts <= 3 ? p.validDarts : 3;
    return { action, payload: { score, validDarts, isCheckout: p.isCheckout === true } };
  }
  if (action === 'UNDO' || action === 'REDO') return { action, payload: {} };
  return null;
}

function cleanRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  // Gleiche Entschärfung wie bei Live-Raum-Daten: keine Tags/Anführungszeichen, Farben nur als Hex
  return sanitizePeerData(value);
}

function limitName(obj, maxLen = 60) {
  if (obj && typeof obj.name === 'string') obj.name = obj.name.slice(0, maxLen);
  return obj;
}

/** Bereinigt ein importiertes Spielerprofil. Ohne String-ID wird es verworfen. */
export function sanitizeImportedPlayer(p) {
  const out = cleanRecord(p);
  if (!out || typeof out.id !== 'string' || out.id === '') return null;
  return limitName(out);
}

/** Bereinigt ein importiertes bzw. von einem Mitspieler empfangenes Match. */
export function sanitizeImportedMatch(m) {
  const out = cleanRecord(m);
  if (!out || typeof out.id !== 'string' || out.id === '') return null;
  if (Array.isArray(out.players)) out.players.forEach(pl => limitName(pl));
  return out;
}

/** Bereinigt einen importierten Wurf. */
export function sanitizeImportedDart(d) {
  return cleanRecord(d);
}

/**
 * Ein Feld für den CSV-Export: Anführungszeichen verdoppeln und Formeln entschärfen,
 * damit z. B. ein Spielername „=HYPERLINK(…)“ in Excel nicht ausgeführt wird.
 */
export function csvField(value) {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}
