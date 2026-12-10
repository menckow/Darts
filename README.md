# 🎯 Darts Master Scoreboard & Analytics App

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fmenckow%2FDarts&project-name=darts-master)

Eine professionelle, wettkampftaugliche Darts-Scoreboard- und Analyse-Webanwendung im Stile moderner Scolia- und PDC-Systeme. Entwickelt für das heimische Dartboard – optimiert als installierbare **Offline-PWA** für Wand-Tablets (iPad / Android), Smart-TVs, Laptops und Smartphones.

Die Anwendung läuft **100% clientseitig im Webbrowser**: Es werden weder externe Datenbanken, noch Build-Tools (wie npm, webpack) oder Internetverbindungen im Spielbetrieb benötigt. Alle Spieldaten und Statistiken werden lokal und dauerhaft in der Browser-Datenbank (**IndexedDB**) gespeichert.

---

## 📋 Inhaltsverzeichnis

- [Funktionsübersicht](#-funktionsübersicht)
- [Systemvoraussetzungen](#-systemvoraussetzungen)
- [Installationsanleitung](#-installationsanleitung)
  - [Methode 1: Lokaler Webserver mit Python (Empfohlen)](#methode-1-lokaler-webserver-mit-python-empfohlen)
  - [Methode 2: Mit Node.js (npx)](#methode-2-mit-nodejs-npx)
  - [Methode 3: Mit VS Code (Live Server)](#methode-3-mit-vs-code-live-server)
  - [Methode 4: Mit Docker](#methode-4-mit-docker)
  - [Methode 5: Direktes Öffnen im Browser](#methode-5-direktes-öffnen-im-browser)
- [Nutzung am Wand-Tablet / Smart-TV (Kiosk-Modus)](#-nutzung-am-wand-tablet--smart-tv-kiosk-modus)
- [Bedienung & Eingabemodi](#-bedienung--eingabemodi)
  - [Eingabemethoden](#eingabemethoden)
  - [Tastatur-Kürzel](#tastatur-kürzel)
- [Detaillierte Features](#-detaillierte-features)
  - [Spielmodi](#1-umfassende-spielmodi)
  - [Scolia-Style Statistiken & Heatmap](#2-scolia-style-statistiken--heatmaps)
  - [Audio Caller & Soundeffekte](#3-audio-caller--soundeffekte)
  - [Bot-Gegner](#4-ki-bot-gegner)
  - [Export & Druckberichte](#5-export--druckberichte)
- [Projektstruktur](#-projektstruktur)
- [Fehlerbehebung & FAQ](#-fehlerbehebung--faq)
- [Lizenz](#-lizenz)

---

## ✨ Funktionsübersicht

- **11 Vollständige Spiel- & Trainingsmodi:** X01 (301–901 mit In/Out-Regeln), Cricket & Cut-Throat, JDC Challenge (offizieller 3-Phasen-Benchmark inkl. Shirt-Rängen), 121 Checkout-Ladder, Catch 40 (61–100), Killer, Halve-It / Split Score, Count-Up / Highscore, Around the Clock, Bob's 27 und Shanghai.
- **Duale Eingabemodi & SVG Target-Glow:** 
  - *Dart-für-Dart:* Interaktives, klickbares SVG-Dartboard mit automatischer Erfassung der exakten Wurfkoordinaten und optischer Hervorhebung aktiver Zielfelder (*Target-Glow*).
  - *Summen-Eingabe:* Schnelleingabe der 3-Dart-Aufnahme über Numpad, On-Screen-Tastatur oder Tastatur inklusive Sofort-Bestätigung mit `Enter` (verfügbar in X01, 121, Catch 40 & Standard Count-Up; in reinen Segment-Modi automatisch gesperrt).
- **Scolia-Style Statistiken:**
  - Gaußsche Wurf-Streuungswolke (Density Cloud) basierend auf echten Trefferkoordinaten.
  - Segment-Choroplethen-Heatmap (Trefferhäufigkeit auf Segmente, Doubles, Triples & Bull).
  - Head-to-Head Spieler-Vergleich mit 3-Dart-Average, First-9-Average und Checkout-Quote.
- **Audio Referee & Sound Synthesizer:**
  - Sprachansagen („180!“, „Player 1, you require 40“, „Game shot and the match!“ via SpeechSynthesis API).
  - Retro-Soundeffekte (Dart-Treffer, Chimes, Cheer) generiert via Web Audio API.
- **Smarte KI-Bots:** 4 konfigurierbare Darts-Bots (Rookie Rick bis Master Max) mit historisch realistischen Averages von 35 bis 95+.
- **PDC-Checkout-Guide:** Dynamische Restwert-Berechnung von 2 bis 170 mit Bogey-Erkennung und Spieler-Lieblingsdoppel.
- **Live-Raum-Sync & Online-Multiplayer (Zero-Config WebRTC):**
  - *TV + Smartphone-Remote:* QR-Code am Smart-TV/Monitor scannen und das Smartphone sofort als kompakte Oche-Fernbedienung nutzen (inkl. bühnenfüllender **TV-Arena-Ansicht** und automatischem Echo-Schutz).
  - *Online-Duell (Oche-zu-Oche):* Alle 11 Spielmodi live übers Internet gegen Freunde an eigenen Boards spielen – mit Live-Lobby, autoritativer Zug-Sperre, Schnell-Reaktionen, beidseitiger Statistik-/Heatmap-Speicherung und optionaler **Live-Board-Kamera** (Bild-in-Bild, rein Video ohne Mikrofon).
- **Offline & Sicher:** Speicherung in lokaler IndexedDB mit automatischem Fallback, CSV-Export und PDC-Matchbericht zum Ausdrucken.

---

## 💻 Systemvoraussetzungen

- Jeder moderne Webbrowser:
  - **Google Chrome** / Chromium (ab Version 90)
  - **Mozilla Firefox** (ab Version 88)
  - **Apple Safari** / iOS Safari (ab iOS 14 / macOS Big Sur)
  - **Microsoft Edge** (ab Version 90)
- Keine Root-Rechte, keine Installation von Paketen zwingend erforderlich.

---

## ☁️ Live-Deployment auf Vercel (Empfohlen für Wand-Tablets)

Das Projekt ist über `vercel.json`, `manifest.webmanifest` und `sw.js` ab Werk für ein kostenloses **Vercel Edge-Deployment** inklusive HTTPS und Offline-PWA-Modus vorbereitet:

1. **Über das Vercel-Dashboard (Automatisch bei jedem Git-Push):**
   - Öffne **[vercel.com/new](https://vercel.com/new)** und melde dich mit deinem GitHub-Konto an.
   - Wähle das Repository **`menckow/Darts`** aus und klicke direkt auf **Deploy** *(kein Build-Befehl, keine Umgebungsvariablen erforderlich)*.
   - Jeder künftige `git push` auf `main` aktualisiert die Live-App automatisch in wenigen Sekunden.
2. **Alternativ über die Vercel CLI:**
   ```bash
   npx vercel --prod
   ```
3. **Als Offline-PWA installieren:**
   - Öffne deine `https://...vercel.app`-URL auf dem Wand-Tablet oder Smartphone.
   - Nutze im Menü **Einstellungen** den Button **Darts Master als App installieren** (Chrome/Edge/Android) bzw. auf dem iPad/iPhone *Teilen* $\rightarrow$ **Zum Home-Bildschirm**. Danach funktioniert die App im Dartkeller selbst ohne WLAN im Vollbildmodus!

---

## 🚀 Lokale Installationsanleitung

Klone zunächst das Repository oder lade den Quellcode herunter:

```bash
git clone https://github.com/menckow/Darts.git
cd Darts
```

Wähle anschließend eine der folgenden Start-Methoden:

### Methode 1: Lokaler Webserver mit Python (Empfohlen)

Auf den meisten Systemen (macOS, Linux, viele Windows-Installationen) ist Python bereits vorhanden.

```bash
# Python 3
python3 -m http.server 8000
```

Öffne anschließend im Browser: **[http://localhost:8000](http://localhost:8000)**

---

### Methode 2: Mit Node.js (npx)

Falls du Node.js installiert hast, kannst du jeden beliebigen HTTP-Server ohne dauerhafte Installation starten:

```bash
npx serve .
# Oder:
npx http-server -p 8000
```

---

### Methode 3: Mit VS Code (Live Server)

1. Öffne den Projektordner `Darts` in Visual Studio Code.
2. Installiere die Erweiterung **Live Server** (von *Ritwick Dey*).
3. Klicke unten rechts in der Statusleiste auf **"Go Live"** oder mache einen Rechtsklick auf `index.html` $\rightarrow$ **"Open with Live Server"**.

---

### Methode 4: Mit Docker

Ein schneller Nginx-Container genügt:

```bash
docker run -d --name darts-app -p 8080:80 -v "$PWD":/usr/share/nginx/html:ro nginx:alpine
```

Die App ist sofort unter **[http://localhost:8080](http://localhost:8080)** erreichbar.

---

### Methode 5: Direktes Öffnen im Browser

Du kannst die Datei `index.html` auch per Doppelklick direkt im Browser öffnen (`file:///.../index.html`). 
> *Hinweis:* Für uneingeschränkten Zugriff auf Sprachansagen (Web Speech API) und ES6-Module wird das Starten über einen lokalen Webserver (Methode 1 bis 3) empfohlen.

---

## 📱 Nutzung am Wand-Tablet / Smart-TV (Kiosk-Modus)

Die Oberfläche ist responsiv gestaltet und skaliert automatisch für Wandhalterungen neben dem Dartboard:

1. **Vollbildmodus aktivieren:**
   - Klicke im Menü oben rechts auf das Vollbild-Symbol oder drücke `F11`.
2. **iPad / iPhone (Safari):**
   - Rufe die URL auf, tippe auf den *Teilen*-Button $\rightarrow$ **"Zum Home-Bildschirm"**. Die App startet nun ohne Browser-Adressleiste wie eine native App.
3. **Android (Chrome):**
   - Öffne das Menü (drei Punkte) $\rightarrow$ **"App installieren"** bzw. **"Zum Startbildschirm hinzufügen"**.

---

## 🎯 Bedienung & Eingabemodi

### Eingabemethoden

1. **Dartboard-Modus (Dart-für-Dart):**
   - Klicke oder tippe direkt auf das interaktive SVG-Dartboard.
   - Die App erkennt automatisch Einzelfelder (Single), Doppel (Double), Dreifach (Triple), Bullseye (50) und Outer Bull (25).
   - Die genauen Wurfkoordinaten werden für die spätere Wurf-Heatmap mitprotokolliert.
2. **Summen-Modus (3-Dart-Score):**
   - Für Spieler, die den Score ihrer 3 Darts (z. B. `60`, `100`, `140`, `180`) direkt eingeben möchten.
   - Nutze den On-Screen-Ziffernblock oder die PC-Tastatur / Numpad.
   - Drücke `Enter` oder klicke auf **↵ Bestätigen**. Eine leere Eingabe oder `0` wird als Fehlwurf (0 Punkte) gewertet.

### Tastatur-Kürzel

| Taste / Kürzel | Funktion |
| :--- | :--- |
| `0` bis `9` / Numpad | Punkteeingabe (schaltet im X01 automatisch auf Summenmodus) |
| `Enter` / `NumpadEnter` | Punktestand abschicken & Spielerwechsel |
| `Leertaste` | Umschalten zwischen Dartboard-Klick und Summen-Eingabemodus |
| `D` / `T` / `S` | Nächsten Dart als Double / Triple / Single werten |
| `Backspace` | Letzte eingegebene Ziffer löschen |
| `Strg + Z` / `Cmd + Z` | Letzten Wurf rückgängig machen (Undo) |
| `Strg + Y` / `Cmd + Y` | Rückgängig gemachten Wurf wiederherstellen (Redo) |
| `Escape` | Offene Dialoge / Modals schließen |
| `F11` | Vollbildmodus an-/ausschalten |

---

## 🔍 Detaillierte Features

### 1. Umfassende Spiel- & Trainingsmodi
- **X01 (301, 501, 701, 901):**
  - Flexible Spielregeln: Straight In, Double In, Master In / Straight Out, Double Out, Master Out.
  - Legs & Sets Matchformat sowie dynamischer Checkout-Ratgeber für alle Restwerte bis 170 (inkl. Spieler-Lieblingsdoppel).
- **Cricket & Cut-Throat:**
  - Segmente 15–20 und Bull mit interaktiver Treffermatrix (`/`, `X`, `⦻`), Cut-Throat-Strafpunkten und Marks per Round (MPR).
- **JDC Challenge (Offizielles Academy-Regelwerk):**
  - 3-Phasen-Benchmark über 19 Aufnahmen (57 Darts): Shanghai 10–15 (+100 Shanghai-Bonus), Doubles Around the World D1–D20 + Bull (exakt **1 Dart pro Doppel**: 50 Pkt, Bullseye: 100 Pkt) und Shanghai 15–20 (+100 Bonus) – inklusive Live-Tracker und Auswertung der offiziellen JDC-Trikotfarben (*White* bis *Black Shirt*).
- **121 Checkout-Ladder:**
  - Finish-Training ab 121 mit wählbarem Dart-Budget (6 / 9 / 12 Darts), Abstiegsregel (*-1 bis Min. 121*, *Safe-Haven* oder *Hardcore-Reset*), automatischem Bogey-Skip und Spielende nach Stufenversuchen oder Zielwert.
- **Catch 40:**
  - Klassischer John-Part-Checkout-Drill für die Restwerte von 61 bis 100 in max. 6 Darts (2 Darts = 3 Pkt, 3 Darts = 2 Pkt [Sonderregel 99: 3 Pkt], 4–6 Darts = 1 Pkt) – wählbar als volle 40er-Distanz oder Kurz-Session (10 / 20 Ziele, aufsteigend oder zufällig).
- **Killer:**
  - Pub-Klassiker für 2–8 Spieler (oder gegen taktische KI-Bots): Zahlenvergabe per Zufall oder Einwurf-Phase, 3 oder 5 Leben, Aktivierung zum *Killer* auf dem eigenen Doppel, Trefferwertung *Double Only* oder *Single/Double/Triple* sowie optionaler Selbstschaden.
- **Halve-It / Split Score:**
  - Wählbare Runden-Sequenzen (*Split-Score Klassik* ab 40 Pkt oder *Pub Halve-It* inkl. Exakt-41-Summenrunde). Nullrunden halbieren den Punktestand (ungerade Werte werden aufgerundet).
- **Count-Up / Highscore:**
  - Power-Scoring über feste Rundenzahl (8–20 Aufnahmen) oder als Zielpunktzahl-Rennen (300–1000 Pkt mit fairem Nachwurf) sowie optionalem Segment-Filter (*Nur 20er / 19er / 18er / Bull*).
- **Around the Clock, Bob’s 27 & Shanghai:**
  - Zieltraining von 1–20 + Bull (ANY, Double-Only, Triple-Only mit Skip-Bonus), offizielles Bob's-27-Doppeltraining und Party-Shanghai mit Instant-Win.

### 2. Scolia-Style Statistiken & Heatmaps
- **Density Cloud (Streuungswolke):** Gaußsche Dichte-Heatmap über das gesamte Board basierend auf Wurfkoordinaten.
- **Segment-Choroplethe:** Farbkodierte Trefferquote pro Segment und Ring.
- **Head-to-Head & Leistungsdaten:** 3-Dart Average, First-9 Average, Doppelquote (Checkout %), 180er / 140+ / 100+ Zähler und Bestleistungen.

### 3. Audio Caller & Soundeffekte
- Realistische Schiedsrichter-Sprachausgabe (Englisch/Deutsch) über die Browser-eigene Speech API.
- Einstellbare Lautstärke, Caller-Auswahl und individuelle Walk-On Sounds pro Spielerprofil.

### 4. KI-Bot Gegner
Vier Schwierigkeitsstufen für das Einzeltraining:
- 🟢 **Rookie Rick** (Avg ~35)
- 🟡 **Casual Chris** (Avg ~50)
- 🟠 **Pro Pete** (Avg ~70)
- 🔴 **Master Max** (Avg ~95+)

### 5. Export & Druckberichte
- **CSV-Export:** Download von `matches.csv` und `darts.csv` für eigene Analysen in Excel oder Google Sheets.
- **PDF-Matchbericht:** PDC-formatierter Spielberichtsbogen zum Ausdrucken oder Abspeichern als PDF.
- **Backup & Restore:** Vollständige Datensicherung aller Profile und Spiele in eine JSON-Datei.

---

## 📁 Projektstruktur

```text
Darts/
├── index.html              # Scoreboard, Oche-UI, Modals & Print-Report
├── assets/fonts/           # Inter (OFL), lokal gebündelt für Offline-Betrieb
├── css/                    # Styling, in index.html in dieser Reihenfolge eingebunden (= Kaskade)
│   ├── 01-base.css         # Schriften, Design-Tokens (Hell/Dunkel), Reset
│   ├── 02-layout.css … 12-voice.css # Kopfzeile, Eingabe, Dialoge, Modi, Statistik, Print, Live, Sprache
│   ├── 13-mobile-layout.css # Smartphone-„Zero-Scroll“-Layout
│   └── 14-… bis 19-….css   # „Oche Night“-Redesign-Ebenen, bewusst zuletzt geladen
├── js/
│   ├── vendor/
│   │   └── peerjs.min.js   # Lokales WebRTC Peer-to-Peer Bundle (Zero-CDN)
│   ├── net/
│   │   ├── qr-svg.js       # Lokaler ISO-QR-Code SVG-Generator (ohne Drittanbieter-API)
│   │   ├── room-sync.js    # Live-Raum, TV-Remote, Online-Lobby & Board-Kamera Engine
│   │   └── turn-config.js  # Woher die App TURN-Zugangsdaten lädt (Standard: /api/turn-credentials)
│   ├── util/
│   │   └── html.js         # HTML-Escaping & Entschärfen von Live-Raum-Daten (XSS-Schutz)
│   ├── engine/
│   │   ├── darts-math.js   # Checkout-Tabellen, JDC-Ränge, Geometrie & taktische KI-Bots
│   │   ├── game-state.js   # X01 Game-Engine, Undo/Redo & State-Management
│   │   ├── cricket-engine.js # Cricket & Cut-Throat Engine
│   │   ├── training-engines.js # Around the Clock, Bob's 27 & Shanghai
│   │   ├── checkout-scoring-engines.js # 121 Checkout-Ladder, Catch 40 & Count-Up
│   │   └── party-benchmark-engines.js  # Killer, Halve-It / Split Score & JDC Challenge
│   ├── storage/
│   │   ├── db.js           # Lokale IndexedDB-Persistenz & Fallback
│   │   └── exporter.js     # CSV-Export, JSON-Backup & PDF-Drucker
│   ├── audio/
│   │   ├── caller.js       # Web Audio Synthesizer & Referee Voice Caller
│   │   └── voice-scorer.js # Push-to-Talk Spracheingabe (DE/EN)
│   └── ui/
│       ├── dartboard.js    # Interaktives SVG-Board & Koordinatenerfassung
│       ├── heatmap.js      # Hybrid Canvas/SVG Treffer-Heatmap
│       ├── profile-manager.js # Spielerprofile & Match-Konfiguration
│       ├── stats-dashboard.js # Statistiken, Head-to-Head & Verlauf
│       ├── scolia-dashboard.js # Scolia-Style Match- & Leg-Analyse
│       ├── setup-enhancer.js # Modus-Karten & Options-Chips im Match-Setup
│       ├── app.js          # Haupt-Controller: Konstruktor, Spielstart, UI-Verdrahtung
│       └── app/            # Weitere DartsApp-Methoden, thematisch aufgeteilt (Mixins)
│           ├── install-mixins.js # Mischt die Module in DartsApp.prototype
│           ├── dart-input.js     # Wurf-Eingabe, Undo/Redo, Checkout-Dialog, 3-Dart-Summe
│           ├── voice.js          # Sprach-Eingabe
│           ├── scoreboard-render.js # Spielerkarten, Kopfzeile, Cricket-Tafel
│           ├── mode-banners.js   # Modus-Banner der Trainings- & Partyspiele
│           ├── dialogs.js        # Toasts, 180-Overlay, Gewinner, Statistik, Menü
│           ├── setup.js          # Setup-Dialog für neue Matches
│           ├── keyboard.js       # Tastaturkürzel
│           ├── live-room.js      # Live-Raum, TV-Fernbedienung, Online-Duell
│           ├── live-widgets.js   # Kopier-Buttons & Kamera-PiP
│           └── pwa-theme.js      # Service Worker, Installation, Hell/Dunkel
├── api/turn-credentials.js # Vercel-Funktion: kurzlebige TURN-Zugangsdaten (Secrets in Vercel-Env)
├── tests/                  # Unit-Tests für Engines, XSS-Schutz & Asset-Liste (node --test)
└── README.md               # Dokumentation & Installationsanleitung
```

### Tests ausführen

Die Spiel-Engines und Hilfsfunktionen haben Unit-Tests, die mit dem eingebauten Test-Runner von Node.js laufen (Node 22 oder neuer, keine Installation nötig):

```bash
node --test
```

---

## ❓ Fehlerbehebung & FAQ

#### Die Sprachausgabe (Caller) ist stumm?
Moderne Browser blockieren automatische Audio-Wiedergabe vor der ersten Benutzerinteraktion. Klicke einmalig auf die Oberfläche oder stelle sicher, dass im Audio-Menü (Lautsprecher-Symbol) die Option *"Sprachausgabe aktiviert"* angewählt ist.

#### Werden meine Daten gelöscht, wenn ich den Browser schließe?
Nein, alle Daten werden in der clientseitigen IndexedDB deines Browsers dauerhaft gespeichert. Wenn du den Browser im **privaten / Incognito-Modus** nutzt, löscht der Browser den Speicher beim Schließen des Fensters. Nutze in diesem Fall regelmäßig den **JSON-Backup-Export**.

---

## 📄 Lizenz

Dieses Projekt ist für private und vereinsmäßige Darts-Nutzung frei verwendbar (Open Source).
Viel Spaß beim Training und *Good Darts!* 🎯

### Online-Duell über verschiedene Netze (TURN)

Ohne TURN-Server klappt der Beitritt per Raum-Code meist nur, wenn beide Geräte im selben WLAN sind. Zwischen verschiedenen Netzen (Handy im Mobilfunk, Firmen- oder Hotel-WLAN, Router mit Carrier-NAT) erscheint sonst „Direkte Verbindung zum Gastgeber nicht möglich“.

Abhilfe: einen TURN-Relay einrichten. Die App holt sich die Zugangsdaten beim Erstellen/Beitreten von der Vercel-Funktion `/api/turn-credentials` ([`api/turn-credentials.js`](api/turn-credentials.js)). Die Secrets liegen nur als Umgebungsvariablen in Vercel, nicht im Browser-Code. Ohne Konfiguration läuft alles wie bisher nur mit STUN.

**Empfohlen: Cloudflare Realtime TURN** (1.000 GB/Monat kostenlos)

1. Im [Cloudflare-Dashboard](https://dash.cloudflare.com/) unter *Realtime → TURN Server* einen TURN-Key anlegen.
2. In Vercel unter *Project → Settings → Environment Variables* eintragen:
   - `CLOUDFLARE_TURN_KEY_ID` = Turn Token ID
   - `CLOUDFLARE_TURN_KEY_API_TOKEN` = API Token
3. Neu deployen. Prüfen: `https://<deine-app>.vercel.app/api/turn-credentials` liefert eine Liste mit `turn:`-URLs.

**Alternativen**

- [Metered / Open Relay](https://www.metered.ca/tools/openrelay/): `METERED_DOMAIN` (z. B. `deinname.metered.live`) und `METERED_API_KEY`.
- Eigener TURN-Server (coturn): `TURN_URLS` (kommagetrennt), `TURN_USERNAME`, `TURN_CREDENTIAL`.

Optional: `TURN_TTL_SECONDS` (Gültigkeit der Cloudflare-Zugangsdaten, Standard 86400).
