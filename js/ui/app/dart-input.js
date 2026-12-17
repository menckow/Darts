/**
 * DartsApp – Wurf-Eingabe: Multiplikator, Tastenfeld, Undo/Redo, Checkout-Darts-Dialog, Eingabe-Tabs & 3-Dart-Summe.
 * Wird in js/ui/app.js per installMixins() auf DartsApp.prototype gemischt;
 * `this` ist immer die DartsApp-Instanz.
 */

import { BOGEY_NUMBERS, CHECKOUT_GUIDE, parseSegment } from '../../engine/darts-math.js';

export class DartInputMixin {
  setMultiplierMode(mult) {
    this.multiplierMode = mult;
    if (document.body) document.body.dataset.multiplier = String(mult);
    document.querySelectorAll('.multiplier-toggle-btn').forEach(b => {
      b.classList.toggle('active', parseInt(b.dataset.multiplier, 10) === mult);
    });
  }

  handleKeypadNumberClick(val) {
    if (val === '0' || val === 'MISS') {
      this.handleDartInput('0');
      this.setMultiplierMode(1);
      return;
    }
    if (val === '25') {
      this.handleDartInput(this.multiplierMode === 2 ? 'BULL' : '25');
      this.setMultiplierMode(1);
      return;
    }
    if (val === 'BULL') {
      this.handleDartInput('BULL');
      this.setMultiplierMode(1);
      return;
    }

    const prefix = this.multiplierMode === 3 ? 'T' : (this.multiplierMode === 2 ? 'D' : 'S');
    const segment = `${prefix}${val}`;
    this.handleDartInput(segment);
    this.setMultiplierMode(1);
  }

  performUndo() {
    if (!this.engine) return;
    if (this.roomSync && this.roomSync.isActive() && this.roomSync.role === 'CLIENT') {
      if (this.roomSync.roomType === 'REMOTE' || this.roomSync.canLocalAct(this.engine)) {
        this.roomSync.sendToHost({ type: 'PLAYER_ACTION', action: 'UNDO' });
      }
      return;
    }
    this.engine.undo();
  }

  performRedo() {
    if (!this.engine) return;
    if (this.roomSync && this.roomSync.isActive() && this.roomSync.role === 'CLIENT') {
      if (this.roomSync.roomType === 'REMOTE' || this.roomSync.canLocalAct(this.engine)) {
        this.roomSync.sendToHost({ type: 'PLAYER_ACTION', action: 'REDO' });
      }
      return;
    }
    this.engine.redo();
  }

  emitGameToast(message, extraClass = '') {
    this.showToast(message, extraClass);
    if (this.roomSync && this.roomSync.role === 'HOST') {
      this.roomSync.broadcastLiveEvent('TOAST', { message, extraClass });
    }
  }

  handleDartInput(segmentCode, coords = null, fromAuthoritativeRemote = false) {
    if (!this.engine || this.engine.isMatchOver) return;

    if (!fromAuthoritativeRemote && this.roomSync && this.roomSync.isActive()) {
      if (!this.roomSync.canLocalAct(this.engine)) {
        return;
      }
      if (this.roomSync.role === 'CLIENT') {
        this.roomSync.sendToHost({
          type: 'PLAYER_ACTION',
          action: 'DART',
          payload: { segmentCode, coords }
        });
        return;
      }
    }

    this.caller.ensureAudioResumed();

    // Wurf-Event für Langzeit-Statistiken und Heatmap speichern
    const player = this.engine.getCurrentPlayer();
    const parsed = parseSegment(segmentCode);

    if (player && parsed) {
      const isDoubleAttempt = parsed.multiplier === 2 || parsed.value === 25 || parsed.label === 'BULL';
      this.currentMatchDarts.push({
        id: 'dart_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
        matchId: this.currentMatchId,
        playerId: player.id,
        turnIndex: player.stats?.turnsPlayed || 0,
        dartIndex: (player.currentTurnDarts?.length || 0) + 1,
        segment: parsed.value !== undefined ? parsed.value : 0,
        multiplier: parsed.multiplier,
        score: parsed.score,
        isDoubleAttempt,
        isCheckout: false,
        isBust: false,
        coordX: coords ? coords.x : null,
        coordY: coords ? coords.y : null,
        inputMethod: coords ? 'board' : 'keypad',
        mode: (this.engine.gameMode || 'X01').toLowerCase()
      });
    }

    this.engine.recordDart(segmentCode);
  }

