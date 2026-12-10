/**
 * DartsApp – Dialoge & Meldungen: Toasts, 180-Overlay, Gewinner, Statistik, Scolia, mobiles Menü, generisches Öffnen/Schließen.
 * Wird in js/ui/app.js per installMixins() auf DartsApp.prototype gemischt;
 * `this` ist immer die DartsApp-Instanz.
 */

import { getJdcShirtRank } from '../../engine/darts-math.js';
import { db } from '../../storage/db.js';
import { scoliaDashboard } from '../scolia-dashboard.js';

export class DialogsMixin {
  bindDialogLightDismissFallback(dialog) {
    if (!dialog || typeof HTMLDialogElement === 'undefined') return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    // Koordinaten-Prüfung statt event.target (da <dialog> auch bei Klicks auf eigenes Padding Ziel ist)
    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e)) {
        dialog.close('');
      }
      pressedOutside = false;
    });
  }

  initMobileMenuDialog() {
    const triggerBtn = document.getElementById('btn-mobile-menu');
    const dialog = document.getElementById('mobile-menu-dialog');
    if (!dialog) return;

    if (triggerBtn) {
      triggerBtn.addEventListener('click', () => {
        if (typeof dialog.showModal === 'function' && !dialog.open) {
          dialog.showModal();
        }
      });
    }

    this.bindDialogLightDismissFallback(dialog);

    dialog.querySelectorAll('.mobile-nav-item[data-menu-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.menuAction;
        if (dialog.open) dialog.close(action);

        switch (action) {
          case 'new-match':
            this.openModal('modal-setup');
            break;
          case 'live-room':
            this.openLiveRoomModal();
            break;
          case 'match-stats':
            this.openStatsModal();
            break;
          case 'h2h-stats':
            this.closeModals();
            this.statsDashboard.show();
            break;
          case 'profiles':
            this.closeModals();
            this.profileManager.show();
            break;
          case 'settings':
            this.openModal('modal-settings');
            break;
          default:
            break;
        }
      });
    });
  }

  showToast(message, extraClass = '') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `app-toast ${extraClass}`;
    toast.setAttribute('role', 'status');
    // Dekorative Emojis aus Systemmeldungen entfernen (einheitlicher Look, Screenreader-freundlich)
    // Nur als Text einsetzen, nie als HTML: Meldungen enthalten Spielernamen, auch von Online-Gegnern (XSS-Schutz)
    toast.textContent = String(message)
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    container.appendChild(toast);
    // Längere Meldungen (v. a. Fehler) bleiben länger stehen, damit man sie lesen kann
    const textLength = toast.textContent.length;
    const duration = textLength > 60 ? Math.min(8000, 2500 + textLength * 45) : 2500;
    setTimeout(() => {
      toast.classList.add('fade-out');
      setTimeout(() => toast.remove(), 400);
    }, duration);
  }

  trigger180Overlay() {
    const overlay = document.getElementById('overlay-180');
    if (!overlay) return;
    overlay.classList.add('show-180');
    setTimeout(() => {
      overlay.classList.remove('show-180');
    }, 2800);
  }

  showWinnerModal(player) {
    const modal = document.getElementById('modal-winner');
    if (!modal) return;
    document.getElementById('winner-player-name').textContent = player.name;

    const lbl1 = document.getElementById('winner-label-1');
    const lbl2 = document.getElementById('winner-label-2');
    const lbl3 = document.getElementById('winner-label-3');
    const lbl4 = document.getElementById('winner-label-4');

    const val1 = document.getElementById('winner-avg');
    const val2 = document.getElementById('winner-best-leg');
    const val3 = document.getElementById('winner-high-finish');
    const val4 = document.getElementById('winner-180s');

    const setCard = (idx, label, value) => {
      const l = [lbl1, lbl2, lbl3, lbl4][idx];
      const v = [val1, val2, val3, val4][idx];
      if (l) l.textContent = label;
      if (v) v.textContent = value;
    };

    const mode = this.engine.gameMode;

    if (mode === 'JDC_CHALLENGE') {
      const shirt = getJdcShirtRank(player.currentScore);
      setCard(0, 'Gesamtpunkte', player.currentScore);
      setCard(1, 'JDC Trikot-Rang', shirt.badge);
      setCard(2, 'Phase-2 Doppel', `${player.stats.phase2DoublesHit}/21`);
      setCard(3, 'Shanghai-Boni', player.stats.shanghaiBonuses);
    } else if (mode === 'CHECKOUT_121') {
      setCard(0, 'Erreichte Stufe', player.targetLevel);
      setCard(1, 'Stufen gecheckt', player.stats.stagesCleared);
      setCard(2, 'Höchstes Finish', player.stats.highestChecked || '-');
      setCard(3, 'Schnellste Stufe', player.stats.bestStageDarts ? `${player.stats.bestStageDarts} Darts` : '-');
    } else if (mode === 'CATCH_40') {
      setCard(0, 'Catch-40 Punkte', player.currentScore);
      setCard(1, 'Checks verwandelt', `${player.stats.checkoutsHit}/${this.engine.targetsList.length}`);
      setCard(2, '3-Punkte-Finishes', player.stats.threePointFinishes);
      setCard(3, 'Höchstes Finish', player.stats.highestFinish || '-');
    } else if (mode === 'KILLER') {
      setCard(0, 'Restleben', `${player.lives}/${player.maxLives}`);
      setCard(1, 'Eliminationen', player.stats.eliminations);
      setCard(2, 'Schaden ausgeteilt', player.stats.killsDealt);
      setCard(3, 'Darts geworfen', player.stats.totalDarts);
    } else if (mode === 'HALVE_IT') {
      setCard(0, 'Endpunktestand', player.currentScore);
      setCard(1, 'Ziel-Treffer', player.stats.targetHits);
      setCard(2, 'Halbierungen', `${player.stats.halvedCount}x`);
      setCard(3, 'Spitzenwert', player.stats.peakScore);
    } else if (mode === 'COUNT_UP') {
      setCard(0, 'Gesamtpunkte', player.currentScore);
      setCard(1, '3-Dart Average', this.engine.getPlayerAverage(player).toFixed(1));
      setCard(2, 'Höchste Aufnahme', player.stats.highestTurn);
      setCard(3, '180er', player.stats.count180);
    } else {
      setCard(0, mode === 'CRICKET' ? 'Marks / Runde' : '3-Dart Average',
        this.engine.getPlayerAverage
          ? this.engine.getPlayerAverage(player).toFixed(1)
          : (this.engine.getPlayerMPR ? `${this.engine.getPlayerMPR(player).toFixed(1)} MPR` : player.currentScore)
      );
      setCard(1, 'Bestes Leg', player.stats?.bestLegDarts ? `${player.stats.bestLegDarts} Darts` : '-');
      setCard(2, 'Höchstes Finish', player.stats?.highestFinish || player.stats?.hits || '-');
      setCard(3, mode === 'CRICKET' ? 'Marks Gesamt' : '180er',
        player.stats?.count180 || player.stats?.totalMarks || player.stats?.shanghaiCount || 0
      );
    }

    this.openModal('modal-winner');
  }

  openStatsModal(dataSource = null, initialTab = 'overall') {
    const container = document.getElementById('stats-modal-body');
    const ds = dataSource || this.engine;
    if (!container || !ds) return;

    const mode = ((ds.gameMode || ds.mode || 'X01') + '').toUpperCase();
    const hasRealLegs = Array.isArray(ds.legs) && ds.legs.length > 0;

    if (mode === 'X01' || mode === 'CRICKET' || hasRealLegs) {
      scoliaDashboard.render(container, ds, initialTab);
    } else {
      let html = `
        <div tabindex="0" role="region" aria-label="Spieler-Gesamtübersicht" class="stats-table-wrapper">
          <table class="stats-table responsive-stacked" style="--label-2: 'Modus'; --label-3: 'Ergebnis'; --label-4: 'Darts'; --label-5: 'Kennzahlen';">
            <thead>
              <tr>
                <th>Spieler</th>
                <th>Modus</th>
                <th>Ergebnis</th>
                <th>Darts</th>
                <th>Kennzahlen &amp; Details</th>
              </tr>
            </thead>
            <tbody>`;

      (ds.players || []).forEach(p => {
        const st = p.stats || ds.summaryStats?.playerStats?.[p.id]?.modeDetails || ds.summaryStats?.playerStats?.[p.id] || {};
        const totalDarts = st.totalDarts ?? ds.summaryStats?.playerStats?.[p.id]?.totalDarts ?? 0;
        let scoreCol = p.currentScore ?? '-';
        let details = '';

        if (mode === 'AROUND_THE_CLOCK') {
          details = `Treffer: ${st.hits || 0} | Fehlwürfe: ${st.misses || 0}`;
        } else if (mode === 'BOBS_27') {
          details = `Doppel-Hits: ${st.doubleHits || 0} | Status: ${p.isEliminated ? 'Eliminiert' : 'Aktiv'}`;
        } else if (mode === 'SHANGHAI') {
          details = `Shanghai-Siege: ${st.shanghaiCount || 0}`;
        } else if (mode === 'CHECKOUT_121') {
          const lvl = p.targetLevel ?? st.targetLevel ?? 121;
          scoreCol = `Stufe ${lvl}`;
          details = `Gecheckt: ${st.stagesCleared || 0} | Verfehlt: ${st.stagesFailed || 0} | Max Finish: ${st.highestChecked || '-'}`;
        } else if (mode === 'CATCH_40') {
          scoreCol = `${p.currentScore ?? 0} Pkt`;
          details = `Checks: ${st.checkoutsHit || 0} (3P: ${st.threePointFinishes || 0}, 2P: ${st.twoPointFinishes || 0}, 1P: ${st.onePointFinishes || 0})`;
        } else if (mode === 'JDC_CHALLENGE') {
          const pts = p.currentScore ?? 0;
          const shirt = getJdcShirtRank(pts);
          const ps = p.phaseScores || st.phaseScores || { phase1: 0, phase2: 0, phase3: 0 };
          scoreCol = `${pts} Pkt (${shirt.badge})`;
          details = `P1: ${ps.phase1} | P2: ${ps.phase2} (${st.phase2DoublesHit || 0}/21 Doppel) | P3: ${ps.phase3} | Shanghais: ${st.shanghaiBonuses || 0}`;
        } else if (mode === 'HALVE_IT') {
          scoreCol = `${p.currentScore ?? 0} Pkt`;
          details = `Ziel-Treffer: ${st.targetHits || 0} | Halbiert: ${st.halvedCount || 0}x | Peak: ${st.peakScore ?? '-'}`;
        } else if (mode === 'KILLER') {
          const lives = p.lives ?? st.lives ?? 0;
          scoreCol = p.isEliminated ? '💀 Eliminiert' : `❤️ ${lives} Leben`;
          details = `Zahl: ${p.killerNumber ?? st.killerNumber ?? '-'} | Schaden: ${st.killsDealt || 0} | Kills: ${st.eliminations || 0} | Eigentreffer: ${st.selfHits || 0}`;
        } else if (mode === 'COUNT_UP') {
          const avg = totalDarts > 0 ? (((p.currentScore || 0) / totalDarts) * 3).toFixed(1) : '0.0';
          scoreCol = `${p.currentScore ?? 0} Pkt`;
          details = `3-Dart Avg: ${avg} | High Turn: ${st.highestTurn || 0} | 180er: ${st.count180 || 0}`;
        }

        html += `<tr>
          <th>${this.escapeHtmlText(p.name)} ${p.isBot ? '🤖' : ''}</th>
          <td>${mode.replace('_', ' ')}</td>
          <td><strong>${scoreCol}</strong></td>
          <td>${totalDarts}</td>
          <td>${details}</td>
        </tr>`;
      });

      html += `</tbody></table></div>`;

      // Detailliertes Stufen-/Rundenprotokoll falls vorhanden (121, Catch 40, Halve-It, JDC)
      const firstWithStages = (ds.players || []).find(p => Array.isArray(p.stageHistory) && p.stageHistory.length > 0);
      const firstWithTurns = (ds.players || []).find(p => Array.isArray(p.turnHistory) && p.turnHistory.length > 0);

      if (firstWithStages && (mode === 'CHECKOUT_121' || mode === 'CATCH_40')) {
        html += `<h3 style="margin: 18px 0 10px; font-size: 1rem; color: var(--accent-gold);">📋 Stufen- &amp; Checkout-Verlauf</h3>
          <div tabindex="0" role="region" aria-label="Checkout-Stufenverlauf" class="stats-table-wrapper">
            <table class="stats-table">
              <thead>
                <tr>
                  <th>Spieler</th>
                  <th>Zielwert</th>
                  <th>Status</th>
                  <th>Darts</th>
                  <th>${mode === 'CATCH_40' ? 'Punkte' : 'Folgestufe'}</th>
                </tr>
              </thead>
              <tbody>`;
        (ds.players || []).forEach(p => {
          (p.stageHistory || []).forEach(st => {
            html += `<tr>
              <th>${this.escapeHtmlText(p.name)}</th>
              <td>${st.target}</td>
              <td style="color: ${st.cleared ? 'var(--accent-green)' : 'var(--accent-danger)'}; font-weight: 700;">
                ${st.cleared ? '✅ Gecheckt' : '❌ Verfehlt'}
              </td>
              <td>${st.dartsUsed}</td>
              <td><strong>${mode === 'CATCH_40' ? `+${st.pointsAwarded} Pkt (Σ ${st.totalPointsAfter})` : st.nextTarget}</strong></td>
            </tr>`;
          });
        });
        html += `</tbody></table></div>`;
      } else if (firstWithTurns && (mode === 'HALVE_IT' || mode === 'JDC_CHALLENGE')) {
        html += `<h3 style="margin: 18px 0 10px; font-size: 1rem; color: var(--accent-gold);">📋 Runden-Scorecard</h3>
          <div tabindex="0" role="region" aria-label="Runden-Scorecard" class="stats-table-wrapper">
            <table class="stats-table">
              <thead>
                <tr>
                  <th>Spieler</th>
                  <th>Runde / Phase</th>
                  <th>Geworfene Darts</th>
                  <th>Runden-Punkte</th>
                  <th>Gesamtstand</th>
                </tr>
              </thead>
              <tbody>`;
        (ds.players || []).forEach(p => {
          (p.turnHistory || []).forEach((th, idx) => {
            const dartsStr = (th.darts || []).map(d => d.label).join(', ');
            const phaseOrLbl = mode === 'HALVE_IT'
              ? `Runde ${(th.roundIndex ?? idx) + 1} (${th.roundLabel || ''})`
              : `Aufnahme ${(th.roundIndex ?? idx) + 1} (Phase ${th.phase || '-'})`;
            const ptsStr = th.wasHalved
              ? `<span style="color: var(--accent-danger); font-weight: 800;">➗ HALBIERT (${th.turnPoints})</span>`
              : `+${th.turnPoints ?? th.sum ?? 0}${th.shanghaiBonus ? ' ⚡(+100 Bonus)' : ''}`;
            html += `<tr>
              <th>${this.escapeHtmlText(p.name)}</th>
              <td>${phaseOrLbl}</td>
              <td>${dartsStr}</td>
              <td>${ptsStr}</td>
              <td><strong>${th.scoreAfter ?? th.totalAfter ?? '-'}</strong></td>
            </tr>`;
          });
        });
        html += `</tbody></table></div>`;
      }

      container.innerHTML = html;
    }

    this.openModal('modal-stats');
  }

  async openScoliaForMatch(matchId) {
    const match = await db.getMatchById(matchId);
    if (!match) {
      alert('Match nicht gefunden.');
      return;
    }
    this.openStatsModal(match, 'overall');
  }

  openModal(modalId) {
    this.closeModals();
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add('active');
    }
    if (modalId === 'modal-setup') {
      // Im Online-Duell die Lobby-Spieler samt Geräte-Zuordnung übernehmen
      if (typeof this.fillSetupWithOnlineLobby === 'function') this.fillSetupWithOnlineLobby();
      const sel = document.getElementById('setup-game-mode');
      if (sel) this.updateSetupModalVisibility(sel.value);
      if (this.profileManager) {
        this.profileManager.populateSetupSelectors();
      }
      if (this.setupEnhancer) this.setupEnhancer.syncAll();
    }
  }

  closeModals() {
    document.querySelectorAll('.app-modal').forEach(m => m.classList.remove('active'));
  }
}
