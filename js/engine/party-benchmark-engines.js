/**
 * Party- & Benchmark-Spiel-Engines:
 * 1. KillerEngine (Pub-Klassiker mit Zufalls-/Einwurf-Zahlen, Leben & Selbstschaden)
 * 2. HalveItEngine (Split-Score Klassik & Pub Halve-It mit Exakt-41)
 * 3. JdcChallengeEngine (Offizieller 3-Phasen JDC-Academy Benchmark inkl. Shirt-Rängen)
 */

import {
  BOARD_SEGMENTS,
  parseSegment,
  getJdcShirtRank,
  simulateKillerBotThrow,
  simulateHalveItBotThrow,
  simulateJdcBotThrow
} from './darts-math.js';

/* ==========================================================================
   1. KILLER ENGINE
   ========================================================================== */
export class KillerEngine {
  constructor(config = {}) {
    this.gameMode = 'KILLER';
    this.assignMode = config.killerAssignMode || 'RANDOM'; // 'RANDOM' | 'THROW'
    this.startLives = parseInt(config.killerLives, 10) || 3; // 3 oder 5
    this.hitRule = config.killerHitRule || 'DOUBLE_ONLY'; // 'DOUBLE_ONLY' | 'ANY_RING'
    this.selfSuicide = config.killerSelfSuicide !== undefined ? !!config.killerSelfSuicide : true;
    this.inputMode = 'DARTS';

    let rawPlayers = (config.players && config.players.length > 0)
      ? [...config.players]
      : [
          { id: 'p1', name: 'Spieler 1', isBot: false, color: '#00e5ff' },
          { id: 'bot', name: 'DartBot', isBot: true, botAverage: 65, color: '#ff2a70' }
        ];

    // Killer benötigt mindestens 2 Teilnehmer -> ergänze automatisch einen Bot, falls nur 1 Spieler gewählt wurde
    if (rawPlayers.length < 2) {
      rawPlayers.push({
        id: 'bot_killer',
        name: 'DartBot (Killer)',
        isBot: true,
        botAverage: 65,
        color: '#ff2a70'
      });
    }

    this.phase = this.assignMode === 'THROW' ? 'ASSIGN_NUMBERS' : 'PLAY';
    const randomNumbers = this.generateUniqueNumbers(rawPlayers.length);

    this.players = rawPlayers.map((p, idx) => this.createPlayer(
      p,
      this.assignMode === 'RANDOM' ? randomNumbers[idx] : null
    ));

    this.currentPlayerIndex = 0;
    this.isMatchOver = false;
    this.winner = null;
    this.currentTurnDarts = [];

    this.historyStack = [];
    this.redoStack = [];

    this.onStateChange = null;
    this.onDartThrow = null;
    this.onTurnEnd = null;
    this.onNumberAssigned = null;
    this.onInvalidAssignThrow = null;
    this.onKillerActivated = null;
    this.onLifeLost = null;
    this.onPlayerEliminated = null;
    this.onMatchWon = null;
  }

  supportsSumInput() {
    return false;
  }

  generateUniqueNumbers(count) {
    const pool = [...BOARD_SEGMENTS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, Math.min(count, 20));
  }

  createPlayer(p, assignedNumber = null) {
    return {
      id: p.id || 'p_' + Math.random().toString(36).substring(2, 9),
      name: p.name || 'Spieler',
      isBot: !!p.isBot,
      botAverage: p.botAverage || 60,
      color: p.color || '#00e5ff',
      killerNumber: assignedNumber,
      lives: this.startLives,
      maxLives: this.startLives,
      currentScore: this.startLives, // Spiegelwert für generische Ansichten
      isKiller: false,
      isEliminated: false,
      turnHistory: [],
      stats: {
        totalDarts: 0,
        killsDealt: 0,
        eliminations: 0,
        selfHits: 0
      }
    };
  }

  getCurrentPlayer() {
    return this.players[this.currentPlayerIndex];
  }

  getActiveTargetSegments() {
    const p = this.getCurrentPlayer();
    if (!p || this.isMatchOver) return [];

    if (this.phase === 'ASSIGN_NUMBERS') {
      return [];
    }

    if (!p.isKiller && p.killerNumber) {
      return [`D${p.killerNumber}`];
    }

    // Aktiver Killer: markiere gegnerische Zielfelder
    const targets = [];
    this.players.forEach(opp => {
      if (opp.id !== p.id && !opp.isEliminated && opp.lives > 0 && opp.killerNumber) {
        if (this.hitRule === 'ANY_RING') {
          targets.push(`T${opp.killerNumber}`, `D${opp.killerNumber}`, `S${opp.killerNumber}`);
        } else {
          targets.push(`D${opp.killerNumber}`);
        }
      }
    });
    return targets;
  }

