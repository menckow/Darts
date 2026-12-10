/**
 * DartsApp – Sprach-Eingabe am Oche (Tap-to-Speak, Push-to-Talk, Ansage des Finishes).
 * Wird in js/ui/app.js per installMixins() auf DartsApp.prototype gemischt;
 * `this` ist immer die DartsApp-Instanz.
 */

import { BOGEY_NUMBERS, getCheckoutRecommendation, getTrainingCheckoutAdvice } from '../../engine/darts-math.js';
import { VoiceScorer, parseVoiceUtterance } from '../../audio/voice-scorer.js';

export class VoiceMixin {
  isVoiceSumMode() {
    if (!this.engine) return true;
    if (this.engine.gameMode === 'X01') return true;
    if (this.engine.gameMode === 'COUNT_UP' && this.engine.segmentFilter === 'ALL') return true;
    return false;
  }

  initVoiceScoringUI() {
    const pttBtn = document.getElementById('btn-voice-ptt');
    const quickBtn = document.getElementById('btn-voice-quick');

    if (pttBtn) this.bindPushToTalkButton(pttBtn);
    if (quickBtn) this.bindPushToTalkButton(quickBtn);

    if (!VoiceScorer.isSupported()) {
      const subhint = document.getElementById('voice-ptt-subhint');
      if (subhint) {
        subhint.textContent = 'Hinweis: Dieser Browser unterstützt keine Web-Speech-Spracherkennung (empfohlen: Chrome, Safari oder Edge).';
      }
    }

    this.updateVoicePadContext();
  }

