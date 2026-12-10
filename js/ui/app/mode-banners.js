/**
 * DartsApp – Modus-Banner für Trainings- und Partyspiele (ATC, Bob's 27, Shanghai, 121, Killer, JDC …).
 * Wird in js/ui/app.js per installMixins() auf DartsApp.prototype gemischt;
 * `this` ist immer die DartsApp-Instanz.
 */

import { getTrainingCheckoutAdvice, getJdcShirtRank } from '../../engine/darts-math.js';

export class ModeBannersMixin {
  updateModeBanners() {
    const checkoutEl = document.getElementById('checkout-guide-banner');
    const attcEl = document.getElementById('attc-banner');
    const bobsEl = document.getElementById('bobs27-banner');
    const shanghaiEl = document.getElementById('shanghai-banner');
    const customEl = document.getElementById('custom-mode-banner');

    // Alle verstecken
    if (checkoutEl) checkoutEl.style.display = 'none';
    if (attcEl) attcEl.style.display = 'none';
    if (bobsEl) bobsEl.style.display = 'none';
    if (shanghaiEl) shanghaiEl.style.display = 'none';
    if (customEl) {
      customEl.style.display = 'none';
      customEl.className = 'mode-info-banner custom-mode-banner';
    }

    const activePlayer = this.engine.getCurrentPlayer();
    if (!activePlayer) return;

    const mode = this.engine.gameMode;

    if (mode === 'X01') {
      // Der Checkout-Weg wird direkt in der Karte des aktiven Spielers angezeigt (siehe renderPlayerCheckout).
      const rec = null;
      if (rec && rec.length > 0) {
        checkoutEl.innerHTML = `
          <div class="checkout-guide-content">
            <span class="checkout-label">Checkout:</span>
            <div class="checkout-chips">
              ${rec.map(c => `<span class="checkout-chip">${c}</span>`).join('<span class="arrow" aria-hidden="true">›</span>')}
            </div>
          </div>
        `;
        checkoutEl.style.display = 'flex';
      }
    } else if (mode === 'AROUND_THE_CLOCK') {
      const target = activePlayer.currentTarget;
      const targetLabel = target > 20 ? 'BULL' : target;

      let chipsHtml = '';
      for (let i = 1; i <= 21; i++) {
        const isBull = (i === 21);
        const label = isBull ? 'B' : i;
        const isCurrent = (target === i);
        const isDone = (target > i);
        chipsHtml += `<span class="attc-chip ${isDone ? 'completed' : ''} ${isCurrent ? 'current' : ''}">${label}</span>`;
      }

      attcEl.innerHTML = `
        <span class="mode-banner-badge">Ziel für ${this.escapeHtmlText(activePlayer.name)}:</span>
        <span class="mode-banner-highlight">${targetLabel}</span>
        <div class="attc-track-container">${chipsHtml}</div>
      `;
      attcEl.style.display = 'flex';
    } else if (mode === 'BOBS_27') {
      const dTarget = this.engine.getCurrentDoubleTarget();
      const doubleVal = (this.engine.currentRound === 21 ? 25 : this.engine.currentRound) * 2;
      bobsEl.innerHTML = `
        <span class="mode-banner-badge">Runde ${this.engine.currentRound}/21:</span>
        <span class="mode-banner-highlight">Doppel ${dTarget}</span>
        <span style="color: var(--text-main); font-size: 0.95rem;">Treffer: <strong>+${doubleVal} Pkt</strong> | Fehlwurf: <strong>-${doubleVal} Pkt</strong></span>
      `;
      bobsEl.style.display = 'flex';
    } else if (mode === 'SHANGHAI') {
      const target = this.engine.getCurrentTargetNumber();
      const hasSingle = this.engine.currentTurnDarts.some(d => d.value === target && d.multiplier === 1);
      const hasDouble = this.engine.currentTurnDarts.some(d => d.value === target && d.multiplier === 2);
      const hasTriple = this.engine.currentTurnDarts.some(d => d.value === target && d.multiplier === 3);

      shanghaiEl.innerHTML = `
        <span class="mode-banner-badge">Ziel:</span>
        <span class="mode-banner-highlight">${target}</span>
        <div class="shanghai-turn-chips">
          <span class="shanghai-chip ${hasSingle ? 'hit' : ''}">Single</span>
          <span class="shanghai-chip ${hasDouble ? 'hit' : ''}">Double</span>
          <span class="shanghai-chip ${hasTriple ? 'hit' : ''}">Triple</span>
        </div>
      `;
      shanghaiEl.style.display = 'flex';
    } else if (mode === 'CHECKOUT_121' && customEl) {
      const totalLeft = Math.max(0, this.engine.dartLimit - activePlayer.attemptDartsUsed);
      const turnLeft = Math.max(1, 3 - this.engine.currentTurnDarts.length);
      const advice = getTrainingCheckoutAdvice(activePlayer.currentScore, totalLeft, turnLeft, activePlayer.favDouble);
      const chips = (advice && advice.length > 0)
        ? `<div class="checkout-chips">${advice.map(c => `<span class="checkout-chip">${c}</span>`).join('<span class="arrow" aria-hidden="true">›</span>')}</div>`
        : '';

      customEl.innerHTML = `
        <span class="mode-banner-badge">Stufe ${activePlayer.targetLevel}:</span>
        <span class="dart-budget-pill">Dart ${Math.min(activePlayer.attemptDartsUsed + 1, this.engine.dartLimit)} / ${this.engine.dartLimit} (${totalLeft} übrig)</span>
        ${this.engine.failRule === 'SAFE_HAVEN' ? `<span class="badge format-badge">Safe-Haven: ${activePlayer.safeHavenLevel}</span>` : ''}
        ${chips}
      `;
      customEl.style.display = 'flex';
    } else if (mode === 'CATCH_40' && customEl) {
      const targetVal = this.engine.getCurrentTargetValue(activePlayer);
      const totalLeft = Math.max(0, 6 - activePlayer.attemptDartsUsed);
      const turnLeft = Math.max(1, 3 - this.engine.currentTurnDarts.length);
      const advice = getTrainingCheckoutAdvice(activePlayer.remainingTargetScore, totalLeft, turnLeft, activePlayer.favDouble);
      const chips = (advice && advice.length > 0)
        ? `<div class="checkout-chips">${advice.map(c => `<span class="checkout-chip">${c}</span>`).join('<span class="arrow" aria-hidden="true">›</span>')}</div>`
        : '';

      customEl.innerHTML = `
        <span class="mode-banner-badge">Aufgabe ${targetVal}${targetVal === 99 ? ' (3 Darts = 3 Pkt!)' : ''}:</span>
        <span class="dart-budget-pill">Dart ${Math.min(activePlayer.attemptDartsUsed + 1, 6)} / 6</span>
        ${chips}
      `;
      customEl.style.display = 'flex';
    } else if (mode === 'JDC_CHALLENGE' && customEl) {
      customEl.classList.add('jdc-theme');
      const info = this.engine.getCurrentDartTargetInfo();
      const shirt = getJdcShirtRank(activePlayer.currentScore);
      const nextHint = shirt.nextMin ? ` (noch ${shirt.nextMin - activePlayer.currentScore} Pkt bis ${shirt.nextName})` : ' (Höchster Rang!)';

      let phaseSpecificHtml = '';
      if (info.phase === 2) {
        const turnIdx = this.engine.currentTurnDarts.length;
        phaseSpecificHtml = `
          <div class="shanghai-turn-chips">
            ${info.turnTargets.map((t, idx) => {
              const hitAlready = idx < turnIdx && this.engine.currentTurnDarts[idx]?.isHit;
              const isCurr = idx === turnIdx;
              return `<span class="shanghai-chip ${hitAlready ? 'hit' : ''} ${isCurr ? 'active' : ''}" style="${isCurr ? 'border-color: var(--accent-gold); color: var(--accent-gold);' : ''}">Dart ${idx + 1}: ${t}</span>`;
            }).join('')}
          </div>
        `;
      } else {
        const num = info.number;
        const hasS = this.engine.currentTurnDarts.some(d => d.value === num && d.multiplier === 1);
        const hasD = this.engine.currentTurnDarts.some(d => d.value === num && d.multiplier === 2);
        const hasT = this.engine.currentTurnDarts.some(d => d.value === num && d.multiplier === 3);
        phaseSpecificHtml = `
          <div class="shanghai-turn-chips">
            <span class="shanghai-chip ${hasS ? 'hit' : ''}">S${num}</span>
            <span class="shanghai-chip ${hasD ? 'hit' : ''}">D${num}</span>
            <span class="shanghai-chip ${hasT ? 'hit' : ''}">T${num}</span>
            <span class="badge format-badge">+100 bei S+D+T</span>
          </div>
        `;
      }

      customEl.innerHTML = `
        <span class="mode-banner-badge">${info.phaseTitle}:</span>
        <span class="mode-banner-highlight">${info.label}</span>
        ${phaseSpecificHtml}
        <span class="jdc-shirt-pill" style="border-color: ${shirt.color}; color: ${shirt.color};">${shirt.badge}${nextHint}</span>
      `;
      customEl.style.display = 'flex';
    } else if (mode === 'HALVE_IT' && customEl) {
      const roundDef = this.engine.getCurrentRoundDef();
      const trackHtml = this.engine.roundsList.map((r, i) => {
        const hist = activePlayer.turnHistory.find(th => th.roundIndex === i);
        let cls = '';
        if (i === this.engine.roundIndex) cls = 'current';
        else if (hist) cls = hist.wasHalved ? 'halved' : 'done';
        return `<span class="halveit-track-chip ${cls}">${r.shortLabel}</span>`;
      }).join('');

      let extraHint = '';
      if (roundDef.type === 'EXACT_41') {
        const sumNow = this.engine.currentTurnDarts.reduce((acc, d) => acc + (d.score || 0), 0);
        extraHint = `<span class="dart-budget-pill">Summe aktuell: ${sumNow} / 41</span>`;
      }

      customEl.innerHTML = `
        <span class="mode-banner-badge">Runde ${this.engine.roundIndex + 1}/${this.engine.roundsList.length}:</span>
        <span class="mode-banner-highlight">${roundDef.label}</span>
        ${extraHint}
        <div class="attc-track-container">${trackHtml}</div>
      `;
      customEl.style.display = 'flex';
    } else if (mode === 'KILLER' && customEl) {
      customEl.classList.add('killer-theme');
      if (this.engine.phase === 'ASSIGN_NUMBERS') {
        const taken = this.engine.players.map(p => p.killerNumber).filter(Boolean);
        customEl.innerHTML = `
          <span class="mode-banner-badge">Einwurf-Phase (${this.escapeHtmlText(activePlayer.name)}):</span>
          <span style="color: var(--text-main);">Wirf 1 Dart auf ein freies Zahlenfeld (1–20)!</span>
          ${taken.length > 0 ? `<span class="badge leg-badge">Vergeben: ${taken.join(', ')}</span>` : ''}
        `;
      } else if (!activePlayer.isKiller) {
        customEl.innerHTML = `
          <span class="mode-banner-badge">Werde zum Killer:</span>
          <span class="mode-banner-highlight">Triff Doppel D${activePlayer.killerNumber}</span>
          <span style="color: var(--text-muted); font-size: 0.9rem;">Erst als Killer kannst du Gegnern Leben abziehen!</span>
        `;
      } else {
        const targets = this.engine.players
          .filter(p => p.id !== activePlayer.id && !p.isEliminated && p.killerNumber)
          .map(p => `${this.escapeHtmlText(p.name)}: ${this.engine.hitRule === 'ANY_RING' ? p.killerNumber : 'D' + p.killerNumber}`)
          .join(' • ');
        customEl.innerHTML = `
          <span class="mode-banner-badge">${this.escapeHtmlText(activePlayer.name)} ist auf Jagd:</span>
          <span class="mode-banner-highlight">${targets || 'Keine Ziele'}</span>
          ${this.engine.selfSuicide ? `<span class="badge" style="background: rgba(255,34,85,0.2); color: var(--accent-danger);">Vorsicht vor eigener ${activePlayer.killerNumber}!</span>` : ''}
        `;
      }
      customEl.style.display = 'flex';
    } else if (mode === 'COUNT_UP' && customEl) {
      const filterText = this.engine.segmentFilter === 'ALL'
        ? 'Alle Segmente zählen'
        : `Fokus: Nur ${this.engine.segmentFilter === 'BULL' ? 'Bull (25/50)' : this.engine.segmentFilter + 'er Segment'} zählt`;
      const goalText = this.engine.goalMode === 'RACE_SCORE'
        ? `Rennen bis ${this.engine.targetScoreGoal} Punkte`
        : `Aufnahme ${Math.min(this.engine.currentRound, this.engine.maxRounds)} von ${this.engine.maxRounds}`;

      customEl.innerHTML = `
        <span class="mode-banner-badge">Highscore:</span>
        <span class="mode-banner-highlight">${goalText}</span>
        <span class="dart-budget-pill">${filterText}</span>
      `;
      customEl.style.display = 'flex';
    }
  }
}