  createSnapshot() {
    return JSON.stringify({
      gameMode: this.gameMode,
      assignMode: this.assignMode,
      startLives: this.startLives,
      hitRule: this.hitRule,
      selfSuicide: this.selfSuicide,
      phase: this.phase,
      currentPlayerIndex: this.currentPlayerIndex,
      isMatchOver: this.isMatchOver,
      winnerId: this.winner ? this.winner.id : null,
      currentTurnDarts: this.currentTurnDarts,
      players: this.players
    });
  }

  restoreSnapshot(jsonStr) {
    const data = JSON.parse(jsonStr);
    this.gameMode = data.gameMode;
    this.assignMode = data.assignMode;
    this.startLives = data.startLives;
    this.hitRule = data.hitRule;
    this.selfSuicide = data.selfSuicide;
    this.phase = data.phase;
    this.currentPlayerIndex = data.currentPlayerIndex;
    this.isMatchOver = data.isMatchOver;
    this.currentTurnDarts = data.currentTurnDarts || [];
    this.players = data.players;
    this.winner = data.winnerId ? this.players.find(p => p.id === data.winnerId) : null;
  }

  saveHistory() {
    this.historyStack.push(this.createSnapshot());
    this.redoStack = [];
  }

  undo() {
    if (this.historyStack.length === 0) return false;
    this.redoStack.push(this.createSnapshot());
    this.restoreSnapshot(this.historyStack.pop());
    if (this.onStateChange) this.onStateChange();
    return true;
  }

  redo() {
    if (this.redoStack.length === 0) return false;
    this.historyStack.push(this.createSnapshot());
    this.restoreSnapshot(this.redoStack.pop());
    if (this.onStateChange) this.onStateChange();
    return true;
  }

  recordDart(dartInput) {
    if (this.isMatchOver) return;
    const player = this.getCurrentPlayer();
    if (!player || player.isEliminated) return;

    this.saveHistory();
    const dart = typeof dartInput === 'string' ? parseSegment(dartInput) : dartInput;

    // PHASE 0: Einwurf auf freie Zahl (1 bis 20)
    if (this.phase === 'ASSIGN_NUMBERS') {
      const takenNumbers = new Set(this.players.map(p => p.killerNumber).filter(Boolean));
      if (!dart.value || dart.value < 1 || dart.value > 20 || takenNumbers.has(dart.value)) {
        if (this.onDartThrow) this.onDartThrow(player, dart, 1);
        if (this.onInvalidAssignThrow) this.onInvalidAssignThrow(player, dart);
        if (this.onStateChange) this.onStateChange();
        if (player.isBot) {
          this.triggerBotIfActive();
        }
        return;
      }

      player.killerNumber = dart.value;
      if (this.onDartThrow) this.onDartThrow(player, dart, 1);
      if (this.onNumberAssigned) this.onNumberAssigned(player, dart.value);

      // Prüfen, ob alle Spieler eine Zahl haben
      const nextUnassignedIdx = this.players.findIndex(p => !p.killerNumber);
      if (nextUnassignedIdx === -1) {
        this.phase = 'PLAY';
        this.currentPlayerIndex = 0;
        this.currentTurnDarts = [];
      } else {
        this.currentPlayerIndex = nextUnassignedIdx;
      }

      if (this.onStateChange) this.onStateChange();
      this.triggerBotIfActive();
      return;
    }

    // PHASE 1: Hauptspiel
    player.stats.totalDarts++;
    let eventNote = '';

    const hitOwner = (dart.value >= 1 && dart.value <= 20)
      ? this.players.find(p => !p.isEliminated && p.killerNumber === dart.value)
      : null;

    if (hitOwner) {
      if (hitOwner.id === player.id) {
        // Eigenes Zahlenfeld getroffen
        if (!player.isKiller) {
          if (dart.isDouble) {
            player.isKiller = true;
            eventNote = 'KILLER!';
            if (this.onKillerActivated) this.onKillerActivated(player);
          }
        } else if (this.selfSuicide) {
          const selfDmg = this.hitRule === 'ANY_RING' ? dart.multiplier : (dart.isDouble ? 1 : 0);
          if (selfDmg > 0) {
            const actual = Math.min(player.lives, selfDmg);
            player.lives -= actual;
            player.currentScore = player.lives;
            player.stats.selfHits += actual;
            eventNote = `-${actual} Eigenleben`;
            if (this.onLifeLost) this.onLifeLost(player, player, actual);

            if (player.lives <= 0) {
              player.lives = 0;
              player.currentScore = 0;
              player.isEliminated = true;
              player.isKiller = false;
              if (this.onPlayerEliminated) this.onPlayerEliminated(player, player);
            }
          }
        }
      } else if (player.isKiller) {
        // Gegnerisches Feld als aktiver Killer getroffen!
        const dmg = this.hitRule === 'ANY_RING' ? dart.multiplier : (dart.isDouble ? 1 : 0);
        if (dmg > 0) {
          const actual = Math.min(hitOwner.lives, dmg);
          hitOwner.lives -= actual;
          hitOwner.currentScore = hitOwner.lives;
          player.stats.killsDealt += actual;
          eventNote = `${hitOwner.name} -${actual}`;
          if (this.onLifeLost) this.onLifeLost(hitOwner, player, actual);

          if (hitOwner.lives <= 0) {
            hitOwner.lives = 0;
            hitOwner.currentScore = 0;
            hitOwner.isEliminated = true;
            hitOwner.isKiller = false;
            player.stats.eliminations++;
            if (this.onPlayerEliminated) this.onPlayerEliminated(hitOwner, player);
          }
        }
      }
    }

    const enriched = { ...dart, eventNote };
    this.currentTurnDarts.push(enriched);

    if (this.onDartThrow) {
      this.onDartThrow(player, enriched, this.currentTurnDarts.length);
    }

    // Prüfen, ob nur noch 1 Spieler am Leben ist
    const survivors = this.players.filter(p => !p.isEliminated && p.lives > 0);
    if (survivors.length <= 1) {
      this.finishTurn(player);
      this.handleMatchWin(survivors[0] || player);
      return;
    }

    // Falls der aktive Spieler sich selbst eliminiert hat oder 3 Darts geworfen wurden -> nächster Spieler
    if (player.isEliminated || this.currentTurnDarts.length >= 3) {
      this.finishTurn(player);
      this.advanceTurn();
    } else {
      if (this.onStateChange) this.onStateChange();
    }
  }