  bindPushToTalkButton(btn) {
    let holdTimer = null;
    let holdActive = false;
    let suppressNextClick = false;

    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (this.voiceScorer.isListening) return;

      clearTimeout(holdTimer);
      holdActive = false;
      // Erst nach 260 ms Halten als Walkie-Talkie (Hold-to-Talk) starten;
      // normales Antippen läuft über das native 'click'-Event für garantierte Browser-User-Activation (Safari/Chrome Mic-Prompt)!
      holdTimer = setTimeout(() => {
        holdTimer = null;
        if (!this.voiceScorer.isListening) {
          holdActive = this.triggerVoiceCapture();
          if (holdActive) suppressNextClick = true;
        }
      }, 260);
    });

    const onRelease = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      if (holdActive && this.voiceScorer.isListening) {
        holdActive = false;
        this.voiceScorer.stopCapture(true);
      }
    };

    btn.addEventListener('pointerup', onRelease);
    btn.addEventListener('pointercancel', onRelease);

    // Primärer Tap-to-Speak & Tastatur-Pfad (volle User-Activation für Mikrofon-Freigabe-Dialog!)
    btn.addEventListener('click', () => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      if (this.voiceScorer.isListening) {
        this.voiceScorer.stopCapture(true);
      } else {
        this.triggerVoiceCapture();
      }
    });
  }

  triggerVoiceCapture() {
    const checkoutDialog = document.getElementById('checkout-darts-dialog');
    const isCheckoutPromptOpen = !!(checkoutDialog && checkoutDialog.open);

    if (!isCheckoutPromptOpen) {
      if (!this.engine || this.engine.isMatchOver) return false;
      if (this.roomSync && this.roomSync.isActive() && !this.roomSync.canLocalAct(this.engine)) {
        this.showToast('Warte, bis du am Oche an der Reihe bist.', 'toast-info');
        return false;
      }
    }

    return this.voiceScorer.startSingleCapture();
  }

  announcePoliteVoiceStatus(msg) {
    const checkoutDialog = document.getElementById('checkout-darts-dialog');
    if (checkoutDialog && checkoutDialog.open) {
      const dlgStatus = document.getElementById('checkout-voice-status');
      if (dlgStatus) dlgStatus.textContent = msg;
      return;
    }
    const liveEl = document.getElementById('voice-live-status');
    if (liveEl) liveEl.textContent = msg;
  }

  handleVoiceStateChange(state, detail = '') {
    const isListening = state === 'LISTENING';
    const pttBtn = document.getElementById('btn-voice-ptt');
    const pttLbl = document.getElementById('voice-ptt-label');
    const quickBtn = document.getElementById('btn-voice-quick');
    const quickPill = document.getElementById('voice-quick-pill');
    const checkoutVoiceBtn = document.getElementById('btn-checkout-voice');
    const box = document.getElementById('voice-transcript-box');
    const txt = document.getElementById('voice-transcript-text');

    [pttBtn, quickBtn, checkoutVoiceBtn].forEach((b) => {
      if (!b) return;
      b.setAttribute('aria-pressed', isListening ? 'true' : 'false');
      b.classList.toggle('is-listening', isListening);
    });

    if (pttBtn) pttBtn.classList.toggle('is-error', state === 'ERROR');

    if (pttLbl) {
      if (state === 'LISTENING') pttLbl.textContent = 'Höre zu … (Tippen = Stopp)';
      else if (state === 'PROCESSING') pttLbl.textContent = 'Werte aus …';
      else pttLbl.textContent = 'Antippen & Ansagen';
    }

    if (state === 'LISTENING') {
      if (box) box.classList.remove('is-success', 'is-error');
      if (txt) txt.textContent = detail || 'Sprich jetzt deine Aufnahme …';
      if (quickPill) {
        quickPill.textContent = 'Höre zu …';
        quickPill.hidden = false;
      }
    } else if (state === 'ERROR') {
      this.caller.playMicErrorTone();
      if (box) {
        box.classList.remove('is-success');
        box.classList.add('is-error');
      }
      if (txt && detail) txt.textContent = detail;
      if (quickPill) {
        quickPill.textContent = 'Nicht erkannt';
        setTimeout(() => {
          if (!this.voiceScorer.isListening) quickPill.hidden = true;
        }, 2000);
      }
      if (detail) {
        this.showToast(`🎙️ ${detail}`, 'toast-bust');
        this.announcePoliteVoiceStatus(detail);
      }
    } else if (state === 'IDLE') {
      if (quickPill && !this.voiceScorer.isListening) {
        setTimeout(() => {
          if (!this.voiceScorer.isListening) quickPill.hidden = true;
        }, 1600);
      }
    }
  }

  handleVoiceTranscript(text, isFinal) {
    const txtEl = document.getElementById('voice-transcript-text');
    const quickPill = document.getElementById('voice-quick-pill');
    const checkoutDialog = document.getElementById('checkout-darts-dialog');

    if (checkoutDialog && checkoutDialog.open) {
      const dlgStatus = document.getElementById('checkout-voice-status');
      if (dlgStatus) dlgStatus.textContent = `„${text}“`;
      return;
    }

    if (txtEl && !isFinal) {
      txtEl.textContent = `„${text}“ …`;
    }
    if (quickPill) {
      quickPill.textContent = `„${text}“`;
      quickPill.hidden = false;
    }
  }

  async handleVoiceResult(finalText) {
    const box = document.getElementById('voice-transcript-box');
    const txtEl = document.getElementById('voice-transcript-text');
    const quickPill = document.getElementById('voice-quick-pill');
    const checkoutDialog = document.getElementById('checkout-darts-dialog');

    // 1. Falls Checkout-Darts-Dialog offen ist: "1", "2", "3" oder "Abbrechen" auswerten
    if (checkoutDialog && checkoutDialog.open) {
      const parsed = parseVoiceUtterance(finalText, { expectMode: 'CHECKOUT_DARTS' });
      const dlgStatus = document.getElementById('checkout-voice-status');
      if (parsed.type === 'COMMAND' && parsed.command === 'CANCEL') {
        checkoutDialog.close('cancel');
        return;
      }
      if (parsed.type === 'CHECKOUT_DARTS') {
        const { min, max } = this.pendingCheckoutBounds;
        if (parsed.darts < min || parsed.darts > max) {
          this.caller.playMicErrorTone();
          const msg = `Für dieses Finish sind ${min === max ? `genau ${min}` : `${min} bis ${max}`} Darts erforderlich.`;
          if (dlgStatus) dlgStatus.textContent = msg;
          return;
        }
        this.caller.playMicSuccessTone();
        checkoutDialog.returnValue = String(parsed.darts);
        checkoutDialog.close(String(parsed.darts));
        return;
      }
      this.caller.playMicErrorTone();
      if (dlgStatus) dlgStatus.textContent = parsed.error || 'Bitte „1“, „2“ oder „3“ sagen.';
      return;
    }

    if (!this.engine || this.engine.isMatchOver) return;
    if (this.roomSync && this.roomSync.isActive() && !this.roomSync.canLocalAct(this.engine)) {
      return;
    }

    const expectMode = this.isVoiceSumMode() ? 'SUM' : 'SEGMENTS';
    const maxDartsLeft = Math.max(1, 3 - (this.engine.currentTurnDarts?.length || 0));
    const parsed = parseVoiceUtterance(finalText, { expectMode, maxDartsLeft });

    if (parsed.type === 'ERROR') {
      this.caller.playMicErrorTone();
      if (box) {
        box.classList.remove('is-success');
        box.classList.add('is-error');
      }
      if (txtEl) txtEl.textContent = parsed.error;
      this.showToast(`🎙️ ${parsed.error}`, 'toast-bust');
      this.announcePoliteVoiceStatus(parsed.error);
      return;
    }

    if (parsed.type === 'COMMAND') {
      if (parsed.command === 'UNDO') {
        this.caller.playMicSuccessTone();
        this.performUndo();
        const msg = `„${finalText}“ → ↩ Rückgängig`;
        if (txtEl) txtEl.textContent = msg;
        if (box) {
          box.classList.remove('is-error');
          box.classList.add('is-success');
        }
        this.showToast('🎙️ Letzter Wurf zurückgenommen', 'toast-info');
        this.announcePoliteVoiceStatus('Letzter Wurf zurückgenommen');
      } else if (parsed.command === 'REDO') {
        this.caller.playMicSuccessTone();
        this.performRedo();
        const msg = `„${finalText}“ → ↪ Wiederhergestellt`;
        if (txtEl) txtEl.textContent = msg;
        if (box) {
          box.classList.remove('is-error');
          box.classList.add('is-success');
        }
        this.showToast('🎙️ Wurf wiederhergestellt', 'toast-info');
        this.announcePoliteVoiceStatus('Wurf wiederhergestellt');
      } else if (parsed.command === 'REMAINING') {
        this.announceIncomingFinishIfApplicable(true);
        const msg = `„${finalText}“ → 🎯 Rest-Ansage`;
        if (txtEl) txtEl.textContent = msg;
        if (box) {
          box.classList.remove('is-error');
          box.classList.add('is-success');
        }
      }
      return;
    }

    if (parsed.type === 'SUM') {
      if (this.engine.currentTurnDarts && this.engine.currentTurnDarts.length > 0) {
        this.caller.playMicErrorTone();
        const warnMsg = 'In dieser Aufnahme wurden bereits Einzel-Darts eingegeben (erst ↩ Rückgängig nutzen).';
        if (txtEl) txtEl.textContent = warnMsg;
        this.showToast(`🎙️ ${warnMsg}`, 'toast-bust');
        return;
      }

      this.caller.playMicSuccessTone();
      const summary = `„${finalText}“ → ${parsed.score} Pkt ✓`;
      if (txtEl) txtEl.textContent = summary;
      if (quickPill) quickPill.textContent = `${parsed.score} Pkt ✓`;
      if (box) {
        box.classList.remove('is-error');
        box.classList.add('is-success');
      }
      this.announcePoliteVoiceStatus(`${parsed.score} Punkte gebucht`);
      await this.submitSumScore(parsed.score, false, 3, false, parsed.checkoutDarts);
      return;
    }

    if (parsed.type === 'SEGMENTS' && Array.isArray(parsed.segments)) {
      this.caller.playMicSuccessTone();
      const summary = `„${finalText}“ → ${parsed.segments.join(' · ')} ✓`;
      if (txtEl) txtEl.textContent = summary;
      if (quickPill) quickPill.textContent = `${parsed.segments.join('·')} ✓`;
      if (box) {
        box.classList.remove('is-error');
        box.classList.add('is-success');
      }
      this.announcePoliteVoiceStatus(`Gebucht: ${parsed.segments.join(', ')}`);

      const initialPlayerIdx = this.engine.currentPlayerIndex;
      const activePlayer = this.engine.getCurrentPlayer();
      const initialTurnCount = activePlayer?.turnHistory ? activePlayer.turnHistory.length : 0;

      for (const segCode of parsed.segments) {
        if (!this.engine || this.engine.isMatchOver) break;
        const currP = this.engine.getCurrentPlayer();
        const currTurnCount = currP?.turnHistory ? currP.turnHistory.length : 0;
        // Stoppe sofort, falls ein Dart bereits die Aufnahme / Stufe / das Leg beendet hat!
        if (this.engine.currentPlayerIndex !== initialPlayerIdx || currTurnCount !== initialTurnCount) {
          break;
        }
        this.handleDartInput(segCode, null);
      }
    }
  }

  announceIncomingFinishIfApplicable(forceSpeak = false) {
    if (!this.engine || this.engine.isMatchOver) return;
    const player = this.engine.getCurrentPlayer();
    if (!player) return;
    if (!forceSpeak && player.isBot) return;

    const mode = this.engine.gameMode;
    if (mode === 'X01') {
      const rem = player.currentScore;
      const dartsLeft = Math.max(1, 3 - (this.engine.currentTurnDarts?.length || 0));
      const isBogey = this.engine.outRule === 'DOUBLE' && BOGEY_NUMBERS.has(rem);
      if (rem >= 2 && rem <= 170 && !isBogey) {
        const route = getCheckoutRecommendation(rem, dartsLeft, this.engine.outRule, player.favDouble);
        this.caller.announceCheckoutAdvice(rem, route, forceSpeak, !forceSpeak);
      } else if (forceSpeak) {
        this.caller.announceCheckoutAdvice(rem, [], true, false);
      }
    } else if (mode === 'CHECKOUT_121' && forceSpeak) {
      const rem = player.currentScore;
      const totalLeft = Math.max(1, this.engine.dartLimit - player.attemptDartsUsed);
      const turnLeft = Math.max(1, 3 - this.engine.currentTurnDarts.length);
      const route = getTrainingCheckoutAdvice(rem, totalLeft, turnLeft, player.favDouble);
      this.caller.announceCheckoutAdvice(rem, route, true, false);
    } else if (mode === 'CATCH_40' && forceSpeak) {
      const rem = player.remainingTargetScore;
      const totalLeft = Math.max(1, 6 - player.attemptDartsUsed);
      const turnLeft = Math.max(1, 3 - this.engine.currentTurnDarts.length);
      const route = getTrainingCheckoutAdvice(rem, totalLeft, turnLeft, player.favDouble);
      this.caller.announceCheckoutAdvice(rem, route, true, false);
    } else if (forceSpeak) {
      this.caller.speak(`${player.currentScore}`, 1.05, 1.0, false);
    }
  }

  updateVoicePadContext() {
    const badge = document.getElementById('voice-mode-badge');
    const examplesRow = document.getElementById('voice-examples-row');
    if (!badge || !examplesRow || !this.engine) return;

    const langTag = this.voiceScorer?.lang === 'en-GB' ? 'EN' : 'DE';
    if (this.isVoiceSumMode()) {
      badge.textContent = `${this.engine.gameMode === 'X01' ? 'X01' : 'Count-Up'} · ${langTag} · 3-Dart-Summe ansagen`;
      const chips = this.voiceScorer?.lang === 'en-GB'
        ? ['"One hundred forty"', '"Twenty six"', '"40 in 2 darts"', '"Checkout"', '"Undo"']
        : ['„Hundertvierzig“', '„Sechsundzwanzig“', '„40 mit 2 Darts“', '„Rest“', '„Zurück“'];
      examplesRow.innerHTML = chips.map((c) => `<span class="voice-example-chip">${c}</span>`).join('');
    } else {
      badge.textContent = `${this.engine.gameMode.replace(/_/g, ' ')} · ${langTag} · 1–3 Segmente ansagen`;
      const chips = this.voiceScorer?.lang === 'en-GB'
        ? ['"Triple 20, Single 20, Miss"', '"Double 16"', '"Bullseye"', '"Undo"']
        : ['„Triple 20, Single 20, Miss“', '„Doppel 16“', '„Bullseye“', '„Zurück“'];
      examplesRow.innerHTML = chips.map((c) => `<span class="voice-example-chip">${c}</span>`).join('');
    }
  }
}
