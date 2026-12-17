/**
 * DartsApp – Rendering des Spiel-Screens: Kopfzeile, Spielerkarten, Cricket-Tafel, Aufnahme-Slots.
 * Wird in js/ui/app.js per installMixins() auf DartsApp.prototype gemischt;
 * `this` ist immer die DartsApp-Instanz.
 */

import { CRICKET_NUMBERS } from '../../engine/cricket-engine.js';
import { safeColor } from '../../util/html.js';
import { BOGEY_NUMBERS, getCheckoutRecommendation, getJdcShirtRank } from '../../engine/darts-math.js';

export class ScoreboardRenderMixin {
  updateUI(skipHostPush = false) {
    if (!this.engine) return;

    this.syncInputModeAvailability();

    // 1. Header Meta Info
    this.updateHeaderMeta();

    // 2. Modus-spezifische Banner
    this.updateModeBanners();

    // 3. Scoreboard Darstellung (Standard Cards vs Cricket Matrix)
    if (this.engine.gameMode === 'CRICKET') {
      document.getElementById('scoreboard-players').style.display = 'none';
      document.getElementById('cricket-matrix-container').style.display = 'block';
      this.renderCricketMatrix();
    } else {
      document.getElementById('scoreboard-players').style.display = 'grid';
      document.getElementById('cricket-matrix-container').style.display = 'none';
      this.renderPlayerCards();
    }

    // 4. Aktuelle 3-Dart Aufnahme Slots
    this.renderCurrentTurnSlots();

    // 5. SVG Target-Glow auf dem Dartboard aktualisieren
    this.updateBoardTargetHighlights();

    // 6. Online Zug-Sperre (Turn-Locking) & Voice-Kontext prüfen
    this.updateTurnLockOverlay();
    this.updateVoicePadContext();

    // 7. Undo/Redo Buttons Zustand (Desktop Header + Mobile Turn-Bar)
    const btnUndo = document.getElementById('btn-undo');
    const btnRedo = document.getElementById('btn-redo');
    const btnUndoMobile = document.getElementById('btn-undo-mobile');
    const btnRedoMobile = document.getElementById('btn-redo-mobile');
    let undoDisabled = true;
    let redoDisabled = true;

    if (this.roomSync && this.roomSync.isActive() && this.roomSync.role === 'CLIENT') {
      const allowAct = this.roomSync.roomType === 'REMOTE' || this.roomSync.canLocalAct(this.engine);
      undoDisabled = !(allowAct && this.remoteCanUndo);
      redoDisabled = !(allowAct && this.remoteCanRedo);
    } else {
      undoDisabled = (this.engine.historyStack.length === 0);
      redoDisabled = (this.engine.redoStack.length === 0);
    }

    if (btnUndo) btnUndo.disabled = undoDisabled;
    if (btnRedo) btnRedo.disabled = redoDisabled;
    if (btnUndoMobile) btnUndoMobile.disabled = undoDisabled;
    if (btnRedoMobile) btnRedoMobile.disabled = redoDisabled;

    // 8. Falls Host eines aktiven Raums: Zustand sofort an alle Peers übertragen
    if (!skipHostPush && this.roomSync && this.roomSync.role === 'HOST') {
      this.roomSync.pushFullStateToClients();
    }
  }

  updateTurnLockOverlay() {
    const banner = document.getElementById('turn-lock-banner');
    const textEl = document.getElementById('turn-lock-text');
    if (!banner || !this.engine || !this.roomSync) return;

    if (!this.roomSync.isActive() || this.roomSync.roomType === 'REMOTE' || this.engine.isMatchOver) {
      banner.hidden = true;
      return;
    }

    const canAct = this.roomSync.canLocalAct(this.engine);
    if (canAct) {
      banner.hidden = true;
    } else {
      const current = this.engine.getCurrentPlayer();
      if (textEl && current) {
        textEl.textContent = `${current.name} ist am Oche – Live-Übertragung aktiv …`;
      }
      banner.hidden = false;
    }
  }