  finishTurn(player) {
    player.turnHistory.push({
      darts: [...this.currentTurnDarts],
      livesAfter: player.lives,
      isKiller: player.isKiller
    });
    if (this.onTurnEnd) {
      this.onTurnEnd(player, 0, false, false);
    }
    this.currentTurnDarts = [];
  }

  advanceTurn() {
    const survivors = this.players.filter(p => !p.isEliminated && p.lives > 0);
    if (survivors.length <= 1) {
      this.handleMatchWin(survivors[0] || this.players[0]);
      return;
    }

    let nextIdx = (this.currentPlayerIndex + 1) % this.players.length;
    let safety = 0;
    while (this.players[nextIdx].isEliminated && safety < this.players.length) {
      nextIdx = (nextIdx + 1) % this.players.length;
      safety++;
    }

    this.currentPlayerIndex = nextIdx;
    if (this.onStateChange) this.onStateChange();
    this.triggerBotIfActive();
  }

  handleMatchWin(player) {
    this.isMatchOver = true;
    this.winner = player;
    if (this.onMatchWon) this.onMatchWon(player);
    if (this.onStateChange) this.onStateChange();
  }

  triggerBotIfActive() {
    if (this.isMatchOver) return;
    const current = this.getCurrentPlayer();
    if (current && current.isBot && !current.isEliminated) {
      setTimeout(() => this.executeBotTurn(), 600);
    }
  }

  executeBotTurn() {
    if (this.isMatchOver) return;
    const bot = this.getCurrentPlayer();
    if (!bot || !bot.isBot) return;

    if (this.phase === 'ASSIGN_NUMBERS') {
      const dart = simulateKillerBotThrow(bot, this.players, { phase: 'ASSIGN_NUMBERS' }, bot.botAverage);
      this.recordDart(dart);
      return;
    }

    let thrown = 0;
    const interval = setInterval(() => {
      if (
        this.isMatchOver ||
        !this.getCurrentPlayer() ||
        this.getCurrentPlayer().id !== bot.id ||
        bot.isEliminated
      ) {
        clearInterval(interval);
        return;
      }

      const dart = simulateKillerBotThrow(
        bot,
        this.players,
        { phase: 'PLAY', hitRule: this.hitRule, selfSuicide: this.selfSuicide },
        bot.botAverage
      );
      thrown++;
      this.recordDart(dart);

      if (
        this.isMatchOver ||
        this.getCurrentPlayer().id !== bot.id ||
        bot.isEliminated ||
        thrown >= 3
      ) {
        clearInterval(interval);
      }
    }, 600);
  }
}

/* ==========================================================================
   2. HALVE-IT / SPLIT SCORE ENGINE
   ========================================================================== */
