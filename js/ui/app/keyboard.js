/**
 * DartsApp – Globale Tastaturkürzel.
 * Wird in js/ui/app.js per installMixins() auf DartsApp.prototype gemischt;
 * `this` ist immer die DartsApp-Instanz.
 */

export class KeyboardMixin {
  bindGlobalKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;

      // Wenn der Checkout-Darts-Dialog offen ist: Tasten 1/2/3 oder V direkt erlauben
      const checkoutDialog = document.getElementById('checkout-darts-dialog');
      if (checkoutDialog && checkoutDialog.open) {
        if (['1', '2', '3'].includes(e.key)) {
          const d = parseInt(e.key, 10);
          if (d >= this.pendingCheckoutBounds.min && d <= this.pendingCheckoutBounds.max) {
            e.preventDefault();
            checkoutDialog.returnValue = String(d);
            checkoutDialog.close(String(d));
          }
        } else if (e.code === 'KeyV' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          if (this.voiceScorer?.isListening) this.voiceScorer.stopCapture(true);
          else this.triggerVoiceCapture();
        }
        return;
      }

      // Keine Spiel-Eingaben wenn ein Modal oder das Mobile-Menü geöffnet ist
      const mobileDialog = document.getElementById('mobile-menu-dialog');
      if (mobileDialog && mobileDialog.open) return;

      const activeModal = document.querySelector('.app-modal.active');
      if (activeModal) {
        if (e.key === 'Escape') {
          this.closeModals();
        }
        return;
      }

      if (!this.engine) return;

      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          this.performRedo();
        } else {
          this.performUndo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault();
        this.performRedo();
        return;
      }

      if (this.roomSync && this.roomSync.isActive() && !this.roomSync.canLocalAct(this.engine)) {
        return;
      }

      // Tastatur-/Bluetooth-Clicker Shortcut für Voice-Scoring (Taste V)
      if (e.code === 'KeyV' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
        e.preventDefault();
        if (this.voiceScorer?.isListening) {
          this.voiceScorer.stopCapture(true);
        } else {
          this.triggerVoiceCapture();
        }
        return;
      }

      // Multiplikator per Tastatur (D = Double, T = Triple, S = Single) im Dart-für-Dart-Modus
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && this.engine.inputMode !== 'SUM' &&
          (e.code === 'KeyD' || e.code === 'KeyT' || e.code === 'KeyS')) {
        e.preventDefault();
        const target = e.code === 'KeyD' ? 2 : (e.code === 'KeyT' ? 3 : 1);
        this.setMultiplierMode(this.multiplierMode === target ? 1 : target);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (!this.canUseSumInput()) return;
        const nextMode = this.engine.inputMode === 'DARTS' ? 'SUM' : 'DARTS';
        this.switchInputMode(nextMode);
        return;
      }

      // Tastatur-Ziffern und Enter (für alle Modi mit Summen-Unterstützung)
      const isDigit = e.key >= '0' && e.key <= '9';
      const isEnter = e.key === 'Enter' || e.code === 'NumpadEnter';
      const isBack = e.key === 'Backspace';
      const isClear = e.key === 'Escape';

      if (this.canUseSumInput() && (this.engine.inputMode === 'SUM' || isDigit || isEnter || isBack || isClear)) {
        if (isDigit) {
          if (this.engine.inputMode !== 'SUM') {
            this.switchInputMode('SUM');
          }
          this.handleSumDigit(e.key);
        } else if (isEnter && this.engine.inputMode === 'SUM') {
          e.preventDefault();
          this.handleSumDigit('ENTER');
        } else if (isBack && this.engine.inputMode === 'SUM') {
          e.preventDefault();
          this.handleSumDigit('BACK');
        } else if (isClear && this.engine.inputMode === 'SUM') {
          e.preventDefault();
          this.handleSumDigit('CLEAR');
        }
      }
    });
  }

  /* ==========================================================================
     LIVE-RAUM, TV-ARENA, OCHE-REMOTE & WEBRTC KAMERA INTEGRATION
     ========================================================================== */
}