  updateBoardTargetHighlights() {
    if (!this.dartboard || !this.engine || this.engine.isMatchOver) {
      if (this.dartboard) this.dartboard.clearTargetHighlights();
      return;
    }

    // Neue Engines stellen getActiveTargetSegments() direkt bereit
    if (typeof this.engine.getActiveTargetSegments === 'function') {
      this.dartboard.highlightTargets(this.engine.getActiveTargetSegments());
      return;
    }

    const activePlayer = this.engine.getCurrentPlayer();
    if (!activePlayer) {
      this.dartboard.clearTargetHighlights();
      return;
    }

    const mode = this.engine.gameMode;
    let segments = [];

    if (mode === 'X01') {
      const dartsLeft = 3 - this.engine.currentTurnDarts.length;
      const rec = getCheckoutRecommendation(activePlayer.currentScore, dartsLeft, this.engine.outRule, activePlayer.favDouble);
      if (rec && rec.length > 0 && rec[0] !== '...' && activePlayer.currentScore <= 170) {
        segments = [rec[0]];
      }
    } else if (mode === 'AROUND_THE_CLOCK') {
      const t = activePlayer.currentTarget;
      if (t > 20) {
        segments = ['BULL', '25'];
      } else if (this.engine.variant === 'DOUBLE_ONLY') {
        segments = [`D${t}`];
      } else if (this.engine.variant === 'TRIPLE_ONLY') {
        segments = [`T${t}`];
      } else {
        segments = [`T${t}`, `D${t}`, `S${t}`];
      }
    } else if (mode === 'BOBS_27') {
      segments = [this.engine.getCurrentDoubleTarget()];
    } else if (mode === 'SHANGHAI') {
      const t = this.engine.getCurrentTargetNumber();
      segments = t === 'BULL' ? ['BULL', '25'] : [`T${t}`, `D${t}`, `S${t}`];
    }

    this.dartboard.highlightTargets(segments);
  }

  updateHeaderMeta() {
    const matchInfoEl = document.getElementById('match-meta-info');
    if (!matchInfoEl) return;

    const mode = this.engine.gameMode;
    const activePlayer = this.engine.getCurrentPlayer();
    let badge1 = 'X01';
    let badge2 = '';

    if (mode === 'X01') {
      badge1 = `${this.engine.startScore} · ${({ DOUBLE: 'Double', STRAIGHT: 'Straight', MASTER: 'Master' })[this.engine.outRule] || this.engine.outRule} Out`;
      badge2 = this.engine.setsToWin > 1
        ? `Set ${this.engine.currentSet} / Leg ${this.engine.currentLeg}`
        : `Leg ${this.engine.currentLeg} · First to ${this.engine.legsToWin}`;
    } else if (mode === 'CRICKET') {
      badge1 = `Cricket · ${({ STANDARD: 'Standard', CUT_THROAT: 'Cut-Throat', NO_SCORE: 'No-Score' })[this.engine.cricketType] || this.engine.cricketType}`;
      badge2 = `Leg ${this.engine.currentLeg} · First to ${this.engine.legsToWin}`;
    } else if (mode === 'AROUND_THE_CLOCK') {
      badge1 = `Around the Clock`;
      badge2 = `Modus: ${this.engine.variant.replace('_', ' ')}`;
    } else if (mode === 'BOBS_27') {
      badge1 = `Bob's 27`;
      badge2 = `Runde ${this.engine.currentRound} von 21 (${this.engine.getCurrentDoubleTarget()})`;
    } else if (mode === 'SHANGHAI') {
      badge1 = `Shanghai`;
      badge2 = `Runde ${this.engine.roundIndex + 1}/${this.engine.roundsList.length} (Ziel: ${this.engine.getCurrentTargetNumber()})`;
    } else if (mode === 'CHECKOUT_121') {
      badge1 = `121 Ladder · ${this.engine.dartLimit} Darts`;
      badge2 = this.engine.endMode === 'TARGET'
        ? `Zielstufe: ${this.engine.targetGoal}`
        : `Versuch ${Math.min((activePlayer?.attemptsCompleted || 0) + 1, this.engine.maxAttempts)}/${this.engine.maxAttempts}`;
    } else if (mode === 'CATCH_40') {
      badge1 = `Catch 40`;
      badge2 = `Aufgabe ${Math.min((activePlayer?.targetIndex || 0) + 1, this.engine.targetsList.length)}/${this.engine.targetsList.length}`;
    } else if (mode === 'JDC_CHALLENGE') {
      badge1 = `JDC Challenge`;
      badge2 = `Aufnahme ${Math.min(this.engine.roundIndex + 1, 19)}/19 • Phase ${this.engine.getCurrentPhase()}`;
    } else if (mode === 'HALVE_IT') {
      badge1 = `Halve-It`;
      badge2 = `Runde ${Math.min(this.engine.roundIndex + 1, this.engine.roundsList.length)}/${this.engine.roundsList.length} (${this.engine.getCurrentRoundDef().shortLabel})`;
    } else if (mode === 'KILLER') {
      badge1 = `Killer`;
      const aliveCount = this.engine.players.filter(p => !p.isEliminated).length;
      badge2 = this.engine.phase === 'ASSIGN_NUMBERS'
        ? 'Einwurf-Phase (Zahlenfeld)'
        : `${aliveCount} Überlebende • ${this.engine.hitRule === 'ANY_RING' ? 'S/D/T' : 'Double Only'}`;
    } else if (mode === 'COUNT_UP') {
      badge1 = `Count-Up${this.engine.segmentFilter !== 'ALL' ? ` (${this.engine.segmentFilter})` : ''}`;
      badge2 = this.engine.goalMode === 'RACE_SCORE'
        ? `Ziel: ${this.engine.targetScoreGoal} Pkt (Runde ${this.engine.currentRound})`
        : `Runde ${Math.min(this.engine.currentRound, this.engine.maxRounds)}/${this.engine.maxRounds}`;
    }

    matchInfoEl.innerHTML = `
      <span class="badge rule-badge">${badge1}</span>
      <span class="badge format-badge">${badge2}</span>
    `;
  }