export const HALVE_IT_PRESETS = {
  SPLIT_SCORE: {
    startScore: 40,
    rounds: [
      { label: '15', shortLabel: '15', type: 'NUMBER', value: 15 },
      { label: '16', shortLabel: '16', type: 'NUMBER', value: 16 },
      { label: 'Beliebiges Doppel', shortLabel: 'DOUBLE', type: 'ANY_DOUBLE' },
      { label: '17', shortLabel: '17', type: 'NUMBER', value: 17 },
      { label: '18', shortLabel: '18', type: 'NUMBER', value: 18 },
      { label: 'Beliebiges Triple', shortLabel: 'TRIPLE', type: 'ANY_TRIPLE' },
      { label: '19', shortLabel: '19', type: 'NUMBER', value: 19 },
      { label: '20', shortLabel: '20', type: 'NUMBER', value: 20 },
      { label: 'Bull (25 / 50)', shortLabel: 'BULL', type: 'BULL' }
    ]
  },
  PUB_41: {
    startScore: 0,
    rounds: [
      { label: '20', shortLabel: '20', type: 'NUMBER', value: 20 },
      { label: '19', shortLabel: '19', type: 'NUMBER', value: 19 },
      { label: 'Beliebiges Doppel', shortLabel: 'DOUBLE', type: 'ANY_DOUBLE' },
      { label: '18', shortLabel: '18', type: 'NUMBER', value: 18 },
      { label: '17', shortLabel: '17', type: 'NUMBER', value: 17 },
      { label: 'Beliebiges Triple', shortLabel: 'TRIPLE', type: 'ANY_TRIPLE' },
      { label: '16', shortLabel: '16', type: 'NUMBER', value: 16 },
      { label: 'Exakt 41 (3-Dart Summe)', shortLabel: '41', type: 'EXACT_41' },
      { label: 'Bull (25 / 50)', shortLabel: 'BULL', type: 'BULL' }
    ]
  }
};

export class HalveItEngine {
  constructor(config = {}) {
    this.gameMode = 'HALVE_IT';
    this.presetKey = config.halveItPreset || 'SPLIT_SCORE'; // 'SPLIT_SCORE' | 'PUB_41'
    const preset = HALVE_IT_PRESETS[this.presetKey] || HALVE_IT_PRESETS.SPLIT_SCORE;
    this.startScore = preset.startScore;
    this.roundsList = preset.rounds;
    this.inputMode = 'DARTS';

    this.players = (config.players && config.players.length > 0)
      ? config.players.map(p => this.createPlayer(p))
      : [
          this.createPlayer({ id: 'p1', name: 'Spieler 1', isBot: false }),
          this.createPlayer({ id: 'bot', name: 'DartBot', isBot: true, botAverage: 60 })
        ];

    this.roundIndex = 0;
    this.currentPlayerIndex = 0;
    this.isMatchOver = false;
    this.winner = null;
    this.currentTurnDarts = [];

    this.historyStack = [];
    this.redoStack = [];

    this.onStateChange = null;
    this.onDartThrow = null;
    this.onTurnEnd = null;
    this.onScoreHalved = null;
    this.onMatchWon = null;
  }

  supportsSumInput() {
    return false;
  }

  createPlayer(p) {
    return {
      id: p.id || 'p_' + Math.random().toString(36).substring(2, 9),
      name: p.name || 'Spieler',
      isBot: !!p.isBot,
      botAverage: p.botAverage || 60,
      color: p.color || '#00e5ff',
      currentScore: this.startScore,
      turnHistory: [],
      stats: {
        totalDarts: 0,
        targetHits: 0,
        halvedCount: 0,
        peakScore: this.startScore
      }
    };
  }

  getCurrentPlayer() {
    return this.players[this.currentPlayerIndex];
  }

  getCurrentRoundDef() {
    return this.roundsList[Math.min(this.roundIndex, this.roundsList.length - 1)];
  }

  getActiveTargetSegments() {
    if (this.isMatchOver) return [];
    const r = this.getCurrentRoundDef();
    if (!r) return [];

    if (r.type === 'NUMBER') {
      return [`T${r.value}`, `D${r.value}`, `S${r.value}`];
    }
    if (r.type === 'ANY_DOUBLE') {
      return [...BOARD_SEGMENTS.map(n => `D${n}`), 'BULL'];
    }
    if (r.type === 'ANY_TRIPLE') {
      return BOARD_SEGMENTS.map(n => `T${n}`);
    }
    if (r.type === 'BULL') {
      return ['BULL', '25'];
    }
    if (r.type === 'EXACT_41') {
      const sumSoFar = this.currentTurnDarts.reduce((acc, d) => acc + (d.score || 0), 0);
      const needed = 41 - sumSoFar;
      const left = 3 - this.currentTurnDarts.length;
      if (needed <= 0) return [];
      if (left === 3) return ['S20', 'S19'];
      if (left === 2) {
        if (needed > 20 && needed <= 40) return [`S${Math.min(20, needed - 1)}`];
        if (needed > 1 && needed <= 20) return [`S${needed - 1}`];
      }
      if (left === 1) {
        if (needed <= 20) return [`S${needed}`];
        if (needed === 25) return ['25'];
        if (needed === 50) return ['BULL'];
        if (needed <= 40 && needed % 2 === 0) return [`D${needed / 2}`];
        if (needed <= 60 && needed % 3 === 0) return [`T${needed / 3}`];
      }
    }
    return [];
  }