  initCheckoutDartsDialog() {
    const dialog = document.getElementById('checkout-darts-dialog');
    const voiceBtn = document.getElementById('btn-checkout-voice');
    if (!dialog) return;

    this.bindDialogLightDismissFallback(dialog);

    dialog.addEventListener('close', () => {
      // returnValue auslesen und direkt zurücksetzen, damit Esc/Backdrop niemals alte Werte leaken
      const rawVal = dialog.returnValue;
      dialog.returnValue = '';

      if (this.voiceScorer?.isListening) {
        this.voiceScorer.stopCapture(false);
      }

      const parsed = parseInt(rawVal, 10);
      const chosen = [1, 2, 3].includes(parsed) ? parsed : null;
      if (this.pendingCheckoutResolve) {
        const resolve = this.pendingCheckoutResolve;
        this.pendingCheckoutResolve = null;
        resolve(chosen);
      }
    });

    if (voiceBtn) {
      this.bindPushToTalkButton(voiceBtn);
    }
  }

  getCheckoutDartBounds(score, player) {
    let min = 1;
    let max = 3;

    if (this.engine?.gameMode === 'X01') {
      if (this.engine.outRule === 'DOUBLE') {
        if (score > 170 || score < 2 || BOGEY_NUMBERS.has(score)) {
          return null;
        }
        min = CHECKOUT_GUIDE[score]?.length || 3;
      } else if (score > 180 || score < 1) {
        return null;
      }
    } else if (this.engine?.gameMode === 'CHECKOUT_121') {
      if (score > 170 || score < 2 || BOGEY_NUMBERS.has(score)) return null;
      min = CHECKOUT_GUIDE[score]?.length || 3;
      const budgetLeft = Math.max(1, (this.engine.dartLimit || 9) - (player?.attemptDartsUsed || 0));
      max = Math.min(3, budgetLeft);
      if (min > max) return null;
    } else if (this.engine?.gameMode === 'CATCH_40') {
      if (score > 170 || score < 2 || BOGEY_NUMBERS.has(score)) return null;
      min = CHECKOUT_GUIDE[score]?.length || 3;
      const budgetLeft = Math.max(1, 6 - (player?.attemptDartsUsed || 0));
      max = Math.min(3, budgetLeft);
      if (min > max) return null;
    }

    return { min, max };
  }

  requestCheckoutDartsChoice(score, minDarts = 1, maxDarts = 3) {
    // Wenn mathematisch nur exakt eine Dart-Anzahl möglich ist (z. B. 170, 121 oder 99 -> zwingend 3 Darts), sofort buchen!
    if (minDarts === maxDarts) {
      return Promise.resolve(minDarts);
    }

    const dialog = document.getElementById('checkout-darts-dialog');
    if (!dialog || typeof dialog.showModal !== 'function') {
      return Promise.resolve(maxDarts);
    }

    this.pendingCheckoutBounds = { min: minDarts, max: maxDarts };

    const subtitle = document.getElementById('checkout-dialog-subtitle');
    const feedback = document.getElementById('checkout-voice-status');
    const btn1 = document.getElementById('btn-checkout-d1');
    const btn2 = document.getElementById('btn-checkout-d2');
    const btn3 = document.getElementById('btn-checkout-d3');

    if (subtitle) {
      subtitle.textContent = `Checkout ${score}! Wie viele Darts hast du in dieser Aufnahme zum Checken benötigt?`;
    }
    if (feedback) {
      feedback.textContent = '';
    }
    if (btn1) btn1.disabled = 1 < minDarts || 1 > maxDarts;
    if (btn2) btn2.disabled = 2 < minDarts || 2 > maxDarts;
    if (btn3) btn3.disabled = 3 < minDarts || 3 > maxDarts;

    dialog.returnValue = '';
    if (!dialog.open) {
      dialog.showModal();
    }

    return new Promise((resolve) => {
      this.pendingCheckoutResolve = resolve;
    });
  }

  /* ==========================================================================
     VOICE-SCORING AM OCHE (Tap-to-Speak & Push-to-Talk)
     ========================================================================== */

  setMobileInputTab(tab) {
    if (tab === 'SUM') {
      this.switchInputMode('SUM');
      return;
    }
    if (tab === 'VOICE') {
      this.switchInputMode('VOICE');
      return;
    }

    const subTab = tab === 'BOARD' ? 'BOARD' : 'KEYPAD';
    this.mobileLastDartsSubTab = subTab;
    this.mobileInputTab = subTab;

    // Beim ersten Wechsel auf das kleine Smartphone-Dartboard automatisch die 2x Präzisions-Lupe aktivieren
    if (
      subTab === 'BOARD' &&
      !this.mobileBoardAutoLupeInitialized &&
      typeof window !== 'undefined' &&
      window.innerWidth < 768 &&
      this.dartboard
    ) {
      this.mobileBoardAutoLupeInitialized = true;
      if (this.dartboard.zoomMode === 'OFF') {
        this.dartboard.setZoomMode('LUPE');
      }
    }

    this.switchInputMode('DARTS');
  }

