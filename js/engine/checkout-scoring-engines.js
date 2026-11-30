/**
 * Checkout- & Scoring-Trainings-Engines:
 * 1. Checkout121Engine (121 Checkout-Ladder)
 * 2. Catch40Engine (Catch 40 Checkout-Benchmark 61–100)
 * 3. CountUpEngine (Count-Up / Highscore & Segment-Scoring)
 */

import {
  parseSegment,
  decomposeSumToDarts,
  nextCheckableScore,
  prevCheckableScore,
  getTrainingCheckoutAdvice,
  simulateCheckoutTrainingBotThrow,
  simulateCountUpBotThrow
} from './darts-math.js';

/* ==========================================================================
   1. 121 CHECKOUT-LADDER ENGINE
   ========================================================================== */
export class Checkout121Engine {
  constructor(config = {}) {
    this.gameMode = 'CHECKOUT_121';
    this.dartLimit = parseInt(config.c121DartLimit, 10) || 9; // 6, 9, 12 Darts pro Stufe
    this.failRule = config.c121FailRule || 'MINUS_ONE'; // 'MINUS_ONE' | 'SAFE_HAVEN' | 'RESET_121'
    this.endMode = config.c121EndMode || 'ATTEMPTS'; // 'ATTEMPTS' | 'TARGET'
    this.maxAttempts = parseInt(config.c121MaxAttempts, 10) || 15; // 10, 15, 20 Stufenversuche
    this.targetGoal = nextCheckableScore(parseInt(config.c121TargetGoal, 10) || 130); // z. B. 125, 130, 140, 170
    this.inputMode = config.inputMode || 'DARTS';

    this.players = (config.players && config.players.length > 0)
      ? config.players.map(p => this.createPlayer(p))
      : [this.createPlayer({ id: 'p1', name: 'Spieler 1', isBot: false })];

    this.currentPlayerIndex = 0;
    this.isMatchOver = false;
    this.winner = null;
    this.currentTurnDarts = [];

    this.historyStack = [];
    this.redoStack = [];

    this.onStateChange = null;
    this.onDartThrow = null;
    this.onTurnEnd = null;
    this.onBust = null;
    this.onStageCleared = null;
    this.onStageFailed = null;
    this.onMatchWon = null;
    this.on180 = null;
  }

  supportsSumInput() {
    return true;
  }

  createPlayer(p) {
    return {
      id: p.id || 'p_' + Math.random().toString(36).substring(2, 9),
      name: p.name || 'Spieler',
      isBot: !!p.isBot,
      botAverage: p.botAverage || 60,
      color: p.color || '#00e5ff',
      favDouble: p.favDouble || null,
      targetLevel: 121,
      safeHavenLevel: 121,
      currentScore: 121, // Aktueller Restwert innerhalb der laufenden Stufe
      turnStartScore: 121,
      attemptDartsUsed: 0,
      attemptsCompleted: 0,
      turnHistory: [],
      stageHistory: [], // [{ target, cleared, dartsUsed, nextTarget }]
      stats: {
        totalDarts: 0,
        totalScore: 0,
        stagesCleared: 0,
        stagesFailed: 0,
        highestChecked: 0,
        highestReachedLevel: 121,
        doubleAttempts: 0,
        doubleHits: 0,
        highestFinish: 0,
        bestStageDarts: null,
        count180: 0,
        count140Plus: 0,
        count100Plus: 0,
        count60Plus: 0,
        highestTurn: 0
      }
    };
  }

  getCurrentPlayer() {
    return this.players[this.currentPlayerIndex];
  }

  getRemainingForSumInput(player) {
    return player ? player.currentScore : 0;
  }

  getActiveTargetSegments() {
    const p = this.getCurrentPlayer();
    if (!p || this.isMatchOver) return [];
    const totalLeft = Math.max(1, this.dartLimit - p.attemptDartsUsed);
    const turnLeft = Math.max(1, 3 - this.currentTurnDarts.length);
    const advice = getTrainingCheckoutAdvice(p.currentScore, totalLeft, turnLeft, p.favDouble);
    if (advice && advice.length > 0 && advice[0] !== '...') {
      return [advice[0]];
    }
    return [];
  }

