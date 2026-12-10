/**
 * DartsApp – Setup-Dialog für ein neues Match (Spielerzeilen, Profile-Auswahl, Absenden).
 * Wird in js/ui/app.js per installMixins() auf DartsApp.prototype gemischt;
 * `this` ist immer die DartsApp-Instanz.
 */

import { db } from '../../storage/db.js';

export class SetupMixin {
  handleSetupSubmit() {
    const gameMode = document.getElementById('setup-game-mode').value;

    const startScore = parseInt(document.getElementById('setup-start-score').value, 10);
    const inRule = document.getElementById('setup-in-rule').value;
    const outRule = document.getElementById('setup-out-rule').value;
    const legsToWin = parseInt(document.getElementById('setup-legs-to-win').value, 10);
    const setsToWin = parseInt(document.getElementById('setup-sets-to-win').value, 10);

    const cricketType = document.getElementById('setup-cricket-type').value;
    const attcVariant = document.getElementById('setup-attc-variant').value;
    const attcSkipBonus = document.getElementById('setup-attc-skip').checked;
    const bobsPracticeMode = document.getElementById('setup-bobs-practice').checked;
    const shanghaiRounds = document.getElementById('setup-shanghai-rounds').value;

    // Neue Modi Optionen
    const c121DartLimit = parseInt(document.getElementById('setup-c121-darts')?.value || '9', 10);
    const c121FailRule = document.getElementById('setup-c121-fail')?.value || 'MINUS_ONE';
    const c121EndMode = document.getElementById('setup-c121-end-mode')?.value || 'ATTEMPTS';
    const c121MaxAttempts = parseInt(document.getElementById('setup-c121-attempts')?.value || '15', 10);
    const c121TargetGoal = parseInt(document.getElementById('setup-c121-target')?.value || '130', 10);

    const catch40Length = parseInt(document.getElementById('setup-catch40-length')?.value || '40', 10);
    const catch40Order = document.getElementById('setup-catch40-order')?.value || 'ASCENDING';

    const halveItPreset = document.getElementById('setup-halveit-preset')?.value || 'SPLIT_SCORE';

    const killerAssignMode = document.getElementById('setup-killer-assign')?.value || 'RANDOM';
    const killerLives = parseInt(document.getElementById('setup-killer-lives')?.value || '3', 10);
    const killerHitRule = document.getElementById('setup-killer-hit-rule')?.value || 'DOUBLE_ONLY';
    const killerSelfSuicide = document.getElementById('setup-killer-suicide')
      ? document.getElementById('setup-killer-suicide').checked
      : true;

    const countUpGoalMode = document.getElementById('setup-countup-goal-mode')?.value || 'ROUNDS';
    const countUpRounds = parseInt(document.getElementById('setup-countup-rounds')?.value || '8', 10);
    const countUpTargetScore = parseInt(document.getElementById('setup-countup-target')?.value || '500', 10);
    const countUpSegmentFilter = document.getElementById('setup-countup-filter')?.value || 'ALL';

    const playerRows = document.querySelectorAll('.setup-player-row');
    const players = [];

    playerRows.forEach((row, idx) => {
      const selectProfile = row.querySelector('.setup-player-select');
      const nameInput = row.querySelector('.player-name-input');
      const isBotCheckbox = row.querySelector('.player-bot-toggle');
      const botAvgSelect = row.querySelector('.player-bot-avg');
      const colorInput = row.querySelector('.player-color-input');

      const isBot = isBotCheckbox ? isBotCheckbox.checked : false;
      const botAverage = botAvgSelect ? parseInt(botAvgSelect.value, 10) : 60;
      const color = colorInput ? colorInput.value : (idx === 0 ? '#c8f560' : '#5cc8ff');
      const profileId = (selectProfile && selectProfile.value) ? selectProfile.value : ('p_' + idx);
      const handicap = parseInt(row.dataset.handicap || '0', 10) || 0;
      const favDouble = row.dataset.favDouble || null;
      const seatId = row.dataset.seatId || null;
      const avatar = row.dataset.avatar || null;

      players.push({
        id: profileId,
        name: nameInput.value.trim() || `Spieler ${idx + 1}`,
        isBot,
        botAverage,
        color,
        handicap,
        favDouble,
        seatId,
        avatar
      });
    });

    const config = {
      gameMode,
      startScore,
      inRule,
      outRule,
      legsToWin,
      setsToWin,
      cricketType,
      attcVariant,
      attcSkipBonus,
      bobsPracticeMode,
      shanghaiRounds,
      c121DartLimit,
      c121FailRule,
      c121EndMode,
      c121MaxAttempts,
      c121TargetGoal,
      catch40Length,
      catch40Order,
      halveItPreset,
      killerAssignMode,
      killerLives,
      killerHitRule,
      killerSelfSuicide,
      countUpGoalMode,
      countUpRounds,
      countUpTargetScore,
      countUpSegmentFilter,
      players
    };

    if (this.roomSync && this.roomSync.role === 'HOST' && this.roomSync.roomType === 'ONLINE') {
      this.roomSync.isMatchStarted = true;
    }

    localStorage.setItem('darts_last_match_config', JSON.stringify(config));
    this.initGame(config);
    this.closeModals();
    this.showToast(`Neues Spiel gestartet: ${gameMode.replace('_', ' ')}!`, 'toast-info');
  }