  switchInputMode(mode) {
    if (mode === 'SUM' && !this.canUseSumInput()) {
      this.showToast('In diesem Modus ist nur Dart-für-Dart oder Sprach-Eingabe möglich.', 'toast-info');
      mode = 'DARTS';
    }

    this.uiInputTab = mode;
    if (this.engine) {
      if (mode === 'VOICE') {
        this.engine.inputMode = this.isVoiceSumMode() ? 'SUM' : 'DARTS';
      } else {
        this.engine.inputMode = mode;
      }
    }

    const dartSection = document.getElementById('input-section-darts');
    const sumSection = document.getElementById('input-section-sum');
    const voiceSection = document.getElementById('input-section-voice');
    const toggleDartMode = document.getElementById('btn-mode-darts');
    const toggleKeypadMode = document.getElementById('btn-mode-keypad');
    const toggleBoardMode = document.getElementById('btn-mode-board');
    const toggleSumMode = document.getElementById('btn-mode-sum');
    const toggleVoiceMode = document.getElementById('btn-mode-voice');

    const syncTab = (el, isSelected) => {
      if (!el) return;
      el.classList.toggle('active', isSelected);
      el.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    };

    if (mode === 'DARTS') {
      const subTab = this.mobileLastDartsSubTab === 'BOARD' ? 'BOARD' : 'KEYPAD';
      this.mobileInputTab = subTab;
      if (typeof document !== 'undefined' && document.body) {
        document.body.dataset.mobileInput = subTab;
      }

      if (dartSection) dartSection.style.display = 'grid';
      if (sumSection) sumSection.style.display = 'none';
      if (voiceSection) voiceSection.style.display = 'none';
      syncTab(toggleDartMode, true);
      syncTab(toggleKeypadMode, subTab === 'KEYPAD');
      syncTab(toggleBoardMode, subTab === 'BOARD');
      syncTab(toggleSumMode, false);
      syncTab(toggleVoiceMode, false);
    } else if (mode === 'VOICE') {
      this.mobileInputTab = 'VOICE';
      if (typeof document !== 'undefined' && document.body) {
        document.body.dataset.mobileInput = 'VOICE';
      }

      if (dartSection) dartSection.style.display = 'none';
      if (sumSection) sumSection.style.display = 'none';
      if (voiceSection) voiceSection.style.display = 'flex';
      syncTab(toggleDartMode, false);
      syncTab(toggleKeypadMode, false);
      syncTab(toggleBoardMode, false);
      syncTab(toggleSumMode, false);
      syncTab(toggleVoiceMode, true);
      this.updateVoicePadContext();
    } else {
      this.mobileInputTab = 'SUM';
      if (typeof document !== 'undefined' && document.body) {
        document.body.dataset.mobileInput = 'SUM';
      }

      if (dartSection) dartSection.style.display = 'none';
      if (sumSection) sumSection.style.display = 'flex';
      if (voiceSection) voiceSection.style.display = 'none';
      syncTab(toggleDartMode, false);
      syncTab(toggleKeypadMode, false);
      syncTab(toggleBoardMode, false);
      syncTab(toggleSumMode, true);
      syncTab(toggleVoiceMode, false);
    }
  }

  handleSumDigit(digit) {
    if (digit === 'CLEAR') {
      this.sumInputBuffer = '';
    } else if (digit === 'ENTER') {
      const scoreStr = this.sumInputBuffer.length > 0 ? this.sumInputBuffer : '0';
      const score = parseInt(scoreStr, 10);
      if (!isNaN(score) && score >= 0 && score <= 180) {
        this.submitSumScore(score);
        this.sumInputBuffer = '';
      } else {
        this.showToast('Maximal 180 Punkte pro Aufnahme (0 - 180)!', 'toast-warn');
      }
    } else if (digit === 'BACK') {
      this.sumInputBuffer = this.sumInputBuffer.slice(0, -1);
    } else {
      if (this.sumInputBuffer === '0') {
        this.sumInputBuffer = '';
      }
      if (this.sumInputBuffer.length < 3) {
        this.sumInputBuffer += digit;
      }
    }
    const display = document.getElementById('sum-input-display');
    if (display) display.textContent = this.sumInputBuffer || '0';
  }