  createSnapshot() {
    return JSON.stringify({
      gameMode: this.gameMode,
      dartLimit: this.dartLimit,
      failRule: this.failRule,
      endMode: this.endMode,
      maxAttempts: this.maxAttempts,
      targetGoal: this.targetGoal,
      inputMode: this.inputMode,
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
    this.dartLimit = data.dartLimit;
    this.failRule = data.failRule;
    this.endMode = data.endMode;
    this.maxAttempts = data.maxAttempts;
    this.targetGoal = data.targetGoal;
    this.inputMode = data.inputMode;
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

  isPlayerDone(player) {
    if (this.endMode === 'ATTEMPTS') {
      return player.attemptsCompleted >= this.maxAttempts;
    }
    return false;
  }

  recordDart(dartInput) {
    if (this.isMatchOver) return;
    const player = this.getCurrentPlayer();
    if (!player || this.isPlayerDone(player)) return;

    this.saveHistory();

    if (this.currentTurnDarts.length === 0) {
      player.turnStartScore = player.currentScore;
    }

    const dart = typeof dartInput === 'string' ? parseSegment(dartInput) : dartInput;
    const prevScore = player.currentScore;
    const remaining = prevScore - dart.score;

    const isDoubleAttempt = (prevScore <= 50 && (prevScore % 2 === 0 || prevScore === 50));
    if (isDoubleAttempt) {
      player.stats.doubleAttempts++;
    }

    let isBust = false;
    let isCheckout = false;

    if (remaining < 0 || remaining === 1) {
      isBust = true;
    } else if (remaining === 0) {
      if (!dart.isDouble) {
        isBust = true;
      } else {
        isCheckout = true;
        player.stats.doubleHits++;
      }
    }

    player.stats.totalDarts++;
    player.attemptDartsUsed++;

    const enrichedDart = { ...dart, isDoubleAttempt, isBust, isCheckout };
    this.currentTurnDarts.push(enrichedDart);

    if (this.onDartThrow) {
      this.onDartThrow(player, enrichedDart, this.currentTurnDarts.length);
    }

    if (isCheckout) {
      player.stats.totalScore += dart.score;
      player.currentScore = 0;
      this.finishTurnRecord(player, false, true);
      this.resolveStageSuccess(player, player.attemptDartsUsed);
      return;
    }

    if (isBust) {
      // Restliche Darts dieser 3er-Aufnahme verfallen bei Bust
      const wastedInVisit = 3 - this.currentTurnDarts.length;
      player.attemptDartsUsed = Math.min(this.dartLimit, player.attemptDartsUsed + wastedInVisit);
      player.currentScore = player.turnStartScore;

      if (this.onBust) this.onBust(player);
      this.finishTurnRecord(player, true, false);

      if (player.attemptDartsUsed >= this.dartLimit) {
        this.resolveStageFailure(player);
      } else {
        this.advanceTurn();
      }
      return;
    }

    // Regulärer Treffer
    player.currentScore = remaining;
    player.stats.totalScore += dart.score;

    // Prüfen, ob das Dart-Budget der Stufe erschöpft ist oder die 3-Dart-Aufnahme endet
    if (player.attemptDartsUsed >= this.dartLimit) {
      this.finishTurnRecord(player, false, false);
      this.resolveStageFailure(player);
    } else if (this.currentTurnDarts.length >= 3) {
      player.turnStartScore = player.currentScore;
      this.finishTurnRecord(player, false, false);
      this.advanceTurn();
    } else {
      if (this.onStateChange) this.onStateChange();
    }
  }

  recordTurnSum(sumScore, dartsThrown = 3, doubleAttempts = 0, isCheckout = false) {
    if (this.isMatchOver) return [];
    const player = this.getCurrentPlayer();
    if (!player || this.isPlayerDone(player)) return [];

    this.saveHistory();
    player.turnStartScore = player.currentScore;
    const prevScore = player.currentScore;
    const remaining = prevScore - sumScore;
    const maxVisitDarts = Math.min(3, this.dartLimit - player.attemptDartsUsed);
    const effectiveDarts = isCheckout ? Math.min(dartsThrown, maxVisitDarts) : maxVisitDarts;

    player.stats.doubleAttempts += doubleAttempts;

    let isBust = false;
    if (remaining < 0 || remaining === 1) {
      isBust = true;
    } else if (remaining === 0) {
      isCheckout = true;
      player.stats.doubleHits++;
    }

    const simulatedDarts = decomposeSumToDarts(sumScore, effectiveDarts, isCheckout);
    this.currentTurnDarts = simulatedDarts;
    player.stats.totalDarts += effectiveDarts;
    player.attemptDartsUsed += effectiveDarts;

    if (isCheckout) {
      player.stats.totalScore += sumScore;
      player.currentScore = 0;
      this.finishTurnRecord(player, false, true, sumScore);
      this.resolveStageSuccess(player, player.attemptDartsUsed);
      return simulatedDarts;
    }

    if (isBust) {
      player.attemptDartsUsed = Math.min(this.dartLimit, player.attemptDartsUsed + (maxVisitDarts - effectiveDarts));
      player.currentScore = player.turnStartScore;
      if (this.onBust) this.onBust(player);
      this.finishTurnRecord(player, true, false, 0);

      if (player.attemptDartsUsed >= this.dartLimit) {
        this.resolveStageFailure(player);
      } else {
        this.advanceTurn();
      }
      return simulatedDarts;
    }

    player.currentScore = remaining;
    player.stats.totalScore += sumScore;
    player.turnStartScore = remaining;
    this.finishTurnRecord(player, false, false, sumScore);

    if (player.attemptDartsUsed >= this.dartLimit) {
      this.resolveStageFailure(player);
    } else {
      this.advanceTurn();
    }
    return simulatedDarts;
  }

  finishTurnRecord(player, bust, checkout, explicitSum = null) {
    const turnSum = explicitSum !== null
      ? explicitSum
      : (bust ? 0 : this.currentTurnDarts.reduce((acc, d) => acc + (d.score || 0), 0));

    if (!bust) {
      if (turnSum === 180) {
        player.stats.count180++;
        if (this.on180) this.on180(player);
      } else if (turnSum >= 140) {
        player.stats.count140Plus++;
      } else if (turnSum >= 100) {
        player.stats.count100Plus++;
      } else if (turnSum >= 60) {
        player.stats.count60Plus++;
      }
      if (turnSum > player.stats.highestTurn) {
        player.stats.highestTurn = turnSum;
      }
    }

    player.turnHistory.push({
      targetLevel: player.targetLevel,
      darts: [...this.currentTurnDarts],
      sum: turnSum,
      bust: !!bust,
      checkout: !!checkout,
      remaining: player.currentScore
    });

    if (this.onTurnEnd) {
      this.onTurnEnd(player, turnSum, bust, checkout);
    }
    this.currentTurnDarts = [];
  }

  resolveStageSuccess(player, dartsUsed) {
    const clearedLevel = player.targetLevel;
    player.attemptsCompleted++;
    player.stats.stagesCleared++;

    if (clearedLevel > player.stats.highestChecked) {
      player.stats.highestChecked = clearedLevel;
      player.stats.highestFinish = clearedLevel;
    }
    if (player.stats.bestStageDarts === null || dartsUsed < player.stats.bestStageDarts) {
      player.stats.bestStageDarts = dartsUsed;
    }

    const nextTarget = clearedLevel >= 170 ? 170 : nextCheckableScore(clearedLevel + 1);
    player.stageHistory.push({
      target: clearedLevel,
      cleared: true,
      dartsUsed,
      nextTarget
    });

    player.targetLevel = nextTarget;
    if (this.failRule === 'SAFE_HAVEN') {
      player.safeHavenLevel = Math.max(player.safeHavenLevel, nextTarget);
    }
    if (nextTarget > player.stats.highestReachedLevel) {
      player.stats.highestReachedLevel = nextTarget;
    }
    player.currentScore = nextTarget;
    player.turnStartScore = nextTarget;
    player.attemptDartsUsed = 0;

    if (this.onStageCleared) {
      this.onStageCleared(player, clearedLevel, dartsUsed, nextTarget);
    }

    // Im Zielstufen-Modus sofortiger Sieg, wenn Ziel gecheckt wurde!
    if (this.endMode === 'TARGET' && clearedLevel >= this.targetGoal) {
      this.handleMatchWin(player);
      return;
    }

    this.advanceTurn();
  }

  resolveStageFailure(player) {
    const failedLevel = player.targetLevel;
    player.attemptsCompleted++;
    player.stats.stagesFailed++;

    let nextTarget = failedLevel;
    if (this.failRule === 'RESET_121') {
      nextTarget = 121;
    } else if (this.failRule === 'SAFE_HAVEN') {
      nextTarget = Math.max(player.safeHavenLevel, 121);
    } else {
      // Standard MINUS_ONE (Minimum 121)
      nextTarget = prevCheckableScore(failedLevel - 1, 121);
    }

    player.stageHistory.push({
      target: failedLevel,
      cleared: false,
      dartsUsed: this.dartLimit,
      nextTarget
    });

    player.targetLevel = nextTarget;
    player.currentScore = nextTarget;
    player.turnStartScore = nextTarget;
    player.attemptDartsUsed = 0;

    if (this.onStageFailed) {
      this.onStageFailed(player, failedLevel, nextTarget);
    }

    this.advanceTurn();
  }

  advanceTurn() {
    if (this.endMode === 'ATTEMPTS' && this.players.every(p => p.attemptsCompleted >= this.maxAttempts)) {
      this.evaluateWinner();
      return;
    }

    let nextIdx = (this.currentPlayerIndex + 1) % this.players.length;
    let safety = 0;
    while (this.isPlayerDone(this.players[nextIdx]) && safety < this.players.length) {
      nextIdx = (nextIdx + 1) % this.players.length;
      safety++;
    }

    this.currentPlayerIndex = nextIdx;
    if (this.onStateChange) this.onStateChange();
    this.triggerBotIfActive();
  }

  evaluateWinner() {
    this.isMatchOver = true;
    const sorted = [...this.players].sort((a, b) => {
      if (b.targetLevel !== a.targetLevel) return b.targetLevel - a.targetLevel;
      if (b.stats.stagesCleared !== a.stats.stagesCleared) return b.stats.stagesCleared - a.stats.stagesCleared;
      if (b.stats.highestChecked !== a.stats.highestChecked) return b.stats.highestChecked - a.stats.highestChecked;
      return a.stats.totalDarts - b.stats.totalDarts;
    });
    this.winner = sorted[0];
    if (this.onMatchWon) this.onMatchWon(this.winner);
    if (this.onStateChange) this.onStateChange();
  }

  handleMatchWin(player) {
    this.isMatchOver = true;
    this.winner = player;
    if (this.onMatchWon) this.onMatchWon(player);
    if (this.onStateChange) this.onStateChange();
  }

  getPlayerAverage(player) {
    if (!player || player.stats.totalDarts === 0) return 0;
    return (player.stats.totalScore / player.stats.totalDarts) * 3;
  }

  getPlayerCheckoutRate(player) {
    if (!player || player.stats.doubleAttempts === 0) return 0;
    return (player.stats.doubleHits / player.stats.doubleAttempts) * 100;
  }

  triggerBotIfActive() {
    if (this.isMatchOver) return;
    const current = this.getCurrentPlayer();
    if (current && current.isBot && !this.isPlayerDone(current)) {
      setTimeout(() => this.executeBotTurn(), 600);
    }
  }

  executeBotTurn() {
    if (this.isMatchOver) return;
    const bot = this.getCurrentPlayer();
    if (!bot || !bot.isBot) return;

    const stageBefore = bot.attemptsCompleted;
    let thrown = 0;
    const interval = setInterval(() => {
      if (
        this.isMatchOver ||
        !this.getCurrentPlayer() ||
        this.getCurrentPlayer().id !== bot.id ||
        bot.attemptsCompleted !== stageBefore
      ) {
        clearInterval(interval);
        return;
      }

      const totalLeft = Math.max(1, this.dartLimit - bot.attemptDartsUsed);
      const turnLeft = Math.max(1, 3 - thrown);
      const dart = simulateCheckoutTrainingBotThrow(bot.currentScore, totalLeft, turnLeft, bot.botAverage);
      thrown++;
      this.recordDart(dart);

      if (
        this.isMatchOver ||
        this.getCurrentPlayer().id !== bot.id ||
        bot.attemptsCompleted !== stageBefore ||
        thrown >= 3
      ) {
        clearInterval(interval);
      }
    }, 600);
  }
}

/* ==========================================================================
   2. CATCH 40 ENGINE (John Part Checkout Drill 61–100)
   ========================================================================== */
export class Catch40Engine {
  constructor(config = {}) {
    this.gameMode = 'CATCH_40';
    this.sessionLength = parseInt(config.catch40Length, 10) || 40; // 40, 20, 10
    this.orderMode = config.catch40Order || 'ASCENDING'; // 'ASCENDING' | 'RANDOM'
    this.dartLimit = 6; // Offiziell immer max. 6 Darts (2 Aufnahmen) pro Aufgabe
    this.inputMode = config.inputMode || 'DARTS';

    this.targetsList = config.targetsList || this.buildTargetsList(this.sessionLength, this.orderMode);

    this.players = (config.players && config.players.length > 0)
      ? config.players.map(p => this.createPlayer(p))
      : [this.createPlayer({ id: 'p1', name: 'Spieler 1', isBot: false })];

    this.currentPlayerIndex = 0;
    this.isMatchOver = false;
    this.winner = null;
    this.currentTurnDarts = [];

    this.historyStack = [];
    this.redoStack = [];

    this.onStateChange = null;
    this.onDartThrow = null;
    this.onTurnEnd = null;
    this.onBust = null;
    this.onCatch40Scored = null;
    this.onMatchWon = null;
  }

  supportsSumInput() {
    return true;
  }

  buildTargetsList(length, order) {
    const full = Array.from({ length: 40 }, (_, i) => 61 + i); // 61..100
    if (order === 'RANDOM') {
      const shuffled = [...full];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      return shuffled.slice(0, Math.min(length, 40));
    }

    // ASCENDING: Bei voller Distanz 61..100; bei 10/20 gleichmäßig über 61..100 inkl. 99/100 verteilt
    if (length >= 40) return full;
    if (length === 20) {
      const list = Array.from({ length: 19 }, (_, i) => 61 + i * 2); // 61, 63, ..., 97
      list.push(100); // inkl. 99-Ersatz: setze 99 & 100 als Klassiker ans Ende
      list[18] = 99;
      return list;
    }
    if (length === 10) {
      return [61, 65, 70, 74, 78, 82, 86, 92, 99, 100];
    }
    return full.slice(0, length);
  }

  createPlayer(p) {
    const firstTarget = this.targetsList[0] || 61;
    return {
      id: p.id || 'p_' + Math.random().toString(36).substring(2, 9),
      name: p.name || 'Spieler',
      isBot: !!p.isBot,
      botAverage: p.botAverage || 60,
      color: p.color || '#00e5ff',
      favDouble: p.favDouble || null,
      currentScore: 0, // Gesammelte Catch-40 Punkte (3 / 2 / 1 / 0)
      targetIndex: 0,
      remainingTargetScore: firstTarget,
      turnStartScore: firstTarget,
      attemptDartsUsed: 0,
      completed: false,
      turnHistory: [],
      stageHistory: [], // [{ target, cleared, dartsUsed, pointsAwarded }]
      stats: {
        totalDarts: 0,
        totalScore: 0,
        checkoutsHit: 0,
        threePointFinishes: 0,
        twoPointFinishes: 0,
        onePointFinishes: 0,
        doubleAttempts: 0,
        doubleHits: 0,
        highestFinish: 0
      }
    };
  }

  getCurrentPlayer() {
    return this.players[this.currentPlayerIndex];
  }

  getCurrentTargetValue(player = this.getCurrentPlayer()) {
    if (!player) return 61;
    return this.targetsList[Math.min(player.targetIndex, this.targetsList.length - 1)] || 100;
  }

  getRemainingForSumInput(player) {
    return player ? player.remainingTargetScore : 0;
  }

  getActiveTargetSegments() {
    const p = this.getCurrentPlayer();
    if (!p || this.isMatchOver || p.completed) return [];
    const totalLeft = Math.max(1, this.dartLimit - p.attemptDartsUsed);
    const turnLeft = Math.max(1, 3 - this.currentTurnDarts.length);
    const advice = getTrainingCheckoutAdvice(p.remainingTargetScore, totalLeft, turnLeft, p.favDouble);
    if (advice && advice.length > 0 && advice[0] !== '...') {
      return [advice[0]];
    }
    return [];
  }

  /**
   * Offizielle Catch-40 Punkteformel:
   * - 2 Darts: 3 Punkte
   * - 3 Darts: 2 Punkte (Sonderregel bei Ziel 99: 3 Punkte!)
   * - 4 bis 6 Darts: 1 Punkt
   * - > 6 Darts / Miss: 0 Punkte
   */
  calculateCatch40Points(targetValue, dartsUsed) {
    if (dartsUsed <= 2) return 3;
    if (dartsUsed === 3) return targetValue === 99 ? 3 : 2;
    if (dartsUsed >= 4 && dartsUsed <= 6) return 1;
    return 0;
  }

  createSnapshot() {
    return JSON.stringify({
      gameMode: this.gameMode,
      sessionLength: this.sessionLength,
      orderMode: this.orderMode,
      dartLimit: this.dartLimit,
      inputMode: this.inputMode,
      targetsList: this.targetsList,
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
    this.sessionLength = data.sessionLength;
    this.orderMode = data.orderMode;
    this.dartLimit = data.dartLimit;
    this.inputMode = data.inputMode;
    this.targetsList = data.targetsList;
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
    if (!player || player.completed) return;

    this.saveHistory();

    if (this.currentTurnDarts.length === 0) {
      player.turnStartScore = player.remainingTargetScore;
    }

    const dart = typeof dartInput === 'string' ? parseSegment(dartInput) : dartInput;
    const prevScore = player.remainingTargetScore;
    const remaining = prevScore - dart.score;

    const isDoubleAttempt = (prevScore <= 50 && (prevScore % 2 === 0 || prevScore === 50));
    if (isDoubleAttempt) player.stats.doubleAttempts++;

    let isBust = false;
    let isCheckout = false;

    if (remaining < 0 || remaining === 1) {
      isBust = true;
    } else if (remaining === 0) {
      if (!dart.isDouble) {
        isBust = true;
      } else {
        isCheckout = true;
        player.stats.doubleHits++;
      }
    }

    player.stats.totalDarts++;
    player.attemptDartsUsed++;

    const enrichedDart = { ...dart, isDoubleAttempt, isBust, isCheckout };
    this.currentTurnDarts.push(enrichedDart);

    if (this.onDartThrow) {
      this.onDartThrow(player, enrichedDart, this.currentTurnDarts.length);
    }

    if (isCheckout) {
      player.stats.totalScore += dart.score;
      player.remainingTargetScore = 0;
      this.finishTurnRecord(player, false, true);
      this.completeCurrentTarget(player, true, player.attemptDartsUsed);
      return;
    }

    if (isBust) {
      const wasted = 3 - this.currentTurnDarts.length;
      player.attemptDartsUsed = Math.min(this.dartLimit, player.attemptDartsUsed + wasted);
      player.remainingTargetScore = player.turnStartScore;

      if (this.onBust) this.onBust(player);
      this.finishTurnRecord(player, true, false);

      if (player.attemptDartsUsed >= this.dartLimit) {
        this.completeCurrentTarget(player, false, this.dartLimit);
      } else {
        this.advanceTurn();
      }
      return;
    }

    player.remainingTargetScore = remaining;
    player.stats.totalScore += dart.score;

    if (player.attemptDartsUsed >= this.dartLimit) {
      this.finishTurnRecord(player, false, false);
      this.completeCurrentTarget(player, false, this.dartLimit);
    } else if (this.currentTurnDarts.length >= 3) {
      player.turnStartScore = player.remainingTargetScore;
      this.finishTurnRecord(player, false, false);
      this.advanceTurn();
    } else {
      if (this.onStateChange) this.onStateChange();
    }
  }

  recordTurnSum(sumScore, dartsThrown = 3, doubleAttempts = 0, isCheckout = false) {
    if (this.isMatchOver) return [];
    const player = this.getCurrentPlayer();
    if (!player || player.completed) return [];

    this.saveHistory();
    player.turnStartScore = player.remainingTargetScore;
    const prevScore = player.remainingTargetScore;
    const remaining = prevScore - sumScore;
    const maxVisitDarts = Math.min(3, this.dartLimit - player.attemptDartsUsed);
    const effectiveDarts = isCheckout ? Math.min(dartsThrown, maxVisitDarts) : maxVisitDarts;

    player.stats.doubleAttempts += doubleAttempts;

    let isBust = false;
    if (remaining < 0 || remaining === 1) {
      isBust = true;
    } else if (remaining === 0) {
      isCheckout = true;
      player.stats.doubleHits++;
    }

    const simulatedDarts = decomposeSumToDarts(sumScore, effectiveDarts, isCheckout);
    this.currentTurnDarts = simulatedDarts;
    player.stats.totalDarts += effectiveDarts;
    player.attemptDartsUsed += effectiveDarts;

    if (isCheckout) {
      player.stats.totalScore += sumScore;
      player.remainingTargetScore = 0;
      this.finishTurnRecord(player, false, true, sumScore);
      this.completeCurrentTarget(player, true, player.attemptDartsUsed);
      return simulatedDarts;
    }

    if (isBust) {
      player.attemptDartsUsed = Math.min(this.dartLimit, player.attemptDartsUsed + (maxVisitDarts - effectiveDarts));
      player.remainingTargetScore = player.turnStartScore;
      if (this.onBust) this.onBust(player);
      this.finishTurnRecord(player, true, false, 0);

      if (player.attemptDartsUsed >= this.dartLimit) {
        this.completeCurrentTarget(player, false, this.dartLimit);
      } else {
        this.advanceTurn();
      }
      return simulatedDarts;
    }

    player.remainingTargetScore = remaining;
    player.stats.totalScore += sumScore;
    player.turnStartScore = remaining;
    this.finishTurnRecord(player, false, false, sumScore);

    if (player.attemptDartsUsed >= this.dartLimit) {
      this.completeCurrentTarget(player, false, this.dartLimit);
    } else {
      this.advanceTurn();
    }
    return simulatedDarts;
  }

  finishTurnRecord(player, bust, checkout, explicitSum = null) {
    const turnSum = explicitSum !== null
      ? explicitSum
      : (bust ? 0 : this.currentTurnDarts.reduce((acc, d) => acc + (d.score || 0), 0));

    player.turnHistory.push({
      target: this.getCurrentTargetValue(player),
      darts: [...this.currentTurnDarts],
      sum: turnSum,
      bust: !!bust,
      checkout: !!checkout,
      remaining: player.remainingTargetScore
    });

    if (this.onTurnEnd) {
      this.onTurnEnd(player, turnSum, bust, checkout);
    }
    this.currentTurnDarts = [];
  }

  completeCurrentTarget(player, cleared, dartsUsed) {
    const targetVal = this.getCurrentTargetValue(player);
    let points = 0;

    if (cleared) {
      points = this.calculateCatch40Points(targetVal, dartsUsed);
      player.currentScore += points;
      player.stats.checkoutsHit++;
      if (points === 3) player.stats.threePointFinishes++;
      else if (points === 2) player.stats.twoPointFinishes++;
      else if (points === 1) player.stats.onePointFinishes++;

      if (targetVal > player.stats.highestFinish) {
        player.stats.highestFinish = targetVal;
      }
    }

    player.stageHistory.push({
      target: targetVal,
      cleared,
      dartsUsed,
      pointsAwarded: points,
      totalPointsAfter: player.currentScore
    });

    if (this.onCatch40Scored) {
      this.onCatch40Scored(player, targetVal, cleared, dartsUsed, points);
    }

    player.targetIndex++;
    player.attemptDartsUsed = 0;

    if (player.targetIndex >= this.targetsList.length) {
      player.completed = true;
      player.remainingTargetScore = 0;
    } else {
      const nextTarget = this.targetsList[player.targetIndex];
      player.remainingTargetScore = nextTarget;
      player.turnStartScore = nextTarget;
    }

    this.advanceTurn();
  }

  advanceTurn() {
    if (this.players.every(p => p.completed)) {
      this.evaluateWinner();
      return;
    }

    let nextIdx = (this.currentPlayerIndex + 1) % this.players.length;
    let safety = 0;
    while (this.players[nextIdx].completed && safety < this.players.length) {
      nextIdx = (nextIdx + 1) % this.players.length;
      safety++;
    }

    this.currentPlayerIndex = nextIdx;
    if (this.onStateChange) this.onStateChange();
    this.triggerBotIfActive();
  }

  evaluateWinner() {
    this.isMatchOver = true;
    const sorted = [...this.players].sort((a, b) => {
      if (b.currentScore !== a.currentScore) return b.currentScore - a.currentScore;
      if (b.stats.checkoutsHit !== a.stats.checkoutsHit) return b.stats.checkoutsHit - a.stats.checkoutsHit;
      return a.stats.totalDarts - b.stats.totalDarts;
    });
    this.winner = sorted[0];
    if (this.onMatchWon) this.onMatchWon(this.winner);
    if (this.onStateChange) this.onStateChange();
  }

  getPlayerCheckoutRate(player) {
    if (!player || player.stats.doubleAttempts === 0) return 0;
    return (player.stats.doubleHits / player.stats.doubleAttempts) * 100;
  }

  triggerBotIfActive() {
    if (this.isMatchOver) return;
    const current = this.getCurrentPlayer();
    if (current && current.isBot && !current.completed) {
      setTimeout(() => this.executeBotTurn(), 600);
    }
  }

  executeBotTurn() {
    if (this.isMatchOver) return;
    const bot = this.getCurrentPlayer();
    if (!bot || !bot.isBot) return;

    const targetIdxBefore = bot.targetIndex;
    let thrown = 0;
    const interval = setInterval(() => {
      if (
        this.isMatchOver ||
        !this.getCurrentPlayer() ||
        this.getCurrentPlayer().id !== bot.id ||
        bot.targetIndex !== targetIdxBefore
      ) {
        clearInterval(interval);
        return;
      }

      const totalLeft = Math.max(1, this.dartLimit - bot.attemptDartsUsed);
      const turnLeft = Math.max(1, 3 - thrown);
      const dart = simulateCheckoutTrainingBotThrow(bot.remainingTargetScore, totalLeft, turnLeft, bot.botAverage);
      thrown++;
      this.recordDart(dart);

      if (
        this.isMatchOver ||
        this.getCurrentPlayer().id !== bot.id ||
        bot.targetIndex !== targetIdxBefore ||
        thrown >= 3
      ) {
        clearInterval(interval);
      }
    }, 600);
  }
}

/* ==========================================================================
   3. COUNT-UP / HIGHSCORE ENGINE
   ========================================================================== */
export class CountUpEngine {
  constructor(config = {}) {
    this.gameMode = 'COUNT_UP';
    this.goalMode = config.countUpGoalMode || 'ROUNDS'; // 'ROUNDS' | 'RACE_SCORE'
    this.maxRounds = parseInt(config.countUpRounds, 10) || 8; // 8, 10, 15, 20
    this.targetScoreGoal = parseInt(config.countUpTargetScore, 10) || 500; // 300, 500, 750, 1000
    this.segmentFilter = config.countUpSegmentFilter || 'ALL'; // 'ALL' | '20' | '19' | '18' | 'BULL'
    this.inputMode = this.segmentFilter === 'ALL' ? (config.inputMode || 'DARTS') : 'DARTS';

    this.players = (config.players && config.players.length > 0)
      ? config.players.map(p => this.createPlayer(p))
      : [
          this.createPlayer({ id: 'p1', name: 'Spieler 1', isBot: false }),
          this.createPlayer({ id: 'bot', name: 'DartBot', isBot: true, botAverage: 60 })
        ];

    this.currentRound = 1;
    this.currentPlayerIndex = 0;
    this.isMatchOver = false;
    this.winner = null;
    this.currentTurnDarts = [];

    this.historyStack = [];
    this.redoStack = [];

    this.onStateChange = null;
    this.onDartThrow = null;
    this.onTurnEnd = null;
    this.on180 = null;
    this.onMatchWon = null;
  }

  supportsSumInput() {
    return this.segmentFilter === 'ALL';
  }

  createPlayer(p) {
    return {
      id: p.id || 'p_' + Math.random().toString(36).substring(2, 9),
      name: p.name || 'Spieler',
      isBot: !!p.isBot,
      botAverage: p.botAverage || 60,
      color: p.color || '#00e5ff',
      currentScore: 0,
      turnHistory: [],
      stats: {
        totalDarts: 0,
        totalScore: 0,
        validHits: 0,
        count180: 0,
        count140Plus: 0,
        count100Plus: 0,
        count60Plus: 0,
        highestTurn: 0
      }
    };
  }

  getCurrentPlayer() {
    return this.players[this.currentPlayerIndex];
  }

  getActiveTargetSegments() {
    if (this.isMatchOver || this.segmentFilter === 'ALL') return [];
    if (this.segmentFilter === 'BULL') return ['BULL', '25'];
    const num = parseInt(this.segmentFilter, 10);
    if (!isNaN(num)) {
      return [`T${num}`, `D${num}`, `S${num}`];
    }
    return [];
  }

  evaluateDartPoints(dart) {
    if (this.segmentFilter === 'ALL') {
      return { isHit: dart.score > 0, earnedPoints: dart.score };
    }
    if (this.segmentFilter === 'BULL') {
      const hit = dart.label === 'BULL' || dart.label === '25';
      return { isHit: hit, earnedPoints: hit ? dart.score : 0 };
    }
    const targetNum = parseInt(this.segmentFilter, 10);
    const hit = dart.value === targetNum && dart.score > 0;
    return { isHit: hit, earnedPoints: hit ? dart.score : 0 };
  }

  createSnapshot() {
    return JSON.stringify({
      gameMode: this.gameMode,
      goalMode: this.goalMode,
      maxRounds: this.maxRounds,
      targetScoreGoal: this.targetScoreGoal,
      segmentFilter: this.segmentFilter,
      inputMode: this.inputMode,
      currentRound: this.currentRound,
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
    this.goalMode = data.goalMode;
    this.maxRounds = data.maxRounds;
    this.targetScoreGoal = data.targetScoreGoal;
    this.segmentFilter = data.segmentFilter;
    this.inputMode = data.inputMode;
    this.currentRound = data.currentRound;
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
    const { isHit, earnedPoints } = this.evaluateDartPoints(dart);

    player.stats.totalDarts++;
    player.stats.totalScore += earnedPoints;
    player.currentScore += earnedPoints;
    if (isHit) player.stats.validHits++;

    const enriched = { ...dart, score: earnedPoints, rawScore: dart.score, isHit };
    this.currentTurnDarts.push(enriched);

    if (this.onDartThrow) {
      this.onDartThrow(player, enriched, this.currentTurnDarts.length);
    }

    if (this.currentTurnDarts.length >= 3) {
      this.finishTurn(player);
      this.advanceTurn();
    } else {
      if (this.onStateChange) this.onStateChange();
    }
  }

  recordTurnSum(sumScore, dartsThrown = 3) {
    if (this.isMatchOver || !this.supportsSumInput()) return [];
    this.saveHistory();

    const player = this.getCurrentPlayer();
    const validDarts = Math.max(1, Math.min(3, dartsThrown));
    const simulatedDarts = decomposeSumToDarts(sumScore, validDarts, false);

    this.currentTurnDarts = simulatedDarts;
    player.stats.totalDarts += validDarts;
    player.stats.totalScore += sumScore;
    player.currentScore += sumScore;
    player.stats.validHits += simulatedDarts.filter(d => d.score > 0).length;

    this.finishTurn(player, sumScore);
    this.advanceTurn();
    return simulatedDarts;
  }

  finishTurn(player, explicitSum = null) {
    const turnSum = explicitSum !== null
      ? explicitSum
      : this.currentTurnDarts.reduce((acc, d) => acc + (d.score || 0), 0);

    if (turnSum === 180) {
      player.stats.count180++;
      if (this.on180) this.on180(player);
    } else if (turnSum >= 140) {
      player.stats.count140Plus++;
    } else if (turnSum >= 100) {
      player.stats.count100Plus++;
    } else if (turnSum >= 60) {
      player.stats.count60Plus++;
    }
    if (turnSum > player.stats.highestTurn) {
      player.stats.highestTurn = turnSum;
    }

    player.turnHistory.push({
      round: this.currentRound,
      darts: [...this.currentTurnDarts],
      sum: turnSum,
      totalAfter: player.currentScore
    });

    if (this.onTurnEnd) {
      this.onTurnEnd(player, turnSum, false, false);
    }
    this.currentTurnDarts = [];
  }

  advanceTurn() {
    const nextIdx = (this.currentPlayerIndex + 1) % this.players.length;

    if (nextIdx === 0) {
      // Alle Spieler hatten gleich viele Aufnahmen in dieser Runde
      if (this.goalMode === 'RACE_SCORE') {
        const anyReachedGoal = this.players.some(p => p.currentScore >= this.targetScoreGoal);
        if (anyReachedGoal) {
          this.evaluateWinner();
          return;
        }
      }

      this.currentRound++;
      if (this.goalMode === 'ROUNDS' && this.currentRound > this.maxRounds) {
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
      return b.stats.highestTurn - a.stats.highestTurn;
    });
    this.winner = sorted[0];
    if (this.onMatchWon) this.onMatchWon(this.winner);
    if (this.onStateChange) this.onStateChange();
  }

  getPlayerAverage(player) {
    if (!player || player.stats.totalDarts === 0) return 0;
    return (player.stats.totalScore / player.stats.totalDarts) * 3;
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

    let thrown = 0;
    const interval = setInterval(() => {
      if (this.isMatchOver || !this.getCurrentPlayer() || this.getCurrentPlayer().id !== bot.id) {
        clearInterval(interval);
        return;
      }

      const dart = simulateCountUpBotThrow(this.segmentFilter, bot.botAverage);
      thrown++;
      this.recordDart(dart);

      if (this.isMatchOver || this.getCurrentPlayer().id !== bot.id || thrown >= 3) {
        clearInterval(interval);
      }
    }, 600);
  }
}