  createSnapshot() {
    return JSON.stringify({
      gameMode: this.gameMode,
      presetKey: this.presetKey,
      startScore: this.startScore,
      roundsList: this.roundsList,
      roundIndex: this.roundIndex,
      currentPlayerIndex: this.currentPlayerIndex,
      isMatchOver: this.isMatchOver,
      winnerId: this.winner ? this.winner.id : null,
      currentTurnDarts: this.currentTurnDarts,
      players: this.players
    });
  }

  restoreSnapshot(jsonStr) {
    const data = JSON.parse(jsonStr);
    this.gameMode = data.gameMode;
    this.presetKey = data.presetKey;
    this.startScore = data.startScore;
    this.roundsList = data.roundsList;
    this.roundIndex = data.roundIndex;
    this.currentPlayerIndex = data.currentPlayerIndex;
    this.isMatchOver = data.isMatchOver;
    this.currentTurnDarts = data.currentTurnDarts || [];
    this.players = data.players;
    this.winner = data.winnerId ? this.players.find(p => p.id === data.winnerId) : null;
  }

  saveHistory() {
    this.historyStack.push(this.createSnapshot());
    this.redoStack = [];
  }

  undo() {
    if (this.historyStack.length === 0) return false;
    this.redoStack.push(this.createSnapshot());
    this.restoreSnapshot(this.historyStack.pop());
    if (this.onStateChange) this.onStateChange();
    return true;
  }

  redo() {
    if (this.redoStack.length === 0) return false;
    this.historyStack.push(this.createSnapshot());
    this.restoreSnapshot(this.redoStack.pop());
    if (this.onStateChange) this.onStateChange();
    return true;
  }

  evaluateDartForRound(dart, roundDef) {
    if (roundDef.type === 'NUMBER') {
      const hit = dart.value === roundDef.value && dart.score > 0;
      return { isHit: hit, earnedPoints: hit ? dart.score : 0 };
    }
    if (roundDef.type === 'ANY_DOUBLE') {
      const hit = !!dart.isDouble; // inkl. BULL (D25)
      return { isHit: hit, earnedPoints: hit ? dart.score : 0 };
    }
    if (roundDef.type === 'ANY_TRIPLE') {
      const hit = !!dart.isTriple;
      return { isHit: hit, earnedPoints: hit ? dart.score : 0 };
    }
    if (roundDef.type === 'BULL') {
      const hit = dart.label === 'BULL' || dart.label === '25';
      return { isHit: hit, earnedPoints: hit ? dart.score : 0 };
    }
    // EXACT_41 wird erst nach dem 3. Dart der Aufnahme als Gesamtsumme ausgewertet
    return { isHit: false, earnedPoints: 0 };
  }

  recordDart(dartInput) {
    if (this.isMatchOver) return;
    this.saveHistory();

    const dart = typeof dartInput === 'string' ? parseSegment(dartInput) : dartInput;
    const player = this.getCurrentPlayer();
    const roundDef = this.getCurrentRoundDef();

    player.stats.totalDarts++;
    const { isHit, earnedPoints } = this.evaluateDartForRound(dart, roundDef);

    if (roundDef.type !== 'EXACT_41' && isHit) {
      player.currentScore += earnedPoints;
      player.stats.targetHits++;
      if (player.currentScore > player.stats.peakScore) {
        player.stats.peakScore = player.currentScore;
      }
    }

    const enriched = { ...dart, isHit, earnedPoints };
    this.currentTurnDarts.push(enriched);

    if (this.onDartThrow) {
      this.onDartThrow(player, enriched, this.currentTurnDarts.length);
    }

    if (this.currentTurnDarts.length >= 3) {
      this.finishTurn(player, roundDef);
      this.advanceTurn();
    } else {
      if (this.onStateChange) this.onStateChange();
    }
  }

