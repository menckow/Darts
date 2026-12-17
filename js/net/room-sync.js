/**
 * Zero-Config WebRTC Live-Raum- & Online-Multiplayer-Controller (PeerJS + BroadcastChannel Fallback)
 * Unterstützt:
 * 1. "REMOTE" (TV / Monitor Arena-Anzeige + Smartphone als Oche-Fernbedienung inkl. Echo-Schutz)
 * 2. "ONLINE" (Online-Duell über alle 11 Spielmodi mit Live-Lobby, Zug-Sperre, Kamera-PiP & Reaktionen)
 */

const ROOM_ID_PREFIX = 'dartsmaster-v2-';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

import { TURN_CREDENTIALS_URL, STATIC_TURN_SERVERS } from './turn-config.js';
import { sanitizePeerMessage, safeColor } from '../util/html.js';

const STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

const ICE_CONFIG = {
  iceServers: [...STUN_SERVERS, ...STATIC_TURN_SERVERS]
};

// Wie lange ein Beitritt insgesamt dauern darf (Signalisierung + direkte Verbindung)
const JOIN_TIMEOUT_MS = 20000;

// PeerJS-Fehlertypen, die bedeuten: Signalisierungs-Server nicht erreichbar
const SIGNALING_ERROR_TYPES = new Set(['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected']);

let turnCredentialsPromise = null;

/**
 * Optionale TURN-Relays über /api/turn-credentials (Vercel-Funktion) nachladen.
 * Ohne TURN scheitern Verbindungen zwischen verschiedenen Netzen (Mobilfunk ↔ WLAN,
 * Firmen-/Hotel-WLAN, Carrier-NAT) häufig, weil keine direkte Verbindung möglich ist.
 */
async function resolveIceConfig() {
  if (!TURN_CREDENTIALS_URL) return ICE_CONFIG;
  if (!turnCredentialsPromise) {
    turnCredentialsPromise = (async () => {
      try {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
        const res = await fetch(TURN_CREDENTIALS_URL, controller ? { signal: controller.signal } : undefined);
        if (timer) clearTimeout(timer);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const servers = Array.isArray(data) ? data : data?.iceServers;
        return Array.isArray(servers)
          ? servers.filter((s) => s && (typeof s.urls === 'string' || Array.isArray(s.urls)))
          : [];
      } catch (err) {
        console.warn('TURN-Zugangsdaten konnten nicht geladen werden – nur STUN aktiv:', err);
        turnCredentialsPromise = null; // beim nächsten Versuch erneut probieren
        return [];
      }
    })();
  }
  const turnServers = await turnCredentialsPromise;
  return { iceServers: [...ICE_CONFIG.iceServers, ...turnServers] };
}

function describePeerError(err, roomCode) {
  const type = err?.type || '';
  if (type === 'peer-unavailable') {
    return `Raum „${roomCode}“ nicht gefunden. Prüfe den Code – und dass die App beim Gastgeber geöffnet und im Vordergrund ist.`;
  }
  if (SIGNALING_ERROR_TYPES.has(type)) {
    return 'Der Verbindungs-Server ist gerade nicht erreichbar. Bitte Internetverbindung prüfen und es gleich noch einmal versuchen.';
  }
  if (type === 'browser-incompatible') {
    return 'Dieser Browser unterstützt keine WebRTC-Verbindungen. Bitte einen aktuellen Browser verwenden.';
  }
  return `Verbindungsfehler: ${err?.message || type || 'Unbekannt'}`;
}

export class RoomSyncManager {
  constructor(app) {
    this.app = app;

    this.role = 'NONE'; // 'NONE' | 'HOST' | 'CLIENT'
    this.roomType = 'REMOTE'; // 'REMOTE' | 'ONLINE'
    this.roomCode = null;
    this.localSeatId = this.loadOrCreateSeatId();
    // Geheimer Schlüssel zur Sitz-ID: wird nur im HELLO an den Host geschickt, nie verteilt.
    // So kann ein anderer Mitspieler die (öffentlich bekannte) Sitz-ID nicht übernehmen.
    this.localSeatSecret = this.loadOrCreateSeatSecret();

    this.peer = null;
    this.hostConn = null; // DataConnection zum Host (nur für CLIENT)
    this.clientConns = new Map(); // peerId -> { conn, seatId, name, roomType } (nur für HOST)
    this.seatSecrets = new Map(); // seatId -> Schlüssel des Geräts, das den Sitz zuerst beansprucht hat (nur für HOST)
    this.broadcastChannel = null;

    // Online-Lobby Teilnehmerliste
    this.lobbyPlayers = [];
    this.isMatchStarted = false;

    // Kamera / WebRTC MediaStreams
    this.localStream = null;
    this.remoteStreams = new Map(); // peerId -> MediaStream
    this.mediaCalls = new Map(); // peerId -> MediaConnection

    // Audio-Backup für Echo-Vermeidung im Remote-Modus
    this.savedAudioPrefs = null;
    this.remoteMuted = false;

    // Wake Lock & Auto-Reconnect
    this.wakeLock = null;
    this.reconnectTimer = null;
    this.isManualLeave = false;

    this.onRoomStateChange = null;
    this.onRemoteStreamChange = null;

    // Nachrichten-IDs: Läuft dieselbe Nachricht doppelt ein (WebRTC + BroadcastChannel,
    // z. B. zwei Tabs im selben Browser), wird sie nur einmal verarbeitet.
    this.outgoingMsgCounter = 0;
    this.seenMsgIds = new Set();
    this.seenMsgOrder = [];

    this.bindLifecycleEvents();
  }

