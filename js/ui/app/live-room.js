/**
 * DartsApp – Live-Raum-UI: TV-Fernbedienung, Online-Duell, Lobby, Remote-Aktionen & Reaktionen.
 * Wird in js/ui/app.js per installMixins() auf DartsApp.prototype gemischt;
 * `this` ist immer die DartsApp-Instanz.
 */

import { getJdcShirtRank } from '../../engine/darts-math.js';
import { db } from '../../storage/db.js';
import { RoomSyncManager } from '../../net/room-sync.js';
import { generateQrSvgString } from '../../net/qr-svg.js';
import { safeColor } from '../../util/html.js';
import { validateRemoteAction, sanitizeImportedMatch } from '../../util/validate.js';

export class LiveRoomMixin {
  initLiveRoomUI() {
    this.roomSync.onRoomStateChange = () => {
      this.renderLiveRoomUI();
      this.updateUI(true);
    };

    this.roomSync.onRemoteStreamChange = (localStream, remoteStreams) => {
      const widget = document.getElementById('camera-pip-widget');
      const localVid = document.getElementById('local-board-video');
      const remoteVid = document.getElementById('remote-board-video');
      const placeholder = document.getElementById('camera-pip-placeholder');
      const camBtn = document.getElementById('btn-toggle-board-cam');

      if (camBtn) {
        const camLbl = camBtn.querySelector('.btn-text');
        if (camLbl) camLbl.textContent = localStream ? 'Kamera aktiv' : 'Kamera';
        camBtn.classList.toggle('btn-primary', !!localStream);
      }

      const hasAny = !!localStream || (remoteStreams && remoteStreams.length > 0);
      if (!widget) return;

      if (!hasAny) {
        widget.hidden = true;
        if (localVid) localVid.srcObject = null;
        if (remoteVid) remoteVid.srcObject = null;
        return;
      }

      widget.hidden = false;
      if (localVid) {
        localVid.srcObject = localStream || null;
        localVid.style.display = localStream ? 'block' : 'none';
      }
      if (remoteVid) {
        const firstRemote = remoteStreams && remoteStreams.length > 0 ? remoteStreams[0] : null;
        remoteVid.srcObject = firstRemote;
        if (placeholder) {
          placeholder.style.display = firstRemote ? 'none' : 'flex';
        }
      }
    };

    // Raum erstellen (TV + Remote vs. Online-Duell)
    const btnCreateRemote = document.getElementById('btn-create-remote-room');
    if (btnCreateRemote) {
      btnCreateRemote.addEventListener('click', async () => {
        btnCreateRemote.disabled = true;
        try {
          await this.roomSync.hostRoom('REMOTE');
          this.renderLiveRoomUI();
          this.showToast(`📺 TV-Raum ${this.roomSync.roomCode} bereit! Scanne jetzt den QR-Code.`, 'toast-info');
        } catch (err) {
          this.showToast(err.message || 'Raum konnte nicht gestartet werden.', 'toast-bust');
        } finally {
          btnCreateRemote.disabled = false;
        }
      });
    }

    const btnCreateOnline = document.getElementById('btn-create-online-room');
    if (btnCreateOnline) {
      btnCreateOnline.addEventListener('click', async () => {
        btnCreateOnline.disabled = true;
        try {
          const players = await db.getPlayers();
          const human = players.find(p => !p.isBot) || { name: 'Host (Spieler 1)', avatar: '🎯', color: '#00f0ff', favoriteDouble: 'D20' };
          await this.roomSync.hostRoom('ONLINE', {
            id: human.id,
            name: human.name,
            avatar: human.avatar,
            color: human.color,
            favDouble: human.favoriteDouble
          });
          this.renderLiveRoomUI();
          this.showToast(`🌍 Online-Lobby ${this.roomSync.roomCode} eröffnet!`, 'toast-info');
        } catch (err) {
          this.showToast(err.message || 'Online-Raum konnte nicht erstellt werden.', 'toast-bust');
        } finally {
          btnCreateOnline.disabled = false;
        }
      });
    }

    // Raum per Code beitreten
    const joinForm = document.getElementById('form-join-room');
    if (joinForm) {
      joinForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nameVal = document.getElementById('join-player-name')?.value.trim() || 'Gast';
        const codeVal = document.getElementById('join-room-code')?.value.trim() || '';
        const typeVal = document.getElementById('join-room-type')?.value || 'ONLINE';
        const submitBtn = document.getElementById('btn-submit-join-room');
        const errorBox = document.getElementById('join-room-error');
        if (errorBox) { errorBox.hidden = true; errorBox.textContent = ''; }
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.dataset.label = submitBtn.dataset.label || submitBtn.innerHTML;
          submitBtn.textContent = 'Verbinde …';
        }

        try {
          await this.roomSync.joinRoom(codeVal, typeVal, {
            name: nameVal,
            avatar: typeVal === 'REMOTE' ? '📱' : '🦅'
          });
          this.renderLiveRoomUI();
          if (typeVal === 'REMOTE') {
            this.closeModals();
            this.showToast(`📱 Als Oche-Fernbedienung mit Raum ${this.roomSync.roomCode} verbunden!`, 'toast-win');
          } else {
            this.showToast(`🌍 Mit Online-Lobby ${this.roomSync.roomCode} verbunden!`, 'toast-win');
          }
        } catch (err) {
          this.renderLiveRoomUI();
          const message = err.message || 'Beitritt fehlgeschlagen.';
          if (errorBox) {
            errorBox.textContent = message;
            errorBox.hidden = false;
            errorBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          } else {
            this.showToast(message, 'toast-bust');
          }
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            if (submitBtn.dataset.label) submitBtn.innerHTML = submitBtn.dataset.label;
          }
        }
      });
    }

    // Native Share Sheet (Mobile / Safari / Chrome)
    const btnNativeShare = document.getElementById('btn-native-share-room');
    if (btnNativeShare) {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        btnNativeShare.hidden = false;
        btnNativeShare.addEventListener('click', async () => {
          try {
            await navigator.share({
              title: `🎯 Darts Master – Raum ${this.roomSync.roomCode}`,
              text: this.roomSync.roomType === 'REMOTE'
                ? 'Öffne den Link als Smartphone-Fernbedienung:'
                : 'Tritt meinem Darts Master Online-Match bei:',
              url: this.roomSync.getShareUrl()
            });
          } catch {}
        });
      }
    }

    // Online-Lobby Aktionen (Bot hinzufügen & Match konfigurieren)
    const btnLobbyBot = document.getElementById('btn-lobby-add-bot');
    if (btnLobbyBot) {
      btnLobbyBot.addEventListener('click', () => {
        this.roomSync.addBotToOnlineLobby(65);
      });
    }

    const btnStartOnline = document.getElementById('btn-start-online-match');
    if (btnStartOnline) {
      btnStartOnline.addEventListener('click', () => {
        this.prepareSetupWithOnlineLobby();
      });
    }

    // TV-Arena-Ansicht umschalten
    const toggleTvMode = () => {
      const active = document.body.classList.toggle('tv-spectator-mode');
      const btnBar = document.getElementById('btn-toggle-tv-arena');
      if (btnBar) {
        btnBar.innerHTML = active
          ? '<svg class="ico" aria-hidden="true"><use href="#i-keyboard"/></svg><span class="btn-text">Eingabe zeigen</span>'
          : '<svg class="ico" aria-hidden="true"><use href="#i-tv"/></svg><span class="btn-text">TV-Ansicht</span>';
        btnBar.classList.toggle('btn-primary', active);
      }
      this.closeModals();
    };

    document.getElementById('btn-toggle-tv-arena')?.addEventListener('click', toggleTvMode);
    document.getElementById('btn-enter-tv-spectator')?.addEventListener('click', toggleTvMode);

    // Remote Audio Mute Toggle
    const btnMute = document.getElementById('btn-toggle-remote-mute');
    if (btnMute) {
      btnMute.addEventListener('click', () => {
        this.roomSync.setRemoteMute(!this.roomSync.remoteMuted);
      });
    }

    // Board-Kamera Toggle
    const btnCam = document.getElementById('btn-toggle-board-cam');
    if (btnCam) {
      btnCam.addEventListener('click', async () => {
        try {
          const started = await this.roomSync.toggleCamera();
          this.showToast(
            started ? '📷 Board-Kamera gestartet (nur Video, ohne Ton).' : '📷 Board-Kamera beendet.',
            'toast-info'
          );
        } catch (err) {
          this.showToast(err.message || 'Kamera konnte nicht aktiviert werden.', 'toast-bust');
        }
      });
    }

    // Schnell-Reaktionen
    document.querySelectorAll('.reaction-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.roomSync.sendReaction(btn.dataset.emoji || '🎯', btn.dataset.text || '');
      });
    });

    // Raum-Info öffnen & Raum verlassen
    document.getElementById('btn-open-room-info')?.addEventListener('click', () => this.openLiveRoomModal());
    document.getElementById('btn-leave-room-quick')?.addEventListener('click', () => {
      this.roomSync.leaveRoom(false);
      this.showToast('Live-Raum getrennt.', 'toast-info');
    });
    document.getElementById('btn-leave-room-modal')?.addEventListener('click', () => {
      this.roomSync.leaveRoom(false);
      this.renderLiveRoomUI();
      this.showToast('Live-Raum geschlossen.', 'toast-info');
    });

    this.initCopyButtons();
    this.initDraggableCameraPip();
  }

  openLiveRoomModal() {
    this.renderLiveRoomUI();
    this.openModal('modal-live-room');
  }

  renderLiveRoomUI() {
    const active = this.roomSync.isActive();
    const headerBtn = document.getElementById('btn-live-room');
    const liveBar = document.getElementById('live-room-status-bar');
    const viewDisc = document.getElementById('room-view-disconnected');
    const viewConn = document.getElementById('room-view-connected');

    if (headerBtn) {
      headerBtn.classList.toggle('is-connected', active);
      const codeSpan = headerBtn.querySelector('.live-code');
      if (codeSpan) {
        codeSpan.textContent = active ? this.roomSync.roomCode : '';
        codeSpan.hidden = !active;
      }
      headerBtn.setAttribute('aria-label', active ? `Live-Raum ${this.roomSync.roomCode} aktiv` : 'Live und Online');
    }

    if (liveBar) {
      liveBar.hidden = !active;
      if (active) {
        const peerCount = this.roomSync.getConnectedPeerCount();
        const titleEl = document.getElementById('live-bar-title');
        const peersEl = document.getElementById('live-bar-peers');
        const tvBtn = document.getElementById('btn-toggle-tv-arena');
        const muteBtn = document.getElementById('btn-toggle-remote-mute');

        if (titleEl) {
          titleEl.textContent = this.roomSync.roomType === 'REMOTE'
            ? (this.roomSync.role === 'HOST' ? `TV-Scoreboard · ${this.roomSync.roomCode}` : `Fernbedienung · ${this.roomSync.roomCode}`)
            : `Online-Duell · ${this.roomSync.roomCode}`;
        }
        if (peersEl) {
          peersEl.textContent = this.roomSync.role === 'HOST'
            ? `${peerCount} Gerät${peerCount === 1 ? '' : 'e'} gekoppelt`
            : (peerCount > 0 ? 'Verbunden' : 'Verbinde …');
        }
        if (tvBtn) {
          tvBtn.hidden = !(this.roomSync.role === 'HOST' && this.roomSync.roomType === 'REMOTE');
        }
        if (muteBtn) {
          muteBtn.hidden = !(this.roomSync.role === 'CLIENT' && this.roomSync.roomType === 'REMOTE');
          muteBtn.innerHTML = this.roomSync.remoteMuted
            ? '<svg class="ico" aria-hidden="true"><use href="#i-volume-off"/></svg><span class="btn-text">Stumm</span>'
            : '<svg class="ico" aria-hidden="true"><use href="#i-volume"/></svg><span class="btn-text">Ton an</span>';
        }
      }
    }

    if (!viewDisc || !viewConn) return;
    viewDisc.hidden = active;
    viewConn.hidden = !active;
    if (!active) return;

    const shareUrl = this.roomSync.getShareUrl();
    const codeEl = document.getElementById('room-code-display');
    const urlInput = document.getElementById('room-share-url');
    const qrBox = document.getElementById('room-qr-container');
    const modeLbl = document.getElementById('active-room-mode-label');

    if (codeEl) codeEl.textContent = this.roomSync.roomCode;
    if (urlInput) urlInput.value = shareUrl;
    if (modeLbl) {
      modeLbl.textContent = this.roomSync.roomType === 'REMOTE' ? 'TV + Handy koppeln' : 'Online-Lobby';
    }
    if (qrBox && shareUrl) {
      try {
        qrBox.innerHTML = generateQrSvgString(shareUrl, { size: 185, margin: 3 });
      } catch (err) {
        qrBox.textContent = this.roomSync.roomCode;
      }
    }

    const isOnline = this.roomSync.roomType === 'ONLINE';
    const isHost = this.roomSync.role === 'HOST';
    const lobbySec = document.getElementById('online-lobby-section');
    const remoteHint = document.getElementById('remote-pairing-hint');
    const btnTvSpec = document.getElementById('btn-enter-tv-spectator');
    const btnStartOnline = document.getElementById('btn-start-online-match');
    const btnAddBot = document.getElementById('btn-lobby-add-bot');
    const lobbyList = document.getElementById('online-lobby-players-list');

    if (lobbySec) lobbySec.hidden = !isOnline;
    if (remoteHint) remoteHint.hidden = isOnline;
    if (btnTvSpec) btnTvSpec.hidden = !(isHost && !isOnline);
    if (btnStartOnline) btnStartOnline.hidden = !(isHost && isOnline);
    if (btnAddBot) btnAddBot.hidden = !(isHost && isOnline);

    if (isOnline && lobbyList) {
      const items = (this.roomSync.lobbyPlayers || []).map((lp) => {
        const div = document.createElement('div');
        div.className = 'lobby-player-item';
        const color = safeColor(lp.color, '#c8f560');
        div.style.setProperty('--player-accent', color);
        const selfTag = lp.seatId && lp.seatId === this.roomSync.localSeatId ? ' (Du)' : '';
        const roleTag = lp.isHost ? 'Host' : (lp.isBot ? 'Bot' : 'Online');
        const avatar = lp.isBot
          ? '<svg class="ico" aria-hidden="true"><use href="#i-bot"/></svg>'
          : (lp.avatar && lp.avatar !== '🎯' ? this.escapeHtmlText(lp.avatar) : this.escapeHtmlText(this.getPlayerInitials(lp.name)));
        div.innerHTML = `
          <span class="lobby-player-main"><span class="player-avatar" style="background:${color}">${avatar}</span><span>${this.escapeHtmlText(lp.name)}${selfTag}</span></span>
          <span class="badge leg-badge">${roleTag}</span>
        `;
        return div;
      });
      lobbyList.replaceChildren(...items);
    }
  }

  prepareSetupWithOnlineLobby() {
    this.fillSetupWithOnlineLobby(true);
    this.openModal('modal-setup');
  }

  /**
   * Trägt die Online-Lobby (inkl. Sitz-IDs) in die Spieler-Liste des Setup-Dialogs ein.
   * Ohne Sitz-ID gehört ein Spieler dem Host – dann könnte nur ein Gerät Darts eingeben.
   * Deshalb wird das auch beim normalen „Neues Spiel“ gemacht, solange ein Online-Raum
   * gehostet wird. Eine bereits passende Liste (gleiche Sitze) bleibt unverändert,
   * damit Anpassungen des Hosts nicht verloren gehen.
   * @param {boolean} force immer neu befüllen
   * @returns {boolean} true, wenn die Liste neu befüllt wurde
   */
  fillSetupWithOnlineLobby(force = false) {
    const rs = this.roomSync;
    if (!rs || rs.role !== 'HOST' || rs.roomType !== 'ONLINE') return false;
    const container = document.getElementById('setup-players-container');
    const lobby = rs.lobbyPlayers || [];
    if (!container || !lobby.length) return false;

    if (!force) {
      const lobbySeats = lobby.filter(lp => lp.seatId).map(lp => lp.seatId);
      const rowSeats = new Set(Array.from(container.children).map(r => r.dataset.seatId).filter(Boolean));
      const upToDate = lobbySeats.length === rowSeats.size && lobbySeats.every(id => rowSeats.has(id));
      if (upToDate) return false;
    }

    container.replaceChildren();
    lobby.forEach((lp) => {
      this.addSetupPlayerRow(lp.name, !!lp.isBot, lp.botAverage || 65);
      const row = container.lastElementChild;
      if (row) {
        row.dataset.seatId = lp.seatId || '';
        row.dataset.avatar = lp.avatar || '🎯';
        row.dataset.favDouble = lp.favDouble || '';
        const colorInput = row.querySelector('.player-color-input');
        if (colorInput && lp.color) colorInput.value = lp.color;
      }
    });
    return true;
  }

  checkUrlRoomInvite() {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      const roomParam = url.searchParams.get('room');
      const typeParam = (url.searchParams.get('type') || 'online').toUpperCase();
      if (!roomParam) return;

      // URL bereinigen, damit ein späterer Reload keinen ungewollten Neu-Beitritt erzwingt
      window.history.replaceState({}, '', url.pathname);

      if (typeParam === 'REMOTE') {
        this.roomSync.joinRoom(roomParam, 'REMOTE', { name: 'Oche-Remote', avatar: '📱' })
          .then(() => {
            this.renderLiveRoomUI();
            this.showToast(`📱 Automatisch als Fernbedienung mit Raum ${this.roomSync.roomCode} gekoppelt!`, 'toast-win');
          })
          .catch((err) => {
            this.showToast(err.message || 'Kopplung fehlgeschlagen.', 'toast-bust');
            this.openLiveRoomModal();
          });
      } else {
        const codeInput = document.getElementById('join-room-code');
        const typeSelect = document.getElementById('join-room-type');
        if (codeInput) codeInput.value = RoomSyncManager.normalizeRoomCode(roomParam);
        if (typeSelect) typeSelect.value = 'ONLINE';
        this.openLiveRoomModal();
        document.getElementById('join-player-name')?.focus();
      }
    } catch {}
  }

  executeAuthoritativeRemoteAction(rawAction, rawPayload = {}) {
    if (!this.engine) return;
    // Züge von Mitspielern nur innerhalb der Spielregeln annehmen (Feld, 0–180, 1–3 Darts)
    const valid = validateRemoteAction(rawAction, rawPayload);
    if (!valid) {
      console.warn('Ungültiger Spielzug vom Mitspieler verworfen:', rawAction, rawPayload);
      return;
    }
    const { action, payload } = valid;
    if (action === 'DART') {
      this.handleDartInput(payload.segmentCode, payload.coords || null, true);
    } else if (action === 'SUM') {
      this.submitSumScore(payload.score, true, payload.validDarts, payload.isCheckout);
    } else if (action === 'UNDO') {
      this.engine.undo();
    } else if (action === 'REDO') {
      this.engine.redo();
    }
  }

  applyAuthoritativeSyncFromHost(msg) {
    if (!msg || !msg.snapshot) return;

    const isNewMatch = !this.engine ||
      this.engine.gameMode !== msg.gameMode ||
      this.currentMatchId !== msg.matchId;

    if (isNewMatch) {
      const cfg = msg.gameConfig || { gameMode: msg.gameMode || 'X01' };
      this.currentMatchConfig = structuredClone(cfg);
      this.currentMatchId = msg.matchId || ('match_' + Date.now());
      this.currentMatchStartTime = msg.matchStartTime || Date.now();
      this.engine = this.createGameEngine(cfg);
      // Auf Client-Replikaten dürfen Bots niemals eigene lokale Timer starten (Host steuert Bots autoritativ!)
      this.engine.triggerBotIfActive = () => {};
      this.closeModals();
    }

    this.engine.restoreSnapshot(msg.snapshot);
    this.remoteCanUndo = !!msg.canUndo;
    this.remoteCanRedo = !!msg.canRedo;

    if (!this.canUseSumInput()) {
      this.switchInputMode('DARTS');
    }
    this.updateUI(true);
  }

  async playRemoteLiveEvent(eventType, payload = {}) {
    if (eventType === 'DART_THROW' && payload.dart) {
      this.caller.playDartHit(payload.dart);
      if (this.dartboard) {
        this.dartboard.addDartMarker(payload.dart.label, payload.index || 1);
      }
    } else if (eventType === 'TURN_END') {
      this.caller.announceTurn(payload.turnSum || 0, !!payload.bust, !!payload.checkout);
      if (this.dartboard) {
        setTimeout(() => this.dartboard.clearMarkers(), 800);
      }
    } else if (eventType === '180') {
      this.trigger180Overlay();
    } else if (eventType === 'TOAST' && payload.message) {
      this.showToast(payload.message, payload.extraClass || '');
    } else if (eventType === 'MATCH_WON' && payload.matchRecord) {
      const winner = this.engine?.players?.find(p => p.id === payload.winnerId) || this.engine?.players?.[0];
      if (winner) {
        if (this.engine.gameMode === 'JDC_CHALLENGE') {
          this.caller.announceJdcMatchWin(winner, getJdcShirtRank(winner.currentScore));
        } else {
          this.caller.announceMatchWin(winner);
        }
        this.showWinnerModal(winner);
      }

      // Im Online-Duell speichert auch jeder Mitspieler das Match + alle Würfe in seiner eigenen IndexedDB!
      if (this.roomSync && this.roomSync.roomType === 'ONLINE') {
        try {
          // Fremder Datensatz: nie ein vorhandenes Match überschreiben, Wurf-IDs neu vergeben
          const record = sanitizeImportedMatch(payload.matchRecord);
          if (record && !(await db.getMatchById(record.id))) {
            await db.saveMatch(record);
            if (Array.isArray(payload.matchDarts) && payload.matchDarts.length > 0) {
              const darts = payload.matchDarts
                .filter(d => d && typeof d === 'object' && d.matchId === record.id)
                .map(({ id, ...rest }) => rest);
              await db.saveDarts(darts);
            }
            this.showToast('Online-Match in deiner lokalen Statistik gespeichert 💾', 'toast-info');
          }
        } catch (err) {
          console.warn('Lokale Speicherung des Online-Matches fehlgeschlagen:', err);
        }
      }
    }
  }

  displayIncomingReaction(senderName, emoji, text) {
    if (!this.roomSync?.remoteMuted) {
      this.caller.playTone(880, 'sine', 0.08, 0.25);
    }
    this.showToast(`${emoji} ${senderName}: ${text}`, 'toast-win');
  }

  /* ==========================================================================
     Copy-Button mit Invoker Commands + Fallback & Screenreader-Live-Bubble
     ========================================================================== */
}