  async submitSumScore(
    score,
    fromAuthoritativeRemote = false,
    explicitDarts = 3,
    explicitCheckout = false,
    spokenCheckoutDarts = null
  ) {
    if (!this.engine || this.engine.isMatchOver || !this.canUseSumInput()) return;

    const player = this.engine.getCurrentPlayer();
    if (!player) return;

    const isCheckoutMode = ['X01', 'CHECKOUT_121', 'CATCH_40'].includes(this.engine.gameMode);
    const currentTargetRem = this.engine.getRemainingForSumInput
      ? this.engine.getRemainingForSumInput(player)
      : player.currentScore;
    const remaining = currentTargetRem - score;

    let resolvedCheckoutDarts = 3;
    let isCheckout = false;

    if (!fromAuthoritativeRemote && isCheckoutMode && score > 0 && remaining === 0) {
      const bounds = this.getCheckoutDartBounds(score, player);
      if (!bounds) {
        this.showToast(`Checkout ${score} ist mit den aktuellen Regeln/Darts nicht möglich!`, 'toast-bust');
        return;
      }

      if (
        spokenCheckoutDarts &&
        [1, 2, 3].includes(spokenCheckoutDarts) &&
        spokenCheckoutDarts >= bounds.min &&
        spokenCheckoutDarts <= bounds.max
      ) {
        resolvedCheckoutDarts = spokenCheckoutDarts;
      } else {
        const chosen = await this.requestCheckoutDartsChoice(score, bounds.min, bounds.max);
        if (!chosen) {
          // Abgebrochen über Esc / Schließen -> Wurf nicht buchen
          return;
        }
        resolvedCheckoutDarts = chosen;
      }
      isCheckout = true;
    }

    if (!fromAuthoritativeRemote && this.roomSync && this.roomSync.isActive()) {
      if (!this.roomSync.canLocalAct(this.engine)) return;
      if (this.roomSync.role === 'CLIENT') {
        this.roomSync.sendToHost({
          type: 'PLAYER_ACTION',
          action: 'SUM',
          payload: {
            score,
            validDarts: isCheckout ? resolvedCheckoutDarts : 3,
            isCheckout
          }
        });
        const display = document.getElementById('sum-input-display');
        if (display) display.textContent = '0';
        this.sumInputBuffer = '';
        return;
      }
    }

    this.caller.ensureAudioResumed();

    // Checkout-Angabe eines Mitspielers nur glauben, wenn der Rest wirklich 0 ist und das Finish möglich
    if (fromAuthoritativeRemote && explicitCheckout) {
      const bounds = isCheckoutMode && score > 0 && remaining === 0 ? this.getCheckoutDartBounds(score, player) : null;
      if (!bounds) {
        explicitCheckout = false;
        explicitDarts = 3;
      } else {
        explicitDarts = Math.min(bounds.max, Math.max(bounds.min, explicitDarts));
      }
    }

    if (this.engine.recordTurnSum) {
      if (fromAuthoritativeRemote) {
        const simulated = this.engine.recordTurnSum(score, explicitDarts, explicitCheckout ? 1 : 0, explicitCheckout);
        this.syncMatchDartsFromTurn(player, simulated);
      } else if (isCheckout) {
        const simulated = this.engine.recordTurnSum(score, resolvedCheckoutDarts, 1, true);
        this.syncMatchDartsFromTurn(player, simulated);
      } else {
        const simulated = this.engine.recordTurnSum(score, 3, 0, false);
        this.syncMatchDartsFromTurn(player, simulated);
      }
    }
    const display = document.getElementById('sum-input-display');
    if (display) display.textContent = '0';
    this.sumInputBuffer = '';
  }

  syncMatchDartsFromTurn(player, simulatedDarts) {
    if (!player || !Array.isArray(simulatedDarts)) return;
    const currentTurnIdx = player.turnHistory ? player.turnHistory.length : 0;
    simulatedDarts.forEach((d, idx) => {
      this.currentMatchDarts.push({
        id: 'dart_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).substr(2, 5),
        matchId: this.currentMatchId,
        playerId: player.id,
        turnIndex: currentTurnIdx,
        dartIndex: idx + 1,
        segment: d.segment !== undefined ? d.segment : d.score,
        multiplier: d.multiplier !== undefined ? d.multiplier : 1,
        score: d.score,
        isDoubleAttempt: !!d.isDoubleAttempt,
        isCheckout: !!d.isCheckout,
        isBust: !!d.isBust,
        coordX: null,
        coordY: null,
        inputMethod: 'sum',
        mode: (this.engine.gameMode || 'X01').toLowerCase()
      });
    });
  }
}
