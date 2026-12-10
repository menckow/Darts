/**
 * TURN-Relay-Konfiguration für Live-Raum & Online-Duell.
 *
 * Warum? Ohne TURN klappt eine Verbindung nur, wenn beide Geräte direkt zueinander
 * finden (meist im selben WLAN). Zwischen verschiedenen Netzen – Handy im Mobilfunk,
 * Firmen-/Hotel-WLAN, Router mit Carrier-NAT – scheitert der Beitritt dann mit
 * „Direkte Verbindung … nicht möglich“.
 *
 * Standard: Die App holt sich kurzlebige Zugangsdaten von der eigenen Vercel-Funktion
 * /api/turn-credentials (siehe api/turn-credentials.js). Die Secrets des TURN-Anbieters
 * (Cloudflare, Metered oder eigener coturn) liegen dort als Umgebungsvariablen in Vercel
 * und nie im Browser-Code. Ist nichts konfiguriert, liefert die Funktion eine leere Liste
 * und die App arbeitet wie bisher nur mit STUN.
 *
 * Alternativ kann TURN_CREDENTIALS_URL auf eine andere Credential-URL zeigen (die Antwort
 * muss ein Array von RTCIceServer-Einträgen oder { iceServers: [...] } sein) oder auf ''
 * gesetzt werden, um das Nachladen abzuschalten.
 *
 * Feste TURN-Server (nur wenn sie ohnehin öffentlich sein dürfen) in STATIC_TURN_SERVERS:
 *   { urls: 'turn:turn.example.com:3478', username: 'user', credential: 'pass' }
 */

export const TURN_CREDENTIALS_URL = '/api/turn-credentials';

export const STATIC_TURN_SERVERS = [];