  static randomToken(len = 8) {
    const bytes = new Uint8Array(len);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('').toLowerCase();
  }

  loadOrCreateSeatSecret() {
    try {
      let secret = sessionStorage.getItem('darts_seat_secret');
      if (!secret) {
        secret = RoomSyncManager.randomToken(24);
        sessionStorage.setItem('darts_seat_secret', secret);
      }
      return secret;
    } catch {
      return RoomSyncManager.randomToken(24);
    }
  }

  loadOrCreateSeatId() {
    try {
      let id = sessionStorage.getItem('darts_seat_id');
      if (!id) {
        id = 'seat_' + RoomSyncManager.randomToken(10);
        sessionStorage.setItem('darts_seat_id', id);
      }
      return id;
    } catch {
      return 'seat_' + RoomSyncManager.randomToken(10);
    }
  }

  static generateRoomCode(len = 6) {
    // 32 Zeichen teilen 256 ohne Rest -> keine Verzerrung durch Modulo
    return RoomSyncManager.randomToken(len).toUpperCase();
  }

  static normalizeRoomCode(raw) {
    return String(raw || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);
  }

  static buildPeerIdForRoom(code) {
    return `${ROOM_ID_PREFIX}${RoomSyncManager.normalizeRoomCode(code).toLowerCase()}`;
  }