  finishTurn(player, roundDef) {
    let turnPoints = 0;
    let wasHalved = false;

    if (roundDef.type === 'EXACT_41') {
      const rawSum = this.currentTurnDarts.reduce((acc, d) => acc + (d.score || 0), 0);
      if (rawSum === 41) {
        turnPoints = 41;
        player.currentScore += 41;
        player.stats.targetHits++;
        if (player.currentScore > player.stats.peakScore) {
          player.stats.peakScore = player.currentScore;
        }
      } else {
        wasHalved = true;
      }
    } else {
      const hitsCount = this.currentTurnDarts.filter(d => d.isHit).length;
      turnPoints = this.currentTurnDarts.reduce((acc, d) => acc + (d.earnedPoints || 0), 0);
      if (hitsCount === 0) {
        wasHalved = true;
      }
    }

    if (wasHalved) {
      const before = player.currentScore;
      // Ungerade Punktzahlen werden beim Halbieren aufgerundet
      player.currentScore = Math.ceil(player.currentScore / 2);
      turnPoints = player.currentScore - before;
      player.stats.halvedCount++;
      if (this.onScoreHalved) {
        this.onScoreHalved(player, player.currentScore, roundDef.shortLabel);
      }
    }

    player.turnHistory.push({
      roundIndex: this.roundIndex,
      roundLabel: roundDef.shortLabel,
      darts: [...this.currentTurnDarts],
      turnPoints,
      wasHalved,
      scoreAfter: player.currentScore
    });

    if (this.onTurnEnd) {
      this.onTurnEnd(player, Math.max(0, turnPoints), false, false);
    }
    this.currentTurnDarts = [];
  }

  advanceTurn() {
    const nextIdx = (this.currentPlayerIndex + 1) % this.players.length;
    if (nextIdx === 0) {
      this.roundIndex++;
      if (this.roundIndex >= this.roundsList.length) {
        this.evaluateWinner();
        return;
      }
    }

    this.currentPlayerIndex = nextIdx;
    if (this.onStateChange) this.onStateChange();
    this.triggerBotIfActive();
  }

  evaluateWinner() {
    this.isMatchOver = true;
    const sorted = [...this.players].sort((a, b) => {
      if (b.currentScore !== a.currentScore) return b.currentScore - a.currentScore;
      return a.stats.halvedCount - b.stats.halvedCount;
    });
    this.winner = sorted[0];
    if (this.onMatchWon) this.onMatchWon(this.winner);
    if (this.onStateChange) this.onStateChange();
  }

  triggerBotIfActive() {
    if (this.isMatchOver) return;
    const current = this.getCurrentPlayer();
    if (current && current.isBot) {
      setTimeout(() => this.executeBotTurn(), 600);
    }
  }

  executeBotTurn() {
    if (this.isMatchOver) return;
    const bot = this.getCurrentPlayer();
    if (!bot || !bot.isBot) return;

    const roundBefore = this.roundIndex;
    let thrown = 0;
    const interval = setInterval(() => {
      if (
        this.isMatchOver ||
        !this.getCurrentPlayer() ||
        this.getCurrentPlayer().id !== bot.id ||
        this.roundIndex !== roundBefore
      ) {
        clearInterval(interval);
        return;
      }

      const roundDef = this.getCurrentRoundDef();
      const dart = simulateHalveItBotThrow(roundDef, this.currentTurnDarts, bot.botAverage);
      thrown++;
      this.recordDart(dart);

      if (
        this.isMatchOver ||
        this.getCurrentPlayer().id !== bot.id ||
        this.roundIndex !== roundBefore ||
        thrown >= 3
      ) {
        clearInterval(interval);
      }
    }, 600);
  }
}

/* ==========================================================================
   3. JDC CHALLENGE ENGINE (Offizielles 3-Phasen Academy Regelwerk)
   ========================================================================== */
export class JdcChallengeEngine {
  constructor(config = {}) {
    this.gameMode = 'JDC_CHALLENGE';
    this.totalRounds = 19; // 6 (Shanghai 10-15) + 7 (21 Doubles) + 6 (Shanghai 15-20)
    this.inputMode = 'DARTS';

    this.players = (config.players && config.players.length > 0)
      ? config.players.map(p => this.createPlayer(p))
      : [this.createPlayer({ id: 'p1', name: 'Spieler 1', isBot: false })];

    this.roundIndex = 0; // 0..18
    this.currentPlayerIndex = 0;
    this.isMatchOver = false;
    this.winner = null;
    this.currentTurnDarts = [];

    this.historyStack = [];
    this.redoStack = [];

    this.onStateChange = null;
    this.onDartThrow = null;
    this.onTurnEnd = null;
    this.onJdcShanghaiBonus = null;
    this.onMatchWon = null;
  }

  supportsSumInput() {
    return false;
  }

  createPlayer(p) {
    return {
      id: p.id || 'p_' + Math.random().toString(36).substring(2, 9),
      name: p.name || 'Spieler',
      isBot: !!p.isBot,
      botAverage: p.botAverage || 60,
      color: p.color || '#00e5ff',
      currentScore: 0,
      phaseScores: {
        phase1: 0, // Shanghai 10–15
        phase2: 0, // Doubles D1–D20 + Bull
        phase3: 0  // Shanghai 15–20
      },
      turnHistory: [],
      stats: {
        totalDarts: 0,
        shanghaiBonuses: 0,
        phase2DoublesHit: 0,
        phase2BullHit: false
      }
    };
  }