  bindSetupRowSelect(row) {
    const sel = row.querySelector('.setup-player-select');
    const nameInput = row.querySelector('.player-name-input');
    const isBotCheckbox = row.querySelector('.player-bot-toggle');
    const botAvgSelect = row.querySelector('.player-bot-avg');
    const colorInput = row.querySelector('.player-color-input');

    if (isBotCheckbox && botAvgSelect) {
      isBotCheckbox.addEventListener('change', () => {
        botAvgSelect.disabled = !isBotCheckbox.checked;
      });
    }

    if (sel) {
      sel.addEventListener('change', async () => {
        const pId = sel.value;
        if (!pId) {
          row.dataset.handicap = '0';
          row.dataset.favDouble = '';
          return;
        }
        const profile = await db.getPlayerById(pId);
        if (profile) {
          row.dataset.handicap = profile.handicap || 0;
          row.dataset.favDouble = profile.favoriteDouble || profile.favDouble || '';
          if (nameInput) nameInput.value = profile.name;
          if (colorInput) colorInput.value = profile.color || '#c8f560';
          if (isBotCheckbox) isBotCheckbox.checked = !!profile.isBot;
          if (botAvgSelect) {
            botAvgSelect.disabled = !profile.isBot;
            if (profile.isBot) {
              const diffMap = { beginner: 35, amateur: 50, club: 65, pro: 80, master: 95 };
              botAvgSelect.value = diffMap[profile.botDifficulty] || (profile.botAverage || 65);
            }
          }
        }
      });
    }
  }

  addSetupPlayerRow(name = '', isBot = false, avg = 65) {
    const container = document.getElementById('setup-players-container');
    if (!container) return;
    const rowIdx = container.children.length + 1;
    if (rowIdx > 8) {
      alert('Maximal 8 Spieler möglich.');
      return;
    }

    const row = document.createElement('div');
    row.className = 'setup-player-row';
    row.innerHTML = `
      <select class="setup-player-select form-control">
        <option value="">Gast / Profil wählen</option>
      </select>
      <input type="text" class="player-name-input form-control" placeholder="Spieler ${rowIdx}" value="${this.escapeHtmlText(name || `Spieler ${rowIdx}`)}" required />
      <label class="bot-label">
        <input type="checkbox" class="player-bot-toggle" ${isBot ? 'checked' : ''} /> <span>Bot</span>
      </label>
      <select class="player-bot-avg form-control" ${isBot ? '' : 'disabled'}>
        <option value="35" ${avg === 35 ? 'selected' : ''}>Anfänger (Ø 35)</option>
        <option value="50" ${avg === 50 ? 'selected' : ''}>Hobby (Ø 50)</option>
        <option value="65" ${avg === 65 ? 'selected' : ''}>Verein (Ø 65)</option>
        <option value="80" ${avg === 80 ? 'selected' : ''}>Halbprofi (Ø 80)</option>
        <option value="95" ${avg === 95 ? 'selected' : ''}>Profi (Ø 95)</option>
      </select>
      <input type="color" class="player-color-input" value="${['#c8f560', '#5cc8ff', '#ffb547', '#ff7a9a', '#a78bfa', '#2dd4bf', '#f472b6', '#facc15'][(rowIdx - 1) % 8]}" aria-label="Spielerfarbe" />
      <button type="button" class="btn-remove-player" aria-label="Spieler entfernen"><svg class="ico" aria-hidden="true"><use href="#i-close"/></svg></button>
    `;

    this.bindSetupRowSelect(row);

    row.querySelector('.btn-remove-player').addEventListener('click', () => {
      if (container.children.length <= 1) {
        alert('Mindestens ein Spieler ist erforderlich.');
        return;
      }
      row.remove();
    });

    container.appendChild(row);

    if (this.profileManager) {
      this.profileManager.populateSetupSelectors();
    }
  }
}
