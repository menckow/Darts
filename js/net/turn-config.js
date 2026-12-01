/**
 * TURN-Relay-Konfiguration für Live-Raum & Online-Duell.
 *
 * Warum? Ohne TURN klappt eine Verbindung nur, wenn beide Geräte direkt zueinander
 * finden (meist im selben WLAN). Zwischen verschiedenen Netzen – Handy im Mobilfunk,
 * Firmen-/Hotel-WLAN, Router mit Carrier-NAT – scheitert der Beitritt dann mit
 * „Direkte Verbindung … nicht möglich“.
 *
 * Variante A (empfohlen): kostenloser Open-Relay-Zugang von Metered
 *   1. Kostenloses Konto anlegen: https://www.metered.ca/tools/openrelay/
 *   2. Im Dashboard den TURN-API-Key kopieren
 *   3. Hier eintragen, z. B.:
 *      export const TURN_CREDENTIALS_URL =
 *        'https://<dein-name>.metered.live/api/v1/turn/credentials?apiKey=<DEIN_KEY>';
 *   Die App lädt beim Erstellen/Beitreten die aktuellen Zugangsdaten nach.
 *
 * Variante B: feste TURN-Server (eigener coturn o. Ä.) in STATIC_TURN_SERVERS eintragen:
 *   { urls: 'turn:turn.example.com:3478', username: 'user', credential: 'pass' }
 *
 * Hinweis: Beide Werte landen im ausgelieferten Browser-Code und sind damit öffentlich.
 * Für ein Hobby-Projekt mit kostenlosem Kontingent ist das üblich; bei Missbrauch den Key
 * im Dashboard neu erzeugen.
 */

export const TURN_CREDENTIALS_URL = '';

export const STATIC_TURN_SERVERS = [];