  getCurrentPlayer() {
    return this.players[this.currentPlayerIndex];
  }

  getCurrentPhase() {
    if (this.roundIndex < 6) return 1;
    if (this.roundIndex < 13) return 2;
    return 3;
  }

  /**
   * Gibt die Ziel-Information für den AKTUELLEN einzelnen Dart zurück!
   * In Phase 2 wechselt das Ziel nach jedem einzelnen Dart (D1 -> D2 -> D3 ... -> BULL).
   */
  getCurrentDartTargetInfo() {
    const phase = this.getCurrentPhase();
    const dartIdx = Math.min(2, this.currentTurnDarts.length);

    if (phase === 1) {
      const num = 10 + this.roundIndex; // 10..15
      return {
        phase: 1,
        phaseTitle: 'Phase 1: Shanghai 10–15',
        number: num,
        label: `Shanghai ${num}`,
        segmentCodes: [`T${num}`, `D${num}`, `S${num}`]
      };
    }

    if (phase === 2) {
      const p2Turn = this.roundIndex - 6; // 0..6
      const ordinal = p2Turn * 3 + dartIdx + 1; // 1..21
      const isBull = ordinal === 21;
      const segCode = isBull ? 'BULL' : `D${ordinal}`;

      // Auch die 3 Ziele dieser Aufnahme auflisten (z. B. [D1, D2, D3])
      const turnTargets = [0, 1, 2].map(i => {
        const ord = p2Turn * 3 + i + 1;
        return ord === 21 ? 'BULL' : `D${ord}`;
      });

      return {
        phase: 2,
        phaseTitle: 'Phase 2: Doubles Around the World',
        ordinal,
        isBull,
        segmentCode: segCode,
        label: isBull ? 'BULLSEYE (100 Pkt)' : `${segCode} (50 Pkt)`,
        turnTargets,
        segmentCodes: [segCode]
      };
    }

    // Phase 3: roundIndex 13..18 -> Zahlen 15..20
    const num = 15 + (this.roundIndex - 13);
    return {
      phase: 3,
      phaseTitle: 'Phase 3: Shanghai 15–20',
      number: num,
      label: `Shanghai ${num}`,
      segmentCodes: [`T${num}`, `D${num}`, `S${num}`]
    };
  }

  getActiveTargetSegments() {
    if (this.isMatchOver) return [];
    const info = this.getCurrentDartTargetInfo();
    return info ? info.segmentCodes : [];
  }

  getPlayerShirtRank(player) {
    return getJdcShirtRank(player ? player.currentScore : 0);
  }

  createSnapshot() {
    return JSON.stringify({
      gameMode: this.gameMode,
      roundIndex: this.roundIndex,
      currentPlayerIndex: this.currentPlayerIndex,
      isMatchOver: this.isMatchOver,
      winnerId: this.winner ? this.winner.id : null,
      currentTurnDarts: this.currentTurnDarts,
      players: this.players
    });
  }

  restoreSnapshot(jsonStr) {
    const data = JSON.parse(jsonStr);
    this.gameMode = data.gameMode;
    this.roundIndex = data.roundIndex;
    this.currentPlayerIndex = data.currentPlayerIndex;
    this.isMatchOver = data.isMatchOver;
    this.currentTurnDarts = data.currentTurnDarts || [];
    this.players = data.players;
    this.winner = data.winnerId ? this.players.find(p => p.id === data.winnerId) : null;
  }

  saveHistory() {
    this.historyStack.push(this.createSnapshot());
    this.redoStack = [];
  }

  undo() {
    if (this.historyStack.length === 0) return false;
    this.redoStack.push(this.createSnapshot());
    this.restoreSnapshot(this.historyStack.pop());
    if (this.onStateChange) this.onStateChange();
    return true;
  }

  redo() {
    if (this.redoStack.length === 0) return false;
    this.historyStack.push(this.createSnapshot());
    this.restoreSnapshot(this.redoStack.pop());
    if (this.onStateChange) this.onStateChange();
    return true;
  }