  getShareUrl(modeOverride = null) {
    if (!this.roomCode || typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('room', this.roomCode);
    url.searchParams.set('type', (modeOverride || this.roomType).toLowerCase());
    return url.toString();
  }

  isActive() {
    return this.role !== 'NONE' && !!this.roomCode;
  }

  getConnectedPeerCount() {
    if (this.role === 'HOST') return this.clientConns.size;
    if (this.role === 'CLIENT') return (this.hostConn && this.hostConn.open) ? 1 : 0;
    return 0;
  }

  /**
   * Prüft, ob das lokale Gerät aktuell Würfe eingeben darf.
   */
  canLocalAct(engine = this.app?.engine) {
    if (!engine || engine.isMatchOver) return false;
    const current = engine.getCurrentPlayer();
    if (!current || current.isBot) return false;

    if (!this.isActive()) return true;

    // Im TV + Remote Modus dürfen sowohl TV als auch Smartphone alle menschlichen Spieler bedienen
    if (this.roomType === 'REMOTE') {
      return true;
    }

    // Im Online-Duell darf nur das Gerät werfen, dem der aktive Spieler gehört!
    if (current.seatId) {
      return current.seatId === this.localSeatId;
    }
    // Lokale Zusatzspieler ohne seatId gehören dem Host
    return this.role === 'HOST';
  }

  /**
   * HOST: Ordnet einem zurückkehrenden Mitspieler (neue Sitz-ID) seinen verwaisten
   * Platz im laufenden Online-Match zu. Verwaist = Sitz gehört keinem verbundenen Gerät.
   * Bevorzugt wird ein Platz mit gleichem Namen; sonst nur, wenn genau einer frei ist.
   * @returns {boolean} true, wenn ein Platz neu zugeordnet wurde
   */
  rebindReturningSeat(newSeatId, name, conn = null, engine = this.app?.engine) {
    if (this.role !== 'HOST' || !newSeatId || !engine || !Array.isArray(engine.players)) return false;
    if (newSeatId === this.localSeatId) return false;
    if (engine.players.some(p => p.seatId === newSeatId)) return false;

    const connectedSeats = new Set([this.localSeatId]);
    for (const entry of this.clientConns.values()) {
      if (entry.seatId && entry.conn !== conn) connectedSeats.add(entry.seatId);
    }
    const orphans = engine.players.filter(p => p.seatId && !p.isBot && !connectedSeats.has(p.seatId));
    if (orphans.length === 0) return false;

    const wanted = String(name || '').trim().toLowerCase();
    const byName = wanted ? orphans.filter(p => String(p.name || '').trim().toLowerCase() === wanted) : [];
    const target = byName.length === 1 ? byName[0] : (orphans.length === 1 ? orphans[0] : null);
    if (!target) return false;

    const oldSeatId = target.seatId;
    const rebind = (list) => {
      if (!Array.isArray(list)) return;
      for (const p of list) {
        if (p && p.seatId === oldSeatId) p.seatId = newSeatId;
      }
    };
    rebind(engine.players);
    rebind(this.lobbyPlayers);
    rebind(this.app?.currentMatchConfig?.players);
    // Undo/Redo-Stände enthalten die alte Sitz-ID ebenfalls
    const patchSnapshots = (stack) => {
      if (!Array.isArray(stack)) return;
      for (let i = 0; i < stack.length; i++) {
        if (typeof stack[i] === 'string' && stack[i].includes(oldSeatId)) {
          stack[i] = stack[i].split(JSON.stringify(oldSeatId)).join(JSON.stringify(newSeatId));
        }
      }
    };
    patchSnapshots(engine.historyStack);
    patchSnapshots(engine.redoStack);
    return true;
  }

  /**
   * HOST: Darf diese Verbindung die Sitz-ID beanspruchen?
   * Nein, wenn es der Sitz des Hosts ist, die Verbindung schon einen anderen Sitz hat
   * oder der Sitz bereits mit einem anderen Schlüssel beansprucht wurde. Mit dem richtigen
   * Schlüssel klappt die Rückkehr auch, solange die alte Verbindung noch nicht getrennt ist.
   */
  mayClaimSeat(seatId, seatSecret, conn) {
    if (!seatId || seatId === this.localSeatId) return false;
    const own = conn ? this.clientConns.get(conn.peer) : null;
    if (own && own.seatId && own.seatId !== seatId) return false;
    const secret = typeof seatSecret === 'string' ? seatSecret : '';
    const known = this.seatSecrets.get(seatId);
    if (known !== undefined && known !== secret) return false;
    this.seatSecrets.set(seatId, secret);
    return true;
  }

  /**
   * HOST: Sitz des Absenders. Bei WebRTC gilt nur der Sitz, den die Verbindung per HELLO
   * gebunden hat; die mitgeschickte senderSeatId könnte gefälscht sein.
   */
  resolveSenderSeat(msg, conn) {
    if (conn) return this.clientConns.get(conn.peer)?.seatId || null;
    return msg.senderSeatId || null;
  }

  /**
   * Prüft auf Host-Seite, ob ein eingehender Peer-Befehl berechtigt ist.
   */
  canPeerAct(senderSeatId, engine = this.app?.engine) {
    if (!engine || engine.isMatchOver) return false;
    const current = engine.getCurrentPlayer();
    if (!current || current.isBot) return false;
    if (this.roomType === 'REMOTE') return true;
    return current.seatId === senderSeatId;
  }

  /* ==========================================================================
     HOST: Raum erstellen
     ========================================================================== */
  async hostRoom(roomType = 'REMOTE', hostProfile = {}) {
    this.leaveRoom(true);
    this.isManualLeave = false;
    this.role = 'HOST';
    this.roomType = roomType === 'ONLINE' ? 'ONLINE' : 'REMOTE';
    this.roomCode = RoomSyncManager.generateRoomCode(6);
    this.isMatchStarted = this.roomType === 'REMOTE';

    this.lobbyPlayers = [
      {
        seatId: this.localSeatId,
        id: hostProfile.id || 'online_host',
        name: hostProfile.name || 'Host (Spieler 1)',
        avatar: hostProfile.avatar || '🎯',
        color: hostProfile.color || '#00f0ff',
        favDouble: hostProfile.favDouble || 'D20',
        isHost: true,
        isBot: false
      }
    ];

    this.setupBroadcastChannel(this.roomCode);
    await this.acquireWakeLock();

    const PeerClass = typeof window !== 'undefined' ? window.Peer : null;
    if (!PeerClass) {
      this.notifyState();
      return { roomCode: this.roomCode, offlineLocalOnly: true };
    }

    const peerId = RoomSyncManager.buildPeerIdForRoom(this.roomCode);
    const iceConfig = await resolveIceConfig();

    return new Promise((resolve, reject) => {
      let settled = false;
      try {
        this.peer = new PeerClass(peerId, { config: iceConfig });
      } catch (err) {
        reject(new Error(`WebRTC-Initialisierung fehlgeschlagen: ${err.message}`, { cause: err }));
        return;
      }

      this.peer.on('open', () => {
        settled = true;
        this.notifyState();
        resolve({ roomCode: this.roomCode });
      });

      this.peer.on('connection', (conn) => {
        this.handleIncomingClientConnection(conn);
      });

      this.peer.on('call', (call) => {
        this.handleIncomingMediaCall(call);
      });

      this.peer.on('disconnected', () => {
        if (!this.isManualLeave && this.peer && !this.peer.destroyed) {
          try { this.peer.reconnect(); } catch {}
        }
      });

      this.peer.on('error', (err) => {
        if (!settled && err?.type === 'unavailable-id') {
          // Kollision beim Code -> neuen Code würfeln
          settled = true;
          this.hostRoom(roomType, hostProfile).then(resolve).catch(reject);
          return;
        }
        if (!settled) {
          settled = true;
          reject(new Error(describePeerError(err, this.roomCode), { cause: err }));
          return;
        }
        console.warn('PeerJS Host Warnung:', err);
        this.notifyState();
      });
    });
  }

  handleIncomingClientConnection(conn) {
    conn.on('open', () => {
      this.clientConns.set(conn.peer, {
        conn,
        seatId: null,
        name: 'Verbundenes Gerät'
      });

      // Kamera wird erst nach erfolgreichem HELLO geteilt (siehe handleMessageOnHost),
      // damit ein unbekanntes Gerät mit erratenem Raumcode kein Bild bekommt.
      this.notifyState();
    });

    conn.on('data', (msg) => {
      this.handleMessageOnHost(msg, conn);
    });

    const cleanup = () => {
      const entry = this.clientConns.get(conn.peer);
      this.clientConns.delete(conn.peer);
      if (entry && entry.seatId && this.roomType === 'ONLINE' && !this.isMatchStarted) {
        this.lobbyPlayers = this.lobbyPlayers.filter(p => p.seatId !== entry.seatId);
        this.broadcastToClients({
          type: 'LOBBY_UPDATE',
          roomCode: this.roomCode,
          roomType: this.roomType,
          lobbyPlayers: this.lobbyPlayers,
          isMatchStarted: this.isMatchStarted
        });
      }
      this.notifyState();
    };

    conn.on('close', cleanup);
    conn.on('error', cleanup);
  }

  /* ==========================================================================
     CLIENT: Bestehendem Raum per Code / QR-Link beitreten
     ========================================================================== */
  async joinRoom(rawCode, preferredType = 'REMOTE', guestProfile = {}) {
    const code = RoomSyncManager.normalizeRoomCode(rawCode);
    if (!code || code.length < 4) {
      throw new Error('Bitte einen gültigen Raum-Code eingeben.');
    }

    this.leaveRoom(true);
    this.isManualLeave = false;
    this.role = 'CLIENT';
    this.roomCode = code;
    this.roomType = preferredType === 'ONLINE' ? 'ONLINE' : 'REMOTE';
    this.guestProfile = {
      seatId: this.localSeatId,
      id: guestProfile.id || ('online_' + this.localSeatId),
      name: guestProfile.name || 'Gast-Spieler',
      avatar: guestProfile.avatar || '🦅',
      color: guestProfile.color || '#ff2a70',
      favDouble: guestProfile.favDouble || 'D16'
    };

    this.setupBroadcastChannel(this.roomCode);
    await this.acquireWakeLock();

    const PeerClass = typeof window !== 'undefined' ? window.Peer : null;
    if (!PeerClass) {
      // Fallback über lokalen BroadcastChannel (gleicher Browser)
      this.sendViaBroadcastChannel({
        type: 'HELLO',
        seatId: this.localSeatId,
        seatSecret: this.localSeatSecret,
        playerProfile: this.guestProfile
      });
      this.notifyState();
      return { roomCode: this.roomCode, localBroadcastOnly: true };
    }

    try {
      return await this.connectClientToHostPeer();
    } catch (err) {
      // Fehlgeschlagenen Beitritt vollständig aufräumen – sonst bleibt die App im
      // Zustand „verbunden“ hängen und versucht im Hintergrund endlos neu zu verbinden.
      this.leaveRoom(true);
      throw err;
    }
  }

  async connectClientToHostPeer() {
    const PeerClass = window.Peer;
    const hostPeerId = RoomSyncManager.buildPeerIdForRoom(this.roomCode);
    const iceConfig = await resolveIceConfig();

    return new Promise((resolve, reject) => {
      let settled = false;
      let signalingOpen = false;
      const fail = (message, cause) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        reject(new Error(message, cause ? { cause } : undefined));
      };
      const natMessage = 'Direkte Verbindung zum Gastgeber nicht möglich – vermutlich blockiert das Netzwerk (Mobilfunk, Firmen- oder Hotel-WLAN). Probiert es im selben WLAN oder richtet einen TURN-Server ein (siehe README).';
      const timeoutId = setTimeout(() => {
        fail(signalingOpen
          ? natMessage
          : 'Der Verbindungs-Server antwortet nicht. Bitte Internetverbindung prüfen und erneut versuchen.');
      }, JOIN_TIMEOUT_MS);

      try {
        this.peer = new PeerClass({ config: iceConfig });
      } catch (err) {
        fail(`WebRTC-Fehler: ${err.message}`, err);
        return;
      }

      this.peer.on('open', () => {
        signalingOpen = true;
        const conn = this.peer.connect(hostPeerId, { reliable: true });
        this.hostConn = conn;

        // ICE-Fehler früh erkennen statt erst nach dem Timeout
        const watchIce = () => {
          const pc = conn.peerConnection;
          if (!pc) return false;
          pc.addEventListener('iceconnectionstatechange', () => {
            if (!settled && pc.iceConnectionState === 'failed') fail(natMessage);
          });
          return true;
        };
        if (!watchIce()) setTimeout(watchIce, 0);

        conn.on('open', () => {
          if (settled) return;
          clearTimeout(timeoutId);
          settled = true;

          conn.send({
            type: 'HELLO',
            seatId: this.localSeatId,
            seatSecret: this.localSeatSecret,
            playerProfile: this.guestProfile
          });

          if (this.localStream) {
            this.callPeerWithCamera(hostPeerId);
          }

          this.notifyState();
          resolve({ roomCode: this.roomCode });
        });

        conn.on('data', (msg) => {
          this.handleMessageOnClient(msg);
        });

        conn.on('close', () => {
          this.notifyState();
          if (!this.isManualLeave) {
            this.scheduleClientReconnect();
          }
        });

        conn.on('error', (err) => {
          console.warn('Verbindungsfehler zum Host:', err);
          if (!settled) {
            fail(err?.type === 'negotiation-failed' ? natMessage : describePeerError(err, this.roomCode), err);
            return;
          }
          this.notifyState();
        });
      });

      this.peer.on('call', (call) => {
        this.handleIncomingMediaCall(call);
      });

      this.peer.on('error', (err) => {
        if (!settled) {
          fail(describePeerError(err, this.roomCode), err);
          return;
        }
        if (!this.isManualLeave) {
          this.scheduleClientReconnect();
        }
      });
    });
  }