  /**
   * Checkout-Weg für den aktiven X01-Spieler (nur im Finish-Bereich ≤ 170, ohne Bogey-Zahlen).
   */
  renderPlayerCheckout(player) {
    if (!this.engine || this.engine.gameMode !== 'X01' || !player) return '';
    const score = player.currentScore;
    if (typeof score !== 'number' || score > 170 || score < 2) return '';
    const dartsLeft = 3 - this.engine.currentTurnDarts.length;
    if (dartsLeft <= 0) return '';
    const rec = getCheckoutRecommendation(score, dartsLeft, this.engine.outRule, player.favDouble);
    if (!rec || rec.length === 0 || rec.includes('...')) {
      return BOGEY_NUMBERS.has(score)
        ? `<div class="player-checkout is-bogey"><span class="checkout-label">Kein Finish</span><span class="checkout-note">Rest ${score} stellen</span></div>`
        : '';
    }
    if (rec.length > dartsLeft) return '';
    const chips = rec.map(c => `<span class="checkout-chip">${c}</span>`).join('<span class="arrow" aria-hidden="true">›</span>');
    return `
      <div class="player-checkout" aria-label="Checkout-Weg: ${rec.join(', ')}">
        <span class="checkout-label">Checkout</span>
        <span class="checkout-chips">${chips}</span>
        <span class="checkout-note">${rec.length} ${rec.length === 1 ? 'Dart' : 'Darts'}</span>
      </div>`;
  }