  recordDart(dartInput) {
    if (this.isMatchOver) return;
    this.saveHistory();

    const dart = typeof dartInput === 'string' ? parseSegment(dartInput) : dartInput;
    const player = this.getCurrentPlayer();
    const targetInfo = this.getCurrentDartTargetInfo();

    player.stats.totalDarts++;
    let earnedPoints = 0;
    let isHit = false;

    if (targetInfo.phase === 1 || targetInfo.phase === 3) {
      if (dart.value === targetInfo.number && dart.score > 0) {
        isHit = true;
        earnedPoints = dart.score;
      }
      if (targetInfo.phase === 1) player.phaseScores.phase1 += earnedPoints;
      else player.phaseScores.phase3 += earnedPoints;
    } else {
      // Phase 2: Exakt 1 Dart pro Doppel (50 Pkt) bzw. Bullseye (100 Pkt)
      if (targetInfo.isBull) {
        if (dart.label === 'BULL') {
          isHit = true;
          earnedPoints = 100;
          player.stats.phase2DoublesHit++;
          player.stats.phase2BullHit = true;
        }
      } else if (dart.isDouble && dart.value === targetInfo.ordinal) {
        isHit = true;
        earnedPoints = 50;
        player.stats.phase2DoublesHit++;
      }
      player.phaseScores.phase2 += earnedPoints;
    }

    player.currentScore += earnedPoints;

    const enriched = {
      ...dart,
      score: earnedPoints,
      rawScore: dart.score,
      isHit,
      targetLabel: targetInfo.phase === 2 ? targetInfo.segmentCode : `${targetInfo.number}`
    };
    this.currentTurnDarts.push(enriched);

    if (this.onDartThrow) {
      this.onDartThrow(player, enriched, this.currentTurnDarts.length);
    }

    if (this.currentTurnDarts.length >= 3) {
      this.finishTurn(player, targetInfo);
      this.advanceTurn();
    } else {
      if (this.onStateChange) this.onStateChange();
    }
  }

  finishTurn(player, lastTargetInfo) {
    let shanghaiBonus = 0;

    if (lastTargetInfo.phase === 1 || lastTargetInfo.phase === 3) {
      const num = lastTargetInfo.number;
      const hasS = this.currentTurnDarts.some(d => d.value === num && d.multiplier === 1);
      const hasD = this.currentTurnDarts.some(d => d.value === num && d.multiplier === 2);
      const hasT = this.currentTurnDarts.some(d => d.value === num && d.multiplier === 3);

      if (hasS && hasD && hasT) {
        shanghaiBonus = 100;
        player.currentScore += 100;
        player.stats.shanghaiBonuses++;
        if (lastTargetInfo.phase === 1) player.phaseScores.phase1 += 100;
        else player.phaseScores.phase3 += 100;

        if (this.onJdcShanghaiBonus) {
          this.onJdcShanghaiBonus(player, num);
        }
      }
    }

    const turnPoints = this.currentTurnDarts.reduce((acc, d) => acc + (d.score || 0), 0) + shanghaiBonus;

    player.turnHistory.push({
      roundIndex: this.roundIndex,
      phase: lastTargetInfo.phase,
      darts: [...this.currentTurnDarts],
      shanghaiBonus,
      turnPoints,
      totalAfter: player.currentScore
    });

    if (this.onTurnEnd) {
      this.onTurnEnd(player, turnPoints, false, false);
    }
    this.currentTurnDarts = [];
  }

  advanceTurn() {
    const nextIdx = (this.currentPlayerIndex + 1) % this.players.length;
    if (nextIdx === 0) {
      this.roundIndex++;
      if (this.roundIndex >= this.totalRounds) {
        this.evaluateWinner();
        return;
      }
    }

    this.currentPlayerIndex = nextIdx;
    if (this.onStateChange) this.onStateChange();
    this.triggerBotIfActive();
  }

  evaluateWinner() {
    this.isMatchOver = true;
    const sorted = [...this.players].sort((a, b) => {
      if (b.currentScore !== a.currentScore) return b.currentScore - a.currentScore;
      return b.stats.phase2DoublesHit - a.stats.phase2DoublesHit;
    });
    this.winner = sorted[0];
    if (this.onMatchWon) this.onMatchWon(this.winner);
    if (this.onStateChange) this.onStateChange();
  }

  triggerBotIfActive() {
    if (this.isMatchOver) return;
    const current = this.getCurrentPlayer();
    if (current && current.isBot) {
      setTimeout(() => this.executeBotTurn(), 600);
    }
  }

  executeBotTurn() {
    if (this.isMatchOver) return;
    const bot = this.getCurrentPlayer();
    if (!bot || !bot.isBot) return;

    const roundBefore = this.roundIndex;
    let thrown = 0;
    const interval = setInterval(() => {
      if (
        this.isMatchOver ||
        !this.getCurrentPlayer() ||
        this.getCurrentPlayer().id !== bot.id ||
        this.roundIndex !== roundBefore
      ) {
        clearInterval(interval);
        return;
      }

      const info = this.getCurrentDartTargetInfo();
      const dart = simulateJdcBotThrow(info.phase, info, this.currentTurnDarts, bot.botAverage);
      thrown++;
      this.recordDart(dart);

      if (
        this.isMatchOver ||
        this.getCurrentPlayer().id !== bot.id ||
        this.roundIndex !== roundBefore ||
        thrown >= 3
      ) {
        clearInterval(interval);
      }
    }, 600);
  }
}