  scheduleClientReconnect() {
    if (this.isManualLeave || this.role !== 'CLIENT' || !this.roomCode) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      if (this.isManualLeave || this.role !== 'CLIENT') return;
      if (this.hostConn && this.hostConn.open) return;

      try {
        if (this.peer && !this.peer.destroyed) {
          this.peer.destroy();
        }
      } catch {}
      this.peer = null;
      this.hostConn = null;

      this.connectClientToHostPeer()
        .then(() => {
          if (this.app) {
            this.app.showToast('🔄 Verbindung zum Raum automatisch wiederhergestellt!', 'toast-info');
          }
        })
        .catch(() => {
          // Weiter versuchen solange Tab aktiv
          if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
            this.scheduleClientReconnect();
          }
        });
    }, 2200);
  }

  /* ==========================================================================
     Nachrichten-Protokoll (Host <-> Client + BroadcastChannel)
     ========================================================================== */
  setupBroadcastChannel(code) {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.broadcastChannel = new BroadcastChannel(`dartsmaster_bc_${code}`);
      this.broadcastChannel.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg._senderSeat === this.localSeatId) return;
        if (this.role === 'HOST') {
          this.handleMessageOnHost(msg, null);
        } else if (this.role === 'CLIENT') {
          this.handleMessageOnClient(msg);
        }
      };
    } catch {}
  }

  sendViaBroadcastChannel(msg) {
    if (!this.broadcastChannel) return;
    try {
      this.broadcastChannel.postMessage({ ...msg, _senderSeat: this.localSeatId });
    } catch {}
  }

  stampMessage(msg) {
    if (msg && msg._msgId) return msg;
    this.outgoingMsgCounter += 1;
    return { ...msg, _msgId: `${this.localSeatId}:${this.outgoingMsgCounter}` };
  }

  /** true, wenn die Nachricht schon einmal verarbeitet wurde (Duplikat). */
  isDuplicateMessage(msg) {
    const id = msg && typeof msg._msgId === 'string' ? msg._msgId : null;
    if (!id) return false;
    if (this.seenMsgIds.has(id)) return true;
    this.seenMsgIds.add(id);
    this.seenMsgOrder.push(id);
    if (this.seenMsgOrder.length > 500) {
      this.seenMsgIds.delete(this.seenMsgOrder.shift());
    }
    return false;
  }

  broadcastToClients(msg) {
    if (this.role !== 'HOST') return;
    msg = this.stampMessage(msg);
    for (const { conn } of this.clientConns.values()) {
      if (conn && conn.open) {
        try { conn.send(msg); } catch {}
      }
    }
    this.sendViaBroadcastChannel(msg);
  }

  sendToHost(msg) {
    if (this.role !== 'CLIENT') return false;
    const payload = this.stampMessage({ ...msg, senderSeatId: this.localSeatId });
    let sent = false;
    if (this.hostConn && this.hostConn.open) {
      try {
        this.hostConn.send(payload);
        sent = true;
      } catch {}
    }
    this.sendViaBroadcastChannel(payload);
    return sent || !!this.broadcastChannel;
  }

  handleMessageOnHost(msg, conn) {
    if (!msg || typeof msg !== 'object') return;
    // Daten von fremden Geräten nie ungeprüft in die Oberfläche lassen (XSS-Schutz)
    msg = sanitizePeerMessage(msg);
    if (this.isDuplicateMessage(msg)) return;

    if (msg.type === 'HELLO') {
      const prof = msg.playerProfile || {};
      const seatId = msg.seatId || prof.seatId || ('seat_' + Date.now());
      if (!this.mayClaimSeat(seatId, msg.seatSecret, conn)) {
        console.warn('HELLO mit fremder Sitz-ID abgelehnt:', seatId);
        return;
      }
      const isFirstHello = !!conn && this.clientConns.has(conn.peer) && !this.clientConns.get(conn.peer).seatId;

      // Mitspieler kommt mit neuer Sitz-ID zurück (Tab neu geöffnet, App vom System beendet):
      // seinen alten Platz im laufenden Match wieder freigeben, sonst kann er nichts mehr eingeben.
      if (this.roomType === 'ONLINE' && this.isMatchStarted) {
        if (this.rebindReturningSeat(seatId, prof.name, conn) && this.app) {
          this.app.showToast(`🔄 ${prof.name || 'Mitspieler'} ist zurück und kann wieder werfen.`, 'toast-info');
        }
      }

      if (conn && this.clientConns.has(conn.peer)) {
        const entry = this.clientConns.get(conn.peer);
        entry.seatId = seatId;
        entry.name = prof.name || 'Mitspieler';
        // Teilt der Host schon seine Kamera, bekommt der jetzt bekannte Mitspieler sie auch
        if (isFirstHello && this.localStream && this.peer) {
          this.callPeerWithCamera(conn.peer);
        }
      }

      if (this.roomType === 'ONLINE') {
        const existingIdx = this.lobbyPlayers.findIndex(p => p.seatId === seatId);
        const palette = ['#ff2a70', '#ffcc00', '#00e676', '#a855f7', '#38bdf8', '#fb923c'];
        const assignedColor = safeColor(prof.color, palette[this.lobbyPlayers.length % palette.length]);
        const playerObj = {
          seatId,
          id: prof.id || ('online_' + seatId),
          name: prof.name || `Spieler ${this.lobbyPlayers.length + 1}`,
          avatar: prof.avatar || '🦅',
          color: assignedColor,
          favDouble: prof.favDouble || 'D16',
          isHost: false,
          isBot: false
        };

        if (existingIdx >= 0) {
          this.lobbyPlayers[existingIdx] = playerObj;
        } else if (this.lobbyPlayers.length < 8) {
          this.lobbyPlayers.push(playerObj);
          if (this.app) {
            this.app.showToast(`👋 ${playerObj.name} ist der Online-Lobby beigetreten!`, 'toast-info');
          }
        }

        this.broadcastToClients({
          type: 'LOBBY_UPDATE',
          roomCode: this.roomCode,
          roomType: this.roomType,
          lobbyPlayers: this.lobbyPlayers,
          isMatchStarted: this.isMatchStarted
        });
      } else if (this.app) {
        this.app.showToast(`📱 Fernbedienung gekoppelt!`, 'toast-info');
      }

      // Sofort aktuellen Match-Zustand an den verbundenen Client senden
      if (this.isMatchStarted || this.roomType === 'REMOTE') {
        this.pushFullStateToClients();
      }
      this.notifyState();
      return;
    }

    if (msg.type === 'REQUEST_SYNC') {
      this.pushFullStateToClients();
      return;
    }

    if (msg.type === 'REACTION') {
      if (this.app) {
        this.app.displayIncomingReaction(msg.senderName, msg.emoji, msg.text);
      }
      this.broadcastToClients(msg);
      return;
    }

    if (msg.type === 'PLAYER_ACTION') {
      const senderSeat = this.resolveSenderSeat(msg, conn);
      if (!this.canPeerAct(senderSeat)) {
        return;
      }
      if (this.app) {
        this.app.executeAuthoritativeRemoteAction(msg.action, msg.payload);
      }
    }
  }

  handleMessageOnClient(msg) {
    if (!msg || typeof msg !== 'object') return;
    // Auch Daten vom Host werden vor der Anzeige entschärft (XSS-Schutz)
    msg = sanitizePeerMessage(msg);
    if (this.isDuplicateMessage(msg)) return;

    if (msg.type === 'LOBBY_UPDATE') {
      this.roomType = msg.roomType || this.roomType;
      this.lobbyPlayers = msg.lobbyPlayers || [];
      this.isMatchStarted = !!msg.isMatchStarted;
      this.applyClientModeDefaults();
      this.notifyState();
      return;
    }

    if (msg.type === 'FULL_SYNC' || msg.type === 'STATE_UPDATE') {
      if (msg.roomType && msg.roomType !== this.roomType) {
        this.roomType = msg.roomType;
      }
      this.isMatchStarted = true;
      this.applyClientModeDefaults();
      if (this.app) {
        this.app.applyAuthoritativeSyncFromHost(msg);
      }
      this.notifyState();
      return;
    }

    if (msg.type === 'LIVE_EVENT') {
      if (this.app) {
        this.app.playRemoteLiveEvent(msg.eventType, msg.payload);
      }
      return;
    }

    if (msg.type === 'REACTION') {
      if (this.app) {
        this.app.displayIncomingReaction(msg.senderName, msg.emoji, msg.text);
      }
      return;
    }

    if (msg.type === 'ROOM_CLOSED') {
      if (this.app) {
        this.app.showToast('📡 Der Host hat den Live-Raum beendet.', 'toast-info');
      }
      this.leaveRoom(true);
    }
  }

  applyClientModeDefaults() {
    if (!this.app) return;
    if (this.roomType === 'REMOTE' && !this.savedAudioPrefs) {
      // Echo-Schutz: Smartphone-Remote beim Koppeln standardmäßig stummschalten
      this.savedAudioPrefs = {
        soundEnabled: this.app.caller.soundEnabled,
        speechEnabled: this.app.caller.speechEnabled
      };
      this.setRemoteMute(true);
      document.body.classList.add('remote-pad-mode');
    } else if (this.roomType === 'ONLINE') {
      document.body.classList.remove('remote-pad-mode');
      if (this.savedAudioPrefs) {
        this.app.caller.soundEnabled = this.savedAudioPrefs.soundEnabled;
        this.app.caller.speechEnabled = this.savedAudioPrefs.speechEnabled;
        this.savedAudioPrefs = null;
        this.remoteMuted = false;
      }
    }
  }

  setRemoteMute(muted) {
    this.remoteMuted = !!muted;
    if (!this.app) return;
    if (this.remoteMuted) {
      this.app.caller.soundEnabled = false;
      this.app.caller.speechEnabled = false;
    } else {
      this.app.caller.soundEnabled = true;
      this.app.caller.speechEnabled = true;
      this.app.caller.ensureAudioResumed();
    }
    this.notifyState();
  }

  pushFullStateToClients() {
    if (this.role !== 'HOST' || !this.app || !this.app.engine) return;
    const snapshot = this.app.engine.createSnapshot();
    this.broadcastToClients({
      type: 'FULL_SYNC',
      roomCode: this.roomCode,
      roomType: this.roomType,
      matchId: this.app.currentMatchId,
      matchStartTime: this.app.currentMatchStartTime,
      gameMode: this.app.engine.gameMode,
      gameConfig: this.app.currentMatchConfig || { gameMode: this.app.engine.gameMode },
      canUndo: Array.isArray(this.app.engine.historyStack) && this.app.engine.historyStack.length > 0,
      canRedo: Array.isArray(this.app.engine.redoStack) && this.app.engine.redoStack.length > 0,
      snapshot
    });
  }

  broadcastLiveEvent(eventType, payload = {}) {
    if (this.role !== 'HOST') return;
    this.broadcastToClients({
      type: 'LIVE_EVENT',
      eventType,
      payload
    });
  }

  sendReaction(emoji, text) {
    if (!this.isActive()) return;
    const localName = this.role === 'HOST'
      ? (this.lobbyPlayers[0]?.name || 'Host')
      : (this.guestProfile?.name || 'Mitspieler');

    const msg = {
      type: 'REACTION',
      senderName: localName,
      emoji,
      text
    };

    if (this.role === 'HOST') {
      if (this.app) this.app.displayIncomingReaction(localName, emoji, text);
      this.broadcastToClients(msg);
    } else {
      this.sendToHost(msg);
    }
  }

  addBotToOnlineLobby(avg = 65) {
    if (this.role !== 'HOST' || this.roomType !== 'ONLINE' || this.lobbyPlayers.length >= 8) return;
    const botNum = this.lobbyPlayers.filter(p => p.isBot).length + 1;
    this.lobbyPlayers.push({
      seatId: null,
      id: `online_bot_${botNum}_${Date.now()}`,
      name: `DartBot ${botNum} (Avg ${avg})`,
      avatar: '🤖',
      color: '#ffb300',
      isHost: false,
      isBot: true,
      botAverage: avg
    });
    this.broadcastToClients({
      type: 'LOBBY_UPDATE',
      roomCode: this.roomCode,
      roomType: this.roomType,
      lobbyPlayers: this.lobbyPlayers,
      isMatchStarted: this.isMatchStarted
    });
    this.notifyState();
  }

  /* ==========================================================================
     Optionale WebRTC Live-Dartboard-Kamera (Video-only MediaStream, kein Mikrofon)
     ========================================================================== */
  async toggleCamera() {
    if (this.localStream) {
      this.stopCamera();
      return false;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Kamera-Zugriff wird auf diesem Gerät/Browser nicht unterstützt (HTTPS erforderlich).');
    }

    this.localStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 640 },
        height: { ideal: 480 }
      },
      audio: false
    });

    // Bestehende Peers sofort mit dem Video-Stream anrufen
    if (this.peer && !this.peer.destroyed) {
      if (this.role === 'HOST') {
        for (const [peerId, entry] of this.clientConns) {
          if (entry.seatId) this.callPeerWithCamera(peerId);
        }
      } else if (this.role === 'CLIENT') {
        const hostPeerId = RoomSyncManager.buildPeerIdForRoom(this.roomCode);
        this.callPeerWithCamera(hostPeerId);
      }
    }

    this.notifyStreams();
    this.notifyState();
    return true;
  }

  callPeerWithCamera(remotePeerId) {
    if (!this.peer || !this.localStream || !remotePeerId) return;
    try {
      const call = this.peer.call(remotePeerId, this.localStream);
      if (call) {
        this.bindMediaCallEvents(call);
      }
    } catch (err) {
      console.warn('Kamera-Anruf fehlgeschlagen:', err);
    }
  }

  /**
   * Nimmt nur Kamera-Anrufe von bekannten Gegenstellen an: als Host von Mitspielern,
   * die verbunden sind und sich per HELLO vorgestellt haben, als Client nur vom Host.
   */
  isTrustedCaller(peerId) {
    if (!peerId) return false;
    if (this.role === 'HOST') return !!this.clientConns.get(peerId)?.seatId;
    if (this.role === 'CLIENT') return peerId === RoomSyncManager.buildPeerIdForRoom(this.roomCode);
    return false;
  }

  handleIncomingMediaCall(call) {
    if (!this.isTrustedCaller(call?.peer)) {
      console.warn('Kamera-Anruf von unbekanntem Gerät abgelehnt:', call?.peer);
      try { call?.close(); } catch {}
      return;
    }
    try {
      // Antworte mit eigenem Video-Stream falls aktiv, sonst rein empfangend
      call.answer(this.localStream || undefined);
      this.bindMediaCallEvents(call);
    } catch (err) {
      console.warn('Eingehender Kamera-Stream konnte nicht angenommen werden:', err);
    }
  }

  bindMediaCallEvents(call) {
    this.mediaCalls.set(call.peer, call);
    call.on('stream', (remoteStream) => {
      this.remoteStreams.set(call.peer, remoteStream);
      this.notifyStreams();
    });
    const cleanup = () => {
      this.remoteStreams.delete(call.peer);
      this.mediaCalls.delete(call.peer);
      this.notifyStreams();
    };
    call.on('close', cleanup);
    call.on('error', cleanup);
  }

  stopCamera() {
    if (this.localStream) {
      this.localStream.getTracks().forEach(t => t.stop());
      this.localStream = null;
    }
    for (const call of this.mediaCalls.values()) {
      try { call.close(); } catch {}
    }
    this.mediaCalls.clear();
    this.notifyStreams();
    this.notifyState();
  }

  /* ==========================================================================
     Standby Wake-Lock, Auto-Resync & Aufräumen
     ========================================================================== */
  async acquireWakeLock() {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    try {
      if (!this.wakeLock) {
        this.wakeLock = await navigator.wakeLock.request('screen');
        this.wakeLock.addEventListener('release', () => {
          this.wakeLock = null;
        });
      }
    } catch {
      // Ignorieren falls Akku-Sparmodus aktiv
    }
  }

  releaseWakeLock() {
    if (this.wakeLock) {
      try { this.wakeLock.release(); } catch {}
      this.wakeLock = null;
    }
  }

  bindLifecycleEvents() {
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.isActive()) {
        this.acquireWakeLock();

        if (this.role === 'CLIENT') {
          if (this.hostConn && this.hostConn.open) {
            this.sendToHost({ type: 'REQUEST_SYNC' });
          } else {
            this.scheduleClientReconnect();
          }
        } else if (this.role === 'HOST' && this.peer && this.peer.disconnected && !this.peer.destroyed) {
          try { this.peer.reconnect(); } catch {}
        }
      }
    });
  }

  leaveRoom(silent = false) {
    this.isManualLeave = true;
    clearTimeout(this.reconnectTimer);

    if (this.role === 'HOST' && !silent) {
      this.broadcastToClients({ type: 'ROOM_CLOSED' });
    }

    this.stopCamera();
    this.remoteStreams.clear();
    this.notifyStreams();

    if (this.hostConn) {
      try { this.hostConn.close(); } catch {}
      this.hostConn = null;
    }
    for (const { conn } of this.clientConns.values()) {
      try { conn.close(); } catch {}
    }
    this.clientConns.clear();
    this.seatSecrets.clear();

    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }

    if (this.broadcastChannel) {
      try { this.broadcastChannel.close(); } catch {}
      this.broadcastChannel = null;
    }

    this.releaseWakeLock();

    if (this.savedAudioPrefs && this.app) {
      this.app.caller.soundEnabled = this.savedAudioPrefs.soundEnabled;
      this.app.caller.speechEnabled = this.savedAudioPrefs.speechEnabled;
      this.savedAudioPrefs = null;
    }
    this.remoteMuted = false;

    if (typeof document !== 'undefined') {
      document.body.classList.remove('remote-pad-mode', 'tv-spectator-mode');
    }

    this.role = 'NONE';
    this.roomCode = null;
    this.lobbyPlayers = [];
    this.isMatchStarted = false;

    this.notifyState();
  }

  notifyState() {
    if (this.onRoomStateChange) {
      this.onRoomStateChange();
    }
  }

  notifyStreams() {
    if (this.onRemoteStreamChange) {
      this.onRemoteStreamChange(this.localStream, Array.from(this.remoteStreams.values()));
    }
  }
}