  getPlayerInitials(name) {
    const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  renderPlayerAvatar(player) {
    if (player.isBot) return '<svg class="ico" aria-hidden="true"><use href="#i-bot"/></svg>';
    if (player.avatar && player.avatar !== '🎯') return this.escapeHtmlText(player.avatar);
    return this.escapeHtmlText(this.getPlayerInitials(player.name));
  }

  escapeHtmlText(value) {
    return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  renderPlayerCards() {
    const container = document.getElementById('scoreboard-players');
    if (!container) return;

    const isMultiSnap = this.engine.players.length >= 3;
    const prevScrollLeft = container.scrollLeft;
    container.classList.toggle('multi-player-snap', isMultiSnap);
    container.innerHTML = '';

    const mode = this.engine.gameMode;
    let activeCardEl = null;

    this.engine.players.forEach((player, idx) => {
      const isActive = (idx === this.engine.currentPlayerIndex);
      const card = document.createElement('div');
      card.className = `player-card ${isActive ? 'active-turn' : ''} ${player.isBot ? 'bot-card' : ''} ${player.isEliminated ? 'eliminated-card' : ''}`;
      card.style.setProperty('--player-accent', player.color);
      if (isActive) activeCardEl = card;

      let scoreDisplay = player.currentScore;
      let statsHtml = '';
      let extraBadgesHtml = '';
      let customCenterHtml = '';

      if (mode === 'X01') {
        const avg = this.engine.getPlayerAverage(player).toFixed(1);
        const f9 = this.engine.getPlayerFirst9Average(player).toFixed(1);
        const checkRate = this.engine.getPlayerCheckoutRate(player).toFixed(1);

        statsHtml = `
          <div class="mini-stat"><span class="label">3-Dart Avg</span><span class="val">${avg}</span></div>
          <div class="mini-stat"><span class="label">First 9</span><span class="val">${f9}</span></div>
          <div class="mini-stat"><span class="label">Doppel</span><span class="val">${checkRate}%</span></div>
          <div class="mini-stat"><span class="label">180s</span><span class="val">${player.stats.count180}</span></div>
        `;
      } else if (mode === 'AROUND_THE_CLOCK') {
        scoreDisplay = player.currentTarget > 20 ? 'BULL' : player.currentTarget;
        const hitRate = player.stats.totalDarts > 0 ? ((player.stats.hits / player.stats.totalDarts) * 100).toFixed(1) : 0;
        statsHtml = `
          <div class="mini-stat"><span class="label">Ziel</span><span class="val">${scoreDisplay}</span></div>
          <div class="mini-stat"><span class="label">Treffer</span><span class="val">${player.stats.hits}</span></div>
          <div class="mini-stat"><span class="label">Quote</span><span class="val">${hitRate}%</span></div>
          <div class="mini-stat"><span class="label">Darts</span><span class="val">${player.stats.totalDarts}</span></div>
        `;
      } else if (mode === 'BOBS_27') {
        if (player.isEliminated) scoreDisplay = 'BUST';
        statsHtml = `
          <div class="mini-stat"><span class="label">Punkte</span><span class="val">${player.currentScore}</span></div>
          <div class="mini-stat"><span class="label">Doppel-Hits</span><span class="val">${player.stats.doubleHits}</span></div>
          <div class="mini-stat"><span class="label">Darts</span><span class="val">${player.stats.totalDarts}</span></div>
          <div class="mini-stat"><span class="label">Status</span><span class="val">${player.isEliminated ? 'Out' : 'Aktiv'}</span></div>
        `;
      } else if (mode === 'SHANGHAI') {
        statsHtml = `
          <div class="mini-stat"><span class="label">Punkte</span><span class="val">${player.currentScore}</span></div>
          <div class="mini-stat"><span class="label">Shanghai</span><span class="val">${player.stats.shanghaiCount}</span></div>
          <div class="mini-stat"><span class="label">Darts</span><span class="val">${player.stats.totalDarts}</span></div>
          <div class="mini-stat"><span class="label">Rang</span><span class="val">#${idx + 1}</span></div>
        `;
      } else if (mode === 'CHECKOUT_121') {
        scoreDisplay = player.currentScore;
        const dartsLeft = Math.max(0, this.engine.dartLimit - player.attemptDartsUsed);
        extraBadgesHtml = `<span class="badge format-badge">Stufe ${player.targetLevel}</span>`;
        statsHtml = `
          <div class="mini-stat"><span class="label">Darts übrig</span><span class="val">${dartsLeft}/${this.engine.dartLimit}</span></div>
          <div class="mini-stat"><span class="label">Gecheckt</span><span class="val">${player.stats.stagesCleared}</span></div>
          <div class="mini-stat"><span class="label">Max Check</span><span class="val">${player.stats.highestChecked || '-'}</span></div>
          <div class="mini-stat"><span class="label">Versuche</span><span class="val">${player.attemptsCompleted}${this.engine.endMode === 'ATTEMPTS' ? '/' + this.engine.maxAttempts : ''}</span></div>
        `;
      } else if (mode === 'CATCH_40') {
        scoreDisplay = player.completed ? 'FERTIG' : player.remainingTargetScore;
        extraBadgesHtml = `<span class="badge format-badge">🏆 ${player.currentScore} Pkt</span>`;
        const dartsLeft = Math.max(0, 6 - player.attemptDartsUsed);
        statsHtml = `
          <div class="mini-stat"><span class="label">Catch-Pkt</span><span class="val">${player.currentScore}</span></div>
          <div class="mini-stat"><span class="label">Darts übrig</span><span class="val">${player.completed ? '-' : dartsLeft + '/6'}</span></div>
          <div class="mini-stat"><span class="label">Checks</span><span class="val">${player.stats.checkoutsHit}/${this.engine.targetsList.length}</span></div>
          <div class="mini-stat"><span class="label">3-Pkt Hits</span><span class="val">${player.stats.threePointFinishes}</span></div>
        `;
      } else if (mode === 'JDC_CHALLENGE') {
        const shirt = getJdcShirtRank(player.currentScore);
        extraBadgesHtml = `<span class="jdc-shirt-pill" style="border-color:${shirt.color}; color:${shirt.color}; font-size:0.72rem; padding:2px 8px;">${shirt.badge}</span>`;
        statsHtml = `
          <div class="mini-stat"><span class="label">Phase 1</span><span class="val">${player.phaseScores.phase1}</span></div>
          <div class="mini-stat"><span class="label">Phase 2</span><span class="val">${player.phaseScores.phase2}</span></div>
          <div class="mini-stat"><span class="label">Phase 3</span><span class="val">${player.phaseScores.phase3}</span></div>
          <div class="mini-stat"><span class="label">Shanghais</span><span class="val">${player.stats.shanghaiBonuses}</span></div>
        `;
      } else if (mode === 'HALVE_IT') {
        statsHtml = `
          <div class="mini-stat"><span class="label">Treffer</span><span class="val">${player.stats.targetHits}</span></div>
          <div class="mini-stat"><span class="label">Halbiert</span><span class="val">${player.stats.halvedCount}x</span></div>
          <div class="mini-stat"><span class="label">Bestwert</span><span class="val">${player.stats.peakScore}</span></div>
          <div class="mini-stat"><span class="label">Darts</span><span class="val">${player.stats.totalDarts}</span></div>
        `;
      } else if (mode === 'KILLER') {
        if (player.isKiller) {
          extraBadgesHtml = `<span class="killer-crown-badge">🔪 KILLER</span>`;
        } else if (player.isEliminated) {
          extraBadgesHtml = `<span class="badge" style="background: rgba(255,34,85,0.2); color: var(--accent-danger);">💀 OUT</span>`;
        }
        const hearts = [];
        for (let i = 0; i < player.maxLives; i++) {
          hearts.push(`<svg class="life-heart ${i < player.lives ? 'is-on' : ''}" aria-hidden="true"><use href="#i-heart"/></svg>`);
        }
        customCenterHtml = `
          <div class="killer-card-row">
            <div class="killer-number-shield">
              <span class="num-caption">Zahl</span>
              <span class="num-val">${player.killerNumber ?? '?'}</span>
            </div>
            <div>
              <div class="killer-lives-row" aria-label="${player.lives} von ${player.maxLives} Leben">${hearts.join('')}</div>
              <div style="text-align:center; font-size:0.78rem; color:var(--text-muted); margin-top:4px; font-weight:700;">
                ${player.isEliminated ? 'ELIMINIERT' : (player.isKiller ? 'Bereit zur Jagd!' : (player.killerNumber ? `Ziel: D${player.killerNumber}` : 'Einwerfen'))}
              </div>
            </div>
          </div>
        `;
        statsHtml = `
          <div class="mini-stat"><span class="label">Leben</span><span class="val">${player.lives}/${player.maxLives}</span></div>
          <div class="mini-stat"><span class="label">Schaden</span><span class="val">${player.stats.killsDealt}</span></div>
          <div class="mini-stat"><span class="label">Kills</span><span class="val">${player.stats.eliminations}</span></div>
          <div class="mini-stat"><span class="label">Darts</span><span class="val">${player.stats.totalDarts}</span></div>
        `;
      } else if (mode === 'COUNT_UP') {
        const avg = this.engine.getPlayerAverage(player).toFixed(1);
        statsHtml = `
          <div class="mini-stat"><span class="label">3-Dart Avg</span><span class="val">${avg}</span></div>
          <div class="mini-stat"><span class="label">High Turn</span><span class="val">${player.stats.highestTurn}</span></div>
          <div class="mini-stat"><span class="label">100+</span><span class="val">${player.stats.count100Plus + player.stats.count140Plus + player.stats.count180}</span></div>
          <div class="mini-stat"><span class="label">180s</span><span class="val">${player.stats.count180}</span></div>
        `;
      }

      const isOwnOnlineSeat = this.roomSync?.isActive() &&
        this.roomSync.roomType === 'ONLINE' &&
        player.seatId &&
        player.seatId === this.roomSync.localSeatId;

      card.innerHTML = `
        <div class="player-card-header">
          <div class="player-name-wrapper">
            <span class="player-avatar" style="background:${safeColor(player.color, '#c8f560')}">${this.renderPlayerAvatar(player)}</span>
            <span class="player-name">${this.escapeHtmlText(player.name)}</span>
          </div>
          <div class="player-score-badges">
            ${isOwnOnlineSeat ? '<span class="badge rule-badge" style="font-size:0.68rem; padding:2px 6px;">DU</span>' : ''}
            ${extraBadgesHtml}
            ${player.handicap && mode === 'X01' ? `<span class="badge" style="background: rgba(255,255,255,0.12); font-size: 0.72rem; padding: 2px 6px; border-radius: 4px;" title="Handikap: ${player.handicap > 0 ? '+' : ''}${player.handicap} Punkte">HC: ${player.handicap > 0 ? '+' : ''}${player.handicap}</span>` : ''}
            ${player.legsWon ? `<span class="badge leg-badge">Legs: ${player.legsWon}</span>` : ''}
          </div>
        </div>

        ${customCenterHtml || `<div class="player-big-score" style="${player.isEliminated ? 'color: var(--accent-danger);' : ''}">${scoreDisplay}</div>`}
        ${isActive ? this.renderPlayerCheckout(player) : ''}
        <div class="player-stats-mini">${statsHtml}</div>
        <div class="player-last-turn">${this.renderLastTurn(player)}</div>
      `;
      container.appendChild(card);
    });

    // Auf Smartphones (< 768px) bei 3–8 Spielern den aktiven Werfer beim Spielerwechsel sanft in die Mitte scrollen
    if (isMultiSnap && typeof window !== 'undefined' && window.innerWidth < 768) {
      container.scrollLeft = prevScrollLeft;
      const snapKey = `${this.currentMatchId}_${this.engine.currentPlayerIndex}_${this.engine.players.length}`;
      if (activeCardEl && this.lastMobileSnapKey !== snapKey) {
        this.lastMobileSnapKey = snapKey;
        requestAnimationFrame(() => {
          if (typeof activeCardEl.scrollIntoView === 'function') {
            activeCardEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
          }
        });
      }
    } else {
      this.lastMobileSnapKey = '';
    }
  }

  renderCricketMark(marks) {
    if (!marks) return '<span class="cricket-mark-empty" aria-hidden="true"></span>';
    const slash = '<path d="M7 17 17 7"/>';
    const cross = '<path d="M7 17 17 7M7 7l10 10"/>';
    const circle = '<circle cx="12" cy="12" r="9"/>';
    const body = marks === 1 ? slash : (marks === 2 ? cross : cross + circle);
    return `<svg class="cricket-mark-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
  }

  renderCricketMatrix() {
    const container = document.getElementById('cricket-matrix-container');
    if (!container) return;

    const players = this.engine.players;
    // Klassische Kreidetafel-Anordnung bei 2 Spielern: Marks | Zahl | Marks
    const mirrored = players.length === 2;
    const markWord = (m) => (m >= 3 ? 'geschlossen' : (m === 2 ? '2 Treffer' : (m === 1 ? '1 Treffer' : 'offen')));

    const headCell = (p, idx) => {
      const isActive = idx === this.engine.currentPlayerIndex;
      const mpr = this.engine.getPlayerMPR(p).toFixed(1);
      return `
        <th scope="col" class="cricket-head ${isActive ? 'is-active' : ''}" style="--player-accent:${safeColor(p.color, '#c8f560')}">
          <span class="cricket-head-name"><span class="cricket-dot" aria-hidden="true"></span>${this.escapeHtmlText(p.name)}</span>
          <span class="cricket-head-score">${p.currentScore}</span>
          <span class="cricket-head-mpr">${mpr} MPR</span>
        </th>`;
    };
    const markCell = (p, idx, num) => {
      const marks = p.cricketMarks[num] || 0;
      const isActive = idx === this.engine.currentPlayerIndex;
      return `<td class="cricket-cell ${marks >= 3 ? 'is-closed' : ''} ${isActive ? 'is-active' : ''}" style="--player-accent:${safeColor(p.color, '#c8f560')}" aria-label="${this.escapeHtmlText(p.name)}: ${markWord(marks)}">${this.renderCricketMark(Math.min(marks, 3))}</td>`;
    };

    let head = '';
    if (mirrored) {
      head = headCell(players[0], 0) + '<th scope="col" class="cricket-num-head"><span class="visually-hidden">Zahl</span></th>' + headCell(players[1], 1);
    } else {
      head = '<th scope="col" class="cricket-num-head"><span class="visually-hidden">Zahl</span></th>' + players.map(headCell).join('');
    }

    const rows = CRICKET_NUMBERS.map((num) => {
      const allClosed = players.every(p => (p.cricketMarks[num] || 0) >= 3);
      const label = (num === 25 || num === 'BULL' || num === 'Bull') ? 'Bull' : num;
      const numCell = `<th scope="row" class="cricket-num">${label}</th>`;
      const cells = mirrored
        ? markCell(players[0], 0, num) + numCell + markCell(players[1], 1, num)
        : numCell + players.map((p, idx) => markCell(p, idx, num)).join('');
      return `<tr class="${allClosed ? 'is-dead' : ''}">${cells}</tr>`;
    }).join('');

    container.innerHTML = `
      <table class="cricket-board ${mirrored ? 'is-mirrored' : ''}">
        <thead><tr>${head}</tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  renderCurrentTurnSlots() {
    const activePlayer = this.engine.getCurrentPlayer();
    const currentTurnSlots = document.getElementById('current-turn-slots');
    if (currentTurnSlots && activePlayer) {
      currentTurnSlots.innerHTML = '';
      for (let i = 0; i < 3; i++) {
        const dart = this.engine.currentTurnDarts[i];
        const slot = document.createElement('div');
        slot.className = `turn-dart-slot ${dart ? 'filled' : (i === this.engine.currentTurnDarts.length ? 'current' : 'empty')}`;
        slot.innerHTML = dart
          ? `<span class="dart-num">${dart.label}</span><span class="dart-score">${dart.score !== undefined ? dart.score : ''}</span>`
          : `<span class="dart-placeholder">Dart ${i + 1}</span>`;
        currentTurnSlots.appendChild(slot);
      }
    }
  }

  renderLastTurn(player) {
    if (!player.turnHistory || player.turnHistory.length === 0) {
      return '<span class="no-turn-hint">Noch kein Wurf</span>';
    }
    const last = player.turnHistory[player.turnHistory.length - 1];
    if (last.bust || last.busted) {
      return `<span class="last-turn-bust">Letzte: BUST (0)</span>`;
    }
    if (last.wasHalved) {
      return `<span class="last-turn-bust">Letzte: HALBIERT (${last.scoreAfter} Pkt)</span>`;
    }
    const dartLabels = last.darts ? last.darts.map(d => d.label).join(', ') : '';
    const scoreVal = last.sum !== undefined
      ? last.sum
      : (last.turnPoints !== undefined ? `${last.turnPoints >= 0 ? '+' : ''}${last.turnPoints}` : '');
    return `<span class="last-turn-info">Letzte: <strong>${scoreVal}</strong> ${dartLabels ? `(${dartLabels})` : ''}</span>`;
  }
}
